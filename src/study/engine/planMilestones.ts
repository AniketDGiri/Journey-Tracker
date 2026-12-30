import type { AppState, DayKey } from '../domain/types';
import type { Milestone } from '../domain/lifePlan';
import { isFridayId, PLAN_LINES, PLAN_FRIDAYS } from '../domain/coursePlan';
import { METRIC_LABEL, PLAN_MILESTONES, PLAN_MILESTONE_SINCE, planMilestoneDef, planMilestoneLink, type PlanMetric, type PlanMilestoneDef } from '../domain/planMilestones';
import { ladderProgress } from '../domain/revisionStrategy';
import { studyDay } from '../domain/retention';
import { hiddenTopicIds } from '../domain/tracks';
import { addDays, startOfWeek, weekday } from '../lib/date';
import { completedOn, type Ctx } from './actions';
import { campaignGoal } from './campaign';
import { lessonProgress, roundsLeft } from './coursePlan';
import { courseStats } from './courseStats';
import { sessionLandings } from './courseTimeline';
import { lifePlanOf } from './lifePlan';
import { readPlan } from './lifePlanRead';
import { isLearned } from './revision';

// ── Counting ─────────────────────────────────────────────────────────────

const cache = new WeakMap<AppState, Record<PlanMetric, DayKey[]>>();

/** The day each thing was done, per metric, in order. */
function metricDays(state: AppState): Record<PlanMetric, DayKey[]> {
  const hit = cache.get(state);
  if (hit) return hit;
  const c = courseStats(state);
  const scores = Object.entries(state.coursePlan?.scores ?? {}).filter(([id]) => isFridayId(id));
  const good = new Map<string, DayKey>();
  for (const f of PLAN_FRIDAYS) {
    const s = state.coursePlan?.scores[f.id];
    if (s && s.score >= 3 && (!good.has(f.design) || s.date < good.get(f.design)!)) good.set(f.design, s.date);
  }
  const remembered = c.lectures.flatMap(({ card }) => {
    const h = card.review.history;
    const at = h.findIndex((_, i) => ladderProgress(h.slice(0, i + 1), true).level >= 3);
    return at >= 0 && ladderProgress(h, true).level >= 3 ? [h[at].date] : [];
  });
  const hidden = hiddenTopicIds(state);
  const dsa = state.items.filter((i) => i.domain === 'dsa' && isLearned(i) && !hidden.has(i.topicId));
  const fresh = dsa.map((i) => ({ i, on: completedOn(state, i) })).filter((x): x is { i: (typeof dsa)[number]; on: DayKey } => !!x.on && x.on >= PLAN_MILESTONE_SINCE);
  const mocks = (min: number) => c.mocks.filter((m) => m.score >= min).map((m) => m.date);
  const out: Record<PlanMetric, DayKey[]> = {
    lectures: c.lectures.map((l) => l.on),
    designs: scores.map(([, s]) => s.date),
    designs3: [...good.values()],
    remembered,
    mocks: mocks(1),
    mocks3: mocks(3),
    mocks4: mocks(4),
    problems: fresh.map((x) => x.on),
    alone: fresh.filter((x) => x.i.status === 'independent').map((x) => x.on),
    resolved: dsa.flatMap((i) => i.review.history.filter((h) => h.quality !== 'fail' && h.date >= PLAN_MILESTONE_SINCE).map((h) => h.date)),
  };
  for (const days of Object.values(out)) days.sort();
  cache.set(state, out);
  return out;
}

export function planMilestoneProgress(state: AppState, id: string): { progress: number; done: boolean; doneAt?: DayKey; detail: string } {
  const d = planMilestoneDef(id);
  if (!d) return { progress: 0, done: false, detail: 'That milestone no longer exists' };
  const days = metricDays(state)[d.metric];
  const have = Math.min(days.length, d.count);
  const done = have >= d.count;
  return { progress: have / d.count, done, ...(done ? { doneAt: days[d.count - 1] } : {}), detail: `${have} of ${d.count} ${METRIC_LABEL[d.metric][d.count === 1 ? 0 : 1]}` };
}

