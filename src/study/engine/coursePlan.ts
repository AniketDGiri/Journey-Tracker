import type { AppState, DayKey, PracticeItem, ReviewEntry } from '../domain/types';
import { makeItem } from '../domain/catalog';
import { ladderProgress } from '../domain/revisionStrategy';
import {
  EXTRA_LINES,
  MAX_LESSON_MIN,
  NOTES_MIN,
  PLAN_CARD_TITLES,
  PLAN_CYCLES,
  PLAN_FRIDAYS,
  PLAN_INTERVALS,
  PLAN_LINES,
  PLAN_REVISION_DAYS,
  PLAN_TOPIC_ID,
  PLAN_TOPIC_NAME,
  WATCH_MIN,
  emptyCourseLog,
  emptyCoursePlan,
  isPlanCard,
  mockTitle,
  notesFor,
  type CourseLogState,
  type CoursePlanState,
  type PlanCycle,
  type PlanLine,
  type PlanScore,
  type StudyLog,
} from '../domain/coursePlan';
import { addDays } from '../lib/date';
import { ActionError, activity, logProgress, reviewItem, type Ctx } from './actions';
import { isLearned } from './revision';
import { reconcileClaims, reverseXp, withoutEvents } from './undo';

/**
 * The course plan page (Study → Course Plan). A tick is an ordinary completed card, so XP, streaks,
 * quests and the revision calendar all follow from it; taking a tick back uses the same undo.
 */

export const coursePlanOf = (state: AppState): CoursePlanState => state.coursePlan ?? emptyCoursePlan();

const patch = (state: AppState, change: Partial<CoursePlanState>, ctx: Ctx): AppState => ({ ...state, coursePlan: { ...coursePlanOf(state), ...change, at: ctx.now } });

function without<T>(rec: Record<string, T>, key: string): Record<string, T> {
  const next = { ...rec };
  delete next[key];
  return next;
}

const cardOf = (state: AppState, id: string): PracticeItem | undefined => state.items.find((i) => i.id === id);

// ── Ticks ────────────────────────────────────────────────────────────────

/** Done and first revision. The card is made now, the first time it is ticked. */
export function tickLine(state: AppState, id: string, ctx: Ctx): AppState {
  const title = PLAN_CARD_TITLES.get(id);
  if (!title) throw new ActionError('That line isn’t in the plan.');
  const have = cardOf(state, id);
  if (have && isLearned(have)) return state;
  let next = state;
  if (!have) {
    if (!next.topics.some((t) => t.id === PLAN_TOPIC_ID)) {
      const topic = { id: PLAN_TOPIC_ID, domain: 'hld' as const, name: PLAN_TOPIC_NAME, tier: 0, prerequisites: [], target: PLAN_CARD_TITLES.size - EXTRA_LINES.length, description: 'Lessons and designs from your Course Plan', custom: true };
      next = { ...next, topics: [...next.topics, topic] };
    }
    next = { ...next, items: [...next.items, makeItem({ id, domain: 'hld', topicId: PLAN_TOPIC_ID, kind: 'concept', title, custom: true }, ctx.now)] };
  }
  next = logProgress(next, id, { status: 'independent' }, ctx);
  const plan = coursePlanOf(next);
  return plan.later[id] ? patch(next, { later: without(plan.later, id) }, ctx) : next;
}

/** Takes a tick back. A line revised since keeps it: those revisions really happened. */
export function untickLine(state: AppState, id: string, ctx: Ctx): AppState {
  const card = cardOf(state, id);
  if (!card || !isLearned(card)) return state;
  if (card.review.history.length) throw new ActionError('You’ve revised this since, so it stays done. Take back the revision first.');
  const next = logProgress(state, id, { status: 'not-started' }, ctx);
  // A tick from longer ago keeps its record (it is history), but not its revision dates.
  return {
    ...next,
    items: next.items.map((i) => (i.id === id && i.review.stage >= 0 ? { ...i, review: { ...i.review, stage: -1, nextReviewAt: undefined, planned: undefined } } : i)),
  };
}

/** Sets a line aside for the catch-up week (or brings it back), so the next one can start. */
export function setLater(state: AppState, id: string, later: boolean, ctx: Ctx): AppState {
  const plan = coursePlanOf(state);
  if (later === !!plan.later[id]) return state;
  return patch(state, { later: later ? { ...plan.later, [id]: ctx.today } : without(plan.later, id) }, ctx);
}

