const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db/database');
const { authRequired } = require('../middleware/auth');
const { audit } = require('../services/salesService');
const { sendGmailEmail } = require('../services/communications');

let generateSecret, generateURI, verifySync;
let toDataURL;
try {
  const otplib = require('otplib');
  if (otplib.authenticator) {
    // otplib v12 compatible
    generateSecret = () => otplib.authenticator.generateSecret();
    generateURI = ({ issuer, label, secret }) => otplib.authenticator.keyuri(label, issuer, secret);
    verifySync = ({ token, secret }) => ({ valid: otplib.authenticator.check(token, secret) });
  } else {
    // otplib v13
    generateSecret = otplib.generateSecret;
    generateURI = otplib.generateURI;
    verifySync = otplib.verifySync;
  }
  toDataURL = require('qrcode').toDataURL;
} catch (e) {
  console.warn('2FA libraries could not be loaded:', e.message);
}

const is2faAvailable = Boolean(generateSecret && generateURI && verifySync && toDataURL);

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, password, totpToken } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(String(email).toLowerCase());
  if (!user || user.status !== 'ACTIVE') {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const ok = bcrypt.compareSync(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

  // Check 2FA
  if (user.two_fa_enabled && is2faAvailable) {
    if (!totpToken) {
      // Tell frontend to show TOTP input
      return res.status(200).json({
        requires2FA: true,
        message: 'Two-factor authentication code required',
      });
    }
    const check = verifySync({ token: String(totpToken), secret: user.two_fa_secret });
    if (!check?.valid) {
      return res.status(401).json({ error: 'Invalid 2FA verification code' });
    }
  }

  // 1. Superadmin Login Handling
  if (user.role === 'SUPERADMIN') {
    const token = jwt.sign(
      { id: user.id, role: 'SUPERADMIN', name: user.name, email: user.email, isSuperAdmin: true },
      process.env.JWT_SECRET,
      { expiresIn: '12h' }
    );

    audit(user.id, 'SUPERADMIN_LOGIN', 'user', user.id, {
      email: user.email,
      name: user.name,
      role: 'SUPERADMIN',
    });

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: 'SUPERADMIN',
        isSuperAdmin: true,
        shop_id: null,
        shop_name: 'Platform Superadmin',
        currency: 'GHS',
        branch_id: null,
        branch_name: null,
        avatar: user.avatar || null,
        must_change_password: Boolean(user.must_change_password),
        two_fa_enabled: Boolean(user.two_fa_enabled),
      },
    });
  }

  // 2. Tenant Staff Login (Enforce Shop Verification & Suspended Status Lockout)
  const shop = user.shop_id
    ? db.prepare(`SELECT id, name, slug, status, plan, currency FROM shops WHERE id = ?`).get(user.shop_id)
    : null;

  if (!shop) {
    return res.status(404).json({ error: 'No active shop assigned to this account' });
  }

  if (shop.status === 'SUSPENDED') {
    return res.status(403).json({
      error: 'This shop account has been suspended by the platform administrator. Access denied.',
      suspended: true,
    });
  }

  // Critical Security Rule: Always extract and bind shop_id securely in the signed JWT
  const token = jwt.sign(
    {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      shop_id: shop.id,
      shop_name: shop.name,
      shop_slug: shop.slug,
      isSuperAdmin: false,
    },
    process.env.JWT_SECRET,
    { expiresIn: '12h' }
  );

  // Record login event in audit logs
  audit(user.id, 'USER_LOGIN', 'user', user.id, {
    email: user.email,
    name: user.name,
    role: user.role,
    shop_id: shop.id,
    shop_name: shop.name,
  });

  let branch = user.branch_id
    ? db.prepare(`SELECT id, name FROM branches WHERE id = ?`).get(user.branch_id)
    : null;
  if (!branch && user.role !== 'ADMIN') {
    branch = db.prepare(`SELECT id, name FROM branches WHERE (shop_id = ? OR shop_id IS NULL) ORDER BY rowid ASC LIMIT 1`).get(shop.id);
  }

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      isSuperAdmin: false,
      shop_id: shop.id,
      shop_name: shop.name,
      shop_slug: shop.slug,
      shop_plan: shop.plan,
      currency: shop.currency,
      branch_id: branch?.id || user.branch_id || null,
      branch_name: branch?.name || null,
      avatar: user.avatar || null,
      must_change_password: Boolean(user.must_change_password),
      two_fa_enabled: Boolean(user.two_fa_enabled),
    },
  });
});

