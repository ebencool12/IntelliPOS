const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'intellipos.db');
const db = new Database(dbPath, { timeout: 10000 });

db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 10000');
db.pragma('foreign_keys = ON');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// Migration: Ensure plain_password, avatar, and created_by columns exist in users table
try {
  const tableInfo = db.prepare(`PRAGMA table_info(users)`).all();
  const hasPlainPassword = tableInfo.some((col) => col.name === 'plain_password');
  if (!hasPlainPassword) {
    db.prepare(`ALTER TABLE users ADD COLUMN plain_password TEXT DEFAULT '1234'`).run();
    db.prepare(`UPDATE users SET plain_password = '1234' WHERE plain_password IS NULL`).run();
  }
  const hasMustChangePassword = tableInfo.some((col) => col.name === 'must_change_password');
  if (!hasMustChangePassword) {
    db.prepare(`ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0`).run();
  }
  const hasAvatar = tableInfo.some((col) => col.name === 'avatar');
  if (!hasAvatar) {
    db.prepare(`ALTER TABLE users ADD COLUMN avatar TEXT`).run();
  }
  const hasCreatedBy = tableInfo.some((col) => col.name === 'created_by');
  if (!hasCreatedBy) {
    db.prepare(`ALTER TABLE users ADD COLUMN created_by TEXT REFERENCES users(id)`).run();
  }
} catch (err) {
  console.error('Error running users migration:', err.message);
}

// Migration: Ensure created_by column exists in products table
try {
  const productTableInfo = db.prepare(`PRAGMA table_info(products)`).all();
  const hasCreatedBy = productTableInfo.some((col) => col.name === 'created_by');
  if (!hasCreatedBy) {
    db.prepare(`ALTER TABLE products ADD COLUMN created_by TEXT REFERENCES users(id)`).run();
    const manager = db.prepare(`SELECT id FROM users WHERE role = 'MANAGER' LIMIT 1`).get();
    const admin = db.prepare(`SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1`).get();
    const defaultOwnerId = manager?.id || admin?.id;
    if (defaultOwnerId) {
      db.prepare(`UPDATE products SET created_by = ? WHERE created_by IS NULL`).run(defaultOwnerId);
    }
  }
} catch (err) {
  console.error('Error running products created_by migration:', err.message);
}

// Migration: Add unit_cost to sale_items for profit tracking
try {
  const saleItemsInfo = db.prepare(`PRAGMA table_info(sale_items)`).all();
  const hasUnitCost = saleItemsInfo.some((col) => col.name === 'unit_cost');
  if (!hasUnitCost) {
    db.prepare(`ALTER TABLE sale_items ADD COLUMN unit_cost REAL DEFAULT 0`).run();
    // Backfill existing sale_items with the product cost at time of migration
    db.prepare(`
      UPDATE sale_items SET unit_cost = COALESCE(
        (SELECT p.cost FROM products p WHERE p.id = sale_items.product_id), 0
      ) WHERE unit_cost = 0 OR unit_cost IS NULL
    `).run();
  }
} catch (err) {
  console.error('Error running sale_items unit_cost migration:', err.message);
}

// Migration: Create branches table and add branch_id to users, products, and sales
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      location TEXT,
      phone TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const userInfo = db.prepare(`PRAGMA table_info(users)`).all();
  if (!userInfo.some((col) => col.name === 'branch_id')) {
    db.prepare(`ALTER TABLE users ADD COLUMN branch_id TEXT REFERENCES branches(id)`).run();
  }

  const productInfo = db.prepare(`PRAGMA table_info(products)`).all();
  if (!productInfo.some((col) => col.name === 'branch_id')) {
    db.prepare(`ALTER TABLE products ADD COLUMN branch_id TEXT REFERENCES branches(id)`).run();
  }

  const salesInfo = db.prepare(`PRAGMA table_info(sales)`).all();
  if (!salesInfo.some((col) => col.name === 'branch_id')) {
    db.prepare(`ALTER TABLE sales ADD COLUMN branch_id TEXT REFERENCES branches(id)`).run();
  }
} catch (err) {
  console.error('Error running branches migration:', err.message);
}

