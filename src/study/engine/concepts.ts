import type { AppState, DayKey } from '../domain/types';
import type { Question } from '../domain/questions';
import { CONCEPTS_A_WEEK } from '../domain/retention';
import { addDays, startOfWeek } from '../lib/date';
import { ActionError, addQuestionGoal, type Ctx } from './actions';
import { evaluateGoals, type GoalView } from './plan';
import { isParked, questionsOf } from './questions';

/**
 * New System Design concepts that came up while revising or watching. They are written down as
 * questions, and on Friday up to three are picked for the week after: each becomes an ordinary
 * Week Plan goal for that week, done when the question is answered. The rest can wait, or never be picked.
 */

const nextWeek = (today: DayKey): DayKey => addDays(startOfWeek(today), 7);

/** Concepts picked for the week `day` is in. */
export const conceptsOfWeek = (state: AppState, today: DayKey, day: DayKey): GoalView[] =>
  evaluateGoals(state, today).filter((v) => v.question && v.domain === 'hld' && v.goal.period === 'week' && v.goal.start === startOfWeek(day));

export const conceptsNextWeek = (state: AppState, today: DayKey): GoalView[] => conceptsOfWeek(state, today, nextWeek(today));

/** Questions still to answer that are in no plan from this week on: marked to explore first, then parked ones, newest first. */
export function conceptsToPick(state: AppState, today: DayKey): Question[] {
  const monday = startOfWeek(today);
  const planned = new Set(state.goals.filter((g) => g.questionId && g.start >= (g.period === 'month' ? `${monday.slice(0, 7)}-01` : monday)).map((g) => g.questionId));
  const rank = (q: Question) => (q.priority === 'high' ? 0 : 2) + (isParked(q) ? 0 : 1);
  return questionsOf(state, 'hld')
    .filter((q) => !q.answeredAt && !planned.has(q.id))
    .sort((a, b) => rank(a) - rank(b));
}

export function pickConcept(state: AppState, questionId: string, ctx: Ctx): AppState {
  if (conceptsNextWeek(state, ctx.today).length >= CONCEPTS_A_WEEK) throw new ActionError(`Next week already has ${CONCEPTS_A_WEEK}. Take one out first.`);
  return addQuestionGoal(state, { questionId, period: 'week', day: nextWeek(ctx.today) }, ctx);
}

/** DSA and System Design work planned for a day of this week that has passed, and not done. */
export function unfinishedThisWeek(state: AppState, today: DayKey): GoalView[] {
  const monday = startOfWeek(today);
  return evaluateGoals(state, today).filter((v) => v.goal.period === 'day' && v.goal.start >= monday && v.goal.start < today && v.status !== 'done' && (v.domain === 'dsa' || v.domain === 'hld'));
}
