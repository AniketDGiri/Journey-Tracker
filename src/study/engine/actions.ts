import type {
  ActivityEvent,
  ActivityType,
  AppState,
  BossAttempt,
  DayKey,
  Domain,
  Goal,
  GoalPeriod,
  ItemStatus,
  Iso,
  PracticeItem,
  RecallQuality,
  SessionOutcome,
  Settings,
  StudySession,
  SubItem,
  Topic,
  XpRules,
  ReviewState,
} from '../domain/types';
import { RUBRICS, makeItem } from '../domain/catalog';
import { isDesignDay, itemLadder, SESSIONS_A_DAY } from '../domain/retention';
import { isLessonGoal } from './lessonGoals';
import { ladderOf } from './ladders';
import { lectureOfQuestion } from './lectureQuestions';
import { ladderProgress } from '../domain/revisionStrategy';
import { autoRevision, followsLadder } from './revisionCalendar';
import { uid } from '../lib/id';
import { addDays, isDayKey } from '../lib/date';
import { grant, levelInfo, totalXp } from './progression';
import { applyRecall, isLearned, ladderDate, reschedule } from './revision';
import { rubricRatio } from './mastery';
import { computeStreak } from './streak';
import { ACHIEVEMENTS, evaluateAchievements } from './achievements';
import { BOSSES, bossReward, bossScore } from './bosses';
import { syncPenalties } from './penalties';
import type { Quest } from './quests';
import { periodStart } from './plan';
import { syncCampaign } from './campaign';
import { newlyReached } from './planMilestones';
import { completionEvent, recentRecords, reconcileClaims, reverseXp, settleItem, studyDays, tickEvent, withoutEvents } from './undo';

/**
 * All state transitions live here as pure functions: (state, input, ctx) → state.
 * The UI never computes XP itself; it calls `run` and renders the feedback.
 */

export interface Ctx {
  today: DayKey;
  now: Iso;
}

export interface Feedback {
  xp: number;
  levelUp?: number;
  rankUp?: string;
  achievements: string[];
  /** Achievements this action took back (it undid what earned them). */
  revoked: string[];
  messages: string[];
}

export class ActionError extends Error {}

export function outcomeTarget(item: PracticeItem, xp: XpRules): number {
  if (!isLearned(item)) return 0;
  const mult = item.status === 'independent' ? 1 : xp.hintMultiplier;
  switch (item.kind) {
    case 'problem': {
      const d = item.difficulty ?? 'medium';
      const base = d === 'easy' ? xp.solveEasy : d === 'hard' ? xp.solveHard : xp.solveMedium;
      return base * mult;
    }
    case 'concept':
      return xp.conceptLearned * mult;
    case 'design':
      return xp.designComplete * rubricRatio(item) * mult;
    case 'machine-coding':
      return xp.lldImplemented * rubricRatio(item) * mult;
  }
}

export function activity(
  state: AppState,
  ctx: Ctx,
  ev: Omit<ActivityEvent, 'id' | 'date' | 'at'>,
): AppState {
  return { ...state, activity: [...state.activity, { id: uid('act'), date: ctx.today, at: ctx.now, ...ev }] };
}

function replaceItem(state: AppState, item: PracticeItem): AppState {
  return { ...state, items: state.items.map((i) => (i.id === item.id ? item : i)) };
}

function findItem(state: AppState, id: string): PracticeItem {
  const it = state.items.find((i) => i.id === id);
  if (!it) throw new ActionError('That item no longer exists.');
  return it;
}

// ── Items ────────────────────────────────────────────────────────────────

export type ItemMeta = Partial<Pick<PracticeItem, 'title' | 'difficulty' | 'url' | 'notes' | 'tags' | 'topicId' | 'kind'>>;

export function editItem(state: AppState, id: string, patch: ItemMeta, ctx: Ctx): AppState {
  const it = findItem(state, id);
  if (patch.title !== undefined && !patch.title.trim()) throw new ActionError('Title cannot be empty.');
  const topicId = patch.topicId ?? it.topicId;
  const topic = state.topics.find((t) => t.id === topicId);
  if (!topic) throw new ActionError('Pick a valid topic.');
  return replaceItem(state, { ...it, ...patch, domain: topic.domain, updatedAt: ctx.now });
}

export interface NewItemInput {
  topicId: string;
  kind: PracticeItem['kind'];
  title: string;
  difficulty?: PracticeItem['difficulty'];
  url?: string;
  notes?: string;
  tags?: string[];
  subItems?: SubItem[];
}

export function addItem(state: AppState, input: NewItemInput, ctx: Ctx): { state: AppState; id: string } {
  const title = input.title.trim();
  if (!title) throw new ActionError('Give the item a title.');
  const topic = state.topics.find((t) => t.id === input.topicId);
  if (!topic) throw new ActionError('Pick a topic.');
  const dup = state.items.find((i) => i.topicId === topic.id && i.title.toLowerCase() === title.toLowerCase());
  if (dup) throw new ActionError(`"${dup.title}" already exists in ${topic.name}.`);
  const item = makeItem(
    {
      id: uid('item'),
      domain: topic.domain,
      topicId: topic.id,
      kind: input.kind,
      title,
      difficulty: input.difficulty,
      url: input.url?.trim() || undefined,
      notes: input.notes ?? '',
      tags: input.tags ?? [],
      subItems: cleanSubItems(input.subItems ?? [], [], ctx.today),
      custom: true,
    },
    ctx.now,
  );
  return { state: { ...state, items: [...state.items, item] }, id: item.id };
}

