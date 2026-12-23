import type { AppState, DayKey } from '../domain/types';
import {
  OUTCOMES,
  defaultCategory,
  emptyDayPlan,
  emptyPeriodPlan,
  emptyProductivity,
  hourKey,
  type BlockCategory,
  type BlockEvent,
  type DayPlan,
  type Outcome,
  type PeriodPlan,
  type PlanTask,
  type ProductivityState,
  type TimeBlock,
} from '../domain/productivity';
import { addDays, daysBetween, diffDays, endOfMonth, startOfMonth, startOfWeek } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';
import { levelInfo, type LevelInfo } from './progression';
import { LIFE_RANKS, lifeRank } from './life';
import { evaluateGoals } from './plan';

/**
 * The Productivity System. Plans are written by hand; XP, rank, streak and quests are all
 * worked out from them, so unticking something takes its XP back by itself.
 */

// ── Reading ──────────────────────────────────────────────────────────────

export const prodOf = (state: AppState): ProductivityState => state.productivity ?? emptyProductivity();
/** Study goal id → the day it was done (null: not done). Cached per state. */
const goalDoneCache = new WeakMap<AppState, Map<string, DayKey | null>>();
function goalsDone(state: AppState): Map<string, DayKey | null> {
  let m = goalDoneCache.get(state);
  if (!m) {
    // When a goal was done doesn't depend on "today"; any day works for the evaluation.
    m = new Map(evaluateGoals(state, '9999-12-31').map((v) => [v.goal.id, v.completedOn ?? null]));
    goalDoneCache.set(state, m);
  }
  return m;
}

/** Was this item or answered question revised on `day`? */
export function revisedOn(state: AppState, rev: { id: string; question?: boolean }, day: DayKey): boolean {
  const history = rev.question ? state.questionReviews?.[rev.id]?.history : state.items.find((i) => i.id === rev.id)?.review.history;
  return !!history?.some((h) => h.date === day);
}

/**
 * A day's plan. A task that stands for a study goal (Week Plan) reads its done-ness from the goal,
 * and one that stands for a revision is done once that revision is recorded on its day;
 * so ticking it in the study section shows here too, and the other way round.
 */
export function dayPlan(state: AppState, day: DayKey): DayPlan {
  const plan = prodOf(state).days[day] ?? emptyDayPlan();
  const meta = state.todos?.meta;
  if (!meta || !plan.tasks.some((t) => meta[t.id]?.goal || meta[t.id]?.revision)) return plan;
  const done = goalsDone(state);
  return {
    ...plan,
    tasks: plan.tasks.map((t): PlanTask => {
      const rev = meta[t.id]?.revision;
      if (rev) {
        const { doneAt: _a, ...rest } = t;
        return revisedOn(state, rev, day) ? { ...rest, done: true, doneAt: day } : { ...rest, done: false };
      }
      const g = meta[t.id]?.goal;
      if (!g || !done.has(g)) return t;
      const on = done.get(g);
      const { doneAt: _a, ...rest } = t;
      return on ? { ...rest, done: true, doneAt: on } : { ...rest, done: false };
    }),
  };
}
export const weekPlan = (state: AppState, day: DayKey): PeriodPlan => prodOf(state).weeks[startOfWeek(day)] ?? emptyPeriodPlan();
export const monthPlan = (state: AppState, day: DayKey): PeriodPlan => prodOf(state).months[startOfMonth(day)] ?? emptyPeriodPlan();

/** The hours on the clock for a day. */
export function clockHours(state: AppState): number[] {
  const p = prodOf(state);
  const out: number[] = [];
  for (let h = p.startHour; h <= p.endHour; h++) out.push(h);
  return out;
}

export function blockAt(plan: DayPlan, hour: number): TimeBlock {
  return plan.blocks[hourKey(hour)] ?? { text: '', cat: defaultCategory(hour) };
}

const filled = (s: string | undefined) => !!s?.trim();

