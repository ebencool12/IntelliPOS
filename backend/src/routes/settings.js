const express = require('express');
const { z } = require('zod');
const db = require('../db/database');
const { authRequired, requireRoles } = require('../middleware/auth');
const { audit } = require('../services/salesService');
const { parseOrThrow } = require('../utils/validate');

const router = express.Router();

const settingsSchema = z.object({
  // 1. Store Profile
  store_name: z.string().trim().min(1, 'Store name is required'),
  store_phone: z.string().trim().min(1, 'Store phone is required'),
  store_address: z.string().trim().min(1, 'Store address is required'),
  store_email: z.string().trim().optional().or(z.literal('')),
  tin_number: z.string().trim().optional().or(z.literal('')),
  branch_name: z.string().trim().optional().or(z.literal('')),
  branch_location: z.string().trim().optional().or(z.literal('')),
  branch_address: z.string().trim().optional().or(z.literal('')),
  branch_phone: z.string().trim().optional().or(z.literal('')),
  branch_email: z.string().trim().optional().or(z.literal('')),

  // 2. Receipt & Printing
  receipt_footer: z.string().trim().optional().default('Thank you for your purchase!'),
  receipt_policy: z.string().trim().optional().default('Items returned within 7 days in original condition are eligible for exchange with receipt.'),
  paper_width: z.enum(['80mm', '58mm']).optional().default('80mm'),
  print_cashier_name: z.coerce.string().optional().default('true'),
  print_tax_breakdown: z.coerce.string().optional().default('true'),
  print_qr_code: z.coerce.string().optional().default('true'),
  auto_print_receipt: z.coerce.string().optional().default('false'),
  receipt_color: z.string().trim().optional().default('#006994'),
  receipt_accent_color: z.string().trim().optional().default('#0ea5e9'),
  receipt_font: z.enum(['sans', 'mono', 'serif', 'condensed']).optional().default('sans'),
  receipt_show_logo: z.coerce.string().optional().default('true'),

  // 3. Payments, Tax & Pricing
  currency: z.string().trim().min(1).max(8).default('GHS'),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
  tax_mode: z.enum(['INCLUSIVE', 'EXCLUSIVE']).optional().default('INCLUSIVE'),
  max_cashier_discount: z.coerce.number().min(0).max(100).optional().default(15),
  enable_cash: z.coerce.string().optional().default('true'),
  enable_momo: z.coerce.string().optional().default('true'),
  enable_split: z.coerce.string().optional().default('true'),
  momo_phone: z.string().trim().optional().default('233241234567'),
  momo_provider: z.enum(['MTN', 'TELECEL', 'AT']).optional().default('MTN'),
  momo_env: z.enum(['SANDBOX', 'LIVE']).optional().default('SANDBOX'),

  // 4. Inventory Rules
  default_reorder_level: z.coerce.number().min(1).optional().default(5),
  allow_negative_stock: z.coerce.string().optional().default('false'),
  sku_prefix: z.string().trim().optional().default('IFM-'),

  // 5. Store Branding & Theme Personalization (Options 1, 2, 3)
  brand_theme: z.string().trim().optional().default('SEA_BLUE'),
  brand_primary: z.string().trim().optional().default('#006994'),
  brand_accent: z.string().trim().optional().default('#0ea5e9'),
  brand_mode: z.enum(['LIGHT', 'DARK', 'AUTO']).optional().default('LIGHT'),
  brand_auto_start: z.string().trim().regex(/^\d{1,2}:\d{2}$/, 'Invalid start time format (HH:MM)').optional().default('19:00'),
  brand_auto_end: z.string().trim().regex(/^\d{1,2}:\d{2}$/, 'Invalid end time format (HH:MM)').optional().default('06:00'),
  store_logo: z.string().optional().or(z.literal('')).default(''),
}).transform((data) => ({
  ...data,
  tax_rate: data.tax_rate > 1 ? data.tax_rate / 100 : data.tax_rate,
}));

