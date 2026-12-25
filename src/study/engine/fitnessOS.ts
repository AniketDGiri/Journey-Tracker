import type { AppState, DayKey } from '../domain/types';
import { FITNESS_GOALS, FITNESS_WEEKS, emptyFitnessOS, type FitnessDayEntry, type FitnessGoal, type FitnessOSState, type FitnessProfile } from '../domain/fitnessOS';
import { isCardioOnly } from '../domain/fitness';
import { addDays, daysBetween, diffDays, endOfMonth, isDayKey, startOfMonth } from '../lib/date';
import { ActionError, type Ctx } from './actions';
import { dayTotals, logWeight } from './nutrition';

/**
 * FitnessOS, the coach's workbook, worked out from app data. Every formula mirrors one on the
 * Progress or Daily log sheet (cell named in the comment) so the numbers match the sheet.
 */

export const fitnessOSOf = (state: AppState): FitnessOSState => state.fitnessOS ?? emptyFitnessOS();

const withOS = (state: AppState, fn: (f: FitnessOSState) => FitnessOSState): AppState => ({ ...state, fitnessOS: fn(fitnessOSOf(state)) });

/** Day 1 of Week 1: the chosen start date, else the first day anything was logged, else today. */
export function startDateOf(state: AppState, today: DayKey): DayKey {
  const f = fitnessOSOf(state);
  if (f.profile.startDate) return f.profile.startDate;
  const firsts = [state.nutrition.weights[0]?.date, ...state.fitness.logs.map((l) => l.date), ...Object.keys(f.days)].filter((d): d is DayKey => !!d && isDayKey(d));
  return firsts.length ? firsts.reduce((a, b) => (a < b ? a : b)) : today;
}

/** 0-based week of `day` from the start (Progress!A2: INT((TODAY()-start)/7)). */
export const weekOf = (start: DayKey, day: DayKey) => Math.floor(diffDays(start, day) / 7);

export interface DayRow {
  date: DayKey;
  weight?: number;
  cal?: number;
  /** True when calories/protein come from the meal log rather than a typed number. */
  calFromMeals: boolean;
  protein?: number;
  proteinFromMeals: boolean;
  steps?: number;
  sleepH?: number;
  /** Ticked: by hand or by a logged strength workout. */
  workout: boolean;
  /** A strength workout is logged that day (the tick can't be cleared here). */
  workoutLogged: boolean;
  notes: string;
  future: boolean;
}

export function dayRow(state: AppState, date: DayKey, today: DayKey): DayRow {
  const e: FitnessDayEntry | undefined = fitnessOSOf(state).days[date];
  const t = dayTotals(state, date);
  const workoutLogged = state.fitness.logs.some((l) => l.date === date && !isCardioOnly(l));
  return {
    date,
    weight: state.nutrition.weights.find((w) => w.date === date)?.kg,
    cal: e?.cal ?? (t.logged ? t.cal : undefined),
    calFromMeals: e?.cal === undefined && t.logged,
    protein: e?.protein ?? (t.logged ? t.protein : undefined),
    proteinFromMeals: e?.protein === undefined && t.logged,
    steps: e?.steps,
    sleepH: e?.sleepH,
    workout: workoutLogged || !!e?.workout,
    workoutLogged,
    notes: e?.notes ?? '',
    future: date > today,
  };
}

const avg = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};

export interface WeekRow {
  /** 0-based. */
  index: number;
  start: DayKey;
  end: DayKey;
  days: DayRow[];
  /** "Week average" row (Daily log B12:F12): mean of the days that have a value. */
  weight?: number;
  cal?: number;
  protein?: number;
  steps?: number;
  sleepH?: number;
  workouts: number;
  /** Anything logged this week (Daily log G12 shows x/7 only then). */
  any: boolean;
  /** Latest waist entry inside the week, and the day it's saved under. */
  upper?: number;
  lower?: number;
  waistKey?: DayKey;
}

