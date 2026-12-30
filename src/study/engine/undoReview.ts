import type { AppState, DayKey, RecallQuality, ReviewEntry, ReviewState } from '../domain/types';
import type { Ladder } from '../domain/retention';
import { addDays } from '../lib/date';
import { ActionError, type Ctx } from './actions';
import { ladderOf } from './ladders';
import { lectureQuestions } from './lectureQuestions';
import { questionReview, unaskWithLecture } from './questions';
import { nextInterval } from './revision';
import { autoRevision } from './revisionCalendar';
import { reconcileClaims, reverseXp, withoutEvents } from './undo';

/** A recorded revision: which card or question, on which day, and how it went. */
export interface ReviewRef {
  id: string;
  question?: boolean;
  date: DayKey;
  quality?: RecallQuality;
}

/** The date the revision after `history` is due on the ladder. Nothing once the ladder has ended (Keep fresh). */
function dueAfter(history: ReviewEntry[], learnedOn: DayKey | undefined, stage: number, ladder: Ladder): DayKey | undefined {
  const last = history[history.length - 1];
  if (!last) return learnedOn && addDays(learnedOn, ladder.intervals[0] ?? 1);
  const wins = history.filter((h) => h.quality === 'success').length;
  if (ladder.gentle && wins >= ladder.intervals.length) return undefined;
  return addDays(last.date, last.interval || (ladder.intervals[stage] ?? 1));
}

/** The review as if entry `at` never happened. The next date goes back only when it was the last one: a later revision set its own. */
function withoutEntry(review: ReviewState, at: number, ladder: Ladder, learnedOn: DayKey | undefined, auto: boolean): ReviewState {
  const gone = review.history[at];
  const history = review.history.filter((_, i) => i !== at);
  const stage = history.reduce((s, h) => nextInterval(s, h.quality, ladder).stage, 0);
  const next: ReviewState = {
    ...review,
    history,
    stage,
    lastReviewedAt: history[history.length - 1]?.date,
    successCount: Math.max(0, review.successCount - (gone.quality === 'success' ? 1 : 0)),
    lapseCount: Math.max(0, review.lapseCount - (gone.quality === 'fail' ? 1 : 0)),
  };
  if (at < review.history.length - 1) return next;
  const due = gone.dueAt ?? (auto ? dueAfter(history, learnedOn, stage, ladder) : undefined);
  // A topic off the ladder only ever had dates you picked.
  return { ...next, nextReviewAt: due, planned: due && !auto ? true : undefined };
}

/**
 * Takes back a revision recorded by mistake, on whatever day it was: its record, its XP, a quest it
 * completed that day, and the date it moved. A lecture's questions asked in it go back too.
 */
export function undoReview(state: AppState, ref: ReviewRef, ctx: Ctx): AppState {
  const card = ref.question ? undefined : state.items.find((i) => i.id === ref.id);
  const question = ref.question ? state.questions?.find((q) => q.id === ref.id) : undefined;
  if (!card && !question) throw new ActionError('That topic no longer exists.');
  const review = card ? card.review : questionReview(state, ref.id);
  const at = review.history.map((h) => h.date === ref.date && (!ref.quality || h.quality === ref.quality)).lastIndexOf(true);
  if (at < 0) throw new ActionError('That revision is already undone.');
  const gone = review.history[at];
  const title = card ? card.title : question!.text;
  const learnedOn = card ? card.review.firstStudiedAt : question!.answeredAt;
  const after = withoutEntry(review, at, ladderOf(state, ref.id), learnedOn, autoRevision(state, learnedOn));

  let next: AppState = state;
  if (card) {
    if (card.domain === 'hld') next = lectureQuestions(state, card.id).reduce((s, q) => unaskWithLecture(s, q.id, gone.date), next);
    next = { ...next, items: next.items.map((i) => (i.id === card.id ? { ...i, review: after, updatedAt: ctx.now } : i)) };
  } else {
    next = { ...next, questionReviews: { ...(next.questionReviews ?? {}), [ref.id]: { ...review, ...after } } };
  }

  const mine = (a: AppState['activity'][number]) => a.type === 'review' && a.date === gone.date && a.quality === gone.quality && (card ? a.itemId === card.id : !a.itemId && a.label === `Question · ${title}`);
  const event = [...state.activity].reverse().find(mine);
  if (event) next = withoutEvents(next, [event.id]);
  // One reward a day: it goes only when no other revision of it is left on that day.
  if (!after.history.some((h) => h.date === gone.date)) next = reverseXp(next, 'review', `${ref.id}:${gone.date}`, `Undone · ${title}`, ctx);
  return reconcileClaims(next, [gone.date], ctx);
}

/** The date a topic is next revised on, to say where an undo put it. */
export const nextRevisionOf = (state: AppState, ref: Pick<ReviewRef, 'id' | 'question'>): DayKey | undefined =>
  ref.question ? questionReview(state, ref.id).nextReviewAt : state.items.find((i) => i.id === ref.id)?.review.nextReviewAt;