/** A cycle's catch-up topic. The ones that are revised have a card; the rest are just ticked. */
export function setCatchup(state: AppState, cycle: PlanCycle, done: boolean, ctx: Ctx): AppState {
  if (!cycle.catchup) return state;
  if (cycle.catchup.card) return done ? tickLine(state, cycle.catchup.card, ctx) : untickLine(state, cycle.catchup.card, ctx);
  const plan = coursePlanOf(state);
  if (done === !!plan.catchups[cycle.id]) return state;
  return patch(state, { catchups: done ? { ...plan.catchups, [cycle.id]: ctx.today } : without(plan.catchups, cycle.id) }, ctx);
}

// ── Scores ───────────────────────────────────────────────────────────────

/** Writes, changes or (with `null`) takes back a 1–5 score and the activity it recorded. */
function putScore(state: AppState, field: 'scores' | 'mocks', id: string, score: number | null, label: string | undefined, ctx: Ctx): AppState {
  const all = coursePlanOf(state)[field];
  const prev = all[id];
  if (score === null) {
    if (!prev) return state;
    let next = patch(state, { [field]: without(all, id) }, ctx);
    if (prev.event) next = reconcileClaims(withoutEvents(next, [prev.event]), [prev.date], ctx);
    return next;
  }
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new ActionError('Pick a score from 1 to 5.');
  if (prev?.score === score) return state;
  if (prev) return patch(state, { [field]: { ...all, [id]: { ...prev, score } } }, ctx);
  let next = state;
  const entry: PlanScore = { date: ctx.today, score };
  if (label) {
    next = activity(next, ctx, { type: 'progress', domain: 'hld', label });
    entry.event = next.activity[next.activity.length - 1].id;
  }
  return patch(next, { [field]: { ...all, [id]: entry } }, ctx);
}

/** A Friday design's score. A design with no lesson is also ticked, which starts its revisions. */
export function scoreFriday(state: AppState, id: string, score: number | null, ctx: Ctx): AppState {
  const f = PLAN_FRIDAYS.find((x) => x.id === id);
  if (!f) throw new ActionError('That design isn’t in the plan.');
  const next = f.card ? (score === null ? untickLine(state, f.card, ctx) : tickLine(state, f.card, ctx)) : state;
  return putScore(next, 'scores', id, score, f.card ? undefined : `Design: ${f.title}`, ctx);
}

export function scoreMock(state: AppState, id: string, score: number | null, ctx: Ctx): AppState {
  const title = mockTitle(id);
  if (!title) throw new ActionError('That mock isn’t in the plan.');
  return putScore(state, 'mocks', id, score, `${title} interview`, ctx);
}

// ── Time on a lesson ─────────────────────────────────────────────────────

const courseLogOf = (state: AppState): CourseLogState => state.courseLog ?? emptyCourseLog();
const lineOf = (id: string) => PLAN_LINES.find((l) => l.id === id) ?? EXTRA_LINES.find((l) => l.id === id);

export interface LessonProgress {
  watched: number;
  watchTotal: number;
  noted: number;
  notesTotal: number;
  /** 0–100, watching and notes together. 100 only when both are complete, or the lesson is ticked. */
  percent: number;
  /** Minutes left, notes included. */
  left: number;
  /** The length is a guess: the course doesn't show it and you haven't set it. */
  estimated: boolean;
  /** Minutes logged today. */
  today: { watch: number; notes: number };
  logged: boolean;
}

export function lessonProgress(state: AppState, line: PlanLine, today: DayKey): LessonProgress {
  const log = courseLogOf(state);
  const entries = log.progress[line.id] ?? [];
  const sum = (kind: StudyLog['kind'], day?: DayKey) => entries.reduce((t, e) => (e.kind === kind && (!day || e.date === day) ? t + e.min : t), 0);
  const card = cardOf(state, line.id);
  const done = !!card && isLearned(card);
  const watchTotal = log.lengths[line.id] ?? line.minutes;
  const notesTotal = notesFor(watchTotal);
  const watched = done ? watchTotal : Math.min(watchTotal, sum('watch'));
  const noted = done ? notesTotal : Math.min(notesTotal, sum('notes'));
  return {
    watched,
    watchTotal,
    noted,
    notesTotal,
    percent: Math.floor(((watched + noted) / (watchTotal + notesTotal)) * 100),
    left: watchTotal + notesTotal - watched - noted,
    estimated: !!line.estimated && log.lengths[line.id] === undefined,
    today: { watch: sum('watch', today), notes: sum('notes', today) },
    logged: entries.length > 0,
  };
}

