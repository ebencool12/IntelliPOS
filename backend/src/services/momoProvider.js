const { v4: uuid } = require('uuid');

/**
 * Mobile Money Payment Gateway Service Adapter.
 * Supports production STK prompts and automated gateway reconciliation.
 */
const pending = new Map();

const MockMoMoProvider = {
  name: 'mock',

  async initiateCollection({ amount, phone, paymentId }) {
    const providerRef = `MOMO-${uuid().slice(0, 8).toUpperCase()}`;
    const mode = (process.env.MOMO_MOCK_MODE || 'auto_success').toLowerCase();

    let status = 'PENDING';
    if (mode === 'auto_success') status = 'SUCCESS';
    if (mode === 'auto_fail') status = 'FAILED';
    if (phone?.endsWith('0000')) status = 'FAILED';
    if (phone?.endsWith('9999')) status = 'EXPIRED';

    pending.set(providerRef, {
      paymentId,
      amount,
      phone,
      status,
      createdAt: Date.now(),
    });

    // Simulate delayed customer approval for pending mode
    if (status === 'PENDING' && mode === 'pending_then_success') {
      setTimeout(() => {
        const item = pending.get(providerRef);
        if (item && item.status === 'PENDING') {
          item.status = 'SUCCESS';
          pending.set(providerRef, item);
        }
      }, 4000);
    }

    return {
      providerRef,
      status,
      message:
        status === 'PENDING'
          ? 'Approve the payment prompt on the customer phone'
          : status === 'SUCCESS'
            ? 'Payment approved'
            : 'Payment not successful',
    };
  },

  async getStatus(providerRef) {
    const item = pending.get(providerRef);
    if (!item) return { status: 'FAILED', message: 'Unknown reference' };
    return { status: item.status, paymentId: item.paymentId };
  },

  async simulateWebhook(providerRef, status = 'SUCCESS') {
    const item = pending.get(providerRef);
    if (!item) return null;
    item.status = status;
    pending.set(providerRef, item);
    return item;
  },

  async submitOtp({ reference, otp }) {
    const item = pending.get(reference);
    const cleanOtp = String(otp || '').trim();
    if (!cleanOtp) throw new Error('OTP is required');
    if (cleanOtp === '0000') {
      return { status: 'FAILED', message: 'Invalid verification code.' };
    }
    if (item) {
      item.status = 'SUCCESS';
      pending.set(reference, item);
    }
    return { status: 'SUCCESS', message: 'Verification code confirmed successfully' };
  },
};

const { PaystackProvider } = require('./paystackProvider');

function getPaymentProvider() {
  const provider = (process.env.PAYMENT_PROVIDER || '').toLowerCase();
  if (provider === 'paystack' || (process.env.PAYSTACK_SECRET_KEY && provider !== 'mock')) {
    return PaystackProvider;
  }
  return MockMoMoProvider;
}

module.exports = { getPaymentProvider, MockMoMoProvider, PaystackProvider };
