import type { AppState, DayKey } from '../domain/types';
import { PLAN_CYCLES, type PlanCycle } from '../domain/coursePlan';
import { COURSE_START, lectureDay, studyDay } from '../domain/retention';
import { addDays } from '../lib/date';
import { coursePlanView, lessonProgress, roundsLeft } from './coursePlan';

/**
 * When each chapter would be finished: what is left of it at one session a day, Monday to Thursday, chapters
 * in order. Catch-up weeks and the mock weeks have no lectures. Worked out each time, so it follows how fast you go.
 */
export interface ChapterTime {
  /** Sessions left. */
  left: number;
  /** The day the last one lands on. Missing once the chapter's lectures are done. */
  end?: DayKey;
}

const hasLecture = (day: DayKey) => lectureDay(day) === day && studyDay(day) !== 'catch-up' && studyDay(day) !== 'mocks';

export function courseTimeline(state: AppState, today: DayKey): Map<PlanCycle['id'], ChapterTime> {
  const view = coursePlanView(state, today);
  let day = today > COURSE_START ? today : COURSE_START;
  // Today's session is used up once both halves of one are logged.
  if (PLAN_CYCLES.some((c) => c.lines.some((l) => { const t = lessonProgress(state, l, today).today; return t.watch > 0 && t.notes > 0; }))) day = addDays(day, 1);
  const out = new Map<string, ChapterTime>();
  for (const c of PLAN_CYCLES) {
    const left = c.lines.reduce((n, l) => (view.isDone(l.id) ? n : n + roundsLeft(lessonProgress(state, l, today))), 0);
    let end: DayKey | undefined;
    for (let n = 0; n < left; day = addDays(day, 1)) {
      if (!hasLecture(day)) continue;
      n += 1;
      end = day;
    }
    out.set(c.id, { left, end });
  }
  return out;
}