// Migration: Add 2FA columns to users
try {
  const userInfo2 = db.prepare(`PRAGMA table_info(users)`).all();
  if (!userInfo2.some((col) => col.name === 'two_fa_secret')) {
    db.prepare(`ALTER TABLE users ADD COLUMN two_fa_secret TEXT`).run();
  }
  if (!userInfo2.some((col) => col.name === 'two_fa_enabled')) {
    db.prepare(`ALTER TABLE users ADD COLUMN two_fa_enabled INTEGER NOT NULL DEFAULT 0`).run();
  }
} catch (err) {
  console.error('Error running 2FA migration:', err.message);
}

// Migration: Ensure barcode column exists in products table
try {
  const productTableInfo = db.prepare(`PRAGMA table_info(products)`).all();
  const hasBarcode = productTableInfo.some((col) => col.name === 'barcode');
  if (!hasBarcode) {
    db.prepare(`ALTER TABLE products ADD COLUMN barcode TEXT`).run();
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode)`).run();
  }
} catch (err) {
  console.error('Error running products barcode migration:', err.message);
}

// Migration: stock ledger columns (branch, actor, unit cost, note) on stock_movements
try {
  const smInfo = db.prepare(`PRAGMA table_info(stock_movements)`).all();
  const addCol = (name, ddl) => {
    if (!smInfo.some((c) => c.name === name)) {
      db.prepare(`ALTER TABLE stock_movements ADD COLUMN ${ddl}`).run();
    }
  };
  addCol('branch_id', 'branch_id TEXT');
  addCol('actor_id', 'actor_id TEXT');
  addCol('unit_cost', 'unit_cost REAL');
  addCol('note', 'note TEXT');
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at)`).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id)`).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_stock_movements_branch ON stock_movements(branch_id)`).run();
} catch (err) {
  console.error('Error running stock ledger migration:', err.message);
}

// Migration: allow MANUAL_MOMO payment method (rebuild payments table to relax CHECK constraint)
try {
  const row = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='payments'`).get();
  if (row && !row.sql.includes('MANUAL_MOMO')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      BEGIN;
      CREATE TABLE payments_new (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
        method TEXT NOT NULL CHECK(method IN ('CASH','MOMO','SPLIT','MANUAL_MOMO')),
        amount REAL NOT NULL,
        status TEXT NOT NULL,
        provider TEXT,
        provider_ref TEXT UNIQUE,
        phone TEXT,
        amount_tendered REAL,
        change_due REAL,
        raw_payload TEXT,
        finalised INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO payments_new SELECT id, sale_id, method, amount, status, provider, provider_ref, phone,
        amount_tendered, change_due, raw_payload, finalised, created_at, updated_at FROM payments;
      DROP TABLE payments;
      ALTER TABLE payments_new RENAME TO payments;
      CREATE INDEX IF NOT EXISTS idx_payments_sale ON payments(sale_id);
      COMMIT;
    `);
    db.pragma('foreign_keys = ON');
  }
} catch (err) {
  try { db.exec('ROLLBACK'); } catch { /* no open transaction */ }
  db.pragma('foreign_keys = ON');
  console.error('Error running payments MANUAL_MOMO migration:', err.message);
}

// Migration: backfill branch ownership so branch-scoped views include historic data
try {
  const mainBranch = db.prepare(`SELECT id FROM branches ORDER BY rowid ASC LIMIT 1`).get();
  if (mainBranch) {
    // 1. Assign any cashiers without a branch to the primary Main Branch
    db.prepare(`
      UPDATE users SET branch_id = ? WHERE role = 'CASHIER' AND branch_id IS NULL
    `).run(mainBranch.id);

    // 2. Assign any unassigned products to the primary Main Branch
    db.prepare(`
      UPDATE products SET branch_id = ? WHERE branch_id IS NULL
    `).run(mainBranch.id);

    // 3. Backfill sales branch_id from cashier or default to main branch
    db.prepare(`
      UPDATE sales SET branch_id = COALESCE((SELECT u.branch_id FROM users u WHERE u.id = sales.cashier_id), ?)
      WHERE branch_id IS NULL
    `).run(mainBranch.id);

    // 4. Backfill stock_movements
    db.prepare(`
      UPDATE stock_movements SET branch_id = COALESCE((SELECT p.branch_id FROM products p WHERE p.id = stock_movements.product_id), ?)
      WHERE branch_id IS NULL
    `).run(mainBranch.id);
  }
} catch (err) {
  console.error('Error running branch backfill migration:', err.message);
}