// ── Sub-items ────────────────────────────────────────────────────────────

const LEARNED = new Set<ItemStatus>(['with-hints', 'independent']);

/** Trims titles and dates each tick: newly done steps get `today`, unticked ones lose it. */
function cleanSubItems(list: SubItem[], prev: SubItem[] = [], today?: DayKey): SubItem[] {
  const before = new Map(prev.map((s) => [s.id, s]));
  return list
    .map(({ doneAt, ...s }) => {
      const title = s.title.trim();
      if (!s.done) return { ...s, title };
      const at = doneAt ?? (before.get(s.id)?.done ? before.get(s.id)?.doneAt : today);
      return at ? { ...s, title, doneAt: at } : { ...s, title };
    })
    .filter((s) => s.title);
}

/**
 * What a checklist says about the item's outcome. Ticking every step completes
 * it; ticking some marks it in progress. Never downgrades: an item already
 * completed stays completed if a step is unticked (XP is never taken back).
 */
export function deriveStatus(status: ItemStatus, subItems: SubItem[] | undefined): ItemStatus {
  const list = subItems ?? [];
  if (!list.length || LEARNED.has(status)) return status;
  if (list.every((s) => s.done)) return 'independent';
  if (list.some((s) => s.done) && status === 'not-started') return 'attempted';
  return status;
}

/**
 * Stores the checklist; callers decide the status (see deriveStatus). Goals on removed steps go too,
 * and a step that was unticked takes back the study record its tick wrote.
 */
export function setSubItems(state: AppState, id: string, subItems: SubItem[], ctx: Ctx): AppState {
  const it = findItem(state, id);
  const list = cleanSubItems(subItems, it.subItems, ctx.today);
  const kept = new Set(list.map((s) => s.id));
  const stillDone = new Map(list.map((s) => [s.id, s.done]));
  let next = replaceItem(state, { ...it, subItems: list, updatedAt: ctx.now });
  next = { ...next, goals: next.goals.filter((g) => g.itemId !== id || !g.subItemId || kept.has(g.subItemId)) };

  const unticked = (it.subItems ?? []).filter((s) => s.done && stillDone.get(s.id) === false);
  const events = unticked.flatMap((s) => tickEvent(state, id, s) ?? []);
  if (!events.length) return next;
  return reconcileClaims(withoutEvents(next, events.map((e) => e.id)), events.map((e) => e.date), ctx);
}

/**
 * Puts an item back to the status `ev` moved it from, and takes back what the move earned.
 * Only if nothing has changed it since; otherwise the later change stands.
 */
function revertCompletion(state: AppState, ev: ActivityEvent, ctx: Ctx): AppState {
  const it = ev.itemId ? state.items.find((i) => i.id === ev.itemId) : undefined;
  if (!it || !ev.from || !ev.status || it.status !== ev.status || ev.from === ev.status) return state;
  const status = deriveStatus(ev.from, it.subItems);
  let next = replaceItem(withoutEvents(state, [ev.id]), { ...it, status, hintsUsed: status === 'with-hints' ? true : it.hintsUsed, updatedAt: ctx.now });
  next = settleItem(next, it.id, (x) => outcomeTarget(x, state.settings.xp), ctx);
  return reconcileClaims(next, [ev.date], ctx);
}

/**
 * One-click tick from a list: stores it and applies the derived outcome (XP, first revision).
 * Unticking undoes it: the step's record goes, and if the checklist had finished the item, that
 * completion (status, schedule, XP) is reverted. A completion you logged yourself is left alone.
 */
export function toggleSubItem(state: AppState, id: string, subId: string, ctx: Ctx): AppState {
  const it = findItem(state, id);
  const subItems = (it.subItems ?? []).map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
  const ticked = subItems.find((s) => s.id === subId)?.done;
  const next = setSubItems(state, id, subItems, ctx);
  if (!ticked) {
    // Looked up before the step's own record goes: it may be the very tick that finished the item.
    const done = isLearned(it) && !subItems.every((s) => s.done) ? completionEvent(state, id, it.status) : undefined;
    return done?.subItemId ? revertCompletion(next, done, ctx) : next;
  }
  const status = deriveStatus(it.status, subItems);
  return logProgress(next, id, { status, subItemId: subId, practiced: !isLearned(it) && status === it.status }, ctx);
}

// ── Done on an earlier day ───────────────────────────────────────────────

/** The context for recording something on `day`: today, or an earlier day (never a later one). */
export function onDay(day: DayKey, ctx: Ctx): Ctx {
  if (!isDayKey(day)) throw new ActionError('Pick a date.');
  if (day > ctx.today) throw new ActionError('That date is in the future.');
  return day === ctx.today ? ctx : { today: day, now: new Date(`${day}T12:00:00`).toISOString() };
}

