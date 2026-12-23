import type { DayKey, Iso } from './types';

/**
 * Productivity: plan the day, week and month, then check the plan against reality.
 * Its own Solo Leveling-style progression (see engine/productivity), kept apart from
 * interview-prep XP and from the Life System.
 */

export type BlockCategory = 'deep' | 'meetings' | 'learning' | 'admin' | 'break' | 'personal' | 'buffer';

export const BLOCK_CATEGORIES: { id: BlockCategory; label: string; dot: string }[] = [
  { id: 'deep', label: 'Deep work', dot: 'bg-violet-soft' },
  { id: 'meetings', label: 'Meetings', dot: 'bg-ember' },
  { id: 'learning', label: 'Learning', dot: 'bg-arc-soft' },
  { id: 'admin', label: 'Admin', dot: 'bg-ink-faint' },
  { id: 'break', label: 'Break / meal', dot: 'bg-jade' },
  { id: 'personal', label: 'Personal', dot: 'bg-rose' },
  // Time kept free for ad-hoc work: planned, but not focus time until a task goes in it.
  { id: 'buffer', label: 'Buffer / ad-hoc', dot: 'bg-ember-soft' },
];

export const categoryOf = (id: string) => BLOCK_CATEGORIES.find((c) => c.id === id) ?? BLOCK_CATEGORIES[0];

/** One hour on the clock. A block with no text is free time. */
export interface TimeBlock {
  text: string;
  cat: BlockCategory;
  /** It happened as planned. */
  done?: boolean;
}

/**
 * A time block on the day's timeline, to the minute (Productivity → Day). Days planned before the
 * timeline keep their blocks by the hour (`DayPlan.blocks`) until the timeline is edited.
 */
export interface BlockEvent {
  id: string;
  /** Minutes from midnight; `end` is exclusive. */
  start: number;
  end: number;
  text: string;
  cat: BlockCategory;
  /** It happened as planned. */
  done?: boolean;
  /** The study session its tick logged (engine/timeline), removed again when it is unticked. */
  sessionId?: string;
}

export interface Outcome {
  text: string;
  done: boolean;
}

export interface PlanTask {
  id: string;
  title: string;
  /** Estimate, in minutes. */
  min: number;
  done: boolean;
  doneAt?: DayKey;
  /** The study session its tick logged (a study task's minutes go into Study time). */
  sessionId?: string;
}

export interface DayReview {
  /** What moved forward today? */
  moved: string;
  /** What got in the way? */
  blocked: string;
  /** Tomorrow's first move. */
  next: string;
}

export interface DayPlan {
  /** Up to three outcomes that make the day a success; the first is the Main Quest. */
  outcomes: Outcome[];
  /** Hour ("06" … "23") → block. */
  blocks: Record<string, TimeBlock>;
  tasks: PlanTask[];
  /** Hours this day can realistically give. */
  hours?: number;
  review: DayReview;
  /** Last change, so an emptied day can be told apart from one never opened. */
  at?: Iso;
}

export interface PeriodReview {
  wins: string;
  blocked: string;
  next: string;
}

/** A week (keyed by its Monday) or a month (keyed by its 1st). */
export interface PeriodPlan {
  outcomes: Outcome[];
  /** One line: what this week or month is about. */
  theme: string;
  review: PeriodReview;
  at?: Iso;
}

export interface ProductivityState {
  days: Record<DayKey, DayPlan>;
  weeks: Record<DayKey, PeriodPlan>;
  months: Record<DayKey, PeriodPlan>;
  /** Default hours a day can give, and the hours shown on the clock. */
  hoursPerDay: number;
  startHour: number;
  endHour: number;
}

export const OUTCOMES = 3;
export const DEFAULT_HOURS = 8;

export const emptyProductivity = (): ProductivityState => ({ days: {}, weeks: {}, months: {}, hoursPerDay: DEFAULT_HOURS, startHour: 6, endHour: 21 });

export const emptyOutcomes = (): Outcome[] => Array.from({ length: OUTCOMES }, () => ({ text: '', done: false }));

export const emptyDayPlan = (): DayPlan => ({ outcomes: emptyOutcomes(), blocks: {}, tasks: [], review: { moved: '', blocked: '', next: '' } });

export const emptyPeriodPlan = (): PeriodPlan => ({ outcomes: emptyOutcomes(), theme: '', review: { wins: '', blocked: '', next: '' } });

/** Lunch hours default to a break; every other hour to deep work. */
export const defaultCategory = (hour: number): BlockCategory => (hour === 12 || hour === 13 ? 'break' : 'deep');

export const hourKey = (h: number) => String(h).padStart(2, '0');