// Migration: ensure sales has cashier_name column and create system-archived-staff placeholder
try {
  const salesCols = db.prepare(`PRAGMA table_info(sales)`).all();
  if (!salesCols.some((c) => c.name === 'cashier_name')) {
    db.prepare(`ALTER TABLE sales ADD COLUMN cashier_name TEXT`).run();
  }
  db.prepare(`
    UPDATE sales SET cashier_name = (SELECT name FROM users WHERE id = sales.cashier_id)
    WHERE cashier_name IS NULL
  `).run();

  db.prepare(`
    INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status)
    VALUES ('system-archived-staff', 'Former Staff', 'system-archived-staff@intellipos.internal', 'DISABLED', 'CASHIER', 'INACTIVE')
  `).run();
} catch (err) {
  console.error('Error in sales cashier_name / archive user migration:', err.message);
}

// Migration: Add phone to users table for admin/staff personal profile management
try {
  const userCols = db.prepare(`PRAGMA table_info(users)`).all();
  if (!userCols.some((c) => c.name === 'phone')) {
    db.prepare(`ALTER TABLE users ADD COLUMN phone TEXT`).run();
  }
} catch (err) {
  console.error('Error adding phone to users:', err.message);
}

// Migration: Add address & email to branches table for individual branch location/identity
try {
  const branchCols = db.prepare(`PRAGMA table_info(branches)`).all();
  if (!branchCols.some((c) => c.name === 'address')) {
    db.prepare(`ALTER TABLE branches ADD COLUMN address TEXT`).run();
  }
  if (!branchCols.some((c) => c.name === 'email')) {
    db.prepare(`ALTER TABLE branches ADD COLUMN email TEXT`).run();
  }
} catch (err) {
  console.error('Error adding address/email to branches:', err.message);
}

// Migration: Add storeroom_qty to products table and create storeroom_transfers audit table
try {
  const prodCols = db.prepare(`PRAGMA table_info(products)`).all();
  if (!prodCols.some((c) => c.name === 'storeroom_qty')) {
    db.prepare(`ALTER TABLE products ADD COLUMN storeroom_qty INTEGER NOT NULL DEFAULT 0`).run();
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS storeroom_transfers (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id),
      branch_id TEXT REFERENCES branches(id),
      qty INTEGER NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('TO_FLOOR', 'TO_STOREROOM')),
      source_location TEXT NOT NULL,
      destination_location TEXT NOT NULL,
      actor_id TEXT REFERENCES users(id),
      actor_name TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_storeroom_transfers_created ON storeroom_transfers(created_at);
    CREATE INDEX IF NOT EXISTS idx_storeroom_transfers_branch ON storeroom_transfers(branch_id);
    CREATE INDEX IF NOT EXISTS idx_storeroom_transfers_product ON storeroom_transfers(product_id);
  `);
} catch (err) {
  console.error('Error creating storeroom migrations:', err.message);
}

// Migration: Add pack_size, packaging_type, carton_cost, carton_barcode to products table for cartons / bulk handling
try {
  const prodCols = db.prepare(`PRAGMA table_info(products)`).all();
  if (!prodCols.some((c) => c.name === 'pack_size')) {
    db.prepare(`ALTER TABLE products ADD COLUMN pack_size INTEGER NOT NULL DEFAULT 1`).run();
  }
  if (!prodCols.some((c) => c.name === 'packaging_type')) {
    db.prepare(`ALTER TABLE products ADD COLUMN packaging_type TEXT NOT NULL DEFAULT 'Carton'`).run();
  }
  if (!prodCols.some((c) => c.name === 'carton_cost')) {
    db.prepare(`ALTER TABLE products ADD COLUMN carton_cost REAL`).run();
  }
  if (!prodCols.some((c) => c.name === 'carton_barcode')) {
    db.prepare(`ALTER TABLE products ADD COLUMN carton_barcode TEXT`).run();
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_products_carton_barcode ON products(carton_barcode)`).run();
  }
} catch (err) {
  console.error('Error adding carton/packaging columns to products:', err.message);
}

