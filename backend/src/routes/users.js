const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');
const { z } = require('zod');
const db = require('../db/database');
const { authRequired, requireRoles } = require('../middleware/auth');
const { audit } = require('../services/salesService');
const { parseOrThrow } = require('../utils/validate');

const router = express.Router();

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name is required')
    .refine((val) => !/^\d/.test(val), {
      message: 'Staff name cannot start with a number',
    }),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  role: z.enum(['ADMIN', 'MANAGER', 'CASHIER']),
  branchId: z.string().trim().optional().nullable(),
  avatar: z.string().optional().nullable(),
});

const updateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .refine((val) => !/^\d/.test(val), {
      message: 'Staff name cannot start with a number',
    })
    .optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'CASHIER']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  password: z.string().min(4, 'Password must be at least 4 characters').optional(),
  branchId: z.string().trim().optional().nullable(),
  avatar: z.string().optional().nullable(),
});

const USER_COLS = `u.id, u.name, u.email, u.role, u.status, u.plain_password, u.must_change_password,
  u.created_at, u.branch_id, u.avatar, u.created_by, b.name AS branch_name, creator.name AS creator_name`;

function fetchUser(id) {
  return db
    .prepare(`SELECT ${USER_COLS} FROM users u LEFT JOIN branches b ON b.id = u.branch_id LEFT JOIN users creator ON creator.id = u.created_by WHERE u.id = ?`)
    .get(id);
}

function publicUser(row, caller) {
  if (!row) return null;
  const isSuperAdmin = caller?.role === 'ADMIN' && !caller?.branch_id;
  const isSelf = caller?.id === row.id;
  const isCreator = caller?.id === row.created_by;
  const canSeePassword = isSuperAdmin || isSelf || isCreator;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    plain_password: canSeePassword ? (row.plain_password || '1234') : '••••',
    must_change_password: Boolean(row.must_change_password),
    created_at: row.created_at,
    branch_id: row.branch_id || null,
    branch_name: row.branch_name || null,
    created_by: row.created_by || null,
    creator_name: row.creator_name || null,
    avatar: row.avatar || null,
  };
}

function countActiveAdmins() {
  return db
    .prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'`)
    .get().c;
}

function validBranchId(branchId) {
  if (!branchId) return null;
  const b = db.prepare(`SELECT id FROM branches WHERE id = ?`).get(branchId);
  if (!b) {
    const err = new Error('Branch not found');
    err.status = 400;
    throw err;
  }
  return b.id;
}

// A manager may only manage staff created by themselves
function managerCanTouch(req, target) {
  return target.role === 'CASHIER' && (target.created_by === req.user.id || target.id === req.user.id);
}

router.get('/', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  let query = `SELECT ${USER_COLS} FROM users u LEFT JOIN branches b ON b.id = u.branch_id LEFT JOIN users creator ON creator.id = u.created_by WHERE u.id != 'system-archived-staff'`;
  const params = [];

  // Multi-Tenant Isolation: strictly filter users by shop_id (PDF Level 3 enforcement)
  const tenantScope = req.tenantWhere('u.shop_id');
  query += tenantScope.sql;
  params.push(...tenantScope.params);

  if (req.user.role === 'MANAGER') {
    // "Manager also should also see staffs created by itself and the branches. Only super admin can see all staffs and details."
    query += ` AND (u.created_by = ? OR u.id = ?)`;
    params.push(req.user.id, req.user.id);
  } else if (req.user.role === 'ADMIN' && req.user.branch_id) {
    // Branch Admin only sees their own branch staff
    query += ` AND u.branch_id = ?`;
    params.push(req.user.branch_id);
  } else {
    // Global Super Admin or Tenant Admin: sees staffs in their scope
    const filterBranch = req.query.branchId || req.branchId;
    if (filterBranch) {
      query += ` AND u.branch_id = ?`;
      params.push(filterBranch);
    }
  }
  query += ` ORDER BY u.role, u.name`;

  const rows = db.prepare(query).all(...params);
  res.json({ users: rows.map((r) => publicUser(r, req.user)) });
});

