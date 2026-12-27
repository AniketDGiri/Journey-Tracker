import type { AppState, PracticeItem } from '../domain/types';
import { HELPED_LADDER, itemLadder, questionLadder, type Ladder } from '../domain/retention';
import { lectureOfQuestion } from './lectureQuestions';

const index = new WeakMap<PracticeItem[], Map<string, PracticeItem>>();

function itemById(state: AppState, id: string): PracticeItem | undefined {
  let m = index.get(state.items);
  if (!m) index.set(state.items, (m = new Map(state.items.map((i) => [i.id, i]))));
  return m.get(id);
}

/** How an item or an answered question is revised (domain/retention). */
export function ladderOf(state: AppState, id: string): Ladder {
  const item = itemById(state, id);
  if (item) return itemLadder(item, state.settings.intervals);
  const q = state.questions?.find((x) => x.id === id);
  return q ? questionLadder(q.domain, !!lectureOfQuestion(state, id), state.settings.intervals) : HELPED_LADDER;
}

/** Revised along with its lecture on `day`: part of that one revision, not another. */
export function askedWithLecture(state: AppState, questionId: string, day: string): boolean {
  const lecture = lectureOfQuestion(state, questionId);
  return !!lecture && !!itemById(state, lecture)?.review.history.some((h) => h.date === day);
}
