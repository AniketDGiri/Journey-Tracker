import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, CalendarSync as SyncIcon } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { useStore } from '../store/AppStore';
import { Button } from './ui';
import { CalendarError, calendarConnected, connectCalendar, dayEvents, syncDay } from '../lib/googleCalendar';

/** Days synced in this session: their later edits are pushed to Google Calendar on their own. */
const live = new Set<DayKey>();

/**
 * Sends the day's time blocks to Google Calendar, which then sends a reminder as each block starts.
 * Once a day is synced, changes to its blocks follow while Calendar access lasts (an hour).
 */
export function CalendarSync({ day }: { day: DayKey }) {
  const { state, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [synced, setSynced] = useState(live.has(day));
  const signature = useMemo(() => JSON.stringify([...dayEvents(state, day)]), [state, day]);
  const last = useRef<string | null>(null);

  useEffect(() => {
    setSynced(live.has(day));
    last.current = null;
  }, [day]);

  const report = (e: unknown) => {
    const err = e as CalendarError & { code?: string };
    if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
    if (err.code === 'auth/user-mismatch') return toast({ tone: 'error', title: 'Pick the Google account you signed in with.' });
    if (err.reconnect) {
      live.delete(day);
      setSynced(false);
    }
    toast({ tone: 'error', title: 'Google Calendar', detail: err.message });
  };

  const run = async (quiet: boolean) => {
    setBusy(true);
    try {
      const { events, removed } = await syncDay(state, day);
      last.current = signature;
      live.add(day);
      setSynced(true);
      if (!quiet)
        toast({
          tone: 'success',
          title: events ? `${events} block${events === 1 ? '' : 's'} in Google Calendar` : 'No blocks to send',
          detail: `${removed ? `${removed} old event${removed === 1 ? '' : 's'} removed. ` : ''}Edits to this day now follow on their own for the next hour.`,
        });
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  };

  // Keep a synced day in step: push changes a moment after editing stops.
  useEffect(() => {
    if (!synced || busy || last.current === signature || !calendarConnected()) return;
    const t = setTimeout(() => run(true), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, synced, busy]);

  const click = async () => {
    if (!calendarConnected()) {
      // The popup must open straight from the click, before anything is awaited.
      try {
        await connectCalendar();
      } catch (e) {
        return report(e);
      }
    }
    await run(false);
  };

  return (
    <Button
      size="sm"
      variant={synced ? 'ghost' : 'secondary'}
      loading={busy}
      onClick={click}
      title="Add this day’s blocks to your Google Calendar with a reminder at each block (listing its tasks). Re-sync replaces what was sent before."
    >
      {!busy && (synced ? <CalendarCheck size={13} aria-hidden="true" /> : <SyncIcon size={13} aria-hidden="true" />)}
      {synced ? 'Synced · resync' : 'Sync to Google Calendar'}
    </Button>
  );
}
