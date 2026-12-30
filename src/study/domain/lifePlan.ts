import type { DayKey, Domain, Iso } from './types';

/**
 * The Life plan (Plan → Overview, Year, Goals): life areas, the goals set in them, and the
 * milestones each goal is broken into. Status and progress are never typed in: they are worked
 * out from milestones, dates and measured numbers (see engine/lifePlan).
 */

/** "2026-12" */
export type MonthKey = string;

export type AreaTone = 'arc' | 'violet' | 'jade' | 'ember' | 'rose' | 'sky' | 'amber' | 'slate';

export interface LifeArea {
  id: string;
  name: string;
  tone: AreaTone;
  /** What this area is about this year, in one line. */
  objective: string;
  archived?: true;
}

/** How important a goal is to this year, which caps how many can run at once. */
export type GoalType = 'primary' | 'secondary' | 'maintenance' | 'future';
export type Priority = 'critical' | 'high' | 'medium' | 'low';
/** Set by hand; everything else about status is derived. */
export type GoalState = 'active' | 'paused' | 'dropped' | 'archived';

/** Where a measured goal's "now" comes from: typed in, or read from data the app already has. */
export type MeasureSource = 'manual' | 'weight' | 'saved' | 'invested' | 'workouts';

export const MEASURE_SOURCES: { id: MeasureSource; label: string; unit: string }[] = [
  { id: 'manual', label: 'I update it', unit: '' },
  { id: 'weight', label: 'Latest weigh-in', unit: 'kg' },
  { id: 'saved', label: 'Money saved since the start month', unit: '₹' },
  { id: 'invested', label: 'Money invested since the start month', unit: '₹' },
  { id: 'workouts', label: 'Workouts since the start month', unit: 'workouts' },
];

/** A number the goal moves, e.g. weight 82 → 75 kg, savings 0 → 3,00,000 ₹. */
export interface GoalMeasure {
  unit: string;
  start: number;
  target: number;
  current: number;
  /** Missing = manual. */
  source?: MeasureSource;
}

export interface LifeGoal {
  id: string;
  areaId: string;
  title: string;
  description: string;
  type: GoalType;
  priority: Priority;
  /** First month of work. */
  start: MonthKey;
  /** The day it should be achieved by. */
  target: DayKey;
  /** What "done" looks like. */
  outcome: string;
  state: GoalState;
  /** Marked achieved on this day. */
  doneAt?: DayKey;
  measure?: GoalMeasure;
  /** Goals that must be achieved first. */
  dependsOn: string[];
  createdAt: Iso;
  updatedAt: Iso;
}

/**
 * Study work a milestone stands for, so it completes (and shows progress) from what the study
 * side already records, with nothing typed twice:
 * - topic: every item of a skill-tree topic learned
 * - items: these items learned
 * - studyGoals: these Week Plan goals done
 * - count: so many items learned (or questions answered) in a domain since a day; with `topicIds`, only
 *   items of those topics count, whenever they were learned (a Campaign DSA stage)
 * - stage: a System Design level, reached by lectures done (domain/campaign)
 * - plan: a milestone of the weekly study plan, by its id (domain/planMilestones)
 */
export type MilestoneLink =
  | { kind: 'topic'; topicId: string }
  | { kind: 'items'; itemIds: string[] }
  | { kind: 'studyGoals'; goalIds: string[] }
  | { kind: 'count'; what: 'learned' | 'questions'; domain: Domain | 'all'; count: number; since: DayKey; topicIds?: string[] }
  | { kind: 'stage'; stageId: string }
  | { kind: 'plan'; id: string };

export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  /** Due by this day (a monthly milestone is due at the end of its month). */
  due: DayKey;
  doneAt?: DayKey;
  /** Milestones (of any goal) that must be done first. */
  dependsOn: string[];
  link?: MilestoneLink;
  createdAt: Iso;
  /** Filled in when reading (engine/lifePlanRead), never saved: progress of the linked study work. */
  auto?: { progress: number; detail: string; done: boolean };
}

export type EventKind = 'event' | 'deadline' | 'payment' | 'trip';

/** Something on the calendar that isn't a milestone: a birthday, a bill, a trip day. */
export interface LifeEvent {
  id: string;
  date: DayKey;
  title: string;
  kind: EventKind;
  areaId?: string;
  createdAt: Iso;
}

// ── Travel ──

export type TripTaskKind = 'research' | 'booking' | 'document' | 'packing' | 'other';

export const TRIP_TASK_KINDS: { id: TripTaskKind; label: string }[] = [
  { id: 'research', label: 'Research' },
  { id: 'booking', label: 'Booking' },
  { id: 'document', label: 'Documents' },
  { id: 'packing', label: 'Packing' },
  { id: 'other', label: 'Other' },
];

export interface TripTask {
  id: string;
  title: string;
  due: DayKey;
  kind: TripTaskKind;
  doneAt?: DayKey;
  /** What it cost (bookings), counted in the trip's actual spend. */
  cost?: number;
  /** Booking reference, PNR, link… */
  ref?: string;
}

export interface ItineraryItem {
  id: string;
  day: DayKey;
  text: string;
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  start: DayKey;
  end: DayKey;
  travellers: number;
  /** Estimated total budget, ₹. */
  budget: number;
  notes: string;
  cancelled?: true;
  tasks: TripTask[];
  itinerary: ItineraryItem[];
  createdAt: Iso;
  updatedAt: Iso;
}

