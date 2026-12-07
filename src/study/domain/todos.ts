import type { DayKey, Iso } from './types';

/**
 * The to-do inbox (Productivity → To-do): things remembered during the day, written down before
 * they are lost, in two columns, Personal and Work. Giving one a date moves it into that day's
 * task list in the Planner, where it can be ranked and put on the clock.
 *
 * Kept as its own top-level field (not inside `productivity`), so a copy of the app from before
 * it existed can't strip it (see store/sync `keepAdded`).
 */

export type TodoArea = 'personal' | 'work';

export const TODO_AREAS: { id: TodoArea; label: string }[] = [
  { id: 'personal', label: 'Personal' },
  { id: 'work', label: 'Work' },
];

/** A to-do with no date yet. */
export interface Todo {
  id: string;
  title: string;
  area: TodoArea;
  createdAt: Iso;
  done?: boolean;
  doneAt?: DayKey;
  /** It came up unplanned (an interruption), not from the plan. */
  adhoc?: boolean;
}

/** What the to-do list knows about a task in a day's plan (the task itself lives in the plan). */
export interface TaskMeta {
  /** It came from, or belongs to, this column. */
  area?: TodoArea;
  /**
   * The hour it starts on the clock (0–23). Still written next to `start`, so a copy of the app
   * from before the timeline keeps at least the hour.
   */
  hour?: number;
  /** When it starts on the clock, in minutes from midnight (its length is the task's estimate). */
  start?: number;
  /** A study goal (Week Plan) this task stands for: done when that goal is done, and ticking it ticks the goal. */
  goal?: string;
  /**
   * A revision this task stands for (a learned item, or an answered question): done once it is
   * revised on the task's day; ticking it opens the revision session for it.
   */
  revision?: { id: string; question?: boolean };
  /** It came up unplanned during the day (counted per day and week). */
  adhoc?: boolean;
}

/** When a task starts on the clock, in minutes from midnight (older entries have only the hour). */
export const startOf = (m: TaskMeta | undefined): number | undefined => (m?.start !== undefined ? m.start : m?.hour !== undefined ? m.hour * 60 : undefined);

/** "09:15" */
export const clockTime = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export interface TodoState {
  /** Undated to-dos; order within an area is priority. */
  inbox: Todo[];
  /** Day-plan task id → extra details. */
  meta: Record<string, TaskMeta>;
}

export const emptyTodos = (): TodoState => ({ inbox: [], meta: {} });

/** The first three tasks of a day are its main tasks. */
export const MAIN_TASKS = 3;
