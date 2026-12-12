const db = require('../db/database');

/**
 * Normalizes barcode strings by stripping whitespace and non-alphanumeric chars if needed.
 */
function cleanBarcode(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim();
}

/**
 * Maps external category strings (e.g. "Groceries", "Beverages & Sodas", "Personal Care")
 * to the store's nearest existing category in the database.
 */
function mapToStoreCategory(suggestedText) {
  if (!suggestedText) return null;
  const lower = String(suggestedText).toLowerCase();

  const categories = db.prepare('SELECT id, name FROM categories ORDER BY name').all();
  for (const c of categories) {
    const cLower = c.name.toLowerCase();
    if (lower.includes(cLower) || cLower.includes(lower)) {
      return { id: c.id, name: c.name };
    }
  }

  // Common keywords mapping
  const keywordMap = [
    { keywords: ['drink', 'beverage', 'juice', 'water', 'soda', 'cola', 'tea', 'coffee', 'beer'], match: 'Beverages' },
    { keywords: ['food', 'rice', 'oil', 'flour', 'cereal', 'noodle', 'pasta', 'sauce', 'grocery'], match: 'Groceries' },
    { keywords: ['biscuit', 'chocolate', 'candy', 'cookie', 'sweet', 'chip', 'snack'], match: 'Snacks' },
    { keywords: ['soap', 'shampoo', 'cream', 'lotion', 'hygiene', 'dental', 'paste', 'care', 'beauty', 'toilet'], match: 'Toiletries' },
    { keywords: ['clean', 'detergent', 'bleach', 'wash', 'household', 'sponge'], match: 'Household' },
    { keywords: ['phone', 'cable', 'charge', 'electronic', 'battery', 'device'], match: 'Electronics' },
  ];

  for (const item of keywordMap) {
    if (item.keywords.some((kw) => lower.includes(kw))) {
      const found = categories.find((c) => c.name.toLowerCase().includes(item.match.toLowerCase()));
      if (found) return { id: found.id, name: found.name };
    }
  }

  return null;
}

/**
 * Searches the Internet for the barcode across multiple global product registries:
 * 1. Open Food Facts (3M+ food, groceries, beverages, snacks worldwide)
 * 2. Open Beauty Facts (cosmetics, soaps, toiletries, personal care)
 * 3. UPCitemdb (general retail merchandise, electronics, household)
 */
async function lookupBarcodeFromInternet(rawCode) {
  const code = cleanBarcode(rawCode);
  if (!code || !/^\d{8,14}$/.test(code)) return null;

  const codesToTry = [code];
  const noLeadingZeros = code.replace(/^0+/, '');
  if (noLeadingZeros && noLeadingZeros !== code) {
    codesToTry.push(noLeadingZeros);
  }

  // 1. Try Open Food Facts
  for (const c of codesToTry) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${c}.json`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'IntelliPOS-Retail - Multi-Store POS (contact: support@intellipos.com)' },
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        if (data.status === 1 && data.product?.product_name) {
          const p = data.product;
          const brand = p.brands ? `${p.brands} ` : '';
          const name = `${brand}${p.product_name}`.trim();
          const cat = mapToStoreCategory(p.categories || p.generic_name || '');
          return {
            name,
            brand: p.brands || null,
            barcode: code,
            categoryId: cat?.id || null,
            categoryName: cat?.name || null,
            source: 'INTERNET_LOOKUP',
            sourceProvider: 'Open Food Facts (Global Registry)',
            sourceBranch: 'Internet Barcode Database',
          };
        }
      }
    } catch {}
  }

  // 2. Try Open Beauty Facts (toiletries, soaps, cosmetics, body care)
  for (const c of codesToTry) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(`https://world.openbeautyfacts.org/api/v0/product/${c}.json`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'IntelliPOS-Retail - Multi-Store POS (contact: support@intellipos.com)' },
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        if (data.status === 1 && data.product?.product_name) {
          const p = data.product;
          const brand = p.brands ? `${p.brands} ` : '';
          const name = `${brand}${p.product_name}`.trim();
          const cat = mapToStoreCategory(p.categories || p.generic_name || 'Toiletries & Care');
          return {
            name,
            brand: p.brands || null,
            barcode: code,
            categoryId: cat?.id || null,
            categoryName: cat?.name || null,
            source: 'INTERNET_LOOKUP',
            sourceProvider: 'Open Beauty Facts (Cosmetics & Toiletries)',
            sourceBranch: 'Internet Barcode Database',
          };
        }
      }
    } catch {}
  }

  // 3. Try UPCitemdb (general retail goods, packaged items, electronics)
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'IntelliPOS-Retail/1.0' },
    });
    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      if (data.total > 0 && data.items?.[0]?.title) {
        const item = data.items[0];
        const cat = mapToStoreCategory(item.category || '');
        return {
          name: item.title.trim(),
          brand: item.brand || null,
          barcode: code,
          categoryId: cat?.id || null,
          categoryName: cat?.name || null,
          source: 'INTERNET_LOOKUP',
          sourceProvider: 'UPCitemdb (Global Retail Registry)',
          sourceBranch: 'Internet Barcode Database',
        };
      }
    }
  } catch {}

  return null;
}

