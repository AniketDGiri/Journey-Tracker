import type { AppState, DayKey } from '../domain/types';
import { MAX_FOCUS, MAX_PRIMARY, emptyLifePlan, type AreaTone, type GoalMeasure, type GoalState, type GoalType, type LifeArea, type LifeGoal, type LifePlanState, type Milestone, type MilestoneLink, type MonthKey, type Priority } from '../domain/lifePlan';
import { addDays, diffDays, endOfMonth, isDayKey } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';

/**
 * The Life plan: areas → goals → milestones. Writing is plain editing; what a goal's status and
 * progress are is always worked out here, from its milestones, dates and measured numbers, so it
 * can't drift from what actually happened.
 */

export const lifePlanOf = (state: AppState): LifePlanState => state.lifePlan ?? emptyLifePlan();

function withPlan(state: AppState, fn: (p: LifePlanState) => LifePlanState): AppState {
  return { ...state, lifePlan: fn(lifePlanOf(state)) };
}

const clip = (s: string, n: number) => s.trim().slice(0, n);
export const monthOf = (day: DayKey): MonthKey => day.slice(0, 7);
export const monthStart = (m: MonthKey): DayKey => `${m}-01`;
export const monthEnd = (m: MonthKey): DayKey => endOfMonth(monthStart(m));
const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

// ── Areas ────────────────────────────────────────────────────────────────

export function addArea(state: AppState, input: { name: string; tone: AreaTone; objective?: string }): { state: AppState; id: string } {
  const name = clip(input.name, 60);
  if (!name) throw new ActionError('Name the area.');
  if (lifePlanOf(state).areas.some((a) => !a.archived && a.name.toLowerCase() === name.toLowerCase())) throw new ActionError('There is already an area with that name.');
  const area: LifeArea = { id: uid('area'), name, tone: input.tone, objective: clip(input.objective ?? '', 300) };
  return { state: withPlan(state, (p) => ({ ...p, areas: [...p.areas, area] })), id: area.id };
}

export function updateArea(state: AppState, id: string, patch: { name?: string; tone?: AreaTone; objective?: string; archived?: boolean }): AppState {
  const p = lifePlanOf(state);
  const a = p.areas.find((x) => x.id === id);
  if (!a) throw new ActionError('That area no longer exists.');
  const name = patch.name !== undefined ? clip(patch.name, 60) : a.name;
  if (!name) throw new ActionError('An area needs a name.');
  if (p.areas.some((x) => x.id !== id && !x.archived && x.name.toLowerCase() === name.toLowerCase())) throw new ActionError('There is already an area with that name.');
  if (patch.archived && p.goals.some((g) => g.areaId === id && liveGoal(g))) throw new ActionError('Move or archive this area’s active goals first.');
  return withPlan(state, (pp) => ({
    ...pp,
    areas: pp.areas.map((x) => {
      if (x.id !== id) return x;
      const { archived: _a, ...rest } = x;
      return { ...rest, name, tone: patch.tone ?? x.tone, objective: patch.objective !== undefined ? clip(patch.objective, 300) : x.objective, ...((patch.archived ?? x.archived) ? { archived: true as const } : {}) };
    }),
  }));
}

// ── Goals ────────────────────────────────────────────────────────────────

export interface GoalInput {
  areaId: string;
  title: string;
  description: string;
  type: GoalType;
  priority: Priority;
  start: MonthKey;
  target: DayKey;
  outcome: string;
  measure?: GoalMeasure | null;
  dependsOn: string[];
}

const liveGoal = (g: LifeGoal) => g.state === 'active' || g.state === 'paused';

