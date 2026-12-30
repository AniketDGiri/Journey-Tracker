import type { AppState, DayKey, PracticeItem } from '../domain/types';
import { makeItem } from '../domain/catalog';
import { ladderProgress } from '../domain/revisionStrategy';
import {
  EXTRA_LINES,
  MAX_LESSON_MIN,
  NOTES_MIN,
  PLAN_CARD_TITLES,
  PLAN_CYCLES,
  PLAN_FRIDAYS,
  PLAN_LINES,
  PLAN_REVISION_DAYS,
  PLAN_TOPIC_ID,
  PLAN_TOPIC_NAME,
  WATCH_MIN,
  DEFAULT_LECTURE_MIN,
  emptyCourseLog,
  emptyCoursePlan,
  isMyLecture,
  isPlanCard,
  mockTitle,
  myLectureId,
  type CoursePlanState,
  type PlanCycle,
  type PlanLine,
  type PlanScore,
  type StudyLog,
} from '../domain/coursePlan';
import { readingMinutes, sessionsFor } from '../domain/primer';
import { isLectureDay, SESSIONS_A_DAY } from '../domain/retention';
import { addDays } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError, activity, addGoal, logProgress, reviewItem, type Ctx } from './actions';
import { allLines, courseLogOf, isLessonGoal, lineOf, myLecturesOf } from './lessonGoals';
import { evaluateGoals, type GoalView } from './plan';
import { isLearned } from './revision';
import { renameLectureQuestions } from './lectureQuestions';
import { renameTask } from './todos';
import { reconcileClaims, withoutEvents } from './undo';

/**
 * The course on the System Design page. A tick is an ordinary completed card, so XP, streaks,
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

/** The card a plan line needs before it can be ticked or planned, made the first time. */
function withCard(state: AppState, id: string, title: string, ctx: Ctx): AppState {
  if (cardOf(state, id)) return state;
  let next = state;
  if (!next.topics.some((t) => t.id === PLAN_TOPIC_ID)) {
    const topic = { id: PLAN_TOPIC_ID, domain: 'hld' as const, name: PLAN_TOPIC_NAME, tier: 0, prerequisites: [], target: PLAN_CARD_TITLES.size - EXTRA_LINES.length, description: 'Lectures and designs of your System Design course', custom: true };
    next = { ...next, topics: [...next.topics, topic] };
  }
  return { ...next, items: [...next.items, makeItem({ id, domain: 'hld', topicId: PLAN_TOPIC_ID, kind: 'concept', title, custom: true }, ctx.now)] };
}