/** Hourly blocks of a day planned before the timeline: back-to-back equal hours as one block. */
function hourlyBlocks(plan: DayPlan): BlockEvent[] {
  const hours = Object.keys(plan.blocks)
    .map(Number)
    .filter((h) => filled(plan.blocks[hourKey(h)].text))
    .sort((a, b) => a - b);
  const out: BlockEvent[] = [];
  for (const h of hours) {
    const b = plan.blocks[hourKey(h)];
    const last = out[out.length - 1];
    // Ticked and unticked hours stay apart, so switching to the timeline keeps every tick.
    if (last && last.end === h * 60 && last.text === b.text && last.cat === b.cat && !!last.done === !!b.done) {
      last.end += 60;
    } else out.push({ id: `h${h}`, start: h * 60, end: h * 60 + 60, text: b.text, cat: b.cat, ...(b.done ? { done: true } : {}) });
  }
  return out;
}

/** The day's time blocks, to the minute, sorted by start. */
export function dayBlocks(state: AppState, day: DayKey): BlockEvent[] {
  return state.timeBlocks?.[day] ?? hourlyBlocks(dayPlan(state, day));
}

/** Replaces a day's time blocks (the day then no longer reads its hourly ones). */
export function writeDayBlocks(state: AppState, day: DayKey, list: BlockEvent[], ctx: Ctx): AppState {
  const p = prodOf(state);
  return {
    ...state,
    timeBlocks: { ...(state.timeBlocks ?? {}), [day]: [...list].sort((a, b) => a.start - b.start) },
    productivity: { ...p, days: { ...p.days, [day]: { ...(p.days[day] ?? emptyDayPlan()), at: ctx.now } } },
  };
}

/** Minutes of blocks kept as planned (all, and deep work). Hourly days count by the hour, as before. */
export function keptMinutes(state: AppState, day: DayKey): { all: number; deep: number } {
  const own = state.timeBlocks?.[day];
  if (own) {
    const done = own.filter((b) => b.done && filled(b.text));
    return { all: done.reduce((n, b) => n + b.end - b.start, 0), deep: done.filter((b) => b.cat === 'deep').reduce((n, b) => n + b.end - b.start, 0) };
  }
  const hours = Object.values(dayPlan(state, day).blocks).filter((b) => b.done && filled(b.text));
  return { all: hours.length * 60, deep: hours.filter((b) => b.cat === 'deep').length * 60 };
}

/**
 * From this day on, a day's three outcomes are its three top-ranked tasks (picked from the to-do
 * list), not free text. Earlier days keep the outcomes written for them, so their XP stays.
 */
export const TASK_OUTCOMES_FROM: DayKey = '2026-12-05';
export const usesTaskOutcomes = (day: DayKey) => day >= TASK_OUTCOMES_FROM;

/** The day's three outcomes: its top three tasks, or (before the cut-over) what was written. */
export function dayOutcomes(state: AppState, day: DayKey): Outcome[] {
  const plan = dayPlan(state, day);
  if (!usesTaskOutcomes(day)) return plan.outcomes;
  const top = plan.tasks.slice(0, OUTCOMES).map((t) => ({ text: t.title, done: t.done }));
  return [...top, ...Array.from({ length: OUTCOMES - top.length }, () => ({ text: '', done: false }))];
}

const reviewed = (r: Record<string, string>) => Object.values(r).filter(filled).length >= 2;

// ── Writing ──────────────────────────────────────────────────────────────

export type Scope = 'day' | 'week' | 'month';

function withProd(state: AppState, fn: (p: ProductivityState) => ProductivityState): AppState {
  return { ...state, productivity: fn(prodOf(state)) };
}

function editDay(state: AppState, day: DayKey, ctx: Ctx, fn: (d: DayPlan) => DayPlan): AppState {
  return withProd(state, (p) => ({ ...p, days: { ...p.days, [day]: { ...fn(p.days[day] ?? emptyDayPlan()), at: ctx.now } } }));
}

function editPeriod(state: AppState, scope: 'week' | 'month', day: DayKey, ctx: Ctx, fn: (d: PeriodPlan) => PeriodPlan): AppState {
  const key = scope === 'week' ? startOfWeek(day) : startOfMonth(day);
  const field = scope === 'week' ? 'weeks' : 'months';
  return withProd(state, (p) => ({ ...p, [field]: { ...p[field], [key]: { ...fn(p[field][key] ?? emptyPeriodPlan()), at: ctx.now } } }));
}

