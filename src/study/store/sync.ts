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

/** Every record a deletion can take away, by id. */
export function recordIds(s: AppState): Set<string> {
  const lists: ({ id: string }[] | undefined)[] = [s.sessions, s.activity, s.goals, s.items, s.questions, s.bossAttempts, s.fitness.logs, s.lifePlan?.goals, s.lifePlan?.milestones, s.lifePlan?.events, s.lifePlan?.trips, s.todos?.inbox];
  return new Set(lists.flatMap((l) => (l ?? []).map((x) => x.id)));
}

/** The state without these records. To-dos stay: one leaves the inbox when it gets a day, not only when deleted. */
export function withoutRecords(s: AppState, ids: ReadonlySet<string>): AppState {
  if (!ids.size) return s;
  const keep = <T extends { id: string }>(l: T[]): T[] => (l.some((x) => ids.has(x.id)) ? l.filter((x) => !ids.has(x.id)) : l);
  return {
    ...s,
    sessions: keep(s.sessions),
    activity: keep(s.activity),
    goals: keep(s.goals),
    items: keep(s.items),
    ...(s.questions ? { questions: keep(s.questions) } : {}),
    bossAttempts: keep(s.bossAttempts),
    fitness: { ...s.fitness, logs: keep(s.fitness.logs) },
    ...(s.lifePlan ? { lifePlan: { ...s.lifePlan, goals: keep(s.lifePlan.goals), milestones: keep(s.lifePlan.milestones), events: keep(s.lifePlan.events), trips: keep(s.lifePlan.trips) } } : {}),
  };
}

/**
 * Whether taking `mine` in place of `saved` would lose something `saved` has: a record (by id)
 * it lacks, a card or a day's plan changed later there, a revision recorded there only. A closed
 * tab's unsaved copy that would is not simply "the newest": an old app copy that could not
 * read the saved data still claimed it was up to date, and its copy wiped a day of work
 * (2026-12-23). Such a copy is folded in by id instead.
 */
export function dropsAnything(all: AppState, mine: AppState, deleted: ReadonlySet<string> = new Set()): boolean {
  // What was deleted in that copy is meant to be missing from it.
  const saved = withoutRecords(all, deleted);
  const lacks = <T>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string) => {
    const have = new Set((b ?? []).map(key));
    return (a ?? []).some((x) => !have.has(key(x)));
  };
  const id = (x: { id: string }) => x.id;
  if (
    lacks(saved.sessions, mine.sessions, id) ||
    lacks(saved.activity, mine.activity, id) ||
    lacks(saved.xp, mine.xp, (e) => `${e.type}:${e.ref}`) ||
    lacks(saved.goals, mine.goals, id) ||
    lacks(saved.items, mine.items, id) ||
    lacks(saved.questions, mine.questions, id) ||
    lacks(saved.lifePlan?.goals, mine.lifePlan?.goals, id) ||
    lacks(saved.lifePlan?.milestones, mine.lifePlan?.milestones, id) ||
    lacks(saved.lifePlan?.events, mine.lifePlan?.events, id) ||
    lacks(saved.lifePlan?.trips, mine.lifePlan?.trips, id) ||
    lacks(saved.todos?.inbox.filter((x) => !deleted.has(x.id)), mine.todos?.inbox, id)
  )
    return true;
  const myItems = new Map(mine.items.map((i) => [i.id, i.updatedAt]));
  if (saved.items.some((i) => i.updatedAt > (myItems.get(i.id) ?? ''))) return true;
  for (const [qid, r] of Object.entries(saved.questionReviews ?? {})) if (!deleted.has(qid) && (r.history?.length ?? 0) > (mine.questionReviews?.[qid]?.history?.length ?? 0)) return true;
  for (const [day, d] of Object.entries(saved.productivity?.days ?? {})) if ((d.at ?? '') > (mine.productivity?.days[day]?.at ?? '')) return true;
  for (const day of Object.keys(saved.timeBlocks ?? {})) if (!mine.timeBlocks?.[day]) return true;
  if ((saved.courseLog?.at ?? '') > (mine.courseLog?.at ?? '')) return true;
  if ((saved.myLectures?.at ?? '') > (mine.myLectures?.at ?? '')) return true;
  if ((saved.primer?.at ?? '') > (mine.primer?.at ?? '')) return true;
  if ((saved.coursePlan?.at ?? '') > (mine.coursePlan?.at ?? '')) return true;
  for (const [day, d] of Object.entries(saved.fitnessOS?.days ?? {})) if (d.at > (mine.fitnessOS?.days[day]?.at ?? '')) return true;
  for (const [day, w] of Object.entries(saved.fitnessOS?.waist ?? {})) if (w.at > (mine.fitnessOS?.waist[day]?.at ?? '')) return true;
  return false;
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
export const ADDED_FIELDS = ['productivity', 'questions', 'questionReviews', 'questionTopics', 'money', 'lifePlan', 'todos', 'timeBlocks', 'plannerPrefs', 'fitnessOS', 'coursePlan', 'courseLog', 'myLectures', 'primer'] as const;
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
