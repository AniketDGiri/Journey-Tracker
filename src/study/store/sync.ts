import type { AppState } from '../domain/types';
import { run, type Ctx } from '../engine/actions';
import { migrate } from './schema';
import { unpackItem } from './pack';

/** A change made in this tab that the server has not acknowledged yet. */
export interface Pending {
  seq: number;
  fn: (s: AppState, ctx: Ctx) => AppState;
  ctx: Ctx;
}

/**
 * Another tab or device saved first. Starts from what it saved and plays this
 * tab's unsaved changes on top, so neither side's work is lost. Changes are pure
 * transitions, so they apply to any state; one that no longer fits (its item was
 * deleted over there, say) is dropped and counted.
 */
export function rebase(remote: AppState, pending: Pending[]): { state: AppState; kept: Pending[]; dropped: number } {
  let state = remote;
  const kept: Pending[] = [];
  let dropped = 0;
  for (const p of pending) {
    try {
      state = run(state, (s) => p.fn(s, p.ctx), p.ctx).state;
      kept.push(p);
    } catch {
      dropped++;
    }
  }
  return { state, kept, dropped };
}

/**
 * Folds in what an older copy of the app (a tab or phone that hasn't reloaded since
 * the update) saved to the retired document. Only records created after `since` —
 * the last of its saves already taken in — are added, so the stale copy it still
 * holds can't bring back what was deleted here. Matching is by id, so taking the
 * same save in twice changes nothing.
 */
export function absorbLegacy(state: AppState, legacy: AppState, since: string): { state: AppState; added: number } {
  let added = 0;
  const fresh = <T extends { id: string }>(mine: T[], theirs: T[], when: (x: T) => string | undefined): T[] => {
    const have = new Set(mine.map((x) => x.id));
    const extra = theirs.filter((x) => !have.has(x.id) && (when(x) ?? '') > since);
    added += extra.length;
    return extra.length ? [...mine, ...extra] : mine;
  };

  // Items changed there after `since`, and later than here, take the newer copy.
  const theirItems = new Map(legacy.items.map((i) => [i.id, i]));
  let items = state.items.map((i) => {
    const o = theirItems.get(i.id);
    if (!o || o.updatedAt <= since || o.updatedAt <= i.updatedAt) return i;
    added++;
    return o;
  });
  items = fresh(items, legacy.items, (i) => i.createdAt);

  // XP is one ledger entry per source: never pay a source twice.
  const paid = new Set(state.xp.map((e) => `${e.type}:${e.ref}`));
  const xp = fresh(state.xp, legacy.xp.filter((e) => !paid.has(`${e.type}:${e.ref}`)), (e) => e.at);

  // Nutrition has no timestamps: only days and weigh-ins never logged here are taken.
  const days = { ...state.nutrition.days };
  for (const [d, v] of Object.entries(legacy.nutrition.days)) if (!days[d]) (days[d] = v), added++;
  const weighed = new Set(state.nutrition.weights.map((w) => w.date));
  const weights = [...state.nutrition.weights, ...legacy.nutrition.weights.filter((w) => !weighed.has(w.date) && (added++, true))];

  const next: AppState = {
    ...state,
    items,
    xp,
    activity: fresh(state.activity, legacy.activity, (a) => a.at),
    sessions: fresh(state.sessions, legacy.sessions, (s) => s.endedAt),
    goals: fresh(state.goals, legacy.goals, (g) => g.createdAt),
    bossAttempts: fresh(state.bossAttempts, legacy.bossAttempts, (b) => b.at),
    fitness: { ...state.fitness, logs: fresh(state.fitness.logs, legacy.fitness.logs, (l) => l.at) },
    nutrition: { ...state.nutrition, days, weights },
    achievements: { ...legacy.achievements, ...state.achievements },
  };
  return added ? { state: next, added } : { state, added: 0 };
}

/**
 * Reads what an old copy of the app saved. Upgrading it (schema migrations) stamps the
 * cards it moves or adds with the current time, which would make a stale copy look newer
 * than this one and let `absorbLegacy` overwrite real progress with it (DSA cards moved
 * into patterns lost their status this way). So every card keeps the timestamps it was
 * saved with, and cards the upgrade itself created count as never changed there.
 */
export function migrateLegacy(raw: unknown): AppState {
  const state = migrate(raw);
  const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const payload = obj(raw) && obj(raw.data) && raw.app === 'ascend' ? raw.data : raw;
  const saved = new Map<string, Record<string, unknown>>();
  if (obj(payload) && Array.isArray(payload.items))
    for (const p of payload.items) {
      const i = unpackItem(p);
      if (obj(i) && typeof i.id === 'string') saved.set(i.id, i);
    }
  const stamp = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    ...state,
    items: state.items.map((i) => {
      const o = saved.get(i.id);
      return { ...i, createdAt: o ? stamp(o.createdAt) : '', updatedAt: o ? stamp(o.updatedAt) : '' };
    }),
  };
}

/**
 * Fields added after the app was in use, without a schema bump (see domain/defaults). A copy of
 * the app from before one existed loads the data without it (it doesn't know the field) and saves
 * that back.
 */
export const ADDED_FIELDS = ['productivity', 'questions', 'questionReviews', 'questionTopics', 'money', 'lifePlan', 'todos', 'timeBlocks', 'plannerPrefs'] as const;
export type AddedField = (typeof ADDED_FIELDS)[number];

/**
 * A save without an added field, while that field is known here, is such a save: what is known
 * here is kept. `restored` says the result must be saved again.
 */
export function keepAdded(remote: AppState, mine: Pick<AppState, AddedField>): { state: AppState; restored: boolean } {
  let state = remote;
  for (const f of ADDED_FIELDS) {
    if (state[f] !== undefined || mine[f] === undefined) continue;
    state = { ...state, [f]: mine[f] };
  }
  return { state, restored: state !== remote };
}

/** What a save acknowledged up to `seq` no longer needs to replay. */
export const acknowledged = (pending: Pending[], seq: number): Pending[] => pending.filter((p) => p.seq > seq);

/** Shown when entries from an old copy of the app were kept. */
export const staleNotice = (added: number) =>
  `Kept ${added} entr${added === 1 ? 'y' : 'ies'} saved by an older copy of the app on another tab or device. Reload the app there so it stops using old data.`;
