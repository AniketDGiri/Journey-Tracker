import type { AppState, Domain, Goal, MissReasonKind, QuestDays, RecallQuality, SubItem } from '../domain/types';
import { DEFAULT_QUEST_DAYS, DEFAULT_SETTINGS, SCHEMA_VERSION, emptyFitness } from '../domain/defaults';
import { javaTrack } from '../domain/catalog';
import { mergeAlgoCamp } from '../domain/algocamp';
import { applyDsaPatterns } from '../domain/dsaPatterns';
import { applyRisingBrain } from '../domain/risingBrain';
import { applyMik } from '../domain/mik';
import { addA2z } from '../domain/a2z';
import { addSdQuestions, applySdRoadmap, dropOldSdCards, startSdFresh } from '../domain/sdRoadmap';
import { packState, unpackItems } from './pack';
import { emptyNutrition } from '../domain/nutrition';
import { BLOCK_CATEGORIES, OUTCOMES, emptyProductivity, type BlockCategory, type DayPlan, type Outcome, type PeriodPlan, type ProductivityState, type TimeBlock } from '../domain/productivity';
import { HABIT_TONES, type HabitTone } from '../domain/habits';
import type { Question, QuestionConcept } from '../domain/questions';
import type { TaskMeta, Todo, TodoState } from '../domain/todos';
import { emptyMoney, emptyTargets, type MoneyEntry, type MoneyState, type MoneyTargets } from '../domain/money';
import { AREA_TONES, EVENT_KINDS, GOAL_TYPES, MEASURE_SOURCES, PRIORITIES, SCHEDULE_SLOTS, TRIP_TASK_KINDS, defaultFitnessPlan, emptyLifePlan, type AreaTone, type EventKind, type FitnessPlan, type LifeReview, type MeasureSource, type MilestoneLink, type ScheduleSlot, type Trip, type TripTaskKind, type GoalType, type LifePlanState, type Priority } from '../domain/lifePlan';
import { planMilestoneLink } from '../domain/planMilestones';
import { courseStageLink, isCourseStage } from '../domain/campaign';
import type { PrimerState } from '../domain/primer';
import { DEFAULT_LECTURE_MIN, EXTRA_LINES, MAX_LESSON_MIN, PLAN_CYCLES, PLAN_LINES, isFridayId, isMyLecture, mockTitle, type CourseLogState, type CoursePlanState, type MyLecture, type MyLecturesState, type PlanScore, type StudyLog } from '../domain/coursePlan';
import { FITNESS_GOALS, emptyFitnessOS, type FitnessDayEntry, type FitnessGoal, type FitnessOSState, type FitnessProfile, type WaistEntry } from '../domain/fitnessOS';
import { addDays, isDayKey, toDayKey } from '../lib/date';

/** Validation + migration for persisted and imported data. */

export class SchemaError extends Error {}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const arr = (v: unknown, name: string): unknown[] => {
  if (!Array.isArray(v)) throw new SchemaError(`"${name}" is missing or not a list.`);
  return v;
};

