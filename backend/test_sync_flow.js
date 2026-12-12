require('dotenv').config();
const http = require('http');
const jwt = require('jsonwebtoken');
const db = require('./src/db/database');

async function main() {
  console.log('--- Starting Offline Sync Engine E2E Verification ---');
  
  // 1. Get test user
  const user = db.prepare("SELECT * FROM users WHERE email = 'cashier@intellipos.com'").get();
  if (!user) throw new Error('Test cashier not found');
  
  // 2. Sign JWT
  const secret = process.env.JWT_SECRET || 'dev-secret-change-in-prod';
  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, shopId: user.shop_id, branchId: user.branch_id },
    secret,
    { expiresIn: '2h' }
  );

  function request(path, method = 'GET', body = null) {
    return new Promise((resolve, reject) => {
      const dataStr = body ? JSON.stringify(body) : null;
      const req = http.request({
        hostname: 'localhost',
        port: 5050,
        path,
        method,
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(dataStr ? { 'Content-Length': Buffer.byteLength(dataStr) } : {})
        }
      }, (res) => {
        let respData = '';
        res.on('data', chunk => respData += chunk);
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(respData) });
          } catch (e) {
            resolve({ status: res.statusCode, raw: respData });
          }
        });
      });
      req.on('error', reject);
      if (dataStr) req.write(dataStr);
      req.end();
    });
  }

  // Step A: Test Catalog Pull
  console.log('1. Testing GET /api/v1/sync/catalog');
  const catRes = await request('/api/v1/sync/catalog');
  console.log('Catalog Response Status:', catRes.status, 'Total Products:', catRes.data.products?.length);
  if (catRes.status !== 200 || !Array.isArray(catRes.data.products)) {
    throw new Error('Catalog pull failed');
  }

  // Step B: Test Staff Sync
  console.log('2. Testing GET /api/v1/sync/staff');
  const staffRes = await request('/api/v1/sync/staff');
  console.log('Staff Response Status:', staffRes.status, 'Total Staff:', staffRes.data.staff?.length);
  if (staffRes.status !== 200 || !staffRes.data.staff?.[0]?.offlinePinHash) {
    throw new Error('Staff sync with offlinePinHash failed');
  }

  // Step C: Test Telemetry
  console.log('3. Testing GET /api/v1/sync/telemetry');
  const telRes = await request('/api/v1/sync/telemetry');
  console.log('Telemetry Response Status:', telRes.status, telRes.data);
  if (telRes.status !== 200) {
    throw new Error('Telemetry failed');
  }

  // Step D: Test Idempotent Sale Push
  const testProduct = catRes.data.products[0];
  const initialStock = testProduct.stock_qty;
  const testSaleId = 'test-offline-uuid-' + Date.now();
  const testReceipt = 'TH-REG1-' + Math.floor(1000 + Math.random() * 9000);

  console.log(`4. Testing POST /api/v1/sync/sales with client UUID: ${testSaleId} for product: ${testProduct.name} (Stock: ${initialStock})`);
  const salePayload = {
    sales: [{
      id: testSaleId,
      receiptNo: testReceipt,
      cashierId: user.id,
      branchId: user.branch_id,
      subtotal: testProduct.price,
      discount: 0,
      tax: 0,
      total: testProduct.price,
      items: [{
        id: 'item-' + Date.now(),
        productId: testProduct.id,
        productName: testProduct.name,
        sku: testProduct.sku,
        qty: 1,
        unitPrice: testProduct.price,
        unitCost: testProduct.cost || 0,
        lineTotal: testProduct.price
      }],
      payment: {
        method: 'CASH',
        amount: testProduct.price,
        amountTendered: testProduct.price,
        changeDue: 0
      },
      createdAt: new Date().toISOString()
    }]
  };

  const pushRes1 = await request('/api/v1/sync/sales', 'POST', salePayload);
  console.log('First Push Result:', pushRes1.status, pushRes1.data.results);
  if (pushRes1.status !== 200 || pushRes1.data.results[0]?.status !== 'SYNCED') {
    throw new Error('First push failed');
  }

  // Check product stock was decremented by 1
  const updatedProduct = db.prepare("SELECT stock_qty FROM products WHERE id = ?").get(testProduct.id);
  console.log(`Initial stock: ${initialStock}, Stock after 1st push: ${updatedProduct.stock_qty}`);
  if (updatedProduct.stock_qty !== initialStock - 1) {
    throw new Error('Stock delta deduction was not applied accurately');
  }

  // Step E: Test IDEMPOTENCY (duplicate re-transmission over flaky network)
  console.log('5. Testing Idempotency: re-sending the exact same sale payload');
  const pushRes2 = await request('/api/v1/sync/sales', 'POST', salePayload);
  console.log('Second Push Result:', pushRes2.status, pushRes2.data.results);
  if (pushRes2.status !== 200 || pushRes2.data.results[0]?.status !== 'IDEMPOTENT_ALREADY_EXISTS') {
    throw new Error('Idempotency check failed to catch duplicate');
  }

  // Check product stock was NOT decremented again!
  const stockAfterDup = db.prepare("SELECT stock_qty FROM products WHERE id = ?").get(testProduct.id);
  console.log(`Stock after duplicate push: ${stockAfterDup.stock_qty}`);
  if (stockAfterDup.stock_qty !== initialStock - 1) {
    throw new Error('Duplicate sale wrongly subtracted stock twice!');
  }

  // Step F: Test Checkpoint cursor pull
  console.log('6. Testing Checkpoint Cursor: GET /api/v1/sync/catalog?since=...');
  const cursorDate = new Date(Date.now() - 60000).toISOString();
  const deltaRes = await request(`/api/v1/sync/catalog?since=${encodeURIComponent(cursorDate)}`);
  console.log(`Delta count since 1 minute ago: ${deltaRes.data.deltaCount}`);
  if (deltaRes.status !== 200 || deltaRes.data.deltaCount < 1) {
    throw new Error('Checkpoint cursor did not return the recently modified product');
  }

  console.log('\n>>> ALL 6 OFFLINE RESILIENCE CHECKS PASSED WITH 100% SUCCESS! <<<');
}

main().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