const clip = (s: string, n = 200) => s.slice(0, n);

export function setOutcome(state: AppState, scope: Scope, day: DayKey, index: number, patch: Partial<Outcome>, ctx: Ctx): AppState {
  if (index < 0 || index >= OUTCOMES) throw new ActionError('There are three outcomes.');
  const apply = (list: Outcome[]) => {
    const next = list.length >= OUTCOMES ? [...list] : [...list, ...Array.from({ length: OUTCOMES - list.length }, () => ({ text: '', done: false }))];
    const cur = next[index];
    const text = patch.text !== undefined ? clip(patch.text) : cur.text;
    if (patch.done && !filled(text)) throw new ActionError('Write the outcome first.');
    // Clearing an outcome's text also clears its tick.
    next[index] = { text, done: filled(text) && (patch.done ?? cur.done) };
    return next;
  };
  if (scope === 'day') return editDay(state, day, ctx, (d) => ({ ...d, outcomes: apply(d.outcomes) }));
  return editPeriod(state, scope, day, ctx, (d) => ({ ...d, outcomes: apply(d.outcomes) }));
}

export function setBlock(state: AppState, day: DayKey, hour: number, patch: { text?: string; cat?: BlockCategory; done?: boolean }, ctx: Ctx): AppState {
  return editDay(state, day, ctx, (d) => {
    const cur = blockAt(d, hour);
    const text = patch.text !== undefined ? clip(patch.text, 120) : cur.text;
    if (patch.done && !filled(text)) throw new ActionError('Give the hour a purpose first.');
    if (patch.done && day > ctx.today) throw new ActionError('That hour hasn’t happened yet.');
    const next: TimeBlock = { text, cat: patch.cat ?? cur.cat, ...((patch.done ?? cur.done) && filled(text) ? { done: true } : {}) };
    const blocks = { ...d.blocks };
    // An empty hour on its default category is the same as no entry.
    if (!filled(next.text) && next.cat === defaultCategory(hour)) delete blocks[hourKey(hour)];
    else blocks[hourKey(hour)] = next;
    return { ...d, blocks };
  });
}

function checkMinutes(min: number) {
  if (!Number.isFinite(min) || min < 0 || min > 960) throw new ActionError('Estimate between 0 and 960 minutes.');
}

export function addTask(state: AppState, day: DayKey, input: { title: string; min: number }, ctx: Ctx): AppState {
  const title = clip(input.title.trim(), 160);
  if (!title) throw new ActionError('Name the task.');
  checkMinutes(input.min);
  return editDay(state, day, ctx, (d) => ({ ...d, tasks: [...d.tasks, { id: uid('task'), title, min: Math.round(input.min), done: false }] }));
}

export function updateTask(state: AppState, day: DayKey, id: string, patch: { title?: string; min?: number; done?: boolean }, ctx: Ctx): AppState {
  if (patch.min !== undefined) checkMinutes(patch.min);
  if (patch.title !== undefined && !patch.title.trim()) throw new ActionError('A task needs a name.');
  if (!dayPlan(state, day).tasks.some((t) => t.id === id)) throw new ActionError('That task no longer exists.');
  return editDay(state, day, ctx, (d) => ({
    ...d,
    tasks: d.tasks.map((t): PlanTask => {
      if (t.id !== id) return t;
      const done = patch.done ?? t.done;
      return {
        id: t.id,
        title: patch.title !== undefined ? clip(patch.title.trim(), 160) : t.title,
        min: patch.min !== undefined ? Math.round(patch.min) : t.min,
        done,
        // Done on the day it is ticked (a task planned ahead and done early counts today).
        ...(done ? { doneAt: t.done && t.doneAt ? t.doneAt : day < ctx.today ? day : ctx.today } : {}),
        ...(t.sessionId ? { sessionId: t.sessionId } : {}),
      };
    }),
  }));
}

