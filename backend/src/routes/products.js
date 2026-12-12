const express = require('express');
const { v4: uuid } = require('uuid');
const { z } = require('zod');
const db = require('../db/database');
const { authRequired, requireRoles, branchWhere } = require('../middleware/auth');
const { audit } = require('../services/salesService');
const { parseOrThrow } = require('../utils/validate');
const { resolveProductScan } = require('../services/barcodeService');

const router = express.Router();

// Writes one row to the stock ledger (call inside the caller's transaction)
function logStock({ productId, qty, reason, reference, branchId, actorId, unitCost, note, shopId }) {
  const effectiveShopId = shopId
    || db.prepare(`SELECT shop_id FROM products WHERE id = ?`).get(productId)?.shop_id
    || null;
  db.prepare(
    `INSERT INTO stock_movements
     (id, shop_id, product_id, change_qty, reason, reference_id, branch_id, actor_id, unit_cost, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uuid(), effectiveShopId, productId, qty, reason, reference || null,
    branchId || null, actorId || null, unitCost ?? null, note || null
  );
}

// Admins manage everything; managers manage their own branch (or, with no branch, items they created)
function canManageProduct(req, product) {
  if (req.user.role === 'ADMIN') return true;
  if (req.user.role !== 'MANAGER') return false;
  if (req.branchId) return (product.branch_id || null) === req.branchId;
  return !product.created_by || product.created_by === req.user.id;
}

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required'),
  description: z.string().trim().optional().default(''),
});

const productSchema = z.object({
  name: z.string().trim().min(1),
  sku: z.string().trim().min(1),
  barcode: z.string().trim().optional().nullable(),
  price: z.coerce.number().nonnegative(),
  cost: z.coerce.number().nonnegative().optional().default(0),
  stockQty: z.coerce.number().int().nonnegative().optional().default(0),
  storeroomQty: z.coerce.number().int().nonnegative().optional().default(0),
  reorderLevel: z.coerce.number().int().nonnegative().optional().default(5),
  categoryId: z.union([z.string().min(1), z.null()]).optional(),
  packSize: z.coerce.number().int().min(1).optional().default(1),
  packagingType: z.string().trim().optional().default('Carton'),
  cartonCost: z.coerce.number().nonnegative().optional().nullable(),
  cartonBarcode: z.string().trim().optional().nullable(),
});

router.get('/', authRequired, (req, res) => {
  // Cashiers are restricted from accessing inventory management
  if (req.user.role === 'CASHIER' && req.query.scope !== 'pos') {
    return res.status(403).json({ error: 'Cashiers are not permitted to access inventory management' });
  }

  const q = (req.query.search || '').trim();
  const isPos = req.query.scope === 'pos' || req.user.role === 'CASHIER';

  let sql = `
    SELECT p.*, c.name AS category_name, u.name AS creator_name
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN users u ON u.id = p.created_by
    WHERE p.is_active = 1
  `;
  const params = [];

  // Multi-Tenant Isolation: strictly filter products by shop_id (PDF Level 3 enforcement)
  const tenantScope = req.tenantWhere('p.shop_id');
  sql += tenantScope.sql;
  params.push(...tenantScope.params);

  // Branch isolation: staff only see their branch; admins see all unless inside a branch
  const scope = branchWhere(req, 'p.branch_id');
  sql += scope.sql;
  params.push(...scope.params);

  // Legacy: a manager with no branch only sees inventory they created themselves
  if (!isPos && req.user.role === 'MANAGER' && !req.branchId) {
    sql += ` AND p.created_by = ?`;
    params.push(req.user.id);
  }

  if (q) {
    sql += ` AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  sql += ` ORDER BY p.name`;

  const rows = db.prepare(sql).all(...params);
  // Conceal wholesale unit cost from Cashiers
  const sanitizedRows = req.user.role === 'CASHIER'
    ? rows.map((r) => { const { cost, ...safe } = r; return safe; })
    : rows;

  res.json({ products: sanitizedRows });
});

