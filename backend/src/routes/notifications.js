const express = require('express');
const db = require('../db/database');
const { authRequired, requireRoles } = require('../middleware/auth');
const { applyMomoWebhook } = require('../services/salesService');

const router = express.Router();

router.get('/logs', authRequired, requireRoles('ADMIN', 'MANAGER'), (_req, res) => {
  const logs = db.prepare(
    `SELECT * FROM notification_logs ORDER BY created_at DESC LIMIT 100`
  ).all();
  res.json({ logs });
});

router.get('/audit', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  let sql = `
    SELECT a.*, u.name AS actor_name
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_id
  `;
  const params = [];
  if (req.user.role === 'MANAGER') {
    // Manager should not see actions by admins or another manager
    sql += ` WHERE (u.role = 'CASHIER' OR a.actor_id = ? OR a.actor_id IS NULL)`;
    params.push(req.user.id);
  }
  sql += ` ORDER BY a.created_at DESC LIMIT 100`;

  const logs = db.prepare(sql).all(...params);
  res.json({ logs });
});

const crypto = require('crypto');
const { PaystackProvider } = require('../services/paystackProvider');

router.post('/webhooks/paystack', (req, res) => {
  try {
    const signature = req.headers['x-paystack-signature'];
    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    if (secretKey && signature) {
      const hash = crypto.createHmac('sha512', secretKey).update(JSON.stringify(req.body)).digest('hex');
      if (hash !== signature) {
        return res.status(401).json({ error: 'Invalid Paystack signature' });
      }
    }

    const event = req.body.event;
    const data = req.body.data;

    if (event === 'charge.success' && data?.reference) {
      const payment = db.prepare(`SELECT * FROM payments WHERE provider_ref = ?`).get(data.reference);
      if (payment && !payment.finalised) {
        db.prepare(`UPDATE payments SET status = 'SUCCESS', updated_at = datetime('now') WHERE id = ?`).run(payment.id);
        const { finalizeSale } = require('../services/salesService');
        finalizeSale(payment.sale_id, null);
      }
    }

    return res.status(200).json({ status: 'success' });
  } catch (err) {
    console.error('Paystack webhook processing error:', err);
    return res.status(500).json({ error: err.message });
  }
});

router.post('/webhooks/arkesel', (req, res) => {
  try {
    const signature = req.headers['x-arkesel-signature'];
    const secretKey = process.env.ARKESEL_WEBHOOK_SECRET;

    if (secretKey && signature) {
      const hash = crypto.createHmac('sha256', secretKey).update(JSON.stringify(req.body)).digest('hex');
      if (hash !== signature) {
        return res.status(401).json({ error: 'Invalid Arkesel webhook signature' });
      }
    }

    const { id, recipient, status, delivery_status } = req.body || {};
    const finalStatus = (delivery_status || status || 'DELIVERED').toUpperCase();

    // Update matching notification log if message ID or recipient matches
    if (id || recipient) {
      db.prepare(
        `UPDATE notification_logs 
         SET status = ?, provider_response = json_set(provider_response, '$.webhook', json(?))
         WHERE (payload LIKE ? OR recipient = ?) AND channel = 'SMS'
         ORDER BY created_at DESC LIMIT 1`
      ).run(finalStatus, JSON.stringify(req.body), `%${id}%`, recipient);
    }

    return res.status(200).json({ status: 'success' });
  } catch (err) {
    console.error('Arkesel webhook processing error:', err);
    return res.status(500).json({ error: err.message });
  }
});

router.post('/webhooks/momo', (req, res) => {
  try {
    const result = applyMomoWebhook({
      providerRef: req.body.providerRef,
      status: req.body.status || 'SUCCESS',
      signature: req.headers['x-momo-signature'] || req.body.signature,
    });
    res.json(result);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

module.exports = router;

