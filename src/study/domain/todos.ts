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
}

/** What the to-do list knows about a task in a day's plan (the task itself lives in the plan). */
export interface TaskMeta {
  /** It came from, or belongs to, this column. */
  area?: TodoArea;
  /** The hour it is put on the clock (0–23). */
  hour?: number;
}

export interface TodoState {
  /** Undated to-dos; order within an area is priority. */
  inbox: Todo[];
  /** Day-plan task id → extra details. */
  meta: Record<string, TaskMeta>;
}

export const emptyTodos = (): TodoState => ({ inbox: [], meta: {} });

/** The first three tasks of a day are its main tasks. */
export const MAIN_TASKS = 3;
