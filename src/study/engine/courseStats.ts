import type { AppState, DayKey, PracticeItem } from '../domain/types';
import { PLAN_CYCLES, PLAN_FRIDAYS, isPlanCard, mockTitle, type PlanLine, type PlanScore } from '../domain/coursePlan';
import { ladderProgress } from '../domain/revisionStrategy';
import { completedOn } from './actions';
import { allLines, courseLogOf } from './lessonGoals';
import { isLearned } from './revision';

/**
 * What you have achieved on the course, for the levels, the badges and the Milestones tab. All of it is
 * counted from what you ticked, logged and scored, so taking something back lowers it again.
 */

export interface DoneLecture {
  line: PlanLine;
  card: PracticeItem;
  on: DayKey;
}

export interface CourseStats {
  /** Lectures finished (the plan's, the extra ones and your own), in the order you finished them. */
  lectures: DoneLecture[];
  /** Ids of finished lectures and other plan cards. */
  done: Set<string>;
  /** Best score per design. */
  best: Map<string, number>;
  designsAt3: number;
  /** A design tried twice whose later score beat an earlier one. */
  improved: number;
  mocks: (PlanScore & { title: string })[];
  /** Lectures revised successfully up to day 30, and up to day 90. */
  remembered30: number;
  remembered90: number;
  /** Days with any watching, notes, tick, design or mock. */
  days: Set<DayKey>;
  minutes: { watch: number; notes: number };
}

const cache = new WeakMap<AppState, CourseStats>();

export function courseStats(state: AppState): CourseStats {
  const hit = cache.get(state);
  if (hit) return hit;
  const cards = new Map(state.items.filter((i) => isPlanCard(i.id) && isLearned(i)).map((i) => [i.id, i]));
  const lectures = allLines(state)
    .flatMap((line): DoneLecture[] => {
      const card = cards.get(line.id);
      return card ? [{ line, card, on: completedOn(state, card) ?? card.updatedAt.slice(0, 10) }] : [];
    })
    .sort((a, b) => a.on.localeCompare(b.on));
  const level = (c: PracticeItem) => ladderProgress(c.review.history, true).level;
  const scores = state.coursePlan?.scores ?? {};
  const best = new Map<string, number>();
  const first = new Map<string, number>();
  let improved = 0;
  for (const f of PLAN_FRIDAYS) {
    const s = scores[f.id]?.score;
    if (!s) continue;
    const was = first.get(f.design);
    if (was === undefined) first.set(f.design, s);
    else if (s > was) improved++;
    best.set(f.design, Math.max(best.get(f.design) ?? 0, s));
  }
  const mocks = Object.entries(state.coursePlan?.mocks ?? {})
    .map(([id, m]) => ({ ...m, title: mockTitle(id) ?? 'Mock' }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const logs = Object.values(courseLogOf(state).progress).flat();
  const sum = (kind: 'watch' | 'notes') => logs.reduce((n, e) => (e.kind === kind ? n + e.min : n), 0);
  const out: CourseStats = {
    lectures,
    done: new Set(cards.keys()),
    best,
    designsAt3: [...best.values()].filter((s) => s >= 3).length,
    improved,
    mocks,
    remembered30: lectures.filter((l) => level(l.card) >= 3).length,
    remembered90: lectures.filter((l) => level(l.card) >= 4).length,
    days: new Set([...logs.map((e) => e.date), ...lectures.map((l) => l.on), ...Object.values(scores).map((s) => s.date), ...mocks.map((m) => m.date)]),
    minutes: { watch: sum('watch'), notes: sum('notes') },
  };
  cache.set(state, out);
  return out;
}

/** Lectures of one chapter (a cycle of the plan) done. */
export const chapterDone = (state: AppState, cycleId: string): [done: number, all: number] => {
  const lines = PLAN_CYCLES.find((c) => c.id === cycleId)?.lines ?? [];
  const { done } = courseStats(state);
  return [lines.filter((l) => done.has(l.id)).length, lines.length];
};