export function weekRow(state: AppState, start: DayKey, index: number, today: DayKey): WeekRow {
  const a = addDays(start, index * 7);
  const b = addDays(a, 6);
  const days = Array.from({ length: 7 }, (_, i) => dayRow(state, addDays(a, i), today));
  const waist = Object.entries(fitnessOSOf(state).waist)
    .filter(([d]) => d >= a && d <= b)
    .sort(([x], [y]) => x.localeCompare(y));
  const latest = (k: 'upper' | 'lower') => [...waist].reverse().find(([, w]) => w[k] !== undefined)?.[1][k];
  return {
    index,
    start: a,
    end: b,
    days,
    weight: avg(days.map((d) => d.weight)),
    cal: avg(days.map((d) => d.cal)),
    protein: avg(days.map((d) => d.protein)),
    steps: avg(days.map((d) => d.steps)),
    sleepH: avg(days.map((d) => d.sleepH)),
    workouts: days.filter((d) => d.workout).length,
    any: days.some((d) => d.weight !== undefined || d.cal !== undefined || d.protein !== undefined || d.steps !== undefined || d.sleepH !== undefined || d.workout || !!d.notes),
    upper: latest('upper'),
    lower: latest('lower'),
    waistKey: waist.length ? waist[waist.length - 1][0] : undefined,
  };
}

/** All weeks: the workbook's 52, or up to the current week if that's later. */
export function weekRows(state: AppState, today: DayKey): WeekRow[] {
  const start = startDateOf(state, today);
  const n = Math.max(FITNESS_WEEKS, weekOf(start, today) + 1);
  return Array.from({ length: n }, (_, i) => weekRow(state, start, i, today));
}

export interface Targets {
  cal: number;
  protein: number;
  steps?: number;
  sleepH?: number;
  trainingDays: number;
}

export function targetsOf(state: AppState): Targets {
  const f = fitnessOSOf(state);
  return {
    cal: state.nutrition.calorieBudget,
    protein: state.nutrition.proteinGoal,
    steps: f.targets.steps,
    sleepH: f.targets.sleepH,
    trainingDays: state.lifePlan?.fitness?.sessionsPerWeek ?? 5,
  };
}

export interface WaistProgress {
  start?: number;
  now?: number;
  /** Progress!I16: "↓ 1.0 in" when now ≤ start. */
  change?: string;
}

export interface Progress {
  name: string;
  start: DayKey;
  /** 1-based, from today; 0 before the start date. */
  day: number;
  week: number;
  goal: FitnessGoal;
  startWeight?: number;
  /** True when the start weight is the first weigh-in rather than one typed in Setup. */
  startWeightGuessed: boolean;
  /** Latest weekly average (Progress!B16). */
  nowWeight?: number;
  /** Progress!D15 / D16 / M15. */
  changeLabel: string;
  changeText: string;
  good?: boolean;
  /** Progress!M16: the last week went the wrong way, the one before didn't. */
  offWeek: boolean;
  upper: WaistProgress;
  lower: WaistProgress;
}

const fmt1 = (n: number) => n.toFixed(1);

function waistProgress(start: number | undefined, weeks: WeekRow[], k: 'upper' | 'lower'): WaistProgress {
  const now = [...weeks].reverse().find((w) => w[k] !== undefined)?.[k];
  const change = start !== undefined && now !== undefined ? `${now <= start ? '↓' : '↑'} ${fmt1(Math.abs(now - start))} in` : undefined;
  return { start, now, change };
}