// Admin Self-Service Password Reset from Login Page
router.post('/reset-password', async (req, res) => {
  try {
    const { email, newPassword } = req.body || {};
    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: 'Admin email address is required' });
    }
    const cleanPass = String(newPassword || '').trim();
    if (!cleanPass || cleanPass.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = db.prepare(`SELECT * FROM users WHERE lower(email) = ?`).get(cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'No user account found with this email address' });
    }

    if (user.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Password reset from the login screen is only available for Administrator accounts. Staff accounts should contact an administrator to reset their password.',
      });
    }

    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'This administrator account is inactive. Please contact system support.' });
    }

    const hash = bcrypt.hashSync(cleanPass, 10);
    db.prepare(`UPDATE users SET password_hash = ?, plain_password = ?, must_change_password = 0 WHERE id = ?`)
      .run(hash, cleanPass, user.id);

    audit(user.id, 'ADMIN_PASSWORD_RESET', 'user', user.id, {
      name: user.name,
      email: user.email,
      role: user.role,
      ip: req.ip,
    });

    // Send email notification (non-blocking)
    try {
      sendGmailEmail({
        recipient: user.email,
        subject: 'Security Notice: Your IntelliPOS Admin Password Has Been Reset',
        text: `Hello ${user.name},\n\nYour IntelliPOS administrator account password was recently reset.\nIf you did not perform this action, please secure your system immediately.\n\nBest regards,\nIntelliPOS Security`,
        html: `
          <div style="font-family: sans-serif; padding: 24px; max-width: 500px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
            <h2 style="color: #0f172a; margin-top: 0;">Password Reset Successful</h2>
            <p style="color: #475569; font-size: 14px;">Hello <strong>${user.name}</strong>,</p>
            <p style="color: #475569; font-size: 14px;">Your IntelliPOS administrator password associated with <strong>${user.email}</strong> was reset from the login portal.</p>
            <div style="background: #f1f5f9; padding: 12px 16px; border-radius: 8px; font-family: monospace; font-size: 13px; color: #0f172a; margin: 16px 0;">
              New Password: <strong>${cleanPass}</strong>
            </div>
            <p style="color: #94a3b8; font-size: 12px; margin-top: 24px;">If you did not initiate this change, please log in and change your credentials immediately.</p>
          </div>
        `,
      }).catch((err) => console.warn('Reset email notification skipped:', err.message));
    } catch {}

    res.json({
      success: true,
      message: `Password reset successfully for administrator ${user.name}. You can now sign in with your new password.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to reset password' });
  }
});

router.get('/me', authRequired, (req, res) => {
  const user = db.prepare(
    `SELECT u.id, u.shop_id, u.name, u.email, u.phone, u.role, u.status, u.must_change_password, u.two_fa_enabled, u.created_at,
            u.branch_id, u.avatar, b.name AS branch_name, s.name AS shop_name, s.slug AS shop_slug, s.plan AS shop_plan, s.currency AS shop_currency
     FROM users u
     LEFT JOIN branches b ON b.id = u.branch_id
     LEFT JOIN shops s ON s.id = u.shop_id
     WHERE u.id = ?`
  ).get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const isSuperAdmin = user.role === 'SUPERADMIN';

  if (!user.branch_id && user.role !== 'ADMIN' && !isSuperAdmin) {
    const mainBranch = db.prepare(`SELECT id, name FROM branches WHERE (shop_id = ? OR shop_id IS NULL) ORDER BY rowid ASC LIMIT 1`).get(user.shop_id);
    if (mainBranch) {
      user.branch_id = mainBranch.id;
      user.branch_name = mainBranch.name;
    }
  }

  res.json({
    user: {
      ...user,
      isSuperAdmin,
      shop_id: isSuperAdmin ? (req.shopId || null) : user.shop_id,
      shop_name: isSuperAdmin ? (req.tenant?.name || 'All Platform Tenants') : user.shop_name,
      currency: user.shop_currency || 'GHS',
      phone: user.phone || '',
      avatar: user.avatar || null,
      must_change_password: Boolean(user.must_change_password),
      two_fa_enabled: Boolean(user.two_fa_enabled),
    },
  });
});

router.put('/profile', authRequired, (req, res) => {
  try {
    const { name, email, phone, avatar } = req.body || {};
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const newName = name !== undefined ? String(name).trim() : existing.name;
    const newEmail = email !== undefined ? String(email).trim().toLowerCase() : existing.email;
    const newPhone = phone !== undefined ? String(phone).trim() : (existing.phone || null);
    const newAvatar = avatar !== undefined ? (avatar ? String(avatar) : null) : existing.avatar;

    if (!newName || newName.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    if (/^\d/.test(newName)) {
      return res.status(400).json({ error: 'Name cannot start with a number' });
    }
    if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }

    if (newEmail !== existing.email) {
      const emailTaken = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(newEmail, existing.id);
      if (emailTaken) {
        return res.status(409).json({ error: 'Email is already in use by another account' });
      }
    }

    db.prepare('UPDATE users SET name = ?, email = ?, phone = ?, avatar = ? WHERE id = ?')
      .run(newName, newEmail, newPhone, newAvatar, existing.id);

    audit(req.user.id, 'PROFILE_UPDATED', 'user', existing.id, {
      oldName: existing.name,
      newName,
      oldEmail: existing.email,
      newEmail,
      phone: newPhone,
    });

    const updated = db.prepare(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.must_change_password, u.two_fa_enabled, u.created_at,
             u.branch_id, u.avatar, b.name AS branch_name
      FROM users u LEFT JOIN branches b ON b.id = u.branch_id WHERE u.id = ?
    `).get(existing.id);

    res.json({
      success: true,
      user: {
        ...updated,
        phone: updated.phone || '',
        avatar: updated.avatar || null,
        must_change_password: Boolean(updated.must_change_password),
        two_fa_enabled: Boolean(updated.two_fa_enabled),
      },
      message: 'Profile details updated successfully',
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update profile' });
  }
});

