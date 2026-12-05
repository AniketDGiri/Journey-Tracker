import type { AppState, DayKey, Domain } from '../domain/types';
import type { BlockCategory, BlockEvent } from '../domain/productivity';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';
import { dayBlocks, dayPlan, updateTask, writeDayBlocks } from './productivity';
import { taskMeta, taskStart } from './todos';
import { toggleSubItem } from './actions';
import { setAnswered } from './questions';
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
  if (!list.some((b) => ids.has(b.id) && !!b.done !== done)) return state;
  return writeDayBlocks(
    state,
    day,
    list.map((b) => {
      if (!ids.has(b.id)) return b;
      const { done: _d, ...rest } = b;
      return done ? { ...rest, done: true } : rest;
    }),
    ctx,
  );
}

/** Ticks a block, and every task on the clock inside it (unticking unticks them too). */
/** How a task linked to a study goal is ticked: a question is answered, a step ticked; a whole item needs work logged. */
export function studyLink(state: AppState, taskId: string): { kind: 'question' | 'step' | 'item'; itemId?: string; domain?: Domain; title: string } | undefined {
  const goalId = taskMeta(state, taskId).goal;
  if (!goalId) return undefined;
  const v = evaluateGoals(state, '9999-12-31').find((x) => x.goal.id === goalId);
  if (!v) return undefined;
  if (v.goal.questionId) return { kind: 'question', title: v.title, domain: v.domain };
  if (v.goal.subItemId) return { kind: 'step', itemId: v.goal.itemId, domain: v.domain, title: v.title };
  return { kind: 'item', itemId: v.goal.itemId, domain: v.domain, title: v.title };
}

/** Applies a tick to the study goal behind a task (nothing for a plain task). */
function tickStudy(state: AppState, taskId: string, done: boolean, ctx: Ctx): AppState {
  const goalId = taskMeta(state, taskId).goal;
  if (!goalId) return state;
  const v = evaluateGoals(state, ctx.today).find((x) => x.goal.id === goalId);
  if (!v) return state;
  if ((v.status === 'done') === done) return state;
  if (v.goal.questionId) return setAnswered(state, v.goal.questionId, done, ctx);
  if (v.goal.subItemId && v.subItem) return toggleSubItem(state, v.goal.itemId, v.goal.subItemId, ctx);
  throw new ActionError(done ? `Log work on “${v.title}” to complete it.` : `“${v.title}” is done because work was logged on it.`);
}

export function setBlockDone(state: AppState, day: DayKey, id: string, done: boolean, ctx: Ctx): AppState {
  const b = find(state, day, id);
  let next = setDoneFlags(state, day, new Set([id]), done, ctx);
  for (const t of tasksIn(next, day, b)) {
    if (t.done === done) continue;
    try {
      next = tickStudy(next, t.id, done, ctx);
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
  let next = tickStudy(state, id, done, ctx);
  next = updateTask(next, day, id, { done }, ctx);
  const around = blocksAround(next, day, id);
  if (!around.length) return next;
  const ids = new Set(around.filter((b) => !done || tasksIn(next, day, b).every((t) => t.done)).map((b) => b.id));
  next = setDoneFlags(next, day, ids, done, ctx);
  return next;
}