/** Records (or clears) the study session a task's tick logged. */
export function setTaskSession(state: AppState, day: DayKey, id: string, sessionId: string | undefined, ctx: Ctx): AppState {
  return editDay(state, day, ctx, (d) => ({
    ...d,
    tasks: d.tasks.map((t): PlanTask => {
      if (t.id !== id) return t;
      const { sessionId: _s, ...rest } = t;
      return sessionId ? { ...rest, sessionId } : rest;
    }),
  }));
}

export function removeTask(state: AppState, day: DayKey, id: string, ctx: Ctx): AppState {
  return editDay(state, day, ctx, (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }));
}

/** Unfinished tasks of `from` copied onto `to` (ones with the same name there are skipped). */
export function carryOver(state: AppState, from: DayKey, to: DayKey, ctx: Ctx): AppState {
  const open = dayPlan(state, from).tasks.filter((t) => !t.done);
  const have = new Set(dayPlan(state, to).tasks.map((t) => t.title.toLowerCase()));
  const moving = open.filter((t) => !have.has(t.title.toLowerCase()));
  if (!moving.length) throw new ActionError('Nothing left to carry over.');
  return editDay(state, to, ctx, (d) => ({ ...d, tasks: [...d.tasks, ...moving.map((t) => ({ id: uid('task'), title: t.title, min: t.min, done: false }))] }));
}

export function setDayReview(state: AppState, day: DayKey, field: keyof DayPlan['review'], text: string, ctx: Ctx): AppState {
  return editDay(state, day, ctx, (d) => ({ ...d, review: { ...d.review, [field]: clip(text, 400) } }));
}

export function setPeriodText(state: AppState, scope: 'week' | 'month', day: DayKey, field: 'theme' | keyof PeriodPlan['review'], text: string, ctx: Ctx): AppState {
  return editPeriod(state, scope, day, ctx, (d) => (field === 'theme' ? { ...d, theme: clip(text) } : { ...d, review: { ...d.review, [field]: clip(text, 600) } }));
}

export function setDayHours(state: AppState, day: DayKey, hours: number, ctx: Ctx): AppState {
  if (!Number.isFinite(hours) || hours < 0 || hours > 18) throw new ActionError('Hours should be between 0 and 18.');
  return editDay(state, day, ctx, (d) => ({ ...d, hours: Math.round(hours * 2) / 2 }));
}

export function setProductivitySettings(state: AppState, input: { hoursPerDay?: number; startHour?: number; endHour?: number }): AppState {
  const p = prodOf(state);
  const next = { ...p, ...input };
  if (!(next.hoursPerDay >= 1 && next.hoursPerDay <= 18)) throw new ActionError('Hours a day should be between 1 and 18.');
  if (!(Number.isInteger(next.startHour) && Number.isInteger(next.endHour) && next.startHour >= 0 && next.endHour <= 23 && next.startHour < next.endHour)) {
    throw new ActionError('The day should start before it ends.');
  }
  return { ...state, productivity: next };
}

// ── The day's numbers ────────────────────────────────────────────────────

const WORK: BlockCategory[] = ['deep', 'learning', 'admin'];

export interface DayBudget {
  hours: number;
  /** Hours on the clock with a purpose. */
  scheduled: number;
  byCategory: Record<BlockCategory, number>;
  /** Focus hours (deep work, learning, admin) blocked. */
  focus: number;
  /** Minutes of tasks still open. */
  openMin: number;
  totalMin: number;
  /** Positive: focus hours spare after the open tasks; negative: short. */
  slack: number;
}