/** Titles of plan milestones `next` has reached and `prev` had not, for the celebration. */
export function newlyReached(prev: AppState, next: AppState): string[] {
  const had = new Set((prev.lifePlan?.milestones ?? []).map((m) => m.id));
  return (next.lifePlan?.milestones ?? [])
    .filter((m) => m.link?.kind === 'plan' && had.has(m.id) && planMilestoneProgress(next, m.id).done && !planMilestoneProgress(prev, m.id).done)
    .map((m) => `Milestone reached · ${m.title}`);
}

// ── Dates, from the pace of the plan ─────────────────────────────────────

/** New problems a week in weeks for learning, how many of them end up solved alone, and older ones solved again in any week. */
const PROBLEMS_A_WEEK = 3;
const ALONE_A_WEEK = 1;
const RESOLVED_A_WEEK = 4;
/** Every milestone has a week to spare. */
const SPARE_DAYS = 7;
/** Interview ready by the end of the mock weeks. */
const MOCKS_BY: DayKey = '2027-09-24';

const friday = (day: DayKey): DayKey => addDays(day, (5 - weekday(day) + 7) % 7);

/** The `n`th Friday from `from` that is for designing (or, in a catch-up week, for a mock). */
function nthFriday(from: DayKey, n: number, kind: 'timed' | 'catch-up'): DayKey {
  let day = friday(from);
  for (let left = n, i = 0; i < 300; i++, day = addDays(day, 7)) if (studyDay(day) === kind && --left <= 0) return day;
  return day;
}

/** The Friday of the `n`th week with new DSA problems, this one included. */
function nthLearningWeek(today: DayKey, n: number): DayKey {
  let monday = startOfWeek(today);
  for (let left = n, i = 0; i < 300; i++, monday = addDays(monday, 7)) if (studyDay(monday) === 'dsa' && --left <= 0) break;
  return addDays(monday, 4);
}

/** Designs to try for each number of good ones: not every try scores 3. */
const TRIES: Record<number, number> = { 1: 4, 3: 8, 6: 12, 9: 16 };

/** When a milestone is due if you follow the plan from today, counting what is already done. */
function dueOf(state: AppState, d: PlanMilestoneDef, today: DayKey, lectures: (DayKey | undefined)[]): DayKey {
  const days = metricDays(state);
  const left = Math.max(1, d.count - days[d.metric].length);
  const lecture = (n: number) => lectures[Math.min(lectures.length, Math.max(1, n - days.lectures.length)) - 1] ?? today;
  switch (d.metric) {
    case 'lectures':
      return friday(addDays(lecture(d.count), SPARE_DAYS));
    case 'remembered':
      // The day-30 revision, and it often lands a little late.
      return friday(addDays(d.count <= days.lectures.length ? (days.lectures[d.count - 1] > addDays(today, -30) ? days.lectures[d.count - 1] : addDays(today, -30)) : lecture(d.count), 30 + 2 * SPARE_DAYS));
    case 'designs':
      return addDays(nthFriday(today, left, 'timed'), SPARE_DAYS);
    case 'designs3':
      return addDays(nthFriday(today, Math.max(left, (TRIES[d.count] ?? d.count * 2) - days.designs.length), 'timed'), SPARE_DAYS);
    case 'mocks':
      return nthFriday(today, left, 'catch-up');
    case 'mocks3':
      return nthFriday(today, Math.max(1, 3 - days.mocks.length), 'catch-up');
    case 'mocks4':
      return today < MOCKS_BY ? MOCKS_BY : friday(addDays(today, 14 * left));
    case 'problems':
      return addDays(nthLearningWeek(today, Math.ceil(left / PROBLEMS_A_WEEK)), SPARE_DAYS);
    case 'alone':
      return addDays(nthLearningWeek(today, Math.ceil(left / ALONE_A_WEEK)), SPARE_DAYS);
    case 'resolved':
      return friday(addDays(startOfWeek(today), 7 * Math.ceil(left / RESOLVED_A_WEEK)));
  }
}

function planDates(state: AppState, today: DayKey): (d: PlanMilestoneDef) => DayKey {
  const done = courseStats(state).done;
  const lectures = sessionLandings(state, today, PLAN_LINES.filter((l) => !done.has(l.id)).map((l) => Math.max(1, roundsLeft(lessonProgress(state, l, today)))));
  return (d) => planMilestoneProgress(state, d.id).doneAt ?? dueOf(state, d, today, lectures);
}

// ── Putting them on the goal ─────────────────────────────────────────────