export function progressOf(state: AppState, today: DayKey, weeks = weekRows(state, today)): Progress {
  const f = fitnessOSOf(state);
  const start = startDateOf(state, today);
  const d = diffDays(start, today);
  const typed = f.profile.startWeightKg;
  const startWeight = typed ?? state.nutrition.weights[0]?.kg;
  const avgs = weeks.map((w) => w.weight).filter((x): x is number => x !== undefined);
  const n = avgs.length;
  const [now, prev, prev2] = [avgs[n - 1], avgs[n - 2], avgs[n - 3]];
  const goal = f.profile.goal;
  let changeLabel = 'LOST SO FAR';
  let changeText = '—';
  let good: boolean | undefined;
  let offWeek = false;
  if (startWeight !== undefined && now !== undefined) {
    const diff = Math.abs(now - startWeight);
    if (goal === 'build') {
      changeLabel = now >= startWeight ? 'GAINED SO FAR' : 'DOWN SO FAR';
      changeText = `${now >= startWeight ? '+' : '−'}${fmt1(diff)} kg`;
      good = now >= startWeight;
    } else if (goal === 'maintain') {
      changeLabel = 'CHANGE FROM START';
      changeText = `${now >= startWeight ? '+' : '−'}${fmt1(diff)} kg`;
      good = diff <= 1;
    } else {
      changeLabel = now <= startWeight ? 'LOST SO FAR' : 'UP SO FAR';
      changeText = `${now <= startWeight ? '' : '+'}${fmt1(diff)} kg`;
      good = now <= startWeight;
    }
    if (n >= 2) {
      if (goal === 'lose') offWeek = now > prev && !(n >= 3 && prev > prev2);
      else if (goal === 'build') offWeek = now < prev && !(n >= 3 && prev < prev2);
      else offWeek = Math.abs(now - startWeight) > 1 && Math.abs(prev - startWeight) <= 1;
    }
  }
  return {
    name: f.profile.firstName,
    start,
    day: d >= 0 ? d + 1 : 0,
    week: d >= 0 ? Math.floor(d / 7) + 1 : 0,
    goal,
    startWeight,
    startWeightGuessed: typed === undefined && startWeight !== undefined,
    nowWeight: now,
    changeLabel,
    changeText,
    good,
    offWeek,
    upper: waistProgress(f.profile.startUpperWaistIn, weeks, 'upper'),
    lower: waistProgress(f.profile.startLowerWaistIn, weeks, 'lower'),
  };
}

// ── Dashboard: a week by day, a month by week ───────────────────────────

/** One bar of the dashboard: a day (week view) or the part of a workbook week inside a month (month view). */
export interface Bucket {
  short: string;
  long: string;
  days: DayRow[];
  weight?: number;
  cal?: number;
  protein?: number;
  steps?: number;
  sleepH?: number;
  /** Days with a workout. */
  workouts: number;
  current: boolean;
}

export function bucketOf(days: DayRow[], short: string, long: string, current: boolean): Bucket {
  return {
    short,
    long,
    days,
    weight: avg(days.map((d) => d.weight)),
    cal: avg(days.map((d) => d.cal)),
    protein: avg(days.map((d) => d.protein)),
    steps: avg(days.map((d) => d.steps)),
    sleepH: avg(days.map((d) => d.sleepH)),
    workouts: days.filter((d) => d.workout).length,
    current,
  };
}

const sd = (d: DayKey) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** The days of a calendar month (YYYY-MM-DD of any day in it), grouped by workbook week. */
export function monthBuckets(state: AppState, monthDay: DayKey, today: DayKey): Bucket[] {
  const start = startDateOf(state, today);
  // Days before Day 1 aren't part of the plan, so they're left out.
  const days = daysBetween(startOfMonth(monthDay), endOfMonth(monthDay)).filter((d) => d >= start);
  const groups = new Map<number, DayKey[]>();
  for (const d of days) {
    const w = weekOf(start, d);
    groups.set(w, [...(groups.get(w) ?? []), d]);
  }
  const cur = weekOf(start, today);
  return [...groups.entries()].map(([w, ds]) => {
    return bucketOf(ds.map((d) => dayRow(state, d, today)), `W${w + 1}`, `Week ${w + 1} · ${sd(ds[0])}–${sd(ds[ds.length - 1])}`, w === cur);
  });
}

