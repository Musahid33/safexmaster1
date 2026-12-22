// hooks/useOfflineSync.ts
import { useState, useEffect, useRef } from 'react';
import { OfflineSyncManager, SyncState } from '@/lib/offline-sync-manager';

export function useOfflineSync(manager: OfflineSyncManager) {
  const [state, setState] = useState<SyncState>('idle');
  const [pending, setPending] = useState(0);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const unsub = manager.subscribe((s, count) => {
      setState(s);
      setPending(count);
    });
    return unsub;
  }, [manager]);

  const startSync = async (simulateSuccess = true) => {
    if (stopRef.current) stopRef.current();
    stopRef.current = await manager.startPolling(simulateSuccess);
  };

  const stopSync = () => {
    stopRef.current?.();
    stopRef.current = null;
  };

  return { state, pending, startSync, stopSync };
}