// Migration: Enterprise Multi-Tenant Core (Shops / Tenants & Data Partitioning)
try {
  const bcrypt = require('bcryptjs');
  const defaultHash = bcrypt.hashSync('1234', 10);

  // 1. Create shops (tenants) table
  db.exec(`
    CREATE TABLE IF NOT EXISTS shops (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      plan TEXT NOT NULL DEFAULT 'ENTERPRISE',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUSPENDED','TRIAL')),
      currency TEXT NOT NULL DEFAULT 'USD',
      owner_email TEXT,
      billing_monthly_rate REAL NOT NULL DEFAULT 199.0,
      billing_status TEXT NOT NULL DEFAULT 'PAID' CHECK(billing_status IN ('PAID','OVERDUE','TRIAL')),
      shard_id TEXT DEFAULT 'primary',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_shops_status ON shops(status);
    CREATE INDEX IF NOT EXISTS idx_shops_slug ON shops(slug);
  `);

  // Helper to safely add column if missing
  const ensureCol = (tableName, colName, colDdl) => {
    try {
      const info = db.prepare(`PRAGMA table_info(${tableName})`).all();
      if (!info.some((c) => c.name === colName)) {
        db.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${colDdl}`).run();
      }
    } catch (colErr) {
      console.warn(`[Migration] Column ${colName} on ${tableName}:`, colErr.message);
    }
  };

  // 2. Add shop_id to all tenant-scoped tables
  ensureCol('users', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('categories', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('products', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('sales', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('branches', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('stock_movements', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('storeroom_transfers', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('notification_logs', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('audit_logs', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');
  ensureCol('store_settings', 'shop_id', 'shop_id TEXT REFERENCES shops(id)');

  // 3. Relax users role check constraint to permit 'SUPERADMIN' if needed
  try {
    const userTableDef = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`).get();
    if (userTableDef && !userTableDef.sql.includes('SUPERADMIN')) {
      db.pragma('foreign_keys = OFF');
      db.exec(`
        BEGIN;
        CREATE TABLE users_mt_new (
          id TEXT PRIMARY KEY,
          shop_id TEXT REFERENCES shops(id),
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          plain_password TEXT,
          role TEXT NOT NULL CHECK(role IN ('SUPERADMIN','ADMIN','MANAGER','CASHIER')),
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          must_change_password INTEGER NOT NULL DEFAULT 0,
          avatar TEXT,
          created_by TEXT REFERENCES users(id),
          branch_id TEXT REFERENCES branches(id),
          two_fa_secret TEXT,
          two_fa_enabled INTEGER NOT NULL DEFAULT 0,
          phone TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_mt_new (id, shop_id, name, email, password_hash, plain_password, role, status, must_change_password, avatar, created_by, branch_id, two_fa_secret, two_fa_enabled, phone, created_at)
          SELECT id, shop_id, name, email, password_hash, plain_password, role, status, must_change_password, avatar, created_by, branch_id, two_fa_secret, two_fa_enabled, phone, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_mt_new RENAME TO users;
        COMMIT;
      `);
      db.pragma('foreign_keys = ON');
    }
  } catch (rebuildErr) {
    try { db.exec('ROLLBACK'); } catch {}
    db.pragma('foreign_keys = ON');
    console.warn('[Migration] Users role check relaxation note:', rebuildErr.message);
  }

  // 4. Seed Default Enterprise Shops
  const defaultShops = [
    {
      id: 'shop-tech-haven',
      name: 'Tech Haven',
      slug: 'tech-haven',
      plan: 'ENTERPRISE',
      status: 'ACTIVE',
      currency: 'GHS',
      owner_email: 'admin@techhaven.com',
      billing_monthly_rate: 450.0,
      billing_status: 'PAID',
      shard_id: 'shard_us_east_1',
    },
    {
      id: 'shop-morning-brew',
      name: 'Morning Brew',
      slug: 'morning-brew',
      plan: 'GROWTH',
      status: 'ACTIVE',
      currency: 'GHS',
      owner_email: 'admin@morningbrew.com',
      billing_monthly_rate: 280.0,
      billing_status: 'PAID',
      shard_id: 'shard_eu_west_1',
    },
    {
      id: 'shop-idol-mart',
      name: 'BCS SUPER MARKET',
      slug: 'bcs-super-market',
      plan: 'ENTERPRISE',
      status: 'ACTIVE',
      currency: 'GHS',
      owner_email: 'admin@intellipos.com',
      billing_monthly_rate: 350.0,
      billing_status: 'PAID',
      shard_id: 'primary',
    },
  ];

  const insertShopStmt = db.prepare(`
    INSERT INTO shops (id, name, slug, plan, status, currency, owner_email, billing_monthly_rate, billing_status, shard_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      plan = excluded.plan,
      currency = excluded.currency,
      owner_email = excluded.owner_email,
      billing_monthly_rate = excluded.billing_monthly_rate,
      shard_id = excluded.shard_id
  `);

  for (const s of defaultShops) {
    insertShopStmt.run(
      s.id, s.name, s.slug, s.plan, s.status, s.currency,
      s.owner_email, s.billing_monthly_rate, s.billing_status, s.shard_id
    );
  }

  // 5. Backfill any existing unassigned records to primary shop
  db.prepare(`UPDATE users SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL AND role != 'SUPERADMIN'`).run();
  db.prepare(`UPDATE categories SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();
  db.prepare(`UPDATE products SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();
  db.prepare(`UPDATE sales SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();
  db.prepare(`UPDATE branches SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();
  db.prepare(`UPDATE stock_movements SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();
  db.prepare(`UPDATE storeroom_transfers SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();
  db.prepare(`UPDATE store_settings SET shop_id = 'shop-idol-mart' WHERE shop_id IS NULL`).run();

  // 6. Seed Superadmin Account (Global Platform Owner)
  db.prepare(`
    INSERT INTO users (id, shop_id, name, email, password_hash, plain_password, role, status)
    VALUES ('user-superadmin', NULL, 'Platform Superadmin', 'superadmin@intellipos.com', ?, '1234', 'SUPERADMIN', 'ACTIVE')
    ON CONFLICT(email) DO UPDATE SET role = 'SUPERADMIN', shop_id = NULL
  `).run(defaultHash);

  db.prepare(`
    UPDATE users SET role = 'SUPERADMIN', shop_id = NULL WHERE email = 'blessingdonkor66@gmal.com'
  `).run();

  // 7. Seed Shop-Specific Branches
  db.prepare(`
    INSERT INTO branches (id, shop_id, name, location, phone, is_active)
    VALUES ('branch-tech-haven-main', 'shop-tech-haven', 'Tech Haven Flagship', '100 Silicon Blvd, San Jose', '+1 408 555 0199', 1)
    ON CONFLICT(id) DO NOTHING
  `).run();

  db.prepare(`
    INSERT INTO branches (id, shop_id, name, location, phone, is_active)
    VALUES ('branch-morning-brew-main', 'shop-morning-brew', 'Morning Brew Downtown Roastery', '42 Artisan Way, Seattle', '+1 206 555 0122', 1)
    ON CONFLICT(id) DO NOTHING
  `).run();

  // 8. Seed Shop-Specific Users
  const shopUsers = [
    // BCS SUPER MARKET (Primary Tenant) Staff
    { id: 'user-idol-admin', shop_id: 'shop-idol-mart', branch_id: null, name: 'Store Admin', email: 'admin@intellipos.com', role: 'ADMIN' },
    { id: 'user-idol-manager', shop_id: 'shop-idol-mart', branch_id: '187fd047-c39e-485d-a9f5-d730b605b0a3', name: 'Kojo Asante', email: 'manager@intellipos.com', role: 'MANAGER' },
    { id: 'user-idol-cashier', shop_id: 'shop-idol-mart', branch_id: '187fd047-c39e-485d-a9f5-d730b605b0a3', name: 'Efua Boateng', email: 'cashier@intellipos.com', role: 'CASHIER' },
    { id: 'user-idol-cashier2', shop_id: 'shop-idol-mart', branch_id: '187fd047-c39e-485d-a9f5-d730b605b0a3', name: 'Yaw Owusu', email: 'cashier2@intellipos.com', role: 'CASHIER' },
    // Tech Haven Staff
    { id: 'user-th-admin', shop_id: 'shop-tech-haven', branch_id: 'branch-tech-haven-main', name: 'Alex Rivera (Tech Haven)', email: 'admin@techhaven.com', role: 'ADMIN' },
    { id: 'user-th-cashier', shop_id: 'shop-tech-haven', branch_id: 'branch-tech-haven-main', name: 'Jordan Lee', email: 'cashier@techhaven.com', role: 'CASHIER' },
    // Morning Brew Staff
    { id: 'user-mb-admin', shop_id: 'shop-morning-brew', branch_id: 'branch-morning-brew-main', name: 'Chloe Vance (Morning Brew)', email: 'admin@morningbrew.com', role: 'ADMIN' },
    { id: 'user-mb-cashier', shop_id: 'shop-morning-brew', branch_id: 'branch-morning-brew-main', name: 'Liam Davies', email: 'cashier@morningbrew.com', role: 'CASHIER' },
  ];

  for (const u of shopUsers) {
    db.prepare(`
      INSERT INTO users (id, shop_id, branch_id, name, email, password_hash, plain_password, role, status)
      VALUES (?, ?, ?, ?, ?, ?, '1234', ?, 'ACTIVE')
      ON CONFLICT(email) DO UPDATE SET
        shop_id = excluded.shop_id,
        branch_id = excluded.branch_id,
        role = excluded.role,
        password_hash = excluded.password_hash,
        plain_password = '1234',
        status = 'ACTIVE'
    `).run(u.id, u.shop_id, u.branch_id, u.name, u.email, defaultHash, u.role);
  }

  // 9. Seed Categories for Tech Haven and Morning Brew
  db.prepare(`
    INSERT INTO categories (id, shop_id, name, description)
    VALUES ('cat-th-hardware', 'shop-tech-haven', 'Computer & Electronics', 'Keyboards, mice, and high-performance peripherals')
    ON CONFLICT(id) DO NOTHING
  `).run();

  db.prepare(`
    INSERT INTO categories (id, shop_id, name, description)
    VALUES ('cat-mb-coffee', 'shop-morning-brew', 'Coffee & Drinkware', 'Artisanal roasts, espresso beans, and ceramic mugs')
    ON CONFLICT(id) DO NOTHING
  `).run();

  // 10. Seed Sample Products from PDF
  // Item 1001: Wireless Mouse ($24.99) -> Tech Haven
  // Item 1002: Mechanical Keyboard ($89.99) -> Tech Haven
  // Item 1003: Espresso Beans (1lb) ($18.50) -> Morning Brew
  // Item 1004: Ceramic Mug ($12.00) -> Morning Brew
  const pdfItems = [
    {
      id: 'prod-th-1001',
      shop_id: 'shop-tech-haven',
      branch_id: 'branch-tech-haven-main',
      sku: 'TH-1001-WM',
      barcode: '100100010011',
      name: 'Wireless Mouse',
      category_id: 'cat-th-hardware',
      price: 24.99,
      cost: 14.00,
      stock_qty: 45,
      reorder_level: 10,
    },
    {
      id: 'prod-th-1002',
      shop_id: 'shop-tech-haven',
      branch_id: 'branch-tech-haven-main',
      sku: 'TH-1002-KB',
      barcode: '100200020022',
      name: 'Mechanical Keyboard',
      category_id: 'cat-th-hardware',
      price: 89.99,
      cost: 52.00,
      stock_qty: 25,
      reorder_level: 5,
    },
    {
      id: 'prod-mb-1003',
      shop_id: 'shop-morning-brew',
      branch_id: 'branch-morning-brew-main',
      sku: 'MB-1003-EB',
      barcode: '100300030033',
      name: 'Espresso Beans (1lb)',
      category_id: 'cat-mb-coffee',
      price: 18.50,
      cost: 9.50,
      stock_qty: 60,
      reorder_level: 12,
    },
    {
      id: 'prod-mb-1004',
      shop_id: 'shop-morning-brew',
      branch_id: 'branch-morning-brew-main',
      sku: 'MB-1004-CM',
      barcode: '100400040044',
      name: 'Ceramic Mug',
      category_id: 'cat-mb-coffee',
      price: 12.00,
      cost: 4.20,
      stock_qty: 80,
      reorder_level: 15,
    },
  ];

  for (const item of pdfItems) {
    db.prepare(`
      INSERT INTO products (id, shop_id, branch_id, sku, barcode, name, category_id, price, cost, stock_qty, reorder_level, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(id) DO UPDATE SET
        price = excluded.price,
        cost = excluded.cost,
        stock_qty = excluded.stock_qty,
        shop_id = excluded.shop_id
    `).run(
      item.id, item.shop_id, item.branch_id, item.sku, item.barcode,
      item.name, item.category_id, item.price, item.cost, item.stock_qty, item.reorder_level
    );
  }

  // 10b. Stock ledger actor snapshots — "who did it" must survive staff deletion
  ensureCol('stock_movements', 'actor_name', 'actor_name TEXT');
  ensureCol('stock_movements', 'actor_role', 'actor_role TEXT');
  ensureCol('stock_movements', 'actor_email', 'actor_email TEXT');

  // Every insert path (sales, restocks, storeroom, transfers, sync) gets its
  // actor snapshot filled automatically from the user — or the sale's cashier.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_stock_movements_actor_snapshot
    AFTER INSERT ON stock_movements
    WHEN NEW.actor_name IS NULL
    BEGIN
      UPDATE stock_movements SET
        actor_name = COALESCE(
          (SELECT name FROM users WHERE id = NEW.actor_id),
          (SELECT COALESCE(s.cashier_name, u.name) FROM sales s LEFT JOIN users u ON u.id = s.cashier_id WHERE s.id = NEW.reference_id)
        ),
        actor_role = COALESCE(
          (SELECT role FROM users WHERE id = NEW.actor_id),
          (SELECT u.role FROM sales s JOIN users u ON u.id = s.cashier_id WHERE s.id = NEW.reference_id AND u.id != 'system-archived-staff')
        ),
        actor_email = COALESCE(
          (SELECT email FROM users WHERE id = NEW.actor_id),
          (SELECT u.email FROM sales s JOIN users u ON u.id = s.cashier_id WHERE s.id = NEW.reference_id AND u.id != 'system-archived-staff')
        )
      WHERE id = NEW.id;
    END;
  `);

  // Backfill existing rows: (1) live users, (2) the sale's cashier
  db.exec(`
    UPDATE stock_movements SET
      actor_name = (SELECT name FROM users WHERE id = stock_movements.actor_id),
      actor_role = (SELECT role FROM users WHERE id = stock_movements.actor_id),
      actor_email = (SELECT email FROM users WHERE id = stock_movements.actor_id)
    WHERE actor_name IS NULL AND actor_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM users WHERE id = stock_movements.actor_id);

    UPDATE stock_movements SET
      actor_name = (SELECT COALESCE(s.cashier_name, u.name) FROM sales s LEFT JOIN users u ON u.id = s.cashier_id WHERE s.id = stock_movements.reference_id),
      actor_role = (SELECT u.role FROM sales s JOIN users u ON u.id = s.cashier_id WHERE s.id = stock_movements.reference_id AND u.id != 'system-archived-staff')
    WHERE actor_name IS NULL
      AND reference_id IN (SELECT id FROM sales);
  `);

  // (3) Remaining orphans (actor deleted before snapshots existed): recover from the audit trail
  const orphanMoves = db.prepare(
    `SELECT id, product_id, reason, created_at FROM stock_movements WHERE actor_name IS NULL`
  ).all();
  if (orphanMoves.length) {
    const deletedUsers = new Map();
    for (const a of db.prepare(`SELECT entity_id, metadata FROM audit_logs WHERE action = 'USER_DELETED'`).all()) {
      try {
        const m = JSON.parse(a.metadata || '{}');
        deletedUsers.set(a.entity_id, { name: m.name, role: m.role, email: m.email });
      } catch {}
    }
    const nearestAuditFor = db.prepare(`
      SELECT actor_id FROM audit_logs
      WHERE actor_id IS NOT NULL
        AND (entity_id = @productId OR (@isTransfer = 1 AND action = 'INTER_BRANCH_TRANSFER'))
        AND ABS(strftime('%s', created_at) - strftime('%s', @at)) <= 15
      ORDER BY ABS(strftime('%s', created_at) - strftime('%s', @at)) ASC
      LIMIT 1
    `);
    const getUser = db.prepare(`SELECT name, role, email FROM users WHERE id = ?`);
    const setSnapshot = db.prepare(
      `UPDATE stock_movements SET actor_name = ?, actor_role = ?, actor_email = ? WHERE id = ?`
    );
    for (const mv of orphanMoves) {
      const hit = nearestAuditFor.get({
        productId: mv.product_id,
        isTransfer: String(mv.reason).startsWith('INTER_BRANCH') ? 1 : 0,
        at: mv.created_at,
      });
      if (!hit) continue;
      const who = getUser.get(hit.actor_id) || deletedUsers.get(hit.actor_id);
      if (who?.name) setSnapshot.run(who.name, who.role || null, who.email || null, mv.id);
    }
  }

  // 11. Multi-Tenant Sub-Second Query Indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_shop ON users(shop_id);
    CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id);
    CREATE INDEX IF NOT EXISTS idx_categories_shop ON categories(shop_id);
    CREATE INDEX IF NOT EXISTS idx_sales_shop ON sales(shop_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_branches_shop ON branches(shop_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_shop ON stock_movements(shop_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_storeroom_transfers_shop ON storeroom_transfers(shop_id, created_at);
  `);

} catch (multiTenantErr) {
  console.error('[MultiTenant Migration] Notice/Error:', multiTenantErr.message);
}

module.exports = db;