/** Done and first revision. The card is made now, unless the lesson was planned before. */
export function tickLine(state: AppState, id: string, ctx: Ctx): AppState {
  const title = PLAN_CARD_TITLES.get(id) ?? lineOf(state, id)?.title;
  if (!title) throw new ActionError('That line isn’t in the plan.');
  const have = cardOf(state, id);
  if (have && isLearned(have)) return state;
  let next = withCard(state, id, title, ctx);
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

export interface LessonProgress {
  /** Length of its video, and the reading that goes with it. The totals below also hold the time to take them in. */
  video: number;
  reading: number;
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
  const video = log.lengths[line.id] ?? line.minutes;
  const sessions = sessionsFor(line.id, video);
  const watchTotal = sessions * WATCH_MIN;
  const notesTotal = sessions * NOTES_MIN;
  const watched = done ? watchTotal : Math.min(watchTotal, sum('watch'));
  const noted = done ? notesTotal : Math.min(notesTotal, sum('notes'));
  return {
    video,
    reading: readingMinutes(line.id),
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

/**
 * Adds a day's worth of watching (20 min) or notes (30 min), or what is left when that is less.
 * `goal` is the planned session it was logged from. With nothing left (the lecture was finished
 * since), a session still counts in full for the past day you say you did it on.
 */
export function logLesson(state: AppState, id: string, kind: StudyLog['kind'], ctx: Ctx, goal?: string): AppState {
  const line = lineOf(state, id);
  if (!line) throw new ActionError('That lesson isn’t in the plan.');
  const p = lessonProgress(state, line, ctx.today);
  const size = kind === 'watch' ? WATCH_MIN : NOTES_MIN;
  const left = kind === 'watch' ? p.watchTotal - p.watched : p.notesTotal - p.noted;
  const min = left > 0 ? Math.min(size, left) : goal ? size : 0;
  if (min <= 0) return state;
  const next = activity(state, ctx, { type: 'progress', domain: 'hld', label: `${kind === 'watch' ? 'Watched' : 'Notes'}: ${line.title} · ${min} min` });
  const entry: StudyLog = { date: ctx.today, kind, min, event: next.activity[next.activity.length - 1].id, ...(goal && { goal }) };
  return putProgress(next, id, [...(courseLogOf(state).progress[id] ?? []), entry], ctx);
}

/** Saves a lecture's logged time: your own lectures keep theirs beside them. */
function putProgress(state: AppState, id: string, entries: StudyLog[], ctx: Ctx): AppState {
  // Logged for a past day, `ctx` is on that day: the log must not look older than the copy already saved.
  const at = (was?: string) => (was && was > ctx.now ? was : ctx.now);
  const change = (all: Record<string, StudyLog[]>) => (entries.length ? { ...all, [id]: entries } : without(all, id));
  if (isMyLecture(id)) {
    const mine = myLecturesOf(state);
    return { ...state, myLectures: { ...mine, progress: change(mine.progress), at: at(mine.at) } };
  }
  const log = state.courseLog ?? emptyCourseLog();
  return { ...state, courseLog: { ...log, progress: change(log.progress), at: at(log.at) } };
}

/** Where a planned session's half is in the log: logged from that session, else from none, else the last one of that day. */
function halfAt(entries: StudyLog[], only: { kind: StudyLog['kind']; date: DayKey; goal?: string }): number {
  const last = (ok: (e: StudyLog) => boolean) => entries.map((e) => e.kind === only.kind && e.date === only.date && ok(e)).lastIndexOf(true);
  for (const ok of [(e: StudyLog) => !!only.goal && e.goal === only.goal, (e: StudyLog) => !e.goal, () => true]) if (last(ok) >= 0) return last(ok);
  return -1;
}

/** Takes back the last time logged on a lesson (or one kind on one day), with its activity. */
export function undoLesson(state: AppState, id: string, ctx: Ctx, only?: { kind: StudyLog['kind']; date: DayKey; goal?: string }): AppState {
  const entries = courseLogOf(state).progress[id] ?? [];
  const at = only ? halfAt(entries, only) : entries.length - 1;
  const last = entries[at];
  if (!last) return state;
  const rest = entries.filter((_, i) => i !== at);
  const next = putProgress(state, id, rest, ctx);
  return last.event ? reconcileClaims(withoutEvents(next, [last.event]), [last.date], ctx) : next;
}

/** Moves a logged half to the earlier day it was really done on. */
function moveLesson(state: AppState, id: string, only: { kind: StudyLog['kind']; date: DayKey; goal: string }, on: Ctx): AppState {
  const entries = courseLogOf(state).progress[id] ?? [];
  const at = halfAt(entries, only);
  const entry = entries[at];
  if (!entry) return state;
  const next = putProgress(state, id, entries.map((e, i) => (i === at ? { ...e, date: on.today, goal: only.goal } : e)), on);
  const activity = next.activity.map((a) => (a.id === entry.event ? { ...a, date: on.today, at: on.now } : a));
  return reconcileClaims({ ...next, activity }, [entry.date], on);
}

/** Sets a lesson's real length, for one the course doesn't show. */
export function setLessonLength(state: AppState, id: string, minutes: number, ctx: Ctx): AppState {
  const line = lineOf(state, id);
  if (!line) throw new ActionError('That lesson isn’t in the plan.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_LESSON_MIN) throw new ActionError(`Enter the length in minutes, from 1 to ${MAX_LESSON_MIN}.`);
  if (line.own) return editLecture(state, id, { title: line.title, minutes, link: line.link }, ctx);
  const log = state.courseLog ?? emptyCourseLog();
  if (log.lengths[id] === minutes) return state;
  return { ...state, courseLog: { ...log, lengths: { ...log.lengths, [id]: minutes }, at: ctx.now } };
}

// ── Your own lectures ────────────────────────────────────────────────────

export interface LectureInput {
  title: string;
  /** Missing: you don't know it yet, so an hour is assumed until you set it. */
  minutes?: number;
  link?: string;
}

function checkLecture(input: LectureInput) {
  const title = input.title.trim().slice(0, 200);
  if (!title) throw new ActionError('Name the lecture first.');
  const { minutes } = input;
  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_LESSON_MIN)) throw new ActionError(`Enter the length in minutes, from 1 to ${MAX_LESSON_MIN}.`);
  const link = input.link?.trim();
  if (link && !/^https?:\/\/\S+$/i.test(link)) throw new ActionError('Paste a full link that starts with https://');
  return { title, minutes: minutes ?? DEFAULT_LECTURE_MIN, ...(minutes === undefined && { estimated: true }), ...(link && { link }) };
}

/** Adds a lecture of your own. It is planned, logged, ticked and revised like the course's. */
export function addLecture(state: AppState, input: LectureInput, ctx: Ctx): AppState {
  const next = checkLecture(input);
  if (allLines(state).some((l) => l.title.toLowerCase() === next.title.toLowerCase())) throw new ActionError('That lecture is already on the page.');
  const mine = myLecturesOf(state);
  return { ...state, myLectures: { ...mine, list: [...mine.list, { id: myLectureId(uid('l')), ...next, addedOn: ctx.today }], at: ctx.now } };
}

/** Changes its name, length or link. A card it already has is renamed with it. */
export function editLecture(state: AppState, id: string, input: LectureInput, ctx: Ctx): AppState {
  const mine = myLecturesOf(state);
  if (!mine.list.some((m) => m.id === id)) throw new ActionError('That lecture no longer exists.');
  const next = checkLecture(input);
  if (allLines(state).some((l) => l.id !== id && l.title.toLowerCase() === next.title.toLowerCase())) throw new ActionError('Another lecture already has that name.');
  const was = lineOf(state, id)!.title;
  const asked = was === next.title ? state : renameLectureQuestions(state, id, next.title, ctx);
  let out: AppState = {
    ...asked,
    myLectures: { ...mine, list: mine.list.map((m) => (m.id === id ? { id, ...next, addedOn: m.addedOn } : m)), at: ctx.now },
    items: state.items.map((i) => (i.id === id && i.title !== next.title ? { ...i, title: next.title, updatedAt: ctx.now } : i)),
  };
  if (was === next.title) return out;
  // Its tasks in the Planner carry the name too.
  const goals = new Set(state.goals.filter((g) => g.itemId === id).map((g) => g.id));
  for (const [day, plan] of Object.entries(state.productivity?.days ?? {}))
    for (const t of plan.tasks) if (t.title === was && goals.has(state.todos?.meta[t.id]?.goal ?? '')) out = renameTask(out, day, t.id, next.title, ctx);
  return out;
}

/** Removes a lecture you added, with its plans. Study time already recorded stays in your history, and its questions stay under Other questions. */
export function removeLecture(state: AppState, id: string, ctx: Ctx): AppState {
  const mine = myLecturesOf(state);
  if (!mine.list.some((m) => m.id === id)) return state;
  const card = cardOf(state, id);
  if (card && isLearned(card)) throw new ActionError('You’ve finished this lecture. Take its tick back first.');
  return {
    ...state,
    myLectures: { list: mine.list.filter((m) => m.id !== id), progress: without(mine.progress, id), at: ctx.now },
    items: state.items.filter((i) => i.id !== id),
    goals: state.goals.filter((g) => g.itemId !== id),
  };
}

// ── Planning a lesson ────────────────────────────────────────────────────

/** A lesson as sessions of 20 minutes watching or reading and 30 minutes of notes. */
export function sessionsOf(p: LessonProgress): { watched: boolean; noted: boolean }[] {
  const n = Math.max(1, Math.ceil(p.watchTotal / WATCH_MIN), Math.ceil(p.notesTotal / NOTES_MIN));
  return Array.from({ length: n }, (_, i) => ({
    watched: p.watched >= Math.min((i + 1) * WATCH_MIN, p.watchTotal),
    noted: p.noted >= Math.min((i + 1) * NOTES_MIN, p.notesTotal),
  }));
}

/** Sessions of 20 + 30 minutes a lesson still needs. */
export const roundsLeft = (p: LessonProgress): number => Math.max(Math.ceil((p.watchTotal - p.watched) / WATCH_MIN), Math.ceil((p.notesTotal - p.noted) / NOTES_MIN));

/** What one planned round of a lesson takes: 50 minutes, or less when little is left. */
export const roundMinutes = (p: LessonProgress): number => Math.min(WATCH_MIN, p.watchTotal - p.watched) + Math.min(NOTES_MIN, p.notesTotal - p.noted);

/**
 * The days a lesson lands on when planned from `day` for `count` sessions: two on each System Design day,
 * so a day can be listed twice. Any other day is used only when you picked it, for one. Sessions already planned count.
 */
export function lessonDays(state: AppState, id: string, day: DayKey, count: number): DayKey[] {
  const planned = state.goals.filter((g) => g.itemId === id && g.period === 'day' && isLessonGoal(g)).map((g) => g.start);
  const out: DayKey[] = [];
  for (let d = day, i = 0; out.length < count && i < 400; d = addDays(d, 1), i++) {
    const room = (isLectureDay(d) ? SESSIONS_A_DAY : d === day ? 1 : 0) - planned.filter((x) => x === d).length;
    for (let k = 0; k < room && out.length < count; k++) out.push(d);
  }
  return out;
}

/** Plans a lesson: `count` rounds from `day` on (`lessonDays`), or one any day of a week. */
export function planLesson(state: AppState, input: { id: string; period: 'day' | 'week' | 'month'; day: DayKey; count?: number }, ctx: Ctx): AppState {
  const line = lineOf(state, input.id);
  if (!line) throw new ActionError('That lesson isn’t in the plan.');
  const p = lessonProgress(state, line, ctx.today);
  if (p.left <= 0) throw new ActionError('That lecture is finished. Its revisions are planned for you.');
  if (input.period === 'day' && input.day < ctx.today) throw new ActionError('Pick today or a future date.');
  const next = withCard(state, line.id, line.title, ctx);
  if (input.period !== 'day') return addGoal(next, { itemId: line.id, period: input.period, day: input.day }, ctx);
  const count = Math.max(1, Math.min(Math.round(input.count ?? 1), roundsLeft(p)));
  if (count === 1) return addGoal(next, { itemId: line.id, period: 'day', day: input.day }, ctx);
  return lessonDays(state, line.id, input.day, count).reduce((s, d) => addGoal(s, { itemId: line.id, period: 'day', day: d }, ctx), next);
}

/** Planned rounds of lessons, soonest first. */
export const lessonGoals = (state: AppState, today: DayKey): GoalView[] =>
  evaluateGoals(state, today)
    .filter((v) => v.lesson)
    .sort((a, b) => a.windowStart.localeCompare(b.windowStart) || a.goal.createdAt.localeCompare(b.goal.createdAt));

/** Whether a half of a planned round (or, without `kind`, the whole round) was done by the end of `day`. */
export function roundDoneBy(view: GoalView, day: DayKey, kind?: StudyLog['kind']): boolean {
  const by = kind === 'watch' ? view.lesson?.watchBy : kind === 'notes' ? view.lesson?.notesBy : undefined;
  return (!!by && by <= day) || (!!view.completedOn && view.completedOn <= day);
}

/**
 * Logs (or takes back) one half of a planned round. `ctx` can be on a past day (`onDay`): what was logged
 * later than that and went to this round moves to that day, so the day's quest counts it.
 */
export function setRoundHalf(state: AppState, view: GoalView, kind: StudyLog['kind'], done: boolean, ctx: Ctx): AppState {
  const on = kind === 'watch' ? view.lesson?.watchOn : view.lesson?.notesOn;
  const { id: goal, itemId, period, start } = view.goal;
  if (!done) return on ? undoLesson(state, itemId, ctx, { kind, date: on, goal }) : state;
  if (roundDoneBy(view, ctx.today, kind)) return state;
  if (on) return moveLesson(state, itemId, { kind, date: on, goal }, ctx);
  return logLesson(state, itemId, kind, ctx, period === 'day' && start === ctx.today ? goal : undefined);
}

/** Ticks a whole planned round: whatever half is missing is logged. Unticking takes both back. */
export function setRound(state: AppState, view: GoalView, done: boolean, ctx: Ctx, on: Ctx = ctx): AppState {
  const l = view.lesson;
  if (!l) return state;
  if (done) return setRoundHalf(setRoundHalf(state, view, 'watch', true, on), view, 'notes', true, on);
  if (!l.watchOn && !l.notesOn) throw new ActionError('It’s done because the whole lecture is finished.');
  return setRoundHalf(setRoundHalf(state, view, 'watch', false, ctx), view, 'notes', false, ctx);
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

// ── What the page shows ──────────────────────────────────────────────────

export interface CoursePlanView {
  cards: Map<string, PracticeItem>;
  isDone: (id: string) => boolean;
  catchupDone: (c: PlanCycle) => boolean;
  /** The line to work on: planned today, else the one last studied, else the first that isn't done or set aside. */
  current?: PlanLine;
  /** The next open line in course order. */
  upNext?: PlanLine;
  /** The cycle you are in. Undefined once all six are finished. */
  cycle?: PlanCycle;
  /** Lines set aside for the catch-up week, oldest first. */
  later: PlanLine[];
  /** Every lecture done: the plan's, the extra ones and your own. */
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

  // Lessons can be taken in any order: today's planned one comes first, then the one you were last on.
  const byId = (id?: string) => (id && !isDone(id) ? lineOf(state, id) : undefined);
  const planned = lessonGoals(state, today).find((v) => v.goal.period === 'day' && v.goal.start === today && v.status !== 'done' && byId(v.goal.itemId));
  const log = courseLogOf(state);
  const last = allLines(state)
    .filter((l) => !isDone(l.id) && !plan.later[l.id] && log.progress[l.id]?.length)
    .sort((a, b) => log.progress[b.id][log.progress[b.id].length - 1].date.localeCompare(log.progress[a.id][log.progress[a.id].length - 1].date))[0];
  const current = byId(planned?.goal.itemId) ?? last ?? open[0];

  // A cycle is over once its lines and its catch-up are, or once the next one has been started.
  const cycle = PLAN_CYCLES.find((c, i) => {
    if (c.lines.some((l) => open.includes(l))) return true;
    const nextStarted = PLAN_CYCLES[i + 1]?.lines.some((l) => isDone(l.id));
    return !nextStarted && !catchupDone(c);
  });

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
    current,
    upNext: open.find((l) => l !== current),
    cycle,
    later: PLAN_LINES.filter((l) => plan.later[l.id] && !isDone(l.id)).sort((a, b) => plan.later[a.id].localeCompare(plan.later[b.id])),
    lessonsDone: allLines(state).filter((l) => isDone(l.id)).length,
    extrasDone: EXTRA_LINES.filter((l) => isDone(l.id)).length,
    designsTried: best.size,
    designsAt3: [...best.values()].filter((s) => s >= 3).length,
    latestMock: mocks[mocks.length - 1],
  };
}
