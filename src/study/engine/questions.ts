import type { AppState, DayKey, Difficulty, Domain, PracticeItem, QuestionReview, RecallQuality } from '../domain/types';
import { hiddenQuestion } from '../domain/tracks';
import { questionXp, type ConceptLevel, type Question, type QuestionConcept, type QuestionPriority } from '../domain/questions';
import { ActionError, activity, onDay, type Ctx } from './actions';
import { LECTURE_QUESTION_LADDER } from '../domain/retention';
import { grant, grantedFor } from './progression';
import { addDays, diffDays } from '../lib/date';
import { applyRecall, isLearned, reschedule } from './revision';
import { reconcileClaims, reverseXp } from './undo';
import { autoRevision, followsLadder } from './revisionCalendar';
import { askedWithLecture, ladderOf } from './ladders';
import { lectureOfQuestion } from './lectureQuestions';
import { uid } from '../lib/id';

/** The questions shown (the Notion roadmap's own ones are left out until you work on them). */
export function questionsOf(state: AppState, domain?: Domain): Question[] {
  const hidden = hiddenQuestion(state);
  return (state.questions ?? []).filter((q) => (!domain || q.domain === domain) && !hidden(q));
}

/** Progress of a concept: a linked item's own progress, or the player's tick for a free-text one. */
export function conceptLevel(concept: QuestionConcept, items: Map<string, PracticeItem>): ConceptLevel {
  const it = concept.itemId ? items.get(concept.itemId) : undefined;
  if (!it) return concept.known ? 3 : 0;
  if (it.status === 'independent') return 3;
  if (isLearned(it)) return 2;
  return it.status === 'not-started' ? 0 : 1;
}

/** Every concept behind an open question is learned: it can be answered now. */
export function isReady(q: Question, items: Map<string, PracticeItem>): boolean {
  return !q.answeredAt && q.concepts.length > 0 && q.concepts.every((c) => conceptLevel(c, items) >= 2);
}

export interface QuestionInput {
  domain: Domain;
  topicId?: string;
  text: string;
  difficulty: Difficulty;
  priority: QuestionPriority;
  source?: string;
  /** New concepts arrive without an id. */
  concepts: { id?: string; name: string; itemId?: string; known?: boolean }[];
}

function clean(input: QuestionInput, existing: QuestionConcept[] = []): Omit<Question, 'id' | 'createdAt' | 'updatedAt' | 'answeredAt'> {
  const text = input.text.trim();
  if (!text) throw new ActionError('Write the question first.');
  const seen = new Set<string>();
  const concepts: QuestionConcept[] = [];
  for (const c of input.concepts) {
    const name = c.name.trim();
    const key = c.itemId ?? name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const prev = existing.find((e) => e.id === c.id);
    concepts.push({ id: c.id ?? uid('qc'), name, ...(c.itemId ? { itemId: c.itemId } : {}), ...((c.known ?? prev?.known) && !c.itemId ? { known: true } : {}) });
  }
  return {
    domain: input.domain,
    ...(input.topicId ? { topicId: input.topicId } : {}),
    text,
    difficulty: input.difficulty,
    priority: input.priority,
    ...(input.source?.trim() ? { source: input.source.trim() } : {}),
    concepts,
  };
}

export function addQuestion(state: AppState, input: QuestionInput, ctx: Ctx): { state: AppState; id: string } {
  const q: Question = { id: uid('q'), ...clean(input), createdAt: ctx.today, updatedAt: ctx.now };
  return { state: { ...state, questions: [q, ...(state.questions ?? [])] }, id: q.id };
}

const find = (state: AppState, id: string) => {
  const q = (state.questions ?? []).find((x) => x.id === id);
  if (!q) throw new ActionError('That question no longer exists.');
  return q;
};

const put = (state: AppState, q: Question): AppState => ({ ...state, questions: (state.questions ?? []).map((x) => (x.id === q.id ? q : x)) });