export function dayBudget(state: AppState, day: DayKey): DayBudget {
  const plan = dayPlan(state, day);
  const byCategory: Record<BlockCategory, number> = { deep: 0, meetings: 0, learning: 0, admin: 0, break: 0, personal: 0, buffer: 0 };
  // Quarter hours with a purpose: an hour's block fills its four; a task on the clock fills the
  // ones it covers that no block has (work counts as deep work, personal as personal).
  const slots = new Map<number, BlockCategory>();
  // Blocks outside the hours shown (the range was changed later) still count.
  for (const b of dayBlocks(state, day)) {
    if (!filled(b.text)) continue;
    for (let q = Math.floor(b.start / 15); q < Math.ceil(b.end / 15); q++) slots.set(q, b.cat);
  }
  const meta = state.todos?.meta ?? {};
  for (const t of plan.tasks) {
    const m = meta[t.id];
    const start = m?.start ?? (m?.hour !== undefined ? m.hour * 60 : undefined);
    if (start === undefined || !t.min) continue;
    const cat: BlockCategory = m?.area === 'personal' ? 'personal' : 'deep';
    // A task dropped into a buffer uses that time for real work.
    for (let q = Math.floor(start / 15); q < Math.ceil((start + t.min) / 15) && q < 96; q++) if (!slots.has(q) || slots.get(q) === 'buffer') slots.set(q, cat);
  }
  for (const c of slots.values()) byCategory[c] += 0.25;
  const scheduled = slots.size / 4;
  const focus = WORK.reduce((n, c) => n + byCategory[c], 0);
  const openMin = plan.tasks.filter((t) => !t.done).reduce((n, t) => n + t.min, 0);
  const totalMin = plan.tasks.reduce((n, t) => n + t.min, 0);
  return { hours: plan.hours ?? prodOf(state).hoursPerDay, scheduled, byCategory, focus, openMin, totalMin, slack: focus - openMin / 60 };
}

/** Hours for display: "3 h", "1.5 h", "0.75 h". */
export const hoursLabel = (h: number) => `${Number.isInteger(h) ? h : Number(h.toFixed(2))} h`;

// ── Daily Quest ──────────────────────────────────────────────────────────

export type ProdObjectiveId = 'choose' | 'estimate' | 'block' | 'execute' | 'review';

export interface ProdObjective {
  id: ProdObjectiveId;
  label: string;
  detail: string;
  done: boolean;
}

export interface ProdDayQuest {
  day: DayKey;
  objectives: ProdObjective[];
  done: number;
  total: number;
  cleared: boolean;
  perfect: boolean;
  /** Anything written for the day at all. */
  planned: boolean;
}

/** 3 of 5 clears the day: plan it well, or plan it and deliver. */
export const PROD_CLEAR_AT = 3;
export const MIN_BLOCKS = 3;

export function prodDayQuest(state: AppState, day: DayKey): ProdDayQuest {
  const p = prodOf(state).days[day];
  const plan = p ?? emptyDayPlan();
  const outcomes = dayOutcomes(state, day);
  const main = outcomes[0];
  const set = outcomes.filter((o) => filled(o.text));
  const byTask = usesTaskOutcomes(day);
  const budget = dayBudget(state, day);
  const estimated = plan.tasks.length > 0 && plan.tasks.every((t) => t.min > 0);
  const reviewDone = reviewed(plan.review as unknown as Record<string, string>);
  const objectives: ProdObjective[] = [
    {
      id: 'choose',
      label: byTask ? 'Choose: pick the Main Quest task' : 'Choose: name the Main Quest',
      detail: filled(main?.text) ? `${set.length} of ${OUTCOMES} ${byTask ? 'top tasks picked' : 'outcomes named'}` : byTask ? 'The one task that must happen today' : 'The one thing that must happen today',
      done: filled(main?.text),
    },
    {
      id: 'estimate',
      label: 'Estimate: list tasks with minutes',
      detail: plan.tasks.length ? `${plan.tasks.length} task${plan.tasks.length === 1 ? '' : 's'} · ${(budget.totalMin / 60).toFixed(1)} h estimated` : 'Add at least one task with an estimate',
      done: estimated,
    },
    { id: 'block', label: `Block: give ${MIN_BLOCKS}+ hours a purpose`, detail: `${hoursLabel(budget.scheduled)} on the clock`, done: budget.scheduled >= MIN_BLOCKS },
    { id: 'execute', label: 'Execute: complete the Main Quest', detail: main?.done ? 'Done' : filled(main?.text) ? main.text : 'Name it first', done: !!main?.done },
    { id: 'review', label: 'Review: answer 2 of the 3 evening questions', detail: reviewDone ? 'Reviewed' : 'What moved, what got in the way, tomorrow’s first move', done: reviewDone },
  ];
  const done = objectives.filter((o) => o.done).length;
  return { day, objectives, done, total: objectives.length, cleared: done >= PROD_CLEAR_AT, perfect: done === objectives.length, planned: !!p };
}

