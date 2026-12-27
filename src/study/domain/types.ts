/** Core domain model. Pure data — no UI or persistence concerns. */

import type { FitnessState } from './fitness';
import type { NutritionState } from './nutrition';
import type { BlockEvent, ProductivityState } from './productivity';
import type { Question, QuestionTopic } from './questions';
import type { TodoState } from './todos';
import type { MoneyState } from './money';
import type { LifePlanState } from './lifePlan';
import type { PlannerPrefs } from './templates';
import type { FitnessOSState } from './fitnessOS';
import type { CourseLogState, CoursePlanState, MyLecturesState } from './coursePlan';
import type { PrimerState } from './primer';

export type Domain = 'dsa' | 'hld' | 'lld';
export const DOMAINS: Domain[] = ['dsa', 'hld', 'lld'];

/** Local calendar day, `YYYY-MM-DD`. All scheduling uses day keys, never timestamps. */
export type DayKey = string;
/** ISO-8601 timestamp. */
export type Iso = string;

export type Difficulty = 'easy' | 'medium' | 'hard';

export type ItemKind = 'problem' | 'concept' | 'design' | 'machine-coding';

/**
 * Outcome ladder shared by every practice item. The UI relabels it per kind
 * (e.g. a concept's `independent` reads "Can explain").
 */
export type ItemStatus = 'not-started' | 'attempted' | 'unsolved' | 'with-hints' | 'independent';

export type RecallQuality = 'fail' | 'partial' | 'success';

export interface ReviewEntry {
  date: DayKey;
  quality: RecallQuality;
  /** Interval (days) scheduled as a result. */
  interval: number;
  /** The day the revision was due; later than that means it was caught up from the backlog. */
  dueAt?: DayKey;
}

/** A question's revision schedule, plus how sure you are of the answer (1–5). */
export type QuestionReview = ReviewState & { confidence?: number };

export interface ReviewState {
  /** Index into the configured interval ladder. -1 = not yet learned (no schedule). */
  stage: number;
  firstStudiedAt?: DayKey;
  lastStudiedAt?: DayKey;
  lastReviewedAt?: DayKey;
  nextReviewAt?: DayKey;
  /** The date was chosen by the player (revision plan), not set by the spaced-repetition ladder. */
  planned?: boolean;
  successCount: number;
  lapseCount: number;
  history: ReviewEntry[];
}

export interface Topic {
  id: string;
  domain: Domain;
  name: string;
  /** Row in the skill tree, 0 = foundations. */
  tier: number;
  prerequisites: string[];
  /** Items needed for the topic to count as fully covered. */
  target: number;
  description?: string;
  custom?: boolean;
  /** A separate learning track inside a domain (e.g. 'java' in DSA), shown as its own section. */
  track?: string;
}

/** A checklist step inside an item. Ticking all of them completes the item. */
export interface SubItem {
  id: string;
  title: string;
  done: boolean;
  /** Day it was ticked; absent on steps ticked before the planner existed. */
  doneAt?: DayKey;
}

export type GoalPeriod = 'day' | 'week' | 'month';

/**
 * A planned commitment: "do this item / sub-item on this date, this week or this month".
 * Completion is derived from real activity, never stored, so it can't drift.
 */
export interface Goal {
  id: string;
  /** The planned item; empty for a question goal. */
  itemId: string;
  subItemId?: string;
  /** A planned question (System Design: under its lecture): done when it is answered. */
  questionId?: string;
  period: GoalPeriod;
  /** Day for `day`, Monday for `week`, the 1st for `month`. */
  start: DayKey;
  createdAt: Iso;
  /** Day the goal was created — work done from this day counts. */
  createdOn: DayKey;
}

export interface PracticeItem {
  id: string;
  domain: Domain;
  topicId: string;
  kind: ItemKind;
  title: string;
  difficulty?: Difficulty;
  url?: string;
  /** More links beside `url` (a GFG version, a video walkthrough). */
  links?: { label: string; url: string }[];
  status: ItemStatus;
  /** 0 = unrated, 1–5 self-assessed confidence. */
  confidence: number;
  /** Best recorded solve time in minutes (problems). */
  solveTimeMin?: number;
  /** Total time logged against this item. */
  timeSpentMin: number;
  hintsUsed: boolean;
  notes: string;
  tags: string[];
  /** Rubric checklist for design / machine-coding items. */
  rubric: Record<string, boolean>;
  /** Optional checklist; absent on items created before sub-items existed. */
  subItems?: SubItem[];
  review: ReviewState;
  createdAt: Iso;
  updatedAt: Iso;
  custom?: boolean;
}