/** XP for an answered question follows its difficulty and priority, so editing those re-prices it. */
function settleXp(state: AppState, q: Question, ctx: Ctx): AppState {
  if (!q.answeredAt) return reverseXp(state, 'question', q.id, `Question reopened · ${q.text}`, ctx);
  const target = questionXp(q);
  const raised = grant(state, { type: 'question', ref: q.id, target, reason: `Question answered · ${q.text}`, domain: q.domain }, ctx.today, ctx.now).state;
  return reverseXp(raised, 'question', q.id, `Question re-rated · ${q.text}`, ctx, target);
}

export function updateQuestion(state: AppState, id: string, input: QuestionInput, ctx: Ctx): AppState {
  const q = find(state, id);
  const next: Question = { ...q, ...clean(input, q.concepts), topicId: input.topicId || undefined, source: input.source?.trim() || undefined, updatedAt: ctx.now };
  return settleXp(put(state, next), next, ctx);
}

/** Answered ↔ open. Answering earns XP; reopening takes it back. */
export function setAnswered(state: AppState, id: string, answered: boolean, ctx: Ctx): AppState {
  const q = find(state, id);
  if (!!q.answeredAt === answered) return state;
  const next: Question = { ...q, answeredAt: answered ? ctx.today : undefined, updatedAt: ctx.now };
  let out = settleXp(put(state, next), next, ctx);
  // Automatic mode, or answered from the cut-over day on: the first revision follows the ladder. Otherwise you pick the day.
  const r = questionReview(out, id);
  // A lecture's question has no dates of its own: it is asked when the lecture is revised.
  if (answered && autoRevision(state, ctx.today) && !r.nextReviewAt && !lectureOfQuestion(state, id)) {
    out = putReview(out, id, { ...r, nextReviewAt: addDays(ctx.today, ladderOf(state, id).intervals[0] ?? 1) });
  }
  return out;
}

/**
 * Answered on `day` (today or earlier). An open question is answered on that day, earning its XP
 * there; an answered one has its date moved, with its XP, so streaks, quests and charts count it on
 * the right day. Its first revision follows the ladder from that day when the ladder applies.
 */
export function answerQuestionOn(state: AppState, id: string, day: DayKey, ctx: Ctx): AppState {
  const q = find(state, id);
  const c = onDay(day, ctx);
  if (!q.answeredAt) return setAnswered(state, id, true, c);
  const was = q.answeredAt;
  if (was === day) return state;
  let next = put(state, { ...q, answeredAt: day, updatedAt: ctx.now });
  next = { ...next, xp: next.xp.map((x) => (x.type === 'question' && x.ref === id && x.date === was ? { ...x, date: day, at: c.now } : x)) };
  const r = questionReview(next, id);
  if (!r.history.length && !r.planned) {
    if (lectureOfQuestion(next, id)) return reconcileClaims(next, [was], ctx);
    if (autoRevision(next, day)) next = putReview(next, id, { ...r, nextReviewAt: addDays(day, ladderOf(next, id).intervals[0] ?? 1) });
    else if (r.nextReviewAt && autoRevision(next, was)) next = putReview(next, id, { ...r, nextReviewAt: undefined });
  }
  // A day that loses the answer loses a daily quest it had claimed for it.
  return reconcileClaims(next, [was], ctx);
}

/** A free-text concept is ticked off by hand; a linked one follows its item. */
export function toggleConceptKnown(state: AppState, id: string, conceptId: string, ctx: Ctx): AppState {
  const q = find(state, id);
  const c = q.concepts.find((x) => x.id === conceptId);
  if (!c) throw new ActionError('That concept no longer exists.');
  if (c.itemId && state.items.some((i) => i.id === c.itemId)) throw new ActionError('This concept follows its item: log progress on the item instead.');
  return put(state, { ...q, concepts: q.concepts.map((x) => (x.id === conceptId ? { ...x, known: !x.known || undefined } : x)), updatedAt: ctx.now });
}