/** The day an item was completed: its completion record, or (for older items with none) when it was first studied. */
export function completedOn(state: AppState, item: PracticeItem): DayKey | undefined {
  if (!isLearned(item)) return undefined;
  return completionEvent(state, item.id, item.status)?.date ?? item.review.firstStudiedAt;
}

/**
 * Moves a record to another day, with the XP it earned, so streaks, quests and charts count it there.
 * The item's study dates follow, and a day that no longer has the work loses a quest it had claimed.
 */
function moveEvent(state: AppState, ev: ActivityEvent, day: DayKey, ctx: Ctx): AppState {
  if (ev.date === day) return state;
  const at = onDay(day, ctx).now;
  let next: AppState = { ...state, activity: state.activity.map((a) => (a.id === ev.id ? { ...a, date: day, at } : a)) };
  const completion = (ev.type === 'solve' || ev.type === 'learn') && ev.itemId;
  if (completion) {
    next = { ...next, xp: next.xp.map((x) => (x.type === 'outcome' && x.ref === ev.itemId && x.amount > 0 && x.date === ev.date ? { ...x, date: day, at } : x)) };
  }
  if (ev.itemId) next = refreshStudyDates(next, ev.itemId, completion ? day : undefined);
  return reconcileClaims(next, [ev.date], ctx);
}

/** First / last studied from the log; an automatic first revision follows a moved completion. */
function refreshStudyDates(state: AppState, itemId: string, completedDay?: DayKey): AppState {
  const it = state.items.find((i) => i.id === itemId);
  if (!it) return state;
  const { first, last } = studyDays(state, itemId);
  const review = { ...it.review, firstStudiedAt: first ?? it.review.firstStudiedAt, lastStudiedAt: last ?? it.review.lastStudiedAt };
  if (completedDay && isLearned(it) && !review.history.length && !review.planned && autoRevision(state, completedDay)) {
    review.nextReviewAt = addDays(completedDay, itemLadder(it, state.settings.intervals).intervals[0] ?? 1);
  }
  return replaceItem(state, { ...it, review });
}

/**
 * Marks an item completed on `day` (with `status`, if it isn't completed yet). An item already
 * completed keeps its outcome and has its completion moved to that day.
 */
export function completeOn(state: AppState, id: string, status: ItemStatus, day: DayKey, ctx: Ctx): AppState {
  const it = findItem(state, id);
  const c = onDay(day, ctx);
  if (!isLearned(it)) {
    if (!LEARNED.has(status)) throw new ActionError('Pick a completed outcome.');
    return logProgress(state, id, { status }, c);
  }
  const ev = completionEvent(state, id, it.status);
  if (ev) return moveEvent(state, ev, day, ctx);
  // Completed before completions were recorded: record it on that day now.
  return refreshStudyDates(logProgress(state, id, { practiced: true }, c), id, day);
}

/** Ticks a step as done on `day`, or moves a ticked step (and what it recorded) to that day. */
export function stepDoneOn(state: AppState, id: string, subId: string, day: DayKey, ctx: Ctx): AppState {
  const it = findItem(state, id);
  const step = it.subItems?.find((s) => s.id === subId);
  if (!step) throw new ActionError('That step no longer exists.');
  const c = onDay(day, ctx);
  if (!step.done) return toggleSubItem(state, id, subId, c);
  const next = replaceItem(state, { ...it, subItems: it.subItems!.map((s) => (s.id === subId ? { ...s, doneAt: day } : s)), updatedAt: ctx.now });
  const ev = tickEvent(state, id, step);
  return ev ? moveEvent(next, ev, day, ctx) : next;
}

export function deleteItem(state: AppState, id: string): AppState {
  findItem(state, id);
  // XP and activity history are kept: they record work that really happened.
  return { ...state, items: state.items.filter((i) => i.id !== id), goals: state.goals.filter((g) => g.itemId !== id) };
}

// ── Planner goals ────────────────────────────────────────────────────────

type PlanKey = Pick<Goal, 'itemId' | 'subItemId' | 'questionId' | 'period' | 'start'>;

function samePlan(a: PlanKey, b: PlanKey): boolean {
  return a.itemId === b.itemId && a.subItemId === b.subItemId && a.questionId === b.questionId && a.period === b.period && a.start === b.start;
}

/** Plan a question for a day, week or month; done when it is answered. */
export function addQuestionGoal(state: AppState, input: { questionId: string; period: GoalPeriod; day: DayKey }, ctx: Ctx): AppState {
  const q = (state.questions ?? []).find((x) => x.id === input.questionId);
  if (!q) throw new ActionError('That question no longer exists.');
  if (q.answeredAt) throw new ActionError('That question is already answered.');
  const start = periodStart(input.period, input.day);
  if (start < periodStart(input.period, ctx.today)) throw new ActionError('Pick today or a future date.');
  const goal: Goal = { id: uid('goal'), itemId: '', questionId: q.id, period: input.period, start, createdAt: ctx.now, createdOn: ctx.today };
  if (state.goals.some((g) => samePlan(g, goal))) throw new ActionError('Already planned for that period.');
  return { ...state, goals: [...state.goals, goal] };
}

/** No lecture is planned for a Friday. One planned there earlier stays until it is moved. */
function checkLectureDay(g: Goal) {
  if (g.period === 'day' && isLessonGoal(g) && isDesignDay(g.start)) throw new ActionError('Fridays are for designing, not lectures. Pick another day.');
}