export interface MilestonePlan {
  goalId?: string;
  /** Open System Design and DSA milestones from before, which these replace. Reached ones stay. */
  replace: Milestone[];
  add: Milestone[];
  /** Milestones that stay but waited on a replaced one: they wait on the plan milestone due by then instead. */
  repoint: { id: string; title: string; from: string[]; to: string[] }[];
}

/** Set up once: from then on, one you delete stays deleted. */
export function milestonePlan(state: AppState, today: DayKey): MilestonePlan {
  const goal = campaignGoal(state);
  const none: MilestonePlan = { replace: [], add: [], repoint: [] };
  if (!goal) return none;
  const p = readPlan(state, today);
  const mine = p.milestones.filter((m) => m.goalId === goal.id);
  if (mine.some((m) => planMilestoneDef(m.id))) return none;
  const replace = mine.filter((m) => !m.doneAt && (m.id.startsWith('ms_camp_') || /^(HLD|DSA)\b/.test(m.title)));
  const dateOf = planDates(state, today);
  const add = PLAN_MILESTONES.map((d): Milestone => ({ id: d.id, goalId: goal.id, title: d.title, due: dateOf(d), dependsOn: [], link: planMilestoneLink(d.id)!, createdAt: new Date(`${today}T12:00:00`).toISOString() }))
    // What the plan only reaches after the goal's date would be a promise it can't keep.
    .filter((m) => m.due <= goal.target)
    .sort((a, b) => a.due.localeCompare(b.due));
  const gone = new Map(replace.map((m) => [m.id, m]));
  const stand = (d: Milestone) => {
    const track = /^HLD\b/.test(d.title) || d.id.startsWith('ms_camp_hld-') ? 'ms_plan_sd-' : 'ms_plan_dsa-';
    const same = add.filter((m) => m.id.startsWith(track));
    return [...same].reverse().find((m) => m.due <= d.due) ?? same[0];
  };
  const repoint = p.milestones
    .filter((m) => !gone.has(m.id) && m.dependsOn.some((x) => gone.has(x)))
    .map((m) => ({ id: m.id, title: m.title, from: m.dependsOn, to: [...new Set(m.dependsOn.map((x) => (gone.has(x) ? stand(gone.get(x)!)?.id : x)).filter((x): x is string => !!x))] }));
  return { goalId: goal.id, replace, add, repoint };
}

/** Week priorities and planner tasks that pointed at a replaced milestone are cleared. */
export function applyMilestonePlan(state: AppState, today: DayKey): AppState {
  const plan = milestonePlan(state, today);
  if (!plan.goalId || !plan.add.length) return state;
  const p = lifePlanOf(state);
  const gone = new Set(plan.replace.map((m) => m.id));
  const to = new Map(plan.repoint.map((r) => [r.id, r.to]));
  const milestones = [...p.milestones.filter((m) => !gone.has(m.id)).map((m) => (to.has(m.id) ? { ...m, dependsOn: to.get(m.id)! } : m)), ...plan.add];
  const taskLinks = Object.fromEntries(Object.entries(p.taskLinks).filter(([, m]) => !gone.has(m)));
  const weekLinks = Object.fromEntries(Object.entries(p.weekLinks).map(([w, ids]) => [w, ids.map((id) => (gone.has(id) ? '' : id))]));
  return { ...state, lifePlan: { ...p, milestones, taskLinks, weekLinks } };
}

/** New dates from today for plan milestones when one has passed. A date only ever moves later. */
export function lateMilestones(state: AppState, goalId: string, today: DayKey): { id: string; due: DayKey }[] {
  const open = readPlan(state, today).milestones.filter((m) => m.goalId === goalId && !m.doneAt && m.link?.kind === 'plan');
  if (!open.some((m) => m.due < today)) return [];
  const dateOf = planDates(state, today);
  return open.map((m) => ({ id: m.id, was: m.due, due: dateOf(planMilestoneDef(m.id)!) })).filter((m) => m.due > m.was);
}

export function redateMilestones(state: AppState, goalId: string, ctx: Ctx): AppState {
  const due = new Map(lateMilestones(state, goalId, ctx.today).map((m) => [m.id, m.due]));
  if (!due.size) return state;
  const p = lifePlanOf(state);
  return { ...state, lifePlan: { ...p, milestones: p.milestones.map((m) => (due.has(m.id) ? { ...m, due: due.get(m.id)! } : m)) } };
}