/** A starting preparation timeline, by days before departure (edit or delete any of it). */
export const TRIP_TEMPLATE: { title: string; kind: TripTaskKind; before: number }[] = [
  { title: 'Research destinations and rough costs', kind: 'research', before: 120 },
  { title: 'Decide destination, dates and budget', kind: 'research', before: 90 },
  { title: 'Book flights / trains', kind: 'booking', before: 60 },
  { title: 'Book stays', kind: 'booking', before: 55 },
  { title: 'Passports, visas, insurance', kind: 'document', before: 45 },
  { title: 'Plan the itinerary day by day', kind: 'research', before: 30 },
  { title: 'Apply for leave', kind: 'document', before: 30 },
  { title: 'Pack and confirm bookings', kind: 'packing', before: 2 },
];

// ── Fitness ──

export type ScheduleSlot = 'gym' | 'cardio' | 'rest' | 'sport' | '';

export const SCHEDULE_SLOTS: { id: ScheduleSlot; label: string }[] = [
  { id: 'gym', label: 'Gym' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'sport', label: 'Sport' },
  { id: 'rest', label: 'Rest' },
  { id: '', label: '—' },
];

export interface Measurement {
  id: string;
  date: DayKey;
  /** cm */
  waist?: number;
  chest?: number;
  arms?: number;
  hips?: number;
  /** % */
  bodyFat?: number;
}

export interface FitnessPlan {
  /** Monday … Sunday: what that day is for. */
  schedule: ScheduleSlot[];
  /** Strength sessions a week. */
  sessionsPerWeek: number;
  /** Cardio minutes a week. */
  cardioMinPerWeek: number;
  measurements: Measurement[];
}

export const defaultFitnessPlan = (): FitnessPlan => ({ schedule: ['gym', 'gym', 'gym', 'rest', 'gym', 'gym', 'rest'], sessionsPerWeek: 5, cardioMinPerWeek: 60, measurements: [] });

// ── Reviews ──

/** Numbers of a week or month, frozen when its review is saved, so history keeps them as they were. */
export interface ReviewSnapshot {
  planned: number;
  completed: number;
  missed: number;
  milestonesDue: number;
  milestonesDone: number;
  /** Titles: what got done, what slipped, which goals moved. */
  achievements: string[];
  delayed: string[];
  progressed: string[];
  /** Study hours and workouts in the period. */
  studyMin: number;
  workouts: number;
  saved: number;
}

export interface LifeReview {
  kind: 'week' | 'month';
  /** Monday of the week, or the 1st of the month. */
  start: DayKey;
  /** Answers by question id (see engine/reviews). */
  answers: Record<string, string>;
  /** Month only: how realistic the plan was, 1–5. */
  realistic?: number;
  snapshot: ReviewSnapshot;
  savedAt: Iso;
}

export interface LifePlanState {
  areas: LifeArea[];
  goals: LifeGoal[];
  milestones: Milestone[];
  /** Calendar entries (Planner → Month). */
  events: LifeEvent[];
  /** Planner task id → the milestone it works towards (a weekly action). */
  taskLinks: Record<string, string>;
  /** Week (its Monday) → the milestone behind each of its three priorities ('' = none). */
  weekLinks: Record<DayKey, string[]>;
  trips: Trip[];
  fitness: FitnessPlan;
  /** Saved reviews by "week:2026-12-21" / "month:2026-12-01". */
  reviews: Record<string, LifeReview>;
}

export const EVENT_KINDS: { id: EventKind; label: string }[] = [
  { id: 'event', label: 'Event' },
  { id: 'deadline', label: 'Deadline' },
  { id: 'payment', label: 'Payment' },
  { id: 'trip', label: 'Trip' },
];

export const DEFAULT_AREAS: LifeArea[] = [
  { id: 'career', name: 'Career & Professional Growth', tone: 'arc', objective: '' },
  { id: 'learning', name: 'Learning & Skill Development', tone: 'violet', objective: '' },
  { id: 'fitness', name: 'Fitness & Health', tone: 'jade', objective: '' },
  { id: 'finance', name: 'Personal Finance', tone: 'amber', objective: '' },
  { id: 'travel', name: 'Travel & Experiences', tone: 'sky', objective: '' },
  { id: 'family', name: 'Family & Relationships', tone: 'rose', objective: '' },
  { id: 'projects', name: 'Personal Projects & Hobbies', tone: 'slate', objective: '' },
];

export const emptyLifePlan = (): LifePlanState => ({ areas: DEFAULT_AREAS.map((a) => ({ ...a })), goals: [], milestones: [], events: [], taskLinks: {}, weekLinks: {}, trips: [], fitness: defaultFitnessPlan(), reviews: {} });

export const AREA_TONES: AreaTone[] = ['arc', 'violet', 'jade', 'amber', 'sky', 'rose', 'slate', 'ember'];

/** Area colours as hex, so charts (SVG) and chips share them in both themes. */
export const TONE_HEX: Record<AreaTone, string> = {
  arc: '#3b82f6',
  violet: '#8b5cf6',
  jade: '#10b981',
  ember: '#f97316',
  rose: '#f43f5e',
  sky: '#0ea5e9',
  amber: '#f59e0b',
  slate: '#64748b',
};

export const GOAL_TYPES: { id: GoalType; label: string; hint: string }[] = [
  { id: 'primary', label: 'Primary', hint: 'This year’s main bets. Keep it to about three.' },
  { id: 'secondary', label: 'Secondary', hint: 'Matters, but gives way to primary goals.' },
  { id: 'maintenance', label: 'Maintenance', hint: 'Keep it going (health, savings habit).' },
  { id: 'future', label: 'Future', hint: 'Parked for later: not worked on yet.' },
];

export const PRIORITIES: { id: Priority; label: string }[] = [
  { id: 'critical', label: 'Critical' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];

/** More than this many active primary goals, or primary + secondary, is too much at once. */
export const MAX_PRIMARY = 3;
export const MAX_FOCUS = 5;