router.put('/change-password', authRequired, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required' });
  }

  const cleanNewPass = String(newPassword).trim();
  if (cleanNewPass.length < 4) {
    return res.status(400).json({ error: 'New password must be at least 4 characters' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'User account not found' });
  }

  const isMatch = bcrypt.compareSync(String(currentPassword), user.password_hash);
  if (!isMatch) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const newHash = bcrypt.hashSync(cleanNewPass, 10);
  db.prepare(
    `UPDATE users SET password_hash = ?, plain_password = ?, must_change_password = 0 WHERE id = ?`
  ).run(newHash, cleanNewPass, req.user.id);

  audit(req.user.id, 'USER_PASSWORD_CHANGED', 'user', req.user.id, {
    name: user.name,
    email: user.email,
  });

  res.json({ ok: true, message: 'Password updated successfully' });
});

// =====================================================================
// TWO-FACTOR AUTHENTICATION ENDPOINTS
// =====================================================================

// Generate 2FA secret and QR code for setup
router.post('/2fa/setup', authRequired, async (req, res) => {
  if (!is2faAvailable) {
    return res.status(501).json({ error: '2FA is not available on this server' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (user.two_fa_enabled) {
    return res.status(400).json({ error: '2FA is already enabled. Disable it first to reconfigure.' });
  }

  const secret = generateSecret();
  const storeName = db.prepare(`SELECT value FROM store_settings WHERE key = 'store_name'`).get();
  const issuer = storeName?.value || 'IntelliPOS';
  const otpauth = generateURI({ issuer, label: user.email, secret });

  // Store secret temporarily (not yet enabled)
  db.prepare(`UPDATE users SET two_fa_secret = ? WHERE id = ?`).run(secret, user.id);

  try {
    const qrCodeDataUrl = await toDataURL(otpauth);
    res.json({
      secret,
      qrCode: qrCodeDataUrl,
      message: 'Scan the QR code with your authenticator app, then verify with a code.',
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// Verify and enable 2FA
router.post('/2fa/verify', authRequired, (req, res) => {
  if (!is2faAvailable) {
    return res.status(501).json({ error: '2FA is not available on this server' });
  }

  const { token: totpToken } = req.body || {};
  if (!totpToken) {
    return res.status(400).json({ error: 'Verification code is required' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (!user.two_fa_secret) {
    return res.status(400).json({ error: 'Please set up 2FA first by calling /2fa/setup' });
  }

  const check = verifySync({ token: String(totpToken), secret: user.two_fa_secret });
  if (!check?.valid) {
    return res.status(400).json({ error: 'Invalid verification code. Please try again.' });
  }

  db.prepare(`UPDATE users SET two_fa_enabled = 1 WHERE id = ?`).run(user.id);
  audit(req.user.id, '2FA_ENABLED', 'user', user.id, { email: user.email });

  res.json({ ok: true, message: 'Two-factor authentication is now enabled!' });
});

// Disable 2FA
router.post('/2fa/disable', authRequired, (req, res) => {
  const { password } = req.body || {};
  if (!password) {
    return res.status(400).json({ error: 'Current password is required to disable 2FA' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const isMatch = bcrypt.compareSync(String(password), user.password_hash);
  if (!isMatch) {
    return res.status(400).json({ error: 'Incorrect password' });
  }

  db.prepare(`UPDATE users SET two_fa_enabled = 0, two_fa_secret = NULL WHERE id = ?`).run(user.id);
  audit(req.user.id, '2FA_DISABLED', 'user', user.id, { email: user.email });

  res.json({ ok: true, message: 'Two-factor authentication has been disabled.' });
});

router.post('/logout', authRequired, (req, res) => {
  if (req.user?.id) {
    audit(req.user.id, 'USER_LOGOUT', 'user', req.user.id, {
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    });
  }
  res.json({ ok: true });
});

module.exports = router;
