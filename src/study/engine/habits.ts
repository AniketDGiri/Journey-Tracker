import type { AppState, DayKey } from '../domain/types';
import { DEFAULT_HABIT_CATS, HABIT_TONES, MAX_HABIT_CATS, type HabitCat } from '../domain/habits';
import { addDays } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError } from './actions';

/** The categories each day is checked against. */
export const habitCats = (state: AppState): HabitCat[] => state.plannerPrefs?.habitCats ?? DEFAULT_HABIT_CATS;

/** Ids of the categories done on a day (only ones that still exist). */
export function doneOn(state: AppState, day: DayKey): Set<string> {
  const ids = new Set(habitCats(state).map((c) => c.id));
  return new Set((state.plannerPrefs?.habits?.[day] ?? []).filter((id) => ids.has(id)));
}

/** Every category done: the day is crossed out. */
export function dayComplete(state: AppState, day: DayKey): boolean {
  const cats = habitCats(state);
  return cats.length > 0 && doneOn(state, day).size === cats.length;
}

/** Ticks or unticks one category on one day. */
export function toggleHabit(state: AppState, day: DayKey, id: string): AppState {
  if (!habitCats(state).some((c) => c.id === id)) throw new ActionError('That category no longer exists.');
  const cur = new Set(state.plannerPrefs?.habits?.[day] ?? []);
  if (cur.has(id)) cur.delete(id);
  else cur.add(id);
  const habits = { ...(state.plannerPrefs?.habits ?? {}) };
  if (cur.size) habits[day] = [...cur];
  else delete habits[day];
  return { ...state, plannerPrefs: { ...state.plannerPrefs, habits } };
}

/** Crossed-out days in a row, ending today (or yesterday, while today is still open). */
export function habitStreak(state: AppState, today: DayKey): number {
  let day = dayComplete(state, today) ? today : addDays(today, -1);
  let n = 0;
  while (dayComplete(state, day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

const setCats = (state: AppState, habitCats: HabitCat[]): AppState => ({ ...state, plannerPrefs: { ...state.plannerPrefs, habitCats } });

export function addHabitCat(state: AppState, label: string): AppState {
  const text = label.trim().slice(0, 24);
  if (!text) throw new ActionError('Name the category.');
  const list = habitCats(state);
  if (list.length >= MAX_HABIT_CATS) throw new ActionError(`Up to ${MAX_HABIT_CATS} categories.`);
  if (list.some((c) => c.label.toLowerCase() === text.toLowerCase())) throw new ActionError('That category already exists.');
  const tone = HABIT_TONES.find((t) => !list.some((c) => c.tone === t)) ?? HABIT_TONES[list.length % HABIT_TONES.length];
  return setCats(state, [...list, { id: uid('hab'), label: text, tone }]);
}

export function renameHabitCat(state: AppState, id: string, label: string): AppState {
  const text = label.trim().slice(0, 24);
  if (!text) throw new ActionError('Name the category.');
  return setCats(state, habitCats(state).map((c) => (c.id === id ? { ...c, label: text } : c)));
}

/** Removes a category from the calendar; days then count only the categories left. */
export function removeHabitCat(state: AppState, id: string): AppState {
  const list = habitCats(state);
  if (list.length <= 1) throw new ActionError('Keep at least one category.');
  return setCats(state, list.filter((c) => c.id !== id));
}