export function migrate(raw: unknown): AppState {
  if (!isObj(raw)) throw new SchemaError('File is not an Ascend backup.');
  const payload = isObj(raw.data) && raw.app === 'ascend' ? raw.data : raw;
  if (!isObj(payload)) throw new SchemaError('File is not an Ascend backup.');
  const version = typeof payload.schemaVersion === 'number' ? payload.schemaVersion : 0;
  if (version > SCHEMA_VERSION) throw new SchemaError('This backup was made by a newer version of Ascend.');

  const topics = arr(payload.topics, 'topics');
  // Saved cards may be packed (store/pack): back in full first.
  const items = arr(unpackItems(payload.items), 'items');
  for (const t of topics) if (!isObj(t) || typeof t.id !== 'string' || typeof t.name !== 'string') throw new SchemaError('A topic is malformed.');
  for (const i of items) {
    if (!isObj(i) || typeof i.id !== 'string' || typeof i.title !== 'string' || !isObj(i.review)) throw new SchemaError('A practice item is malformed.');
    const next = (i.review as Record<string, unknown>).nextReviewAt;
    if (next !== undefined && !isDayKey(next)) throw new SchemaError(`Invalid revision date on "${i.title}".`);
  }

  const settingsIn = isObj(payload.settings) ? payload.settings : {};
  const settings = {
    ...DEFAULT_SETTINGS,
    ...settingsIn,
    xp: { ...DEFAULT_SETTINGS.xp, ...(isObj(settingsIn.xp) ? settingsIn.xp : {}) },
    targets: { ...DEFAULT_SETTINGS.targets, ...(isObj(settingsIn.targets) ? settingsIn.targets : {}) },
    targetDate: isDayKey(settingsIn.targetDate) ? settingsIn.targetDate : DEFAULT_SETTINGS.targetDate,
    // Penalties arrived later: an existing journey is judged only from the day it first loads with them.
    penaltiesSince: isDayKey(settingsIn.penaltiesSince) ? settingsIn.penaltiesSince : toDayKey(new Date()),
    // The weekly rhythm arrived later: anything missing takes the default (weekdays system design, weekends DSA + Java).
    questDays: cleanQuestDays(settingsIn.questDays),
  };
  // v2 → v3: the 3h study-time default briefly shipped; 2h is the intended daily minimum.
  if (version < 3 && settings.targets.minutesPerDay === 180) settings.targets = { ...settings.targets, minutesPerDay: DEFAULT_SETTINGS.targets.minutesPerDay };

  const mode = payload.mode === 'sample' ? 'sample' : 'real';
  const activity = (Array.isArray(payload.activity) ? payload.activity : []) as AppState['activity'];
  let itemList = (items as AppState['items']).map((i) => (i.subItems === undefined ? i : { ...i, subItems: cleanSubItems(i.subItems) }));
  // v1 → v2: real journeys no longer ship DSA/HLD starter items. Only untouched
  // ones go; anything you have worked on, noted or broken into steps stays.
  if (version < 2 && mode === 'real') {
    const touched = new Set(activity.map((a) => a.itemId).filter(Boolean));
    itemList = itemList.filter(
      (i) =>
        i.custom ||
        (i.domain !== 'dsa' && i.domain !== 'hld') ||
        i.status !== 'not-started' ||
        i.timeSpentMin > 0 ||
        !!i.notes?.trim() ||
        !!i.subItems?.length ||
        touched.has(i.id),
    );
  }

  // v5 → v6: revisions are planned by hand. Dates the ladder set are dropped once; hand-picked ones stay.
  if (version < 6 && settings.revisionMode === 'planned') {
    itemList = itemList.map((i) => (i.review.nextReviewAt && !i.review.planned ? { ...i, review: { ...i.review, nextReviewAt: undefined } } : i));
  }

  // v4 → v5: the Java track joins DSA. Added once; anything you already have is kept as is.
  let topicList = topics as AppState['topics'];
  if (version < 5) {
    const java = javaTrack(new Date().toISOString());
    const haveTopics = new Set(topicList.map((t) => t.id));
    const haveItems = new Set(itemList.map((i) => i.id));
    topicList = [...topicList, ...java.topics.filter((t) => !haveTopics.has(t.id))];
    itemList = [...itemList, ...java.items.filter((i) => !haveItems.has(i.id))];
  }

  // v6 → v7: the AlgoCamp course joins System Design and LLD. Cards you already have gain the
  // lecture steps; everything else is added. Once — later edits and deletions are respected.
  if (version < 7 && mode === 'real') {
    const merged = mergeAlgoCamp(topicList, itemList, new Date().toISOString());
    topicList = merged.topics;
    itemList = merged.items;
  }

  // v7 → v8: DSA by pattern. Topics become the sheet's patterns (old ones renamed or folded in),
  // its problems are added as cards, and your own cards move with them. Once.
  if (version < 8 && mode === 'real') {
    const merged = applyDsaPatterns(topicList, itemList, new Date().toISOString());
    topicList = merged.topics;
    itemList = merged.items;
  }

  // v8 → v9: DSA becomes the RisingBrain sheet. Your matching cards keep their progress, anything
  // you completed or worked on is kept, untouched cards outside the sheet go (with their plan entries). Once.
  let goalList = cleanGoals(payload.goals);
  if (version < 9 && mode === 'real') {
    const swapped = applyRisingBrain(topicList, itemList, goalList, activity, new Date().toISOString());
    topicList = swapped.topics;
    itemList = swapped.items;
    goalList = swapped.goals;
  }

  // v9 → v10: the DSA tree is rebuilt from the codestorywithMIK playlists. Your matching cards move into
  // them with their id and progress; nothing is removed. Topics left empty are pointed at where their
  // cards went (below). Once.
  let remap: Record<string, string> = {};
  if (version < 10 && mode === 'real') {
    const merged = applyMik(topicList, itemList, new Date().toISOString());
    topicList = merged.topics;
    itemList = merged.items;
    remap = merged.remap;
  }

  // v10 → v11: System Design follows the player's roadmap. Worked cards (and any card something refers to)
  // move into the phases with their id and progress; untouched starter cards the roadmap covers go; milestones
  // are re-pointed; the lessons' questions are added. Empty old topics are pointed at their phase (below). Once.
  let lifePlan = cleanLifePlan(payload.lifePlan);
  let questions = cleanQuestions(payload.questions);
  let questionTopics = cleanQuestionTopics(payload.questionTopics);
  let todos = cleanTodos(payload.todos);
  const sessions = (Array.isArray(payload.sessions) ? payload.sessions : []) as AppState['sessions'];
  const activeSession = isObj(payload.activeSession) ? (payload.activeSession as unknown as AppState['activeSession']) : undefined;
  if (version < 11 && mode === 'real') {
    const inUse = new Set(
      [
        ...activity.map((a) => a.itemId),
        ...sessions.map((s) => s.itemId),
        activeSession?.itemId,
        ...goalList.map((g) => g.itemId),
        ...(questions ?? []).flatMap((q) => q.concepts.map((c) => c.itemId)),
        ...Object.values(todos?.meta ?? {}).map((m) => (m.revision && !m.revision.question ? m.revision.id : undefined)),
      ].filter((id): id is string => !!id),
    );
    const now = new Date();
    const sd = applySdRoadmap(topicList, itemList, lifePlan?.milestones, inUse, now.toISOString());
    topicList = sd.topics;
    itemList = sd.items;
    remap = { ...remap, ...sd.remap };
    if (lifePlan && sd.milestones) lifePlan = { ...lifePlan, milestones: sd.milestones };
    const asked = addSdQuestions(questions, questionTopics, toDayKey(now), now.toISOString(), 'lessons');
    questions = asked.questions;
    questionTopics = asked.questionTopics;
  }
  if (version < 12 && mode === 'real') {
    const now = new Date();
    const asked = addSdQuestions(questions, questionTopics, toDayKey(now), now.toISOString(), 'phases');
    questions = asked.questions;
    questionTopics = asked.questionTopics;
  }
  // v12 → v13: the old-tree System Design cards v11 kept are deleted, with what pointed at them. Once.
  if (version < 13 && mode === 'real') {
    const dropped = dropOldSdCards({ topics: topicList, items: itemList, goals: goalList, questions, milestones: lifePlan?.milestones, todos });
    topicList = dropped.topics;
    itemList = dropped.items;
    goalList = dropped.goals;
    questions = dropped.questions;
    todos = dropped.todos;
    if (lifePlan && dropped.milestones) lifePlan = { ...lifePlan, milestones: dropped.milestones };
  }
  // v13 → v14: System Design from scratch. The cards standing in a roadmap card's place become it, blank; your own
  // System Design questions stay but unanswered; goals and open planner revisions for them go. Once.
  let questionReviews = cleanQuestionReviews(payload.questionReviews);
  let productivity = cleanProductivity(payload.productivity);
  if (version < 14 && mode === 'real') {
    const fresh = startSdFresh({ items: itemList, goals: goalList, questions, questionReviews, milestones: lifePlan?.milestones, todos, productivity }, new Date().toISOString());
    itemList = fresh.items;
    goalList = fresh.goals;
    questions = fresh.questions;
    questionReviews = fresh.questionReviews;
    todos = fresh.todos;
    productivity = fresh.productivity;
    if (lifePlan && fresh.milestones) lifePlan = { ...lifePlan, milestones: fresh.milestones };
  }

  // Striver's A2Z sheet: problems no card covers are added, once. Without a version bump on purpose, and saved in
  // full rather than packed: a copy of the app opened before this can still read what is saved (see SCHEMA_VERSION).
  if (mode === 'real') {
    const sheet = addA2z(topicList, itemList);
    topicList = sheet.topics;
    itemList = sheet.items;
  }

  return remapTopics(remap, {
    schemaVersion: SCHEMA_VERSION,
    mode,
    onboarded: payload.onboarded !== false,
    createdAt: typeof payload.createdAt === 'string' ? payload.createdAt : new Date().toISOString(),
    topics: topicList,
    items: itemList,
    activity,
    xp: (Array.isArray(payload.xp) ? payload.xp : []) as AppState['xp'],
    sessions,
    activeSession,
    bossAttempts: (Array.isArray(payload.bossAttempts) ? payload.bossAttempts : []) as AppState['bossAttempts'],
    goals: goalList,
    // v3 → v4: training phases and nutrition tracking.
    fitness: isObj(payload.fitness)
      ? ({
          activePhaseId: typeof payload.fitness.activePhaseId === 'string' ? payload.fitness.activePhaseId : 'phase-0',
          starts: isObj(payload.fitness.starts) ? payload.fitness.starts : {},
          logs: Array.isArray(payload.fitness.logs) ? payload.fitness.logs : [],
        } as AppState['fitness'])
      : emptyFitness(),
    nutrition: isObj(payload.nutrition)
      ? ({
          ...emptyNutrition(),
          ...payload.nutrition,
          days: isObj(payload.nutrition.days) ? payload.nutrition.days : {},
          weights: Array.isArray(payload.nutrition.weights) ? payload.nutrition.weights : [],
        } as AppState['nutrition'])
      : emptyNutrition(),
    productivity,
    questions,
    questionReviews,
    questionTopics,
    money: cleanMoney(payload.money),
    lifePlan,
    todos,
    timeBlocks: cleanTimeBlocks(payload.timeBlocks),
    plannerPrefs: cleanPlannerPrefs(payload.plannerPrefs),
    fitnessOS: cleanFitnessOS(payload.fitnessOS),
    coursePlan: cleanCoursePlan(payload.coursePlan),
    courseLog: cleanCourseLog(payload.courseLog),
    myLectures: cleanMyLectures(payload.myLectures),
    primer: cleanPrimer(payload.primer),
    achievements: (isObj(payload.achievements) ? payload.achievements : {}) as AppState['achievements'],
    questPlan: cleanQuestPlan(payload.questPlan),
    // Plan quests arrived later: they start today for an existing journey, so past days are never re-judged.
    planQuestsSince: isDayKey(payload.planQuestsSince) ? payload.planQuestsSince : toDayKey(new Date()),
    // Likewise plan-only daily quests: track quests stop from the first load with this version on.
    planOnlySince: isDayKey(payload.planOnlySince) ? payload.planOnlySince : toDayKey(new Date()),
    missReasons: cleanMissReasons(payload.missReasons),
    lifeMissReasons: cleanMissReasons(payload.lifeMissReasons),
    // The backlog arrived later: an existing journey looks back two weeks (never before penalties began).
    backlogSince: isDayKey(payload.backlogSince) ? payload.backlogSince : latest(settings.penaltiesSince, addDays(toDayKey(new Date()), -BACKLOG_LOOKBACK)),
    backlogWaived: cleanWaived(payload.backlogWaived),
    settings: settings as AppState['settings'],
  });
}