// ── Weekly Raid & Monthly Gate ───────────────────────────────────────────

export interface PeriodQuest {
  start: DayKey;
  end: DayKey;
  objectives: ProdObjective[];
  done: number;
  total: number;
  cleared: boolean;
  /** Days of the period cleared, and how many it has. */
  clearedDays: number;
  days: number;
  /** Outcomes named / done. */
  named: number;
  achieved: number;
}

export const WEEK_DAYS_TO_CLEAR = 4;
export const MONTH_DAYS_TO_CLEAR = 15;

function periodQuest(state: AppState, scope: 'week' | 'month', day: DayKey): PeriodQuest {
  const start = scope === 'week' ? startOfWeek(day) : startOfMonth(day);
  const end = scope === 'week' ? addDays(start, 6) : endOfMonth(day);
  const plan = scope === 'week' ? weekPlan(state, day) : monthPlan(state, day);
  const need = scope === 'week' ? WEEK_DAYS_TO_CLEAR : MONTH_DAYS_TO_CLEAR;
  const clearedDays = daysBetween(start, end).filter((d) => prodDayQuest(state, d).cleared).length;
  const named = plan.outcomes.filter((o) => filled(o.text)).length;
  const achieved = plan.outcomes.filter((o) => o.done).length;
  const word = scope === 'week' ? 'week' : 'month';
  const objectives: ProdObjective[] = [
    { id: 'choose', label: `Plan: name the ${word}’s outcomes`, detail: `${named} of ${OUTCOMES} named`, done: named > 0 },
    { id: 'block', label: `Discipline: clear ${need} Daily Quests`, detail: `${clearedDays} / ${need} days cleared`, done: clearedDays >= need },
    { id: 'execute', label: `Execute: achieve every ${word} outcome`, detail: named ? `${achieved} / ${named} achieved` : 'Name them first', done: named > 0 && achieved === named },
    { id: 'review', label: `Review the ${word}`, detail: reviewed(plan.review as unknown as Record<string, string>) ? 'Reviewed' : 'Answer 2 of the 3 questions', done: reviewed(plan.review as unknown as Record<string, string>) },
  ];
  const done = objectives.filter((o) => o.done).length;
  return { start, end, objectives, done, total: objectives.length, cleared: done >= 3, clearedDays, days: daysBetween(start, end).length, named, achieved };
}

export const weeklyRaid = (state: AppState, day: DayKey) => periodQuest(state, 'week', day);
export const monthlyGate = (state: AppState, day: DayKey) => periodQuest(state, 'month', day);

// ── XP, rank, streak ─────────────────────────────────────────────────────

export const PROD_XP = {
  questCleared: 30,
  questPerfect: 30,
  outcome: 20,
  task: 5,
  /** Tasks per day that earn XP, so splitting work into crumbs doesn't pay. */
  taskCap: 10,
  blockKept: 3,
  review: 15,
  weekPlanned: 20,
  weekOutcome: 40,
  weekReview: 30,
  raidCleared: 60,
  monthPlanned: 30,
  monthOutcome: 100,
  monthReview: 50,
  gateCleared: 150,
  achievement: 25,
} as const;

export interface ProdSummary {
  xp: number;
  level: LevelInfo;
  rank: (typeof LIFE_RANKS)[number];
  nextRank?: (typeof LIFE_RANKS)[number];
  sources: { label: string; xp: number }[];
  today: ProdDayQuest;
  /** Most recent first, today included. */
  recent: ProdDayQuest[];
  streak: number;
  bestStreak: number;
  clearedDays: number;
  perfectDays: number;
  raidsCleared: number;
  gatesCleared: number;
  achievements: ProdAchievementResult[];
}

function firstDay(state: AppState, today: DayKey): DayKey {
  const p = prodOf(state);
  const keys = [...Object.keys(p.days), ...Object.keys(p.weeks), ...Object.keys(p.months)].filter((d) => d <= today).sort();
  const first = keys[0] ?? today;
  return diffDays(first, today) > 730 ? addDays(today, -730) : first;
}