/** Adds a day's worth of watching (20 min) or notes (30 min), or what is left when that is less. */
export function logLesson(state: AppState, id: string, kind: StudyLog['kind'], ctx: Ctx): AppState {
  const line = lineOf(id);
  if (!line) throw new ActionError('That lesson isn’t in the plan.');
  const p = lessonProgress(state, line, ctx.today);
  const min = kind === 'watch' ? Math.min(WATCH_MIN, p.watchTotal - p.watched) : Math.min(NOTES_MIN, p.notesTotal - p.noted);
  if (min <= 0) return state;
  const next = activity(state, ctx, { type: 'progress', domain: 'hld', label: `${kind === 'watch' ? 'Watched' : 'Notes'}: ${line.title} · ${min} min` });
  const log = courseLogOf(state);
  const entry: StudyLog = { date: ctx.today, kind, min, event: next.activity[next.activity.length - 1].id };
  return { ...next, courseLog: { ...log, progress: { ...log.progress, [id]: [...(log.progress[id] ?? []), entry] }, at: ctx.now } };
}

/** Takes back the last time logged on a lesson, with its activity. */
export function undoLesson(state: AppState, id: string, ctx: Ctx): AppState {
  const log = courseLogOf(state);
  const entries = log.progress[id];
  const last = entries?.[entries.length - 1];
  if (!last) return state;
  const rest = entries.slice(0, -1);
  const next: AppState = { ...state, courseLog: { ...log, progress: rest.length ? { ...log.progress, [id]: rest } : without(log.progress, id), at: ctx.now } };
  return last.event ? reconcileClaims(withoutEvents(next, [last.event]), [last.date], ctx) : next;
}

