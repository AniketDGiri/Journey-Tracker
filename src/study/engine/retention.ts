import type { AppState, DayKey, Domain, PracticeItem, RecallQuality, ReviewState } from '../domain/types';
import { CATCH_UP_OVER, FRESH_DAYS, revisesOn, revisionRoom } from '../domain/retention';
import { isPlanCard } from '../domain/coursePlan';
import { hiddenTopicIds } from '../domain/tracks';
import { diffDays } from '../lib/date';
import { askedWithLecture } from './ladders';
import { lectureOfQuestion } from './lectureQuestions';
import { answeredQuestions } from './questions';
import { isLearned } from './revision';
import { LECTURES_A_DAY, revisionCaps } from './revisionCaps';

/**
 * What to revise today: what is due, up to the day's limit, and if there is room, something older
 * that has no date (Keep fresh). Read from the reviews each time, nothing is stored. Keep fresh is
 * only offered: leaving it costs nothing.
 */

export type StudySubject = 'dsa' | 'hld';

export interface TodayRevision {
  id: string;
  question: boolean;
  domain: Domain;
  title: string;
  topic?: string;
  /** Last revised, or studied when it never was. */
  last?: DayKey;
  due?: DayKey;
  /** From Keep fresh, not due. */
  fresh: boolean;
}

export interface SubjectToday {
  todo: TodayRevision[];
  /** Due too, but over the day's limit. */
  waiting: TodayRevision[];
  done: TodayRevision[];
}

const touched = (r: ReviewState): DayKey => [r.lastReviewedAt, r.lastStudiedAt, r.firstStudiedAt].reduce<string>((a, d) => (d && d > a ? d : a), '');

/** Lectures are topics of their own; everything else goes by its topic. */
const topicKey = (it: PracticeItem) => (isPlanCard(it.id) ? it.id : it.topicId);

function learnedItems(state: AppState, domain?: Domain): PracticeItem[] {
  const hidden = hiddenTopicIds(state);
  return state.items.filter((i) => isLearned(i) && !hidden.has(i.topicId) && (!domain || i.domain === domain));
}

/** Everything due in a section, oldest first, whatever the day has room for. */
function dueEntries(state: AppState, today: DayKey, domain: StudySubject) {
  const items = learnedItems(state, domain).filter((i) => i.review.nextReviewAt && i.review.nextReviewAt <= today);
  const ids = new Set(items.map((i) => i.id));
  // A question whose lecture is due is asked with it.
  const questions = answeredQuestions(state, domain).filter(({ q, review }) => review.nextReviewAt && review.nextReviewAt <= today && !ids.has(lectureOfQuestion(state, q.id) ?? ''));
  return { items, questions };
}

/** So much is due that today is for catching up: revisions only, in both sections, up to the full limits. */
export const mustCatchUp = (state: AppState, today: DayKey): boolean =>
  (['dsa', 'hld'] as const).reduce((n, d) => {
    const { items, questions } = dueEntries(state, today, d);
    return n + items.length + questions.length;
  }, 0) > CATCH_UP_OVER;

