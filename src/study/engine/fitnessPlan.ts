import type { AppState, DayKey } from '../domain/types';
import { defaultFitnessPlan, type FitnessPlan, type Measurement, type ScheduleSlot } from '../domain/lifePlan';
import { isCardioOnly } from '../domain/fitness';
import { addDays, isDayKey, startOfWeek } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError } from './actions';
import { lifePlanOf } from './lifePlan';

/**
 * Fitness planning on top of the workout log: your own weekly schedule and targets, and how
 * consistently they are kept. Sessions, cardio and records are read from the logged workouts
 * (Workout page), weight from the weigh-ins; nothing is entered twice.
 */

export const fitnessPlanOf = (state: AppState): FitnessPlan => lifePlanOf(state).fitness ?? defaultFitnessPlan();

const withFitness = (state: AppState, fn: (f: FitnessPlan) => FitnessPlan): AppState => {
  const p = lifePlanOf(state);
  return { ...state, lifePlan: { ...p, fitness: fn(fitnessPlanOf(state)) } };
};

/** What day `index` (0 = Monday) of the week is for. */
export function setScheduleDay(state: AppState, index: number, slot: ScheduleSlot): AppState {
  if (!Number.isInteger(index) || index < 0 || index > 6) throw new ActionError('Pick a day of the week.');
  return withFitness(state, (f) => ({ ...f, schedule: f.schedule.map((s, i) => (i === index ? slot : s)) }));
}

export function setFitnessTargets(state: AppState, patch: { sessionsPerWeek?: number; cardioMinPerWeek?: number }): AppState {
  if (patch.sessionsPerWeek !== undefined && !(Number.isInteger(patch.sessionsPerWeek) && patch.sessionsPerWeek >= 0 && patch.sessionsPerWeek <= 14)) throw new ActionError('Sessions a week should be between 0 and 14.');
  if (patch.cardioMinPerWeek !== undefined && !(Number.isFinite(patch.cardioMinPerWeek) && patch.cardioMinPerWeek >= 0 && patch.cardioMinPerWeek <= 2000)) throw new ActionError('Cardio minutes should be between 0 and 2000.');
  return withFitness(state, (f) => ({ ...f, ...patch }));
}

export function addMeasurement(state: AppState, input: Omit<Measurement, 'id'>): AppState {
  if (!isDayKey(input.date)) throw new ActionError('Pick the day.');
  const vals = (['waist', 'chest', 'arms', 'hips', 'bodyFat'] as const).filter((k) => input[k] !== undefined);
  if (!vals.length) throw new ActionError('Enter at least one measurement.');
  for (const k of vals) if (!(Number.isFinite(input[k]) && input[k]! > 0 && input[k]! < 400)) throw new ActionError('Measurements should be positive numbers.');
  const m: Measurement = { id: uid('meas'), date: input.date, ...Object.fromEntries(vals.map((k) => [k, Math.round(input[k]! * 10) / 10])) };
  return withFitness(state, (f) => ({ ...f, measurements: [...f.measurements, m].sort((a, b) => a.date.localeCompare(b.date)) }));
}

export function deleteMeasurement(state: AppState, id: string): AppState {
  return withFitness(state, (f) => ({ ...f, measurements: f.measurements.filter((m) => m.id !== id) }));
}

// ── Reading ──────────────────────────────────────────────────────────────

export type DayKind = 'gym' | 'cardio' | 'rest' | 'future';

export interface FitnessDay {
  day: DayKey;
  kind: DayKind;
  /** What the schedule planned for it. */
  planned: ScheduleSlot;
  strength: boolean;
  cardioMin: number;
}

/** Monday = 0 … Sunday = 6. */
const weekIndex = (day: DayKey) => (new Date(`${day}T12:00:00`).getDay() + 6) % 7;

export function fitnessDay(state: AppState, day: DayKey, today: DayKey): FitnessDay {
  const logs = (state.fitness?.logs ?? []).filter((l) => l.date === day);
  const strength = logs.some((l) => !isCardioOnly(l));
  const cardioMin = logs.reduce((n, l) => n + (l.cardioMin ?? 0), 0);
  const kind: DayKind = strength ? 'gym' : cardioMin > 0 ? 'cardio' : day > today ? 'future' : 'rest';
  return { day, kind, planned: fitnessPlanOf(state).schedule[weekIndex(day)] ?? '', strength, cardioMin };
}

export interface FitnessWeek {
  start: DayKey;
  days: FitnessDay[];
  sessions: number;
  cardioMin: number;
  restDays: number;
  /** Gym days the schedule asked for, and how many of them were trained. */
  plannedGym: number;
  keptGym: number;
  target: number;
}

export function fitnessWeek(state: AppState, weekDay: DayKey, today: DayKey): FitnessWeek {
  const start = startOfWeek(weekDay);
  const days = Array.from({ length: 7 }, (_, i) => fitnessDay(state, addDays(start, i), today));
  const gymDays = days.filter((d) => d.planned === 'gym');
  return {
    start,
    days,
    sessions: days.filter((d) => d.strength).length,
    cardioMin: days.reduce((n, d) => n + d.cardioMin, 0),
    restDays: days.filter((d) => d.kind === 'rest').length,
    plannedGym: gymDays.length,
    keptGym: gymDays.filter((d) => d.strength).length,
    target: fitnessPlanOf(state).sessionsPerWeek,
  };
}

/** The last `n` weeks, oldest first. */
export const fitnessWeeks = (state: AppState, weekDay: DayKey, today: DayKey, n = 12) => Array.from({ length: n }, (_, i) => fitnessWeek(state, addDays(startOfWeek(weekDay), -7 * (n - 1 - i)), today));

/** Strength sessions per month of a year. */
export function sessionsByMonth(state: AppState, year: number): number[] {
  const out = Array<number>(12).fill(0);
  const seen = new Set<string>();
  for (const l of state.fitness?.logs ?? []) {
    if (isCardioOnly(l) || !l.date.startsWith(String(year)) || seen.has(l.date)) continue;
    seen.add(l.date);
    out[Number(l.date.slice(5, 7)) - 1]++;
  }
  return out;
}

export interface PersonalRecord {
  exercise: string;
  weight: number;
  reps: number;
  date: DayKey;
}

/** Heaviest set per exercise (most reps at that weight breaks ties), most recent records first. */
export function personalRecords(state: AppState): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>();
  for (const l of state.fitness?.logs ?? []) {
    for (const ex of l.exercises ?? []) {
      for (const s of ex.sets) {
        if (!(s.weight > 0)) continue;
        const name = ex.substitution || ex.name;
        const cur = best.get(name);
        if (!cur || s.weight > cur.weight || (s.weight === cur.weight && s.reps > cur.reps)) best.set(name, { exercise: name, weight: s.weight, reps: s.reps, date: l.date });
      }
    }
  }
  return [...best.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Weigh-ins, oldest first. */
export const weighIns = (state: AppState) => [...(state.nutrition?.weights ?? [])].sort((a, b) => a.date.localeCompare(b.date));

export const latestWeight = (state: AppState) => {
  const w = weighIns(state);
  return w[w.length - 1];
};

/** Strength sessions (distinct days) between two days, inclusive. */
export function sessionsBetween(state: AppState, from: DayKey, to: DayKey): number {
  return new Set((state.fitness?.logs ?? []).filter((l) => !isCardioOnly(l) && l.date >= from && l.date <= to).map((l) => l.date)).size;
}
