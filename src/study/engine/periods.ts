import type { AppState, DayKey } from '../domain/types';
import type { EventKind, LifeEvent, LifeGoal, Milestone } from '../domain/lifePlan';
import { addDays, daysBetween, endOfMonth, isDayKey, startOfWeek } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';
import { dayPlan, keptMinutes, setOutcome, weekPlan } from './productivity';
import { minutesByDay } from './studytime';
import { readPlan } from './lifePlanRead';
import { addTodo } from './todos';
import { goalView, isCounted, lifePlanOf, monthEnd, monthOf, monthStart, setMilestoneDone, type GoalView } from './lifePlan';

/**
 * Month and week planning on top of the Planner: what the month's goals and milestones are, the
 * calendar, and how planned compares with done. Everything here is read from what was planned and
 * ticked (tasks, milestones, outcomes) or logged (study time, workouts); nothing is typed twice.
 */

const withLife = (state: AppState, fn: (p: ReturnType<typeof lifePlanOf>) => ReturnType<typeof lifePlanOf>): AppState => ({ ...state, lifePlan: fn(lifePlanOf(state)) });

// ── Calendar events ──────────────────────────────────────────────────────

export function addEvent(state: AppState, input: { date: DayKey; title: string; kind: EventKind; areaId?: string }, ctx: Ctx): AppState {
  const title = input.title.trim().slice(0, 200);
  if (!title) throw new ActionError('Name the event.');
  if (!isDayKey(input.date)) throw new ActionError('Pick a date.');
  const e: LifeEvent = { id: uid('ev'), date: input.date, title, kind: input.kind, ...(input.areaId ? { areaId: input.areaId } : {}), createdAt: ctx.now };
  return withLife(state, (p) => ({ ...p, events: [...p.events, e] }));
}

export function deleteEvent(state: AppState, id: string): AppState {
  return withLife(state, (p) => ({ ...p, events: p.events.filter((e) => e.id !== id) }));
}

export const eventsBetween = (state: AppState, from: DayKey, to: DayKey) =>
  lifePlanOf(state)
    .events.filter((e) => e.date >= from && e.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));

// ── Weekly actions: tasks for milestones ─────────────────────────────────

/** Puts a task for `milestoneId` on `day` in the Planner, linked to it (so its time counts for the goal's area). */
export function planTaskFor(state: AppState, milestoneId: string, day: DayKey, ctx: Ctx, min = 60): AppState {
  const p = lifePlanOf(state);
  const m = p.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new ActionError('That milestone no longer exists.');
  const goal = p.goals.find((g) => g.id === m.goalId);
  const area = goal?.areaId === 'family' || goal?.areaId === 'fitness' || goal?.areaId === 'travel' ? 'personal' : 'work';
  const before = new Set(dayPlan(state, day).tasks.map((t) => t.id));
  const next = addTodo(state, { title: m.title, area, date: day, min }, ctx);
  const task = dayPlan(next, day).tasks.find((t) => !before.has(t.id));
  if (!task) return next;
  return withLife(next, (pp) => ({ ...pp, taskLinks: { ...pp.taskLinks, [task.id]: milestoneId } }));
}

export const milestoneOfTask = (state: AppState, taskId: string): Milestone | undefined => {
  const p = lifePlanOf(state);
  const id = p.taskLinks[taskId];
  return id ? p.milestones.find((m) => m.id === id) : undefined;
};

// ── Week priorities linked to milestones ─────────────────────────────────

/** Makes a milestone one of the week's three priorities (the first free one, or `index`). */
export function prioritizeMilestone(state: AppState, weekDay: DayKey, milestoneId: string, ctx: Ctx, index?: number): AppState {
  const week = startOfWeek(weekDay);
  const p = lifePlanOf(state);
  const m = p.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new ActionError('That milestone no longer exists.');
  const links = [...(p.weekLinks[week] ?? ['', '', ''])];
  if (links.includes(milestoneId)) throw new ActionError('It is already one of this week’s priorities.');
  const outcomes = weekPlan(state, week).outcomes;
  const at = index ?? [0, 1, 2].find((i) => !outcomes[i]?.text.trim());
  if (at === undefined) throw new ActionError('This week already has three priorities. Clear one first.');
  links[at] = milestoneId;
  let next = setOutcome(state, 'week', week, at, { text: m.title, done: !!m.doneAt }, ctx);
  next = withLife(next, (pp) => ({ ...pp, weekLinks: { ...pp.weekLinks, [week]: links } }));
  return next;
}

