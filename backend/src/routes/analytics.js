const express = require('express');
const db = require('../db/database');
const { authRequired, requireRoles, branchWhere } = require('../middleware/auth');

const router = express.Router();

function periodClause(from, to) {
  const params = [];
  let sql = ` s.status IN ('PAID','FULFILLED') `;
  if (from) {
    sql += ` AND date(s.created_at) >= date(?) `;
    params.push(from);
  }
  if (to) {
    sql += ` AND date(s.created_at) <= date(?) `;
    params.push(to);
  }
  return { sql, params };
}

/**
 * Resolves the date range (?range=all => no date limits) and the branch scope
 * for the request, returning a ready-to-use WHERE fragment on alias `s`.
 */
function scoped(req) {
  const all = req.query.range === 'all';
  const today = new Date().toISOString().slice(0, 10);
  const from = all ? null : req.query.from || today;
  const to = all ? null : req.query.to || from;
  const period = periodClause(from, to);
  const scope = branchWhere(req, 's.branch_id');
  const tenantScope = req.tenantWhere('s.shop_id');
  return {
    from,
    to,
    all,
    sql: period.sql + scope.sql + tenantScope.sql,
    params: [...period.params, ...scope.params, ...tenantScope.params],
  };
}

function buildInsights({ totalSales, yesterdayTotal, topProduct, momoShare, lowStockCount, transactionCount }) {
  const insights = [];

  if (totalSales > 0 && yesterdayTotal > 0) {
    const pct = ((totalSales - yesterdayTotal) / yesterdayTotal) * 100;
    insights.push(
      pct >= 0
        ? `Revenue is ${pct.toFixed(1)}% higher than yesterday.`
        : `Revenue is ${Math.abs(pct).toFixed(1)}% lower than yesterday.`
    );
  } else if (totalSales > 0) {
    insights.push('Sales activity is underway for the selected period.');
  } else {
    insights.push('No paid sales recorded for the selected period yet.');
  }

  if (topProduct && totalSales > 0) {
    const share = (Number(topProduct.revenue) / totalSales) * 100;
    insights.push(
      `${topProduct.name} accounts for ${share.toFixed(1)}% of period revenue (${topProduct.quantity} sold).`
    );
  }

  if (transactionCount > 0) {
    insights.push(`Mobile Money share is ${momoShare.toFixed(1)}% of successful payment value.`);
  }

  if (lowStockCount > 0) {
    insights.push(
      `${lowStockCount} product${lowStockCount === 1 ? '' : 's'} ${lowStockCount === 1 ? 'is' : 'are'} at or below reorder level.`
    );
  } else if (transactionCount > 0) {
    insights.push('Inventory looks healthy — no products are below reorder level.');
  }

  return insights.slice(0, 5);
}

