import type { BlockCategory } from './productivity';
import type { DayKey } from './types';
import type { HabitCat } from './habits';

/**
 * Day templates (Productivity → Day → Time blocks): a day's block layout saved once and laid on
 * any day with one click, so only the tasks need dragging in.
 */

export interface TemplateBlock {
  /** Minutes from midnight; `end` is exclusive. */
  start: number;
  end: number;
  text: string;
  cat: BlockCategory;
}

export interface DayTemplate {
  id: string;
  name: string;
  blocks: TemplateBlock[];
}

export interface PlannerPrefs {
  /** Saved templates. Absent: the built-in Office day (and Growth day) are offered. */
  templates?: DayTemplate[];
  /** The Growth day has been offered once; after that it stays only if kept (it can be deleted). */
  growthAdded?: boolean;
  /** Planner → Calendar: the day's categories. Absent: Career, Fitness, Personal. */
  habitCats?: HabitCat[];
  /** Planner → Calendar: day → ids of the categories done that day. */
  habits?: Record<DayKey, string[]>;
}

const t = (h: number, m = 0) => h * 60 + m;

/**
 * The built-in template: up at 6, study 7:00–9:30, office 10:00–19:00 with the Main Quest first and
 * two buffers for ad-hoc work, gym and personal time in the evening, review at 21:45, bed by 23:00.
 */
export const OFFICE_DAY: DayTemplate = {
  id: 'tpl-office-day',
  name: 'Office day (10–7)',
  blocks: [
    { start: t(7), end: t(8, 15), text: 'Study: new learning (hardest item)', cat: 'learning' },
    { start: t(8, 15), end: t(8, 30), text: 'Break', cat: 'break' },
    { start: t(8, 30), end: t(9, 30), text: 'Study: practice + revisions due', cat: 'learning' },
    { start: t(10), end: t(12), text: 'Deep work: Main Quest (top task 1)', cat: 'deep' },
    { start: t(12), end: t(12, 30), text: 'Standup / messages', cat: 'meetings' },
    { start: t(12, 30), end: t(13), text: 'Buffer: ad-hoc work', cat: 'buffer' },
    { start: t(13), end: t(14), text: 'Lunch', cat: 'break' },
    { start: t(14), end: t(16), text: 'Deep work: top tasks 2 and 3', cat: 'deep' },
    { start: t(16), end: t(17), text: 'Meetings', cat: 'meetings' },
    { start: t(17), end: t(18, 30), text: 'Buffer: ad-hoc / lower tasks', cat: 'buffer' },
    { start: t(18, 30), end: t(19), text: 'Wrap-up: tick done, move leftovers', cat: 'admin' },
    { start: t(19, 30), end: t(20, 30), text: 'Gym / workout', cat: 'personal' },
    { start: t(20, 30), end: t(21, 15), text: 'Dinner, family time', cat: 'break' },
    { start: t(21, 15), end: t(21, 45), text: 'Personal ad-hoc / light revision', cat: 'personal' },
    { start: t(21, 45), end: t(22), text: 'Evening review + tomorrow’s first move', cat: 'admin' },
  ],
};

/** The FAANG-prep routine: DSA before the gym, office 11–5, System Design 5–7, bed at 22:15. */
export const GROWTH_DAY: DayTemplate = {
  id: 'tpl-growth-day',
  name: 'Growth day',
  blocks: [
    { start: t(6), end: t(6, 15), text: 'Wake up and freshen up', cat: 'personal' },
    { start: t(6, 15), end: t(7, 45), text: 'DSA practice and revision', cat: 'learning' },
    { start: t(8), end: t(9, 30), text: 'Gym: 90-min strength or 45-min cardio', cat: 'personal' },
    { start: t(9, 30), end: t(11), text: 'Shower, breakfast, get ready for work', cat: 'break' },
    { start: t(11), end: t(13), text: 'Office work', cat: 'deep' },
    { start: t(13), end: t(14), text: 'Lunch and break', cat: 'break' },
    { start: t(14), end: t(17), text: 'Office work and deliverables', cat: 'deep' },
    { start: t(17), end: t(18), text: 'System Design: learn concepts', cat: 'learning' },
    { start: t(18), end: t(18, 30), text: 'System Design: practical application', cat: 'learning' },
    { start: t(18, 30), end: t(19), text: 'System Design: notes and revision', cat: 'learning' },
    { start: t(19), end: t(20, 30), text: 'Wrap up work, commute, dinner', cat: 'admin' },
    { start: t(20, 30), end: t(21, 30), text: 'Personal time, family, relaxation', cat: 'personal' },
    { start: t(21, 30), end: t(22, 15), text: 'Prepare for tomorrow and wind down', cat: 'admin' },
    { start: t(22, 15), end: t(24), text: 'Sleep (lights out by 22:15)', cat: 'break' },
  ],
};
