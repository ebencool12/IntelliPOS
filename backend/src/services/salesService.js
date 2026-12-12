const { v4: uuid } = require('uuid');
const db = require('../db/database');
const { getPaymentProvider } = require('./momoProvider');
const { sendReceipt, sendLowStockAlert } = require('./communications');

function nextReceiptNo() {
  const row = db.prepare(`SELECT COUNT(*) AS c FROM sales`).get();
  const n = (row?.c || 0) + 1;
  return `RCP-${String(n).padStart(6, '0')}`;
}

function getSetting(key, fallback = '') {
  const row = db.prepare(`SELECT value FROM store_settings WHERE key = ?`).get(key);
  return row ? row.value : fallback;
}

function audit(actorId, action, entity, entityId, metadata = {}, shopId = null) {
  if (!shopId && actorId) {
    try {
      shopId = db.prepare(`SELECT shop_id FROM users WHERE id = ?`).get(actorId)?.shop_id || null;
    } catch {}
  }
  db.prepare(
    `INSERT INTO audit_logs (id, shop_id, actor_id, action, entity, entity_id, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(uuid(), shopId || null, actorId || null, action, entity, entityId || null, JSON.stringify(metadata));
}

function getSaleDetail(saleId) {
  const sale = db.prepare(
    `SELECT s.*, COALESCE(s.cashier_name, u.name, 'Staff Member') AS cashier_name
     FROM sales s LEFT JOIN users u ON u.id = s.cashier_id
     WHERE s.id = ?`
  ).get(saleId);
  if (!sale) return null;
  const items = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`).all(saleId);
  const payments = db
    .prepare(`SELECT * FROM payments WHERE sale_id = ? ORDER BY created_at`)
    .all(saleId)
    .map((p) => {
      let raw = null;
      try {
        raw = p.raw_payload ? JSON.parse(p.raw_payload) : null;
      } catch {
        raw = p.raw_payload;
      }
      return { ...p, raw };
    });
  return { ...sale, items, payments };
}