/**
 * Resolves a scanned barcode or SKU:
 * 1. Checks current branch stock.
 * 2. Checks all other branches in the store's company database.
 * 3. Falls back to live Internet search across global barcode registries.
 */
async function resolveProductScan(rawCode, currentBranchId, isCashier = false, shopId = null) {
  const code = cleanBarcode(rawCode);
  if (!code) return { product: null, foundInBranch: false, initialMatch: null };

  const shopFilter = shopId ? ` AND (p.shop_id = ? OR p.shop_id IS NULL) ` : '';
  const shopParams = shopId ? [shopId] : [];

  // 1. Look up in current branch
  let inBranch = null;
  if (currentBranchId) {
    inBranch = db.prepare(`
      SELECT p.*, c.name AS category_name, u.name AS creator_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN users u ON u.id = p.created_by
      WHERE p.is_active = 1
        ${shopFilter}
        AND (p.branch_id = ? OR p.branch_id IS NULL)
        AND (
          UPPER(p.sku) = UPPER(?)
          OR p.barcode = ?
          OR UPPER(p.barcode) = UPPER(?)
          OR p.id = ?
        )
      LIMIT 1
    `).get(...shopParams, currentBranchId, code, code, code, code);
  } else {
    inBranch = db.prepare(`
      SELECT p.*, c.name AS category_name, u.name AS creator_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN users u ON u.id = p.created_by
      WHERE p.is_active = 1
        ${shopFilter}
        AND (
          UPPER(p.sku) = UPPER(?)
          OR p.barcode = ?
          OR UPPER(p.barcode) = UPPER(?)
          OR p.id = ?
        )
      LIMIT 1
    `).get(...shopParams, code, code, code, code);
  }

  if (inBranch) {
    const sanitized = isCashier ? { ...inBranch, cost: undefined } : inBranch;
    return { product: sanitized, foundInBranch: true, initialMatch: null };
  }

  // 2. Check if this code was registered in ANY other branch of THIS SHOP
  const storeMatch = db.prepare(`
    SELECT p.id, p.name, p.sku, p.barcode, p.price, p.cost, p.category_id,
           c.name AS category_name, b.name AS branch_name
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN branches b ON b.id = p.branch_id
    WHERE 1=1
      ${shopFilter}
      AND (
        UPPER(p.sku) = UPPER(?)
        OR p.barcode = ?
        OR UPPER(p.barcode) = UPPER(?)
        OR p.id = ?
      )
    ORDER BY p.is_active DESC, p.created_at DESC
    LIMIT 1
  `).get(...shopParams, code, code, code, code);

  if (storeMatch) {
    return {
      product: null,
      foundInBranch: false,
      initialMatch: {
        name: storeMatch.name,
        sku: storeMatch.sku,
        barcode: storeMatch.barcode || code,
        price: storeMatch.price,
        cost: isCashier ? undefined : storeMatch.cost,
        categoryId: storeMatch.category_id,
        categoryName: storeMatch.category_name,
        source: 'STORE_CATALOG',
        sourceProvider: 'IntelliPOS Store Network',
        sourceBranch: storeMatch.branch_name || 'Another Branch',
      },
    };
  }

  // 3. Fallback: Search the Internet across global barcode databases
  const internetMatch = await lookupBarcodeFromInternet(code);
  if (internetMatch) {
    return {
      product: null,
      foundInBranch: false,
      initialMatch: internetMatch,
    };
  }

  return { product: null, foundInBranch: false, initialMatch: null };
}

module.exports = {
  lookupBarcodeFromInternet,
  resolveProductScan,
  mapToStoreCategory,
};
