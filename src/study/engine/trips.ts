import type { AppState, DayKey } from '../domain/types';
import { TRIP_TEMPLATE, type Trip, type TripTask, type TripTaskKind } from '../domain/lifePlan';
import { addDays, diffDays, isDayKey } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';
import { lifePlanOf } from './lifePlan';
import { moneyOf, travelSpent } from './money';

/**
 * Trips as projects: a preparation timeline counted back from departure, bookings with what they
 * cost, an itinerary, and the budget against what was actually spent.
 */

const withTrips = (state: AppState, fn: (t: Trip[]) => Trip[]): AppState => {
  const p = lifePlanOf(state);
  return { ...state, lifePlan: { ...p, trips: fn(p.trips) } };
};
const clip = (s: string, n: number) => s.trim().slice(0, n);

export interface TripInput {
  name: string;
  destination: string;
  start: DayKey;
  end: DayKey;
  travellers: number;
  budget: number;
  notes: string;
}

function check(input: TripInput): TripInput {
  const name = clip(input.name, 120);
  if (!name) throw new ActionError('Name the trip.');
  if (!isDayKey(input.start) || !isDayKey(input.end)) throw new ActionError('Pick the travel dates.');
  if (input.end < input.start) throw new ActionError('The trip ends before it starts.');
  if (!Number.isFinite(input.budget) || input.budget < 0) throw new ActionError('Enter a budget of zero or more.');
  return { ...input, name, destination: clip(input.destination, 120), notes: clip(input.notes, 2000), travellers: Math.max(1, Math.round(input.travellers || 1)), budget: Math.round(input.budget) };
}

/**
 * A new trip, with the standard preparation timeline. Steps whose time has already passed (a trip
 * added late) are due today, so it's plain how much needs doing now.
 */
export function addTrip(state: AppState, input: TripInput, ctx: Ctx, withTimeline = true): { state: AppState; id: string } {
  const c = check(input);
  const tasks: TripTask[] = withTimeline ? TRIP_TEMPLATE.map((t) => ({ id: uid('tt'), title: t.title, kind: t.kind, due: addDays(c.start, -t.before) })) : [];
  for (const t of tasks) if (t.due < ctx.today) t.due = ctx.today < c.start ? ctx.today : c.start;
  const trip: Trip = { id: uid('trip'), ...c, tasks, itinerary: [], createdAt: ctx.now, updatedAt: ctx.now };
  return { state: withTrips(state, (list) => [...list, trip]), id: trip.id };
}

export function updateTrip(state: AppState, id: string, input: TripInput, ctx: Ctx): AppState {
  const c = check(input);
  if (!lifePlanOf(state).trips.some((t) => t.id === id)) throw new ActionError('That trip no longer exists.');
  return withTrips(state, (list) => list.map((t) => (t.id === id ? { ...t, ...c, updatedAt: ctx.now } : t)));
}

export function setTripCancelled(state: AppState, id: string, cancelled: boolean, ctx: Ctx): AppState {
  return withTrips(state, (list) =>
    list.map((t) => {
      if (t.id !== id) return t;
      const { cancelled: _c, ...rest } = t;
      return cancelled ? { ...rest, cancelled: true, updatedAt: ctx.now } : { ...rest, updatedAt: ctx.now };
    }),
  );
}

export function deleteTrip(state: AppState, id: string): AppState {
  return withTrips(state, (list) => list.filter((t) => t.id !== id));
}

function editTrip(state: AppState, id: string, ctx: Ctx, fn: (t: Trip) => Trip): AppState {
  if (!lifePlanOf(state).trips.some((t) => t.id === id)) throw new ActionError('That trip no longer exists.');
  return withTrips(state, (list) => list.map((t) => (t.id === id ? { ...fn(t), updatedAt: ctx.now } : t)));
}

export interface TripTaskInput {
  title: string;
  due: DayKey;
  kind: TripTaskKind;
  cost?: number;
  ref?: string;
}

function cleanTask(input: TripTaskInput): Omit<TripTask, 'id'> {
  const title = clip(input.title, 200);
  if (!title) throw new ActionError('Name the task.');
  if (!isDayKey(input.due)) throw new ActionError('Pick when it’s due.');
  const cost = input.cost !== undefined && Number.isFinite(input.cost) && input.cost > 0 ? Math.round(input.cost) : undefined;
  const ref = input.ref ? clip(input.ref, 200) : '';
  return { title, due: input.due, kind: input.kind, ...(cost ? { cost } : {}), ...(ref ? { ref } : {}) };
}

export function addTripTask(state: AppState, tripId: string, input: TripTaskInput, ctx: Ctx): AppState {
  const t: TripTask = { id: uid('tt'), ...cleanTask(input) };
  return editTrip(state, tripId, ctx, (trip) => ({ ...trip, tasks: [...trip.tasks, t] }));
}

export function updateTripTask(state: AppState, tripId: string, taskId: string, input: TripTaskInput, ctx: Ctx): AppState {
  return editTrip(state, tripId, ctx, (trip) => ({ ...trip, tasks: trip.tasks.map((x) => (x.id === taskId ? { id: x.id, ...cleanTask(input), ...(x.doneAt ? { doneAt: x.doneAt } : {}) } : x)) }));
}

