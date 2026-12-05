import type { BlockCategory } from './productivity';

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
  /** Saved templates. Absent: the built-in Office day is offered. */
  templates: DayTemplate[];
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
