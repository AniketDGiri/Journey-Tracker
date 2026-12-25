import type { DayKey, Iso } from './types';

/**
 * FitnessOS: the coach's tracking workbook ("FitnessOS — Blank template": Start here, Progress,
 * Daily log) as app data. Only what the app didn't already keep lives here. Weight comes from the
 * weigh-ins (`nutrition.weights`), calorie and protein targets from `nutrition`, training days a
 * week from `lifePlan.fitness.sessionsPerWeek`, and logged workouts from `fitness.logs`.
 *
 * Its own top-level field (store/sync `ADDED_FIELDS`), so an older copy of the app can't strip it.
 */

export type FitnessGoal = 'lose' | 'build' | 'maintain';

/** The workbook's goal dropdown, in its order and words. */
export const FITNESS_GOALS: { id: FitnessGoal; label: string }[] = [
  { id: 'lose', label: 'Lose fat' },
  { id: 'build', label: 'Build muscle' },
  { id: 'maintain', label: 'Maintain / recomp' },
];

export interface FitnessProfile {
  firstName: string;
  /** Day 1 of Week 1. Unset: the first day anything was logged. */
  startDate?: DayKey;
  startWeightKg?: number;
  startUpperWaistIn?: number;
  startLowerWaistIn?: number;
  goal: FitnessGoal;
}

/** One Daily log row. Every value is optional: a missed day stays empty. */
export interface FitnessDayEntry {
  /** Typed calories; empty uses the meal log's total for the day. */
  cal?: number;
  protein?: number;
  steps?: number;
  sleepH?: number;
  /** Ticked by hand (a logged strength workout ticks the day by itself). */
  workout?: boolean;
  notes?: string;
  /** Last change. */
  at: Iso;
}

/** Weekly waist measurement in inches, by the day it was taken (the week's first day when typed in the summary). */
export interface WaistEntry {
  upper?: number;
  lower?: number;
  at: Iso;
}

export interface FitnessOSState {
  profile: FitnessProfile;
  targets: { steps?: number; sleepH?: number };
  days: Record<DayKey, FitnessDayEntry>;
  waist: Record<DayKey, WaistEntry>;
}

export const emptyFitnessOS = (): FitnessOSState => ({ profile: { firstName: '', goal: 'build' }, targets: {}, days: {}, waist: {} });

/** The workbook covers 52 weeks; the app keeps going past that. */
export const FITNESS_WEEKS = 52;