function checkGoal(p: LifePlanState, input: GoalInput, id?: string): GoalInput {
  const title = clip(input.title, 200);
  if (!title) throw new ActionError('Name the goal.');
  if (!p.areas.some((a) => a.id === input.areaId)) throw new ActionError('Pick a life area.');
  if (!isMonth(input.start)) throw new ActionError('Pick the month work starts.');
  if (!isDayKey(input.target)) throw new ActionError('Pick a target date.');
  if (input.target < monthStart(input.start)) throw new ActionError('The target date is before the start month.');
  let measure = input.measure ?? undefined;
  if (measure) {
    const n = (x: number) => Number.isFinite(x);
    if (!n(measure.start) || !n(measure.target) || !n(measure.current)) throw new ActionError('Measured goals need numbers for start, target and now.');
    if (measure.start === measure.target) throw new ActionError('Start and target can’t be the same number.');
    measure = { ...measure, unit: clip(measure.unit, 20) };
  }
  const deps = [...new Set(input.dependsOn)].filter((d) => d !== id && p.goals.some((g) => g.id === d));
  // No circles: a goal can't (through others) depend on itself.
  if (id) for (const d of deps) if (dependsOnGoal(p, d, id)) throw new ActionError('That would make goals depend on each other in a circle.');
  return { ...input, title, description: clip(input.description, 1000), outcome: clip(input.outcome, 500), measure: measure ?? null, dependsOn: deps };
}

/** Whether goal `from` depends (directly or through others) on goal `on`. */
function dependsOnGoal(p: LifePlanState, from: string, on: string, seen = new Set<string>()): boolean {
  if (from === on) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return (p.goals.find((g) => g.id === from)?.dependsOn ?? []).some((d) => dependsOnGoal(p, d, on, seen));
}

const toGoalFields = (c: GoalInput) => {
  const { measure, ...rest } = c;
  return { ...rest, ...(measure ? { measure } : {}) };
};

export function addGoal(state: AppState, input: GoalInput, ctx: Ctx): { state: AppState; id: string } {
  const p = lifePlanOf(state);
  const c = checkGoal(p, input);
  const g: LifeGoal = { id: uid('goal'), ...toGoalFields(c), state: 'active', createdAt: ctx.now, updatedAt: ctx.now };
  return { state: withPlan(state, (pp) => ({ ...pp, goals: [...pp.goals, g] })), id: g.id };
}

export function updateGoal(state: AppState, id: string, input: GoalInput, ctx: Ctx): AppState {
  const p = lifePlanOf(state);
  const g = p.goals.find((x) => x.id === id);
  if (!g) throw new ActionError('That goal no longer exists.');
  const c = checkGoal(p, input, id);
  return withPlan(state, (pp) => ({
    ...pp,
    goals: pp.goals.map((x) => {
      if (x.id !== id) return x;
      const { measure: _m, ...base } = x;
      return { ...base, ...toGoalFields(c), updatedAt: ctx.now };
    }),
  }));
}

/** Updates only the measured number ("now"). */
export function setMeasureNow(state: AppState, id: string, current: number, ctx: Ctx): AppState {
  const g = lifePlanOf(state).goals.find((x) => x.id === id);
  if (!g?.measure) throw new ActionError('That goal isn’t measured by a number.');
  if (!Number.isFinite(current)) throw new ActionError('Enter a number.');
  return withPlan(state, (pp) => ({ ...pp, goals: pp.goals.map((x) => (x.id === id && x.measure ? { ...x, measure: { ...x.measure, current }, updatedAt: ctx.now } : x)) }));
}

export function setGoalState(state: AppState, id: string, s: GoalState, ctx: Ctx): AppState {
  if (!lifePlanOf(state).goals.some((x) => x.id === id)) throw new ActionError('That goal no longer exists.');
  return withPlan(state, (pp) => ({ ...pp, goals: pp.goals.map((x) => (x.id === id ? { ...x, state: s, updatedAt: ctx.now } : x)) }));
}