/** Already planned there. A lecture can be planned twice for one day: a System Design day has two sessions. */
function isPlannedTwice(state: AppState, g: Goal): boolean {
  const same = state.goals.filter((x) => x.id !== g.id && samePlan(x, g)).length;
  return same >= (g.period === 'day' && isLessonGoal(g) ? SESSIONS_A_DAY : 1);
}

export function addGoal(state: AppState, input: { itemId: string; subItemId?: string; period: GoalPeriod; day: DayKey }, ctx: Ctx): AppState {
  const it = findItem(state, input.itemId);
  if (input.subItemId && !it.subItems?.some((s) => s.id === input.subItemId)) throw new ActionError('That sub-item no longer exists.');
  const start = periodStart(input.period, input.day);
  if (start < periodStart(input.period, ctx.today)) throw new ActionError('Pick today or a future date.');
  const goal: Goal = { id: uid('goal'), itemId: it.id, subItemId: input.subItemId, period: input.period, start, createdAt: ctx.now, createdOn: ctx.today };
  checkLectureDay(goal);
  if (isPlannedTwice(state, goal)) throw new ActionError('Already planned for that period.');
  return { ...state, goals: [...state.goals, goal] };
}

/** Plan several steps (or the whole item, `undefined`) of one item for the same window. Ones already planned there are skipped. */
export function addGoals(state: AppState, input: { itemId: string; subItemIds: (string | undefined)[]; period: GoalPeriod; day: DayKey }, ctx: Ctx): AppState {
  const start = periodStart(input.period, input.day);
  const todo = input.subItemIds.filter((sub) => !state.goals.some((g) => samePlan(g, { itemId: input.itemId, subItemId: sub, period: input.period, start })));
  if (!todo.length) throw new ActionError('Already planned for that period.');
  return todo.reduce((s, sub) => addGoal(s, { itemId: input.itemId, subItemId: sub, period: input.period, day: input.day }, ctx), state);
}

export function moveGoal(state: AppState, goalId: string, period: GoalPeriod, day: DayKey, ctx: Ctx): AppState {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) throw new ActionError('That goal no longer exists.');
  const start = periodStart(period, day);
  if (start < periodStart(period, ctx.today)) throw new ActionError('Pick today or a future date.');
  checkLectureDay({ ...g, period, start });
  if (isPlannedTwice(state, { ...g, period, start })) throw new ActionError('Already planned for that period.');
  // Moving re-commits from today, so earlier work doesn't silently complete it.
  return { ...state, goals: state.goals.map((x) => (x.id === goalId ? { ...x, period, start, createdOn: ctx.today } : x)) };
}

export function removeGoal(state: AppState, goalId: string): AppState {
  return { ...state, goals: state.goals.filter((g) => g.id !== goalId) };
}

export interface ProgressInput {
  status?: ItemStatus;
  confidence?: number;
  minutes?: number;
  solveTimeMin?: number;
  rubric?: Record<string, boolean>;
  /** Force an activity entry even if nothing else changed (e.g. a re-solve). */
  practiced?: boolean;
  /** Where the work came from, so deleting or unticking it can take its record back (engine/undo). */
  subItemId?: string;
  sessionId?: string;
}

/** Undoing a completion within this many days takes back its record and XP (today, or yesterday's late-night mistake). */
const UNDO_DAYS = 1;
const STUDY_TYPES = new Set<ActivityType>(['solve', 'learn', 'attempt', 'progress']);

