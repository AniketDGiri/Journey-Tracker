import type { AppState, DayKey } from '../domain/types';
import type { BlockCategory, BlockEvent } from '../domain/productivity';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';
import { dayBlocks, dayPlan, updateTask, writeDayBlocks } from './productivity';
import { taskStart } from './todos';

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
export function setBlockDone(state: AppState, day: DayKey, id: string, done: boolean, ctx: Ctx): AppState {
  const b = find(state, day, id);
  let next = setDoneFlags(state, day, new Set([id]), done, ctx);
  for (const t of tasksIn(next, day, b)) if (t.done !== done) next = updateTask(next, day, t.id, { done }, ctx);
  return next;
}

/**
 * Ticks a task. A block it sits in is ticked too once every task inside that block is done;
 * unticking the task unticks the block.
 */
export function setTaskDone(state: AppState, day: DayKey, id: string, done: boolean, ctx: Ctx): AppState {
  let next = updateTask(state, day, id, { done }, ctx);
  const around = blocksAround(next, day, id);
  if (!around.length) return next;
  const ids = new Set(around.filter((b) => !done || tasksIn(next, day, b).every((t) => t.done)).map((b) => b.id));
  next = setDoneFlags(next, day, ids, done, ctx);
  return next;
}