/** Achieved (on `day`, today by default) or reopened (null). */
export function setGoalDone(state: AppState, id: string, day: DayKey | null, ctx: Ctx): AppState {
  if (!lifePlanOf(state).goals.some((x) => x.id === id)) throw new ActionError('That goal no longer exists.');
  if (day && day > ctx.today) throw new ActionError('That day hasn’t come yet.');
  return withPlan(state, (pp) => ({
    ...pp,
    goals: pp.goals.map((x) => {
      if (x.id !== id) return x;
      const { doneAt: _d, ...rest } = x;
      return day ? { ...rest, doneAt: day, updatedAt: ctx.now } : { ...rest, updatedAt: ctx.now };
    }),
  }));
}

/** Deletes a goal with its milestones; other goals stop depending on it. */
export function deleteGoal(state: AppState, id: string): AppState {
  return withPlan(state, (pp) => {
    const gone = new Set(pp.milestones.filter((m) => m.goalId === id).map((m) => m.id));
    return {
      ...pp,
      goals: pp.goals.filter((g) => g.id !== id).map((g) => (g.dependsOn.includes(id) ? { ...g, dependsOn: g.dependsOn.filter((d) => d !== id) } : g)),
      milestones: pp.milestones.filter((m) => !gone.has(m.id)).map((m) => (m.dependsOn.some((d) => gone.has(d)) ? { ...m, dependsOn: m.dependsOn.filter((d) => !gone.has(d)) } : m)),
    };
  });
}