/** Points everything that names a topic that went (v10, v11) at the topic its cards moved to. */
function remapTopics(remap: Record<string, string>, state: AppState): AppState {
  if (!Object.keys(remap).length) return state;
  const to = <T extends { topicId?: string }>(x: T): T => (x.topicId && remap[x.topicId] ? { ...x, topicId: remap[x.topicId] } : x);
  return {
    ...state,
    activity: state.activity.map(to),
    sessions: state.sessions.map(to),
    activeSession: state.activeSession && to(state.activeSession),
    questions: state.questions?.map(to),
    lifePlan: state.lifePlan && {
      ...state.lifePlan,
      milestones: state.lifePlan.milestones.map((m) => (m.link?.kind === 'topic' && remap[m.link.topicId] ? { ...m, link: { kind: 'topic' as const, topicId: remap[m.link.topicId] } } : m)),
    },
  };
}

function cleanQuestDays(v: unknown): QuestDays {
  const days = (x: unknown, fallback: number[]) =>
    Array.isArray(x) ? [...new Set(x.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : fallback;
  const o = isObj(v) ? v : {};
  return {
    hld: days(o.hld, DEFAULT_QUEST_DAYS.hld),
    lld: days(o.lld, DEFAULT_QUEST_DAYS.lld),
    dsa: days(o.dsa, DEFAULT_QUEST_DAYS.dsa),
    java: days(o.java, DEFAULT_QUEST_DAYS.java),
  };
}

const BACKLOG_LOOKBACK = 14;
const latest = (a: string, b: string) => (a > b ? a : b);

function cleanWaived(v: unknown): AppState['backlogWaived'] {
  if (!isObj(v)) return undefined;
  const out = Object.fromEntries(Object.entries(v).filter(([, d]) => isDayKey(d))) as Record<string, string>;
  return Object.keys(out).length ? out : undefined;
}

function cleanQuestPlan(v: unknown): Record<string, string[]> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [day, ids] of Object.entries(v)) {
    if (isDayKey(day) && Array.isArray(ids)) out[day] = ids.filter((id): id is string => typeof id === 'string');
  }
  return Object.keys(out).length ? out : undefined;
}

const MISS_KINDS =new Set(['work', 'commitments', 'health', 'travel', 'energy', 'planning', 'other']);

