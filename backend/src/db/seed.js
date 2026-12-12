require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');
const db = require('./database');

const passwordHash = bcrypt.hashSync('1234', 10);

// 1. Staff Users
const users = [
  { id: uuid(), name: 'Ama Mensah', email: 'admin@intellipos.com', role: 'ADMIN' },
  { id: uuid(), name: 'Kojo Asante', email: 'manager@intellipos.com', role: 'MANAGER' },
  { id: uuid(), name: 'Efua Boateng', email: 'cashier@intellipos.com', role: 'CASHIER' },
  { id: uuid(), name: 'Yaw Owusu', email: 'cashier2@intellipos.com', role: 'CASHIER' },
];

const insertUser = db.prepare(
  `INSERT INTO users (id, name, email, password_hash, plain_password, role) VALUES (?, ?, ?, ?, ?, ?)
   ON CONFLICT(email) DO NOTHING`
);
for (const u of users) {
  insertUser.run(u.id, u.name, u.email, passwordHash, '1234', u.role);
}

// 2. Retail Categories (Jumia Ghana & Local Supermarket aligned)
const categories = [
  { id: uuid(), name: 'Groceries & Food', description: 'Everyday food, grains, oils and kitchen provisions' },
  { id: uuid(), name: 'Beverages & Drinks', description: 'Soft drinks, fruit juices, water and energy drinks' },
  { id: uuid(), name: 'Toiletries & Care', description: 'Personal hygiene, dental, skincare and baby care' },
  { id: uuid(), name: 'Household & Cleaning', description: 'Laundry detergents, soaps and cleaning agents' },
  { id: uuid(), name: 'Snacks & Sweets', description: 'Biscuits, chocolates, confectionery and frozen treats' },
  { id: uuid(), name: 'Electronics & Mobile', description: 'Chargers, cables, power banks and small appliances' },
];

const insertCat = db.prepare(
  `INSERT INTO categories (id, name, description) VALUES (?, ?, ?)
   ON CONFLICT(name) DO NOTHING`
);
for (const c of categories) {
  insertCat.run(c.id, c.name, c.description);
}

// Fetch all categories for ID resolution
const existingCats = db.prepare(`SELECT id, name FROM categories`).all();
const catMap = {};
for (const c of existingCats) {
  catMap[c.name] = c.id;
}

const getCatId = (name) => {
  if (catMap[name]) return catMap[name];
  const found = Object.keys(catMap).find(k => k.toLowerCase().includes(name.toLowerCase()));
  return found ? catMap[found] : existingCats[0].id;
};

