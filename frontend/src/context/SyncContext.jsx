/**
 * Enterprise Local-First Event-Driven Sync Context
 * 
 * Implements:
 * 1. Automatic Network Detection & Online/Offline Status Tracking
 * 2. Background Outbox Drainage (Push Deltas with Client UUIDs & Idempotency)
 * 3. Checkpoint Cursor Delta Pull (GET /sync/catalog?since=...)
 * 4. Offline Staff Synchronization & Local PIN Shift Switching
 */

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';
import {
  saveCatalogToLocal,
  saveStaffToLocal,
  getPendingOutbox,
  markOutboxSynced,
  getSyncCursor,
  setSyncCursor,
  getRegisterId,
  setRegisterId as saveRegisterId,
  verifyOfflineStaffPin,
} from '../lib/offlineDb';

const SyncContext = createContext(null);

export function SyncProvider({ children }) {
  const { user, updateUser } = useAuth();
  const [shopId, setShopId] = useState(() => {
    return user?.shop_id || localStorage.getItem('intellipos_active_shop_id') || 'default-shop';
  });

  useEffect(() => {
    function resolveShop() {
      const active = user?.shop_id || localStorage.getItem('intellipos_active_shop_id') || 'default-shop';
      setShopId(active);
    }
    resolveShop();
    window.addEventListener('intellipos_shop_changed', resolveShop);
    window.addEventListener('storage', resolveShop);
    return () => {
      window.removeEventListener('intellipos_shop_changed', resolveShop);
      window.removeEventListener('storage', resolveShop);
    };
  }, [user?.shop_id]);

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [isSyncing, setIsSyncing] = useState(false);
  const [outboxCount, setOutboxCount] = useState(0);
  const [outboxItems, setOutboxItems] = useState([]);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => localStorage.getItem('intellipos_last_sync_time') || null);
  const [syncError, setSyncError] = useState('');
  const [registerId, setRegisterIdState] = useState(() => getRegisterId());

  const isSyncingRef = useRef(false);

  // 1. Refresh Outbox Status Count
  const refreshOutbox = useCallback(async () => {
    if (!shopId) return;
    try {
      const items = await getPendingOutbox(shopId);
      setOutboxCount(items.length);
      setOutboxItems(items);
    } catch {
      // IndexedDB might not be initialized yet
    }
  }, [shopId]);

  // 2. Pull Catalog Deltas using Checkpoint Cursor (Blueprint Requirement 3)
  const pullCatalogDelta = useCallback(async () => {
    if (!isOnline || !user) return;
    try {
      const sinceCursor = await getSyncCursor(shopId);
      const queryParam = sinceCursor ? `?since=${encodeURIComponent(sinceCursor)}` : '';
      const data = await api(`/sync/catalog${queryParam}`);

      if (data.products?.length || data.categories?.length) {
        await saveCatalogToLocal(data.products || [], data.categories || [], shopId);
      }

      if (data.serverTime) {
        await setSyncCursor(shopId, data.serverTime);
        setLastSyncedAt(data.serverTime);
        localStorage.setItem('intellipos_last_sync_time', data.serverTime);
      }
    } catch (err) {
      console.warn('[Sync Engine] Catalog delta pull skipped:', err.message);
    }
  }, [isOnline, shopId, user]);

  // 3. Pull Staff Directory for Offline Shift Switching (Blueprint Requirement 1)
  const pullStaffDirectory = useCallback(async () => {
    if (!isOnline || !user) return;
    try {
      const data = await api('/sync/staff');
      if (data.staff?.length) {
        await saveStaffToLocal(data.staff, shopId);
      }
    } catch (err) {
      console.warn('[Sync Engine] Staff sync skipped:', err.message);
    }
  }, [isOnline, shopId, user]);

  // 4. Drain Outbox Queue: Push deltas with Idempotency Protection (Blueprint Requirement 3)
  const drainOutbox = useCallback(async () => {
    if (!isOnline || !user || isSyncingRef.current) return;
    const items = await getPendingOutbox(shopId);
    if (!items.length) {
      setOutboxCount(0);
      setOutboxItems([]);
      return;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    setSyncError('');

    try {
      // Push batch of outbox items to idempotent cloud reconciler
      const res = await api('/sync/sales', {
        method: 'POST',
        body: { sales: items },
      });

      const syncedResults = res.results || [];
      for (const result of syncedResults) {
        if (result.status === 'SYNCED' || result.status === 'IDEMPOTENT_ALREADY_EXISTS') {
          await markOutboxSynced(result.id);
        }
      }

      const remaining = await getPendingOutbox(shopId);
      setOutboxCount(remaining.length);
      setOutboxItems(remaining);

      if (res.serverTime) {
        setLastSyncedAt(res.serverTime);
        localStorage.setItem('intellipos_last_sync_time', res.serverTime);
      }
    } catch (err) {
      console.error('[Sync Engine] Outbox push failed:', err);
      setSyncError(err.message || 'Outbox sync failed');
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [isOnline, shopId, user]);

  // 5. Full Sync Cycle: Drain Outbox then Pull Fresh Deltas
  const syncNow = useCallback(async () => {
    if (!isOnline) return;
    await drainOutbox();
    await pullCatalogDelta();
    await pullStaffDirectory();
  }, [drainOutbox, pullCatalogDelta, pullStaffDirectory, isOnline]);

  // 6. Offline Shift Switching (Blueprint Requirement 1)
  const offlineShiftSwitch = useCallback(
    async (staffEmailOrId, pin) => {
      const authorizedStaff = await verifyOfflineStaffPin(shopId, staffEmailOrId, pin);
      // Switch active cashier locally without network dependency
      updateUser({
        id: authorizedStaff.id,
        name: authorizedStaff.name,
        email: authorizedStaff.email,
        role: authorizedStaff.role,
        branch_id: authorizedStaff.branchId,
        offlineSwitched: true,
      });
      return authorizedStaff;
    },
    [shopId, updateUser]
  );

  const setRegister = useCallback((newRegId) => {
    saveRegisterId(newRegId);
    setRegisterIdState(newRegId);
  }, []);

  // 7. Network Event Listeners & Heartbeat
  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      // Automatically drain outbox and refresh deltas when internet reconnects
      syncNow().catch(() => {});
    }

    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial outbox check and catalog seeding
    refreshOutbox();
    if (navigator.onLine && user) {
      syncNow().catch(() => {});
    }

    // Periodic Background Sync Timer (every 12 seconds when online)
    const interval = setInterval(() => {
      refreshOutbox();
      if (navigator.onLine && user && !isSyncingRef.current) {
        syncNow().catch(() => {});
      }
    }, 12000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, [syncNow, refreshOutbox, user]);

  return (
    <SyncContext.Provider
      value={{
        isOnline,
        isSyncing,
        outboxCount,
        outboxItems,
        lastSyncedAt,
        syncError,
        syncNow,
        pullCatalogDelta,
        pullStaffDirectory,
        drainOutbox,
        refreshOutbox,
        offlineShiftSwitch,
        registerId,
        setRegisterId: setRegister,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync must be used within a SyncProvider');
  }
  return ctx;
}