function cleanMissReasons(v: unknown): AppState['missReasons'] {
  if (!isObj(v)) return undefined;
  const out: NonNullable<AppState['missReasons']> = {};
  for (const [day, r] of Object.entries(v)) {
    if (!isDayKey(day) || !isObj(r) || !MISS_KINDS.has(r.reason as string)) continue;
    out[day] = { reason: r.reason as MissReasonKind, at: typeof r.at === 'string' ? r.at : '', ...(typeof r.note === 'string' && r.note.trim() ? { note: r.note.trim() } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

function cleanOutcomes(v: unknown): Outcome[] {
  const list = Array.isArray(v) ? v.filter(isObj).slice(0, OUTCOMES) : [];
  const out = list.map((o) => ({ text: str(o.text), done: o.done === true && !!str(o.text).trim() }));
  while (out.length < OUTCOMES) out.push({ text: '', done: false });
  return out;
}

function cleanPeriods(v: unknown): Record<string, PeriodPlan> {
  const out: Record<string, PeriodPlan> = {};
  if (!isObj(v)) return out;
  for (const [k, p] of Object.entries(v)) {
    if (!isDayKey(k) || !isObj(p)) continue;
    const r = isObj(p.review) ? p.review : {};
    out[k] = { outcomes: cleanOutcomes(p.outcomes), theme: str(p.theme), review: { wins: str(r.wins), blocked: str(r.blocked), next: str(r.next) }, ...(typeof p.at === 'string' ? { at: p.at } : {}) };
  }
  return out;
}

/** Productivity plans, or nothing if they were never used (see store/sync `keepAdded`). */
export function cleanProductivity(v: unknown): ProductivityState | undefined {
  if (!isObj(v)) return undefined;
  const base = emptyProductivity();
  const days: Record<string, DayPlan> = {};
  if (isObj(v.days)) {
    for (const [k, d] of Object.entries(v.days)) {
      if (!isDayKey(k) || !isObj(d)) continue;
      const blocks: Record<string, TimeBlock> = {};
      if (isObj(d.blocks)) {
        for (const [h, b] of Object.entries(d.blocks)) {
          if (!/^\d{2}$/.test(h) || !isObj(b)) continue;
          blocks[h] = { text: str(b.text), cat: BLOCK_CATEGORIES.some((c) => c.id === b.cat) ? (b.cat as BlockCategory) : 'deep', ...(b.done === true ? { done: true } : {}) };
        }
      }
      const tasks = (Array.isArray(d.tasks) ? d.tasks : [])
        .filter((t): t is Record<string, unknown> => isObj(t) && typeof t.id === 'string' && typeof t.title === 'string')
        .map((t) => ({
          id: t.id as string,
          title: t.title as string,
          min: typeof t.min === 'number' && Number.isFinite(t.min) ? t.min : 0,
          done: t.done === true,
          ...(t.done === true && isDayKey(t.doneAt) ? { doneAt: t.doneAt } : {}),
          ...(typeof t.sessionId === 'string' && t.sessionId ? { sessionId: t.sessionId } : {}),
        }));
      const r = isObj(d.review) ? d.review : {};
      days[k] = {
        outcomes: cleanOutcomes(d.outcomes),
        blocks,
        tasks,
        ...(typeof d.hours === 'number' && Number.isFinite(d.hours) ? { hours: d.hours } : {}),
        review: { moved: str(r.moved), blocked: str(r.blocked), next: str(r.next) },
        ...(typeof d.at === 'string' ? { at: d.at } : {}),
      };
    }
  }
  const int = (x: unknown, lo: number, hi: number, dflt: number) => (typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi ? x : dflt);
  const startHour = int(v.startHour, 0, 22, base.startHour);
  return {
    days,
    weeks: cleanPeriods(v.weeks),
    months: cleanPeriods(v.months),
    hoursPerDay: typeof v.hoursPerDay === 'number' && v.hoursPerDay >= 1 && v.hoursPerDay <= 18 ? v.hoursPerDay : base.hoursPerDay,
    startHour,
    endHour: Math.max(startHour + 1, int(v.endHour, 1, 23, base.endHour)),
  };
}

function cleanSubItems(v: unknown): SubItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((s): s is Record<string, unknown> => isObj(s) && typeof s.id === 'string' && typeof s.title === 'string')
    .map((s) => ({ id: s.id as string, title: s.title as string, done: s.done === true, ...(s.done === true && isDayKey(s.doneAt) ? { doneAt: s.doneAt } : {}) }));
}

const PERIODS = new Set(['day', 'week', 'month']);

function cleanGoals(v: unknown): Goal[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (g): g is Goal =>
      isObj(g) && typeof g.id === 'string' && typeof g.itemId === 'string' && PERIODS.has(g.period as string) && isDayKey(g.start) && isDayKey(g.createdOn),
  );
}

export function toExport(state: AppState) {
  return { app: 'ascend', exportedAt: new Date().toISOString(), schemaVersion: SCHEMA_VERSION, data: packState(state) };
}

const DIFFS = ['easy', 'medium', 'hard'];
const DOMS = ['dsa', 'hld', 'lld'];

const QUALITIES = ['success', 'partial', 'fail'];
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Saved day templates, or nothing if never used (see store/sync `keepAdded`). */
export function cleanPlannerPrefs(v: unknown): AppState['plannerPrefs'] {
  if (!isObj(v)) return undefined;
  const minute = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
  const templates = Array.isArray(v.templates) ? v.templates
    .filter((t): t is Record<string, unknown> => isObj(t) && typeof t.id === 'string' && typeof t.name === 'string')
    .map((t) => ({
      id: t.id as string,
      name: t.name as string,
      blocks: (Array.isArray(t.blocks) ? t.blocks : [])
        .filter((b): b is Record<string, unknown> => isObj(b) && typeof b.text === 'string' && minute(b.start, 0, 1439) && minute(b.end, 1, 1440) && (b.end as number) > (b.start as number))
        .map((b) => ({ start: b.start as number, end: b.end as number, text: b.text as string, cat: BLOCK_CATEGORIES.some((c) => c.id === b.cat) ? (b.cat as BlockCategory) : 'deep' })),
    })) : undefined;
  const habitCats = Array.isArray(v.habitCats)
    ? v.habitCats
        .filter((c): c is Record<string, unknown> => isObj(c) && typeof c.id === 'string' && typeof c.label === 'string')
        .map((c) => ({ id: c.id as string, label: c.label as string, tone: HABIT_TONES.includes(c.tone as HabitTone) ? (c.tone as HabitTone) : 'violet' }))
    : undefined;
  let habits: Record<string, string[]> | undefined;
  if (isObj(v.habits)) {
    habits = {};
    for (const [day, ids] of Object.entries(v.habits)) {
      const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
      if (list.length) habits[day] = list;
    }
  }
  return {
    ...(templates ? { templates } : {}),
    ...(v.growthAdded === true ? { growthAdded: true } : {}),
    ...(habitCats?.length ? { habitCats } : {}),
    ...(habits ? { habits } : {}),
  };
}

/** Minute-exact time blocks by day, or nothing if never used (see store/sync `keepAdded`). */
export function cleanTimeBlocks(v: unknown): AppState['timeBlocks'] {
  if (!isObj(v)) return undefined;
  const out: NonNullable<AppState['timeBlocks']> = {};
  const minute = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
  for (const [day, list] of Object.entries(v)) {
    if (!isDayKey(day) || !Array.isArray(list)) continue;
    out[day] = list
      .filter((b): b is Record<string, unknown> => isObj(b) && typeof b.id === 'string' && typeof b.text === 'string' && minute(b.start, 0, 1439) && minute(b.end, 1, 1440) && (b.end as number) > (b.start as number))
      .map((b) => ({
        id: b.id as string,
        start: b.start as number,
        end: b.end as number,
        text: b.text as string,
        cat: BLOCK_CATEGORIES.some((c) => c.id === b.cat) ? (b.cat as BlockCategory) : 'deep',
        ...(b.done === true ? { done: true } : {}),
        ...(typeof b.sessionId === 'string' && b.sessionId ? { sessionId: b.sessionId } : {}),
      }));
  }
  return out;
}

/** The to-do inbox and planned tasks' area and hour, or nothing if never used (see store/sync `keepAdded`). */
export function cleanTodos(v: unknown): TodoState | undefined {
  if (!isObj(v)) return undefined;
  const areaOf = (a: unknown) => (a === 'personal' || a === 'work' ? a : undefined);
  const inbox: Todo[] = (Array.isArray(v.inbox) ? v.inbox : [])
    .filter((t): t is Record<string, unknown> => isObj(t) && typeof t.id === 'string' && typeof t.title === 'string' && !!t.title.trim())
    .map((t) => ({
      id: t.id as string,
      title: t.title as string,
      area: areaOf(t.area) ?? 'work',
      createdAt: str(t.createdAt),
      ...(t.done === true ? { done: true, ...(isDayKey(t.doneAt) ? { doneAt: t.doneAt as string } : {}) } : {}),
      ...(t.adhoc === true ? { adhoc: true } : {}),
    }));
  const meta: Record<string, TaskMeta> = {};
  if (isObj(v.meta)) {
    for (const [id, m] of Object.entries(v.meta)) {
      if (!isObj(m)) continue;
      const area = areaOf(m.area);
      const hour = typeof m.hour === 'number' && Number.isInteger(m.hour) && m.hour >= 0 && m.hour <= 23 ? m.hour : undefined;
      const start = typeof m.start === 'number' && Number.isInteger(m.start) && m.start >= 0 && m.start < 1440 ? m.start : undefined;
      const goal = typeof m.goal === 'string' && m.goal ? m.goal : undefined;
      const adhoc = m.adhoc === true;
      const revision = isObj(m.revision) && typeof m.revision.id === 'string' && m.revision.id ? { id: m.revision.id, ...(m.revision.question === true ? { question: true } : {}) } : undefined;
      if (area || hour !== undefined || start !== undefined || goal || revision || adhoc)
        meta[id] = {
          ...(area ? { area } : {}),
          ...(hour !== undefined ? { hour } : {}),
          ...(start !== undefined ? { start } : {}),
          ...(goal ? { goal } : {}),
          ...(revision ? { revision } : {}),
          ...(adhoc ? { adhoc: true } : {}),
        };
    }
  }
  return { inbox, meta };
}

function cleanMilestoneLink(v: unknown): MilestoneLink | undefined {
  if (!isObj(v)) return undefined;
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && !!s) : []);
  if (v.kind === 'stage' && typeof v.stageId === 'string' && isCourseStage(v.stageId)) return { kind: 'stage', stageId: v.stageId };
  if (v.kind === 'plan' && typeof v.id === 'string') return planMilestoneLink(v.id);
  if (v.kind === 'topic' && typeof v.topicId === 'string' && v.topicId) return { kind: 'topic', topicId: v.topicId };
  if (v.kind === 'items' && ids(v.itemIds).length) return { kind: 'items', itemIds: ids(v.itemIds) };
  if (v.kind === 'studyGoals' && ids(v.goalIds).length) return { kind: 'studyGoals', goalIds: ids(v.goalIds) };
  if (v.kind === 'count' && typeof v.count === 'number' && v.count > 0 && isDayKey(v.since) && (v.domain === 'all' || DOMS.includes(v.domain as string)))
    return { kind: 'count', what: v.what === 'questions' ? 'questions' : 'learned', domain: v.domain as Domain | 'all', count: Math.round(v.count), since: v.since as string, ...(ids(v.topicIds).length ? { topicIds: ids(v.topicIds) } : {}) };
  return undefined;
}