// 3. 85+ Popular Ghanaian Retail Products (Jumia, Jiji, Melcom & Shoprite prices in GHS)
// [SKU, Name, CategoryName, Price(GHS), Cost(GHS), StockQty, ReorderLevel]
const productCatalog = [
  // --- A. Groceries & Food Cupboard ---
  ['RICE-RF-5KG', 'Royal Feast Perfumed Rice 5kg', 'Groceries & Food', 95.0, 75.0, 45, 10],
  ['RICE-GINO-5KG', 'Gino Thai Jasmine Rice 5kg', 'Groceries & Food', 110.0, 88.0, 35, 8],
  ['RICE-LELE-5KG', 'Lele Special Jasmine Rice 5kg', 'Groceries & Food', 105.0, 82.0, 40, 8],
  ['OIL-FRY-1L', 'Frytol Pure Vegetable Oil 1L', 'Groceries & Food', 36.0, 26.0, 60, 12],
  ['OIL-FRY-5L', 'Frytol Cooking Oil 5L Gallon', 'Groceries & Food', 165.0, 135.0, 25, 5],
  ['TOM-GINO-70G', 'Gino Tomato Paste 70g Sachet', 'Groceries & Food', 4.5, 3.2, 150, 25],
  ['TOM-GINO-400G', 'Gino Tomato Paste 400g Tin', 'Groceries & Food', 18.0, 13.5, 60, 10],
  ['TOM-TTOM-400G', 'Tasty Tom Tomato Mix 400g', 'Groceries & Food', 17.5, 13.0, 50, 10],
  ['MILK-IDEAL-160', 'Ideal Evaporated Milk 160g', 'Groceries & Food', 9.5, 7.2, 90, 15],
  ['MILK-PEAK-160', 'Peak Evaporated Milk 160g Tin', 'Groceries & Food', 14.0, 10.5, 75, 12],
  ['MILK-CARN-160', 'Carnation Evaporated Milk 160g', 'Groceries & Food', 8.5, 6.5, 65, 10],
  ['MILO-TIN-400G', 'Nestle Milo Food Drink 400g Tin', 'Groceries & Food', 45.0, 34.0, 40, 8],
  ['MILO-SHT-10PK', 'Milo Sachet 20g (Pack of 10)', 'Groceries & Food', 25.0, 18.5, 55, 10],
  ['LIPTON-25TB', 'Lipton Yellow Label Tea (25 Bags)', 'Groceries & Food', 18.0, 13.0, 50, 10],
  ['NESCAFE-50G', 'Nescafé Classic Coffee 50g Jar', 'Groceries & Food', 32.0, 24.0, 35, 6],
  ['SUGAR-STLOUIS', 'St. Louis Sugar Cubes 500g', 'Groceries & Food', 16.0, 11.5, 80, 15],
  ['SUGAR-BROWN-1K', 'Brown Granulated Sugar 1kg', 'Groceries & Food', 20.0, 14.0, 70, 15],
  ['MARG-BLUE-250', 'Blue Band Margarine Spread 250g', 'Groceries & Food', 18.0, 13.0, 45, 8],
  ['OATS-QKR-500G', 'Quaker Quick Cooking White Oats 500g', 'Groceries & Food', 28.0, 21.0, 30, 6],
  ['SARD-TITUS-125', 'Titus Sardines in Oil 125g', 'Groceries & Food', 14.0, 10.5, 85, 15],
  ['MACK-GEISHA', 'Geisha Mackerel in Tomato 425g', 'Groceries & Food', 22.0, 16.5, 65, 12],
  ['NOOD-INDO-SHT', 'Indomie Instant Noodles Chicken 70g', 'Groceries & Food', 4.0, 2.8, 200, 30],
  ['NOOD-INDO-CTN', 'Indomie Chicken Noodles (Carton 40)', 'Groceries & Food', 150.0, 125.0, 15, 3],
  ['PASTA-GINO-500', 'Gino Italian Spaghetti 500g', 'Groceries & Food', 12.0, 8.5, 80, 15],
  ['MAGGI-SHRIMP', 'Maggi Shrimp Seasoning Cubes (Pack 50)', 'Groceries & Food', 28.0, 21.0, 60, 10],
  ['BRD-TEA-BREAD', 'Golden Wheat Tea Bread (Large)', 'Groceries & Food', 10.0, 6.5, 30, 8],
  ['BRD-BUTTER-BRD', 'Sweet Butter Bread (Medium)', 'Groceries & Food', 8.0, 5.0, 25, 5],

  // --- B. Beverages & Drinks ---
  ['WTR-VOLTIC-750', 'Voltic Natural Mineral Water 750ml', 'Beverages & Drinks', 5.0, 3.0, 150, 25],
  ['WTR-VOLTIC-15L', 'Voltic Natural Mineral Water 1.5L', 'Beverages & Drinks', 8.5, 5.5, 80, 15],
  ['WTR-BELAQUA-750', 'Bel-Aqua Mineral Water 750ml', 'Beverages & Drinks', 4.5, 2.7, 140, 25],
  ['WTR-BELAQUA-15L', 'Bel-Aqua Mineral Water 1.5L', 'Beverages & Drinks', 7.5, 4.8, 70, 15],
  ['DRK-MALTA-330', 'Malta Guinness Can 330ml', 'Beverages & Drinks', 9.0, 6.5, 100, 20],
  ['DRK-ALVARO-330', 'Alvaro Pear Flavored Drink 330ml', 'Beverages & Drinks', 8.5, 6.0, 70, 12],
  ['DRK-COKE-50CL', 'Coca-Cola Original Taste 50cl Pet', 'Beverages & Drinks', 7.0, 4.8, 110, 20],
  ['DRK-FANTA-50CL', 'Fanta Orange 50cl Pet Bottle', 'Beverages & Drinks', 7.0, 4.8, 90, 18],
  ['DRK-SPRITE-50', 'Sprite Lemon-Lime 50cl Bottle', 'Beverages & Drinks', 7.0, 4.8, 80, 15],
  ['JC-DONSIMON-1L', 'Don Simon Multifrutas Juice 1L', 'Beverages & Drinks', 24.0, 18.0, 40, 8],
  ['JC-CERES-1L', 'Ceres 100% Fruit Juice Apple 1L', 'Beverages & Drinks', 26.0, 19.5, 35, 8],
  ['NRG-LUCOZADE', 'Lucozade Energy Drink 500ml', 'Beverages & Drinks', 18.0, 13.5, 50, 10],
  ['NRG-STORM-330', 'Storm Energy Drink 330ml Can', 'Beverages & Drinks', 6.5, 4.5, 120, 20],
  ['NRG-RUSH-330', 'Rush Energy Drink 330ml Can', 'Beverages & Drinks', 6.0, 4.2, 100, 20],
  ['MLK-VITAMILK', 'Vitamilk Soy Milk 300ml Bottle', 'Beverages & Drinks', 12.0, 8.5, 60, 10],
  ['BER-GUINNESS', 'Guinness Foreign Extra Stout 330ml', 'Beverages & Drinks', 12.0, 9.0, 60, 12],
  ['BER-CLUB-625', 'Club Premium Lager Beer 625ml', 'Beverages & Drinks', 16.0, 12.0, 50, 10],
  ['DRK-ORIJIN-CAN', 'Orijin Herbal Spirit Drink 330ml Can', 'Beverages & Drinks', 10.0, 7.5, 45, 10],

  // --- C. Toiletries & Personal Care ---
  ['PST-CLOSEUP-140', 'Closeup Red Hot Gel Toothpaste 140g', 'Toiletries & Care', 16.0, 11.5, 70, 12],
  ['PST-COLGATE-140', 'Colgate Triple Action Toothpaste 140g', 'Toiletries & Care', 18.0, 13.0, 65, 12],
  ['PST-PEPSODENT', 'Pepsodent Cavity Fighter Toothbrush', 'Toiletries & Care', 8.0, 5.0, 90, 15],
  ['SOP-GEISHA-180', 'Geisha Aloe Vera Beauty Soap 180g', 'Toiletries & Care', 10.0, 7.0, 90, 15],
  ['SOP-DETTOL-165', 'Dettol Antibacterial Soap 165g', 'Toiletries & Care', 14.0, 10.0, 80, 15],
  ['SOP-LIFEBUOY', 'Lifebuoy Total 10 Hygiene Soap 115g', 'Toiletries & Care', 8.5, 6.0, 75, 12],
  ['SOP-LUX-170', 'Lux Soft Rose Fragrance Soap 170g', 'Toiletries & Care', 11.0, 7.8, 60, 10],
  ['LOT-NIVEA-400', 'Nivea Nourishing Body Milk 400ml', 'Toiletries & Care', 55.0, 42.0, 30, 5],
  ['LOT-VASELINE', 'Vaseline Cocoa Glow Body Lotion 400ml', 'Toiletries & Care', 52.0, 39.0, 35, 6],
  ['DEO-REXONA-150', 'Rexona Men Cobalt Spray 150ml', 'Toiletries & Care', 32.0, 24.0, 40, 8],
  ['DEO-SURE-50ML', 'Sure Women Antiperspirant Roll-on 50ml', 'Toiletries & Care', 24.0, 17.5, 45, 8],
  ['SAN-ALWAYS-8', 'Always Ultra Thin Sanitary Pads (8pk)', 'Toiletries & Care', 18.0, 13.5, 90, 15],
  ['SAN-KOTEX-10', 'Kotex Maxi Pads Wings (Pack of 10)', 'Toiletries & Care', 20.0, 15.0, 80, 15],
  ['RAZ-GILLETTE', 'Gillette Blue II Plus Razors (Pack 5)', 'Toiletries & Care', 22.0, 16.0, 50, 10],
  ['MED-DETTOL-250', 'Dettol Antiseptic Liquid 250ml', 'Toiletries & Care', 35.0, 26.0, 40, 8],
  ['DPR-SOFTCARE-3', 'Softcare Baby Diapers Size 3 (48pk)', 'Toiletries & Care', 95.0, 75.0, 25, 5],
  ['WIP-HUGGIES-56', 'Huggies Baby Clean Wipes (56pk)', 'Toiletries & Care', 25.0, 18.0, 45, 8],

  // --- D. Household & Cleaning ---
  ['SOP-KEY-BAR', 'Key Brilliant Laundry Soap (Long Bar)', 'Household & Cleaning', 15.0, 11.0, 80, 15],
  ['DET-SUNLIGHT-1K', 'Sunlight Washing Powder 1kg', 'Household & Cleaning', 26.0, 19.5, 55, 10],
  ['DET-OMO-1KG', 'Omo Fast Action Detergent 1kg', 'Household & Cleaning', 30.0, 22.5, 60, 10],
  ['DET-ARIEL-1KG', 'Ariel Automatic Washing Powder 1kg', 'Household & Cleaning', 38.0, 29.0, 40, 8],
  ['DET-VIVA-900G', 'Viva Plus Laundry Detergent 900g', 'Household & Cleaning', 22.0, 16.0, 45, 8],
  ['DSH-MORNING-450', 'Morning Fresh Dishwashing Liquid 450ml', 'Household & Cleaning', 24.0, 17.5, 45, 8],
  ['DSH-SUNLIGHT', 'Sunlight Dishwashing Liquid 750ml', 'Household & Cleaning', 22.0, 16.0, 50, 8],
  ['BLC-PARAZONE-1L', 'Parazone Strong Bleach 1L', 'Household & Cleaning', 18.0, 13.0, 50, 10],
  ['CLN-HARPIC-750', 'Harpic Power Plus Toilet Cleaner 750ml', 'Household & Cleaning', 32.0, 24.0, 40, 8],
  ['INS-RAID-300', 'Raid Multi-Insect Killer Spray 300ml', 'Household & Cleaning', 34.0, 25.5, 35, 6],
  ['TIS-YAZZ-10PK', 'Yazz Toilet Tissue 10 Rolls Pack', 'Household & Cleaning', 38.0, 28.5, 45, 10],
  ['TIS-BELLA-4PK', 'Bella Luxury Toilet Paper (Pack of 4)', 'Household & Cleaning', 18.0, 13.0, 60, 12],
  ['BAG-GLAD-TRASH', 'Glad Heavy-Duty Trash Bags (30 Pack)', 'Household & Cleaning', 28.0, 20.0, 40, 8],
  ['SPG-SCOTCH-3PK', 'Scotch-Brite Heavy Duty Sponge (3pk)', 'Household & Cleaning', 14.0, 9.5, 65, 10],

  // --- E. Snacks & Confectionery ---
  ['SNK-BELOXXI', 'Beloxxi Cream Crackers 210g', 'Snacks & Sweets', 12.0, 8.5, 90, 15],
  ['SNK-PICCADILLY', 'Piccadilly Shortbread Biscuits 150g', 'Snacks & Sweets', 14.0, 10.0, 80, 15],
  ['SNK-MCVITIES', 'McVitie Digestive Biscuits 250g', 'Snacks & Sweets', 22.0, 16.5, 65, 10],
  ['SNK-PRINGLES', 'Pringles Potato Crisps Original 165g', 'Snacks & Sweets', 32.0, 24.0, 40, 8],
  ['CHOC-KINGSBITE', 'Golden Tree Kingsbite Chocolate 100g', 'Snacks & Sweets', 18.0, 13.5, 85, 15],
  ['CHOC-AKUAFO', 'Golden Tree Akuafo Dark Chocolate 100g', 'Snacks & Sweets', 18.0, 13.5, 70, 12],
  ['CHOC-CADBURY', 'Cadbury Dairy Milk Chocolate 80g', 'Snacks & Sweets', 20.0, 15.0, 60, 10],
  ['GUM-ORBIT', 'Orbit Spearmint Chewing Gum Pocket', 'Snacks & Sweets', 7.0, 4.8, 120, 20],
  ['CND-MENTOS-ROLL', 'Mentos Mint Candy Roll', 'Snacks & Sweets', 6.0, 4.0, 110, 20],
  ['ICE-FANYOGO', 'FanYogo Frozen Strawberry Pouch 145ml', 'Snacks & Sweets', 4.5, 3.2, 100, 20],
  ['ICE-FANCHOCO', 'FanChoco Chocolate Milk Pouch 145ml', 'Snacks & Sweets', 4.5, 3.2, 100, 20],
  ['ICE-FANICE-145', 'FanIce Vanilla Ice Cream Pouch 145ml', 'Snacks & Sweets', 5.0, 3.5, 80, 15],
  ['NUT-PEANUT-150', 'Roasted Ghanaian Salted Peanuts 150g', 'Snacks & Sweets', 10.0, 6.5, 75, 15],

  // --- F. Electronics & Mobile Accessories (Top-sellers on Jumia / Jiji) ---
  ['ELC-ORA-PB20', 'Oraimo 20000mAh Power Bank Toast 10', 'Electronics & Mobile', 185.0, 145.0, 20, 4],
  ['ELC-ORA-PODS4', 'Oraimo FreePods 4 True Wireless Earbuds', 'Electronics & Mobile', 240.0, 190.0, 18, 3],
  ['ELC-ORA-USBC', 'Oraimo Fast Charging Type-C Cable 1m', 'Electronics & Mobile', 25.0, 16.0, 50, 10],
  ['ELC-ORA-LIGHT', 'Oraimo Lightning iPhone Fast Cable 1m', 'Electronics & Mobile', 28.0, 18.0, 45, 10],
  ['ELC-APP-20W', 'Apple 20W USB-C Fast Power Adapter', 'Electronics & Mobile', 120.0, 90.0, 25, 5],
  ['ELC-SAN-32GB', 'SanDisk 32GB Cruzer Blade Flash Drive', 'Electronics & Mobile', 45.0, 32.0, 40, 8],
  ['ELC-SAN-64GB', 'SanDisk 64GB Ultra MicroSD Memory Card', 'Electronics & Mobile', 65.0, 48.0, 30, 6],
  ['ELC-EXT-4WAY', '4-Way Extension Board Surge Protector 3m', 'Electronics & Mobile', 55.0, 40.0, 30, 6],
  ['ELC-PHIL-IRON', 'Philips Heavy Dry Electric Iron HD1172', 'Electronics & Mobile', 145.0, 115.0, 15, 3],
  ['ELC-BIN-KETTLE', 'Binatone 1.5L Stainless Electric Kettle', 'Electronics & Mobile', 110.0, 85.0, 15, 3],
  ['BAT-DURACELL-4', 'Duracell AA Alkaline Batteries (4pk)', 'Electronics & Mobile', 35.0, 25.0, 50, 10],
];

