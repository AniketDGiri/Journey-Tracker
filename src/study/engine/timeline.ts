import type { AppState, DayKey, Domain } from '../domain/types';
import type { BlockCategory, BlockEvent } from '../domain/productivity';
import { uid } from '../lib/id';
import { ActionError, deleteSession, finishSession, type Ctx } from './actions';
import { dayBlocks, dayPlan, prodOf, setProductivitySettings, setTaskSession, updateTask, writeDayBlocks } from './productivity';
import { GROWTH_DAY, OFFICE_DAY, type DayTemplate } from '../domain/templates';
import { taskMeta, taskStart } from './todos';
import { onDay, toggleSubItem } from './actions';
import { answerQuestionOn, setAnswered } from './questions';
import { roundDoneBy, setRound } from './coursePlan';
import { evaluateGoals } from './plan';

/**
 * The day as a calendar: time blocks to the minute (moved and resized in quarter hours), and the
 * link between a block and the tasks on the clock inside it (ticking one ticks the other).
 */

/** Blocks start and end on these steps. */
export const BLOCK_STEP = 15;

function check(start: number, end: number) {
  if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= 24 * 60 && start < end)) throw new ActionError('That time is outside the day.');
  if (end - start < BLOCK_STEP) throw new ActionError(`A block lasts at least ${BLOCK_STEP} minutes.`);
}

function clash(list: BlockEvent[], start: number, end: number, except?: string) {
  if (list.some((b) => b.id !== except && b.start < end && b.end > start)) throw new ActionError('Another block is in the way.');
}

function find(state: AppState, day: DayKey, id: string): BlockEvent {
  const b = dayBlocks(state, day).find((x) => x.id === id);
  if (!b) throw new ActionError('That block no longer exists.');
  return b;
}

const clip = (s: string) => s.trim().slice(0, 120);

export function addBlock(state: AppState, day: DayKey, input: { start: number; end: number; text: string; cat: BlockCategory }, ctx: Ctx): AppState {
  check(input.start, input.end);
  const text = clip(input.text);
  if (!text) throw new ActionError('Give the block a purpose.');
  const list = dayBlocks(state, day);
  clash(list, input.start, input.end);
  return writeDayBlocks(state, day, [...list, { id: uid('blk'), start: input.start, end: input.end, text, cat: input.cat }], ctx);
}

/** Changes a block: what it is for, its category, or its time (moving or resizing). */
export function updateBlock(state: AppState, day: DayKey, id: string, patch: { text?: string; cat?: BlockCategory; start?: number; end?: number }, ctx: Ctx): AppState {
  const cur = find(state, day, id);
  if (patch.text !== undefined && !clip(patch.text)) return removeBlock(state, day, id, ctx);
  const start = patch.start ?? cur.start;
  const end = patch.end ?? cur.end;
  check(start, end);
  const list = dayBlocks(state, day);
  clash(list, start, end, id);
  const next: BlockEvent = { ...cur, start, end, ...(patch.text !== undefined ? { text: clip(patch.text) } : {}), ...(patch.cat ? { cat: patch.cat } : {}) };
  return writeDayBlocks(state, day, list.map((b) => (b.id === id ? next : b)), ctx);
}

export function removeBlock(state: AppState, day: DayKey, id: string, ctx: Ctx): AppState {
  find(state, day, id);
  return writeDayBlocks(state, day, dayBlocks(state, day).filter((b) => b.id !== id), ctx);
}

// ── Day templates ────────────────────────────────────────────────────────

/** Saved templates; before any is saved, the built-in Office day. */
export function templatesOf(state: AppState): DayTemplate[] {
  const list = state.plannerPrefs?.templates ?? [OFFICE_DAY];
  // The Growth day is offered once, alongside what is there; deleting it then sticks.
  return state.plannerPrefs?.growthAdded || list.some((t) => t.id === GROWTH_DAY.id) ? list : [...list, GROWTH_DAY];
}

/** Writes the template list (the Growth day counts as offered from then on). */
const withTemplates = (state: AppState, templates: DayTemplate[]): AppState => ({ ...state, plannerPrefs: { ...state.plannerPrefs, templates, growthAdded: true } });

/**
 * Lays a template's blocks on a day. 'fill' adds the ones that fit around the day's own blocks;
 * 'replace' clears the day's blocks first. The clock is widened if the template needs it.
 */