function linkOf(id: string, v: unknown): { link?: MilestoneLink } {
  const link = planMilestoneLink(id) ?? cleanMilestoneLink(v) ?? courseStageLink(id);
  return link ? { link } : {};
}

/** The life plan, or nothing if never used (see store/sync `keepAdded`). */
export function cleanLifePlan(v: unknown): LifePlanState | undefined {
  if (!isObj(v)) return undefined;
  const text = (x: unknown, n = 200) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && !!s) : []);
  const month = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}$/.test(x) ? x : undefined);
  const areas = Array.isArray(v.areas)
    ? v.areas
        .filter((a): a is Record<string, unknown> => isObj(a) && typeof a.id === 'string' && !!text(a.name, 60))
        .map((a) => ({
          id: a.id as string,
          name: text(a.name, 60),
          tone: (AREA_TONES.includes(a.tone as AreaTone) ? a.tone : 'slate') as AreaTone,
          objective: text(a.objective, 300),
          ...(a.archived === true ? { archived: true as const } : {}),
        }))
    : emptyLifePlan().areas;
  const goals = (Array.isArray(v.goals) ? v.goals : [])
    .filter((g): g is Record<string, unknown> => isObj(g) && typeof g.id === 'string' && !!text(g.title) && typeof g.areaId === 'string' && !!month(g.start) && isDayKey(g.target))
    .map((g) => {
      const m = isObj(g.measure) ? g.measure : undefined;
      const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
      const source = m && MEASURE_SOURCES.some((x) => x.id === m.source) && m.source !== 'manual' ? (m.source as MeasureSource) : undefined;
      const measure = m && n(m.start) !== undefined && n(m.target) !== undefined && n(m.target) !== n(m.start) ? { unit: text(m.unit, 20), start: n(m.start)!, target: n(m.target)!, current: n(m.current) ?? n(m.start)!, ...(source ? { source } : {}) } : undefined;
      return {
        id: g.id as string,
        areaId: g.areaId as string,
        title: text(g.title),
        description: text(g.description, 1000),
        type: (GOAL_TYPES.some((t) => t.id === g.type) ? g.type : 'secondary') as GoalType,
        priority: (PRIORITIES.some((p) => p.id === g.priority) ? g.priority : 'medium') as Priority,
        start: month(g.start)!,
        target: g.target as string,
        outcome: text(g.outcome, 500),
        state: (['active', 'paused', 'dropped', 'archived'].includes(g.state as string) ? g.state : 'active') as LifePlanState['goals'][number]['state'],
        ...(isDayKey(g.doneAt) ? { doneAt: g.doneAt as string } : {}),
        ...(measure ? { measure } : {}),
        dependsOn: ids(g.dependsOn),
        createdAt: str(g.createdAt),
        updatedAt: str(g.updatedAt),
      };
    });
  const milestones = (Array.isArray(v.milestones) ? v.milestones : [])
    .filter((m): m is Record<string, unknown> => isObj(m) && typeof m.id === 'string' && typeof m.goalId === 'string' && !!text(m.title) && isDayKey(m.due))
    .map((m) => ({
      id: m.id as string,
      goalId: m.goalId as string,
      title: text(m.title),
      due: m.due as string,
      ...(isDayKey(m.doneAt) ? { doneAt: m.doneAt as string } : {}),
      dependsOn: ids(m.dependsOn),
      // A plan milestone or a level's always follows its own count: a copy of the app from before them drops the link.
      ...linkOf(m.id as string, m.link),
      createdAt: str(m.createdAt),
    }));
  const events = (Array.isArray(v.events) ? v.events : [])
    .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.id === 'string' && isDayKey(e.date) && !!text(e.title))
    .map((e) => ({
      id: e.id as string,
      date: e.date as string,
      title: text(e.title),
      kind: (EVENT_KINDS.some((k) => k.id === e.kind) ? e.kind : 'event') as EventKind,
      ...(typeof e.areaId === 'string' && e.areaId ? { areaId: e.areaId } : {}),
      createdAt: str(e.createdAt),
    }));
  const taskLinks: Record<string, string> = {};
  if (isObj(v.taskLinks)) for (const [k, m] of Object.entries(v.taskLinks)) if (typeof m === 'string' && m) taskLinks[k] = m;
  const weekLinks: Record<string, string[]> = {};
  if (isObj(v.weekLinks)) for (const [k, l] of Object.entries(v.weekLinks)) if (isDayKey(k) && Array.isArray(l)) weekLinks[k] = l.slice(0, 3).map((x) => (typeof x === 'string' ? x : ''));
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const trips: Trip[] = (Array.isArray(v.trips) ? v.trips : [])
    .filter((t): t is Record<string, unknown> => isObj(t) && typeof t.id === 'string' && !!text(t.name) && isDayKey(t.start) && isDayKey(t.end))
    .map((t) => ({
      id: t.id as string,
      name: text(t.name, 120),
      destination: text(t.destination, 120),
      start: t.start as string,
      end: (t.end as string) < (t.start as string) ? (t.start as string) : (t.end as string),
      travellers: Math.max(1, Math.round(num(t.travellers) ?? 1)),
      budget: Math.max(0, num(t.budget) ?? 0),
      notes: text(t.notes, 2000),
      ...(t.cancelled === true ? { cancelled: true as const } : {}),
      tasks: (Array.isArray(t.tasks) ? t.tasks : [])
        .filter((k): k is Record<string, unknown> => isObj(k) && typeof k.id === 'string' && !!text(k.title) && isDayKey(k.due))
        .map((k) => ({
          id: k.id as string,
          title: text(k.title),
          due: k.due as string,
          kind: (TRIP_TASK_KINDS.some((x) => x.id === k.kind) ? k.kind : 'other') as TripTaskKind,
          ...(isDayKey(k.doneAt) ? { doneAt: k.doneAt as string } : {}),
          ...(num(k.cost) !== undefined && (k.cost as number) > 0 ? { cost: k.cost as number } : {}),
          ...(text(k.ref, 200) ? { ref: text(k.ref, 200) } : {}),
        })),
      itinerary: (Array.isArray(t.itinerary) ? t.itinerary : [])
        .filter((k): k is Record<string, unknown> => isObj(k) && typeof k.id === 'string' && isDayKey(k.day) && !!text(k.text))
        .map((k) => ({ id: k.id as string, day: k.day as string, text: text(k.text, 500) })),
      createdAt: str(t.createdAt),
      updatedAt: str(t.updatedAt),
    }));
  const f = isObj(v.fitness) ? v.fitness : undefined;
  const base = defaultFitnessPlan();
  const fitness: FitnessPlan = f
    ? {
        schedule: Array.from({ length: 7 }, (_, i) => {
          const slot = Array.isArray(f.schedule) ? (f.schedule as unknown[])[i] : undefined;
          return SCHEDULE_SLOTS.some((x) => x.id === slot) ? (slot as ScheduleSlot) : base.schedule[i];
        }),
        sessionsPerWeek: Math.max(0, Math.min(14, Math.round(num(f.sessionsPerWeek) ?? base.sessionsPerWeek))),
        cardioMinPerWeek: Math.max(0, Math.min(2000, Math.round(num(f.cardioMinPerWeek) ?? base.cardioMinPerWeek))),
        measurements: (Array.isArray(f.measurements) ? f.measurements : [])
          .filter((x): x is Record<string, unknown> => isObj(x) && typeof x.id === 'string' && isDayKey(x.date))
          .map((x) => {
            const pos = (k: string) => (num(x[k]) !== undefined && (x[k] as number) > 0 ? { [k]: x[k] as number } : {});
            return { id: x.id as string, date: x.date as string, ...pos('waist'), ...pos('chest'), ...pos('arms'), ...pos('hips'), ...pos('bodyFat') };
          }),
      }
    : base;
  const reviews: Record<string, LifeReview> = {};
  if (isObj(v.reviews)) {
    for (const [k, r] of Object.entries(v.reviews)) {
      if (!isObj(r) || (r.kind !== 'week' && r.kind !== 'month') || !isDayKey(r.start)) continue;
      const sn = isObj(r.snapshot) ? r.snapshot : {};
      const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
      const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').slice(0, 50) : []);
      const answers: Record<string, string> = {};
      if (isObj(r.answers)) for (const [q, a] of Object.entries(r.answers)) if (typeof a === 'string' && a.trim()) answers[q] = a.slice(0, 4000);
      reviews[k] = {
        kind: r.kind,
        start: r.start as string,
        answers,
        ...(typeof r.realistic === 'number' && r.realistic >= 1 && r.realistic <= 5 ? { realistic: Math.round(r.realistic) } : {}),
        snapshot: {
          planned: n(sn.planned),
          completed: n(sn.completed),
          missed: n(sn.missed),
          milestonesDue: n(sn.milestonesDue),
          milestonesDone: n(sn.milestonesDone),
          achievements: list(sn.achievements),
          delayed: list(sn.delayed),
          progressed: list(sn.progressed),
          studyMin: n(sn.studyMin),
          workouts: n(sn.workouts),
          saved: n(sn.saved),
        },
        savedAt: str(r.savedAt),
      };
    }
  }
  return { areas, goals, milestones, events, taskLinks, weekLinks, trips, fitness, reviews };
}