/** Moves a goal by whole months: its start, target and open milestones all shift together. */
export function shiftGoal(state: AppState, id: string, months: number, ctx: Ctx): AppState {
  const g = lifePlanOf(state).goals.find((x) => x.id === id);
  if (!g) throw new ActionError('That goal no longer exists.');
  if (!Number.isInteger(months) || !months) return state;
  const shiftDay = (d: DayKey) => {
    const [y, m, dd] = d.split('-').map(Number);
    const t = new Date(y, m - 1 + months, 1);
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    // The last day of a month stays the last day (a monthly milestone stays monthly).
    if (dd === new Date(y, m, 0).getDate()) return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${last}`;
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
  };
  return withPlan(state, (pp) => ({
    ...pp,
    goals: pp.goals.map((x) => (x.id === id ? { ...x, start: monthOf(shiftDay(monthStart(x.start))), target: shiftDay(x.target), updatedAt: ctx.now } : x)),
    milestones: pp.milestones.map((m) => (m.goalId === id && !m.doneAt ? { ...m, due: shiftDay(m.due) } : m)),
  }));
}

// ── Milestones ───────────────────────────────────────────────────────────

export interface MilestoneInput {
  title: string;
  due: DayKey;
  dependsOn: string[];
  /** Study work it stands for (null = none). */
  link?: MilestoneLink | null;
}

function checkMilestone(p: LifePlanState, input: MilestoneInput, id?: string): MilestoneInput {
  const title = clip(input.title, 200);
  if (!title) throw new ActionError('Name the milestone.');
  if (!isDayKey(input.due)) throw new ActionError('Pick when it’s due.');
  const deps = [...new Set(input.dependsOn)].filter((d) => d !== id && p.milestones.some((m) => m.id === d));
  if (id) for (const d of deps) if (milestoneDependsOn(p, d, id)) throw new ActionError('That would make milestones depend on each other in a circle.');
  return { title, due: input.due, dependsOn: deps, link: input.link ?? null };
}

function milestoneDependsOn(p: LifePlanState, from: string, on: string, seen = new Set<string>()): boolean {
  if (from === on) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return (p.milestones.find((m) => m.id === from)?.dependsOn ?? []).some((d) => milestoneDependsOn(p, d, on, seen));
}

export function addMilestone(state: AppState, goalId: string, input: MilestoneInput, ctx: Ctx): { state: AppState; id: string } {
  const p = lifePlanOf(state);
  if (!p.goals.some((g) => g.id === goalId)) throw new ActionError('That goal no longer exists.');
  const { link, ...c } = checkMilestone(p, input);
  const m: Milestone = { id: uid('ms'), goalId, ...c, ...(link ? { link } : {}), createdAt: ctx.now };
  return { state: withPlan(state, (pp) => ({ ...pp, milestones: [...pp.milestones, m] })), id: m.id };
}

export function updateMilestone(state: AppState, id: string, input: MilestoneInput): AppState {
  const p = lifePlanOf(state);
  if (!p.milestones.some((m) => m.id === id)) throw new ActionError('That milestone no longer exists.');
  const { link, ...c } = checkMilestone(p, input, id);
  return withPlan(state, (pp) => ({
    ...pp,
    milestones: pp.milestones.map((m) => {
      if (m.id !== id) return m;
      const { link: _l, ...rest } = m;
      return { ...rest, ...c, ...(link ? { link } : {}) };
    }),
  }));
}

/** Done (on `day`, never a future one) or open again (null). Unmet dependencies block ticking. */
export function setMilestoneDone(state: AppState, id: string, day: DayKey | null, ctx: Ctx): AppState {
  const p = lifePlanOf(state);
  const m = p.milestones.find((x) => x.id === id);
  if (!m) throw new ActionError('That milestone no longer exists.');
  if (day) {
    if (m.link?.kind === 'plan') throw new ActionError('This one ticks itself once the work is done.');
    if (day > ctx.today) throw new ActionError('That day hasn’t come yet.');
    const waiting = m.dependsOn.map((d) => p.milestones.find((x) => x.id === d)).filter((x): x is Milestone => !!x && !x.doneAt);
    if (waiting.length) throw new ActionError(`Finish “${waiting[0].title}” first.`);
  }
  return withPlan(state, (pp) => ({
    ...pp,
    milestones: pp.milestones.map((x) => {
      if (x.id !== id) return x;
      const { doneAt: _d, ...rest } = x;
      return day ? { ...rest, doneAt: day } : rest;
    }),
  }));
}

export function deleteMilestone(state: AppState, id: string): AppState {
  return withPlan(state, (pp) => ({
    ...pp,
    milestones: pp.milestones.filter((m) => m.id !== id).map((m) => (m.dependsOn.includes(id) ? { ...m, dependsOn: m.dependsOn.filter((d) => d !== id) } : m)),
  }));
}

// ── Reading: progress and status ─────────────────────────────────────────

export type GoalStatus = 'done' | 'delayed' | 'at-risk' | 'in-progress' | 'upcoming' | 'paused' | 'dropped' | 'archived';

export const STATUS_META: Record<GoalStatus, { label: string; hex: string; text: string; dot: string }> = {
  done: { label: 'Done', hex: '#10b981', text: 'text-jade', dot: 'bg-jade' },
  'in-progress': { label: 'In progress', hex: '#3b82f6', text: 'text-arc-soft', dot: 'bg-arc' },
  'at-risk': { label: 'At risk', hex: '#f59e0b', text: 'text-ember-soft', dot: 'bg-ember' },
  delayed: { label: 'Delayed', hex: '#f43f5e', text: 'text-rose', dot: 'bg-rose' },
  upcoming: { label: 'Upcoming', hex: '#8b5cf6', text: 'text-violet-soft', dot: 'bg-violet' },
  paused: { label: 'Paused', hex: '#64748b', text: 'text-ink-muted', dot: 'bg-ink-faint' },
  dropped: { label: 'Dropped', hex: '#475569', text: 'text-ink-faint', dot: 'bg-ink-faint' },
  archived: { label: 'Archived', hex: '#475569', text: 'text-ink-faint', dot: 'bg-ink-faint' },
};

export interface GoalView {
  goal: LifeGoal;
  area?: LifeArea;
  milestones: Milestone[];
  /** 0–1, from what was achieved (milestones, or the measured number). */
  progress: number;
  /** 0–1: how far along the time from start to target is. */
  elapsed: number;
  status: GoalStatus;
  /** The first open milestone whose dependencies are done. */
  next?: Milestone;
  overdue: Milestone[];
  /** Goals it depends on that aren't achieved yet. */
  waitingOn: LifeGoal[];
  /** Active and started, with nothing left to do next (no open milestone, no number to move). */
  noNextAction: boolean;
  /** Why it is at risk or delayed, in a few words. */
  reason?: string;
}

/** Share of milestones done, or how far the number has moved from start to target. */
export function goalProgress(goal: LifeGoal, milestones: Milestone[]): number {
  if (goal.doneAt) return 1;
  if (goal.measure) {
    const { start, target, current } = goal.measure;
    return Math.max(0, Math.min(1, (current - start) / (target - start)));
  }
  if (!milestones.length) return 0;
  // A linked milestone part-way through its study work counts for that part.
  return milestones.reduce((n, m) => n + (m.doneAt ? 1 : (m.auto?.progress ?? 0)), 0) / milestones.length;
}

/** Behind schedule by more than this share of the goal counts as at risk. */
const RISK_GAP = 0.25;

export function goalView(p: LifePlanState, goal: LifeGoal, today: DayKey): GoalView {
  const milestones = p.milestones.filter((m) => m.goalId === goal.id).sort((a, b) => a.due.localeCompare(b.due) || a.createdAt.localeCompare(b.createdAt));
  const progress = goalProgress(goal, milestones);
  const from = monthStart(goal.start);
  const span = Math.max(1, diffDays(from, goal.target));
  const elapsed = Math.max(0, Math.min(1, diffDays(from, today) / span));
  const open = milestones.filter((m) => !m.doneAt);
  const ready = (m: Milestone) => m.dependsOn.every((d) => p.milestones.find((x) => x.id === d)?.doneAt);
  const next = open.find(ready) ?? open[0];
  const overdue = open.filter((m) => m.due < today);
  const waitingOn = goal.dependsOn.map((d) => p.goals.find((g) => g.id === d)).filter((g): g is LifeGoal => !!g && !g.doneAt);
  const achieved = !!goal.doneAt || (progress >= 1 && (!!goal.measure || milestones.length > 0));
  const started = from <= today;
  let status: GoalStatus;
  let reason: string | undefined;
  if (goal.state === 'dropped' || goal.state === 'archived') status = goal.state;
  else if (achieved) status = 'done';
  else if (goal.state === 'paused') status = 'paused';
  else if (!started || goal.type === 'future') status = 'upcoming';
  else if (goal.target < today) {
    status = 'delayed';
    reason = `Target was ${goal.target}`;
  } else if (overdue.length) {
    status = 'delayed';
    reason = `${overdue.length} milestone${overdue.length > 1 ? 's' : ''} overdue`;
  } else if (progress < elapsed - RISK_GAP) {
    status = 'at-risk';
    reason = `${Math.round(progress * 100)}% done, ${Math.round(elapsed * 100)}% of the time gone`;
  } else if (diffDays(today, goal.target) <= 30 && progress < 0.75) {
    status = 'at-risk';
    reason = 'Due within a month';
  } else status = 'in-progress';
  // Flagged on its own (the "no next step" list), without changing the status.
  const noNextAction = (status === 'in-progress' || status === 'at-risk' || status === 'delayed') && !next && !goal.measure;
  return { goal, area: p.areas.find((a) => a.id === goal.areaId), milestones, progress, elapsed, status, next, overdue, waitingOn, noNextAction, reason };
}

/** Goals that touch `year` (start ≤ December and target ≥ January), with their views. */
export function goalsInYear(p: LifePlanState, year: number, today: DayKey): GoalView[] {
  const y = String(year);
  return p.goals.filter((g) => g.start <= `${y}-12` && g.target >= `${y}-01-01`).map((g) => goalView(p, g, today));
}

const TYPE_RANK: Record<GoalType, number> = { primary: 0, secondary: 1, maintenance: 2, future: 3 };
const PRIORITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const STATUS_RANK: Record<GoalStatus, number> = { delayed: 0, 'at-risk': 1, 'in-progress': 2, upcoming: 3, paused: 4, done: 5, dropped: 6, archived: 7 };

/** Most important first: type, then priority, then whatever needs attention, then soonest target. */
export const byImportance = (a: GoalView, b: GoalView) =>
  TYPE_RANK[a.goal.type] - TYPE_RANK[b.goal.type] || PRIORITY_RANK[a.goal.priority] - PRIORITY_RANK[b.goal.priority] || STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.goal.target.localeCompare(b.goal.target);

/** Counted as "on your plate": being worked on now. */
export const isActive = (v: GoalView) => v.status === 'in-progress' || v.status === 'at-risk' || v.status === 'delayed';
/** Counted in totals: not dropped or archived. */
export const isCounted = (v: GoalView) => v.status !== 'dropped' && v.status !== 'archived';

export interface YearSummary {
  total: number;
  done: number;
  inProgress: number;
  delayed: number;
  atRisk: number;
  upcoming: number;
  paused: number;
  /** Average progress across counted goals, 0–1. */
  completion: number;
  activePrimary: number;
  activeFocus: number;
  overloaded: string | undefined;
}

export function summarize(views: GoalView[]): YearSummary {
  const counted = views.filter(isCounted);
  const n = (s: GoalStatus) => counted.filter((v) => v.status === s).length;
  const active = counted.filter(isActive);
  const activePrimary = active.filter((v) => v.goal.type === 'primary').length;
  const activeFocus = active.filter((v) => v.goal.type === 'primary' || v.goal.type === 'secondary').length;
  const overloaded =
    activePrimary > MAX_PRIMARY
      ? `${activePrimary} primary goals are active at once. More than ${MAX_PRIMARY} usually means none get full attention: pause one or make it secondary.`
      : activeFocus > MAX_FOCUS
        ? `${activeFocus} primary and secondary goals are active at once. Above ${MAX_FOCUS}, things start to slip: pause or park the least important.`
        : undefined;
  return {
    total: counted.length,
    done: n('done'),
    inProgress: n('in-progress'),
    delayed: n('delayed'),
    atRisk: n('at-risk'),
    upcoming: n('upcoming'),
    paused: n('paused'),
    completion: counted.length ? counted.reduce((s, v) => s + v.progress, 0) / counted.length : 0,
    activePrimary,
    activeFocus,
    overloaded,
  };
}

/** Open milestones due from `from` for `days` days (soonest first), across live goals. */
export function upcomingMilestones(p: LifePlanState, from: DayKey, days: number): { m: Milestone; goal: LifeGoal }[] {
  const to = addDays(from, days);
  return p.milestones
    .filter((m) => !m.doneAt && m.due >= from && m.due <= to)
    .map((m) => ({ m, goal: p.goals.find((g) => g.id === m.goalId)! }))
    .filter((x) => x.goal && liveGoal(x.goal) && !x.goal.doneAt)
    .sort((a, b) => a.m.due.localeCompare(b.m.due));
}

/** Open milestones already past their due day, across live goals. */
export function overdueMilestones(p: LifePlanState, today: DayKey): { m: Milestone; goal: LifeGoal }[] {
  return p.milestones
    .filter((m) => !m.doneAt && m.due < today)
    .map((m) => ({ m, goal: p.goals.find((g) => g.id === m.goalId)! }))
    .filter((x) => x.goal && x.goal.state === 'active' && !x.goal.doneAt)
    .sort((a, b) => a.m.due.localeCompare(b.m.due));
}

/** Milestones due in a month, any state. */
export function milestonesInMonth(p: LifePlanState, month: MonthKey): { m: Milestone; goal: LifeGoal }[] {
  return p.milestones
    .filter((m) => monthOf(m.due) === month)
    .map((m) => ({ m, goal: p.goals.find((g) => g.id === m.goalId)! }))
    .filter((x) => x.goal && x.goal.state !== 'dropped' && x.goal.state !== 'archived')
    .sort((a, b) => a.m.due.localeCompare(b.m.due));
}