router.get('/categories', authRequired, (req, res) => {
  const tenantScope = req.tenantWhere('c.shop_id');
  const prodTenantScope = req.tenantWhere('p.shop_id');
  const scope = branchWhere(req, 'p.branch_id');
  const categories = db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1 ${prodTenantScope.sql} ${scope.sql}) AS product_count
       FROM categories c
       WHERE 1=1 ${tenantScope.sql}
       ORDER BY c.name`
    )
    .all(...prodTenantScope.params, ...scope.params, ...tenantScope.params);
  res.json({ categories });
});

router.post('/categories', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const data = parseOrThrow(categorySchema, req.body || {});
    const id = uuid();
    const effectiveShopId = req.shopId || req.headers['x-tenant-id'] || req.headers['x-shop-id'] || req.body?.shop_id || db.prepare("SELECT id FROM shops ORDER BY rowid ASC LIMIT 1").get()?.id || 'shop-idol-mart';
    db.prepare(
      `INSERT INTO categories (id, shop_id, name, description) VALUES (?, ?, ?, ?)`
    ).run(id, effectiveShopId, data.name, data.description || null);
    audit(req.user.id, 'CATEGORY_CREATED', 'category', id, { ...data, shop_id: effectiveShopId });
    const category = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id);
    res.status(201).json({ category });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Category name already exists' });
    }
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.patch('/categories/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Category not found' });
    const data = parseOrThrow(categorySchema, {
      name: req.body.name ?? existing.name,
      description: req.body.description ?? existing.description ?? '',
    });
    db.prepare(
      `UPDATE categories SET name = ?, description = ? WHERE id = ?`
    ).run(data.name, data.description || null, existing.id);
    audit(req.user.id, 'CATEGORY_UPDATED', 'category', existing.id, data);
    const category = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(existing.id);
    res.json({ category });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Category name already exists' });
    }
    res.status(e.status || 400).json({ error: e.message });
  }
});

// Fast barcode / QR / SKU scan endpoint
router.get('/scan/:code', authRequired, async (req, res) => {
  const rawCode = (req.params.code || '').trim();
  if (!rawCode) return res.status(400).json({ error: 'Code is required' });

  try {
    const isCashier = req.user.role === 'CASHIER';
    const result = await resolveProductScan(rawCode, req.branchId, isCashier, req.shopId);

    if (result.product) {
      return res.json({ product: result.product, foundInBranch: true });
    }

    if (result.initialMatch) {
      return res.json({
        product: null,
        foundInBranch: false,
        initialMatch: result.initialMatch,
      });
    }

    return res.status(404).json({
      product: null,
      foundInBranch: false,
      initialMatch: null,
      error: `Product not found for scan: ${rawCode}`,
    });
  } catch (err) {
    console.error('Barcode scan resolution error:', err);
    return res.status(500).json({ error: 'Error resolving product barcode' });
  }
});

router.get('/:id', authRequired, (req, res) => {
  const tenantScope = req.tenantWhere('p.shop_id');
  const product = db.prepare(
    `SELECT p.*, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.id = ? ${tenantScope.sql}`
  ).get(req.params.id, ...tenantScope.params);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json({ product });
});

router.delete('/categories/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Category not found' });

    db.transaction(() => {
      db.prepare(`UPDATE products SET category_id = NULL WHERE category_id = ?`).run(existing.id);
      db.prepare(`DELETE FROM categories WHERE id = ?`).run(existing.id);
    })();

    audit(req.user.id, 'CATEGORY_DELETED', 'category', existing.id, { name: existing.name });
    res.json({ success: true, message: 'Category deleted' });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.post('/bulk', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Please provide at least one item to add.' });
    }

    const targetLocation = req.body.targetLocation === 'FLOOR' ? 'FLOOR' : 'STOREROOM';
    const branchId = req.branchId || null;
    const actorId = req.user.id;

    function generateUniqueSku(name) {
      const cleanName = (name || 'ITEM').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'ITEM';
      for (let i = 0; i < 5; i++) {
        const rand = Math.floor(1000 + Math.random() * 9000);
        const candidate = `${cleanName}-${rand}`;
        const exists = db.prepare(`SELECT id FROM products WHERE sku = ?`).get(candidate);
        if (!exists) return candidate;
      }
      return `${cleanName}-${Date.now().toString().slice(-6)}`;
    }

    const results = {
      created: 0,
      updated: 0,
      totalUnits: 0,
      totalCartons: 0,
      items: [],
      errors: [],
    };

    db.transaction(() => {
      for (let idx = 0; idx < rawItems.length; idx++) {
        const raw = rawItems[idx] || {};
        const name = String(raw.name || '').trim();
        if (!name) {
          results.errors.push(`Row #${idx + 1}: Item name is required`);
          continue;
        }

        const entryType = (raw.entryType || (raw.cartons && Number(raw.cartons) > 0 ? 'CARTON' : 'UNIT')).toUpperCase();
        const packSize = Math.max(1, parseInt(raw.packSize ?? raw.unitsPerCarton ?? 1, 10) || 1);
        const packagingType = String(raw.packagingType || 'Carton').trim();
        const cartons = Math.max(0, parseInt(raw.cartons ?? raw.cartonCount ?? 0, 10) || 0);

        let units = 0;
        if (entryType === 'CARTON' || cartons > 0) {
          const loose = Math.max(0, parseInt(raw.looseUnits ?? 0, 10) || 0);
          units = (cartons * packSize) + loose;
        } else {
          units = Math.max(0, parseInt(raw.unitsCount ?? raw.units ?? raw.qty ?? raw.storeroomQty ?? 0, 10) || 0);
        }

        const price = Math.max(0, parseFloat(raw.price ?? 0) || 0);
        let cost = Math.max(0, parseFloat(raw.cost ?? 0) || 0);
        let cartonCost = raw.cartonCost !== undefined && raw.cartonCost !== '' && raw.cartonCost !== null
          ? Math.max(0, parseFloat(raw.cartonCost) || 0)
          : null;

        if (cartonCost !== null && cartonCost > 0 && cost === 0 && packSize > 0) {
          cost = Math.round((cartonCost / packSize) * 100) / 100;
        } else if (cost > 0 && cartonCost === null && packSize > 1) {
          cartonCost = cost * packSize;
        }

        const reorderLevel = Math.max(1, parseInt(raw.reorderLevel ?? 5, 10) || 5);
        const categoryId = raw.categoryId || null;
        let barcode = raw.barcode ? String(raw.barcode).trim() : null;
        let cartonBarcode = raw.cartonBarcode ? String(raw.cartonBarcode).trim() : null;
        let customSku = raw.sku ? String(raw.sku).trim().toUpperCase() : null;

        // Check if barcode already exists on a different item
        if (barcode) {
          const barcodeOwner = db.prepare(`SELECT id, sku FROM products WHERE barcode = ?`).get(barcode);
          if (barcodeOwner && (!customSku || barcodeOwner.sku !== customSku)) {
            barcode = null;
          }
        }

        // Check if product exists in this branch (by SKU or exact Name)
        let existing = null;
        if (customSku) {
          existing = db.prepare(`SELECT * FROM products WHERE sku = ?`).get(customSku);
        }
        if (!existing) {
          if (branchId) {
            existing = db.prepare(`SELECT * FROM products WHERE LOWER(name) = LOWER(?) AND branch_id = ?`).get(name, branchId);
          } else {
            existing = db.prepare(`SELECT * FROM products WHERE LOWER(name) = LOWER(?)`).get(name);
          }
        }

        if (existing) {
          // Replenish existing item
          const nextStoreroom = targetLocation === 'STOREROOM' ? existing.storeroom_qty + units : existing.storeroom_qty;
          const nextFloor = targetLocation === 'FLOOR' ? existing.stock_qty + units : existing.stock_qty;
          const newPrice = price > 0 ? price : existing.price;
          const newCost = cost > 0 ? cost : existing.cost;
          const finalPackSize = packSize > 1 ? packSize : (existing.pack_size || 1);
          const finalPkgType = packagingType !== 'Carton' || !existing.packaging_type ? packagingType : (existing.packaging_type || 'Carton');
          const finalCartonCost = cartonCost ?? existing.carton_cost;

          db.prepare(`
            UPDATE products
            SET storeroom_qty = ?, stock_qty = ?, price = ?, cost = ?,
                pack_size = ?, packaging_type = ?, carton_cost = COALESCE(?, carton_cost),
                updated_at = datetime('now')
            WHERE id = ?
          `).run(nextStoreroom, nextFloor, newPrice, newCost, finalPackSize, finalPkgType, finalCartonCost, existing.id);

          const intakeDesc = cartons > 0
            ? `${cartons} ${packagingType}(s) [${packSize}/pk] = +${units} units`
            : `+${units} units`;

          if (units > 0) {
            logStock({
              productId: existing.id,
              qty: units,
              reason: targetLocation === 'STOREROOM' ? 'STOREROOM_BULK_INTAKE' : 'BULK_STOCK_INTAKE',
              reference: 'BULK_INTAKE',
              branchId: existing.branch_id,
              actorId,
              unitCost: newCost,
              note: `Bulk intake of ${intakeDesc} into ${targetLocation.toLowerCase()}`,
            });
          }

          results.updated++;
          results.totalUnits += units;
          if (cartons > 0) results.totalCartons += cartons;
          results.items.push({ id: existing.id, name: existing.name, sku: existing.sku, action: 'REPLENISHED', units, cartons });
        } else {
          // Create new item
          const id = uuid();
          const sku = customSku || generateUniqueSku(name);
          const storeroomQty = targetLocation === 'STOREROOM' ? units : 0;
          const stockQty = targetLocation === 'FLOOR' ? units : 0;

          db.prepare(`
            INSERT INTO products
            (id, sku, barcode, name, category_id, price, cost, stock_qty, storeroom_qty, reorder_level,
             pack_size, packaging_type, carton_cost, carton_barcode, created_by, branch_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            id,
            sku,
            barcode,
            name,
            categoryId,
            price,
            cost,
            stockQty,
            storeroomQty,
            reorderLevel,
            packSize,
            packagingType,
            cartonCost,
            cartonBarcode,
            actorId,
            branchId
          );

          const intakeDesc = cartons > 0
            ? `${cartons} ${packagingType}(s) [${packSize}/pk] = ${units} units`
            : `${units} units`;

          if (units > 0) {
            logStock({
              productId: id,
              qty: units,
              reason: targetLocation === 'STOREROOM' ? 'INITIAL_STOREROOM_STOCK' : 'INITIAL_STOCK',
              reference: 'BULK_INITIAL',
              branchId,
              actorId,
              unitCost: cost,
              note: `Bulk initial stock: ${intakeDesc} into ${targetLocation.toLowerCase()}`,
            });
          }

          results.created++;
          results.totalUnits += units;
          if (cartons > 0) results.totalCartons += cartons;
          results.items.push({ id, name, sku, action: 'CREATED', units, cartons });
        }
      }
    })();

    audit(actorId, 'BULK_ITEMS_PROCESSED', 'inventory', branchId || 'GLOBAL', {
      created: results.created,
      updated: results.updated,
      totalUnits: results.totalUnits,
      totalCartons: results.totalCartons,
      targetLocation,
    });

    const cartonMsg = results.totalCartons > 0 ? ` (${results.totalCartons} cartons/bulk packages)` : '';
    res.status(201).json({
      success: true,
      message: `Successfully processed ${results.created + results.updated} items (${results.created} new items created, ${results.updated} existing items replenished) with ${results.totalUnits.toLocaleString()} units count${cartonMsg}.`,
      results,
    });
  } catch (err) {
    console.error('Bulk products error:', err);
    res.status(500).json({ error: err.message || 'Failed to process bulk items' });
  }
});

router.post('/', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const data = parseOrThrow(productSchema, req.body || {});
    const id = uuid();
    const sku = String(data.sku).trim().toUpperCase();
    const barcode = data.barcode ? String(data.barcode).trim() : null;

    const effectiveShopId = req.shopId || req.headers['x-tenant-id'] || req.headers['x-shop-id'] || req.body?.shop_id || db.prepare("SELECT id FROM shops ORDER BY rowid ASC LIMIT 1").get()?.id || 'shop-idol-mart';

    if (barcode) {
      const existingBarcode = db.prepare(`SELECT id FROM products WHERE barcode = ? AND (shop_id = ? OR shop_id IS NULL)`).get(barcode, effectiveShopId || '');
      if (existingBarcode) {
        return res.status(409).json({ error: `Barcode '${barcode}' is already in use by another product in this shop` });
      }
    }

    db.transaction(() => {
      db.prepare(
        `INSERT INTO products
         (id, shop_id, sku, barcode, name, category_id, price, cost, stock_qty, storeroom_qty, reorder_level,
          pack_size, packaging_type, carton_cost, carton_barcode, created_by, branch_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        effectiveShopId,
        sku,
        barcode,
        data.name,
        data.categoryId || null,
        data.price,
        data.cost,
        data.stockQty,
        data.storeroomQty || 0,
        data.reorderLevel,
        data.packSize || 1,
        data.packagingType || 'Carton',
        data.cartonCost ?? (data.cost > 0 && (data.packSize || 1) > 1 ? data.cost * data.packSize : null),
        data.cartonBarcode || null,
        req.user.id,
        req.branchId || null
      );

      if (data.stockQty > 0) {
        logStock({
          productId: id,
          qty: data.stockQty,
          reason: 'INITIAL_STOCK',
          reference: 'INITIAL',
          branchId: req.branchId,
          actorId: req.user.id,
          unitCost: data.cost,
          shopId: req.shopId,
        });
      }

      if ((data.storeroomQty || 0) > 0) {
        logStock({
          productId: id,
          qty: data.storeroomQty,
          reason: 'INITIAL_STOREROOM_STOCK',
          reference: 'STOREROOM_INITIAL',
          branchId: req.branchId,
          actorId: req.user.id,
          unitCost: data.cost,
          note: `Initial storeroom warehouse stock: ${data.storeroomQty} units`,
          shopId: req.shopId,
        });
      }
    })();

    audit(req.user.id, 'PRODUCT_CREATED', 'product', id, { sku, barcode, name: data.name, price: data.price });
    const product = db.prepare(
      `SELECT p.*, c.name AS category_name, u.name AS creator_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN users u ON u.id = p.created_by
       WHERE p.id = ?`
    ).get(id);
    res.status(201).json({ product });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'SKU or Barcode already exists' });
    }
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.patch('/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Product not found' });

    if (!canManageProduct(req, existing)) {
      return res.status(403).json({ error: 'You can only edit inventory items in your own branch' });
    }

    const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const sku = req.body.sku !== undefined ? String(req.body.sku).trim().toUpperCase() : existing.sku;
    const barcode = req.body.barcode !== undefined ? (req.body.barcode ? String(req.body.barcode).trim() : null) : existing.barcode;
    const price = req.body.price !== undefined ? Number(req.body.price) : existing.price;
    const cost = req.body.cost !== undefined ? Number(req.body.cost) : existing.cost;
    const stockQty = req.body.stockQty !== undefined ? Number(req.body.stockQty) : existing.stock_qty;
    const storeroomQty = req.body.storeroomQty !== undefined ? Number(req.body.storeroomQty) : (existing.storeroom_qty || 0);
    const reorderLevel = req.body.reorderLevel !== undefined ? Number(req.body.reorderLevel) : existing.reorder_level;
    const categoryId =
      req.body.categoryId === undefined ? existing.category_id : (req.body.categoryId || null);
    const isActive = req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

    const packSize = req.body.packSize !== undefined ? Math.max(1, parseInt(req.body.packSize, 10) || 1) : (existing.pack_size || 1);
    const packagingType = req.body.packagingType !== undefined ? String(req.body.packagingType).trim() : (existing.packaging_type || 'Carton');
    const cartonCost = req.body.cartonCost !== undefined
      ? (req.body.cartonCost !== '' && req.body.cartonCost !== null ? Number(req.body.cartonCost) : null)
      : (existing.carton_cost ?? null);
    const cartonBarcode = req.body.cartonBarcode !== undefined
      ? (req.body.cartonBarcode ? String(req.body.cartonBarcode).trim() : null)
      : (existing.carton_barcode ?? null);

    if (sku !== existing.sku) {
      const duplicateSku = db.prepare(`SELECT id FROM products WHERE sku = ? AND id != ?`).get(sku, existing.id);
      if (duplicateSku) {
        return res.status(409).json({ error: `SKU '${sku}' is already in use by another product` });
      }
    }

    if (barcode && barcode !== existing.barcode) {
      const duplicateBarcode = db.prepare(`SELECT id FROM products WHERE barcode = ? AND id != ?`).get(barcode, existing.id);
      if (duplicateBarcode) {
        return res.status(409).json({ error: `Barcode '${barcode}' is already in use by another product` });
      }
    }

    const stockDiff = stockQty - existing.stock_qty;

    db.transaction(() => {
      db.prepare(
        `UPDATE products
         SET sku = ?, barcode = ?, name = ?, price = ?, cost = ?, stock_qty = ?, storeroom_qty = ?, reorder_level = ?,
             category_id = ?, is_active = ?, pack_size = ?, packaging_type = ?, carton_cost = ?, carton_barcode = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        sku,
        barcode,
        name,
        price,
        cost,
        stockQty,
        storeroomQty,
        reorderLevel,
        categoryId,
        isActive,
        packSize,
        packagingType,
        cartonCost,
        cartonBarcode,
        existing.id
      );

      if (stockDiff !== 0) {
        logStock({
          productId: existing.id,
          qty: stockDiff,
          reason: 'MANUAL_ADJUSTMENT',
          reference: 'MANUAL_EDIT',
          branchId: existing.branch_id,
          actorId: req.user.id,
          unitCost: cost,
          note: `Floor stock adjusted by ${stockDiff > 0 ? '+' : ''}${stockDiff} units`,
        });
      }

      const storeroomDiff = storeroomQty - (existing.storeroom_qty || 0);
      if (storeroomDiff !== 0) {
        logStock({
          productId: existing.id,
          qty: storeroomDiff,
          reason: 'STOREROOM_MANUAL_ADJUSTMENT',
          reference: 'STOREROOM_EDIT',
          branchId: existing.branch_id,
          actorId: req.user.id,
          unitCost: cost,
          note: `Storeroom stock adjusted by ${storeroomDiff > 0 ? '+' : ''}${storeroomDiff} units (${existing.storeroom_qty || 0} -> ${storeroomQty})`,
        });
      }
    })();

    audit(req.user.id, 'PRODUCT_UPDATED', 'product', existing.id, {
      ...req.body,
      previousSku: existing.sku,
      previousStock: existing.stock_qty,
      newStock: stockQty,
    });

    const product = db.prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`
    ).get(existing.id);

    res.json({ product });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'SKU already exists' });
    }
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.delete('/:id', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Product not found' });

    if (!canManageProduct(req, existing)) {
      return res.status(403).json({ error: 'You can only delete inventory items in your own branch' });
    }

    // Check if product is referenced in sales or stock movements
    const saleRefCount = db.prepare(`SELECT COUNT(*) AS c FROM sale_items WHERE product_id = ?`).get(existing.id)?.c || 0;
    const movementRefCount = db.prepare(`SELECT COUNT(*) AS c FROM stock_movements WHERE product_id = ?`).get(existing.id)?.c || 0;

    if (saleRefCount > 0 || movementRefCount > 0) {
      // Soft-delete to preserve sales history and relational integrity
      db.prepare(
        `UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`
      ).run(existing.id);
      audit(req.user.id, 'PRODUCT_DEACTIVATED', 'product', existing.id, {
        name: existing.name,
        sku: existing.sku,
        reason: 'Preserved in sales history',
      });
    } else {
      // Hard delete if never sold or moved
      db.prepare(`DELETE FROM products WHERE id = ?`).run(existing.id);
      audit(req.user.id, 'PRODUCT_DELETED', 'product', existing.id, {
        name: existing.name,
        sku: existing.sku,
      });
    }

    res.json({ success: true, message: `Product '${existing.name}' removed successfully` });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------
// STOCK LEDGER: restock + history
// ---------------------------------------------------------------------

// Receive new stock (ADD) or record a physical stock count (SET)
router.post('/:id/restock', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Product not found' });
    if (!canManageProduct(req, existing)) {
      return res.status(403).json({ error: 'You can only restock items in your own branch' });
    }

    const mode = req.body.mode === 'SET' ? 'SET' : 'ADD';
    const qty = Number(req.body.qty);
    if (!Number.isInteger(qty) || qty < 0 || (mode === 'ADD' && qty === 0)) {
      return res.status(400).json({ error: 'Enter a valid whole-number quantity' });
    }

    const unitCost = req.body.unitCost !== undefined && req.body.unitCost !== ''
      ? Number(req.body.unitCost) : null;
    if (unitCost !== null && (Number.isNaN(unitCost) || unitCost < 0)) {
      return res.status(400).json({ error: 'Invalid unit cost' });
    }
    const newPrice = req.body.price !== undefined && req.body.price !== ''
      ? Number(req.body.price) : null;
    if (newPrice !== null && (Number.isNaN(newPrice) || newPrice < 0)) {
      return res.status(400).json({ error: 'Invalid selling price' });
    }
    const note = req.body.note ? String(req.body.note).trim().slice(0, 200) : null;

    const nextQty = mode === 'ADD' ? existing.stock_qty + qty : qty;
    const diff = nextQty - existing.stock_qty;

    db.transaction(() => {
      db.prepare(
        `UPDATE products SET stock_qty = ?, cost = COALESCE(?, cost), price = COALESCE(?, price),
           updated_at = datetime('now') WHERE id = ?`
      ).run(nextQty, unitCost, newPrice, existing.id);

      if (diff !== 0) {
        logStock({
          productId: existing.id,
          qty: diff,
          reason: mode === 'ADD' ? 'RESTOCK' : 'STOCK_COUNT',
          reference: mode === 'ADD' ? 'RESTOCK' : 'COUNT',
          branchId: existing.branch_id,
          actorId: req.user.id,
          unitCost: unitCost ?? existing.cost,
          note,
        });
      }
    })();

    audit(req.user.id, 'PRODUCT_RESTOCKED', 'product', existing.id, {
      name: existing.name, mode, qty, previousStock: existing.stock_qty, newStock: nextQty, unitCost, note,
    });

    const product = db.prepare(
      `SELECT p.*, c.name AS category_name FROM products p
       LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?`
    ).get(existing.id);
    res.json({ product });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

// Stock history by day / month / year / all time (or custom from-to)
router.get('/stock/history', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  const period = ['day', 'month', 'year', 'all', 'custom'].includes(req.query.period)
    ? req.query.period : 'day';
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '')
    ? req.query.date : new Date().toISOString().slice(0, 10);

  let where = ' WHERE 1=1 ';
  const params = [];

  if (period === 'day') {
    where += ` AND date(sm.created_at) = date(?) `;
    params.push(anchor);
  } else if (period === 'month') {
    where += ` AND strftime('%Y-%m', sm.created_at) = strftime('%Y-%m', ?) `;
    params.push(anchor);
  } else if (period === 'year') {
    where += ` AND strftime('%Y', sm.created_at) = strftime('%Y', ?) `;
    params.push(anchor);
  } else if (period === 'custom') {
    if (req.query.from) { where += ` AND date(sm.created_at) >= date(?) `; params.push(req.query.from); }
    if (req.query.to) { where += ` AND date(sm.created_at) <= date(?) `; params.push(req.query.to); }
  }

  // Multi-Tenant Isolation: only show movements belonging to the active shop
  const tenantScope = req.tenantWhere('sm.shop_id');
  where += tenantScope.sql;
  params.push(...tenantScope.params);

  const scope = branchWhere(req, 'sm.branch_id');
  where += scope.sql;
  params.push(...scope.params);

  if (req.query.productId) {
    where += ` AND sm.product_id = ? `;
    params.push(req.query.productId);
  }
  if (req.query.reason) {
    where += ` AND sm.reason = ? `;
    params.push(req.query.reason);
  }
  if (req.query.actor) {
    where += ` AND (u.name LIKE ? OR u.email LIKE ? OR cu.name LIKE ? OR cu.email LIKE ? OR sm.actor_name LIKE ? OR sm.actor_email LIKE ?) `;
    const term = `%${req.query.actor}%`;
    params.push(term, term, term, term, term, term);
  }

  // Actor resolution: the user who logged the movement, or — for legacy sale
  // rows without an actor — the cashier who rang up the referenced sale.
  const actorJoins = `
    LEFT JOIN users u ON u.id = sm.actor_id
    LEFT JOIN sales s ON s.id = sm.reference_id
    LEFT JOIN users cu ON cu.id = s.cashier_id
  `;

  const entries = db.prepare(`
    SELECT sm.id, sm.created_at, sm.reason, sm.change_qty, sm.note, sm.reference_id,
           COALESCE(sm.unit_cost, p.cost, 0) AS unit_cost,
           p.name AS product_name, p.sku,
           COALESCE(u.id, cu.id) AS actor_id,
           COALESCE(u.name, sm.actor_name, s.cashier_name, cu.name) AS actor_name,
           COALESCE(u.role, sm.actor_role, cu.role) AS actor_role,
           COALESCE(u.email, sm.actor_email, cu.email) AS actor_email,
           CASE WHEN u.id IS NULL AND sm.actor_name IS NOT NULL
                AND (cu.id IS NULL OR cu.id = 'system-archived-staff') THEN 1 ELSE 0 END AS actor_removed,
           b.name AS branch_name
    FROM stock_movements sm
    JOIN products p ON p.id = sm.product_id
    ${actorJoins}
    LEFT JOIN branches b ON b.id = sm.branch_id
    ${where}
    ORDER BY sm.created_at DESC
    LIMIT 1000
  `).all(...params);

  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN sm.reason IN ('RESTOCK','INITIAL_STOCK') THEN sm.change_qty END), 0) AS unitsReceived,
      COALESCE(SUM(CASE WHEN sm.reason IN ('RESTOCK','INITIAL_STOCK')
        THEN sm.change_qty * COALESCE(sm.unit_cost, p.cost, 0) END), 0) AS costReceived,
      COALESCE(SUM(CASE WHEN sm.reason = 'SALE' THEN -sm.change_qty END), 0) AS unitsSold,
      COALESCE(SUM(CASE WHEN sm.reason = 'VOID' THEN sm.change_qty END), 0) AS unitsReturned,
      COALESCE(SUM(CASE WHEN sm.reason IN ('MANUAL_ADJUSTMENT','STOCK_COUNT') THEN sm.change_qty END), 0) AS netAdjustments,
      COUNT(*) AS movements
    FROM stock_movements sm
    JOIN products p ON p.id = sm.product_id
    ${actorJoins}
    ${where}
  `).get(...params);

  const bucketExpr = period === 'day'
    ? `strftime('%H:00', sm.created_at)`
    : period === 'month' || period === 'custom'
    ? `date(sm.created_at)`
    : `strftime('%Y-%m', sm.created_at)`;

  const series = db.prepare(`
    SELECT ${bucketExpr} AS bucket,
      COALESCE(SUM(CASE WHEN sm.reason IN ('RESTOCK','INITIAL_STOCK') THEN sm.change_qty END), 0) AS received,
      COALESCE(SUM(CASE WHEN sm.reason = 'SALE' THEN -sm.change_qty END), 0) AS sold
    FROM stock_movements sm
    JOIN products p ON p.id = sm.product_id
    ${actorJoins}
    ${where}
    GROUP BY bucket ORDER BY bucket
  `).all(...params);

  res.json({ period, date: anchor, entries, totals, series, truncated: entries.length >= 1000 });
});

module.exports = router;
