const crypto = require('crypto');

/**
 * Paystack Payment Gateway Provider Adapter
 * Integrates Paystack Mobile Money Charge API (MTN, Telecel, AT) and Card verification.
 */

// Helper to format Ghanaian phone numbers for Paystack
function formatGhPhone(phone) {
  if (!phone) return '';
  const clean = String(phone).replace(/\D/g, '');
  if (clean.startsWith('233') && clean.length === 12) {
    return '0' + clean.slice(3);
  }
  if (clean.length === 9) {
    return '0' + clean;
  }
  return clean;
}

// Helper to auto-detect network provider from phone prefix
function detectGhProvider(phone) {
  const p = formatGhPhone(phone);
  const prefix3 = p.slice(0, 3);
  
  // MTN: 024, 054, 055, 059, 025
  if (['024', '054', '055', '059', '025'].includes(prefix3)) return 'mtn';
  
  // Telecel (formerly Vodafone): 020, 050
  if (['020', '050'].includes(prefix3)) return 'vod';
  
  // AT (formerly AirtelTigo): 027, 057, 026, 056
  if (['027', '057', '026', '056'].includes(prefix3)) return 'tgo';
  
  return 'mtn'; // default fallback
}

// Translate raw telco / gateway codes into friendly explanations
function formatGatewayError(rawMsg) {
  if (!rawMsg) return 'Payment declined by mobile money gateway.';
  const m = String(rawMsg).toUpperCase();
  if (
    m.includes('FETCH FAILED') ||
    m.includes('ECONNREFUSED') ||
    m.includes('ENOTFOUND') ||
    m.includes('ETIMEDOUT') ||
    m.includes('UND_ERR') ||
    m.includes('ABORT')
  ) {
    return 'Network connection issue reaching Paystack gateway. Please check your internet connection and retry.';
  }
  if (m.includes('LOW_BALANCE') || m.includes('INSUFFICIENT')) {
    return 'Insufficient balance in customer Mobile Money wallet.';
  }
  if (m.includes('LIMIT_REACHED') || m.includes('PAYEE_LIMIT')) {
    return 'Customer has exceeded their daily/monthly Mobile Money transaction limit.';
  }
  if (m.includes('WRONG_PIN') || m.includes('INVALID_PIN')) {
    return 'Incorrect Mobile Money PIN entered on phone.';
  }
  if (m.includes('TIMEOUT') || m.includes('TIMED_OUT')) {
    return 'MoMo prompt authorization timed out on phone.';
  }
  if (m.includes('CANCELLED') || m.includes('USER_CANCELLED')) {
    return 'Customer cancelled or declined the payment on their phone.';
  }
  return rawMsg;
}

// Resilient HTTP fetch with timeout and retry
async function fetchWithRetry(url, options = {}, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);
      return res;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

