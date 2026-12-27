import type { AppState, DayKey, PracticeItem } from '../domain/types';
import { CARD_PREFIX, PLAN_CYCLES, PLAN_FRIDAYS, type FridayDesign, type PlanCycle } from '../domain/coursePlan';
import { studyDay } from '../domain/retention';
import { coursePlanOf, coursePlanView } from './coursePlan';
import { isLearned } from './revision';

/**
 * What Friday's System Design time is for: one interview question from a blank page, and no lecture.
 * With no untried design left so far in the course, an earlier one is designed again, which is its revision.
 * Read from the scores and reviews each time, nothing is stored.
 */
export type DesignDayWork =
  | { kind: 'mock'; cycle: PlanCycle; done: boolean }
  | { kind: 'design'; design: FridayDesign; done: boolean }
  | { kind: 'again'; design: FridayDesign; card: PracticeItem; done: boolean };

/** The card a design is revised on: its own, or its lecture's. */
function cardOfDesign(cards: Map<string, PracticeItem>, f: FridayDesign): PracticeItem | undefined {
  const card = [f.card, CARD_PREFIX + f.design, `${CARD_PREFIX}design-${f.design}`].map((id) => id && cards.get(id)).find((c) => !!c);
  return card && isLearned(card) ? card : undefined;
}

const lastTouched = (c: PracticeItem): DayKey => [c.review.lastReviewedAt, c.review.lastStudiedAt, c.review.firstStudiedAt].reduce<string>((a, d) => (d && d > a ? d : a), '');

export function designDayWork(state: AppState, today: DayKey): DesignDayWork | undefined {
  const { scores, mocks } = coursePlanOf(state);
  const { cycle, cards } = coursePlanView(state, today);

  if (studyDay(today) === 'catch-up' && cycle?.catchup) {
    const mock = mocks[cycle.id];
    if (!mock || mock.date === today) return { kind: 'mock', cycle, done: !!mock };
  }

  const tried = PLAN_FRIDAYS.find((f) => scores[f.id]?.date === today);
  if (tried) return { kind: 'design', design: tried, done: true };

  // The chapter you are in, then what an earlier one left. Later chapters wait for their turn.
  const upTo = cycle ? PLAN_CYCLES.slice(0, PLAN_CYCLES.indexOf(cycle) + 1) : PLAN_CYCLES;
  const next = [...(cycle?.fridays ?? []), ...upTo.flatMap((c) => c.fridays)].find((f) => !scores[f.id]);
  if (next) return { kind: 'design', design: next, done: false };

  // Longest untouched first, then the lowest score.
  const again = PLAN_FRIDAYS.flatMap((design) => {
    const card = scores[design.id] && cardOfDesign(cards, design);
    return card ? [{ design, card, score: scores[design.id].score }] : [];
  }).sort((a, b) => lastTouched(a.card).localeCompare(lastTouched(b.card)) || a.score - b.score);
  const redone = again.find((a) => a.card.review.lastReviewedAt === today);
  const pick = redone ?? again[0];
  if (pick) return { kind: 'again', design: pick.design, card: pick.card, done: !!redone };

  // Nothing can be revised yet: no lecture behind these designs is finished.
  const ahead = PLAN_FRIDAYS.find((f) => !scores[f.id]);
  return ahead && { kind: 'design', design: ahead, done: false };
}
