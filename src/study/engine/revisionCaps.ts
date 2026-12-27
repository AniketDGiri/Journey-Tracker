import type { AppState, DayKey, Domain, QuestionReview } from '../domain/types';
import { hiddenTopicIds } from '../domain/tracks';
import { addDays, studyWeekday } from '../lib/date';
import { isLearned } from './revision';
import { answeredQuestions } from './questions';
import type { Ctx } from './actions';

/**
 * At most this many revisions a day per section, from tomorrow on (asked for on 2026-12-22, so a
 * day's revision plan never gets overwhelming): 2 DSA and, since 2026-12-27, 2 System Design, the
 * second one only for a question (`LECTURES_A_DAY`). Sections not listed have no limit. `settings.revisionCaps` overrides these.
 */
export const DEFAULT_REVISION_CAPS: Partial<Record<Domain, number>> = { dsa: 2, hld: 2 };
/** Lectures revised a day in System Design. */
export const LECTURES_A_DAY = 1;

/**
 * System Design, DSA and Low-Level Design are studied Monday to Friday; weekends are for family (asked for on
 * 2026-12-26). A revision the ladder puts on a weekend moves to Monday, or the next day with room.
 */
export const WEEKDAY_DOMAINS: Domain[] = ['hld', 'dsa', 'lld'];

/** The next day a revision can be put off to: the next weekday, in every section. */
export const nextStudyDay = (today: DayKey): DayKey => studyWeekday(addDays(today, 1));

export const revisionCaps = (state: AppState): Partial<Record<Domain, number>> => ({ ...DEFAULT_REVISION_CAPS, ...(state.settings.revisionCaps ?? {}) });

interface Planned {
  id: string;
  question: boolean;
  date: DayKey;
  stage: number;
  title: string;
  /** Keeps to weekdays: a date the ladder set. A hand-picked weekend date stays where you put it. */
  weekdays: boolean;
}

/**
 * Keeps every day from tomorrow on within the caps. Revisions planned for a full day move to the
 * next day with room, first come first served: what was planned for an earlier day goes first, so
 * what was already on a later day can shift along after it. Nothing is ever moved earlier, today
 * and overdue revisions are left alone, and once every day fits, running this again changes
 * nothing. Cards and answered questions both count.
 *
 * Dates the ladder set also skip weekends (`WEEKDAY_DOMAINS`), in sections without a limit too.
 *
 * Within one day, the revision earliest on its ladder keeps its place (it is the one most at risk
 * of being forgotten); ties go to cards before questions, then by title.
 */
export function levelRevisions(state: AppState, ctx: Ctx): AppState {
  const caps = revisionCaps(state);
  const from = addDays(ctx.today, 1);
  const hidden = hiddenTopicIds(state);
  const moves = new Map<string, DayKey>();
  const qMoves = new Map<string, DayKey>();

  for (const domain of new Set([...(Object.keys(caps) as Domain[]), ...WEEKDAY_DOMAINS])) {
    const cap = caps[domain]! >= 1 ? caps[domain]! : Infinity;
    const planned: Planned[] = [
      ...state.items
        .filter((i) => i.domain === domain && isLearned(i) && !hidden.has(i.topicId) && !!i.review.nextReviewAt && i.review.nextReviewAt >= from)
        .map((i) => ({ id: i.id, question: false, date: i.review.nextReviewAt!, stage: i.review.stage, title: i.title, weekdays: WEEKDAY_DOMAINS.includes(domain) && !i.review.planned })),
      ...answeredQuestions(state, domain)
        .filter(({ review }) => !!review.nextReviewAt && review.nextReviewAt >= from)
        .map(({ q, review }) => ({ id: q.id, question: true, date: review.nextReviewAt!, stage: review.stage, title: q.text, weekdays: WEEKDAY_DOMAINS.includes(domain) && !review.planned })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.stage - b.stage || Number(a.question) - Number(b.question) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));

    const load = new Map<DayKey, number>();
    const lectures = new Map<DayKey, number>();
    const full = (d: DayKey, p: Planned) => (load.get(d) ?? 0) >= cap || (domain === 'hld' && !p.question && (lectures.get(d) ?? 0) >= LECTURES_A_DAY);
    for (const p of planned) {
      let day = p.weekdays ? studyWeekday(p.date) : p.date;
      // What doesn't fit goes to the next weekday, hand-picked or not.
      while (full(day, p)) day = WEEKDAY_DOMAINS.includes(domain) ? studyWeekday(addDays(day, 1)) : addDays(day, 1);
      load.set(day, (load.get(day) ?? 0) + 1);
      if (!p.question) lectures.set(day, (lectures.get(day) ?? 0) + 1);
      if (day !== p.date) (p.question ? qMoves : moves).set(p.id, day);
    }
  }

  if (!moves.size && !qMoves.size) return state;
  const items = moves.size
    ? state.items.map((i) => (moves.has(i.id) ? { ...i, review: { ...i.review, nextReviewAt: moves.get(i.id) }, updatedAt: ctx.now } : i))
    : state.items;
  let questionReviews = state.questionReviews;
  if (qMoves.size) {
    questionReviews = { ...(state.questionReviews ?? {}) };
    for (const [id, day] of qMoves) {
      const r: QuestionReview = answeredQuestions(state).find(({ q }) => q.id === id)!.review;
      questionReviews[id] = { ...r, nextReviewAt: day };
    }
  }
  return { ...state, items, questionReviews };
}