export function applyTemplate(state: AppState, day: DayKey, id: string, mode: 'fill' | 'replace', ctx: Ctx): { state: AppState; added: number; skipped: number } {
  const tpl = templatesOf(state).find((t) => t.id === id);
  if (!tpl) throw new ActionError('That template no longer exists.');
  const own = mode === 'replace' ? [] : dayBlocks(state, day);
  const list = [...own];
  let skipped = 0;
  for (const b of tpl.blocks) {
    if (list.some((x) => x.start < b.end && x.end > b.start)) skipped++;
    else list.push({ id: uid('blk'), start: b.start, end: b.end, text: b.text, cat: b.cat });
  }
  let next = writeDayBlocks(state, day, list, ctx);
  const p = prodOf(next);
  const first = Math.min(...tpl.blocks.map((b) => Math.floor(b.start / 60)), p.startHour);
  const last = Math.max(...tpl.blocks.map((b) => Math.ceil(b.end / 60) - 1), p.endHour);
  if (first < p.startHour || last > p.endHour) next = setProductivitySettings(next, { startHour: first, endHour: Math.min(23, last) });
  return { state: next, added: tpl.blocks.length - skipped, skipped };
}

/** Saves a day's blocks as a template (one with the same name is replaced). */
export function saveTemplate(state: AppState, day: DayKey, name: string): AppState {
  const n = name.trim().slice(0, 60);
  if (!n) throw new ActionError('Name the template.');
  const blocks = dayBlocks(state, day).map(({ start, end, text, cat }) => ({ start, end, text, cat }));
  if (!blocks.length) throw new ActionError('This day has no blocks to save.');
  const list = templatesOf(state);
  const same = list.find((t) => t.name.toLowerCase() === n.toLowerCase());
  const tpl: DayTemplate = { id: same?.id ?? uid('tpl'), name: n, blocks };
  return withTemplates(state, same ? list.map((t) => (t.id === same.id ? tpl : t)) : [...list, tpl]);
}

export function deleteTemplate(state: AppState, id: string): AppState {
  return withTemplates(state, templatesOf(state).filter((t) => t.id !== id));
}

/** Puts the built-in Office day back in the list. */
export function restoreOfficeDay(state: AppState): AppState {
  const list = templatesOf(state);
  if (list.some((t) => t.id === OFFICE_DAY.id)) return state;
  return withTemplates(state, [OFFICE_DAY, ...list]);
}

// ── Ticking: a block and the tasks inside it go together ─────────────────

/** Tasks on the clock whose time overlaps the block. */
export function tasksIn(state: AppState, day: DayKey, b: { start: number; end: number }) {
  return dayPlan(state, day).tasks.filter((t) => {
    const s = taskStart(state, t.id);
    return s !== undefined && s < b.end && s + Math.max(BLOCK_STEP, t.min) > b.start;
  });
}

function blocksAround(state: AppState, day: DayKey, taskId: string): BlockEvent[] {
  const s = taskStart(state, taskId);
  const t = dayPlan(state, day).tasks.find((x) => x.id === taskId);
  if (s === undefined || !t) return [];
  const e = s + Math.max(BLOCK_STEP, t.min);
  return dayBlocks(state, day).filter((b) => b.start < e && b.end > s);
}

function setDoneFlags(state: AppState, day: DayKey, ids: Set<string>, done: boolean, ctx: Ctx): AppState {
  const list = dayBlocks(state, day);
  const changing = list.filter((b) => ids.has(b.id) && !!b.done !== done);
  if (!changing.length) return state;
  let next = writeDayBlocks(
    state,
    day,
    list.map((b) => {
      if (!ids.has(b.id)) return b;
      const { done: _d, ...rest } = b;
      return done ? { ...rest, done: true } : rest;
    }),
    ctx,
  );
  for (const b of changing) next = done ? logBlockTime(next, day, b, ctx) : unlogBlockTime(next, day, b, ctx);
  return next;
}

// ── Study time from ticked blocks ────────────────────────────────────────

const SUBJECTS: [Domain, RegExp][] = [
  ['dsa', /\bdsa\b|leetcode|\blc\s*\d|data structures?|algorithms?/i],
  ['hld', /system design|\bhld\b|high[- ]level design/i],
  ['lld', /\blld\b|low[- ]level design|machine coding|design patterns?/i],
];

/**
 * Which section a block's time counts for: the study tasks inside it decide (the most minutes
 * wins), else what the block is called (DSA, System Design / HLD, LLD), whichever is named first.
 * Anything else (office work, gym, meals) is not study time.
 */
export function blockSubject(state: AppState, day: DayKey, b: { start: number; end: number; text: string }): Domain | undefined {
  const fromTasks = new Map<Domain, number>();
  for (const t of tasksIn(state, day, b)) {
    const d = studyLink(state, t.id)?.domain;
    if (d) fromTasks.set(d, (fromTasks.get(d) ?? 0) + Math.max(BLOCK_STEP, t.min));
  }
  const best = [...fromTasks].sort((x, y) => y[1] - x[1])[0];
  if (best) return best[0];
  return namedSubject(b.text);
}

