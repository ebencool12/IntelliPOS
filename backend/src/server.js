const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');

const db = require('./db/database');
const supabaseBackup = require('./services/supabaseBackup');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const salesRoutes = require('./routes/sales');
const analyticsRoutes = require('./routes/analytics');
const notificationRoutes = require('./routes/notifications');
const userRoutes = require('./routes/users');
const settingsRoutes = require('./routes/settings');
const branchRoutes = require('./routes/branches');
const storeroomRoutes = require('./routes/storeroom');
const clusterRoutes = require('./routes/cluster');
const superadminRoutes = require('./routes/superadmin');
const syncRoutes = require('./routes/sync');
const { enterpriseTelemetryMiddleware } = require('./enterprise/loadBalancer');

const app = express();
const PORT = process.env.PORT || 5050;
const frontendDistPath = path.join(__dirname, '../../frontend/dist');
const frontendIndexPath = path.join(frontendDistPath, 'index.html');
const hasFrontendBuild = fs.existsSync(frontendIndexPath);

app.set('trust proxy', 1);
app.use(enterpriseTelemetryMiddleware);

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || true,
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const getStatusPayload = () => ({
  status: 'ok',
  service: 'IntelliPOS Backend API',
  version: '1.0.0',
  port: PORT,
  paymentProvider: process.env.PAYMENT_PROVIDER || 'mock',
  momoMockMode: process.env.MOMO_MOCK_MODE || 'auto_success',
  time: new Date().toISOString(),
  endpoints: {
    health: '/api/v1/health',
    auth: '/api/v1/auth',
    users: '/api/v1/users',
    products: '/api/v1/products',
    sales: '/api/v1/sales',
    analytics: '/api/v1/analytics',
    settings: '/api/v1/settings',
    notifications: '/api/v1/notifications',
    branches: '/api/v1/branches',
  },
});