export function deleteQuestion(state: AppState, id: string, ctx: Ctx): AppState {
  const q = find(state, id);
  const gone = reverseXp(state, 'question', q.id, `Question deleted · ${q.text}`, ctx);
  // Its plan entries go with it.
  const { [id]: _drop, ...reviews } = gone.questionReviews ?? {};
  return {
    ...gone,
    questions: (gone.questions ?? []).filter((x) => x.id !== id),
    goals: gone.goals.filter((g) => g.questionId !== id),
    ...(gone.questionReviews ? { questionReviews: reviews } : {}),
  };
}

// ── Revision ─────────────────────────────────────────────────────────────
// An answered question goes into revision like a learned item: its schedule lives in
// `state.questionReviews` (keyed by question id), planned by hand in Quests → Revision plan.

const NO_REVIEW: QuestionReview = { stage: -1, successCount: 0, lapseCount: 0, history: [] };

export const questionReview = (state: AppState, id: string): QuestionReview => state.questionReviews?.[id] ?? NO_REVIEW;

const putReview = (state: AppState, id: string, review: QuestionReview): AppState => ({ ...state, questionReviews: { ...(state.questionReviews ?? {}), [id]: review } });

/** Answered questions, each with its revision schedule. */
export function answeredQuestions(state: AppState, domain?: Domain): { q: Question; review: QuestionReview }[] {
  return questionsOf(state, domain)
    .filter((q) => q.answeredAt)
    .map((q) => ({ q, review: questionReview(state, q.id) }));
}

export interface QuestionQueues {
  overdue: { q: Question; review: QuestionReview }[];
  today: { q: Question; review: QuestionReview }[];
  upcoming: { q: Question; review: QuestionReview }[];
}

/** Answered questions with a revision date: before today, today, or within `horizon` days. */
export function questionQueues(state: AppState, today: DayKey, domain?: Domain, horizon = 7): QuestionQueues {
  const out: QuestionQueues = { overdue: [], today: [], upcoming: [] };
  for (const e of answeredQuestions(state, domain)) {
    const next = e.review.nextReviewAt;
    if (!next) continue;
    const d = diffDays(today, next);
    if (d < 0) out.overdue.push(e);
    else if (d === 0) out.today.push(e);
    else if (d <= horizon) out.upcoming.push(e);
  }
  const byDate = (a: { review: QuestionReview }, b: { review: QuestionReview }) => (a.review.nextReviewAt! < b.review.nextReviewAt! ? -1 : 1);
  out.overdue.sort(byDate);
  out.upcoming.sort(byDate);
  return out;
}

/** Questions revised on `day`, on their own (not as part of a lecture's revision). */
export const questionsRevisedOn = (state: AppState, day: DayKey): number =>
  Object.entries(state.questionReviews ?? {}).filter(([id, r]) => r.lastReviewedAt === day && !askedWithLecture(state, id, day) && (state.questions ?? []).some((q) => q.id === id)).length;

/** Grade a recall of an answered question. Same XP as revising an item, once per question per day. */
export function reviseQuestion(state: AppState, id: string, quality: RecallQuality, ctx: Ctx): AppState {
  const q = find(state, id);
  if (!q.answeredAt) throw new ActionError('Answer the question first, then it can be revised.');
  const prev = questionReview(state, id);
  const ladder = ladderOf(state, id);
  const auto = followsLadder(state, prev, q.answeredAt) || (ladder.gentle && quality !== 'success');
  let next = putReview(state, id, { ...applyRecall(prev, quality, ctx.today, ladder, auto), ...(prev.confidence ? { confidence: prev.confidence } : {}) });
  next = activity(next, ctx, { type: 'review', domain: q.domain, ...(q.topicId ? { topicId: q.topicId } : {}), quality, label: `Question · ${q.text}` });
  const xp = state.settings.xp;
  const amount = quality === 'success' ? xp.reviewSuccess : quality === 'partial' ? xp.reviewPartial : xp.reviewFail;
  next = grant(next, { type: 'review', ref: `${id}:${ctx.today}`, target: amount, reason: `Revision · ${q.text} (${quality})`, domain: q.domain }, ctx.today, ctx.now).state;
  return next;
}

