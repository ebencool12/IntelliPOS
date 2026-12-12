const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');
const db = require('../db/database');
const { authRequired, requireRoles } = require('../middleware/auth');
const { audit } = require('../services/salesService');

const router = express.Router();

// GET all branches scoped to tenant
router.get('/', authRequired, (req, res) => {
  const isSuperAdmin = req.user.role === 'SUPERADMIN';
  const isShopAdmin = req.user.role === 'ADMIN' && !req.user.branch_id;
  const isManager = req.user.role === 'MANAGER';
  const canSeeAllBranches = isSuperAdmin || isShopAdmin || isManager;

  const onlyOwn = !canSeeAllBranches && Boolean(req.user.branch_id);
  const tenantScope = req.tenantWhere('b.shop_id');
  const userTenantScope = req.tenantWhere('u.shop_id');
  const prodTenantScope = req.tenantWhere('p.shop_id');
  const saleTenantScope = req.tenantWhere('s.shop_id');

  const branches = db.prepare(`
    SELECT b.*,
      (SELECT COUNT(*) FROM users u WHERE u.branch_id = b.id AND u.status = 'ACTIVE' AND u.id != 'system-archived-staff' ${userTenantScope.sql}) AS staff_count,
      (SELECT COUNT(*) FROM products p WHERE p.branch_id = b.id AND p.is_active = 1 ${prodTenantScope.sql}) AS product_count,
      (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') ${saleTenantScope.sql}) AS total_revenue,
      (SELECT COUNT(*) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') ${saleTenantScope.sql}) AS total_sales_count,
      (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') AND date(s.created_at) = date('now') ${saleTenantScope.sql}) AS today_revenue,
      (SELECT COUNT(*) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') AND date(s.created_at) = date('now') ${saleTenantScope.sql}) AS today_sales_count
    FROM branches b
    WHERE 1=1 ${onlyOwn ? 'AND b.id = ?' : ''} ${tenantScope.sql}
    ORDER BY b.name
  `).all(
    ...userTenantScope.params,
    ...prodTenantScope.params,
    ...saleTenantScope.params,
    ...saleTenantScope.params,
    ...saleTenantScope.params,
    ...saleTenantScope.params,
    ...(onlyOwn ? [req.user.branch_id || ''] : []),
    ...tenantScope.params
  );
  res.json({ branches });
});