export type ActivityType =
  | 'solve'
  | 'attempt'
  | 'learn'
  | 'progress'
  | 'review'
  | 'session'
  | 'boss';

export interface ActivityEvent {
  id: string;
  date: DayKey;
  at: Iso;
  type: ActivityType;
  domain: Domain;
  itemId?: string;
  topicId?: string;
  status?: ItemStatus;
  /** The item's status before this event moved it, so an undo can put it back (see engine/undo). */
  from?: ItemStatus;
  /** The checklist step whose tick produced this event. */
  subItemId?: string;
  /** The study session that produced this event. */
  sessionId?: string;
  difficulty?: Difficulty;
  quality?: RecallQuality;
  minutes?: number;
  label: string;
}

export type XpSourceType =
  | 'outcome'
  | 'review'
  | 'session'
  | 'quest'
  | 'weekly'
  | 'monthly'
  | 'mission'
  | 'boss'
  | 'achievement'
  | 'penalty'
  | 'question';

export interface XpEvent {
  id: string;
  /** What the XP is for. `(type, ref)` + top-up logic prevents duplicate rewards. */
  type: XpSourceType;
  ref: string;
  amount: number;
  reason: string;
  domain?: Domain;
  date: DayKey;
  at: Iso;
}

export type SessionOutcome = 'learned' | 'practiced' | 'solved' | 'revised';

export interface StudySession {
  id: string;
  domain: Domain;
  topicId?: string;
  itemId?: string;
  startedAt: Iso;
  endedAt: Iso;
  date: DayKey;
  durationMin: number;
  outcome: SessionOutcome;
  confidence: number;
  hintsUsed: boolean;
  notes: string;
}

export interface ActiveSession {
  domain: Domain;
  topicId?: string;
  itemId?: string;
  startedAt: Iso;
  /** Accumulated ms while paused/resumed. */
  elapsedMs: number;
  /** When the current running segment started, undefined while paused. */
  runningSince?: Iso;
}

export interface BossAttempt {
  id: string;
  bossId: string;
  date: DayKey;
  at: Iso;
  score: number;
  checks: Record<string, boolean>;
  minutes?: number;
  notes: string;
}

export interface XpRules {
  solveEasy: number;
  solveMedium: number;
  solveHard: number;
  /** Fraction of the solve reward granted when hints were needed (0–1). */
  hintMultiplier: number;
  conceptLearned: number;
  designComplete: number;
  lldImplemented: number;
  reviewSuccess: number;
  reviewPartial: number;
  reviewFail: number;
  sessionComplete: number;
  dailyQuest: number;
  weeklyChallenge: number;
  monthlyChallenge: number;
  mission: number;
  achievement: number;
}

/** Days (0 = Sunday … 6 = Saturday) each track's daily quest is set. */
export interface QuestDays {
  hld: number[];
  lld: number[];
  dsa: number[];
  java: number[];
}

export interface Settings {
  playerName: string;
  gamification: boolean;
  /** Show the Java track in DSA (hidden by default; nothing is deleted while hidden). */
  showJava?: boolean;
  /** Missed quests cost XP (Solo Leveling penalties). */
  penalties: boolean;
  /** Penalties are only judged from this day on, never retroactively. */
  penaltiesSince: DayKey;
  reducedMotion: 'system' | 'on' | 'off';
  /** Spaced-repetition ladder in days. */
  intervals: number[];
  /** 'planned': you pick revision dates (e.g. weekends); 'auto': the ladder schedules them. */
  revisionMode: 'planned' | 'auto';
  /**
   * In planned mode, what you complete from this day on still gets ladder dates automatically
   * (engine/revisionCalendar). Unset = the default cut-over; null = off.
   */
  autoRevisionSince?: DayKey | null;
  /** Most revisions a day per section, from tomorrow on (engine/revisionCaps). Unset = the defaults there. */
  revisionCaps?: Partial<Record<Domain, number>>;
  xp: XpRules;
  targets: {
    dsaPerDay: number;
    javaPerDay: number;
    hldPerDay: number;
    lldPerDay: number;
    reviewsPerDay: number;
    /** Daily study-time goal, in minutes. */
    minutesPerDay: number;
  };
  /** 0 = Sunday … 6 = Saturday. Planned rest days never break a streak. */
  restDays: number[];
  /** The weekly rhythm: which weekdays each study track gets its daily quest. */
  questDays: QuestDays;
  /** Minimum minutes for a session to earn XP. */
  minSessionMinutes: number;
  /** The day the preparation journey should be finished by. */
  targetDate: DayKey;
  /** Read-only copy of the app in a Google Sheet (see store/sheetMirror). Absent = off. */
  sheetMirror?: {
    url: string;
    secret: string;
    /** Sheet entries already applied, so none is applied twice (newest last, capped). */
    applied?: string[];
  };
}