export function logProgress(state: AppState, id: string, input: ProgressInput, ctx: Ctx): AppState {
  const prev = findItem(state, id);
  const status = input.status ?? prev.status;
  const { intervals } = itemLadder({ domain: prev.domain, status }, state.settings.intervals);
  const statusChanged = status !== prev.status;
  const rubric = input.rubric ? { ...prev.rubric, ...input.rubric } : prev.rubric;
  const rubricKeys = prev.kind === 'design' || prev.kind === 'machine-coding' ? RUBRICS[prev.kind].map((r) => r.key) : [];
  const rubricGain = rubricKeys.filter((k) => rubric[k] && !prev.rubric[k]).length;
  const minutes = Math.max(0, Math.round(input.minutes ?? 0));

  let item: PracticeItem = {
    ...prev,
    status,
    rubric,
    confidence: input.confidence ?? prev.confidence,
    hintsUsed: status === 'with-hints' ? true : status === 'independent' ? false : prev.hintsUsed,
    timeSpentMin: prev.timeSpentMin + minutes,
    solveTimeMin:
      input.solveTimeMin && input.solveTimeMin > 0
        ? Math.min(prev.solveTimeMin ?? Infinity, input.solveTimeMin)
        : prev.solveTimeMin,
    updatedAt: ctx.now,
  };

  const becameLearned = isLearned(item) && !isLearned(prev);
  if (becameLearned) {
    item = {
      ...item,
      review: {
        ...item.review,
        stage: 0,
        firstStudiedAt: item.review.firstStudiedAt ?? ctx.today,
        lastStudiedAt: ctx.today,
        // Completed from the cut-over day on (or in automatic mode): the ladder sets the dates.
        nextReviewAt: autoRevision(state, ctx.today) ? addDays(ctx.today, intervals[0] ?? 1) : item.review.nextReviewAt,
      },
    };
  } else if (statusChanged || rubricGain || minutes || input.practiced) {
    item = { ...item, review: { ...item.review, lastStudiedAt: ctx.today, firstStudiedAt: item.review.firstStudiedAt ?? ctx.today } };
  }

  let next = replaceItem(state, item);

  const upgraded = statusChanged && isLearned(item); // first learn, or hints → independent
  let type: ActivityType | undefined;
  if (upgraded || (input.practiced && isLearned(item))) type = item.kind === 'concept' ? 'learn' : 'solve';
  else if (statusChanged && (status === 'attempted' || status === 'unsolved')) type = 'attempt';
  else if (rubricGain || minutes || input.practiced) type = 'progress';

  if (type) {
    const label =
      type === 'progress' && rubricGain
        ? `${item.title}: +${rubricGain} rubric step${rubricGain > 1 ? 's' : ''}`
        : item.title;
    next = activity(next, ctx, {
      type,
      domain: item.domain,
      itemId: item.id,
      topicId: item.topicId,
      status: item.status,
      difficulty: item.difficulty,
      minutes: minutes || undefined,
      label,
      ...(statusChanged ? { from: prev.status } : {}),
      ...(input.subItemId ? { subItemId: input.subItemId } : {}),
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    });
  }

  // Moved back (marked done or started, then undone): a recent record of it, and its XP, go too.
  // A completion from longer ago is history and stays.
  const since = addDays(ctx.today, -UNDO_DAYS);
  if (isLearned(prev) && !isLearned(item)) {
    const done = completionEvent(next, id, prev.status);
    if (done && done.date >= since) {
      const swept = recentRecords(next, id, since, 'completion');
      next = settleItem(withoutEvents(next, swept.map((e) => e.id)), id, (it) => outcomeTarget(it, state.settings.xp), ctx);
      next = reconcileClaims(next, swept.map((e) => e.date), ctx);
    }
  } else if (status === 'not-started' && prev.status !== 'not-started') {
    const swept = recentRecords(next, id, since, 'attempt');
    next = settleItem(withoutEvents(next, swept.map((e) => e.id)), id, (it) => outcomeTarget(it, state.settings.xp), ctx);
    next = reconcileClaims(next, swept.map((e) => e.date), ctx);
  }

  const target = outcomeTarget(item, state.settings.xp);
  if (target > 0) {
    next = grant(next, { type: 'outcome', ref: item.id, target, reason: `${item.title} — ${item.status === 'independent' ? 'independent' : 'with help'}`, domain: item.domain }, ctx.today, ctx.now).state;
  }
  return next;
}

export function reviewItem(state: AppState, id: string, quality: RecallQuality, ctx: Ctx): AppState {
  const prev = findItem(state, id);
  if (!isLearned(prev)) throw new ActionError('Only learned items can be revised. Log a solve first.');
  const ladder = itemLadder(prev, state.settings.intervals);
  // Forgotten things always get a date to come back on, also older ones you date by hand.
  const dated = followsLadder(state, prev.review, prev.review.firstStudiedAt) || (ladder.gentle && quality !== 'success');
  const item: PracticeItem = {
    ...prev,
    review: applyRecall(prev.review, quality, ctx.today, ladder, dated),
    updatedAt: ctx.now,
  };
  let next = replaceItem(state, item);
  next = activity(next, ctx, {
    type: 'review',
    domain: item.domain,
    itemId: item.id,
    topicId: item.topicId,
    quality,
    label: item.title,
  });
  const xp = state.settings.xp;
  const amount = quality === 'success' ? xp.reviewSuccess : quality === 'partial' ? xp.reviewPartial : xp.reviewFail;
  // One revision reward per item per day.
  next = grant(next, { type: 'review', ref: `${item.id}:${ctx.today}`, target: amount, reason: `Revision · ${item.title} (${quality})`, domain: item.domain }, ctx.today, ctx.now).state;
  return next;
}

export function rescheduleItem(state: AppState, id: string, date: DayKey, ctx: Ctx): AppState {
  const it = findItem(state, id);
  if (!isLearned(it)) throw new ActionError('Only learned items have a revision schedule.');
  return replaceItem(state, { ...it, review: reschedule(it.review, date), updatedAt: ctx.now });
}

/** Put learned items on the revision plan for `date`, or take them off it with `null`. */
export function planRevisions(state: AppState, ids: string[], date: DayKey | null, ctx: Ctx): AppState {
  if (date && date < ctx.today) throw new ActionError('Pick today or a later day.');
  const set = new Set(ids);
  return {
    ...state,
    items: state.items.map((it) => (set.has(it.id) && isLearned(it) ? { ...it, review: reschedule(it.review, date ?? undefined), updatedAt: ctx.now } : it)),
  };
}

/**
 * Switch how revision dates are set. To 'planned': dates the ladder set are dropped, hand-picked ones stay.
 * To 'auto': learned items without a date get one from the ladder.
 */