export function revisionToday(state: AppState, today: DayKey, domain: StudySubject): SubjectToday {
  const items = learnedItems(state, domain);
  const questions = answeredQuestions(state, domain);
  const topics = new Map(state.topics.map((t) => [t.id, t.name]));
  const ofItem = (i: PracticeItem, fresh = false): TodayRevision => ({ id: i.id, question: false, domain, title: i.title, topic: isPlanCard(i.id) ? 'Lecture' : topics.get(i.topicId), last: touched(i.review) || undefined, due: fresh ? undefined : i.review.nextReviewAt, fresh });

  const all = dueEntries(state, today, domain);
  const due = [
    ...all.items.map((i) => ({ e: ofItem(i), stage: i.review.stage })),
    ...all.questions.map(({ q, review }) => ({ e: { id: q.id, question: true, domain, title: q.text, topic: 'Question', last: review.lastReviewedAt ?? q.answeredAt, due: review.nextReviewAt, fresh: false }, stage: review.stage })),
  ]
    .sort((a, b) => a.e.due!.localeCompare(b.e.due!) || a.stage - b.stage || a.e.title.localeCompare(b.e.title))
    .map((x) => x.e);

  const done: TodayRevision[] = [
    ...items.filter((i) => i.review.lastReviewedAt === today).map((i) => ofItem(i)),
    ...questions.filter(({ q, review }) => review.lastReviewedAt === today && !askedWithLecture(state, q.id, today)).map(({ q }) => ({ id: q.id, question: true, domain, title: q.text, topic: 'Question', last: today, fresh: false })),
  ];

  const cap = revisionCaps(state)[domain] ?? Infinity;
  const dayRoom = mustCatchUp(state, today) ? cap : revisionRoom(domain, today, cap);
  // One you picked for today counts against the full limit, not the smaller one of a day for learning.
  const picked = new Set([...items.filter((i) => i.review.planned && i.review.nextReviewAt === today).map((i) => i.id), ...questions.filter(({ review }) => review.planned && review.nextReviewAt === today).map(({ q }) => q.id)]);
  let lectures = domain === 'hld' ? Math.max(0, LECTURES_A_DAY - done.filter((d) => !d.question).length) : Infinity;
  const todo: TodayRevision[] = [];
  const waiting: TodayRevision[] = [];
  for (const e of due) {
    if (done.length + todo.length < (picked.has(e.id) ? cap : dayRoom) && (e.question || lectures > 0)) {
      todo.push(e);
      if (!e.question) lectures -= 1;
    } else waiting.push(e);
  }

  // Room left, on a day that revises this subject: DSA fills it, System Design only when nothing else came up.
  const want = !revisesOn(domain, today) || waiting.length ? 0 : domain === 'dsa' ? dayRoom - done.length - todo.length : due.length + done.length ? 0 : 1;
  if (want > 0) todo.push(...keepFresh(items, today).slice(0, want).map((i) => ofItem(i, true)));
  return { todo, waiting, done };
}

/**
 * The longest-untouched topics first, each with its longest-untouched item that has no revision
 * date. A topic you are working on comes last, but its old items still count, so a day isn't left empty.
 */
function keepFresh(items: PracticeItem[], today: DayKey): PracticeItem[] {
  const topics = new Map<string, { last: string; pick?: PracticeItem }>();
  for (const it of items) {
    const at = touched(it.review);
    const t = topics.get(topicKey(it)) ?? { last: '' };
    if (at > t.last) t.last = at;
    if (!it.review.nextReviewAt && (!t.pick || at < touched(t.pick.review) || (at === touched(t.pick.review) && it.id < t.pick.id))) t.pick = it;
    topics.set(topicKey(it), t);
  }
  return [...topics.values()]
    .filter((t) => t.pick && (!touched(t.pick.review) || diffDays(touched(t.pick.review), today) >= FRESH_DAYS))
    .sort((a, b) => a.last.localeCompare(b.last) || a.pick!.id.localeCompare(b.pick!.id))
    .map((t) => t.pick!);
}

// ── Topic freshness ──────────────────────────────────────────────────────

export interface TopicFreshness {
  key: string;
  name: string;
  domain: Domain;
  learned: number;
  /** Last revised, with how it went; absent when never revised. */
  revised?: { on: DayKey; quality: RecallQuality };
  /** Last revised or studied. */
  last?: DayKey;
}

/** When each topic (or lecture) was last revised, longest ago first. */
export function topicFreshness(state: AppState, domain?: Domain): TopicFreshness[] {
  const names = new Map(state.topics.map((t) => [t.id, t.name]));
  const out = new Map<string, TopicFreshness>();
  for (const it of learnedItems(state, domain)) {
    const key = topicKey(it);
    const row = out.get(key) ?? { key, name: isPlanCard(it.id) ? it.title : (names.get(it.topicId) ?? 'Topic'), domain: it.domain, learned: 0 };
    row.learned += 1;
    const at = touched(it.review);
    if (at && at > (row.last ?? '')) row.last = at;
    const h = it.review.history[it.review.history.length - 1];
    if (h && h.date >= (row.revised?.on ?? '')) row.revised = { on: h.date, quality: h.quality };
    out.set(key, row);
  }
  return [...out.values()].sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '') || a.name.localeCompare(b.name));
}