function readSettings(branchId = null, shopId = 'shop-idol-mart') {
  let shopInfo = null;
  if (shopId) {
    try {
      shopInfo = db.prepare('SELECT id, name, currency FROM shops WHERE id = ?').get(shopId);
    } catch {}
  }

  const rows = db.prepare(
    `SELECT key, value FROM store_settings 
     WHERE shop_id = ? OR shop_id IS NULL 
     ORDER BY CASE WHEN shop_id = ? THEN 1 ELSE 0 END ASC`
  ).all(shopId, shopId);

  const defaults = {
    store_name: shopInfo?.name || 'IntelliPOS Retail',
    store_phone: '+233 24 123 4567',
    store_address: 'Accra, Ghana',
    store_email: 'support@intellipos.com',
    tin_number: 'P0012345678',
    branch_name: 'Main Branch',
    branch_location: 'Central District, Accra',
    branch_address: 'Plot 14, Ring Road Central, Accra, Ghana',
    branch_phone: '+233 24 123 4567',
    branch_email: 'main@intellipos.com',
    receipt_footer: 'Thank you for shopping with us!',
    receipt_policy: 'Items returned within 7 days in original condition are eligible for exchange with receipt.',
    paper_width: '80mm',
    print_cashier_name: 'true',
    print_tax_breakdown: 'true',
    print_qr_code: 'true',
    auto_print_receipt: 'false',
    currency: shopInfo?.currency || 'GHS',
    tax_rate: '0',
    tax_mode: 'INCLUSIVE',
    max_cashier_discount: '15',
    enable_cash: 'true',
    enable_momo: 'true',
    enable_split: 'true',
    momo_phone: '233241234567',
    momo_provider: 'MTN',
    momo_env: 'SANDBOX',
    default_reorder_level: '5',
    allow_negative_stock: 'false',
    sku_prefix: 'IFM-',
    brand_theme: 'SEA_BLUE',
    brand_primary: '#006994',
    brand_accent: '#0ea5e9',
    brand_mode: 'LIGHT',
    brand_auto_start: '19:00',
    brand_auto_end: '06:00',
    store_logo: '',
    receipt_color: '#006994',
    receipt_accent_color: '#0ea5e9',
    receipt_font: 'sans',
    receipt_show_logo: 'true',
  };
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const result = { ...defaults, ...stored };

  if (branchId) {
    const b = db.prepare('SELECT id, name, location, address, phone, email FROM branches WHERE id = ?').get(branchId);
    if (b) {
      result.branch_id = b.id;
      result.branch_name = b.name;
      result.branch_location = b.location || result.branch_location;
      result.branch_address = b.address || b.location || result.branch_address;
      result.branch_phone = b.phone || result.branch_phone;
      result.branch_email = b.email || result.branch_email;
      result.active_branch = b;
    }
  }

  return result;
}

const themeSchema = z.object({
  brand_theme: z.string().trim().optional(),
  brand_primary: z.string().trim().regex(/^#[0-9a-fA-F]{3,8}$/, 'Invalid primary color hex').optional(),
  brand_accent: z.string().trim().regex(/^#[0-9a-fA-F]{3,8}$/, 'Invalid accent color hex').optional(),
  brand_mode: z.enum(['LIGHT', 'DARK', 'AUTO']).optional(),
  brand_auto_start: z.string().trim().regex(/^\d{1,2}:\d{2}$/, 'Invalid start time format (HH:MM)').optional(),
  brand_auto_end: z.string().trim().regex(/^\d{1,2}:\d{2}$/, 'Invalid end time format (HH:MM)').optional(),
  store_logo: z.string().optional().or(z.literal('')),
  receipt_color: z.string().trim().optional(),
  receipt_accent_color: z.string().trim().optional(),
  receipt_font: z.enum(['sans', 'mono', 'serif', 'condensed']).optional(),
  receipt_show_logo: z.coerce.string().optional(),
});

function handleThemeUpdate(req, res) {
  try {
    const data = parseOrThrow(themeSchema, req.body || {});
    const targetBranchId = req.branchId || req.user.branch_id;
    const shopId = req.shopId || req.user.shop_id || 'shop-idol-mart';

    const upsert = db.prepare(
      `INSERT INTO store_settings (key, value, shop_id) VALUES (?, ?, ?)
       ON CONFLICT(key, shop_id) DO UPDATE SET value = excluded.value`
    );

    const txn = db.transaction(() => {
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) {
          upsert.run(key, String(value ?? ''), shopId);
        }
      }
    });
    txn();

    audit(req.user.id, 'THEME_CUSTOMIZED', 'store_settings', null, data, shopId);
    res.json({ success: true, settings: readSettings(targetBranchId, shopId) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
}

router.get('/', authRequired, (req, res) => {
  const branchId = req.branchId || req.user.branch_id;
  const shopId = req.shopId || req.user.shop_id || 'shop-idol-mart';
  res.json({ settings: readSettings(branchId, shopId) });
});

router.put('/theme', authRequired, requireRoles('ADMIN'), handleThemeUpdate);
router.patch('/theme', authRequired, requireRoles('ADMIN'), handleThemeUpdate);

router.put('/', authRequired, requireRoles('ADMIN'), (req, res) => {
  try {
    const data = parseOrThrow(settingsSchema, req.body || {});
    const targetBranchId = req.branchId || req.user.branch_id;
    const shopId = req.shopId || req.user.shop_id || 'shop-idol-mart';

    const upsert = db.prepare(
      `INSERT INTO store_settings (key, value, shop_id) VALUES (?, ?, ?)
       ON CONFLICT(key, shop_id) DO UPDATE SET value = excluded.value`
    );

    const txn = db.transaction(() => {
      for (const [key, value] of Object.entries(data)) {
        upsert.run(key, String(value ?? ''), shopId);
      }

      if (targetBranchId) {
        db.prepare(`
          UPDATE branches
          SET location = COALESCE(?, location),
              address = COALESCE(?, address),
              phone = COALESCE(?, phone),
              email = COALESCE(?, email)
          WHERE id = ?
        `).run(
          data.branch_location || data.location || null,
          data.branch_address || data.store_address || null,
          data.branch_phone || data.store_phone || null,
          data.branch_email || data.store_email || null,
          targetBranchId
        );
      }
    });
    txn();

    audit(req.user.id, 'SETTINGS_UPDATED', 'store_settings', targetBranchId, data, shopId);
    res.json({ settings: readSettings(targetBranchId, shopId) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

module.exports = router;