export function setRevisionMode(state: AppState, mode: AppState['settings']['revisionMode'], ctx: Ctx): AppState {
  const planned: AppState = { ...state, settings: { ...state.settings, revisionMode: 'planned' } };
  const items = state.items.map((it) => {
    if (!isLearned(it) || it.review.stage < 0) return it;
    if (mode === 'planned' && it.review.nextReviewAt && !it.review.planned && !autoRevision(planned, it.review.firstStudiedAt)) return { ...it, review: { ...it.review, nextReviewAt: undefined } };
    if (mode === 'auto' && !it.review.nextReviewAt) {
      const { intervals, gentle } = itemLadder(it, state.settings.intervals);
      // Past its last revision there is nothing to schedule: it is in Keep fresh.
      if (gentle && ladderProgress(it.review.history, true).level >= intervals.length) return it;
      return { ...it, review: { ...it.review, nextReviewAt: ladderDate(it.review, ctx.today, intervals) } };
    }
    return it;
  });
  // Answered questions follow the same rule.
  const empty: ReviewState = { stage: -1, successCount: 0, lapseCount: 0, history: [] };
  const questionReviews = { ...(state.questionReviews ?? {}) };
  for (const q of state.questions ?? []) {
    if (!q.answeredAt) continue;
    const r = questionReviews[q.id] ?? empty;
    if (mode === 'planned' && r.nextReviewAt && !r.planned && !autoRevision(planned, q.answeredAt)) questionReviews[q.id] = { ...r, nextReviewAt: undefined };
    const ladder = ladderOf(state, q.id);
    const over = ladder.gentle && ladderProgress(r.history, true).level >= ladder.intervals.length;
    if (mode === 'auto' && !r.nextReviewAt && !over && !lectureOfQuestion(state, q.id)) questionReviews[q.id] = { ...r, nextReviewAt: ladderDate({ ...r, lastStudiedAt: r.lastStudiedAt ?? q.answeredAt }, ctx.today, ladder.intervals) };
  }
  const touched = Object.keys(questionReviews).length > 0 || state.questionReviews;
  return { ...state, items, ...(touched ? { questionReviews } : {}), settings: { ...state.settings, revisionMode: mode } };
}

// ── Topics ───────────────────────────────────────────────────────────────

export function upsertTopic(
  state: AppState,
  input: { id?: string; domain: Domain; name: string; tier: number; prerequisites: string[]; target: number; description?: string },
): AppState {
  const name = input.name.trim();
  if (!name) throw new ActionError('Topic needs a name.');
  if (input.id) {
    if (input.prerequisites.includes(input.id)) throw new ActionError('A topic cannot require itself.');
    return {
      ...state,
      topics: state.topics.map((t) =>
        t.id === input.id ? { ...t, name, tier: input.tier, prerequisites: input.prerequisites, target: Math.max(1, input.target), description: input.description } : t,
      ),
    };
  }
  const topic: Topic = {
    id: uid(input.domain),
    domain: input.domain,
    name,
    tier: Math.max(0, input.tier),
    prerequisites: input.prerequisites,
    target: Math.max(1, input.target),
    description: input.description,
    custom: true,
  };
  return { ...state, topics: [...state.topics, topic] };
}

export function deleteTopic(state: AppState, id: string): AppState {
  return {
    ...state,
    topics: state.topics.filter((t) => t.id !== id).map((t) => ({ ...t, prerequisites: t.prerequisites.filter((p) => p !== id) })),
    items: state.items.filter((i) => i.topicId !== id),
    goals: state.goals.filter((g) => state.items.find((i) => i.id === g.itemId)?.topicId !== id),
  };
}

// ── Sessions ─────────────────────────────────────────────────────────────

export function startSession(state: AppState, input: { domain: Domain; topicId?: string; itemId?: string }, ctx: Ctx): AppState {
  if (state.activeSession) throw new ActionError('A session is already running.');
  return { ...state, activeSession: { ...input, startedAt: ctx.now, elapsedMs: 0, runningSince: ctx.now } };
}

export function sessionElapsedMs(s: NonNullable<AppState['activeSession']>, nowMs: number): number {
  return s.elapsedMs + (s.runningSince ? Math.max(0, nowMs - Date.parse(s.runningSince)) : 0);
}

export function toggleSessionPause(state: AppState, ctx: Ctx): AppState {
  const s = state.activeSession;
  if (!s) return state;
  if (s.runningSince) {
    return { ...state, activeSession: { ...s, elapsedMs: sessionElapsedMs(s, Date.parse(ctx.now)), runningSince: undefined } };
  }
  return { ...state, activeSession: { ...s, runningSince: ctx.now } };
}

export function cancelSession(state: AppState): AppState {
  const { activeSession: _drop, ...rest } = state;
  return rest;
}

export interface FinishSessionInput {
  domain: Domain;
  topicId?: string;
  itemId?: string;
  durationMin: number;
  outcome: SessionOutcome;
  confidence: number;
  hintsUsed: boolean;
  notes: string;
  itemStatus?: ItemStatus;
  startedAt?: Iso;
  /** Backdate a manually logged session. Defaults to today; never in the future. */
  date?: DayKey;
}