export function setTripTaskDone(state: AppState, tripId: string, taskId: string, done: boolean, ctx: Ctx): AppState {
  return editTrip(state, tripId, ctx, (trip) => ({
    ...trip,
    tasks: trip.tasks.map((x) => {
      if (x.id !== taskId) return x;
      const { doneAt: _d, ...rest } = x;
      return done ? { ...rest, doneAt: ctx.today } : rest;
    }),
  }));
}

export function deleteTripTask(state: AppState, tripId: string, taskId: string, ctx: Ctx): AppState {
  return editTrip(state, tripId, ctx, (trip) => ({ ...trip, tasks: trip.tasks.filter((x) => x.id !== taskId) }));
}

export function addItinerary(state: AppState, tripId: string, day: DayKey, text: string, ctx: Ctx): AppState {
  const t = clip(text, 500);
  if (!t) throw new ActionError('Write what happens that day.');
  if (!isDayKey(day)) throw new ActionError('Pick the day.');
  return editTrip(state, tripId, ctx, (trip) => ({ ...trip, itinerary: [...trip.itinerary, { id: uid('it'), day, text: t }].sort((a, b) => a.day.localeCompare(b.day)) }));
}

export function deleteItinerary(state: AppState, tripId: string, itemId: string, ctx: Ctx): AppState {
  return editTrip(state, tripId, ctx, (trip) => ({ ...trip, itinerary: trip.itinerary.filter((x) => x.id !== itemId) }));
}

// ── Reading ──────────────────────────────────────────────────────────────

export type TripStatus = 'idea' | 'planning' | 'booked' | 'ongoing' | 'done' | 'cancelled';

export const TRIP_STATUS: Record<TripStatus, { label: string; text: string; hex: string }> = {
  idea: { label: 'Idea', text: 'text-ink-muted', hex: '#64748b' },
  planning: { label: 'Planning', text: 'text-arc-soft', hex: '#3b82f6' },
  booked: { label: 'Booked', text: 'text-jade', hex: '#10b981' },
  ongoing: { label: 'Travelling', text: 'text-violet-soft', hex: '#8b5cf6' },
  done: { label: 'Done', text: 'text-ink-muted', hex: '#475569' },
  cancelled: { label: 'Cancelled', text: 'text-ink-faint', hex: '#475569' },
};

export interface TripView {
  trip: Trip;
  status: TripStatus;
  daysToGo: number;
  tasksDone: number;
  /** Preparation tasks whose due day has passed, not done. */
  overdue: TripTask[];
  next?: TripTask;
  /** Share of tasks done that should be done by now (1 = on track). */
  readiness: number;
  /** Bookings (with a cost) + Travel & trips spending in Money during the trip. */
  spent: number;
  bookedCost: number;
  /** When preparation started (first task done), how long before departure. */
  startedDaysBefore?: number;
  /** Whether preparation is behind. */
  behind: boolean;
}

export function tripView(state: AppState, trip: Trip, today: DayKey): TripView {
  const tasks = [...trip.tasks].sort((a, b) => a.due.localeCompare(b.due));
  const done = tasks.filter((t) => t.doneAt);
  const overdue = tasks.filter((t) => !t.doneAt && t.due < today);
  const bookings = tasks.filter((t) => t.kind === 'booking');
  const dueByNow = tasks.filter((t) => t.due <= today);
  const readiness = dueByNow.length ? dueByNow.filter((t) => t.doneAt).length / dueByNow.length : 1;
  const bookedCost = tasks.reduce((n, t) => n + (t.doneAt && t.cost ? t.cost : 0), 0);
  const spent = bookedCost + travelSpent(moneyOf(state), trip.start, trip.end);
  const firstDone = done.map((t) => t.doneAt!).sort()[0];
  let status: TripStatus;
  if (trip.cancelled) status = 'cancelled';
  else if (trip.end < today) status = 'done';
  else if (trip.start <= today) status = 'ongoing';
  else if (bookings.length && bookings.every((b) => b.doneAt)) status = 'booked';
  else if (done.length) status = 'planning';
  else status = 'idea';
  return {
    trip,
    status,
    daysToGo: diffDays(today, trip.start),
    tasksDone: done.length,
    overdue,
    next: tasks.find((t) => !t.doneAt),
    readiness,
    spent,
    bookedCost,
    ...(firstDone ? { startedDaysBefore: diffDays(firstDone, trip.start) } : {}),
    behind: status !== 'done' && status !== 'cancelled' && overdue.length > 0,
  };
}

export const tripsOf = (state: AppState, today: DayKey) =>
  lifePlanOf(state)
    .trips.map((t) => tripView(state, t, today))
    .sort((a, b) => a.trip.start.localeCompare(b.trip.start));

/** The next trip not yet done or cancelled. */
export const nextTrip = (state: AppState, today: DayKey) => tripsOf(state, today).find((v) => v.status !== 'done' && v.status !== 'cancelled');
