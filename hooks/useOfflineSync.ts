// hooks/useOfflineSync.ts
import { useState, useEffect, useRef } from 'react';

// The sync manager module (lib/offline-sync-manager) is not part of this repository, so the
// hook declares the contract it needs. Any manager with this shape can be passed in.
export type SyncState = 'idle' | (string & {});
export type OfflineSyncManager = {
  subscribe: (listener: (state: SyncState, pendingCount: number) => void) => () => void;
  startPolling: (simulateSuccess?: boolean) => Promise<() => void>;
};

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