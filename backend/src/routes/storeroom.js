const express = require('express');
const { v4: uuid } = require('uuid');
const db = require('../db/database');
const { authRequired, requireRoles, branchWhere } = require('../middleware/auth');
const { audit } = require('../services/salesService');

const router = express.Router();

// Helper to log in stock_movements
function logStock({ productId, qty, reason, reference, branchId, actorId, unitCost, note, shopId }) {
  db.prepare(
    `INSERT INTO stock_movements
     (id, shop_id, product_id, change_qty, reason, reference_id, branch_id, actor_id, unit_cost, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uuid(), shopId || null, productId, qty, reason, reference || null,
    branchId || null, actorId || null, unitCost ?? null, note || null
  );
}

// Check permission
function canManageBranch(req, branchId) {
  if (req.user.role === 'ADMIN' && !req.user.branch_id) return true;
  const userBranch = req.branchId || req.user.branch_id;
  if (!userBranch) return true;
  return userBranch === branchId;
}

// ---------------------------------------------------------------------
// GET /summary: High-level KPI metrics for storeroom
// ---------------------------------------------------------------------
router.get('/summary', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const scopeP = branchWhere(req, 'p.branch_id');
    const tenantP = req.tenantWhere('p.shop_id');
    const scopeT = branchWhere(req, 't.branch_id');
    const tenantT = req.tenantWhere('t.shop_id');

    const stockStats = db.prepare(`
      SELECT
        COUNT(*) AS total_items,
        COALESCE(SUM(p.storeroom_qty), 0) AS total_storeroom_units,
        COALESCE(SUM(p.stock_qty), 0) AS total_floor_units,
        COALESCE(SUM(CASE WHEN p.pack_size > 1 THEN CAST(p.storeroom_qty / p.pack_size AS INTEGER) ELSE 0 END), 0) AS total_cartons,
        SUM(CASE WHEN p.storeroom_qty <= p.reorder_level THEN 1 ELSE 0 END) AS low_storeroom_items
      FROM products p
      WHERE p.is_active = 1 ${scopeP.sql} ${tenantP.sql}
    `).get(...scopeP.params, ...tenantP.params);

    const todayTransfers = db.prepare(`
      SELECT
        COUNT(*) AS count_today,
        COALESCE(SUM(CASE WHEN t.direction = 'TO_FLOOR' THEN t.qty ELSE 0 END), 0) AS units_to_floor_today,
        COALESCE(SUM(CASE WHEN t.direction = 'TO_STOREROOM' THEN t.qty ELSE 0 END), 0) AS units_to_storeroom_today
      FROM storeroom_transfers t
      WHERE date(t.created_at) = date('now') ${scopeT.sql} ${tenantT.sql}
    `).get(...scopeT.params, ...tenantT.params);

    res.json({
      summary: {
        totalItems: stockStats?.total_items || 0,
        totalStoreroomUnits: stockStats?.total_storeroom_units || 0,
        totalFloorUnits: stockStats?.total_floor_units || 0,
        totalCartons: stockStats?.total_cartons || 0,
        lowStoreroomItems: stockStats?.low_storeroom_items || 0,
        transfersTodayCount: todayTransfers?.count_today || 0,
        unitsToFloorToday: todayTransfers?.units_to_floor_today || 0,
        unitsToStoreroomToday: todayTransfers?.units_to_storeroom_today || 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------
// GET /products: Storeroom vs Floor inventory listing
// ---------------------------------------------------------------------
router.get('/products', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const scope = branchWhere(req, 'p.branch_id');
    const tenantScope = req.tenantWhere('p.shop_id');
    const q = (req.query.search || '').trim();
    const categoryId = (req.query.category || '').trim();
    const filter = (req.query.filter || 'all').toLowerCase(); // 'all', 'low_storeroom', 'has_storeroom'

    let sql = `
      SELECT p.id, p.sku, p.barcode, p.name, p.price, p.cost, p.stock_qty, p.storeroom_qty,
             p.reorder_level, p.is_active, p.branch_id,
             COALESCE(p.pack_size, 1) AS pack_size,
             COALESCE(p.packaging_type, 'Carton') AS packaging_type,
             p.carton_cost, p.carton_barcode,
             c.id AS category_id, c.name AS category_name,
             b.name AS branch_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN branches b ON b.id = p.branch_id
      WHERE p.is_active = 1 ${scope.sql} ${tenantScope.sql}
    `;
    const params = [...scope.params, ...tenantScope.params];

    if (q) {
      sql += ` AND (UPPER(p.name) LIKE UPPER(?) OR UPPER(p.sku) LIKE UPPER(?) OR p.barcode LIKE ?)`;
      const term = `%${q}%`;
      params.push(term, term, term);
    }

    if (categoryId) {
      sql += ` AND p.category_id = ?`;
      params.push(categoryId);
    }

    if (filter === 'low_storeroom') {
      sql += ` AND p.storeroom_qty <= p.reorder_level`;
    } else if (filter === 'has_storeroom') {
      sql += ` AND p.storeroom_qty > 0`;
    }

    sql += ` ORDER BY p.name ASC`;

    const products = db.prepare(sql).all(...params);
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------
// POST /transfer: Move stock between Storeroom and Shop Floor (POS)
// ---------------------------------------------------------------------
router.post('/transfer', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const { productId, qty, direction = 'TO_FLOOR', notes, transferType = 'UNIT', cartons } = req.body || {};

    if (!productId) return res.status(400).json({ error: 'Product ID is required' });

    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    if (!canManageBranch(req, product.branch_id)) {
      return res.status(403).json({ error: 'You are only authorized to transfer stock for your assigned branch' });
    }

    const packSize = Math.max(1, parseInt(product.pack_size || 1, 10));
    const packagingLabel = product.packaging_type || 'Carton';
    let parsedQty = 0;
    let cartonCount = 0;

    if (String(transferType).toUpperCase() === 'CARTON' || (cartons !== undefined && parseInt(cartons, 10) > 0)) {
      cartonCount = parseInt(cartons, 10);
      if (!Number.isInteger(cartonCount) || cartonCount <= 0) {
        return res.status(400).json({ error: 'Carton quantity must be a positive whole number' });
      }
      parsedQty = cartonCount * packSize;
    } else {
      parsedQty = parseInt(qty, 10);
      if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
        return res.status(400).json({ error: 'Quantity must be a positive whole number' });
      }
    }

    let normDirection = direction;
    if (normDirection === 'STOREROOM_TO_FLOOR') normDirection = 'TO_FLOOR';
    if (normDirection === 'FLOOR_TO_STOREROOM') normDirection = 'TO_STOREROOM';

    const validDirections = ['TO_FLOOR', 'TO_STOREROOM'];
    if (!validDirections.includes(normDirection)) {
      return res.status(400).json({ error: 'Invalid transfer direction' });
    }

    // Check balances
    if (normDirection === 'TO_FLOOR') {
      if (product.storeroom_qty < parsedQty) {
        const availableCartons = Math.floor(product.storeroom_qty / packSize);
        return res.status(400).json({
          error: `Insufficient storeroom stock: only ${product.storeroom_qty} units available (${availableCartons} full ${packagingLabel}s).`,
        });
      }
    } else {
      if (product.stock_qty < parsedQty) {
        return res.status(400).json({
          error: `Insufficient floor stock: only ${product.stock_qty} units available to return to storeroom.`,
        });
      }
    }

    const nextStoreroomQty = normDirection === 'TO_FLOOR'
      ? product.storeroom_qty - parsedQty
      : product.storeroom_qty + parsedQty;

    const nextStockQty = normDirection === 'TO_FLOOR'
      ? product.stock_qty + parsedQty
      : product.stock_qty - parsedQty;

    const transferId = uuid();
    const sourceLoc = normDirection === 'TO_FLOOR' ? 'Storeroom' : 'Shop Floor / POS';
    const destLoc = normDirection === 'TO_FLOOR' ? 'Shop Floor / POS' : 'Storeroom';
    const transferDescriptor = cartonCount > 0
      ? `${cartonCount} ${packagingLabel}(s) (${parsedQty} units)`
      : `${parsedQty} units`;

    db.transaction(() => {
      // 1. Update product balances
      db.prepare(`
        UPDATE products
        SET storeroom_qty = ?, stock_qty = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStoreroomQty, nextStockQty, product.id);

      // 2. Insert into storeroom_transfers trace log
      db.prepare(`
        INSERT INTO storeroom_transfers (
          id, product_id, branch_id, qty, direction, source_location, destination_location, actor_id, actor_name, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        transferId,
        product.id,
        product.branch_id,
        parsedQty,
        normDirection,
        sourceLoc,
        destLoc,
        req.user.id,
        req.user.name || 'System Administrator',
        notes ? `${transferDescriptor} - ${String(notes).trim()}` : transferDescriptor
      );

      // 3. Log in stock movements ledger
      logStock({
        productId: product.id,
        qty: normDirection === 'TO_FLOOR' ? parsedQty : -parsedQty,
        reason: normDirection === 'TO_FLOOR' ? 'STOREROOM_TO_FLOOR' : 'FLOOR_TO_STOREROOM',
        reference: transferId,
        branchId: product.branch_id,
        actorId: req.user.id,
        unitCost: product.cost,
        note: `Transferred ${transferDescriptor} from ${sourceLoc} to ${destLoc}${notes ? ` - ${notes}` : ''}`,
      });
    })();

    audit(req.user.id, 'STOREROOM_TRANSFER', 'product', product.id, {
      productName: product.name,
      sku: product.sku,
      qty: parsedQty,
      cartons: cartonCount,
      direction: normDirection,
      previousStoreroom: product.storeroom_qty,
      newStoreroom: nextStoreroomQty,
      previousFloor: product.stock_qty,
      newFloor: nextStockQty,
      notes,
    });

    const updated = db.prepare(`
      SELECT p.*, c.name AS category_name, b.name AS branch_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN branches b ON b.id = p.branch_id
      WHERE p.id = ?
    `).get(product.id);

    res.json({
      success: true,
      product: updated,
      message: direction === 'TO_FLOOR'
        ? `Successfully transferred ${transferDescriptor} of "${product.name}" to POS / Shop Floor!`
        : `Successfully moved ${transferDescriptor} of "${product.name}" back to Storeroom.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------
// POST /intake: Receive shipment directly into Storeroom (Carton or Units)
// ---------------------------------------------------------------------
router.post('/intake', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const { productId, qty, unitCost, cartonCost, note, intakeType = 'UNIT', cartons, packSize, packagingType } = req.body || {};
    if (!productId) return res.status(400).json({ error: 'Product ID is required' });

    const product = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    if (!canManageBranch(req, product.branch_id)) {
      return res.status(403).json({ error: 'You are only authorized to manage inventory in your assigned branch' });
    }

    const currentPackSize = Math.max(1, parseInt(packSize || product.pack_size || 1, 10));
    const currentPkgType = String(packagingType || product.packaging_type || 'Carton').trim();
    let parsedQty = 0;
    let cartonCount = 0;
    let costVal = product.cost;

    if (String(intakeType).toUpperCase() === 'CARTON' || (cartons !== undefined && parseInt(cartons, 10) > 0)) {
      cartonCount = parseInt(cartons, 10);
      if (!Number.isInteger(cartonCount) || cartonCount <= 0) {
        return res.status(400).json({ error: 'Cartons count must be a positive whole number' });
      }
      const loose = Math.max(0, parseInt(req.body.looseQty || 0, 10) || 0);
      parsedQty = (cartonCount * currentPackSize) + loose;

      if (cartonCost !== undefined && cartonCost !== '' && Number(cartonCost) >= 0) {
        const cCost = Number(cartonCost);
        costVal = currentPackSize > 0 ? (cCost / currentPackSize) : cCost;
      } else if (unitCost !== undefined && unitCost !== '' && Number(unitCost) >= 0) {
        costVal = Number(unitCost);
      }
    } else {
      parsedQty = parseInt(qty, 10);
      if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
        return res.status(400).json({ error: 'Quantity must be a positive whole number' });
      }
      if (unitCost !== undefined && unitCost !== '' && Number(unitCost) >= 0) {
        costVal = Number(unitCost);
      }
    }

    const nextStoreroomQty = product.storeroom_qty + parsedQty;
    const finalCartonCost = cartonCost !== undefined && cartonCost !== '' ? Number(cartonCost) : (costVal * currentPackSize);

    db.transaction(() => {
      db.prepare(`
        UPDATE products
        SET storeroom_qty = ?, cost = COALESCE(?, cost),
            pack_size = ?, packaging_type = ?,
            carton_cost = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStoreroomQty, costVal, currentPackSize, currentPkgType, finalCartonCost, product.id);

      const intakeSummaryNote = cartonCount > 0
        ? `Received ${cartonCount} ${currentPkgType}(s) [${currentPackSize}/pk] = +${parsedQty} units into storeroom${note ? ` - ${note}` : ''}`
        : (note ? `Storeroom Intake: ${note}` : `Received ${parsedQty} units into storeroom`);

      logStock({
        productId: product.id,
        qty: parsedQty,
        reason: 'STOREROOM_RECEIVE',
        reference: 'SUPPLIER_INTAKE',
        branchId: product.branch_id,
        actorId: req.user.id,
        unitCost: costVal,
        note: intakeSummaryNote,
      });
    })();

    audit(req.user.id, 'STOREROOM_INTAKE', 'product', product.id, {
      productName: product.name,
      sku: product.sku,
      qtyAdded: parsedQty,
      cartonsAdded: cartonCount,
      packSize: currentPackSize,
      packagingType: currentPkgType,
      newStoreroomQty: nextStoreroomQty,
      unitCost: costVal,
      note,
    });

    const updated = db.prepare(`
      SELECT p.*, c.name AS category_name, b.name AS branch_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN branches b ON b.id = p.branch_id
      WHERE p.id = ?
    `).get(product.id);

    res.json({
      success: true,
      product: updated,
      message: cartonCount > 0
        ? `Successfully received ${cartonCount} ${currentPkgType}(s) (${parsedQty} units total) of "${product.name}" into Storeroom!`
        : `Received ${parsedQty} units of "${product.name}" into Storeroom stock.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------
// GET /transfers: Trace and audit log of all goods taken from Storeroom
// ---------------------------------------------------------------------
router.get('/transfers', authRequired, requireRoles('ADMIN', 'MANAGER'), (req, res) => {
  try {
    const scope = branchWhere(req, 't.branch_id');
    const tenantScope = req.tenantWhere('t.shop_id');
    const q = (req.query.search || '').trim();
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 300);

    let sql = `
      SELECT t.*,
             p.name AS product_name, p.sku AS product_sku, p.barcode AS product_barcode,
             b.name AS branch_name
      FROM storeroom_transfers t
      LEFT JOIN products p ON p.id = t.product_id
      LEFT JOIN branches b ON b.id = t.branch_id
      WHERE 1=1 ${scope.sql} ${tenantScope.sql}
    `;
    const params = [...scope.params, ...tenantScope.params];

    if (q) {
      sql += ` AND (
        UPPER(p.name) LIKE UPPER(?) OR
        UPPER(p.sku) LIKE UPPER(?) OR
        UPPER(t.actor_name) LIKE UPPER(?) OR
        UPPER(COALESCE(t.notes, '')) LIKE UPPER(?)
      )`;
      const term = `%${q}%`;
      params.push(term, term, term, term);
    }

    sql += ` ORDER BY t.created_at DESC LIMIT ?`;
    params.push(limit);

    const transfers = db.prepare(sql).all(...params);
    res.json({ transfers });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