const insertProduct = db.prepare(
  `INSERT INTO products
   (id, sku, name, category_id, price, cost, stock_qty, reorder_level, is_active)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
   ON CONFLICT(sku) DO UPDATE SET
     name = excluded.name,
     category_id = excluded.category_id,
     price = excluded.price,
     cost = excluded.cost,
     stock_qty = excluded.stock_qty,
     reorder_level = excluded.reorder_level,
     is_active = 1`
);

const txn = db.transaction(() => {
  for (const p of productCatalog) {
    const [sku, name, catName, price, cost, stockQty, reorderLevel] = p;
    const catId = getCatId(catName);
    insertProduct.run(uuid(), sku, name, catId, price, cost, stockQty, reorderLevel);
  }
});
txn();

// 4. Store Settings
const settings = {
  store_name: 'BCS SUPER MARKET',
  store_phone: '+233 24 123 4567',
  store_address: 'Ring Road Central, Accra, Ghana',
  currency: 'GHS',
  tax_rate: '0',
  tax_mode: 'INCLUSIVE',
  receipt_footer: 'Thank you for shopping at BCS SUPER MARKET!',
};

const insertSetting = db.prepare(
  `INSERT INTO store_settings (key, value) VALUES (?, ?)
   ON CONFLICT(key) DO UPDATE SET value = excluded.value`
);
for (const [k, v] of Object.entries(settings)) {
  insertSetting.run(k, v);
}

const totalProducts = db.prepare(`SELECT COUNT(*) AS c FROM products WHERE is_active = 1`).get()?.c;
const totalCategories = db.prepare(`SELECT COUNT(*) AS c FROM categories`).get()?.c;

console.log(`✓ Seed complete! ${totalProducts} active products loaded across ${totalCategories} categories.`);
