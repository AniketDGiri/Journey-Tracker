import type { AppState, DayKey, Domain, QuestionReview, ReviewState } from '../domain/types';
import { hiddenTopicIds } from '../domain/tracks';
import { revisesOn, revisionRoom } from '../domain/retention';
import { addDays, diffDays, startOfWeek, studyWeekday } from '../lib/date';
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

/** The next day a revision can be put off to: a weekday, and one that revises its subject when that is given. */
export function nextStudyDay(today: DayKey, domain?: Domain): DayKey {
  let day = studyWeekday(addDays(today, 1));
  while (domain && !revisesOn(domain, day)) day = studyWeekday(addDays(day, 1));
  return day;
}

export const revisionCaps = (state: AppState): Partial<Record<Domain, number>> => ({ ...DEFAULT_REVISION_CAPS, ...(state.settings.revisionCaps ?? {}) });

interface Planned {
  id: string;
  question: boolean;
  date: DayKey;
  stage: number;
  title: string;
  /** A day you picked. It stays there while the day has room, even on a weekend. */
  picked: boolean;
  /** Goes before the others: 2 for a first revision, 1 for one already put off by a week or more. */
  rank: number;
}

const LATE_DAYS = 7;
function rankOf(review: Pick<ReviewState, 'history'>, date: DayKey): number {
  const last = review.history[review.history.length - 1];
  if (!last) return 2;
  // The day the ladder asked for, against the day it is on now.
  return diffDays(addDays(last.date, last.interval), date) >= LATE_DAYS ? 1 : 0;
}

/**
 * Keeps every day from tomorrow on within the caps, and each subject's revisions on the days the
 * other one is learned (domain/retention `revisesOn`). Today and overdue revisions are left alone
 * and nothing is moved earlier. Cards and answered questions both count.
 *
 * It goes week by week. A revision keeps its day when that day is right for it and has room. Otherwise
 * it takes the next right day of that week, then any weekday left in it, then the week after, where it goes
 * before what was already there. First revisions go before others, then what was already put off by a
 * week or more, so nothing is put off again and again. Once everything has a place, running this again
 * changes nothing.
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
        .map((i) => ({ id: i.id, question: false, date: i.review.nextReviewAt!, stage: i.review.stage, title: i.title, picked: !!i.review.planned, rank: rankOf(i.review, i.review.nextReviewAt!) })),
      ...answeredQuestions(state, domain)
        .filter(({ review }) => !!review.nextReviewAt && review.nextReviewAt >= from)
        .map(({ q, review }) => ({ id: q.id, question: true, date: review.nextReviewAt!, stage: review.stage, title: q.text, picked: !!review.planned, rank: rankOf(review, review.nextReviewAt!) })),
    ].sort(
      (a, b) => a.date.localeCompare(b.date) || a.stage - b.stage || Number(a.question) - Number(b.question) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
    );

    const load = new Map<DayKey, number>();
    const lectures = new Map<DayKey, number>();
    const fits = (d: DayKey, p: Planned) =>
      (load.get(d) ?? 0) < (p.picked ? cap : revisionRoom(domain, d, cap)) && !(domain === 'hld' && !p.question && (lectures.get(d) ?? 0) >= LECTURES_A_DAY);
    const stays = (p: Planned) => p.picked || revisesOn(domain, p.date);
    const place = (p: Planned, from: DayKey, monday: DayKey): boolean => {
      const days = Array.from({ length: 5 }, (_, i) => addDays(monday, i)).filter((d) => d >= from);
      const day = [...(from === p.date && stays(p) ? [from] : []), ...days.filter((d) => revisesOn(domain, d)), ...days].find((d) => fits(d, p));
      if (!day) return false;
      load.set(day, (load.get(day) ?? 0) + 1);
      if (!p.question) lectures.set(day, (lectures.get(day) ?? 0) + 1);
      if (day !== p.date) (p.question ? qMoves : moves).set(p.id, day);
      return true;
    };

    let next = 0;
    let carried: Planned[] = [];
    for (let monday = startOfWeek(planned[0]?.date ?? from); next < planned.length || carried.length; monday = addDays(monday, 7)) {
      const own: Planned[] = [];
      while (next < planned.length && planned[next].date < addDays(monday, 7)) own.push(planned[next++]);
      const over: Planned[] = [];
      const put = (list: Planned[], late: boolean) => {
        for (const p of list) if (!place(p, late ? monday : p.date, monday)) over.push(p);
      };
      put(carried.filter((p) => p.picked), true);
      put(own.filter((p) => p.picked), false);
      const moving = carried.filter((p) => !p.picked);
      const holding = own.filter((p) => !p.picked && stays(p));
      for (const rank of [2, 1, 0]) {
        put(moving.filter((p) => p.rank === rank), true);
        put(holding.filter((p) => p.rank === rank), false);
      }
      put(own.filter((p) => !stays(p)), false);
      carried = over;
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