/** FitnessOS tracking, or nothing if never used (see store/sync `keepAdded`). Out-of-range numbers are dropped, never clamped. */
/** Course Plan scores, mocks and set-aside lines. Unknown ids and bad scores are dropped. */
export function cleanCoursePlan(v: unknown): CoursePlanState | undefined {
  if (!isObj(v)) return undefined;
  const scores = (x: unknown, known: (id: string) => boolean): Record<string, PlanScore> => {
    const out: Record<string, PlanScore> = {};
    if (isObj(x))
      for (const [id, s] of Object.entries(x)) {
        if (!known(id) || !isObj(s) || !isDayKey(s.date) || !Number.isInteger(s.score) || (s.score as number) < 1 || (s.score as number) > 5) continue;
        out[id] = { date: s.date, score: s.score as number, ...(typeof s.event === 'string' ? { event: s.event } : {}) };
      }
    return out;
  };
  const days = (x: unknown, known: (id: string) => boolean): Record<string, string> => (isObj(x) ? Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => known(e[0]) && isDayKey(e[1]))) : {});
  return {
    scores: scores(v.scores, isFridayId),
    mocks: scores(v.mocks, (id) => !!mockTitle(id)),
    later: days(v.later, (id) => PLAN_LINES.some((l) => l.id === id)),
    catchups: days(v.catchups, (id) => PLAN_CYCLES.some((c) => c.id === id)),
    at: str(v.at),
  };
}