router.get('/overview', authRequired, (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const summary = db.prepare(
    `SELECT
       COALESCE(SUM(s.total),0) AS totalSales,
       COUNT(*) AS transactionCount,
       COALESCE(AVG(s.total),0) AS averageTicket
     FROM sales s
     WHERE ${sql}`
  ).get(...params);

  const prodScope = branchWhere(req, 'branch_id');
  const prodTenantScope = req.tenantWhere('shop_id');
  const saleScope = branchWhere(req, 's.branch_id');
  const saleTenantScope = req.tenantWhere('s.shop_id');

  const lowStock = db.prepare(
    `SELECT COUNT(*) AS c FROM products
     WHERE is_active = 1 AND stock_qty <= reorder_level ${prodScope.sql} ${prodTenantScope.sql}`
  ).get(...prodScope.params, ...prodTenantScope.params);

  const outOfStock = db.prepare(
    `SELECT COUNT(*) AS c FROM products WHERE is_active = 1 AND stock_qty <= 0 ${prodScope.sql} ${prodTenantScope.sql}`
  ).get(...prodScope.params, ...prodTenantScope.params);

  const yesterday = db.prepare(
    `SELECT COALESCE(SUM(s.total),0) AS total
     FROM sales s
     WHERE s.status IN ('PAID','FULFILLED')
       AND date(s.created_at) = date('now', '-1 day') ${saleScope.sql} ${saleTenantScope.sql}`
  ).get(...saleScope.params, ...saleTenantScope.params);

  const topProduct = db.prepare(
    `SELECT si.product_name AS name, SUM(si.qty) AS quantity, SUM(si.line_total) AS revenue
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${sql}
     GROUP BY si.product_id, si.product_name
     ORDER BY revenue DESC
     LIMIT 1`
  ).get(...params);

  const pay = db.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN p.method = 'MOMO' THEN p.amount ELSE 0 END),0) AS momo,
       COALESCE(SUM(p.amount),0) AS all_amt
     FROM payments p
     JOIN sales s ON s.id = p.sale_id
     WHERE p.status = 'SUCCESS' AND ${sql}`
  ).get(...params);

  const totalSales = Number(summary.totalSales);
  const momoShare = Number(pay.all_amt) > 0 ? (Number(pay.momo) / Number(pay.all_amt)) * 100 : 0;
  const insights = buildInsights({
    totalSales,
    yesterdayTotal: Number(yesterday.total),
    topProduct,
    momoShare,
    lowStockCount: lowStock.c,
    transactionCount: summary.transactionCount,
  });

  res.json({
    from,
    to,
    totalSales,
    transactionCount: summary.transactionCount,
    averageTicket: Number(summary.averageTicket),
    lowStockCount: lowStock.c,
    outOfStockCount: outOfStock.c,
    momoShare,
    insight: insights[0],
    insights,
  });
});

router.get('/sales-trend', authRequired, (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const rows = db.prepare(
    `SELECT strftime('%H:00', s.created_at) AS hour,
            COALESCE(SUM(s.total),0) AS total,
            COUNT(*) AS count
     FROM sales s
     WHERE ${sql}
     GROUP BY strftime('%H', s.created_at)
     ORDER BY hour`
  ).all(...params);

  res.json({ trend: rows });
});

router.get('/top-products', authRequired, (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const rows = db.prepare(
    `SELECT si.product_name AS name, si.sku,
            SUM(si.qty) AS quantity,
            SUM(si.line_total) AS revenue
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${sql}
     GROUP BY si.product_id, si.product_name, si.sku
     ORDER BY revenue DESC
     LIMIT 5`
  ).all(...params);

  res.json({ products: rows });
});

router.get('/payment-mix', authRequired, (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const rows = db.prepare(
    `SELECT p.method AS method, COALESCE(SUM(p.amount),0) AS amount, COUNT(*) AS count
     FROM payments p
     JOIN sales s ON s.id = p.sale_id
     WHERE p.status = 'SUCCESS' AND ${sql}
     GROUP BY p.method`
  ).all(...params);

  res.json({ mix: rows });
});

router.get('/category-sales', authRequired, (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const rows = db.prepare(
    `SELECT COALESCE(c.name, 'Uncategorised') AS category,
            COUNT(si.id) AS itemCount,
            SUM(si.qty) AS quantity,
            COALESCE(SUM(si.line_total), 0) AS revenue
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE ${sql}
     GROUP BY c.name
     ORDER BY revenue DESC`
  ).all(...params);

  res.json({ categories: rows });
});

router.get('/cashier-performance', authRequired, (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const rows = db.prepare(
    `SELECT u.id, u.name, u.email,
            COUNT(s.id) AS transactions,
            COALESCE(SUM(s.total), 0) AS revenue,
            COALESCE(AVG(s.total), 0) AS averageTicket
     FROM sales s
     JOIN users u ON u.id = s.cashier_id
     WHERE ${sql}
     GROUP BY u.id, u.name, u.email
     ORDER BY revenue DESC`
  ).all(...params);

  res.json({ cashiers: rows });
});

router.get('/low-stock', authRequired, requireRoles('ADMIN', 'MANAGER', 'CASHIER'), (req, res) => {
  const scope = branchWhere(req, 'branch_id');
  const tenantScope = req.tenantWhere('shop_id');
  const products = db.prepare(
    `SELECT * FROM products
     WHERE is_active = 1 AND stock_qty <= reorder_level ${scope.sql} ${tenantScope.sql}
     ORDER BY stock_qty ASC`
  ).all(...scope.params, ...tenantScope.params);
  res.json({ products });
});

router.get('/end-of-day', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  req.query.from = date;
  req.query.to = date;
  const { sql, params } = scoped(req);
  const salesScope = branchWhere(req, 'branch_id');
  const prodScope = branchWhere(req, 'branch_id');

  const summary = db.prepare(
    `SELECT
       COALESCE(SUM(s.total),0) AS revenue,
       COUNT(*) AS transactions,
       COALESCE(AVG(s.total),0) AS averageTicket
     FROM sales s
     WHERE ${sql}`
  ).get(...params);

  const paymentMix = db.prepare(
    `SELECT p.method AS method, COALESCE(SUM(p.amount),0) AS amount, COUNT(*) AS count
     FROM payments p
     JOIN sales s ON s.id = p.sale_id
     WHERE p.status = 'SUCCESS' AND ${sql}
     GROUP BY p.method`
  ).all(...params);

  const voids = db.prepare(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total),0) AS value
     FROM sales
     WHERE status = 'VOIDED' AND date(created_at) = date(?) ${salesScope.sql} ${req.tenantWhere('shop_id').sql}`
  ).get(date, ...salesScope.params, ...req.tenantWhere('shop_id').params);

  const topProducts = db.prepare(
    `SELECT si.product_name AS name, si.sku,
            SUM(si.qty) AS quantity, SUM(si.line_total) AS revenue
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${sql}
     GROUP BY si.product_id, si.product_name, si.sku
     ORDER BY revenue DESC
     LIMIT 5`
  ).all(...params);

  const lowStockCount = db.prepare(
    `SELECT COUNT(*) AS c FROM products WHERE is_active = 1 AND stock_qty <= reorder_level ${prodScope.sql} ${req.tenantWhere('shop_id').sql}`
  ).get(...prodScope.params, ...req.tenantWhere('shop_id').params).c;

  const cashiers = db.prepare(
    `SELECT u.id, u.name,
            COUNT(s.id) AS transactions,
            COALESCE(SUM(s.total),0) AS revenue
     FROM sales s
     JOIN users u ON u.id = s.cashier_id
     WHERE ${sql}
     GROUP BY u.id, u.name
     ORDER BY revenue DESC`
  ).all(...params);

  res.json({
    date,
    revenue: Number(summary.revenue),
    transactions: summary.transactions,
    averageTicket: Number(summary.averageTicket),
    paymentMix,
    voids: { count: voids.count, value: Number(voids.value) },
    topProducts,
    lowStockCount,
    cashiers,
  });
});

