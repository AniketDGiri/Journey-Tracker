import type { AppState, DayKey } from '../domain/types';
import { NOTES_MIN, PLAN_CYCLES, WATCH_MIN, type PlanCycle } from '../domain/coursePlan';
import { COURSE_START, SESSIONS_A_DAY, studyDay } from '../domain/retention';
import { addDays } from '../lib/date';
import { allLines } from './lessonGoals';
import { coursePlanView, lessonProgress, roundsLeft } from './coursePlan';

/**
 * When each chapter would be finished: what is left of it at two sessions on Tuesday and Thursday, chapters
 * in order. Catch-up weeks and the mock weeks have no lectures. Worked out each time, so it follows how fast you go.
 */
export interface ChapterTime {
  /** Sessions left. */
  left: number;
  /** The day the last one lands on. Missing once the chapter's lectures are done. */
  end?: DayKey;
}

const hasLecture = (day: DayKey) => studyDay(day) === 'hld';

/** Sessions logged on `today`, both halves done. */
export function sessionsToday(state: AppState, today: DayKey): number {
  return allLines(state).reduce((n, l) => {
    const t = lessonProgress(state, l, today).today;
    return n + Math.min(Math.ceil(t.watch / WATCH_MIN), Math.ceil(t.notes / NOTES_MIN));
  }, 0);
}

/** The day each piece of work ends when done one after another from today, `lefts` being their sessions. Missing for a piece with none. */
export function sessionLandings(state: AppState, today: DayKey, lefts: number[]): (DayKey | undefined)[] {
  let day = today > COURSE_START ? today : COURSE_START;
  // What is logged today is already off the sessions left.
  let room = SESSIONS_A_DAY - (day === today ? sessionsToday(state, today) : 0);
  return lefts.map((left) => {
    let end: DayKey | undefined;
    for (let n = 0; n < left; ) {
      if (room > 0 && hasLecture(day)) {
        n += 1;
        room -= 1;
        end = day;
      } else {
        day = addDays(day, 1);
        room = SESSIONS_A_DAY;
      }
    }
    return end;
  });
}

export function courseTimeline(state: AppState, today: DayKey): Map<PlanCycle['id'], ChapterTime> {
  const view = coursePlanView(state, today);
  const lefts = PLAN_CYCLES.map((c) => c.lines.reduce((n, l) => (view.isDone(l.id) ? n : n + roundsLeft(lessonProgress(state, l, today))), 0));
  const ends = sessionLandings(state, today, lefts);
  return new Map(PLAN_CYCLES.map((c, i) => [c.id, { left: lefts[i], end: ends[i] }]));
}