router.post('/', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const data = parseOrThrow(createSchema, req.body || {});

    // Managers can ONLY add cashiers
    if (req.user.role === 'MANAGER' && data.role !== 'CASHIER') {
      return res.status(403).json({ error: 'Managers are only permitted to create Cashier accounts' });
    }

    const email = data.email.toLowerCase();
    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
    if (existing) return res.status(409).json({ error: 'Email already exists' });

    const id = uuid();
    const passwordHash = bcrypt.hashSync(data.password, 10);

    // If the creator belongs to a branch (Branch Admin or Manager), any staff they create
    // is automatically locked and assigned to their branch with the right branch name.
    const branchId = req.user.branch_id
      ? req.user.branch_id
      : validBranchId(data.branchId || req.branchId || null);

    db.prepare(
      `INSERT INTO users (id, shop_id, name, email, password_hash, plain_password, role, status, must_change_password, branch_id, avatar, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, ?)`
    ).run(id, req.shopId, data.name, email, passwordHash, data.password, data.role, branchId, data.avatar || null, req.user.id);

    audit(req.user.id, 'USER_CREATED', 'user', id, {
      name: data.name,
      email,
      role: data.role,
      branchId,
      shopId: req.shopId,
      creator_role: req.user.role,
      has_avatar: Boolean(data.avatar),
    }, req.shopId);

    res.status(201).json({ user: publicUser(fetchUser(id), req.user) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.patch('/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const data = parseOrThrow(updateSchema, req.body || {});
    const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'User not found' });

    if (req.user.role === 'MANAGER') {
      if (existing.id !== req.user.id && !managerCanTouch(req, existing)) {
        return res.status(403).json({ error: 'Managers can only manage cashiers in their own branch' });
      }
      if (data.role && data.role !== existing.role) {
        return res.status(403).json({ error: 'Managers cannot change staff roles' });
      }
      if (data.branchId !== undefined) {
        return res.status(403).json({ error: 'Only an admin can move staff between branches' });
      }
    }

    if (req.user.branch_id) {
      if (existing.branch_id !== req.user.branch_id) {
        return res.status(403).json({ error: 'You can only manage staff belonging to your own branch' });
      }
      if (data.branchId && data.branchId !== req.user.branch_id) {
        return res.status(403).json({ error: 'Branch administrators cannot transfer staff to another branch' });
      }
    }

    const nextRole = data.role ?? existing.role;
    const nextStatus = data.status ?? existing.status;

    if (
      existing.role === 'ADMIN' &&
      existing.status === 'ACTIVE' &&
      (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE') &&
      countActiveAdmins() <= 1
    ) {
      return res.status(400).json({ error: 'Cannot remove or deactivate the last active ADMIN' });
    }

    const nextName = data.name ?? existing.name;
    let passwordHash = existing.password_hash;
    let plainPassword = existing.plain_password || '1234';
    let passwordReset = false;
    if (data.password) {
      passwordHash = bcrypt.hashSync(data.password, 10);
      plainPassword = data.password;
      passwordReset = true;
    }

    const nextBranchId =
      data.branchId === undefined ? existing.branch_id : validBranchId(data.branchId || null);

    const nextAvatar = data.avatar !== undefined ? (data.avatar || null) : existing.avatar;
    const avatarChanged = data.avatar !== undefined && data.avatar !== existing.avatar;

    db.prepare(
      `UPDATE users
       SET name = ?, role = ?, status = ?, password_hash = ?, plain_password = ?, branch_id = ?, avatar = ?
       WHERE id = ?`
    ).run(nextName, nextRole, nextStatus, passwordHash, plainPassword, nextBranchId, nextAvatar, existing.id);

    const actions = [];
    if (data.name && data.name !== existing.name) actions.push('USER_UPDATED');
    if (data.role && data.role !== existing.role) actions.push('USER_ROLE_CHANGED');
    if (data.status && data.status !== existing.status) {
      actions.push(data.status === 'INACTIVE' ? 'USER_DEACTIVATED' : 'USER_ACTIVATED');
    }
    if (passwordReset) actions.push('USER_PASSWORD_RESET');
    if (avatarChanged) actions.push('USER_AVATAR_UPDATED');
    if (!actions.length) actions.push('USER_UPDATED');

    for (const action of actions) {
      audit(req.user.id, action, 'user', existing.id, {
        name: nextName,
        role: nextRole,
        status: nextStatus,
        passwordReset,
        avatarChanged,
      });
    }

    res.json({ user: publicUser(fetchUser(existing.id), req.user) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

// Dedicated fast endpoint to set or remove a staff member's avatar image
router.put('/:id/avatar', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'User not found' });

    if (req.user.role === 'MANAGER' && !managerCanTouch(req, existing)) {
      return res.status(403).json({ error: 'Managers can only manage staff created by themselves' });
    }

    if (req.user.branch_id && existing.branch_id !== req.user.branch_id) {
      return res.status(403).json({ error: 'You can only manage staff belonging to your own branch' });
    }

    const { avatar } = req.body || {};
    const cleanAvatar = avatar ? String(avatar) : null;

    db.prepare(`UPDATE users SET avatar = ? WHERE id = ?`).run(cleanAvatar, existing.id);

    audit(req.user.id, 'USER_AVATAR_UPDATED', 'user', existing.id, {
      name: existing.name,
      had_avatar: Boolean(existing.avatar),
      has_avatar: Boolean(cleanAvatar),
    });

    res.json({ user: publicUser(fetchUser(existing.id), req.user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'User not found' });

    if (existing.id === 'system-archived-staff') {
      return res.status(400).json({ error: 'Cannot delete internal system archive record' });
    }

    if (req.user.role === 'MANAGER' && !managerCanTouch(req, existing)) {
      return res.status(403).json({ error: 'Managers can only delete staff accounts created by themselves' });
    }

    if (req.user.branch_id && existing.branch_id !== req.user.branch_id) {
      return res.status(403).json({ error: 'You can only remove staff belonging to your own branch' });
    }

    if (req.user.id === existing.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }

    if (existing.role === 'ADMIN' && existing.status === 'ACTIVE' && countActiveAdmins() <= 1) {
      return res.status(400).json({ error: 'Cannot delete the last active ADMIN account' });
    }

    const salesCount = db
      .prepare('SELECT COUNT(*) AS c FROM sales WHERE cashier_id = ?')
      .get(existing.id).c;

    db.transaction(() => {
      // 1. Snapshot cashier name onto sales records so receipt printing and reports keep their actual name
      db.prepare(`UPDATE sales SET cashier_name = ? WHERE cashier_id = ?`).run(existing.name, existing.id);

      // 2. Reassign sales foreign key references to system-archived-staff
      db.prepare(`UPDATE sales SET cashier_id = 'system-archived-staff' WHERE cashier_id = ?`).run(existing.id);

      // 3. Clear creator from products
      db.prepare(`UPDATE products SET created_by = NULL WHERE created_by = ?`).run(existing.id);

      // 4. Preserve who-did-it on the stock ledger, then clear the FK link
      db.prepare(
        `UPDATE stock_movements
         SET actor_name = COALESCE(actor_name, ?), actor_role = COALESCE(actor_role, ?), actor_email = COALESCE(actor_email, ?)
         WHERE actor_id = ?`
      ).run(existing.name, existing.role, existing.email, existing.id);
      db.prepare(`UPDATE stock_movements SET actor_id = NULL WHERE actor_id = ?`).run(existing.id);

      // 5. PERMANENTLY DELETE THE USER AND THEIR EMAIL FROM THE SOFTWARE
      db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
    })();

    audit(req.user.id, 'USER_DELETED', 'user', existing.id, {
      name: existing.name,
      email: existing.email,
      role: existing.role,
      salesCount,
      deleted_email: existing.email,
    });

    res.json({
      deleted: true,
      emailDeleted: true,
      message: `${existing.name} and their email (${existing.email}) have been completely removed from the software.`,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;

