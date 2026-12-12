/**
 * Supabase Storage SQLite Cloud Backup & Restore Service
 *
 * Enables persistent SQLite storage on ephemeral hosts (e.g. Render Free Tier):
 * 1. Before SQLite opens on boot, restores `intellipos.db` from Supabase Storage if local DB is absent.
 * 2. Periodically snapshots the live WAL-mode SQLite DB using `db.backup()` and uploads it when changed.
 * 3. Flushes a final backup on graceful shutdown (SIGTERM/SIGINT) before Render spins down.
 */

const fs = require('fs');
const path = require('path');

function normalizeSupabaseUrl(rawUrl) {
  if (!rawUrl) return '';
  return rawUrl
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function getConfig() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceKey || publishableKey;
  const bucket = (process.env.SUPABASE_BACKUP_BUCKET || 'intellipos-backups').trim();
  const objectName = (process.env.SUPABASE_BACKUP_OBJECT || 'intellipos.db').trim();
  const intervalMs = Math.max(15000, parseInt(process.env.SUPABASE_BACKUP_INTERVAL_MS || '60000', 10));
  const dataDir = process.env.DATA_DIR || path.join(__dirname, '../../data');
  const dbPath = path.join(dataDir, 'intellipos.db');

  return {
    enabled: Boolean(url && apiKey),
    hasServiceKey: Boolean(serviceKey),
    url,
    apiKey,
    bucket,
    objectName,
    intervalMs,
    dataDir,
    dbPath,
  };
}

function authHeaders(apiKey, extra = {}) {
  const headers = {
    apikey: apiKey,
    ...extra,
  };
  // Legacy JWT keys use Authorization: Bearer <jwt>; new sb_secret_/sb_publishable_ keys also work with apikey + Bearer
  headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

const syncState = {
  enabled: false,
  hasServiceKey: false,
  bucket: 'intellipos-backups',
  objectName: 'intellipos.db',
  lastRestoreAt: null,
  lastRestoreResult: 'not_run',
  lastBackupAt: null,
  lastBackupResult: 'not_run',
  lastBackupBytes: 0,
  lastError: null,
  inFlight: false,
};

let lastUploadedMtimeMs = 0;
let intervalHandle = null;

function getDbLatestMtimeMs(dbPath) {
  let latest = 0;
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      const stat = fs.statSync(dbPath + suffix);
      if (stat.mtimeMs > latest) latest = stat.mtimeMs;
    } catch {
      // File may not exist yet
    }
  }
  return latest;
}

/**
 * Ensures the private backup bucket exists (requires service/secret key).
 */
async function ensureBucket(cfg) {
  if (!cfg.hasServiceKey) return;
  try {
    const res = await fetch(`${cfg.url}/storage/v1/bucket`, {
      method: 'POST',
      headers: authHeaders(cfg.apiKey, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        id: cfg.bucket,
        name: cfg.bucket,
        public: false,
      }),
    });
    if (res.ok) {
      console.log(`[SupabaseBackup] Created private bucket "${cfg.bucket}".`);
    } else if (res.status !== 409) {
      const text = await res.text().catch(() => '');
      // 400 "Duplicate" is returned by some Supabase versions when bucket already exists
      if (!text.toLowerCase().includes('already exists') && !text.toLowerCase().includes('duplicate')) {
        console.warn(`[SupabaseBackup] Bucket check returned ${res.status}: ${text.slice(0, 160)}`);
      }
    }
  } catch (err) {
    console.warn('[SupabaseBackup] Could not verify bucket:', err.message);
  }
}

/**
 * Restores intellipos.db from Supabase Storage BEFORE SQLite opens.
 * Skips if local DB already exists unless SUPABASE_FORCE_RESTORE=true.
 */