/** The section a name speaks of (DSA, System Design / HLD, LLD), whichever comes first. */
function namedSubject(text: string): Domain | undefined {
  const named = SUBJECTS.map(([d, re]) => [d, text.search(re)] as const).filter(([, pos]) => pos >= 0);
  return named.sort((x, y) => x[1] - y[1])[0]?.[0];
}

/** A minute of a day as an instant (the day's local midnight plus the minutes). */
const instant = (day: DayKey, minute: number) => new Date(new Date(`${day}T00:00:00`).getTime() + minute * 60_000).toISOString();

/**
 * A study block ticked as done is logged as a study session for its time (Study time, streak, XP),
 * so it needn't be logged by hand. Not for a day still ahead, and once per tick.
 */
function logBlockTime(state: AppState, day: DayKey, b: BlockEvent, ctx: Ctx): AppState {
  if (day > ctx.today || b.sessionId) return state;
  // Study tasks inside log their own minutes (syncTaskTime): the block logs only the rest of its
  // time, and only if it is named after a subject (an office block holding a study task is not study).
  const taken = day >= TASK_TIME_SINCE ? studyMinutesIn(state, day, b) : 0;
  const domain = taken ? namedSubject(b.text) : blockSubject(state, day, b);
  if (!domain) return state;
  const min = b.end - b.start - taken;
  if (min < BLOCK_STEP) return state;
  const outcome = /revis/i.test(b.text) ? 'revised' : /learn|concept|watch|read/i.test(b.text) ? 'learned' : 'practiced';
  const { state: logged, session } = finishSession(
    state,
    { domain, durationMin: min, outcome, confidence: 0, hintsUsed: false, notes: `Time block: ${b.text}`, date: day },
    ctx,
  );
  // The session sits in the block itself, not "ending now".
  const timed: AppState = { ...logged, sessions: logged.sessions.map((s) => (s.id === session.id ? { ...s, startedAt: instant(day, b.start), endedAt: instant(day, b.start + min) } : s)) };
  return writeDayBlocks(timed, day, dayBlocks(timed, day).map((x) => (x.id === b.id ? { ...x, sessionId: session.id } : x)), ctx);
}

/** Minutes of a block's time that study tasks on the clock inside it take up. */
function studyMinutesIn(state: AppState, day: DayKey, b: { start: number; end: number }): number {
  let taken = 0;
  for (const t of tasksIn(state, day, b)) {
    if (!(t.min > 0) || !studyLink(state, t.id)?.domain) continue;
    const s = taskStart(state, t.id)!;
    taken += Math.max(0, Math.min(b.end, s + t.min) - Math.max(b.start, s));
  }
  return Math.min(taken, b.end - b.start);
}

/** Study tasks log their own time from this day on (earlier days were filled in by hand). */
export const TASK_TIME_SINCE: DayKey = '2026-12-23';

/**
 * A study task (a planned DSA / System Design / LLD goal or revision) that is done logs its
 * minutes as a study session on its day (Study time, streak, XP), however it got done: ticked,
 * revised, or worked in the study section. Undone again, that session is taken back. Run after
 * every action; once per task, and never for a day still ahead.
 */
export function syncTaskTime(state: AppState, ctx: Ctx): AppState {
  let next = state;
  for (const [day, stored] of Object.entries(prodOf(state).days)) {
    if (day < TASK_TIME_SINCE || day > ctx.today || !stored.tasks.length) continue;
    const kept = new Map(stored.tasks.map((t) => [t.id, t.sessionId]));
    for (const t of dayPlan(next, day).tasks) {
      const sessionId = kept.get(t.id);
      if (t.done && !sessionId) {
        const link = studyLink(next, t.id);
        if (!link?.domain || !(t.min > 0)) continue;
        const { state: logged, session } = finishSession(
          next,
          { domain: link.domain, durationMin: t.min, outcome: link.kind === 'revision' ? 'revised' : 'practiced', confidence: 0, hintsUsed: false, notes: `Task: ${t.title}`, date: day },
          ctx,
        );
        const at = taskStart(next, t.id);
        next = at === undefined ? logged : { ...logged, sessions: logged.sessions.map((s) => (s.id === session.id ? { ...s, startedAt: instant(day, at), endedAt: instant(day, at + t.min) } : s)) };
        next = setTaskSession(next, day, t.id, session.id, ctx);
      } else if (!t.done && sessionId) {
        if (next.sessions.some((s) => s.id === sessionId)) next = deleteSession(next, sessionId, ctx);
        next = setTaskSession(next, day, t.id, undefined, ctx);
      }
    }
  }
  return next;
}

/** Unticking a block takes back the session its tick logged (with its XP and activity). */
function unlogBlockTime(state: AppState, day: DayKey, b: BlockEvent, ctx: Ctx): AppState {
  if (!b.sessionId) return state;
  const next = state.sessions.some((s) => s.id === b.sessionId) ? deleteSession(state, b.sessionId, ctx) : state;
  return writeDayBlocks(
    next,
    day,
    dayBlocks(next, day).map((x) => {
      if (x.id !== b.id) return x;
      const { sessionId: _s, ...rest } = x;
      return rest;
    }),
    ctx,
  );
}

