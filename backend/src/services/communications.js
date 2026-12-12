const { v4: uuid } = require('uuid');
const nodemailer = require('nodemailer');
const db = require('../db/database');

function logNotification({ eventType, channel, recipient, payload, status, providerResponse, saleId }) {
  const id = uuid();
  try {
    db.prepare(
      `INSERT INTO notification_logs
       (id, event_type, channel, recipient, payload, status, provider_response, sale_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      eventType,
      channel,
      recipient || null,
      typeof payload === 'string' ? payload : JSON.stringify(payload),
      status,
      typeof providerResponse === 'string' ? providerResponse : JSON.stringify(providerResponse || {}),
      saleId || null
    );
  } catch (err) {
    console.error('Failed to write notification log:', err.message);
  }
  return id;
}

/**
 * Clean and format Ghanaian/international phone numbers for Arkesel.
 * e.g. "0241234567" -> "233241234567", "+233 24 123 4567" -> "233241234567"
 */
function normalizePhoneNumber(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 10) {
    return '233' + digits.slice(1);
  }
  return digits;
}

/**
 * Send SMS via Arkesel API v2 (or mock fallback if ARKESEL_API_KEY is not set)
 */
async function sendArkeselSMS({ recipient, message, saleId }) {
  const formattedPhone = normalizePhoneNumber(recipient);
  const apiKey = process.env.ARKESEL_API_KEY?.trim();
  const senderId = (process.env.ARKESEL_SENDER_ID?.trim()) || 'IntelliPOS';

  if (!apiKey) {
    // Graceful Mock Delivery
    logNotification({
      eventType: 'sale.completed',
      channel: 'SMS',
      recipient: formattedPhone || recipient,
      payload: { message },
      status: 'ACCEPTED',
      providerResponse: {
        mock: true,
        gateway: 'MockSMS (Arkesel mode)',
        note: 'Add ARKESEL_API_KEY in backend/.env for real SMS delivery.',
        timestamp: new Date().toISOString(),
      },
      saleId,
    });
    return { channel: 'SMS', status: 'ACCEPTED', mock: true, recipient: formattedPhone || recipient };
  }

  try {
    const res = await fetch('https://sms.arkesel.com/api/v2/sms/send', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: senderId,
        message,
        recipients: [formattedPhone],
      }),
    });

    const data = await res.json().catch(() => ({}));
    const isSuccess = res.ok && (data.status === 'success' || data.code === 1000 || data.code === '1000');

    logNotification({
      eventType: 'sale.completed',
      channel: 'SMS',
      recipient: formattedPhone,
      payload: { message, senderId },
      status: isSuccess ? 'ACCEPTED' : 'FAILED',
      providerResponse: {
        gateway: 'Arkesel',
        httpStatus: res.status,
        data,
      },
      saleId,
    });

    return {
      channel: 'SMS',
      status: isSuccess ? 'ACCEPTED' : 'FAILED',
      mock: false,
      recipient: formattedPhone,
      data,
    };
  } catch (err) {
    logNotification({
      eventType: 'sale.completed',
      channel: 'SMS',
      recipient: formattedPhone || recipient,
      payload: { message },
      status: 'FAILED',
      providerResponse: { gateway: 'Arkesel', error: err.message },
      saleId,
    });
    return { channel: 'SMS', status: 'FAILED', error: err.message };
  }
}

/**
 * Configure Nodemailer for Gmail SMTP or custom SMTP
 */
function getEmailTransporter() {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!user || !pass) {
    return null;
  }

  const port = Number(process.env.SMTP_PORT?.trim() || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST?.trim() || 'smtp.gmail.com',
    port,
    secure,
    auth: { user, pass },
    tls: { rejectUnauthorized: false },
  });
}

/**
 * Build elegant HTML Receipt for Email Inboxes
 */
function generateReceiptHtml({ sale, storeName, currency = 'GHS', storeLogo, primaryColor = '#006994', accentColor = '#0ea5e9', receiptFont = 'sans' }) {
  const fontStack = receiptFont === 'mono'
    ? '"Courier New", Courier, monospace'
    : receiptFont === 'serif'
    ? '"Georgia", "Times New Roman", serif'
    : receiptFont === 'condensed'
    ? '"Arial Narrow", Roboto, sans-serif'
    : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  const items = sale.items || [];
  const itemsRows = items
    .map(
      (item) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 10px 0; font-size: 13px; color: #1e293b; font-weight: 500;">
          ${item.product_name || 'Item'}
          <span style="display: block; font-size: 11px; color: #64748b;">${item.sku || ''}</span>
        </td>
        <td style="padding: 10px 0; text-align: center; font-size: 13px; color: #475569;">
          ${item.qty}
        </td>
        <td style="padding: 10px 0; text-align: right; font-size: 13px; color: #475569;">
          ${currency} ${Number(item.unit_price).toFixed(2)}
        </td>
        <td style="padding: 10px 0; text-align: right; font-size: 13px; color: #0f172a; font-weight: 600;">
          ${currency} ${Number(item.line_total).toFixed(2)}
        </td>
      </tr>`
    )
    .join('');

  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <title>Receipt ${sale.receipt_no}</title>
  </head>
  <body style="margin: 0; padding: 20px; background-color: #f8fafc; font-family: ${fontStack};">
    <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 540px; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #e2e8f0;">
      <!-- Header -->
      <tr>
        <td style="background-color: ${primaryColor}; padding: 30px 24px; text-align: center;">
          ${storeLogo ? `<img src="${storeLogo}" alt="Logo" style="max-height: 48px; max-width: 140px; margin: 0 auto 12px; display: block; object-fit: contain;" />` : ''}
          <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: -0.5px;">${storeName}</h1>
          <p style="margin: 6px 0 0 0; color: rgba(255,255,255,0.85); font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Official Purchase Receipt</p>
          <div style="margin-top: 16px; display: inline-block; background: rgba(0,0,0,0.2); padding: 6px 16px; border-radius: 20px; font-family: monospace; font-size: 13px; color: #ffffff; border: 1px solid rgba(255,255,255,0.25);">
            Receipt #${sale.receipt_no}
          </div>
        </td>
      </tr>
      
      <!-- Body -->
      <tr>
        <td style="padding: 24px;">
          <!-- Meta Details -->
          <table width="100%" style="margin-bottom: 20px; font-size: 12px; color: #64748b;">
            <tr>
              <td style="padding-bottom: 4px;"><strong>Date:</strong> ${new Date(sale.created_at || Date.now()).toLocaleString()}</td>
              <td style="text-align: right; padding-bottom: 4px;"><strong>Cashier:</strong> ${sale.cashier_name || 'Staff'}</td>
            </tr>
            <tr>
              <td><strong>Status:</strong> <span style="color: #16a34a; font-weight: 700;">PAID</span></td>
              <td style="text-align: right;"><strong>Payment:</strong> ${sale.payments?.[0]?.method || 'Cash / MoMo'}</td>
            </tr>
          </table>

          <!-- Items Table -->
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 20px;">
            <thead>
              <tr style="border-bottom: 2px solid #cbd5e1; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700;">
                <th align="left" style="padding-bottom: 8px;">Item</th>
                <th align="center" style="padding-bottom: 8px;">Qty</th>
                <th align="right" style="padding-bottom: 8px;">Price</th>
                <th align="right" style="padding-bottom: 8px;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows}
            </tbody>
          </table>

          <!-- Totals -->
          <table width="100%" cellpadding="0" cellspacing="0" style="border-top: 2px dashed #e2e8f0; padding-top: 14px; font-size: 13px; margin-bottom: 24px;">
            <tr>
              <td style="color: #64748b; padding-bottom: 6px;">Subtotal</td>
              <td align="right" style="color: #1e293b; font-weight: 600;">${currency} ${Number(sale.subtotal || sale.total).toFixed(2)}</td>
            </tr>
            ${
              Number(sale.discount) > 0
                ? `<tr>
                    <td style="color: #e11d48; padding-bottom: 6px;">Discount</td>
                    <td align="right" style="color: #e11d48; font-weight: 600;">-${currency} ${Number(sale.discount).toFixed(2)}</td>
                  </tr>`
                : ''
            }
            ${
              Number(sale.tax) > 0
                ? `<tr>
                    <td style="color: #64748b; padding-bottom: 6px;">Tax</td>
                    <td align="right" style="color: #1e293b; font-weight: 600;">+${currency} ${Number(sale.tax).toFixed(2)}</td>
                  </tr>`
                : ''
            }
            <tr style="border-top: 1px solid #e2e8f0; font-size: 16px;">
              <td style="padding-top: 12px; font-weight: 700; color: #0f172a;">Total Amount</td>
              <td align="right" style="padding-top: 12px; font-weight: 800; color: #0f172a; font-size: 18px;">
                ${currency} ${Number(sale.total).toFixed(2)}
              </td>
            </tr>
          </table>

          <!-- Thank you box -->
          <div style="background-color: #f1f5f9; border-radius: 12px; padding: 14px; text-align: center; color: #475569; font-size: 12px; line-height: 1.5;">
            Thank you for your business! Please keep this digital receipt for your records.
          </div>
        </td>
      </tr>

      <!-- Footer -->
      <tr>
        <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; font-size: 11px; color: #94a3b8;">
          Powered by <strong>IntelliPOS</strong> · Intelligent Retail Automation
        </td>
      </tr>
    </table>
  </body>
  </html>`;
}

/**
 * Send Email via Gmail SMTP / Nodemailer (or mock fallback if credentials unset)
 */
async function sendGmailEmail({ recipient, subject, html, text, saleId }) {
  const transporter = getEmailTransporter();
  const fromAddress = process.env.EMAIL_FROM || `"IntelliPOS Store" <${process.env.SMTP_USER || 'noreply@intellipos.com'}>`;

  if (!transporter) {
    // Graceful Mock Delivery
    logNotification({
      eventType: 'sale.completed',
      channel: 'EMAIL',
      recipient,
      payload: { subject, body: text },
      status: 'ACCEPTED',
      providerResponse: {
        mock: true,
        gateway: 'MockEmail (Gmail mode)',
        note: 'Add SMTP_USER and SMTP_PASS in backend/.env for real Gmail delivery.',
        timestamp: new Date().toISOString(),
      },
      saleId,
    });
    return { channel: 'EMAIL', status: 'ACCEPTED', mock: true, recipient };
  }

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: recipient,
      subject,
      text,
      html,
    });

    logNotification({
      eventType: 'sale.completed',
      channel: 'EMAIL',
      recipient,
      payload: { subject, messageId: info.messageId },
      status: 'ACCEPTED',
      providerResponse: {
        gateway: 'Gmail-SMTP',
        messageId: info.messageId,
        response: info.response,
      },
      saleId,
    });

    return { channel: 'EMAIL', status: 'ACCEPTED', mock: false, recipient, messageId: info.messageId };
  } catch (err) {
    logNotification({
      eventType: 'sale.completed',
      channel: 'EMAIL',
      recipient,
      payload: { subject },
      status: 'FAILED',
      providerResponse: { gateway: 'Gmail-SMTP', error: err.message },
      saleId,
    });
    return { channel: 'EMAIL', status: 'FAILED', error: err.message, recipient };
  }
}

/**
 * Main sendReceipt function
 * Dispatches real SMS via Arkesel and real Email via Gmail SMTP
 */
async function sendReceipt({ sale, storeName = 'IntelliPOS Retail', targetPhone, targetEmail }) {
  const results = [];
  const currency = process.env.CURRENCY || 'GHS';
  const phone = targetPhone || sale.customer_phone;
  const email = targetEmail || sale.customer_email;

  const smsMessage = `${storeName}: Payment received ${currency} ${Number(sale.total).toFixed(2)} for Receipt #${sale.receipt_no}. Thank you for your business!`;

  // 1. Send SMS if phone is provided
  if (phone) {
    const smsRes = await sendArkeselSMS({
      recipient: phone,
      message: smsMessage,
      saleId: sale.id,
    });
    results.push(smsRes);
  }

  // Lookup store branding if available
  let storeLogo = '';
  let primaryColor = '#006994';
  let accentColor = '#0ea5e9';
  let receiptFont = 'sans';
  try {
    const db = require('../db/database');
    const rows = db.prepare('SELECT key, value FROM store_settings WHERE key IN (?, ?, ?, ?)').all('store_logo', 'receipt_color', 'receipt_accent_color', 'receipt_font');
    for (const r of rows) {
      if (r.key === 'store_logo') storeLogo = r.value;
      if (r.key === 'receipt_color') primaryColor = r.value;
      if (r.key === 'receipt_accent_color') accentColor = r.value;
      if (r.key === 'receipt_font') receiptFont = r.value;
    }
  } catch {}

  // 2. Send Email if email is provided
  if (email) {
    const subject = `Receipt #${sale.receipt_no} from ${storeName}`;
    const html = generateReceiptHtml({ sale, storeName, currency, storeLogo, primaryColor, accentColor, receiptFont });
    const emailRes = await sendGmailEmail({
      recipient: email,
      subject,
      html,
      text: smsMessage,
      saleId: sale.id,
    });
    results.push(emailRes);
  }

  // 3. Neither provided
  if (!phone && !email) {
    logNotification({
      eventType: 'sale.completed',
      channel: 'INTERNAL',
      recipient: 'store',
      payload: { message: 'No customer contact provided for receipt', receiptNo: sale.receipt_no },
      status: 'SKIPPED',
      providerResponse: {},
      saleId: sale.id,
    });
  }

  return results;
}

/**
 * Low stock email alerts to managers
 */
async function sendLowStockAlert({ product, managers }) {
  const storeName = process.env.STORE_NAME || 'IntelliPOS';
  const message = `ALERT: ${product.name} (${product.sku}) is running low. Current stock is ${product.stock_qty} (reorder threshold is ${product.reorder_level}).`;
  
  for (const manager of managers) {
    if (manager.email) {
      await sendGmailEmail({
        recipient: manager.email,
        subject: `[Low Stock Alert] ${product.name} - ${storeName}`,
        text: message,
        html: `<div style="font-family: sans-serif; padding: 20px;">
          <h2 style="color: #b91c1c;">⚠️ Low Stock Alert</h2>
          <p>Product: <strong>${product.name}</strong> (SKU: <code>${product.sku}</code>)</p>
          <p>Remaining Stock: <strong style="color: #b91c1c;">${product.stock_qty}</strong> units</p>
          <p>Reorder Threshold: <strong>${product.reorder_level}</strong> units</p>
          <p style="margin-top: 20px; font-size: 12px; color: #64748b;">This automated notice was sent by ${storeName}.</p>
        </div>`,
      }).catch((err) => console.error('Low stock email failed:', err.message));
    }
  }
}

module.exports = {
  sendReceipt,
  sendLowStockAlert,
  sendArkeselSMS,
  sendGmailEmail,
  logNotification,
  normalizePhoneNumber,
};