async function restoreBeforeBoot() {
  const cfg = getConfig();
  syncState.enabled = cfg.enabled;
  syncState.hasServiceKey = cfg.hasServiceKey;
  syncState.bucket = cfg.bucket;
  syncState.objectName = cfg.objectName;

  if (!cfg.enabled) {
    syncState.lastRestoreResult = 'disabled';
    return { restored: false, reason: 'disabled' };
  }

  if (!fs.existsSync(cfg.dataDir)) {
    fs.mkdirSync(cfg.dataDir, { recursive: true });
  }

  const forceRestore = String(process.env.SUPABASE_FORCE_RESTORE || '').toLowerCase() === 'true';
  if (fs.existsSync(cfg.dbPath) && !forceRestore) {
    syncState.lastRestoreResult = 'local_exists';
    console.log('[SupabaseBackup] Local database already present; skipping startup restore.');
    return { restored: false, reason: 'local_exists' };
  }

  await ensureBucket(cfg);

  const downloadUrl = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${cfg.objectName}`;
  try {
    console.log(`[SupabaseBackup] Checking cloud backup at ${cfg.bucket}/${cfg.objectName}...`);
    const res = await fetch(downloadUrl, {
      method: 'GET',
      headers: authHeaders(cfg.apiKey),
    });

    if (res.status === 404 || res.status === 400) {
      syncState.lastRestoreResult = 'no_remote_backup';
      console.log('[SupabaseBackup] No existing cloud backup found. Starting with a fresh database.');
      return { restored: false, reason: 'no_remote_backup' };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length < 100 || buf.subarray(0, 15).toString('utf8') !== 'SQLite format 3') {
      throw new Error('Downloaded file is not a valid SQLite database');
    }

    const tmpRestorePath = `${cfg.dbPath}.restore.tmp`;
    fs.writeFileSync(tmpRestorePath, buf);
    // Remove stale WAL/SHM files before swapping in restored DB
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(cfg.dbPath + suffix)) fs.unlinkSync(cfg.dbPath + suffix);
    }
    fs.renameSync(tmpRestorePath, cfg.dbPath);

    lastUploadedMtimeMs = getDbLatestMtimeMs(cfg.dbPath);
    syncState.lastRestoreAt = new Date().toISOString();
    syncState.lastRestoreResult = 'restored';
    syncState.lastError = null;
    console.log(`[SupabaseBackup] Restored database from Supabase (${(buf.length / 1024).toFixed(1)} KB).`);
    return { restored: true, bytes: buf.length };
  } catch (err) {
    syncState.lastRestoreResult = 'error';
    syncState.lastError = err.message;
    console.error('[SupabaseBackup] Startup restore failed:', err.message);
    return { restored: false, reason: 'error', error: err.message };
  }
}

/**
 * Safely snapshots the active WAL-mode SQLite DB and uploads it to Supabase Storage.
 */
async function backupNow(db, { force = false } = {}) {
  const cfg = getConfig();
  syncState.enabled = cfg.enabled;
  syncState.hasServiceKey = cfg.hasServiceKey;
  if (!cfg.enabled) {
    return { uploaded: false, reason: 'disabled' };
  }
  if (syncState.inFlight) {
    return { uploaded: false, reason: 'in_flight' };
  }

  const currentMtime = getDbLatestMtimeMs(cfg.dbPath);
  if (!force && lastUploadedMtimeMs > 0 && currentMtime <= lastUploadedMtimeMs) {
    return { uploaded: false, reason: 'unchanged' };
  }

  syncState.inFlight = true;
  const snapshotPath = path.join(cfg.dataDir, `.intellipos-snapshot-${process.pid}.db`);

  try {
    // Use better-sqlite3's online backup API for a consistent, corruption-free snapshot
    await db.backup(snapshotPath);
    const data = fs.readFileSync(snapshotPath);

    const uploadUrl = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${cfg.objectName}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: authHeaders(cfg.apiKey, {
        'Content-Type': 'application/octet-stream',
        'x-upsert': 'true',
      }),
      body: data,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    lastUploadedMtimeMs = getDbLatestMtimeMs(cfg.dbPath);
    syncState.lastBackupAt = new Date().toISOString();
    syncState.lastBackupResult = 'ok';
    syncState.lastBackupBytes = data.length;
    syncState.lastError = null;
    console.log(`[SupabaseBackup] Synced SQLite snapshot to Supabase (${(data.length / 1024).toFixed(1)} KB).`);
    return { uploaded: true, bytes: data.length };
  } catch (err) {
    syncState.lastBackupResult = 'error';
    syncState.lastError = err.message;
    console.error('[SupabaseBackup] Upload failed:', err.message);
    return { uploaded: false, reason: 'error', error: err.message };
  } finally {
    syncState.inFlight = false;
    try {
      if (fs.existsSync(snapshotPath)) fs.unlinkSync(snapshotPath);
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * Starts periodic cloud backup timer.
 */
function startPeriodicBackup(db) {
  const cfg = getConfig();
  syncState.enabled = cfg.enabled;
  syncState.hasServiceKey = cfg.hasServiceKey;
  if (!cfg.enabled) return;

  if (intervalHandle) clearInterval(intervalHandle);

  // Trigger an initial sync shortly after boot if no remote backup existed yet
  setTimeout(() => {
    backupNow(db, { force: syncState.lastRestoreResult === 'no_remote_backup' });
  }, 5000);

  intervalHandle = setInterval(() => {
    backupNow(db, { force: false });
  }, cfg.intervalMs);

  // Do not block process exit
  if (typeof intervalHandle.unref === 'function') {
    intervalHandle.unref();
  }
  console.log(`[SupabaseBackup] Periodic cloud sync active every ${Math.round(cfg.intervalMs / 1000)}s (bucket: ${cfg.bucket}).`);
}

function stopPeriodicBackup() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

function getBackupStatus() {
  return { ...syncState };
}

module.exports = {
  normalizeSupabaseUrl,
  restoreBeforeBoot,
  backupNow,
  startPeriodicBackup,
  stopPeriodicBackup,
  getBackupStatus,
};
