import type { AppState, DayKey, Domain, RecallQuality, ReviewState } from '../domain/types';
import { hiddenTopicIds } from '../domain/tracks';
import { ladderRows, ladderStep } from '../domain/revisionStrategy';
import { studyWeekday } from '../lib/date';
import { WEEKDAY_DOMAINS } from './revisionCaps';
import { askedWithLecture, ladderOf } from './ladders';
import { isLearned } from './revision';
import { answeredQuestions } from './questions';

/**
 * Automatic revision dates for what you complete from a cut-over day on.
 *
 * Revision mode stays 'planned' (you pick dates for older topics), but anything completed on or
 * after `settings.autoRevisionSince` follows the ladder by itself: day 1, 3, 7, 14, 30, 60, 90.
 * Unset means the default cut-over below; `null` turns it off.
 */
export const AUTO_REVISION_FROM: DayKey = '2026-12-03';

export function autoRevisionSince(state: AppState): DayKey | undefined {
  const v = state.settings.autoRevisionSince;
  return v === null ? undefined : (v ?? AUTO_REVISION_FROM);
}

/** Does something completed on `learnedOn` get its revision dates from the ladder? */
export function autoRevision(state: AppState, learnedOn: DayKey | undefined): boolean {
  if (state.settings.revisionMode === 'auto') return true;
  const since = autoRevisionSince(state);
  return !!since && !!learnedOn && learnedOn >= since;
}

/**
 * Does this topic's next revision come from the ladder? Automatic mode, a date the ladder set
 * (not hand-picked), or completed from the cut-over day on.
 */
export function followsLadder(state: AppState, review: ReviewState, learnedOn: DayKey | undefined): boolean {
  return autoRevision(state, learnedOn) || (!!review.nextReviewAt && !review.planned);
}

export type RevisionStatus = 'done' | 'due' | 'missed' | 'projected';

export interface RevisionEvent {
  key: string;
  /** Item id, or question id when `question`. */
  id: string;
  question: boolean;
  domain: Domain;
  title: string;
  date: DayKey;
  status: RevisionStatus;
  quality?: RecallQuality;
  /** Which revision on the ladder (1 = day 1). */
  n: number;
  step: string;
  /** Dates come from the ladder (completed after the cut-over), not hand-picked. */
  auto: boolean;
}

interface Entry {
  id: string;
  question: boolean;
  domain: Domain;
  title: string;
  learnedOn?: DayKey;
  review: ReviewState;
}

function entries(state: AppState, domain?: Domain): Entry[] {
  const hidden = hiddenTopicIds(state);
  return [
    ...state.items
      .filter((it) => isLearned(it) && !hidden.has(it.topicId) && (!domain || it.domain === domain))
      .map((it) => ({ id: it.id, question: false, domain: it.domain, title: it.title, learnedOn: it.review.firstStudiedAt, review: it.review })),
    ...answeredQuestions(state, domain).map(({ q, review }) => ({ id: q.id, question: true, domain: q.domain, title: q.text, learnedOn: q.answeredAt, review })),
  ];
}

/**
 * Every revision between `from` and `to` (inclusive): done ones from the history, the scheduled
 * next one (due, or missed if its day has passed), and, for ladder-scheduled topics, the later
 * steps projected as if every recall goes well.
 */
export function revisionsBetween(state: AppState, from: DayKey, to: DayKey, today: DayKey, domain?: Domain): RevisionEvent[] {
  const out: RevisionEvent[] = [];
  const inRange = (d?: DayKey): d is DayKey => !!d && d >= from && d <= to;
  for (const e of entries(state, domain)) {
    const auto = followsLadder(state, e.review, e.learnedOn);
    const base = { id: e.id, question: e.question, domain: e.domain, title: e.title, auto };
    // Done: walk the history to know which ladder step each revision was.
    const { intervals, gentle } = ladderOf(state, e.id);
    let level = 0;
    e.review.history.forEach((h, i) => {
      const n = level + 1;
      if (inRange(h.date) && !(e.question && askedWithLecture(state, e.id, h.date))) out.push({ ...base, key: `${e.id}:h${i}`, date: h.date, status: 'done', quality: h.quality, n, step: ladderStep(n).label });
      if (h.quality === 'success') level += 1;
      else if (h.quality === 'fail' && !gentle) level = 0;
    });
    const next = e.review.nextReviewAt;
    if (!next) continue;
    const n = level + 1;
    if (inRange(next)) out.push({ ...base, key: `${e.id}:next`, date: next, status: next < today ? 'missed' : 'due', n, step: ladderStep(n).label });
    if (!auto || next < today) continue;
    for (const row of ladderRows({ learnedOn: e.learnedOn, history: e.review.history, nextReviewAt: next, intervals, today, gentle })) {
      // Revisions the ladder sets never land on a weekend (engine/revisionCaps).
      const date = row.date && WEEKDAY_DOMAINS.includes(e.domain) ? studyWeekday(row.date) : row.date;
      if (row.done || row.next || !inRange(date)) continue;
      out.push({ ...base, key: `${e.id}:p${row.n}`, date, status: 'projected', n: row.n, step: row.step.label });
    }
  }
  const rank: Record<RevisionStatus, number> = { missed: 0, due: 1, done: 2, projected: 3 };
  return out.sort((a, b) => a.date.localeCompare(b.date) || rank[a.status] - rank[b.status] || a.title.localeCompare(b.title));
}

/** Revisions scheduled in a period, and how many are done: for the weekly and monthly quests. */
export function revisionTally(state: AppState, from: DayKey, to: DayKey, today: DayKey): { done: number; total: number } {
  const evs = revisionsBetween(state, from, to, today).filter((e) => e.status !== 'projected');
  return { done: evs.filter((e) => e.status === 'done').length, total: evs.length };
}
