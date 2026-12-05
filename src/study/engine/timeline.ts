import type { AppState, DayKey } from '../domain/types';
import { defaultCategory, hourKey, type BlockCategory } from '../domain/productivity';
import { ActionError, type Ctx } from './actions';
import { blockAt, dayPlan, setBlock } from './productivity';

/**
 * The day as a calendar. Time blocks are still kept by the hour (the budget, the quest and the XP
 * count hours), but back-to-back hours with the same purpose show, move and resize as one block.
 */

export interface BlockGroup {
  /** First hour, and the hour it ends at (exclusive). */
  from: number;
  to: number;
  text: string;
  cat: BlockCategory;
  /** Every hour in it was kept as planned. */
  done: boolean;
}

const filled = (s: string) => !!s.trim();

/** Back-to-back hours with the same text and category, as one block each. */
export function blockGroups(state: AppState, day: DayKey): BlockGroup[] {
  const plan = dayPlan(state, day);
  const hours = Object.keys(plan.blocks)
    .map(Number)
    .filter((h) => filled(plan.blocks[hourKey(h)].text))
    .sort((a, b) => a - b);
  const out: BlockGroup[] = [];
  for (const h of hours) {
    const b = plan.blocks[hourKey(h)];
    const last = out[out.length - 1];
    if (last && last.to === h && last.text === b.text && last.cat === b.cat) {
      last.to = h + 1;
      last.done = last.done && !!b.done;
    } else out.push({ from: h, to: h + 1, text: b.text, cat: b.cat, done: !!b.done });
  }
  return out;
}

function checkRange(from: number, to: number) {
  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= 24 && from < to)) throw new ActionError('That time is outside the day.');
}

const clear = (state: AppState, day: DayKey, h: number, ctx: Ctx) => setBlock(state, day, h, { text: '', cat: defaultCategory(h) }, ctx);

/** Hours in [from, to) that hold a block (other than the hours in `own`). */
function taken(state: AppState, day: DayKey, from: number, to: number, own: [number, number]): number[] {
  const plan = dayPlan(state, day);
  const out: number[] = [];
  for (let h = from; h < to; h++) if ((h < own[0] || h >= own[1]) && filled(blockAt(plan, h).text)) out.push(h);
  return out;
}

/** Writes a block over [from, to): text, category, and whether it was kept. */
export function setGroup(state: AppState, day: DayKey, from: number, to: number, patch: { text?: string; cat?: BlockCategory; done?: boolean }, ctx: Ctx): AppState {
  checkRange(from, to);
  let next = state;
  for (let h = from; h < to; h++) {
    if (patch.text !== undefined && !patch.text.trim()) next = clear(next, day, h, ctx);
    else next = setBlock(next, day, h, patch, ctx);
  }
  return next;
}

/** A new block over [from, to), on hours that are free. */
export function addGroup(state: AppState, day: DayKey, from: number, to: number, input: { text: string; cat: BlockCategory }, ctx: Ctx): AppState {
  checkRange(from, to);
  if (!input.text.trim()) throw new ActionError('Give the block a purpose.');
  if (taken(state, day, from, to, [0, 0]).length) throw new ActionError('Part of that time already has a block.');
  return setGroup(state, day, from, to, { text: input.text, cat: input.cat }, ctx);
}

export function removeGroup(state: AppState, day: DayKey, from: number, to: number, ctx: Ctx): AppState {
  return setGroup(state, day, from, to, { text: '' }, ctx);
}

/** Makes a block end at `newTo`: longer takes the next free hours, shorter frees the last ones. */
export function resizeGroup(state: AppState, day: DayKey, g: BlockGroup, newTo: number, ctx: Ctx): AppState {
  checkRange(g.from, newTo);
  if (newTo === g.to) return state;
  if (newTo < g.to) {
    let next = state;
    for (let h = newTo; h < g.to; h++) next = clear(next, day, h, ctx);
    return next;
  }
  if (taken(state, day, g.to, newTo, [g.from, g.to]).length) throw new ActionError('The block runs into another one.');
  return setGroup(state, day, g.to, newTo, { text: g.text, cat: g.cat }, ctx);
}

/** Moves a block to start at `newFrom`, keeping its length (a moved block is no longer "kept"). */
export function moveGroup(state: AppState, day: DayKey, g: BlockGroup, newFrom: number, ctx: Ctx): AppState {
  const len = g.to - g.from;
  checkRange(newFrom, newFrom + len);
  if (newFrom === g.from) return state;
  if (taken(state, day, newFrom, newFrom + len, [g.from, g.to]).length) throw new ActionError('Another block is in the way.');
  let next = state;
  for (let h = g.from; h < g.to; h++) next = clear(next, day, h, ctx);
  return setGroup(next, day, newFrom, newFrom + len, { text: g.text, cat: g.cat }, ctx);
}
