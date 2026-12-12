/**
 * Enterprise Cluster & High-Availability API Routes
 * 
 * Provides:
 * - Kubernetes Liveness & Readiness Probes (/livez, /readyz)
 * - Prometheus OpenMetrics scraping endpoint (/metrics)
 * - Enterprise Cluster Telemetry (/api/v1/cluster/status)
 * - Background Job Triggering & Queue Diagnostics
 */

const express = require('express');
const router = express.Router();
const os = require('os');
const dbCluster = require('../enterprise/databaseCluster');
const cache = require('../enterprise/cache');
const eventBroker = require('../enterprise/eventBroker');
const workerQueue = require('../enterprise/workerQueue');
const { enterpriseTelemetry } = require('../enterprise/loadBalancer');
const { authRequired, requireRoles } = require('../middleware/auth');
const db = require('../db/database');
const supabaseBackup = require('../services/supabaseBackup');

/**
 * Kubernetes Liveness Probe
 */
router.get('/livez', (_req, res) => {
  res.status(200).send('OK');
});

/**
 * Kubernetes Readiness Probe
 */
router.get('/readyz', (_req, res) => {
  const dbStatus = dbCluster.getClusterStatus();
  if (dbStatus.status !== 'HEALTHY') {
    return res.status(503).json({ ready: false, reason: 'Database cluster degraded', details: dbStatus });
  }
  res.status(200).json({ ready: true, timestamp: new Date().toISOString() });
});

/**
 * Standard Prometheus Metrics endpoint
 */
router.get('/metrics', (_req, res) => {
  const telemetry = enterpriseTelemetry.getSnapshot();
  const cacheMetrics = cache.getMetrics();
  const workerMetrics = workerQueue.getMetrics();
  const brokerMetrics = eventBroker.getMetrics();
  const mem = process.memoryUsage();

  const lines = [
    '# HELP intellipos_requests_total Total HTTP requests handled',
    '# TYPE intellipos_requests_total counter',
    `intellipos_requests_total{status="2xx"} ${telemetry.requests.status2xx}`,
    `intellipos_requests_total{status="4xx"} ${telemetry.requests.status4xx}`,
    `intellipos_requests_total{status="5xx"} ${telemetry.requests.status5xx}`,
    '',
    '# HELP intellipos_requests_active Current active HTTP requests',
    '# TYPE intellipos_requests_active gauge',
    `intellipos_requests_active ${telemetry.requests.active}`,
    '',
    '# HELP intellipos_http_latency_milliseconds Response latency percentiles',
    '# TYPE intellipos_http_latency_milliseconds gauge',
    `intellipos_http_latency_milliseconds{quantile="0.50"} ${telemetry.latency.p50}`,
    `intellipos_http_latency_milliseconds{quantile="0.95"} ${telemetry.latency.p95}`,
    `intellipos_http_latency_milliseconds{quantile="0.99"} ${telemetry.latency.p99}`,
    '',
    '# HELP intellipos_cache_hit_rate_percent Cache hit percentage',
    '# TYPE intellipos_cache_hit_rate_percent gauge',
    `intellipos_cache_hit_rate_percent ${cacheMetrics.hitRatePercent}`,
    '',
    '# HELP intellipos_worker_queue_depth Pending background heavy tasks',
    '# TYPE intellipos_worker_queue_depth gauge',
    `intellipos_worker_queue_depth ${workerMetrics.queueDepth}`,
    '',
    '# HELP intellipos_worker_jobs_completed_total Completed background tasks',
    '# TYPE intellipos_worker_jobs_completed_total counter',
    `intellipos_worker_jobs_completed_total ${workerMetrics.completedTotal}`,
    '',
    '# HELP intellipos_event_broker_published_total Total events dispatched',
    '# TYPE intellipos_event_broker_published_total counter',
    `intellipos_event_broker_published_total ${brokerMetrics.publishedTotal}`,
    '',
    '# HELP node_memory_rss_bytes Node RSS memory bytes',
    '# TYPE node_memory_rss_bytes gauge',
    `node_memory_rss_bytes ${mem.rss}`,
  ];

  res.setHeader('Content-Type', 'text/plain; version=0.0.4');
  res.send(lines.join('\n'));
});

/**
 * Detailed JSON Telemetry for Enterprise Monitoring UI
 * RESTRICTED: Platform Superadmin Alone
 */
router.get('/status', authRequired, requireRoles('SUPERADMIN'), (_req, res) => {
  const cpus = os.cpus();
  const dbStatus = dbCluster.getClusterStatus();
  const cacheMetrics = cache.getMetrics();
  const eventMetrics = eventBroker.getMetrics();
  const workerMetrics = workerQueue.getMetrics();
  const telemetry = enterpriseTelemetry.getSnapshot();

  res.json({
    environment: process.env.NODE_ENV || 'production',
    enterpriseTier: 'ENTERPRISE HIGH-AVAILABILITY CLUSTER',
    pid: process.pid,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    nodes: {
      cpuModel: cpus[0]?.model || 'Generic Server Core',
      cpuCores: cpus.length,
      freeMemoryBytes: os.freemem(),
      totalMemoryBytes: os.totalmem(),
      loadAvg: os.loadavg(),
    },
    latencyTelemetry: {
      subSecondTargetAchieved: telemetry.latency.p99 < 1000,
      p50Ms: telemetry.latency.p50,
      p95Ms: telemetry.latency.p95,
      p99Ms: telemetry.latency.p99,
      minMs: telemetry.latency.minMs,
      maxMs: telemetry.latency.maxMs,
      totalRequestsTracked: telemetry.requests.total,
      activeConcurrentRequests: telemetry.requests.active,
    },
    databaseCluster: dbStatus,
    inMemoryCache: cacheMetrics,
    messageBroker: eventMetrics,
    workerQueue: workerMetrics,
    circuitBreakers: telemetry.circuitBreakers,
    zeroDowntimeGuarantees: {
      rollingReloadSupported: true,
      gracefulShutdownEnabled: true,
      activeConnectionDraining: true,
      idempotencyDeduplication: true,
    },
  });
});

/**
 * Trigger background analytics/ML computation
 * RESTRICTED: Platform Superadmin Alone
 */
router.post('/trigger-heavy-job', authRequired, requireRoles('SUPERADMIN'), (req, res) => {
  const { type = 'ANALYTICS_ROLLUP', priority = 'HIGH' } = req.body || {};
  const jobId = workerQueue.enqueue(type, { requestedBy: req.ip }, { priority });

  // Return immediately without waiting for heavy job to finish!
  res.status(202).json({
    accepted: true,
    message: 'Heavy computational job offloaded to background worker queue. Main thread remains unblocked.',
    jobId,
    jobType: type,
    priority,
    status: 'QUEUED',
  });
});

/**
 * Cloud Backup Status & Manual Sync (Supabase Storage)
 * RESTRICTED: Platform Superadmin Alone
 */
router.get('/backup-status', authRequired, requireRoles('SUPERADMIN'), (_req, res) => {
  res.json(supabaseBackup.getBackupStatus());
});

router.post('/backup-now', authRequired, requireRoles('SUPERADMIN'), async (_req, res) => {
  const result = await supabaseBackup.backupNow(db, { force: true });
  res.json({ ...result, status: supabaseBackup.getBackupStatus() });
});

module.exports = router;
