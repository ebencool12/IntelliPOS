const jwt = require('jsonwebtoken');
const db = require('../db/database');

/**
 * Authenticates the request and strictly resolves both tenant (shop_id) and branch contexts.
 *
 *  - Enforces Critical Security Rule: shop_id is always read from verified JWT + fresh DB state.
 *  - Rejects users whose shop account is SUSPENDED.
 *  - SUPERADMIN acts globally across all shops unless X-Tenant-Id is specified.
 *  - Non-admin staff are always confined to their assigned shop (req.shopId) and branch (req.branchId).
 */
function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const row = db
    .prepare(`SELECT id, name, role, status, branch_id, shop_id FROM users WHERE id = ?`)
    .get(payload.id);
  if (!row || row.status !== 'ACTIVE') {
    return res.status(401).json({ error: 'Account is no longer active' });
  }

  // Handle Platform Superadmin
  if (row.role === 'SUPERADMIN') {
    const requestedTenantId = req.headers['x-tenant-id'] || req.headers['x-shop-id'];
    let activeShop = null;
    if (requestedTenantId) {
      activeShop = db.prepare('SELECT id, name, slug, status, plan, currency FROM shops WHERE id = ? OR slug = ?').get(requestedTenantId, requestedTenantId);
    }

    req.user = {
      ...payload,
      name: row.name,
      role: 'SUPERADMIN',
      isSuperAdmin: true,
      shop_id: activeShop?.id || null,
      shop_name: activeShop?.name || 'All Platform Tenants',
      branch_id: null,
    };
    req.shopId = activeShop?.id || null;
    req.tenant = activeShop;
    attachTenantHelper(req);

    // Resolve optional branch for superadmin
    const requestedBranch = req.headers['x-branch-id'];
    let branchId = null;
    if (requestedBranch) {
      const exists = db.prepare(`SELECT id FROM branches WHERE id = ?`).get(String(requestedBranch));
      if (exists) branchId = exists.id;
    }
    req.branchId = branchId;

    return next();
  }

  // Handle Tenant Users (Admin, Manager, Cashier)
  const userShopId = row.shop_id || payload.shop_id;
  if (!userShopId) {
    return res.status(403).json({
      error: 'Data Spillage Prevention: User account has no assigned shop context.',
    });
  }

  const shop = db
    .prepare('SELECT id, name, slug, status, plan, currency FROM shops WHERE id = ?')
    .get(userShopId);

  if (!shop) {
    return res.status(404).json({ error: 'Assigned shop not found on platform' });
  }

  if (shop.status === 'SUSPENDED') {
    return res.status(403).json({
      error: 'This shop account has been suspended by the platform administrator. Access denied.',
      suspended: true,
    });
  }

  req.user = {
    ...payload,
    name: row.name,
    role: row.role,
    isSuperAdmin: false,
    shop_id: shop.id,
    shop_name: shop.name,
    shop_slug: shop.slug,
    currency: shop.currency,
    branch_id: row.branch_id || null,
  };
  req.shopId = shop.id;
  req.tenant = shop;
  attachTenantHelper(req);

  // Critical Security Rule: Forcibly overwrite any client body/query shop_id with verified req.shopId
  if (req.body && typeof req.body === 'object') {
    req.body.shop_id = shop.id;
  }
  if (req.query && typeof req.query === 'object') {
    req.query.shop_id = shop.id;
  }

  // Resolve Branch context within tenant
  if (row.role === 'ADMIN') {
    if (row.branch_id) {
      req.branchId = row.branch_id;
    } else {
      const requested = req.headers['x-branch-id'];
      let branchId = null;
      if (requested) {
        const exists = db
          .prepare(`SELECT id FROM branches WHERE id = ? AND (shop_id = ? OR shop_id IS NULL)`)
          .get(String(requested), shop.id);
        if (exists) branchId = exists.id;
      }
      req.branchId = branchId;
    }
  } else {
    let branchId = row.branch_id || null;
    if (!branchId) {
      const main = db
        .prepare(`SELECT id FROM branches WHERE (shop_id = ? OR shop_id IS NULL) ORDER BY rowid ASC LIMIT 1`)
        .get(shop.id);
      if (main) branchId = main.id;
    }
    req.branchId = branchId;
  }

  next();
}

function attachTenantHelper(req) {
  req.tenantWhere = (column = 'shop_id') => {
    if (req.shopId) {
      return {
        sql: ` AND (${column} = ? OR ${column} IS NULL) `,
        params: [req.shopId],
      };
    }
    if (req.user?.role === 'SUPERADMIN' && !req.shopId) {
      return { sql: '', params: [] };
    }
    return {
      sql: ` AND ${column} = ? `,
      params: [req.shopId || 'NONE'],
    };
  };
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    // SUPERADMIN has global master privileges across all admin, manager, and cashier routes
    if (req.user.role === 'SUPERADMIN' || roles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ error: 'Insufficient permissions' });
  };
}

/**
 * Builds a SQL fragment limiting rows to caller's branch scope.
 *
 * Critical: req.branchId is already resolved by authRequired() —
 *   - For branch-scoped users: always their assigned branch
 *   - For master admins: the X-Branch-Id header value (or null for "all branches")
 *   - For superadmins: the X-Branch-Id header value (or null for "all branches")
 */
function branchWhere(req, column) {
  // If a specific branch context is active (from user assignment OR admin UI selection), enforce it strictly
  if (req.branchId) {
    return { sql: ` AND ${column} = ? `, params: [req.branchId] };
  }

  // Master Admin with no branch selected → sees all branches in their shop (tenant-scoped already)
  if (req.user?.role === 'ADMIN' && !req.user?.branch_id) return { sql: '', params: [] };

  // Superadmin with no branch selected → sees everything
  if (req.user?.role === 'SUPERADMIN') return { sql: '', params: [] };

  // Fallback for users without any branch context: restrict to the shop's primary branch
  const shopId = req.shopId;
  const main = shopId
    ? db.prepare(`SELECT id FROM branches WHERE (shop_id = ? OR shop_id IS NULL) ORDER BY rowid ASC LIMIT 1`).get(shopId)
    : db.prepare(`SELECT id FROM branches ORDER BY rowid ASC LIMIT 1`).get();

  if (main) {
    return { sql: ` AND ${column} = ? `, params: [main.id] };
  }
  return { sql: '', params: [] };
}

module.exports = { authRequired, requireRoles, branchWhere };
