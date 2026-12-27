import type { DayKey, Difficulty, Domain, Iso } from './types';

/**
 * Questions the player is stuck on ("Why does Kafka only order within a partition?"), each with the
 * concepts to learn before it can be answered. A concept is either one of the player's items (its
 * progress is read from the item) or a free-text note the player ticks off by hand.
 */
export type QuestionPriority = 'normal' | 'high';

export interface QuestionConcept {
  id: string;
  /** Kept even when linked, so the chip still reads right if the item is later removed. */
  name: string;
  itemId?: string;
  /** Free-text concepts only: the player says they've learned it. */
  known?: boolean;
}

export interface Question {
  id: string;
  domain: Domain;
  topicId?: string;
  text: string;
  difficulty: Difficulty;
  priority: QuestionPriority;
  /** Where it came up: interview, work, a video… */
  source?: string;
  concepts: QuestionConcept[];
  createdAt: DayKey;
  answeredAt?: DayKey;
  /** Parked during a revision (the Parking Lot): the title of what was being revised. */
  parkedFrom?: string;
  updatedAt: Iso;
}

/**
 * A topic the player groups questions under (System Design: under its lecture), e.g. "Kafka". `ids` is
 * the questions in the player's own order (the flow to revise them in). A question is in at most
 * one topic; ids of deleted questions are skipped when read.
 */
export interface QuestionTopic {
  id: string;
  domain: Domain;
  name: string;
  ids: string[];
  createdAt: Iso;
}

/** XP for answering a question, by difficulty, plus a bonus for high-priority ones. Unticking takes it back. */
export const QUESTION_XP: Record<Difficulty, number> = { easy: 15, medium: 25, hard: 40 };
export const QUESTION_HIGH_BONUS = 10;

export const questionXp = (q: Pick<Question, 'difficulty' | 'priority'>) => QUESTION_XP[q.difficulty] + (q.priority === 'high' ? QUESTION_HIGH_BONUS : 0);

/** How far along a concept is: 0 not started, 1 learning, 2 learned, 3 mastered (independent). */
export type ConceptLevel = 0 | 1 | 2 | 3;

export const CONCEPT_LEVELS: { level: ConceptLevel; label: string; dot: string }[] = [
  { level: 0, label: 'Not started', dot: 'bg-ink-faint' },
  { level: 1, label: 'Learning', dot: 'bg-ember' },
  { level: 2, label: 'Learned', dot: 'bg-violet-soft' },
  { level: 3, label: 'Mastered', dot: 'bg-arc-soft' },
];