export interface AppState {
  schemaVersion: number;
  /** Sample data is never mixed with real progress. */
  mode: 'sample' | 'real';
  onboarded: boolean;
  createdAt: Iso;
  topics: Topic[];
  items: PracticeItem[];
  activity: ActivityEvent[];
  xp: XpEvent[];
  sessions: StudySession[];
  activeSession?: ActiveSession;
  bossAttempts: BossAttempt[];
  /** Planner commitments (see engine/plan). */
  goals: Goal[];
  /** Training phases — independent of prep XP and streaks. */
  fitness: FitnessState;
  nutrition: NutritionState;
  /** Day, week and month planning (Productivity). Absent until first used. */
  productivity?: ProductivityState;
  /** Questions the player is stuck on, with the concepts to learn first (System Design: under its lecture). Absent until first used. */
  questions?: Question[];
  /** Revision schedule of answered questions, by question id. Absent until first used. */
  questionReviews?: Record<string, QuestionReview>;
  /** Topics questions are grouped under, in order, each with its questions in order. Absent until first used. */
  questionTopics?: QuestionTopic[];
  /** Money tracker (Productivity → Money): entries, budgets and the shared sheet. Absent until first used. */
  money?: MoneyState;
  /** Life plan (Plan → Overview, Year, Goals): areas, goals and milestones. Absent until first used. */
  lifePlan?: LifePlanState;
  /** The to-do inbox (Productivity → To-do) and the area/hour of planned tasks. Absent until first used. */
  todos?: TodoState;
  /**
   * Time blocks to the minute, by day (Productivity → Day timeline). A day without an entry still
   * uses its hourly blocks in `productivity`. Its own field so an older copy of the app can't strip it.
   */
  timeBlocks?: Record<DayKey, BlockEvent[]>;
  /** Planner preferences such as saved day templates. Absent until first used. */
  plannerPrefs?: PlannerPrefs;
  /** FitnessOS tracking (Fitness → Progress, Daily log, Setup): profile, goal, daily log, weekly waist. Absent until first used. */
  fitnessOS?: FitnessOSState;
  /** Scores, mocks and set-aside lines of the Course Plan (see domain/coursePlan). Absent until first used. */
  coursePlan?: CoursePlanState;
  /** Time logged on Course Plan lessons (see domain/coursePlan). Absent until first used. */
  courseLog?: CourseLogState;
  /** Lectures you added to the course yourself, with their logged time. Absent until first used. */
  myLectures?: MyLecturesState;
  /** What you have read of the System Design Primer (see domain/primer). Absent until first used. */
  primer?: PrimerState;
  /** Achievement id → day first earned. */
  achievements: Record<string, DayKey>;
  /**
   * Daily quests the player chose for a given day (quest ids). A day with no
   * entry shows every quest; an entry — even an empty one — shows only those.
   */
  questPlan?: Record<DayKey, string[]>;
  /** Plan-driven quests (do what you planned: day, week, month) apply from this day on, never retroactively. */
  planQuestsSince?: DayKey;
  /**
   * From this day on, daily quests come only from Week Plan (planned items and revisions):
   * the weekly rhythm's automatic track quests stop. Earlier days keep the quests they had.
   */
  planOnlySince?: DayKey;
  /** Why a day's daily quests were left unfinished, in the player's words (see engine/missed). */
  missReasons?: Record<DayKey, MissReason>;
  /** The same, for the Life Daily Quest (training, nutrition, side quests). */
  lifeMissReasons?: Record<DayKey, MissReason>;
  /** Backlog is tracked from this day on (see engine/backlog). */
  backlogSince?: DayKey;
  /** Backlog entries the player wrote off: entry key → day. */
  backlogWaived?: Record<string, DayKey>;
  settings: Settings;
}

export type MissReasonKind = 'work' | 'commitments' | 'health' | 'travel' | 'energy' | 'planning' | 'other';

export interface MissReason {
  reason: MissReasonKind;
  note?: string;
  at: Iso;
}