/** Ticks a block, and every task on the clock inside it (unticking unticks them too). */
/** How a task linked to a study goal is ticked: a question is answered, a step ticked; a whole item needs work logged. */
export function studyLink(
  state: AppState,
  taskId: string,
): { kind: 'question' | 'step' | 'item' | 'revision' | 'lesson'; itemId?: string; questionId?: string; domain?: Domain; title: string } | undefined {
  const m = taskMeta(state, taskId);
  if (m.revision) {
    const q = m.revision.question ? state.questions?.find((x) => x.id === m.revision!.id) : undefined;
    const it = m.revision.question ? undefined : state.items.find((x) => x.id === m.revision!.id);
    if (!q && !it) return undefined;
    return q ? { kind: 'revision', questionId: q.id, domain: q.domain, title: q.text } : { kind: 'revision', itemId: it!.id, domain: it!.domain, title: it!.title };
  }
  const goalId = m.goal;
  if (!goalId) return undefined;
  const v = evaluateGoals(state, '9999-12-31').find((x) => x.goal.id === goalId);
  if (!v) return undefined;
  if (v.goal.questionId) return { kind: 'question', title: v.title, domain: v.domain };
  if (v.goal.subItemId) return { kind: 'step', itemId: v.goal.itemId, domain: v.domain, title: v.title };
  if (v.lesson) return { kind: 'lesson', itemId: v.goal.itemId, domain: v.domain, title: v.title };
  return { kind: 'item', itemId: v.goal.itemId, domain: v.domain, title: v.title };
}

/** Applies a tick to the study goal behind a task (nothing for a plain task). */
function tickStudy(state: AppState, taskId: string, done: boolean, day: DayKey, ctx: Ctx): AppState {
  // A revision is done by revising it (and grading the recall), never by a bare tick.
  if (taskMeta(state, taskId).revision) throw new ActionError(done ? 'Revise it to complete it: the session grades your recall.' : 'Done because you revised it.');
  const goalId = taskMeta(state, taskId).goal;
  return goalId ? tickGoal(state, goalId, done, day, ctx) : state;
}

/**
 * Ticks (or unticks) a study goal's question or step from a day's plan. Ticked on an earlier
 * day's plan (it was done then and the tick forgotten), it is recorded on that day, so that
 * day's quests count it; never on a later day.
 */
export function tickGoal(state: AppState, goalId: string, done: boolean, day: DayKey, ctx: Ctx): AppState {
  const v = evaluateGoals(state, ctx.today).find((x) => x.goal.id === goalId);
  if (!v) return state;
  const when = day < ctx.today ? day : ctx.today;
  // A lecture done later than the day it is ticked on still has to be put on that day.
  if (v.lesson && done && !roundDoneBy(v, when)) return setRound(state, v, true, ctx, onDay(when, ctx));
  if ((v.status === 'done') === done) return state;
  if (v.goal.questionId) return done ? answerQuestionOn(state, v.goal.questionId, when, ctx) : setAnswered(state, v.goal.questionId, false, ctx);
  if (v.goal.subItemId && v.subItem) return toggleSubItem(state, v.goal.itemId, v.goal.subItemId, done ? onDay(when, ctx) : ctx);
  if (v.lesson) return setRound(state, v, done, ctx, onDay(when, ctx));
  throw new ActionError(done ? `Log work on “${v.title}” to complete it.` : `“${v.title}” is done because work was logged on it.`);
}

export function setBlockDone(state: AppState, day: DayKey, id: string, done: boolean, ctx: Ctx): AppState {
  const b = find(state, day, id);
  let next = setDoneFlags(state, day, new Set([id]), done, ctx);
  for (const t of tasksIn(next, day, b)) {
    if (t.done === done) continue;
    try {
      next = tickStudy(next, t.id, done, day, ctx);
    } catch {
      continue; // a whole study item is only done by logging work on it
    }
    next = updateTask(next, day, t.id, { done }, ctx);
  }
  return next;
}

/**
 * Ticks a task. A block it sits in is ticked too once every task inside that block is done;
 * unticking the task unticks the block.
 */
export function setTaskDone(state: AppState, day: DayKey, id: string, done: boolean, ctx: Ctx): AppState {
  let next = tickStudy(state, id, done, day, ctx);
  next = updateTask(next, day, id, { done }, ctx);
  const around = blocksAround(next, day, id);
  if (!around.length) return next;
  const ids = new Set(around.filter((b) => !done || tasksIn(next, day, b).every((t) => t.done)).map((b) => b.id));
  next = setDoneFlags(next, day, ids, done, ctx);
  return next;
}