// =====================================================================
// PROFIT ANALYTICS ENDPOINTS
// =====================================================================

// Profit Overview: total revenue, total cost, total profit for a period
router.get('/profit-overview', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(si.line_total), 0) AS totalRevenue,
      COALESCE(SUM(si.unit_cost * si.qty), 0) AS totalCost,
      COALESCE(SUM(si.line_total - (si.unit_cost * si.qty)), 0) AS totalProfit,
      COUNT(DISTINCT s.id) AS transactionCount,
      COALESCE(SUM(si.qty), 0) AS totalUnitsSold
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE ${sql}
  `).get(...params);

  const profitMargin = Number(summary.totalRevenue) > 0
    ? (Number(summary.totalProfit) / Number(summary.totalRevenue)) * 100
    : 0;

  res.json({
    from,
    to,
    totalRevenue: Number(summary.totalRevenue),
    totalCost: Number(summary.totalCost),
    totalProfit: Number(summary.totalProfit),
    profitMargin: Number(profitMargin.toFixed(2)),
    transactionCount: summary.transactionCount,
    totalUnitsSold: summary.totalUnitsSold,
  });
});

// Profit Breakdown: every item sold in the period with per-unit profit
router.get('/profit-breakdown', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  const { from, to, sql, params } = scoped(req);

  const items = db.prepare(`
    SELECT
      si.product_id,
      si.product_name AS name,
      si.sku,
      COALESCE(c.name, 'Uncategorised') AS category,
      SUM(si.qty) AS totalQty,
      si.unit_price AS sellingPrice,
      si.unit_cost AS costPrice,
      (si.unit_price - si.unit_cost) AS grossProfitPerUnit,
      SUM(si.line_total) AS totalRevenue,
      SUM(si.unit_cost * si.qty) AS totalCostValue,
      SUM(si.line_total - (si.unit_cost * si.qty)) AS totalProfit
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    LEFT JOIN products p ON p.id = si.product_id
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE ${sql}
    GROUP BY si.product_id, si.product_name, si.sku, si.unit_price, si.unit_cost
    ORDER BY totalProfit DESC
  `).all(...params);

  // Also provide per-transaction detail if requested
  const detail = req.query.detail === 'true';
  let transactions = [];
  if (detail) {
    transactions = db.prepare(`
      SELECT
        s.id AS saleId,
        s.receipt_no AS receiptNo,
        s.created_at AS date,
        u.name AS cashierName,
        si.product_name AS productName,
        si.sku,
        si.qty,
        si.unit_price AS sellingPrice,
        si.unit_cost AS costPrice,
        si.line_total AS revenue,
        (si.unit_cost * si.qty) AS cost,
        (si.line_total - (si.unit_cost * si.qty)) AS profit
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN users u ON u.id = s.cashier_id
      WHERE ${sql}
      ORDER BY s.created_at DESC
    `).all(...params);
  }

  res.json({ items, transactions, from, to });
});

// Profit Trend: profit aggregated by day/week/month
router.get('/profit-trend', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  const period = req.query.period || 'day'; // 'day', 'week', 'month', 'year'
  const { from, to, sql, params } = scoped(req);

  let dateExpr;
  switch (period) {
    case 'week':
      dateExpr = `strftime('%Y-W%W', s.created_at)`;
      break;
    case 'month':
      dateExpr = `strftime('%Y-%m', s.created_at)`;
      break;
    case 'year':
      dateExpr = `strftime('%Y', s.created_at)`;
      break;
    default:
      dateExpr = `date(s.created_at)`;
  }

  const trend = db.prepare(`
    SELECT
      ${dateExpr} AS period,
      COALESCE(SUM(si.line_total), 0) AS revenue,
      COALESCE(SUM(si.unit_cost * si.qty), 0) AS cost,
      COALESCE(SUM(si.line_total - (si.unit_cost * si.qty)), 0) AS profit,
      COUNT(DISTINCT s.id) AS transactions,
      SUM(si.qty) AS unitsSold
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE ${sql}
    GROUP BY ${dateExpr}
    ORDER BY period ASC
  `).all(...params);

  res.json({ trend, from, to, period });
});

module.exports = router;
