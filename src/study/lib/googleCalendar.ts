import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { auth } from '../../firebase';
import type { AppState, DayKey } from '../domain/types';
import { categoryOf } from '../domain/productivity';
import { clockTime } from '../domain/todos';
import { dayBlocks } from '../engine/productivity';
import { tasksIn } from '../engine/timeline';
import { taskStart } from '../engine/todos';

/**
 * Pushes a day's time blocks (Planner → Day → Time blocks) to the signed-in user's primary Google
 * Calendar, so Google sends the reminders. One event per block with text; the tasks on the clock
 * inside a block go in its description.
 *
 * Nothing is stored in the app: an event's id is derived from the day and the block id, and every
 * event is tagged with its day, so a re-sync updates, adds and deletes to match the day exactly.
 */

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
/** Minutes before a block starts that Google pops a reminder. */
export const REMINDER_MINUTES = [5, 0];
const TOKEN_KEY = 'ascend.gcal.token';

let token: { value: string; until: number } | null = (() => {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null');
    return t && t.until > Date.now() ? t : null;
  } catch {
    return null;
  }
})();

export const calendarConnected = () => !!token && token.until > Date.now();

function forget() {
  token = null;
  sessionStorage.removeItem(TOKEN_KEY);
}

/** Asks Google for Calendar access with a popup. Call it straight from a click, or the popup is blocked. */
export async function connectCalendar(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in first.');
  const provider = new GoogleAuthProvider();
  provider.addScope(SCOPE);
  provider.setCustomParameters({ login_hint: user.email ?? '' });
  const result = await reauthenticateWithPopup(user, provider);
  const value = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!value) throw new Error('Google did not grant Calendar access.');
  // Google's tokens last an hour; stop using it a little before then.
  token = { value, until: Date.now() + 55 * 60_000 };
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
}

export class CalendarError extends Error {
  constructor(message: string, readonly reconnect = false) {
    super(message);
  }
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!calendarConnected()) throw new CalendarError('Connect Google Calendar again (access lasts an hour).', true);
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token!.value}`, 'Content-Type': 'application/json', ...init.headers } });
  if (res.status === 401) {
    forget();
    throw new CalendarError('Google Calendar access expired. Connect again.', true);
  }
  if (res.status === 403) {
    const body = await res.text();
    if (/accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(body))
      throw new CalendarError('Google Calendar API is not enabled for this Firebase project. Enable it in Google Cloud console → APIs & Services.');
    if (/insufficient/i.test(body)) {
      forget();
      throw new CalendarError('Calendar permission was not granted. Connect again and allow access.', true);
    }
    throw new CalendarError(`Google Calendar refused the request (403).`);
  }
  return res;
}

// Event ids may use only a–v and 0–9: hex is a safe subset.
const hex = (s: string) => Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');
const eventId = (day: DayKey, blockId: string) => `jt${hex(`${day}|${blockId}`)}`;

const pad = (n: number) => String(n).padStart(2, '0');
function nextDay(day: DayKey): DayKey {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}
/** Local wall-clock time for minutes from the day's midnight (24:00 is the next day's 00:00). */
const at = (day: DayKey, min: number) => (min >= 24 * 60 ? `${nextDay(day)}T00:00:00` : `${day}T${pad(Math.floor(min / 60))}:${pad(min % 60)}:00`);

/** The events the day should have in Google Calendar, by event id. */
export function dayEvents(state: AppState, day: DayKey) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const out = new Map<string, object>();
  for (const b of dayBlocks(state, day)) {
    const text = b.text.trim();
    if (!text) continue;
    const tasks = tasksIn(state, day, b);
    const lines = [
      `${categoryOf(b.cat).label} · ${clockTime(b.start)}–${clockTime(b.end)}`,
      ...(tasks.length
        ? ['', 'Tasks:', ...tasks.map((t) => `${t.done ? '☑' : '☐'} ${clockTime(taskStart(state, t.id) ?? b.start)}  ${t.title}${t.min ? ` (${t.min} min)` : ''}`)]
        : []),
      '',
      'From your Journey Tracker planner. Edits made here are replaced on the next sync.',
    ];
    out.set(eventId(day, b.id), {
      summary: `${b.done ? '✓ ' : ''}${text}${tasks.length ? ` · ${tasks.filter((t) => !t.done).map((t) => t.title).join(', ') || 'all done'}` : ''}`.slice(0, 250),
      description: lines.join('\n'),
      start: { dateTime: at(day, b.start), timeZone },
      end: { dateTime: at(day, b.end), timeZone },
      status: 'confirmed',
      transparency: b.cat === 'break' || b.cat === 'buffer' ? 'transparent' : 'opaque',
      reminders: { useDefault: false, overrides: REMINDER_MINUTES.map((minutes) => ({ method: 'popup', minutes })) },
      extendedProperties: { private: { journeyTracker: '1', jtDay: day } },
    });
  }
  return out;
}

/** Makes the day in Google Calendar match the day's blocks. Returns how many events it holds now. */
export async function syncDay(state: AppState, day: DayKey): Promise<{ events: number; removed: number }> {
  const want = dayEvents(state, day);
  for (const [id, body] of want) {
    // Update first: it also brings back an event deleted earlier (its id stays taken).
    let res = await call(`${API}/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    if (res.status === 404) res = await call(API, { method: 'POST', body: JSON.stringify({ ...body, id }) });
    if (!res.ok) throw new CalendarError(`Could not save a block to Google Calendar (${res.status}).`);
  }
  // Blocks removed or emptied since the last sync.
  let removed = 0;
  const list = await call(`${API}?${new URLSearchParams({ privateExtendedProperty: `jtDay=${day}`, maxResults: '250' })}`);
  if (!list.ok) throw new CalendarError(`Could not read Google Calendar (${list.status}).`);
  const { items = [] } = (await list.json()) as { items?: { id: string }[] };
  for (const e of items) {
    if (want.has(e.id)) continue;
    const res = await call(`${API}/${e.id}`, { method: 'DELETE' });
    if (res.ok || res.status === 410) removed++;
  }
  return { events: want.size, removed };
}
