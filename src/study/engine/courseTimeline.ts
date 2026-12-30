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

export function courseTimeline(state: AppState, today: DayKey): Map<PlanCycle['id'], ChapterTime> {
  const view = coursePlanView(state, today);
  let day = today > COURSE_START ? today : COURSE_START;
  // What is logged today is already off the sessions left.
  let room = SESSIONS_A_DAY - (day === today ? sessionsToday(state, today) : 0);
  const out = new Map<string, ChapterTime>();
  for (const c of PLAN_CYCLES) {
    const left = c.lines.reduce((n, l) => (view.isDone(l.id) ? n : n + roundsLeft(lessonProgress(state, l, today))), 0);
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
    out.set(c.id, { left, end });
  }
  return out;
}