export interface PeriodStats {
  /** Days so far in the period (future days don't count). */
  days: number;
  /** Days with anything logged. */
  logged: number;
  /** Days that met each target, out of the days that logged it. */
  cal: [number, number];
  protein: [number, number];
  steps: [number, number];
  sleep: [number, number];
  workouts: number;
  /** Weight change across the period: last weigh-in minus the first. */
  weightChange?: number;
}

export function periodStats(days: DayRow[], t: Targets): PeriodStats {
  const past = days.filter((d) => !d.future);
  const hit = (pick: (d: DayRow) => number | undefined, ok: (v: number) => boolean): [number, number] => {
    const v = past.map(pick).filter((x): x is number => x !== undefined);
    return [v.filter(ok).length, v.length];
  };
  const ws = past.map((d) => d.weight).filter((x): x is number => x !== undefined);
  return {
    days: past.length,
    logged: past.filter((d) => d.weight !== undefined || d.cal !== undefined || d.protein !== undefined || d.steps !== undefined || d.sleepH !== undefined || d.workout).length,
    cal: hit((d) => d.cal, (v) => v <= t.cal),
    protein: hit((d) => d.protein, (v) => v >= t.protein),
    steps: hit((d) => d.steps, (v) => t.steps === undefined || v >= t.steps),
    sleep: hit((d) => d.sleepH, (v) => t.sleepH === undefined || v >= t.sleepH),
    workouts: past.filter((d) => d.workout).length,
    weightChange: ws.length >= 2 ? Math.round((ws[ws.length - 1] - ws[0]) * 10) / 10 : undefined,
  };
}

export const goalLabel = (g: FitnessGoal) => FITNESS_GOALS.find((x) => x.id === g)?.label ?? g;

// ── Actions ──────────────────────────────────────────────────────────────

const inRange = (v: number | undefined, lo: number, hi: number) => v === undefined || (Number.isFinite(v) && v >= lo && v <= hi);

export type ProfilePatch = { [K in keyof FitnessProfile]?: FitnessProfile[K] | null };

export function setFitnessProfile(state: AppState, patch: ProfilePatch): AppState {
  const f = fitnessOSOf(state);
  const next: FitnessProfile = { ...f.profile };
  for (const [k, v] of Object.entries(patch) as [keyof FitnessProfile, unknown][]) {
    if (v === null || v === '' || v === undefined) {
      if (k !== 'firstName' && k !== 'goal') delete next[k];
      else if (k === 'firstName') next.firstName = '';
      continue;
    }
    (next as unknown as Record<string, unknown>)[k] = v;
  }
  next.firstName = next.firstName.trim().slice(0, 60);
  if (next.startDate !== undefined && !isDayKey(next.startDate)) throw new ActionError('Pick a start date.');
  if (!FITNESS_GOALS.some((g) => g.id === next.goal)) throw new ActionError('Pick a goal.');
  if (!inRange(next.startWeightKg, 25, 300)) throw new ActionError('Enter a weight between 25 and 300 kg.');
  if (!inRange(next.startUpperWaistIn, 10, 90) || !inRange(next.startLowerWaistIn, 10, 90)) throw new ActionError('Waist should be between 10 and 90 inches.');
  for (const k of ['startWeightKg', 'startUpperWaistIn', 'startLowerWaistIn'] as const) if (next[k] !== undefined) next[k] = Math.round(next[k]! * 10) / 10;
  return withOS(state, (o) => ({ ...o, profile: next }));
}

