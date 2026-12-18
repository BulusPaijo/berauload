import { useEffect, useState } from 'react';
import { csrf, setCSRF } from '../api';
import { cacheGet, cacheSet, queueDelete, queueGet, queueList, queuePut, type OfflineQueueItem, type OfflineQueueKind } from './db';

export type OfflineSnapshot = {
  online: boolean;
  syncing: boolean;
  items: OfflineQueueItem[];
  needsLogin: boolean;
  lastMessage: string;
};

const listeners = new Set<() => void>();
let snapshot: OfflineSnapshot = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  items: [],
  needsLogin: false,
  lastMessage: '',
};

let syncingLock = false;

function emit() {
  for (const fn of listeners) fn();
}

function setSnapshot(patch: Partial<OfflineSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  emit();
}

export function isOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const text = error instanceof Error ? error.message : String(error ?? '');
  return (
    text.includes('Tidak dapat menghubungi server') ||
    text.includes('Failed to fetch') ||
    text.includes('NetworkError') ||
    text.includes('Load failed')
  );
}

export async function refreshQueue(): Promise<OfflineQueueItem[]> {
  const items = await queueList();
  setSnapshot({ items });
  return items;
}

export async function enqueueOffline(input: {
  id: string;
  kind: OfflineQueueKind;
  unitId: number;
  label: string;
  path: string;
  method: 'PUT' | 'POST';
  body: Record<string, unknown>;
}): Promise<OfflineQueueItem> {
  const existing = await queueGet(input.id);
  const now = Date.now();
  const item: OfflineQueueItem = {
    ...input,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    attempts: 0,
    lastError: null,
    conflict: false,
  };
  await queuePut(item);
  await refreshQueue();
  return item;
}

export async function removeQueuedItem(id: string): Promise<void> {
  await queueDelete(id);
  await refreshQueue();
}

export async function getQueuedItem(id: string): Promise<OfflineQueueItem | null> {
  return queueGet(id);
}

async function ensureCsrfToken(): Promise<'ok' | 'unauth' | 'offline'> {
  if (csrf) return 'ok';
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (res.status === 401) return 'unauth';
    if (!res.ok) return 'offline';
    const data = await res.json();
    if (data?.csrf) setCSRF(data.csrf);
    return 'ok';
  } catch {
    return 'offline';
  }
}

export async function syncQueue(): Promise<{ synced: number; remaining: number }> {
  if (syncingLock) return { synced: 0, remaining: snapshot.items.length };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setSnapshot({ online: false });
    return { synced: 0, remaining: snapshot.items.length };
  }

  const currentItems = await queueList();
  if (!currentItems.length) {
    setSnapshot({ items: [], needsLogin: false });
    return { synced: 0, remaining: 0 };
  }

  syncingLock = true;
  setSnapshot({ syncing: true, lastMessage: '' });

  let synced = 0;
  try {
    const authState = await ensureCsrfToken();
    if (authState === 'unauth') {
      setSnapshot({ needsLogin: true, lastMessage: 'Sesi login berakhir. Login ulang untuk menyinkronkan antrean.' });
      return { synced: 0, remaining: currentItems.length };
    }
    if (authState === 'offline') {
      setSnapshot({ online: false });
      return { synced: 0, remaining: currentItems.length };
    }

    for (const item of currentItems) {
      if (item.conflict) continue;
      const headers = new Headers({ 'Content-Type': 'application/json' });
      if (item.unitId) headers.set('X-Unit-Id', String(item.unitId));
      if (csrf) headers.set('X-CSRF-Token', csrf);

      let res: Response;
      try {
        res = await fetch(item.path, {
          method: item.method,
          headers,
          body: JSON.stringify(item.body),
          credentials: 'same-origin',
        });
      } catch {
        setSnapshot({ online: false });
        break;
      }

      if (res.ok) {
        await queueDelete(item.id);
        synced += 1;
        continue;
      }

      if (res.status === 401) {
        setSnapshot({ needsLogin: true, lastMessage: 'Sesi login berakhir. Login ulang untuk melanjutkan sinkronisasi.' });
        break;
      }

      const body = await res.json().catch(() => ({}));
      const detail = body?.detail;
      const errText =
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((x: { msg?: string }) => x.msg || '').filter(Boolean).join('; ')
            : detail?.message || `HTTP ${res.status}`;

      await queuePut({
        ...item,
        attempts: item.attempts + 1,
        updatedAt: Date.now(),
        conflict: res.status === 409,
        lastError: errText || `Gagal (${res.status})`,
      });
    }

    const remainingItems = await queueList();
    setSnapshot({
      items: remainingItems,
      needsLogin: false,
      lastMessage:
        synced > 0
          ? remainingItems.length === 0
            ? `${synced} data offline berhasil disinkronkan ke server.`
            : `${synced} data tersinkron, ${remainingItems.length} masih menunggu/perlu dicek.`
          : snapshot.lastMessage,
    });
    return { synced, remaining: remainingItems.length };
  } finally {
    syncingLock = false;
    setSnapshot({ syncing: false });
  }
}

export async function clearOfflineMessage() {
  setSnapshot({ lastMessage: '' });
}

let initialized = false;
export function initOfflineEngine() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  void refreshQueue().then((items) => {
    if (navigator.onLine && items.length > 0) void syncQueue();
  });
  window.addEventListener('online', () => {
    setSnapshot({ online: true });
    void syncQueue();
  });
  window.addEventListener('offline', () => {
    setSnapshot({ online: false });
  });
}

export function useOfflineStatus(): OfflineSnapshot {
  const [state, setState] = useState<OfflineSnapshot>(snapshot);
  useEffect(() => {
    initOfflineEngine();
    const update = () => setState(snapshot);
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return state;
}

export { cacheGet, cacheSet };
