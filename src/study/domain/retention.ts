import type { DayKey, Domain, PracticeItem } from './types';
import { addDays, diffDays, studyWeekday, weekday } from '../lib/date';

/**
 * The study plan agreed on 2026-12-27: remembering comes before new learning.
 *
 * DSA and System Design are revised a few times at growing gaps, then join Keep fresh: whatever has
 * been left alone longest comes back when a day has room (engine/retention). Low-Level Design keeps
 * the gaps from Settings.
 */

/** How something is revised. */
export interface Ladder {
  /** Days between revisions. */
  intervals: number[];
  /** Forgetting repeats the same revision after `retry` days instead of starting over, and the last revision is the end. */
  gentle: boolean;
  retry: number;
}

/** Forgotten: it comes back after this many days. */
export const RETRY_DAYS = 3;

const gentle = (intervals: number[]): Ladder => ({ intervals, gentle: true, retry: RETRY_DAYS });

/** Day 3, 14, 45: solved with help. Also questions that belong to no lecture. */
export const HELPED_LADDER = gentle([3, 11, 31]);
/** Day 14, 60: solved alone. */
export const ALONE_LADDER = gentle([14, 46]);
/** Day 3, 14, 30, 90: lectures, revised with their questions. */
export const LECTURE_LADDER = gentle([3, 11, 16, 60]);
/** A lecture's question has no dates of its own, only a return when it was missed. */
export const LECTURE_QUESTION_LADDER = gentle([RETRY_DAYS]);

export function itemLadder(item: Pick<PracticeItem, 'domain' | 'status'>, own: number[]): Ladder {
  if (item.domain === 'dsa') return item.status === 'independent' ? ALONE_LADDER : HELPED_LADDER;
  if (item.domain === 'hld') return LECTURE_LADDER;
  return { intervals: own, gentle: false, retry: own[0] ?? 1 };
}

export function questionLadder(domain: Domain, inLecture: boolean, own: number[]): Ladder {
  if (domain === 'lld') return { intervals: own, gentle: false, retry: own[0] ?? 1 };
  return inLecture ? LECTURE_QUESTION_LADDER : HELPED_LADDER;
}

/** More revisions than this waiting: skip new learning for the day. */
export const CATCH_UP_OVER = 5;
/** Something touched more recently than this is still fresh. */
export const FRESH_DAYS = 14;

// ── The week ─────────────────────────────────────────────────────────────

/** The course starts on this Monday; its cycles are five weeks, the fifth for catching up. */
export const COURSE_START: DayKey = '2026-12-28';
const CYCLE_WEEKS = 5;
/** Six five-week cycles, then five weeks without a catch-up, then four weeks of revision and mocks (30 Aug to 26 Sep). */
const CYCLES_END = 30;
const MOCKS_FROM = 35;
const MOCKS_END = 39;

export type StudyDay = 'learn' | 'practice' | 'timed' | 'catch-up' | 'mocks' | 'weekend';

export function studyDay(day: DayKey): StudyDay {
  const wd = weekday(day);
  if (wd === 0 || wd === 6) return 'weekend';
  const week = Math.floor(diffDays(COURSE_START, day) / 7);
  if (week >= 0 && week < CYCLES_END && week % CYCLE_WEEKS === CYCLE_WEEKS - 1) return 'catch-up';
  if (week >= MOCKS_FROM && week < MOCKS_END) return 'mocks';
  return wd === 5 ? 'timed' : wd === 4 ? 'practice' : 'learn';
}

/** Friday: System Design is one interview question from a blank page, never a lecture. */
export const isDesignDay = (day: DayKey): boolean => weekday(day) === 5;
/** `day`, or the Monday after when it is a Friday or on a weekend. */
export const lectureDay = (day: DayKey): DayKey => (isDesignDay(day) ? addDays(day, 3) : studyWeekday(day));

/** What the DSA hour is for. */
export function dsaFocus(day: DayKey): string {
  switch (studyDay(day)) {
    case 'learn':
      return weekday(day) === 1 ? 'A new concept and one easy problem on it' : 'One new problem on this week’s concept';
    case 'practice':
      return 'No new problem today. Solve today’s revisions again in full';
    case 'timed':
      return 'No new problem today. Solve today’s revisions with a timer';
    case 'catch-up':
      return 'Catch-up week: nothing new, only revision and what you left unfinished';
    case 'mocks':
      return 'Revision and mocks: nothing new';
    case 'weekend':
      return '';
  }
}