/**
 * How a question went while its lecture was revised. It is part of that one revision, so it earns
 * nothing itself; a missed one comes back alone in 3 days.
 */
export function askWithLecture(state: AppState, id: string, remembered: boolean, ctx: Ctx): AppState {
  const q = find(state, id);
  if (!q.answeredAt) return state;
  const prev = questionReview(state, id);
  const next = applyRecall(prev, remembered ? 'success' : 'fail', ctx.today, LECTURE_QUESTION_LADDER);
  return putReview(state, id, { ...next, ...(prev.confidence ? { confidence: prev.confidence } : {}) });
}

/** Takes back `askWithLecture` of `day` when that lecture's revision is undone. One revised on its own that day stays. */
export function unaskWithLecture(state: AppState, id: string, day: DayKey): AppState {
  const r = questionReview(state, id);
  const last = r.history[r.history.length - 1];
  if (last?.date !== day || grantedFor(state, 'review', `${id}:${day}`) > 0) return state;
  const history = r.history.slice(0, -1);
  return putReview(state, id, {
    ...r,
    history,
    nextReviewAt: last.dueAt,
    lastReviewedAt: history[history.length - 1]?.date,
    successCount: Math.max(0, r.successCount - (last.quality === 'success' ? 1 : 0)),
    lapseCount: Math.max(0, r.lapseCount - (last.quality === 'fail' ? 1 : 0)),
  });
}

/** Put answered questions on the revision plan for `date`, or take them off it with `null`. */
export function planQuestionRevisions(state: AppState, ids: string[], date: DayKey | null, ctx: Ctx): AppState {
  if (date && date < ctx.today) throw new ActionError('Pick today or a later day.');
  let next = state;
  for (const id of ids) {
    const q = (state.questions ?? []).find((x) => x.id === id);
    if (!q?.answeredAt) continue;
    next = putReview(next, id, reschedule(questionReview(next, id), date ?? undefined));
  }
  return next;
}

/** How sure you are of an answered question's answer, 1–5. */
export function setQuestionConfidence(state: AppState, id: string, confidence: number, _ctx: Ctx): AppState {
  const q = find(state, id);
  if (!q.answeredAt) throw new ActionError('Answer the question first.');
  const c = Math.max(1, Math.min(5, Math.round(confidence)));
  return putReview(state, id, { ...questionReview(state, id), confidence: c });
}

// ── Parking Lot ──────────────────────────────────────────────────────────
// Something interesting found while revising goes to the questions of the section it
// belongs to, instead of turning a 15-minute revision into a 2-hour detour.

export const PARKED_PREFIX = 'Parking lot';

export const isParked = (q: Question) => !!q.parkedFrom || !!q.source?.startsWith(PARKED_PREFIX);

export interface ParkInput {
  domain: Domain;
  topicId?: string;
  text: string;
  /** What was being revised when it came up. */
  from?: string;
  /** Explore soon (high priority) or later. */
  explore: boolean;
}

export function parkQuestion(state: AppState, input: ParkInput, ctx: Ctx): { state: AppState; id: string } {
  const from = input.from?.trim();
  const r = addQuestion(
    state,
    {
      domain: input.domain,
      topicId: input.topicId,
      text: input.text,
      difficulty: 'medium',
      priority: input.explore ? 'high' : 'normal',
      source: from ? `${PARKED_PREFIX} · while revising ${from}` : PARKED_PREFIX,
      concepts: [],
    },
    ctx,
  );
  return { id: r.id, state: { ...r.state, questions: (r.state.questions ?? []).map((q) => (q.id === r.id ? { ...q, parkedFrom: from || PARKED_PREFIX } : q)) } };
}

/** Parked questions not yet answered, newest first. */
export const parkingLot = (state: AppState, domain?: Domain) => questionsOf(state, domain).filter((q) => isParked(q) && !q.answeredAt);
