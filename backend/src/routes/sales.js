const express = require('express');
const db = require('../db/database');
const { authRequired, requireRoles, branchWhere } = require('../middleware/auth');
const {
  createSale,
  getSaleDetail,
  voidSale,
  refreshMomoPayment,
  submitMomoOtp,
  getStoreProfile,
} = require('../services/salesService');
const { sendReceipt, logNotification } = require('../services/communications');

const router = express.Router();

router.post('/payments/:paymentId/refresh', authRequired, async (req, res) => {
  try {
    const sale = await refreshMomoPayment(req.params.paymentId, req.user.id);
    res.json({ sale, store: getStoreProfile() });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/payments/:paymentId/submit-otp', authRequired, async (req, res) => {
  try {
    const { otp } = req.body;
    if (!otp) {
      return res.status(400).json({ error: 'OTP code is required' });
    }
    const sale = await submitMomoOtp(req.params.paymentId, otp, req.user.id);
    res.json({ sale, store: getStoreProfile() });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});


router.get('/', authRequired, (req, res) => {
  const { status, method, from, to, cashierId } = req.query;
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  let sql = `
    SELECT s.*, COALESCE(s.cashier_name, u.name, 'Staff Member') AS cashier_name,
      (
        SELECT CASE
          WHEN COUNT(DISTINCT p.method) > 1 THEN 'SPLIT'
          ELSE MAX(p.method)
        END
        FROM payments p
        WHERE p.sale_id = s.id AND p.status = 'SUCCESS'
      ) AS payment_method
    FROM sales s
    LEFT JOIN users u ON u.id = s.cashier_id
    WHERE 1=1
  `;
  const params = [];

  // Multi-Tenant Isolation: strictly filter sales by shop_id (PDF Level 3 enforcement)
  const tenantScope = req.tenantWhere('s.shop_id');
  sql += tenantScope.sql;
  params.push(...tenantScope.params);

  if (req.user.role === 'CASHIER') {
    sql += ` AND s.cashier_id = ?`;
    params.push(req.user.id);
  } else {
    // Managers see their branch only; admins see all unless they entered a branch
    const scope = branchWhere(req, 's.branch_id');
    sql += scope.sql;
    params.push(...scope.params);
    if (cashierId) {
      sql += ` AND s.cashier_id = ?`;
      params.push(cashierId);
    }
  }

  if (status) {
    sql += ` AND s.status = ?`;
    params.push(status);
  }
  if (from) {
    sql += ` AND date(s.created_at) >= date(?)`;
    params.push(from);
  }
  if (to) {
    sql += ` AND date(s.created_at) <= date(?)`;
    params.push(to);
  }
  if (method) {
    sql += ` AND EXISTS (
      SELECT 1 FROM payments p
      WHERE p.sale_id = s.id AND p.status = 'SUCCESS' AND (
        (? = 'SPLIT' AND (SELECT COUNT(DISTINCT method) FROM payments WHERE sale_id = s.id AND status = 'SUCCESS') > 1)
        OR (? != 'SPLIT' AND p.method = ? AND (SELECT COUNT(DISTINCT method) FROM payments WHERE sale_id = s.id AND status = 'SUCCESS') = 1)
      )
    )`;
    params.push(method, method, method);
  }

  sql += ` ORDER BY s.created_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  const sales = db.prepare(sql).all(...params);
  res.json({ sales, limit, offset });
});

router.get('/:id', authRequired, (req, res) => {
  const sale = getSaleDetail(req.params.id);
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (req.shopId && sale.shop_id && sale.shop_id !== req.shopId) {
    return res.status(403).json({ error: 'Access denied: sale belongs to another shop' });
  }
  if (req.user.role === 'CASHIER' && sale.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  if (req.user.role === 'MANAGER' && (sale.branch_id || null) !== (req.branchId || null)) {
    return res.status(403).json({ error: 'Access denied' });
  }
  res.json({ sale, store: getStoreProfile(req.shopId) });
});

router.post('/', authRequired, async (req, res) => {
  try {
    const sale = await createSale({
      cashierId: req.user.id,
      shopId: req.shopId,
      branchId: req.branchId,
      items: req.body.items,
      discount: req.body.discount,
      customerPhone: req.body.customerPhone,
      customerEmail: req.body.customerEmail,
      payment: req.body.payment,
    });
    res.status(201).json({ sale, store: getStoreProfile(req.shopId) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/:id/void', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const sale = voidSale(req.params.id, req.user.id, req.body.reason);
    res.json({ sale });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/:id/resend-receipt', authRequired, async (req, res) => {
  const sale = getSaleDetail(req.params.id);
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (req.user.role === 'CASHIER' && sale.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  if (!['PAID', 'FULFILLED'].includes(sale.status)) {
    return res.status(400).json({ error: 'Sale is not paid' });
  }

  const { customerPhone, customerEmail } = req.body || {};
  if (customerPhone !== undefined || customerEmail !== undefined) {
    const newPhone = customerPhone !== undefined ? (customerPhone?.trim() || null) : sale.customer_phone;
    const newEmail = customerEmail !== undefined ? (customerEmail?.trim() || null) : sale.customer_email;
    db.prepare(
      `UPDATE sales SET customer_phone = ?, customer_email = ? WHERE id = ?`
    ).run(newPhone, newEmail, sale.id);
    sale.customer_phone = newPhone;
    sale.customer_email = newEmail;
  }

  const store = getStoreProfile();
  const results = await sendReceipt({
    sale,
    storeName: store.store_name,
    targetPhone: sale.customer_phone,
    targetEmail: sale.customer_email,
  });

  logNotification({
    eventType: 'sale.receipt_resend',
    channel: 'INTERNAL',
    recipient: req.user.email,
    payload: {
      saleId: sale.id,
      receiptNo: sale.receipt_no,
      targetPhone: sale.customer_phone,
      targetEmail: sale.customer_email,
    },
    status: 'ACCEPTED',
    providerResponse: { by: req.user.id },
    saleId: sale.id,
  });

  res.json({ ok: true, results, sale, store });
});

module.exports = router;
