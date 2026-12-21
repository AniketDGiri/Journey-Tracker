import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore } from '../store/AppStore';
import { callSheet } from '../store/sheetInbox';
import { METHODS } from '../domain/money';
import { applySheetSync, moneyOf, pendingRows, type SheetRow } from '../engine/money';

/**
 * Keeps Money in step with its shared Google Sheet (google-sheets/MoneySheet.gs): a change made
 * here is written to the sheet a few seconds later, and the sheet (with whatever anyone else
 * added there) is read back about once a minute while the app is open. Renders nothing.
 */

/** Quiet time after a change here before it is sent, so a burst of edits is one request. */
const SEND_MS = 2500;
/** How often the sheet is read while the app is open and visible. */
const PULL_MS = 60_000;

export interface MoneySyncStatus {
  phase: 'idle' | 'syncing' | 'ok' | 'error';
  lastOk?: string;
  error?: string;
}
let status: MoneySyncStatus = { phase: 'idle' };
const listeners = new Set<() => void>();
const setStatus = (s: Partial<MoneySyncStatus>) => {
  status = { ...status, ...s };
  listeners.forEach((l) => l());
};
export const useMoneySync = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => status,
  );

let syncNow: () => void = () => {};
/** Syncs with the sheet now (the Money page's "Sync now"). */
export const syncMoneyNow = () => syncNow();

export function MoneySheetWatcher() {
  const { state, act, status: storeStatus } = useStore();
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const busy = useRef(false);
  const again = useRef(false);
  /** The lists last sent, so the sheet's dropdowns are rewritten only when they change. */
  const sentLists = useRef('');

  useEffect(() => {
    const run = async () => {
      const s = latest.current;
      const m = moneyOf(s);
      if (!m.sheet || s.mode !== 'real') return;
      if (busy.current) {
        again.current = true;
        return;
      }
      busy.current = true;
      setStatus({ phase: 'syncing' });
      try {
        const changes = pendingRows(m);
        const sent = new Map(changes.map((c) => [c.id, c.updatedAt]));
        const listsKey = JSON.stringify([m.categories, m.incomeCategories, m.people]);
        const lists = listsKey === sentLists.current ? undefined : { categories: m.categories, incomeCategories: m.incomeCategories, people: m.people, methods: METHODS };
        const { rows = [] } = await callSheet<{ rows?: SheetRow[] }>(m.sheet.url, { secret: m.sheet.secret, op: 'sync', changes, ...(lists ? { lists } : {}) });
        sentLists.current = listsKey;
        // Only while the same sheet is connected: a reply for one just disconnected is dropped.
        act((st) => (moneyOf(st).sheet?.url === m.sheet!.url ? applySheetSync(st, rows, sent) : st), { silent: true });
        setStatus({ phase: 'ok', lastOk: new Date().toISOString(), error: undefined });
      } catch (e) {
        setStatus({ phase: 'error', error: e instanceof Error ? e.message : 'Could not reach the Google Sheet.' });
      } finally {
        busy.current = false;
        if (again.current) {
          again.current = false;
          void run();
        }
      }
    };
    syncNow = () => void run();
    return () => {
      syncNow = () => {};
    };
  }, [act]);

  const m = moneyOf(state);
  const on = !!m.sheet && storeStatus === 'ready' && state.mode === 'real';
  const url = on ? m.sheet!.url : '';
  const pending = on ? m.entries.filter((e) => e.dirty).length : 0;

  // Changes made here go out shortly after.
  useEffect(() => {
    if (!url || !pending) return;
    const t = window.setTimeout(() => syncNow(), SEND_MS);
    return () => window.clearTimeout(t);
  }, [url, pending, state.money]);

  // What others add comes in about once a minute, and when the app comes back into view.
  useEffect(() => {
    if (!url) return;
    sentLists.current = '';
    const first = window.setTimeout(() => syncNow(), 1500);
    const every = window.setInterval(() => document.visibilityState === 'visible' && syncNow(), PULL_MS);
    const back = () => document.visibilityState === 'visible' && syncNow();
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
      document.removeEventListener('visibilitychange', back);
    };
  }, [url]);

  return null;
}