export function setFitnessOSTargets(state: AppState, patch: { steps?: number | null; sleepH?: number | null }): AppState {
  const f = fitnessOSOf(state);
  const targets = { ...f.targets };
  if (patch.steps !== undefined) {
    if (patch.steps === null) delete targets.steps;
    else if (!inRange(patch.steps, 0, 100000)) throw new ActionError('Steps should be between 0 and 100,000.');
    else targets.steps = Math.round(patch.steps);
  }
  if (patch.sleepH !== undefined) {
    if (patch.sleepH === null) delete targets.sleepH;
    else if (!inRange(patch.sleepH, 0, 24)) throw new ActionError('Sleep should be between 0 and 24 hours.');
    else targets.sleepH = Math.round(patch.sleepH * 10) / 10;
  }
  return withOS(state, (o) => ({ ...o, targets }));
}

export type DayPatch = { cal?: number | null; protein?: number | null; steps?: number | null; sleepH?: number | null; workout?: boolean; notes?: string };

const DAY_LIMITS = { cal: [0, 10000, 'Calories should be between 0 and 10,000.'], protein: [0, 1000, 'Protein should be between 0 and 1,000 g.'], steps: [0, 200000, 'Steps should be between 0 and 200,000.'], sleepH: [0, 24, 'Sleep should be between 0 and 24 hours.'] } as const;

/** One Daily log cell. `null` clears a number; a day in the future can't be logged. */
export function setDayEntry(state: AppState, date: DayKey, patch: DayPatch, ctx: Ctx): AppState {
  if (!isDayKey(date)) throw new ActionError('Pick the day.');
  if (date > ctx.today) throw new ActionError('You can’t log a future day.');
  const f = fitnessOSOf(state);
  const e: FitnessDayEntry = { ...(f.days[date] ?? { at: ctx.now }) };
  for (const k of ['cal', 'protein', 'steps', 'sleepH'] as const) {
    const v = patch[k];
    if (v === undefined) continue;
    if (v === null) {
      delete e[k];
      continue;
    }
    const [lo, hi, msg] = DAY_LIMITS[k];
    if (!inRange(v, lo, hi)) throw new ActionError(msg);
    e[k] = k === 'sleepH' ? Math.round(v * 10) / 10 : Math.round(v);
  }
  if (patch.workout !== undefined) {
    if (patch.workout) e.workout = true;
    else delete e.workout;
  }
  if (patch.notes !== undefined) {
    const t = patch.notes.slice(0, 500);
    if (t.trim()) e.notes = t;
    else delete e.notes;
  }
  e.at = ctx.now;
  return withOS(state, (o) => ({ ...o, days: { ...o.days, [date]: e } }));
}

/** Daily log weight: the same weigh-ins the rest of the app reads. `null` removes that day's weigh-in. */
export function setDayWeight(state: AppState, date: DayKey, kg: number | null, ctx: Ctx): AppState {
  if (kg !== null) return logWeight(state, date, kg, ctx);
  if (date > ctx.today) throw new ActionError('You can’t log a future day.');
  return { ...state, nutrition: { ...state.nutrition, weights: state.nutrition.weights.filter((w) => w.date !== date) } };
}

/** Weekly summary waist cell. Saved on the week's existing entry, else under the week's first day. */
export function setWeekWaist(state: AppState, week: Pick<WeekRow, 'start' | 'waistKey'>, patch: { upper?: number | null; lower?: number | null }, ctx: Ctx): AppState {
  if (week.start > ctx.today) throw new ActionError('That week hasn’t started yet.');
  for (const v of [patch.upper, patch.lower]) if (v !== undefined && v !== null && !inRange(v, 10, 90)) throw new ActionError('Waist should be between 10 and 90 inches.');
  const key = week.waistKey ?? week.start;
  return withOS(state, (o) => {
    const cur = { ...(o.waist[key] ?? { at: ctx.now }) };
    for (const k of ['upper', 'lower'] as const) {
      const v = patch[k];
      if (v === undefined) continue;
      if (v === null) delete cur[k];
      else cur[k] = Math.round(v * 10) / 10;
    }
    cur.at = ctx.now;
    const waist = { ...o.waist };
    if (cur.upper === undefined && cur.lower === undefined) delete waist[key];
    else waist[key] = cur;
    return { ...o, waist };
  });
}