const renderStatusHtml = () => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>IntelliPOS API Status</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #0b0f19;
      --card-bg: rgba(23, 30, 49, 0.75);
      --card-border: rgba(255, 255, 255, 0.1);
      --text: #f8fafc;
      --text-muted: #94a3b8;
      --accent: #6366f1;
      --accent-hover: #4f46e5;
      --success: #10b981;
      --success-glow: rgba(16, 185, 129, 0.3);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      background: radial-gradient(circle at 50% 0%, #1e1b4b 0%, var(--bg) 60%);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
    }
    .container {
      max-width: 600px;
      width: 100%;
      background: var(--card-bg);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--card-border);
      border-radius: 1.25rem;
      padding: 2.25rem;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 1.5rem;
      padding-bottom: 1.25rem;
      border-bottom: 1px solid var(--card-border);
    }
    .logo-badge {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .icon-box {
      width: 44px;
      height: 44px;
      border-radius: 10px;
      background: linear-gradient(135deg, #4f46e5, #06b6d4);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.5rem;
      box-shadow: 0 4px 12px rgba(79, 70, 229, 0.4);
    }
    h1 {
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .subtitle {
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    .status-tag {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.4);
      color: var(--success);
      padding: 0.35rem 0.75rem;
      border-radius: 9999px;
      font-size: 0.8rem;
      font-weight: 600;
    }
    .pulse-dot {
      width: 8px;
      height: 8px;
      background: var(--success);
      border-radius: 50%;
      box-shadow: 0 0 0 0 var(--success-glow);
      animation: pulse 2s infinite;
    }
    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
      70% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
      100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
    }
    .info-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.75rem;
      margin-bottom: 1.5rem;
    }
    .info-tile {
      background: rgba(15, 23, 42, 0.6);
      border: 1px solid var(--card-border);
      border-radius: 0.75rem;
      padding: 0.85rem 1rem;
    }
    .info-label {
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      margin-bottom: 0.25rem;
    }
    .info-value {
      font-size: 0.95rem;
      font-weight: 600;
      color: var(--text);
    }
    .actions {
      display: flex;
      gap: 0.75rem;
      margin-bottom: 1.5rem;
    }
    .btn {
      flex: 1;
      text-align: center;
      padding: 0.75rem 1rem;
      border-radius: 0.65rem;
      font-size: 0.875rem;
      font-weight: 600;
      text-decoration: none;
      transition: all 0.2s ease;
    }
    .btn-primary {
      background: linear-gradient(135deg, #4f46e5, #6366f1);
      color: #fff;
      box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
    }
    .btn-primary:hover {
      background: linear-gradient(135deg, #4338ca, #4f46e5);
      transform: translateY(-1px);
    }
    .btn-secondary {
      background: rgba(255, 255, 255, 0.06);
      color: var(--text);
      border: 1px solid var(--card-border);
    }
    .btn-secondary:hover {
      background: rgba(255, 255, 255, 0.1);
    }
    .endpoints-title {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--text-muted);
      margin-bottom: 0.6rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .endpoint-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .endpoint-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: rgba(15, 23, 42, 0.4);
      padding: 0.5rem 0.75rem;
      border-radius: 0.5rem;
      font-size: 0.82rem;
      border: 1px solid rgba(255, 255, 255, 0.04);
    }
    .endpoint-path {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: #38bdf8;
    }
    .endpoint-desc {
      color: var(--text-muted);
      font-size: 0.75rem;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="logo-badge">
        <div class="icon-box">⚡</div>
        <div>
          <h1>IntelliPOS API</h1>
          <div class="subtitle">Backend Services</div>
        </div>
      </div>
      <div class="status-tag">
        <div class="pulse-dot"></div>
        <span>Online</span>
      </div>
    </div>

    <div class="info-grid">
      <div class="info-tile">
        <div class="info-label">Port</div>
        <div class="info-value">` + PORT + `</div>
      </div>
      <div class="info-tile">
        <div class="info-label">Payment Gateway</div>
        <div class="info-value">Active (Ready)</div>
      </div>
      <div class="info-tile">
        <div class="info-label">Transactions</div>
        <div class="info-value">Auto-Reconciled</div>
      </div>
      <div class="info-tile">
        <div class="info-label">Database</div>
        <div class="info-value">SQLite (Healthy)</div>
      </div>
    </div>

    <div class="actions">
      <a href="http://localhost:5173" class="btn btn-primary" target="_blank">Open Frontend UI →</a>
      <a href="/api/v1/health" class="btn btn-secondary" target="_blank">View JSON Health</a>
    </div>

    <div class="endpoints-title">Available API Endpoints</div>
    <ul class="endpoint-list">
      <li class="endpoint-item"><span class="endpoint-path">/api/v1/health</span><span class="endpoint-desc">System health check</span></li>
      <li class="endpoint-item"><span class="endpoint-path">/api/v1/auth/login</span><span class="endpoint-desc">User authentication</span></li>
      <li class="endpoint-item"><span class="endpoint-path">/api/v1/products</span><span class="endpoint-desc">Catalogue & inventory</span></li>
      <li class="endpoint-item"><span class="endpoint-path">/api/v1/sales</span><span class="endpoint-desc">Transactions & orders</span></li>
      <li class="endpoint-item"><span class="endpoint-path">/api/v1/analytics/summary</span><span class="endpoint-desc">Reports & dashboards</span></li>
      <li class="endpoint-item"><span class="endpoint-path">/api/v1/settings</span><span class="endpoint-desc">Store configuration</span></li>
    </ul>
  </div>
</body>
</html>`;

app.get('/api', (req, res) => {
  if (req.accepts('html')) {
    res.setHeader('Content-Type', 'text/html');
    return res.send(renderStatusHtml());
  }
  return res.json(getStatusPayload());
});

if (!hasFrontendBuild) {
  app.get('/', (req, res) => {
    if (req.accepts('html')) {
      res.setHeader('Content-Type', 'text/html');
      return res.send(renderStatusHtml());
    }
    return res.json(getStatusPayload());
  });
}

app.get('/api/v1/health', (_req, res) => {
  res.json(getStatusPayload());
});

// Enterprise Kubernetes Probes & Prometheus Metrics
app.use('/', clusterRoutes);
app.use('/api/v1/cluster', clusterRoutes);

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/sales', salesRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/settings', settingsRoutes);
app.use('/api/v1/branches', branchRoutes);
app.use('/api/v1/storeroom', storeroomRoutes);
app.use('/api/v1/superadmin', superadminRoutes);
app.use('/api/v1/sync', syncRoutes);
app.use('/api/v1', notificationRoutes);

if (hasFrontendBuild) {
  app.use(
    express.static(frontendDistPath, {
      maxAge: '1d',
      setHeaders(res, filePath) {
        if (
          filePath.endsWith('index.html') ||
          filePath.endsWith('sw.js') ||
          filePath.endsWith('manifest.json')
        ) {
          res.setHeader('Cache-Control', 'no-cache');
        }
        if (filePath.endsWith('manifest.json')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        }
      },
    })
  );

  // SPA fallback for client-side routes (Express 5 safe)
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(frontendIndexPath);
    }
    return next();
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`IntelliPOS API running on http://0.0.0.0:${PORT}`);
  console.log(`Health: http://localhost:${PORT}/api/v1/health`);
  console.log(`Enterprise Metrics: http://localhost:${PORT}/metrics`);
  console.log(`Kubernetes Readiness: http://localhost:${PORT}/readyz`);
  supabaseBackup.startPeriodicBackup(db);
});

// Enterprise Graceful Connection Draining + Final Cloud Backup
const gracefulShutdown = (signal) => {
  console.log(`[Enterprise Server] Received ${signal}. Draining active connections...`);
  supabaseBackup.stopPeriodicBackup();
  server.close(async () => {
    try {
      await supabaseBackup.backupNow(db, { force: true });
    } catch (err) {
      console.error('[Enterprise Server] Final cloud backup error:', err.message);
    }
    console.log('[Enterprise Server] All connections drained. Safe exit completed.');
    process.exit(0);
  });
  // Force exit after 10s if connections refuse to close
  setTimeout(() => {
    console.error('[Enterprise Server] Forcefully terminating hung connections.');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

server.on('error', (err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