const PaystackProvider = {
  name: 'paystack',

  async initiateCollection({ amount, phone, paymentId, email, provider }) {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      throw new Error('Paystack Secret Key is not configured in environment (.env).');
    }

    const formattedPhone = formatGhPhone(phone);
    const momoProvider = (provider || detectGhProvider(formattedPhone)).toLowerCase();
    const reference = `POS-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const amountInPesewas = Math.round(Number(amount) * 100);

    const payload = {
      amount: amountInPesewas,
      email: email || `customer-${formattedPhone || 'pos'}@intellipos.com`,
      currency: process.env.CURRENCY || 'GHS',
      reference,
      metadata: {
        paymentId,
        channel: 'POS_TERMINAL',
        phone: formattedPhone,
        provider: momoProvider,
      },
      mobile_money: {
        phone: formattedPhone,
        provider: momoProvider,
      },
    };

    try {
      const response = await fetchWithRetry('https://api.paystack.co/charge', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok || !data.status) {
        return {
          providerRef: reference,
          status: 'FAILED',
          message: formatGatewayError(data.message) || 'Payment initiation failed with Paystack',
          raw: data,
        };
      }

      const chargeStatus = data.data?.status?.toLowerCase();
      const requiresOtp = chargeStatus === 'send_otp';
      const displayText = data.data?.display_text || (requiresOtp ? 'Please enter the OTP sent to your phone' : 'Prompt sent to customer phone. Awaiting MoMo authorization.');

      // Paystack charge status: 'success', 'pay_offline', 'send_otp', 'pending', 'failed'
      if (chargeStatus === 'success') {
        return {
          providerRef: reference,
          status: 'SUCCESS',
          message: 'Payment approved successfully',
          raw: data.data,
        };
      }

      if (['pay_offline', 'send_otp', 'pending', 'queued', 'ongoing', 'open_url'].includes(chargeStatus)) {
        return {
          providerRef: reference,
          status: 'PENDING',
          requiresOtp,
          message: displayText,
          raw: data.data,
        };
      }

      return {
        providerRef: reference,
        status: 'FAILED',
        message: formatGatewayError(data.data?.gateway_response || data.message || 'Transaction could not be completed'),
        raw: data.data,
      };
    } catch (err) {
      console.error('Paystack charge error:', err);
      return {
        providerRef: reference,
        status: 'FAILED',
        message: formatGatewayError(err.message),
      };
    }
  },

  async getStatus(providerRef, createdAt) {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) return { status: 'FAILED', message: 'Paystack secret key missing' };

    try {
      const response = await fetchWithRetry(`https://api.paystack.co/transaction/verify/${encodeURIComponent(providerRef)}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      });

      const data = await response.json();

      if (!response.ok || !data.status) {
        return { status: 'PENDING', message: data.message || 'Awaiting customer approval' };
      }

      const txStatus = data.data?.status?.toLowerCase();

      if (txStatus === 'success') {
        return {
          status: 'SUCCESS',
          paymentId: data.data?.metadata?.paymentId,
          amount: data.data?.amount ? data.data.amount / 100 : undefined,
          raw: data.data,
        };
      }

      if (['failed', 'reversed'].includes(txStatus)) {
        const rawMsg = data.data?.gateway_response || data.data?.message || 'Payment was declined or cancelled';
        return {
          status: 'FAILED',
          paymentId: data.data?.metadata?.paymentId,
          message: formatGatewayError(rawMsg),
          raw: data.data,
        };
      }

      // 'abandoned' in Paystack verify API is the interim state for in-progress MoMo transactions
      // until the customer enters OTP / approves USSD, or until timeout.
      const ageMs = createdAt ? (Date.now() - new Date(createdAt).getTime()) : 0;
      if (txStatus === 'abandoned') {
        if (ageMs > 180000) { // 3 minutes timeout
          return {
            status: 'EXPIRED',
            paymentId: data.data?.metadata?.paymentId,
            message: 'Transaction timed out. Please retry.',
            raw: data.data,
          };
        }
        return {
          status: 'PENDING',
          paymentId: data.data?.metadata?.paymentId,
          message: 'Awaiting customer authorization / PIN entry',
          raw: data.data,
        };
      }

      return {
        status: 'PENDING',
        paymentId: data.data?.metadata?.paymentId,
        message: data.data?.gateway_response || 'Awaiting customer authorization',
        raw: data.data,
      };
    } catch (err) {
      console.error('Paystack verification error:', err);
      return { status: 'PENDING', message: 'Verifying with Paystack...' };
    }
  },

  async submitOtp({ reference, otp }) {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) throw new Error('Paystack secret key missing');

    const cleanOtp = String(otp || '').trim();
    if (!cleanOtp) throw new Error('OTP code is required');

    try {
      const response = await fetchWithRetry('https://api.paystack.co/charge/submit_otp', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reference, otp: cleanOtp }),
      });

      const data = await response.json();

      if (!response.ok || !data.status) {
        return {
          status: 'FAILED',
          message: formatGatewayError(data.message) || 'OTP verification failed',
          raw: data,
        };
      }

      const chargeStatus = data.data?.status?.toLowerCase();
      if (chargeStatus === 'success') {
        return {
          status: 'SUCCESS',
          message: 'Payment completed successfully',
          raw: data.data,
        };
      }

      return {
        status: 'PENDING',
        message: data.data?.display_text || 'Payment processing...',
        raw: data.data,
      };
    } catch (err) {
      console.error('Paystack submit_otp error:', err);
      return {
        status: 'FAILED',
        message: formatGatewayError(err.message) || 'Error submitting OTP to Paystack',
      };
    }
  },

  verifyWebhookSignature(rawBody, signature) {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey || !signature) return false;
    const hash = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');
    return hash === signature;
  },
};

module.exports = { PaystackProvider };