/** Sets a lesson's real length, for one the course doesn't show. */
export function setLessonLength(state: AppState, id: string, minutes: number, ctx: Ctx): AppState {
  if (!lineOf(id)) throw new ActionError('That lesson isn’t in the plan.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_LESSON_MIN) throw new ActionError(`Enter the length in minutes, from 1 to ${MAX_LESSON_MIN}.`);
  const log = courseLogOf(state);
  if (log.lengths[id] === minutes) return state;
  return { ...state, courseLog: { ...log, lengths: { ...log.lengths, [id]: minutes }, at: ctx.now } };
}

// ── Revisions ────────────────────────────────────────────────────────────

/** Revisions can be ticked a little early (Friday, for one due on Monday), never the day it was last studied. */
const EARLY_DAYS = 3;
/** The last revision can be taken back today, or tomorrow for a late-night mistake. */
const UNDO_DAYS = 1;

export interface RevisionBox {
  /** Day 3, 14, 30 or 90. */
  day: number;
  done?: DayKey;
  /** When the next one is due. Only on the next box. */
  due?: DayKey;
  canTick: boolean;
  canUndo: boolean;
}

/** The four revision boxes of a plan card. */
export function revisionBoxes(card: PracticeItem | undefined, today: DayKey): RevisionBox[] {
  const learned = !!card && isLearned(card);
  const history = card?.review.history ?? [];
  const { level, reachedOn } = ladderProgress(history, true);
  const last = history[history.length - 1];
  return PLAN_REVISION_DAYS.map((day, i) => {
    const n = i + 1;
    if (!learned) return { day, canTick: false, canUndo: false };
    if (n <= level) return { day, done: reachedOn[n], canTick: false, canUndo: n === level && last?.quality === 'success' && last.date >= addDays(today, -UNDO_DAYS) };
    const due = n === level + 1 ? card.review.nextReviewAt : undefined;
    const touched = card.review.lastReviewedAt ?? card.review.firstStudiedAt ?? today;
    return { day, due, canTick: !!due && due <= addDays(today, EARLY_DAYS) && touched < today, canUndo: false };
  });
}

/** Remembered, or mostly forgotten (the same revision comes back in 3 days). */
export const revise = (state: AppState, id: string, remembered: boolean, ctx: Ctx): AppState => reviewItem(state, id, remembered ? 'success' : 'fail', ctx);

/** Takes back a plan card's last revision: its record, its XP, a quest it completed, and its next date. */
export function undoRevision(state: AppState, id: string, ctx: Ctx): AppState {
  const card = cardOf(state, id);
  const last = card?.review.history[card.review.history.length - 1];
  if (!card || !isPlanCard(id) || !last) return state;
  if (last.date < addDays(ctx.today, -UNDO_DAYS)) throw new ActionError('Only a revision from today or yesterday can be taken back.');
  const history: ReviewEntry[] = card.review.history.slice(0, -1);
  const { level } = ladderProgress(history, true);
  const review = {
    ...card.review,
    history,
    stage: Math.min(level, PLAN_INTERVALS.length - 1),
    nextReviewAt: last.dueAt ?? ctx.today,
    lastReviewedAt: history[history.length - 1]?.date,
    successCount: Math.max(0, card.review.successCount - (last.quality === 'success' ? 1 : 0)),
    lapseCount: Math.max(0, card.review.lapseCount - (last.quality === 'fail' ? 1 : 0)),
  };
  let next: AppState = { ...state, items: state.items.map((i) => (i.id === id ? { ...card, review, updatedAt: ctx.now } : i)) };
  const event = [...state.activity].reverse().find((a) => a.type === 'review' && a.itemId === id && a.date === last.date);
  if (event) next = withoutEvents(next, [event.id]);
  // One reward a day: it goes only when no other revision of the card is left on that day.
  if (!history.some((h) => h.date === last.date)) next = reverseXp(next, 'review', `${id}:${last.date}`, `Undone · ${card.title}`, ctx);
  return reconcileClaims(next, [last.date], ctx);
}

// ── What the page shows ──────────────────────────────────────────────────

export interface CoursePlanView {
  cards: Map<string, PracticeItem>;
  isDone: (id: string) => boolean;
  catchupDone: (c: PlanCycle) => boolean;
  /** The one line to work on: the first that isn't done or set aside. */
  current?: PlanLine;
  /** The line after it. */
  upNext?: PlanLine;
  /** The cycle you are in. Undefined once all six are finished. */
  cycle?: PlanCycle;
  /** Lines set aside for the catch-up week, oldest first. */
  later: PlanLine[];
  /** The oldest plan revision that is due. */
  due?: PracticeItem;
  /** A plan card already revised today. */
  revisedToday?: PracticeItem;
  lessonsDone: number;
  extrasDone: number;
  designsTried: number;
  designsAt3: number;
  latestMock?: PlanScore;
}

export function coursePlanView(state: AppState, today: DayKey): CoursePlanView {
  const plan = coursePlanOf(state);
  const cards = new Map(state.items.filter((i) => isPlanCard(i.id)).map((i) => [i.id, i]));
  const isDone = (id: string) => {
    const c = cards.get(id);
    return !!c && isLearned(c);
  };
  const catchupDone = (c: PlanCycle) => !c.catchup || (c.catchup.card ? isDone(c.catchup.card) : !!plan.catchups[c.id]);
  const open = PLAN_LINES.filter((l) => !isDone(l.id) && !plan.later[l.id]);

  // A cycle is over once its lines and its catch-up are, or once the next one has been started.
  const cycle = PLAN_CYCLES.find((c, i) => {
    if (c.lines.some((l) => open.includes(l))) return true;
    const nextStarted = PLAN_CYCLES[i + 1]?.lines.some((l) => isDone(l.id));
    return !nextStarted && !catchupDone(c);
  });

  const learned = [...cards.values()].filter(isLearned);
  const due = learned.filter((c) => c.review.nextReviewAt && c.review.nextReviewAt <= today).sort((a, b) => a.review.nextReviewAt!.localeCompare(b.review.nextReviewAt!) || a.review.stage - b.review.stage)[0];

  // A design tried twice counts once, with its best score.
  const best = new Map<string, number>();
  for (const f of PLAN_FRIDAYS) {
    const s = plan.scores[f.id];
    if (s) best.set(f.design, Math.max(best.get(f.design) ?? 0, s.score));
  }
  const mocks = Object.values(plan.mocks).sort((a, b) => a.date.localeCompare(b.date));

  return {
    cards,
    isDone,
    catchupDone,
    current: open[0],
    upNext: open[1],
    cycle,
    later: PLAN_LINES.filter((l) => plan.later[l.id] && !isDone(l.id)).sort((a, b) => plan.later[a.id].localeCompare(plan.later[b.id])),
    due,
    revisedToday: learned.find((c) => c.review.lastReviewedAt === today),
    lessonsDone: PLAN_LINES.filter((l) => isDone(l.id)).length,
    extrasDone: EXTRA_LINES.filter((l) => isDone(l.id)).length,
    designsTried: best.size,
    designsAt3: [...best.values()].filter((s) => s >= 3).length,
    latestMock: mocks[mocks.length - 1],
  };
}