export function finishSession(state: AppState, input: FinishSessionInput, ctx0: Ctx): { state: AppState; session: StudySession } {
  const duration = Math.round(input.durationMin);
  if (!(duration > 0) || duration > 24 * 60) throw new ActionError('Duration must be between 1 minute and 24 hours.');
  if (input.date && input.date > ctx0.today) throw new ActionError('A session can’t be logged in the future.');
  // A backdated session counts on its own day (heatmap, streak, XP date), ending at 9 pm local.
  const backdated = !!input.date && input.date !== ctx0.today;
  const ctx: Ctx = backdated ? { today: input.date!, now: new Date(`${input.date}T21:00:00`).toISOString() } : ctx0;
  const session: StudySession = {
    id: uid('ses'),
    domain: input.domain,
    topicId: input.topicId,
    itemId: input.itemId,
    // Without a timer the session is taken to have ended now, so it began `duration` ago.
    startedAt: (!backdated && (input.startedAt ?? (input.date ? undefined : state.activeSession?.startedAt))) || new Date(Date.parse(ctx.now) - duration * 60_000).toISOString(),
    endedAt: ctx.now,
    date: ctx.today,
    durationMin: duration,
    outcome: input.outcome,
    confidence: input.confidence,
    hintsUsed: input.hintsUsed,
    notes: input.notes.trim(),
  };
  // A manual entry leaves any running timer alone; finishing the timer clears it.
  let next: AppState = { ...(input.date || !state.activeSession ? state : cancelSession(state)), sessions: [...state.sessions, session] };
  const item = input.itemId ? next.items.find((i) => i.id === input.itemId) : undefined;
  if (item) {
    next = logProgress(
      next,
      item.id,
      {
        status: input.itemStatus,
        confidence: input.confidence || undefined,
        minutes: duration,
        solveTimeMin: input.outcome === 'solved' ? duration : undefined,
        practiced: true,
        sessionId: session.id,
      },
      ctx,
    );
    if (input.notes.trim()) {
      const it = next.items.find((i) => i.id === item.id)!;
      const stamp = `[${ctx.today}] ${input.notes.trim()}`;
      next = replaceItem(next, { ...it, notes: it.notes ? `${it.notes}\n${stamp}` : stamp });
    }
  }
  const topicName = next.topics.find((t) => t.id === input.topicId)?.name;
  next = activity(next, ctx, {
    type: 'session',
    domain: input.domain,
    itemId: input.itemId,
    topicId: input.topicId,
    minutes: duration,
    label: `${duration} min session${item ? ` · ${item.title}` : topicName ? ` · ${topicName}` : ''}`,
    sessionId: session.id,
  });
  if (duration >= state.settings.minSessionMinutes) {
    next = grant(next, { type: 'session', ref: session.id, target: state.settings.xp.sessionComplete, reason: `Completed a ${duration}-minute session`, domain: input.domain }, ctx.today, ctx.now).state;
  }
  return { state: next, session };
}

/**
 * Removes a mistaken entry from the time log, and with it what it wrote: its activity, its XP,
 * its minutes on the item, and a completion it caused. Older sessions are matched by when they ended.
 */
export function deleteSession(state: AppState, id: string, ctx: Ctx): AppState {
  const ses = state.sessions.find((s) => s.id === id);
  if (!ses) throw new ActionError('That session no longer exists.');
  const tagged = state.activity.filter((a) => a.sessionId === id);
  const events = tagged.length ? tagged : state.activity.filter((a) => a.at === ses.endedAt && a.itemId === ses.itemId && (a.type === 'session' || STUDY_TYPES.has(a.type)));
  let next: AppState = { ...state, sessions: state.sessions.filter((s) => s.id !== id) };
  // A completion this session caused is reverted first, while its record still exists.
  for (const ev of [...events].reverse()) next = revertCompletion(next, ev, ctx);
  next = withoutEvents(next, events.map((e) => e.id));
  if (ses.itemId) {
    next = { ...next, items: next.items.map((i) => (i.id === ses.itemId ? { ...i, timeSpentMin: Math.max(0, i.timeSpentMin - ses.durationMin) } : i)) };
  }
  next = reverseXp(next, 'session', id, `Session removed · ${ses.durationMin} min`, ctx);
  return reconcileClaims(next, [ses.date, ...events.map((e) => e.date)], ctx);
}

// ── Quests, bosses, achievements ─────────────────────────────────────────

export function claimQuest(state: AppState, quest: Quest, ctx: Ctx): AppState {
  if (!quest.complete) throw new ActionError('Finish the quest before claiming it.');
  if (quest.claimed) throw new ActionError('Already claimed.');
  const type = quest.cadence === 'daily' ? 'quest' : quest.cadence === 'weekly' ? 'weekly' : quest.cadence === 'monthly' ? 'monthly' : 'mission';
  return grant(state, { type, ref: quest.ref, target: quest.reward, reason: quest.title, domain: quest.domain }, ctx.today, ctx.now).state;
}

/** Choose which daily quests count for `day`. `null` clears the choice (all quests show). */
export function setQuestPlan(state: AppState, day: DayKey, ids: string[] | null): AppState {
  const { [day]: _dropped, ...rest } = state.questPlan ?? {};
  const questPlan = ids === null ? rest : { ...rest, [day]: ids };
  return { ...state, questPlan: Object.keys(questPlan).length ? questPlan : undefined };
}