// GET consolidated multi-branch fleet overview & analytics
router.get('/consolidated-overview', authRequired, requireRoles('SUPERADMIN', 'ADMIN', 'MANAGER'), (req, res) => {
  try {
    const tenantScope = req.tenantWhere('b.shop_id');
    const saleScope = req.tenantWhere('s.shop_id');
    const userScope = req.tenantWhere('u.shop_id');
    const prodScope = req.tenantWhere('p.shop_id');

    // 1. All branches belonging to current scope
    const branches = db.prepare(`
      SELECT b.*,
        (SELECT COUNT(*) FROM users u WHERE u.branch_id = b.id AND u.status = 'ACTIVE' ${userScope.sql}) AS staff_count,
        (SELECT COUNT(*) FROM products p WHERE p.branch_id = b.id AND p.is_active = 1 ${prodScope.sql}) AS product_count,
        (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') ${saleScope.sql}) AS total_revenue,
        (SELECT COUNT(*) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') ${saleScope.sql}) AS total_sales_count,
        (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') AND date(s.created_at) = date('now') ${saleScope.sql}) AS today_revenue,
        (SELECT COUNT(*) FROM sales s WHERE s.branch_id = b.id AND s.status IN ('PAID','FULFILLED') AND date(s.created_at) = date('now') ${saleScope.sql}) AS today_sales_count
      FROM branches b
      WHERE 1=1 ${tenantScope.sql}
      ORDER BY total_revenue DESC, b.name ASC
    `).all(
      ...userScope.params,
      ...prodScope.params,
      ...saleScope.params,
      ...saleScope.params,
      ...saleScope.params,
      ...saleScope.params,
      ...tenantScope.params
    );

    // 2. Global Rollup totals
    const totals = db.prepare(`
      SELECT
        COALESCE(SUM(s.total), 0) AS all_time_revenue,
        COUNT(*) AS all_time_transactions,
        COALESCE(SUM(CASE WHEN date(s.created_at) = date('now') THEN s.total ELSE 0 END), 0) AS today_revenue,
        COALESCE(SUM(CASE WHEN date(s.created_at) = date('now') THEN 1 ELSE 0 END), 0) AS today_transactions
      FROM sales s
      WHERE s.status IN ('PAID','FULFILLED') ${saleScope.sql}
    `).get(...saleScope.params);

    // 3. Recent cross-branch sales live feed (last 25)
    const recentSales = db.prepare(`
      SELECT s.id, s.total, s.created_at, s.status, s.branch_id,
        COALESCE(b.name, 'Unassigned Branch') AS branch_name,
        COALESCE(u.name, 'Cashier') AS cashier_name,
        (SELECT method FROM payments p WHERE p.sale_id = s.id ORDER BY p.created_at DESC LIMIT 1) AS payment_method
      FROM sales s
      LEFT JOIN branches b ON b.id = s.branch_id
      LEFT JOIN users u ON u.id = s.cashier_id
      WHERE s.status IN ('PAID','FULFILLED') ${saleScope.sql}
      ORDER BY s.created_at DESC LIMIT 25
    `).all(...saleScope.params);

    // 4. Products for cross-branch transfer selection
    const transferrableProducts = db.prepare(`
      SELECT p.id, p.name, p.sku, p.stock_qty, p.price, p.branch_id, b.name as branch_name
      FROM products p
      LEFT JOIN branches b ON b.id = p.branch_id
      WHERE p.is_active = 1 ${prodScope.sql}
      ORDER BY p.name ASC LIMIT 100
    `).all(...prodScope.params);

    res.json({
      branches,
      totals,
      recentSales,
      transferrableProducts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST inter-branch stock transfer
router.post('/inter-branch-transfer', authRequired, requireRoles('SUPERADMIN', 'ADMIN'), (req, res) => {
  try {
    const { fromBranchId, toBranchId, productId, qty, notes } = req.body || {};
    const transferQty = parseInt(qty, 10);

    if (!fromBranchId || !toBranchId || !productId || !transferQty || transferQty <= 0) {
      return res.status(400).json({ error: 'Valid fromBranchId, toBranchId, productId, and positive qty are required' });
    }

    if (fromBranchId === toBranchId) {
      return res.status(400).json({ error: 'Source and destination branch cannot be the same' });
    }

    const fromBranch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(fromBranchId);
    const toBranch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(toBranchId);
    if (!fromBranch || !toBranch) {
      return res.status(404).json({ error: 'One or both branches not found' });
    }

    const sourceProduct = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
    if (!sourceProduct) {
      return res.status(404).json({ error: 'Source product not found' });
    }

    if (sourceProduct.stock_qty < transferQty) {
      return res.status(400).json({
        error: `Insufficient stock in ${fromBranch.name}. Available: ${sourceProduct.stock_qty}, Requested: ${transferQty}`
      });
    }

    const transferTx = db.transaction(() => {
      // 1. Decrement source product
      db.prepare(`UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ?`).run(transferQty, sourceProduct.id);

      // 2. Find or create target product in destination branch
      let targetProduct = db.prepare(`SELECT * FROM products WHERE (sku = ? OR sku LIKE ?) AND branch_id = ?`).get(
        sourceProduct.sku,
        `${sourceProduct.sku}-%`,
        toBranch.id
      );

      if (targetProduct) {
        db.prepare(`UPDATE products SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?`).run(transferQty, targetProduct.id);
      } else {
        const newTargetId = uuid();
        let targetSku = sourceProduct.sku;
        const existingSku = db.prepare(`SELECT id FROM products WHERE sku = ?`).get(targetSku);
        if (existingSku) {
          targetSku = `${sourceProduct.sku}-${toBranch.id.slice(0, 4).toUpperCase()}`;
        }

        db.prepare(`
          INSERT INTO products (id, shop_id, branch_id, sku, barcode, name, category_id, price, cost, stock_qty, reorder_level, is_active)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(
          newTargetId,
          toBranch.shop_id || sourceProduct.shop_id,
          toBranch.id,
          targetSku,
          sourceProduct.barcode,
          sourceProduct.name,
          sourceProduct.category_id,
          sourceProduct.price,
          sourceProduct.cost,
          transferQty,
          sourceProduct.reorder_level || 5
        );
        targetProduct = { id: newTargetId };
      }

      // 3. Record stock movement records
      const moveOutId = uuid();
      db.prepare(`
        INSERT INTO stock_movements (id, shop_id, branch_id, product_id, change_qty, reason, reference_id, actor_id, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(moveOutId, fromBranch.shop_id, fromBranch.id, sourceProduct.id, -transferQty, 'INTER_BRANCH_TRANSFER_OUT', toBranch.id, req.user.id, `Transfer to ${toBranch.name}`);

      const moveInId = uuid();
      db.prepare(`
        INSERT INTO stock_movements (id, shop_id, branch_id, product_id, change_qty, reason, reference_id, actor_id, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(moveInId, toBranch.shop_id, toBranch.id, targetProduct.id, transferQty, 'INTER_BRANCH_TRANSFER_IN', fromBranch.id, req.user.id, `Transfer from ${fromBranch.name}`);

      // 4. Audit log
      audit(req.user.id, 'INTER_BRANCH_TRANSFER', 'product', sourceProduct.id, {
        fromBranch: fromBranch.name,
        toBranch: toBranch.name,
        productName: sourceProduct.name,
        qty: transferQty,
        notes: notes || '',
      }, fromBranch.shop_id);
    });

    transferTx();

    res.json({
      success: true,
      message: `Successfully transferred ${transferQty} units of '${sourceProduct.name}' from ${fromBranch.name} to ${toBranch.name}.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST broadcast notification / policy to all branches
router.post('/broadcast', authRequired, requireRoles('SUPERADMIN', 'ADMIN'), (req, res) => {
  try {
    const { title, message, priority = 'NORMAL' } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    const logId = uuid();
    db.prepare(`
      INSERT INTO notification_logs (id, shop_id, event_type, channel, recipient, payload, status)
      VALUES (?, ?, ?, 'BROADCAST', 'ALL_BRANCHES', ?, 'SENT')
    `).run(
      logId,
      req.shopId || null,
      'CROSS_BRANCH_BROADCAST',
      JSON.stringify({ title: title || 'Notice from HQ', message, priority, sender: req.user.name, sentAt: new Date().toISOString() })
    );

    audit(req.user.id, 'CROSS_BRANCH_BROADCAST', 'notification', logId, { title, priority });

    res.json({
      success: true,
      broadcastId: logId,
      message: 'Broadcast dispatched to all active branch terminals and registers.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single branch with detailed stats
router.get('/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  const isSuperAdmin = req.user.role === 'ADMIN' && !req.user.branch_id;
  const isManager = req.user.role === 'MANAGER';

  // Branch Admins are restricted to their assigned branch
  if (req.user.role === 'ADMIN' && req.user.branch_id && req.user.branch_id !== req.params.id) {
    return res.status(403).json({ error: 'You are only authorized to view your assigned branch' });
  }

  const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(req.params.id);
  if (!branch) return res.status(404).json({ error: 'Branch not found' });

  // "Manager also should also see staffs created by itself and the branches. Only super admin can see all staffs and details."
  let staffQuery = `
    SELECT id, name, email, role, status, created_at, plain_password, avatar, created_by
    FROM users WHERE branch_id = ?
  `;
  const staffParams = [branch.id];
  if (isManager) {
    staffQuery += ` AND (created_by = ? OR id = ?)`;
    staffParams.push(req.user.id, req.user.id);
  }
  staffQuery += ` ORDER BY role, name`;

  const rawStaff = db.prepare(staffQuery).all(...staffParams);
  const staff = rawStaff.map((s) => ({
    ...s,
    plain_password: isSuperAdmin || s.id === req.user.id || s.created_by === req.user.id ? (s.plain_password || '1234') : '••••',
  }));

  const todaySales = db.prepare(`
    SELECT COALESCE(SUM(total), 0) AS revenue, COUNT(*) AS transactions
    FROM sales WHERE branch_id = ? AND status IN ('PAID','FULFILLED') AND date(created_at) = date('now')
  `).get(branch.id);

  const allTimeSales = db.prepare(`
    SELECT COALESCE(SUM(total), 0) AS revenue, COUNT(*) AS transactions
    FROM sales WHERE branch_id = ? AND status IN ('PAID','FULFILLED')
  `).get(branch.id);

  const recentSales = db.prepare(`
    SELECT s.*,
           COALESCE(u.name, 'Staff Member') AS cashier_name,
           (SELECT method FROM payments p WHERE p.sale_id = s.id ORDER BY p.created_at DESC LIMIT 1) AS payment_method
    FROM sales s
    LEFT JOIN users u ON u.id = s.cashier_id
    WHERE s.branch_id = ? AND s.status IN ('PAID','FULFILLED')
    ORDER BY s.created_at DESC LIMIT 50
  `).all(branch.id);

  res.json({ branch, staff, todaySales, allTimeSales, recentSales });
});

// CREATE branch (global super admin only)
router.post('/', authRequired, requireRoles('ADMIN'), (req, res) => {
  try {
    if (req.user.branch_id) {
      return res.status(403).json({ error: 'Branch administrators cannot create additional branches' });
    }
    const { name, location, address, phone, email } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Branch name is required' });
    }
    const id = uuid();
    db.prepare(
      `INSERT INTO branches (id, shop_id, name, location, address, phone, email) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.shopId, String(name).trim(), location || null, address || null, phone || null, email || null);

    audit(req.user.id, 'BRANCH_CREATED', 'branch', id, { name, location, address, shopId: req.shopId }, req.shopId);

    const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(id);
    res.status(201).json({ branch });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Branch name already exists' });
    }
    res.status(400).json({ error: e.message });
  }
});

// UPDATE branch
router.patch('/:id', authRequired, requireRoles('ADMIN'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Branch not found' });

    const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const location = req.body.location !== undefined ? req.body.location : existing.location;
    const address = req.body.address !== undefined ? req.body.address : existing.address;
    const phone = req.body.phone !== undefined ? req.body.phone : existing.phone;
    const email = req.body.email !== undefined ? req.body.email : existing.email;
    const isActive = req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

    db.prepare(
      `UPDATE branches SET name = ?, location = ?, address = ?, phone = ?, email = ?, is_active = ? WHERE id = ?`
    ).run(name, location, address, phone, email, isActive, existing.id);

    audit(req.user.id, 'BRANCH_UPDATED', 'branch', existing.id, { name, location, address });
    const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(existing.id);
    res.json({ branch });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Branch name already exists' });
    }
    res.status(400).json({ error: e.message });
  }
});

// DELETE branch
router.delete('/:id', authRequired, requireRoles('ADMIN'), (req, res) => {
  if (req.user.branch_id) {
    return res.status(403).json({ error: 'Branch administrators cannot delete branches' });
  }

  const existing = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Branch not found' });

  const staffCount = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE branch_id = ?`).get(existing.id).c;
  if (staffCount > 0) {
    return res.status(400).json({ error: `Cannot delete branch with ${staffCount} assigned staff. Reassign them first.` });
  }

  db.prepare(`DELETE FROM branches WHERE id = ?`).run(existing.id);
  audit(req.user.id, 'BRANCH_DELETED', 'branch', existing.id, { name: existing.name });
  res.json({ success: true, message: `Branch '${existing.name}' deleted` });
});

// ASSIGN user to branch
router.post('/:id/assign-user', authRequired, requireRoles('ADMIN'), (req, res) => {
  if (req.user.branch_id && req.user.branch_id !== req.params.id) {
    return res.status(403).json({ error: 'You are only authorized to assign staff to your own branch' });
  }

  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId is required' });

  const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(req.params.id);
  if (!branch) return res.status(404).json({ error: 'Branch not found' });

  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  db.prepare(`UPDATE users SET branch_id = ? WHERE id = ?`).run(branch.id, user.id);
  audit(req.user.id, 'USER_ASSIGNED_BRANCH', 'user', user.id, {
    branch: branch.name,
    userName: user.name,
  });

  res.json({ success: true, message: `${user.name} assigned to ${branch.name}` });
});

// CREATE a new staff account directly inside a branch (any role, including ADMIN)
router.post('/:id/staff', authRequired, requireRoles('ADMIN'), (req, res) => {
  try {
    if (req.user.branch_id && req.user.branch_id !== req.params.id) {
      return res.status(403).json({ error: 'You are only authorized to add staff to your own branch' });
    }

    const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(req.params.id);
    if (!branch) return res.status(404).json({ error: 'Branch not found' });

    const { name, email, password, role } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanRole = ['ADMIN', 'MANAGER', 'CASHIER'].includes(role) ? role : 'CASHIER';

    if (cleanName.length < 2) return res.status(400).json({ error: 'Name is required' });
    if (/^\d/.test(cleanName)) return res.status(400).json({ error: 'Staff name cannot start with a number' });
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return res.status(400).json({ error: 'Valid email is required' });
    if (!password || String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }
    if (db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail)) {
      return res.status(409).json({ error: 'Email already exists' });
    }

    const id = uuid();
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, plain_password, role, status, must_change_password, branch_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?)`
    ).run(id, cleanName, cleanEmail, bcrypt.hashSync(String(password), 10), String(password), cleanRole, branch.id, req.user.id);

    audit(req.user.id, 'USER_CREATED', 'user', id, {
      name: cleanName, email: cleanEmail, role: cleanRole, branch: branch.name, creator_role: 'ADMIN',
    });

    const user = db.prepare(
      `SELECT id, name, email, role, status, plain_password, created_at, branch_id, avatar FROM users WHERE id = ?`
    ).get(id);
    res.status(201).json({ user: { ...user, branch_name: branch.name } });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// REMOVE staff from branch (unassign)
router.delete('/:id/staff/:userId', authRequired, requireRoles('ADMIN'), (req, res) => {
  if (req.user.branch_id && req.user.branch_id !== req.params.id) {
    return res.status(403).json({ error: 'You are only authorized to manage staff in your own branch' });
  }

  const { id, userId } = req.params;
  const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(id);
  if (!branch) return res.status(404).json({ error: 'Branch not found' });

  const user = db.prepare(`SELECT * FROM users WHERE id = ? AND branch_id = ?`).get(userId, branch.id);
  if (!user) return res.status(404).json({ error: 'User is not assigned to this branch' });

  db.prepare(`UPDATE users SET branch_id = NULL WHERE id = ?`).run(user.id);
  audit(req.user.id, 'USER_REMOVED_FROM_BRANCH', 'user', user.id, {
    branch: branch.name,
    userName: user.name,
  });

  res.json({ success: true, message: `${user.name} was removed from ${branch.name}` });
});

// GET branch activity feed (admin oversight)
router.get('/:id/activity', authRequired, requireRoles('ADMIN'), (req, res) => {
  const branch = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(req.params.id);
  if (!branch) return res.status(404).json({ error: 'Branch not found' });

  const from = req.query.from || new Date().toISOString().slice(0, 10);
  const to = req.query.to || from;

  // Get all audit actions by staff in this branch
  const activity = db.prepare(`
    SELECT al.*, u.name AS actor_name, u.role AS actor_role
    FROM audit_logs al
    JOIN users u ON u.id = al.actor_id
    WHERE u.branch_id = ?
      AND date(al.created_at) >= date(?)
      AND date(al.created_at) <= date(?)
    ORDER BY al.created_at DESC
    LIMIT 100
  `).all(branch.id, from, to);

  // Get sales summary by cashier in this branch
  const cashierStats = db.prepare(`
    SELECT u.id, u.name, u.role,
      COUNT(s.id) AS transactions,
      COALESCE(SUM(s.total), 0) AS revenue
    FROM users u
    LEFT JOIN sales s ON s.cashier_id = u.id
      AND s.status IN ('PAID','FULFILLED')
      AND date(s.created_at) >= date(?)
      AND date(s.created_at) <= date(?)
    WHERE u.branch_id = ? AND u.status = 'ACTIVE'
    GROUP BY u.id, u.name, u.role
    ORDER BY revenue DESC
  `).all(from, to, branch.id);

  res.json({ branch, activity, cashierStats, from, to });
});

module.exports = router;