export function prodSummary(state: AppState, today: DayKey): ProdSummary {
  const p = prodOf(state);
  const quests: ProdDayQuest[] = [];
  for (let d = firstDay(state, today); d <= today; d = addDays(d, 1)) quests.push(prodDayQuest(state, d));

  let streak = 0;
  for (let i = quests.length - 1; i >= 0; i--) {
    if (quests[i].cleared) streak++;
    else if (i === quests.length - 1) continue; // today is still open
    else break;
  }
  let best = 0;
  let run = 0;
  for (const q of quests) {
    run = q.cleared ? run + 1 : 0;
    best = Math.max(best, run);
  }

  // Everything planned counts, future days included: ticking work done ahead is real work.
  let dayXp = 0;
  for (const day of Object.keys(p.days)) {
    const plan = dayPlan(state, day);
    const q = prodDayQuest(state, day);
    dayXp += (q.cleared ? PROD_XP.questCleared : 0) + (q.perfect ? PROD_XP.questPerfect : 0);
    dayXp += dayOutcomes(state, day).filter((o) => o.done).length * PROD_XP.outcome;
    dayXp += Math.min(PROD_XP.taskCap, plan.tasks.filter((t) => t.done).length) * PROD_XP.task;
    dayXp += Math.round((keptMinutes(state, day).all / 60) * PROD_XP.blockKept);
    if (reviewed(plan.review as unknown as Record<string, string>)) dayXp += PROD_XP.review;
  }
  let weekXp = 0;
  let raidsCleared = 0;
  for (const [start, plan] of Object.entries(p.weeks)) {
    const q = weeklyRaid(state, start);
    if (q.named) weekXp += PROD_XP.weekPlanned;
    weekXp += q.achieved * PROD_XP.weekOutcome;
    if (reviewed(plan.review as unknown as Record<string, string>)) weekXp += PROD_XP.weekReview;
    if (q.cleared) (weekXp += PROD_XP.raidCleared), raidsCleared++;
  }
  let monthXp = 0;
  let gatesCleared = 0;
  for (const [start, plan] of Object.entries(p.months)) {
    const q = monthlyGate(state, start);
    if (q.named) monthXp += PROD_XP.monthPlanned;
    monthXp += q.achieved * PROD_XP.monthOutcome;
    if (reviewed(plan.review as unknown as Record<string, string>)) monthXp += PROD_XP.monthReview;
    if (q.cleared) (monthXp += PROD_XP.gateCleared), gatesCleared++;
  }

  const clearedDays = quests.filter((q) => q.cleared).length;
  const perfectDays = quests.filter((q) => q.perfect).length;
  const achievements = PROD_ACHIEVEMENTS.map((def) => {
    const [cur, target] = def.measure({ state, quests, best, raidsCleared, gatesCleared });
    return { def, current: Math.min(cur, target), target, earned: cur >= target };
  });
  const achievementXp = achievements.filter((a) => a.earned).reduce((n, a) => n + PROD_XP.achievement * (a.def.reward ?? 1), 0);

  const sources = [
    { label: 'Daily plans', xp: dayXp },
    { label: 'Weekly Raids', xp: weekXp },
    { label: 'Monthly Gates', xp: monthXp },
    { label: 'Achievements', xp: achievementXp },
  ];
  const xp = sources.reduce((n, s) => n + s.xp, 0);
  const level = levelInfo(xp);
  const rank = lifeRank(level.level);
  return {
    xp,
    level,
    rank,
    nextRank: LIFE_RANKS.find((r) => r.minLevel > level.level),
    sources,
    today: quests[quests.length - 1],
    recent: [...quests].reverse(),
    streak,
    bestStreak: best,
    clearedDays,
    perfectDays,
    raidsCleared,
    gatesCleared,
    achievements,
  };
}

// ── Achievements ─────────────────────────────────────────────────────────

interface ProdCtx {
  state: AppState;
  quests: ProdDayQuest[];
  best: number;
  raidsCleared: number;
  gatesCleared: number;
}