const lessonMin = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= MAX_LESSON_MIN;

function cleanProgress(v: unknown, known: Set<string>): Record<string, StudyLog[]> {
  const out: Record<string, StudyLog[]> = {};
  if (!isObj(v)) return out;
  for (const [id, list] of Object.entries(v)) {
    if (!known.has(id) || !Array.isArray(list)) continue;
    const good = list.flatMap((e): StudyLog[] =>
      isObj(e) && isDayKey(e.date) && (e.kind === 'watch' || e.kind === 'notes') && lessonMin(e.min) ? [{ date: e.date, kind: e.kind, min: e.min, ...(typeof e.event === 'string' ? { event: e.event } : {}), ...(typeof e.goal === 'string' ? { goal: e.goal } : {}) }] : [],
    );
    if (good.length) out[id] = good;
  }
  return out;
}

/** Lectures you added yourself, with the time logged on them. */
export function cleanMyLectures(v: unknown): MyLecturesState | undefined {
  if (!isObj(v)) return undefined;
  const seen = new Set<string>();
  const list = (Array.isArray(v.list) ? v.list : []).flatMap((m): MyLecture[] => {
    if (!isObj(m) || typeof m.id !== 'string' || !isMyLecture(m.id) || seen.has(m.id) || typeof m.title !== 'string' || !m.title.trim()) return [];
    seen.add(m.id);
    const known = lessonMin(m.minutes);
    return [
      {
        id: m.id,
        title: m.title.trim().slice(0, 200),
        minutes: known ? (m.minutes as number) : DEFAULT_LECTURE_MIN,
        ...(m.estimated === true || !known ? { estimated: true } : {}),
        ...(typeof m.link === 'string' && /^https?:\/\//i.test(m.link) ? { link: m.link } : {}),
        addedOn: isDayKey(m.addedOn) ? m.addedOn : toDayKey(new Date()),
      },
    ];
  });
  return { list, progress: cleanProgress(v.progress, seen), at: str(v.at) };
}

/** What was read of the primer. Any id is kept, so a copy of the app with fewer readings can't drop one. */
export function cleanPrimer(v: unknown): PrimerState | undefined {
  if (!isObj(v)) return undefined;
  return { read: isObj(v.read) ? Object.fromEntries(Object.entries(v.read).filter((e): e is [string, string] => isDayKey(e[1]))) : {}, at: str(v.at) };
}

/** Time logged on Course Plan lessons. Unknown lessons and bad entries are dropped. */
export function cleanCourseLog(v: unknown): CourseLogState | undefined {
  if (!isObj(v)) return undefined;
  const known = new Set([...PLAN_LINES, ...EXTRA_LINES].map((l) => l.id));
  const progress = cleanProgress(v.progress, known);
  const lengths: Record<string, number> = {};
  if (isObj(v.lengths)) for (const [id, m] of Object.entries(v.lengths)) if (known.has(id) && lessonMin(m)) lengths[id] = m;
  return { progress, lengths, at: str(v.at) };
}

export function cleanFitnessOS(v: unknown): FitnessOSState | undefined {
  if (!isObj(v)) return undefined;
  const base = emptyFitnessOS();
  const n = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : undefined);
  const p = isObj(v.profile) ? v.profile : {};
  const profile: FitnessProfile = {
    firstName: typeof p.firstName === 'string' ? p.firstName.trim().slice(0, 60) : '',
    goal: FITNESS_GOALS.some((g) => g.id === p.goal) ? (p.goal as FitnessGoal) : base.profile.goal,
    ...(isDayKey(p.startDate) ? { startDate: p.startDate } : {}),
    ...(n(p.startWeightKg, 25, 300) !== undefined ? { startWeightKg: p.startWeightKg as number } : {}),
    ...(n(p.startUpperWaistIn, 10, 90) !== undefined ? { startUpperWaistIn: p.startUpperWaistIn as number } : {}),
    ...(n(p.startLowerWaistIn, 10, 90) !== undefined ? { startLowerWaistIn: p.startLowerWaistIn as number } : {}),
  };
  const t = isObj(v.targets) ? v.targets : {};
  const targets = { ...(n(t.steps, 0, 100000) !== undefined ? { steps: t.steps as number } : {}), ...(n(t.sleepH, 0, 24) !== undefined ? { sleepH: t.sleepH as number } : {}) };
  const days: Record<string, FitnessDayEntry> = {};
  if (isObj(v.days))
    for (const [k, d] of Object.entries(v.days)) {
      if (!isDayKey(k) || !isObj(d)) continue;
      const e: FitnessDayEntry = { at: str(d.at) };
      if (n(d.cal, 0, 10000) !== undefined) e.cal = d.cal as number;
      if (n(d.protein, 0, 1000) !== undefined) e.protein = d.protein as number;
      if (n(d.steps, 0, 200000) !== undefined) e.steps = d.steps as number;
      if (n(d.sleepH, 0, 24) !== undefined) e.sleepH = d.sleepH as number;
      if (d.workout === true) e.workout = true;
      if (typeof d.notes === 'string' && d.notes.trim()) e.notes = d.notes.slice(0, 500);
      days[k] = e;
    }
  const waist: Record<string, WaistEntry> = {};
  if (isObj(v.waist))
    for (const [k, w] of Object.entries(v.waist)) {
      if (!isDayKey(k) || !isObj(w)) continue;
      const e: WaistEntry = { at: str(w.at) };
      if (n(w.upper, 10, 90) !== undefined) e.upper = w.upper as number;
      if (n(w.lower, 10, 90) !== undefined) e.lower = w.lower as number;
      if (e.upper !== undefined || e.lower !== undefined) waist[k] = e;
    }
  return { profile, targets, days, waist };
}

