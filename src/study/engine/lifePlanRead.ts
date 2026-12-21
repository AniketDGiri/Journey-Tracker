import type { AppState, DayKey } from '../domain/types';
import type { LifeGoal, LifePlanState } from '../domain/lifePlan';
import { lifePlanOf, monthStart } from './lifePlan';
import { moneyOf, savedBetween } from './money';
import { latestWeight, sessionsBetween } from './fitnessPlan';
import { linkProgress } from './careerLinks';

/**
 * The life plan as pages read it: goals measured from data the app already has (weight, money
 * saved or invested, workouts) get their current number filled in from that data, so progress
 * moves by itself. Writing always goes through lifePlanOf.
 */

const cache = new WeakMap<AppState, { today: DayKey; plan: LifePlanState }>();

export function readPlan(state: AppState, today: DayKey): LifePlanState {
  const hit = cache.get(state);
  if (hit && hit.today === today) return hit.plan;
  const p = lifePlanOf(state);
  let plan = p.goals.some((g) => g.measure?.source && g.measure.source !== 'manual')
    ? { ...p, goals: p.goals.map((g) => (g.measure?.source && g.measure.source !== 'manual' ? { ...g, measure: { ...g.measure, current: measuredNow(state, g, today) } } : g)) }
    : p;
  // Milestones linked to study work: progress from the study records, and done once that work is.
  if (plan.milestones.some((m) => m.link)) {
    plan = {
      ...plan,
      milestones: plan.milestones.map((m) => {
        if (!m.link) return m;
        const r = linkProgress(state, m.link, today);
        return { ...m, auto: { progress: r.progress, detail: r.detail, done: r.done }, ...(!m.doneAt && r.done ? { doneAt: r.doneAt ?? today } : {}) };
      }),
    };
  }
  cache.set(state, { today, plan });
  return plan;
}

/** The goal's current number from its source (its stored number if the source has nothing yet). */
export function measuredNow(state: AppState, g: LifeGoal, today: DayKey): number {
  const m = g.measure!;
  const from = monthStart(g.start);
  const to = g.doneAt && g.doneAt < today ? g.doneAt : today;
  switch (m.source) {
    case 'weight':
      return latestWeight(state)?.kg ?? m.current;
    case 'saved':
      return m.start + savedBetween(moneyOf(state), from, to).saved;
    case 'invested':
      return m.start + savedBetween(moneyOf(state), from, to).invested;
    case 'workouts':
      return m.start + sessionsBetween(state, from, to);
    default:
      return m.current;
  }
}