/** The milestone behind week priority `index`, if it is still that priority (same text). */
export function weekPriorityMilestone(state: AppState, weekDay: DayKey, index: number): Milestone | undefined {
  const week = startOfWeek(weekDay);
  const p = lifePlanOf(state);
  const id = p.weekLinks[week]?.[index];
  if (!id) return undefined;
  const m = p.milestones.find((x) => x.id === id);
  const text = weekPlan(state, week).outcomes[index]?.text.trim();
  return m && text === m.title ? m : undefined;
}

/** Ticks a milestone, and the week priority it stands for if there is one this week. */
export function tickMilestone(state: AppState, milestoneId: string, done: boolean, ctx: Ctx): AppState {
  let next = setMilestoneDone(state, milestoneId, done ? ctx.today : null, ctx);
  const week = startOfWeek(ctx.today);
  const i = (lifePlanOf(next).weekLinks[week] ?? []).indexOf(milestoneId);
  if (i >= 0 && weekPriorityMilestone(next, week, i)) next = setOutcome(next, 'week', week, i, { done }, ctx);
  return next;
}

// ── Month report ─────────────────────────────────────────────────────────

export interface MonthReport {
  month: string;
  /** Goals worked on in the month (started by its end, target not before its start), most important first. */
  goals: GoalView[];
  milestones: { m: Milestone; goal: LifeGoal }[];
  milestonesDone: number;
  tasksPlanned: number;
  tasksDone: number;
  outcomesSet: number;
  outcomesDone: number;
  /** Milestones done in the month, and goals achieved in it. */
  achievements: string[];
  /** Open milestones of the month that are now past due: what to carry forward. */
  carry: { m: Milestone; goal: LifeGoal }[];
  /** By area: milestones due in the month, and how many are done. */
  byArea: { areaId: string; due: number; done: number }[];
}

export function monthReport(state: AppState, month: string, today: DayKey): MonthReport {
  const p = readPlan(state, today);
  const from = monthStart(month);
  const to = monthEnd(month);
  const goals = p.goals
    .filter((g) => g.start <= month && g.target >= from)
    .map((g) => goalView(p, g, today))
    .filter(isCounted);
  const milestones = p.milestones
    .filter((m) => m.due >= from && m.due <= to)
    .map((m) => ({ m, goal: p.goals.find((g) => g.id === m.goalId)! }))
    .filter((x) => x.goal && x.goal.state !== 'dropped' && x.goal.state !== 'archived')
    .sort((a, b) => a.m.due.localeCompare(b.m.due));
  let tasksPlanned = 0;
  let tasksDone = 0;
  for (const d of daysBetween(from, to)) {
    const t = dayPlan(state, d).tasks;
    tasksPlanned += t.length;
    tasksDone += t.filter((x) => x.done).length;
  }
  const outcomes = (state.productivity?.months[from]?.outcomes ?? []).filter((o) => o.text.trim());
  const doneIn = (d?: string) => !!d && d >= from && d <= to;
  const achievements = [
    ...p.goals.filter((g) => doneIn(g.doneAt)).map((g) => `Achieved: ${g.title}`),
    ...p.milestones.filter((m) => doneIn(m.doneAt)).map((m) => m.title),
  ];
  const carry = milestones.filter((x) => !x.m.doneAt && x.m.due < today);
  const areas = new Map<string, { due: number; done: number }>();
  for (const { m, goal } of milestones) {
    const a = areas.get(goal.areaId) ?? { due: 0, done: 0 };
    a.due++;
    if (m.doneAt) a.done++;
    areas.set(goal.areaId, a);
  }
  return {
    month,
    goals,
    milestones,
    milestonesDone: milestones.filter((x) => x.m.doneAt).length,
    tasksPlanned,
    tasksDone,
    outcomesSet: outcomes.length,
    outcomesDone: outcomes.filter((o) => o.done).length,
    achievements,
    carry,
    byArea: [...areas.entries()].map(([areaId, v]) => ({ areaId, ...v })),
  };
}

/** Moves open milestones to the end of the next month (carry forward). */
export function carryMilestones(state: AppState, ids: string[]): AppState {
  const set = new Set(ids);
  return withLife(state, (p) => ({
    ...p,
    milestones: p.milestones.map((m) => {
      if (!set.has(m.id) || m.doneAt) return m;
      const next = monthOf(addDays(endOfMonth(m.due), 1));
      return { ...m, due: monthEnd(next) };
    }),
  }));
}

// ── Week report ──────────────────────────────────────────────────────────

export interface WeekDay {
  day: DayKey;
  tasksPlanned: number;
  tasksDone: number;
  milestones: { m: Milestone; goal: LifeGoal }[];
  events: LifeEvent[];
  /** Focus minutes kept (blocks ticked). */
  keptMin: number;
  studyMin: number;
  workoutMin: number;
}