/** The money tracker, or nothing if never used (see store/sync `keepAdded`). */
export function cleanMoney(v: unknown): MoneyState | undefined {
  if (!isObj(v)) return undefined;
  const base = emptyMoney();
  const text = (x: unknown, n = 200) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
  const list = (x: unknown, d: string[]) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim()) : d);
  const entries: MoneyEntry[] = (Array.isArray(v.entries) ? v.entries : [])
    .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.id === 'string' && isDayKey(e.date) && typeof e.amount === 'number' && Number.isFinite(e.amount) && e.amount > 0)
    .map((e) => ({
      id: e.id as string,
      date: e.date as string,
      kind: e.kind === 'income' ? 'income' : 'expense',
      amount: e.amount as number,
      category: text(e.category, 60) || 'Other',
      who: text(e.who, 40),
      note: text(e.note),
      method: text(e.method, 40),
      updatedAt: str(e.updatedAt),
      ...(e.dirty === true ? { dirty: true as const } : {}),
      ...(e.deleted === true ? { deleted: true as const } : {}),
    }));
  const budgets: Record<string, number> = {};
  if (isObj(v.budgets)) for (const [k, n] of Object.entries(v.budgets)) if (typeof n === 'number' && Number.isFinite(n) && n > 0) budgets[k] = n;
  const sheet = isObj(v.sheet) && typeof v.sheet.url === 'string' && typeof v.sheet.secret === 'string' ? { url: v.sheet.url, secret: v.sheet.secret } : undefined;
  const tg = isObj(v.targets) ? v.targets : {};
  const amt = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
  const targets: MoneyTargets = {
    ...emptyTargets(),
    annualSavings: amt(tg.annualSavings),
    monthlySavings: amt(tg.monthlySavings),
    monthlyInvest: amt(tg.monthlyInvest),
    emergencyTarget: amt(tg.emergencyTarget),
    emergencyNow: amt(tg.emergencyNow),
    loans: (Array.isArray(tg.loans) ? tg.loans : [])
      .filter((l): l is Record<string, unknown> => isObj(l) && typeof l.id === 'string' && !!text(l.name, 80))
      .map((l) => ({ id: l.id as string, name: text(l.name, 80), total: amt(l.total), paidBefore: amt(l.paidBefore), emi: amt(l.emi) })),
    purchases: (Array.isArray(tg.purchases) ? tg.purchases : [])
      .filter((x): x is Record<string, unknown> => isObj(x) && typeof x.id === 'string' && !!text(x.name, 80) && typeof x.month === 'string' && /^\d{4}-\d{2}$/.test(x.month))
      .map((x) => ({ id: x.id as string, name: text(x.name, 80), amount: amt(x.amount), month: x.month as string, saved: amt(x.saved), ...(isDayKey(x.doneAt) ? { doneAt: x.doneAt as string } : {}) })),
  };
  return {
    entries,
    categories: list(v.categories, base.categories),
    incomeCategories: list(v.incomeCategories, base.incomeCategories),
    people: list(v.people, base.people),
    budgets,
    ...(sheet ? { sheet } : {}),
    targets,
  };
}

/** Question topics with their questions' order, or nothing if never used (see store/sync `keepAdded`). */
export function cleanQuestionTopics(v: unknown): AppState['questionTopics'] {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  return v
    .filter((t): t is Record<string, unknown> => isObj(t) && typeof t.id === 'string' && typeof t.name === 'string' && !!t.name.trim() && DOMS.includes(t.domain as string))
    .map((t) => ({
      id: t.id as string,
      domain: t.domain as Question['domain'],
      name: (t.name as string).trim(),
      // A question sits in one topic only: the first that lists it.
      ids: (Array.isArray(t.ids) ? t.ids : []).filter((id): id is string => typeof id === 'string' && !seen.has(id) && !!seen.add(id)),
      createdAt: str(t.createdAt),
    }));
}

/** Revision schedules of answered questions, or nothing if never used (see store/sync `keepAdded`). */
export function cleanQuestionReviews(v: unknown): AppState['questionReviews'] {
  if (!isObj(v)) return undefined;
  const out: NonNullable<AppState['questionReviews']> = {};
  for (const [id, r] of Object.entries(v)) {
    if (!isObj(r)) continue;
    const day = (k: string) => (isDayKey(r[k]) ? { [k]: r[k] as string } : {});
    out[id] = {
      stage: Math.max(-1, Math.floor(num(r.stage, -1))),
      ...day('firstStudiedAt'),
      ...day('lastStudiedAt'),
      ...day('lastReviewedAt'),
      ...day('nextReviewAt'),
      ...(r.planned === true ? { planned: true } : {}),
      ...(typeof r.confidence === 'number' && r.confidence >= 1 && r.confidence <= 5 ? { confidence: Math.round(r.confidence) } : {}),
      successCount: num(r.successCount),
      lapseCount: num(r.lapseCount),
      history: (Array.isArray(r.history) ? r.history : [])
        .filter((h): h is Record<string, unknown> => isObj(h) && isDayKey(h.date) && QUALITIES.includes(h.quality as string))
        .map((h) => ({ date: h.date as string, quality: h.quality as RecallQuality, interval: num(h.interval, 1), ...(isDayKey(h.dueAt) ? { dueAt: h.dueAt as string } : {}) })),
    };
  }
  return out;
}

/** Questions and their concepts, or nothing if the list was never used (see store/sync `keepAdded`). */
export function cleanQuestions(v: unknown): Question[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Question[] = [];
  for (const q of v) {
    if (!isObj(q) || typeof q.id !== 'string' || typeof q.text !== 'string' || !q.text.trim()) continue;
    const concepts: QuestionConcept[] = (Array.isArray(q.concepts) ? q.concepts : [])
      .filter((c): c is Record<string, unknown> => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string' && !!c.name.trim())
      .map((c) => ({
        id: c.id as string,
        name: c.name as string,
        ...(typeof c.itemId === 'string' ? { itemId: c.itemId } : {}),
        ...(c.known === true ? { known: true } : {}),
      }));
    out.push({
      id: q.id,
      domain: DOMS.includes(q.domain as string) ? (q.domain as Question['domain']) : 'hld',
      ...(typeof q.topicId === 'string' && q.topicId ? { topicId: q.topicId } : {}),
      text: q.text,
      difficulty: DIFFS.includes(q.difficulty as string) ? (q.difficulty as Question['difficulty']) : 'medium',
      priority: q.priority === 'high' ? 'high' : 'normal',
      ...(typeof q.source === 'string' && q.source.trim() ? { source: q.source } : {}),
      concepts,
      createdAt: isDayKey(q.createdAt) ? q.createdAt : toDayKey(new Date()),
      ...(isDayKey(q.answeredAt) ? { answeredAt: q.answeredAt } : {}),
      ...(typeof q.parkedFrom === 'string' && q.parkedFrom ? { parkedFrom: q.parkedFrom } : {}),
      updatedAt: str(q.updatedAt),
    });
  }
  return out;
}
