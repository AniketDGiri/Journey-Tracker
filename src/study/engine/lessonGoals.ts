import type { AppState, DayKey, Goal } from '../domain/types';
import { ALL_LINES, emptyCourseLog, emptyMyLectures, isMyLecture, myLine, NOTES_MIN, WATCH_MIN, type CourseLogState, type MyLecturesState, type PlanLine, type StudyLog } from '../domain/coursePlan';
import { sessionsFor } from '../domain/primer';
import { endOfMonth, addDays } from '../lib/date';

/**
 * Course Plan lectures in the study plan. A planned lecture is one round of new learning:
 * 20 minutes watching and 30 minutes of notes. It is done once both are logged, so the same
 * lecture can be planned on several days and each day is its own round.
 */

const BY_ID = new Map(ALL_LINES.map((l) => [l.id, l]));
export const myLecturesOf = (state: AppState): MyLecturesState => state.myLectures ?? emptyMyLectures();
/** The lectures you added yourself, as lines of the plan. */
export const myLines = (state: AppState): PlanLine[] => myLecturesOf(state).list.map(myLine);
/** Every lecture: the course's and your own. */
export const allLines = (state: AppState): PlanLine[] => [...ALL_LINES, ...myLines(state)];
export const lineOf = (state: AppState, id: string): PlanLine | undefined => {
  const known = BY_ID.get(id);
  if (known || !isMyLecture(id)) return known;
  const mine = myLecturesOf(state).list.find((m) => m.id === id);
  return mine && myLine(mine);
};
/** Logged time on every lecture, your own included. */
export const courseLogOf = (state: AppState): CourseLogState => {
  const log = state.courseLog ?? emptyCourseLog();
  const mine = state.myLectures?.progress;
  return mine && Object.keys(mine).length ? { ...log, progress: { ...log.progress, ...mine } } : log;
};
/** A planned lecture (not one of its steps, and not a design or catch-up card). */
export const isLessonGoal = (g: Goal): boolean => !g.questionId && !g.subItemId && (BY_ID.has(g.itemId) || isMyLecture(g.itemId));

export interface LessonRound {
  /** The day each half was logged, when it was. */
  watchOn?: DayKey;
  notesOn?: DayKey;
  /** The same, or the day nothing of that half was left in the lecture (the round doesn't need it then). */
  watchBy?: DayKey;
  notesBy?: DayKey;
  completedOn?: DayKey;
}

const LEARNED = new Set(['with-hints', 'independent']);
const later = (a: DayKey | undefined, b: DayKey | undefined) => (!a ? b : !b ? a : a > b ? a : b);

/** The day a half's logged minutes reached its total. */
function filledOn(entries: StudyLog[], kind: StudyLog['kind'], total: number): DayKey | undefined {
  let sum = 0;
  for (const e of entries) {
    if (e.kind !== kind) continue;
    sum += e.min;
    if (sum >= total) return e.date;
  }
  return undefined;
}

/**
 * Which logged time belongs to which planned round.
 *  1. A day's round owns what is logged on that day, even when only one half is.
 *  2. A week's or month's round takes what is left inside its window.
 *  3. What is still over pays back missed rounds, oldest first.
 * Extra time never completes a round planned for a later day: there is always more of the lecture
 * to go through then. Finishing the lecture completes every round still open.
 */
export function lessonRounds(state: AppState): Map<string, LessonRound> {
  const out = new Map<string, LessonRound>();
  const byLesson = new Map<string, Goal[]>();
  for (const g of state.goals) if (isLessonGoal(g)) byLesson.set(g.itemId, [...(byLesson.get(g.itemId) ?? []), g]);
  const log = courseLogOf(state);
  for (const [id, goals] of byLesson) {
    const line = lineOf(state, id);
    if (!line) continue;
    const entries = [...(log.progress[id] ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    const sessions = sessionsFor(id, log.lengths[id] ?? line.minutes);
    const watchFull = filledOn(entries, 'watch', sessions * WATCH_MIN);
    const notesFull = filledOn(entries, 'notes', sessions * NOTES_MIN);
    const card = state.items.find((i) => i.id === id);
    const ticked = card && LEARNED.has(card.status) ? ([...state.activity].reverse().find((a) => a.itemId === id && (a.type === 'learn' || a.type === 'solve'))?.date ?? card.review.firstStudiedAt) : undefined;
    const full = watchFull && notesFull ? later(watchFull, notesFull) : undefined;
    const finished = ticked && full ? (ticked < full ? ticked : full) : (ticked ?? full);

    const pool = { watch: entries.filter((e) => e.kind === 'watch'), notes: entries.filter((e) => e.kind === 'notes') };
    const take = (kind: StudyLog['kind'], from: DayKey, to: DayKey): DayKey | undefined => {
      const i = pool[kind].findIndex((e) => e.date >= from && e.date <= to);
      return i < 0 ? undefined : pool[kind].splice(i, 1)[0].date;
    };
    const sorted = [...goals].sort((a, b) => a.start.localeCompare(b.start) || a.createdAt.localeCompare(b.createdAt));
    const ends = (g: Goal) => (g.period === 'day' ? g.start : g.period === 'week' ? addDays(g.start, 6) : endOfMonth(g.start));
    const round = new Map(sorted.map((g) => [g.id, {} as LessonRound]));
    const fill = (g: Goal, to: DayKey) => {
      const r = round.get(g.id)!;
      r.watchOn ??= take('watch', g.start, to);
      r.notesOn ??= take('notes', g.start, to);
    };
    // Two rounds on one day: each keeps what was logged from it.
    for (const kind of ['watch', 'notes'] as const)
      for (const g of sorted) {
        const i = g.period === 'day' ? pool[kind].findIndex((e) => e.goal === g.id && e.date === g.start) : -1;
        if (i >= 0) round.get(g.id)![kind === 'watch' ? 'watchOn' : 'notesOn'] = pool[kind].splice(i, 1)[0].date;
      }
    for (const g of sorted) if (g.period === 'day') fill(g, g.start);
    for (const p of ['week', 'month'] as const) for (const g of sorted) if (g.period === p) fill(g, ends(g));
    for (const g of sorted) fill(g, '9999-12-31');

    for (const g of sorted) {
      const r = round.get(g.id)!;
      r.watchBy = r.watchOn ?? watchFull;
      r.notesBy = r.notesOn ?? notesFull;
      if (r.watchBy && r.notesBy) r.completedOn = later(r.watchBy, r.notesBy);
      if (finished && (!r.completedOn || r.completedOn > finished)) r.completedOn = finished;
      out.set(g.id, r);
    }
  }
  return out;
}