export interface WeekReport {
  start: DayKey;
  days: WeekDay[];
  /** Tasks + milestones due this week. */
  planned: number;
  completed: number;
  /** Planned items on days already gone, not done. */
  missed: number;
  /** Still open (missed, or due later this week). */
  open: number;
  milestonesDue: number;
  milestonesDone: number;
  /** Minutes by life area: tasks for milestones go to their goal's area; study time to Learning; workouts to Fitness. */
  timeByArea: { key: string; label: string; min: number; areaId?: string }[];
}

/** The area that a kind of logged time belongs to: the default area by id, else one whose name matches. */
function areaFor(p: ReturnType<typeof lifePlanOf>, id: string, word: RegExp): string | undefined {
  return p.areas.find((a) => a.id === id && !a.archived)?.id ?? p.areas.find((a) => !a.archived && word.test(a.name))?.id;
}

export function weekReport(state: AppState, weekDay: DayKey, today: DayKey): WeekReport {
  const p = readPlan(state, today);
  const start = startOfWeek(weekDay);
  const end = addDays(start, 6);
  const study = minutesByDay(state);
  const workouts = state.fitness?.logs ?? [];
  const days: WeekDay[] = daysBetween(start, end).map((day) => {
    const tasks = dayPlan(state, day).tasks;
    return {
      day,
      tasksPlanned: tasks.length,
      tasksDone: tasks.filter((t) => t.done).length,
      milestones: p.milestones
        .filter((m) => m.due === day)
        .map((m) => ({ m, goal: p.goals.find((g) => g.id === m.goalId)! }))
        .filter((x) => x.goal && x.goal.state !== 'dropped' && x.goal.state !== 'archived'),
      events: p.events.filter((e) => e.date === day),
      keptMin: keptMinutes(state, day).all,
      studyMin: study.get(day) ?? 0,
      workoutMin: workouts.filter((l) => l.date === day).reduce((n, l) => n + (l.durationMin ?? 0) + (l.cardioMin ?? 0), 0),
    };
  });
  const ms = days.flatMap((d) => d.milestones);
  const planned = days.reduce((n, d) => n + d.tasksPlanned, 0) + ms.length;
  const completed = days.reduce((n, d) => n + d.tasksDone, 0) + ms.filter((x) => x.m.doneAt).length;
  const missed = days.filter((d) => d.day < today).reduce((n, d) => n + (d.tasksPlanned - d.tasksDone) + d.milestones.filter((x) => !x.m.doneAt).length, 0);

  // Time by area.
  const byArea = new Map<string, number>();
  const add = (key: string, min: number) => min > 0 && byArea.set(key, (byArea.get(key) ?? 0) + min);
  let other = 0;
  for (const d of days) {
    for (const t of dayPlan(state, d.day).tasks) {
      if (!t.done || !t.min) continue;
      const m = p.milestones.find((x) => x.id === p.taskLinks[t.id]);
      const goal = m && p.goals.find((g) => g.id === m.goalId);
      if (goal) add(goal.areaId, t.min);
      else other += t.min;
    }
  }
  const learning = areaFor(p, 'learning', /learn|skill|study/i);
  const fitness = areaFor(p, 'fitness', /fitness|health/i);
  add(learning ?? 'study', days.reduce((n, d) => n + d.studyMin, 0));
  add(fitness ?? 'workouts', days.reduce((n, d) => n + d.workoutMin, 0));
  const label = (k: string) => p.areas.find((a) => a.id === k)?.name ?? (k === 'study' ? 'Study' : k === 'workouts' ? 'Workouts' : k);
  const timeByArea = [...byArea.entries()].map(([key, min]) => ({ key, label: label(key), min, ...(p.areas.some((a) => a.id === key) ? { areaId: key } : {}) })).sort((a, b) => b.min - a.min);
  if (other > 0) timeByArea.push({ key: 'other', label: 'Other tasks (not linked to a goal)', min: other });

  return {
    start,
    days,
    planned,
    completed,
    missed,
    open: planned - completed,
    milestonesDue: ms.length,
    milestonesDone: ms.filter((x) => x.m.doneAt).length,
    timeByArea,
  };
}

/** The last `n` weeks up to the one containing `weekDay`: share of planned items done, and milestones done in each. */
export function weekTrend(state: AppState, weekDay: DayKey, today: DayKey, n = 8): { start: DayKey; rate: number | null; milestones: number; planned: number }[] {
  const p = readPlan(state, today);
  const last = startOfWeek(weekDay);
  return Array.from({ length: n }, (_, i) => {
    const start = addDays(last, -7 * (n - 1 - i));
    const r = weekReport(state, start, today);
    const end = addDays(start, 6);
    const milestones = p.milestones.filter((m) => m.doneAt && m.doneAt >= start && m.doneAt <= end).length;
    return { start, rate: r.planned ? r.completed / r.planned : null, milestones, planned: r.planned };
  });
}