function decrementStock(saleId, actorId) {
  const items = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`).all(saleId);
  const sale = db.prepare(`SELECT branch_id, shop_id, cashier_id FROM sales WHERE id = ?`).get(saleId);
  const effectiveActorId = actorId || sale?.cashier_id || null;
  const lowStockProducts = [];
  const update = db.prepare(
    `UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ?`
  );
  const move = db.prepare(
    `INSERT INTO stock_movements (id, shop_id, product_id, change_qty, reason, reference_id, branch_id, actor_id, unit_cost)
     VALUES (?, ?, ?, ?, 'SALE', ?, ?, ?, ?)`
  );

  for (const item of items) {
    update.run(item.qty, item.product_id);
    move.run(
      uuid(), sale?.shop_id || null, item.product_id, -item.qty, saleId,
      sale?.branch_id || null, effectiveActorId, item.unit_cost ?? null
    );
    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(item.product_id);
    if (product && product.stock_qty <= product.reorder_level) {
      lowStockProducts.push(product);
    }
  }
  return lowStockProducts;
}

function finalizeSale(saleId, actorId) {
  const sale = db.prepare(`SELECT * FROM sales WHERE id = ?`).get(saleId);
  if (!sale) throw new Error('Sale not found');
  if (sale.status === 'PAID' || sale.status === 'FULFILLED') return getSaleDetail(saleId);

  const txn = db.transaction(() => {
    db.prepare(
      `UPDATE sales SET status = 'PAID', updated_at = datetime('now') WHERE id = ?`
    ).run(saleId);
    db.prepare(
      `UPDATE payments SET status = 'SUCCESS', finalised = 1, updated_at = datetime('now')
       WHERE sale_id = ? AND status IN ('PENDING','SUCCESS')`
    ).run(saleId);
    return decrementStock(saleId, actorId);
  });

  const lowStockProducts = txn();
  const detail = getSaleDetail(saleId);
  const storeName = getSetting('store_name', process.env.STORE_NAME || 'IntelliPOS');

  setImmediate(() => {
    sendReceipt({ sale: detail, storeName });
    if (lowStockProducts.length) {
      const managers = db
        .prepare(`SELECT email FROM users WHERE role IN ('ADMIN','MANAGER') AND status = 'ACTIVE'`)
        .all();
      for (const product of lowStockProducts) {
        sendLowStockAlert({ product, managers });
      }
    }
  });

  audit(actorId, 'SALE_PAID', 'sale', saleId, { receiptNo: detail.receipt_no });
  return detail;
}

function createSale({ cashierId, shopId, branchId, items, discount = 0, customerPhone, customerEmail, payment }) {
  if (!items?.length) throw new Error('Cart is empty');

  // Resolve shop_id and branch_id
  if (!shopId) {
    shopId = db.prepare(`SELECT shop_id FROM users WHERE id = ?`).get(cashierId)?.shop_id || null;
  }
  if (!branchId) {
    branchId = db.prepare(`SELECT branch_id FROM users WHERE id = ?`).get(cashierId)?.branch_id || null;
  }

  const productStmt = db.prepare(`SELECT * FROM products WHERE id = ? AND is_active = 1`);
  const lineItems = [];
  let subtotal = 0;

  for (const line of items) {
    const product = productStmt.get(line.productId);
    if (!product) throw new Error(`Product not found: ${line.productId}`);
    if (product.stock_qty < line.qty) {
      throw new Error(`Insufficient stock for ${product.name}. Available: ${product.stock_qty}`);
    }
    const lineTotal = Number(product.price) * Number(line.qty);
    subtotal += lineTotal;
    lineItems.push({
      product,
      qty: Number(line.qty),
      unitPrice: Number(product.price),
      unitCost: Number(product.cost || 0),
      lineTotal,
    });
  }

  const taxRate = Number(getSetting('tax_rate', process.env.TAX_RATE || '0'));
  const discountAmt = Math.max(0, Number(discount) || 0);
  const taxable = Math.max(0, subtotal - discountAmt);
  const tax = Number((taxable * taxRate).toFixed(2));
  const total = Number((taxable + tax).toFixed(2));

  const method = payment?.method || 'CASH';
  const saleId = uuid();
  const receiptNo = nextReceiptNo();

  const insertSaleStmt = db.prepare(
    `INSERT INTO sales
     (id, shop_id, receipt_no, cashier_id, subtotal, discount, tax, total, status, customer_phone, customer_email, branch_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertSale = {
    run: (rNo, cId, sTot, disc, tx, tot, stat, cPhone, cEmail) =>
      insertSaleStmt.run(saleId, shopId || null, rNo, cId, sTot, disc, tx, tot, stat, cPhone, cEmail, branchId || null),
  };
  const insertItem = db.prepare(
    `INSERT INTO sale_items
     (id, sale_id, product_id, product_name, sku, qty, unit_price, unit_cost, line_total)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPayment = db.prepare(
    `INSERT INTO payments
     (id, sale_id, method, amount, status, provider, provider_ref, phone, amount_tendered, change_due, raw_payload)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  if (method === 'CASH') {
    const tendered = Number(payment.amountTendered ?? total);
    if (tendered < total) throw new Error('Amount tendered is less than total');
    const changeDue = Number((tendered - total).toFixed(2));

    const run = db.transaction(() => {
      insertSale.run(
        saleId, receiptNo, cashierId, subtotal, discountAmt, tax, total,
        'PAYMENT_PENDING', customerPhone || null, customerEmail || null
      );
      for (const li of lineItems) {
        insertItem.run(
          uuid(), saleId, li.product.id, li.product.name, li.product.sku,
          li.qty, li.unitPrice, li.unitCost, li.lineTotal
        );
      }
      insertPayment.run(
        uuid(), saleId, 'CASH', total, 'SUCCESS', 'internal', null, null,
        tendered, changeDue, JSON.stringify({ tendered, changeDue })
      );
    });
    run();
    return finalizeSale(saleId, cashierId);
  }

  if (method === 'MANUAL_MOMO') {
    // Customer paid directly to the shop's own MoMo wallet (outside Paystack).
    const reference = String(payment.reference || '').trim() || null;
    const phone = String(payment.phone || '').trim() || null;

    const run = db.transaction(() => {
      insertSale.run(
        saleId, receiptNo, cashierId, subtotal, discountAmt, tax, total,
        'PAYMENT_PENDING', customerPhone || phone, customerEmail || null
      );
      for (const li of lineItems) {
        insertItem.run(
          uuid(), saleId, li.product.id, li.product.name, li.product.sku,
          li.qty, li.unitPrice, li.unitCost, li.lineTotal
        );
      }
      insertPayment.run(
        uuid(), saleId, 'MANUAL_MOMO', total, 'SUCCESS', 'manual', null, phone,
        null, null, JSON.stringify({ manual: true, reference, note: 'Paid to shop MoMo wallet (not via Paystack)' })
      );
    });
    run();
    return finalizeSale(saleId, cashierId);
  }

  if (method === 'MOMO') {
    if (!payment.phone) throw new Error('Customer MoMo phone number is required');

    const paymentId = uuid();
    const provider = getPaymentProvider();

    const run = db.transaction(() => {
      insertSale.run(
        saleId, receiptNo, cashierId, subtotal, discountAmt, tax, total,
        'PAYMENT_PENDING', customerPhone || payment.phone, customerEmail || null
      );
      for (const li of lineItems) {
        insertItem.run(
          uuid(), saleId, li.product.id, li.product.name, li.product.sku,
          li.qty, li.unitPrice, li.unitCost, li.lineTotal
        );
      }
    });
    run();

    return (async () => {
      const initiation = await provider.initiateCollection({
        amount: total,
        phone: payment.phone,
        paymentId,
      });

      insertPayment.run(
        paymentId, saleId, 'MOMO', total, initiation.status, provider.name,
        initiation.providerRef, payment.phone, null, null,
        JSON.stringify(initiation)
      );

      if (initiation.status === 'SUCCESS') {
        return finalizeSale(saleId, cashierId);
      }

      if (initiation.status === 'FAILED' || initiation.status === 'EXPIRED') {
        db.prepare(
          `UPDATE sales SET status = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(initiation.status, saleId);
      }

      return getSaleDetail(saleId);
    })();
  }

  if (method === 'SPLIT') {
    const cashAmount = Number(payment.cashAmount || 0);
    const momoAmount = Number(payment.momoAmount || 0);
    if (Number((cashAmount + momoAmount).toFixed(2)) !== total) {
      throw new Error('Split amounts must equal sale total');
    }
    if (!payment.phone) throw new Error('MoMo phone is required for split payment');

    const momoPaymentId = uuid();
    const provider = getPaymentProvider();

    const run = db.transaction(() => {
      insertSale.run(
        saleId, receiptNo, cashierId, subtotal, discountAmt, tax, total,
        'PAYMENT_PENDING', customerPhone || payment.phone, customerEmail || null
      );
      for (const li of lineItems) {
        insertItem.run(
          uuid(), saleId, li.product.id, li.product.name, li.product.sku,
          li.qty, li.unitPrice, li.unitCost, li.lineTotal
        );
      }
      insertPayment.run(
        uuid(), saleId, 'CASH', cashAmount, 'SUCCESS', 'internal', null, null,
        cashAmount, 0, JSON.stringify({ split: true })
      );
    });
    run();

    return (async () => {
      const initiation = await provider.initiateCollection({
        amount: momoAmount,
        phone: payment.phone,
        paymentId: momoPaymentId,
      });
      insertPayment.run(
        momoPaymentId, saleId, 'MOMO', momoAmount, initiation.status, provider.name,
        initiation.providerRef, payment.phone, null, null, JSON.stringify(initiation)
      );

      if (initiation.status === 'SUCCESS') {
        return finalizeSale(saleId, cashierId);
      }
      db.prepare(
        `UPDATE sales SET status = 'PAYMENT_PENDING', updated_at = datetime('now') WHERE id = ?`
      ).run(saleId);
      return getSaleDetail(saleId);
    })();
  }

  throw new Error('Unsupported payment method');
}

async function refreshMomoPayment(paymentId, actorId) {
  const payment = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(paymentId);
  if (!payment) throw new Error('Payment not found');
  if (payment.method !== 'MOMO') throw new Error('Not a MoMo payment');
  if (payment.finalised) return getSaleDetail(payment.sale_id);

  const provider = getPaymentProvider();
  const result = await provider.getStatus(payment.provider_ref, payment.created_at);

  db.prepare(
    `UPDATE payments SET status = ?, updated_at = datetime('now'), raw_payload = ?
     WHERE id = ?`
  ).run(result.status, JSON.stringify(result), paymentId);

  if (result.status === 'SUCCESS') {
    return finalizeSale(payment.sale_id, actorId);
  }

  if (result.status === 'FAILED' || result.status === 'EXPIRED') {
    db.prepare(
      `UPDATE sales SET status = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(result.status, payment.sale_id);
  }

  return getSaleDetail(payment.sale_id);
}

async function submitMomoOtp(paymentId, otp, actorId) {
  const payment = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(paymentId);
  if (!payment) throw new Error('Payment not found');
  if (payment.method !== 'MOMO') throw new Error('Not a MoMo payment');
  if (payment.finalised) return getSaleDetail(payment.sale_id);

  const provider = getPaymentProvider();
  if (typeof provider.submitOtp !== 'function') {
    throw new Error('Active payment provider does not support OTP verification');
  }

  const result = await provider.submitOtp({
    reference: payment.provider_ref,
    otp,
  });

  db.prepare(
    `UPDATE payments SET status = ?, updated_at = datetime('now'), raw_payload = ?
     WHERE id = ?`
  ).run(result.status, JSON.stringify(result), paymentId);

  if (result.status === 'SUCCESS') {
    return finalizeSale(payment.sale_id, actorId);
  }

  if (result.status === 'FAILED') {
    db.prepare(
      `UPDATE sales SET status = 'PAYMENT_PENDING', updated_at = datetime('now') WHERE id = ?`
    ).run(payment.sale_id);
    const err = new Error(result.message || 'OTP verification failed. Please check the code.');
    err.status = 400;
    throw err;
  }

  return getSaleDetail(payment.sale_id);
}


function applyMomoWebhook({ providerRef, status, signature }) {
  if (signature !== (process.env.MOMO_WEBHOOK_SECRET || 'mock-secret')) {
    const err = new Error('Invalid webhook signature');
    err.status = 401;
    throw err;
  }

  const payment = db.prepare(`SELECT * FROM payments WHERE provider_ref = ?`).get(providerRef);
  if (!payment) {
    const err = new Error('Payment not found');
    err.status = 404;
    throw err;
  }

  // Idempotent: already finalised
  if (payment.finalised) {
    return { ok: true, duplicate: true, sale: getSaleDetail(payment.sale_id) };
  }

  db.prepare(
    `UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(status, payment.id);

  if (status === 'SUCCESS') {
    const sale = finalizeSale(payment.sale_id, null);
    return { ok: true, duplicate: false, sale };
  }

  db.prepare(
    `UPDATE sales SET status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(status, payment.sale_id);

  return { ok: true, duplicate: false, sale: getSaleDetail(payment.sale_id) };
}

function voidSale(saleId, actorId, reason) {
  const trimmed = String(reason || '').trim();
  if (!trimmed) throw new Error('Void reason is required');

  const sale = db.prepare(`SELECT * FROM sales WHERE id = ?`).get(saleId);
  if (!sale) throw new Error('Sale not found');
  if (sale.status === 'VOIDED') throw new Error('Sale already voided');
  if (!['PAID', 'FULFILLED'].includes(sale.status)) {
    throw new Error('Only paid sales can be voided');
  }

  const items = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`).all(saleId);
  const txn = db.transaction(() => {
    for (const item of items) {
      db.prepare(
        `UPDATE products SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?`
      ).run(item.qty, item.product_id);
      db.prepare(
        `INSERT INTO stock_movements (id, shop_id, product_id, change_qty, reason, reference_id, branch_id, actor_id, unit_cost)
         VALUES (?, ?, ?, ?, 'VOID', ?, ?, ?, ?)`
      ).run(uuid(), sale.shop_id || null, item.product_id, item.qty, saleId, sale.branch_id || null, actorId || null, item.unit_cost ?? null);
    }
    db.prepare(
      `UPDATE sales SET status = 'VOIDED', void_reason = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(trimmed, saleId);
  });
  txn();
  audit(actorId, 'SALE_VOIDED', 'sale', saleId, {
    reason: trimmed,
    receiptNo: sale.receipt_no,
    amount: sale.total,
  });
  return getSaleDetail(saleId);
}

function getStoreProfile(shopId = null) {
  const shop = shopId ? db.prepare(`SELECT name, currency FROM shops WHERE id = ?`).get(shopId) : null;
  return {
    store_name: shop?.name || getSetting('store_name', process.env.STORE_NAME || 'IntelliPOS'),
    store_phone: getSetting('store_phone', ''),
    store_address: getSetting('store_address', ''),
    currency: shop?.currency || getSetting('currency', process.env.CURRENCY || 'GHS'),
    tax_rate: getSetting('tax_rate', process.env.TAX_RATE || '0'),
    receipt_footer: getSetting('receipt_footer', 'Thank you for your purchase.'),
  };
}

module.exports = {
  createSale,
  getSaleDetail,
  refreshMomoPayment,
  submitMomoOtp,
  applyMomoWebhook,
  voidSale,
  finalizeSale,
  getSetting,
  getStoreProfile,
  audit,
};