export interface ProdAchievementDef {
  id: string;
  name: string;
  description: string;
  reward?: number;
  measure: (c: ProdCtx) => [number, number];
}

export interface ProdAchievementResult {
  def: ProdAchievementDef;
  current: number;
  target: number;
  earned: boolean;
}

const allDays = (c: ProdCtx) => Object.keys(prodOf(c.state).days).map((day) => dayPlan(c.state, day));
const mainQuests = (c: ProdCtx) => Object.keys(prodOf(c.state).days).filter((day) => dayOutcomes(c.state, day)[0]?.done).length;
const tasksDone = (c: ProdCtx) => allDays(c).reduce((n, d) => n + d.tasks.filter((t) => t.done).length, 0);
const deepKept = (c: ProdCtx) => Math.floor(Object.keys(prodOf(c.state).days).reduce((n, day) => n + keptMinutes(c.state, day).deep, 0) / 60);
const reviews = (c: ProdCtx) => allDays(c).filter((d) => reviewed(d.review as unknown as Record<string, string>)).length;

export const PROD_ACHIEVEMENTS: ProdAchievementDef[] = [
  { id: 'pr-first', name: 'The System Awakens', description: 'Clear your first planning Daily Quest.', measure: (c) => [c.quests.filter((q) => q.cleared).length, 1] },
  { id: 'pr-perfect', name: 'Flawless Execution', description: 'Complete all five objectives in one day.', reward: 2, measure: (c) => [c.quests.filter((q) => q.perfect).length, 1] },
  { id: 'pr-perfect-10', name: 'Precision', description: 'Have 10 perfect days.', reward: 4, measure: (c) => [c.quests.filter((q) => q.perfect).length, 10] },
  { id: 'pr-streak-3', name: 'Momentum', description: 'Clear the planning quest 3 days in a row.', measure: (c) => [c.best, 3] },
  { id: 'pr-streak-7', name: 'Week of Intent', description: 'Clear it 7 days in a row.', reward: 2, measure: (c) => [c.best, 7] },
  { id: 'pr-streak-30', name: 'Master of Time', description: 'Clear it 30 days in a row.', reward: 5, measure: (c) => [c.best, 30] },
  { id: 'pr-main-10', name: 'Main Character', description: 'Complete 10 Main Quests.', reward: 2, measure: (c) => [mainQuests(c), 10] },
  { id: 'pr-main-50', name: 'Unstoppable', description: 'Complete 50 Main Quests.', reward: 4, measure: (c) => [mainQuests(c), 50] },
  { id: 'pr-tasks-50', name: 'Task Slayer', description: 'Finish 50 tasks.', measure: (c) => [tasksDone(c), 50] },
  { id: 'pr-tasks-250', name: 'Army of One', description: 'Finish 250 tasks.', reward: 3, measure: (c) => [tasksDone(c), 250] },
  { id: 'pr-deep-25', name: 'Deep Diver', description: 'Keep 25 deep-work hours as planned.', reward: 2, measure: (c) => [deepKept(c), 25] },
  { id: 'pr-deep-100', name: 'Shadow Focus', description: 'Keep 100 deep-work hours as planned.', reward: 4, measure: (c) => [deepKept(c), 100] },
  { id: 'pr-review-7', name: 'Reflective', description: 'Write 7 evening reviews.', measure: (c) => [reviews(c), 7] },
  { id: 'pr-review-30', name: 'Know Thyself', description: 'Write 30 evening reviews.', reward: 3, measure: (c) => [reviews(c), 30] },
  { id: 'pr-raid', name: 'Raid Cleared', description: 'Clear a Weekly Raid.', reward: 2, measure: (c) => [c.raidsCleared, 1] },
  { id: 'pr-raid-4', name: 'Raid Leader', description: 'Clear 4 Weekly Raids.', reward: 4, measure: (c) => [c.raidsCleared, 4] },
  { id: 'pr-gate', name: 'Gate Breaker', description: 'Clear a Monthly Gate.', reward: 5, measure: (c) => [c.gatesCleared, 1] },
];
