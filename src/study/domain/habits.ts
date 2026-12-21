/**
 * Growth → Growth Calendar: a wall calendar of the day's big areas. Each day shows a tag per area,
 * struck through once that area is done; a day with every area done is crossed out.
 */

export interface HabitCat {
  id: string;
  label: string;
  /** Colour of the tag. */
  tone: HabitTone;
}

export type HabitTone = 'arc' | 'jade' | 'rose' | 'violet' | 'ember';

export const HABIT_TONES: HabitTone[] = ['arc', 'jade', 'rose', 'violet', 'ember'];

export const DEFAULT_HABIT_CATS: HabitCat[] = [
  { id: 'career', label: 'Career', tone: 'arc' },
  { id: 'fitness', label: 'Fitness', tone: 'jade' },
  { id: 'personal', label: 'Personal', tone: 'rose' },
];

export const MAX_HABIT_CATS = 5;
