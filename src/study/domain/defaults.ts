import type { AppState, Domain, QuestDays, Settings } from './types';
import { REAL_STARTER_DOMAINS, buildCatalog } from './catalog';
import { mergeAlgoCamp } from './algocamp';
import { applyDsaPatterns } from './dsaPatterns';
import { applyRisingBrain } from './risingBrain';
import { applyMik } from './mik';
import { addSdQuestions, applySdRoadmap } from './sdRoadmap';
import { emptyNutrition } from './nutrition';
import { toDayKey } from '../lib/date';

/**
 * 2: DSA and HLD starter items removed from real journeys; items may carry sub-items.
 * 3: daily study-time goal default moved from 3h to 2h.
 * 4: planner goals, training phases (fitness) and nutrition tracking.
 * 5: the Java track (topics + syllabus) added to DSA.
 * 6: revisions are planned by hand by default; automatic dates are cleared once.
 * 7: the AlgoCamp system design course (HLD + LLD) added as cards with lecture steps.
 * 8: the DSA tree is organised by pattern (from the DSA patterns sheet), with its problems as cards.
 * 9: DSA becomes the RisingBrain pattern-wise sheet.
 * 10: the codestorywithMIK DSA playlists join the tree as topics (added only; nothing removed).
 * 11: System Design follows the player's own roadmap (12 phases + cross-cutting topics, domain/sdRoadmap); worked
 *     cards keep their ids and move into the phases, untouched starter cards go.
 * 12: each roadmap phase's practice exercises and typical interview questions join System Design → Questions.
 * 13: the 15 old-tree System Design cards v11 kept are deleted (domain/sdRoadmap `OLD_SD_CARDS`), as the player chose.
 * 14: System Design from scratch: the 3 cards in a roadmap card's place become it, blank; own questions unanswered.
 *
 * Productivity (day, week and month plans) and Questions arrived without a bump on purpose: a copy of the app
 * opened before a bump can't read the newer data, ignores it, and its next save then overwrites
 * everything. Instead, copies that know these fields put them back whenever a save from an
 * older copy arrives without them (store/sync `keepAdded`).
 */
export const SCHEMA_VERSION = 14;

export const emptyFitness = (): AppState['fitness'] => ({ activePhaseId: 'phase-0', starts: {}, logs: [] });

/** Weekdays for system design, weekends for DSA and Java (revisions are planned for weekends too). */
export const DEFAULT_QUEST_DAYS: QuestDays = {
  hld: [1, 2, 3, 4, 5],
  lld: [1, 2, 3, 4, 5],
  dsa: [0, 6],
  java: [0, 6],
};

export const DEFAULT_SETTINGS: Settings = {
  playerName: '',
  gamification: true,
  penalties: true,
  penaltiesSince: '',
  reducedMotion: 'system',
  // Revisions on day 1, 3, 7, 14, 30, 60 and 90 (domain/revisionStrategy).
  intervals: [1, 2, 4, 7, 16, 30, 30],
  revisionMode: 'planned',
  xp: {
    solveEasy: 10,
    solveMedium: 25,
    solveHard: 50,
    hintMultiplier: 0.5,
    conceptLearned: 15,
    designComplete: 80,
    lldImplemented: 70,
    reviewSuccess: 8,
    reviewPartial: 4,
    reviewFail: 2,
    sessionComplete: 10,
    dailyQuest: 15,
    weeklyChallenge: 100,
    monthlyChallenge: 250,
    mission: 40,
    achievement: 25,
  },
  targets: { dsaPerDay: 2, javaPerDay: 1, hldPerDay: 1, lldPerDay: 1, reviewsPerDay: 5, minutesPerDay: 120 },
  restDays: [],
  questDays: DEFAULT_QUEST_DAYS,
  minSessionMinutes: 15,
  targetDate: '2027-03-31',
};

/** The tree a new journey started with up to v10 (store/pack still rebuilds cards saved then from it). */
export function v10Tree(iso: string, starterDomains: Domain[] = REAL_STARTER_DOMAINS): Pick<AppState, 'topics' | 'items'> {
  const catalog = buildCatalog(iso, starterDomains);
  // A real journey comes with the AlgoCamp course and DSA by pattern; sample data stays as it was.
  const real = starterDomains === REAL_STARTER_DOMAINS;
  const course = real ? mergeAlgoCamp(catalog.topics, catalog.items, iso) : catalog;
  const patterned = real ? applyDsaPatterns(course.topics, course.items, iso) : course;
  // DSA is the RisingBrain pattern-wise sheet.
  const rb = real ? applyRisingBrain(patterned.topics, patterned.items, [], [], iso) : patterned;
  // Plus the codestorywithMIK playlists.
  return real ? applyMik(rb.topics, rb.items, iso) : rb;
}

export function createEmptyState(now: Date = new Date(), starterDomains: Domain[] = REAL_STARTER_DOMAINS): AppState {
  const iso = now.toISOString();
  const real = starterDomains === REAL_STARTER_DOMAINS;
  const v10 = v10Tree(iso, starterDomains);
  // System Design is the roadmap, with its lessons' practice questions.
  const sd = real ? applySdRoadmap(v10.topics, v10.items, undefined, new Set(), iso) : undefined;
  const { topics, items } = sd ?? v10;
  const questions = real ? addSdQuestions(undefined, undefined, toDayKey(now), iso) : undefined;
  return {
    schemaVersion: SCHEMA_VERSION,
    mode: 'real',
    onboarded: false,
    createdAt: iso,
    topics,
    items,
    activity: [],
    xp: [],
    sessions: [],
    bossAttempts: [],
    goals: [],
    fitness: emptyFitness(),
    nutrition: emptyNutrition(),
    ...(questions ? { questions: questions.questions, questionTopics: questions.questionTopics } : {}),
    achievements: {},
    backlogSince: toDayKey(now),
    planQuestsSince: toDayKey(now),
    planOnlySince: toDayKey(now),
    settings: { ...structuredClone(DEFAULT_SETTINGS), penaltiesSince: toDayKey(now) },
  };
}