export function recordBossAttempt(
  state: AppState,
  input: { bossId: string; checks: Record<string, boolean>; minutes?: number; notes: string },
  ctx: Ctx,
): { state: AppState; attempt: BossAttempt; reward: number } {
  const boss = BOSSES.find((b) => b.id === input.bossId);
  if (!boss) throw new ActionError('Unknown boss.');
  const score = bossScore(boss, input.checks);
  const attempt: BossAttempt = { id: uid('boss'), bossId: boss.id, date: ctx.today, at: ctx.now, score, checks: input.checks, minutes: input.minutes, notes: input.notes.trim() };
  let next: AppState = { ...state, bossAttempts: [...state.bossAttempts, attempt] };
  next = activity(next, ctx, { type: 'boss', domain: boss.domain, minutes: input.minutes, label: `${boss.name} · score ${score}` });
  const r = grant(next, { type: 'boss', ref: boss.id, target: bossReward(boss, score), reason: `${boss.name} (best score ${score})`, domain: boss.domain }, ctx.today, ctx.now);
  return { state: r.state, attempt, reward: r.amount };
}

/**
 * Unlocks what is newly earned. With `prev` (the state before the action), it also takes back
 * achievements the action itself un-earned — an undone completion, step or claim — together
 * with their XP. Only ones unlocked within the undo window (today or yesterday) are taken back,
 * and only when this action is what made them unmet: measures that drift with time (mastery
 * decay, streaks, the backlog) are judged on the same day before and after, so they never
 * cost an old achievement.
 */
export function syncAchievements(state: AppState, ctx: Ctx, prev?: AppState): { state: AppState; earned: string[]; revoked: string[] } {
  const streak = computeStreak(state, ctx.today);
  const results = evaluateAchievements({ state, today: ctx.today, streak });
  let next = state;
  const earned: string[] = [];
  const revoked: string[] = [];
  if (prev) {
    const since = addDays(ctx.today, -UNDO_DAYS);
    const recent = ACHIEVEMENTS.filter((a) => (state.achievements[a.id] ?? '') >= since);
    let prevStreak: ReturnType<typeof computeStreak> | undefined;
    for (const def of recent) {
      const now = results.find((r) => r.id === def.id);
      if (!now || now.earned) continue;
      prevStreak ??= computeStreak(prev, ctx.today);
      const [was, target] = def.measure({ state: prev, today: ctx.today, streak: prevStreak });
      if (was < target) continue;
      const { [def.id]: _gone, ...rest } = next.achievements;
      next = reverseXp({ ...next, achievements: rest }, 'achievement', def.id, `Achievement taken back · ${def.name}`, ctx);
      revoked.push(def.name);
    }
  }
  for (const r of results) {
    if (r.earned && !next.achievements[r.id]) {
      const def = ACHIEVEMENTS.find((a) => a.id === r.id)!;
      next = { ...next, achievements: { ...next.achievements, [r.id]: ctx.today } };
      next = grant(next, { type: 'achievement', ref: r.id, target: Math.round(state.settings.xp.achievement * (def.reward ?? 1)), reason: `Achievement · ${def.name}` }, ctx.today, ctx.now).state;
      earned.push(def.name);
    }
  }
  return { state: next, earned, revoked };
}

// ── Settings ─────────────────────────────────────────────────────────────

export function validateIntervals(intervals: number[]): string | null {
  if (!intervals.length) return 'Add at least one interval.';
  if (intervals.some((n) => !Number.isInteger(n) || n < 1 || n > 365)) return 'Intervals must be whole days between 1 and 365.';
  for (let i = 1; i < intervals.length; i++) if (intervals[i] < intervals[i - 1]) return 'Intervals must not decrease.';
  return null;
}

export function updateSettings(state: AppState, patch: Partial<Settings>): AppState {
  const settings = { ...state.settings, ...patch };
  const err = validateIntervals(settings.intervals);
  if (err) throw new ActionError(err);
  return { ...state, settings };
}

// ── Runner ───────────────────────────────────────────────────────────────

/** Apply a transition, sync achievements, and compute user-facing feedback. */
export function run(state: AppState, fn: (s: AppState) => AppState, ctx: Ctx): { state: AppState; feedback: Feedback } {
  const before = levelInfo(totalXp(state));
  const mid = fn(state);
  const synced = mid === state ? { state: mid, earned: [], revoked: [] } : syncAchievements(mid, ctx, state);
  // Campaign stages: XP for a stage cleared (and its stars) follows the cards, both ways.
  const staged = mid === state ? { state: synced.state, cleared: [] } : syncCampaign(synced.state, ctx);
  // Finished days are judged here too, so penalties and Penalty Zone recoveries land as soon as they're due.
  const judged = syncPenalties(staged.state, ctx);
  const next = judged.state;
  const reached = mid === state ? [] : newlyReached(state, next);
  const earned = [...reached, ...staged.cleared, ...synced.earned];
  const after = levelInfo(totalXp(next));
  return {
    state: next,
    feedback: {
      xp: after.totalXp - before.totalXp,
      levelUp: after.level > before.level ? after.level : undefined,
      rankUp: after.rank.name !== before.rank.name ? after.rank.name : undefined,
      achievements: earned,
      revoked: synced.revoked,
      messages: judged.messages,
    },
  };
}
