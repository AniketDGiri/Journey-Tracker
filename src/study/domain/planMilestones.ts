import type { DayKey } from './types';
import type { MilestoneLink } from './lifePlan';
import { COURSE_START } from './retention';

/**
 * The milestones of the interview goal, sized to the weekly plan: a few a month, each a count of work
 * the study side records. They tick themselves, so none is reached without the work, and undoing the
 * work takes it back. Dates come from the pace of the plan (engine/planMilestones), not from here.
 */

/** What is counted. DSA counts from the day the plan started; System Design is the course so far. */
export type PlanMetric = 'lectures' | 'designs' | 'designs3' | 'remembered' | 'mocks' | 'mocks3' | 'mocks4' | 'problems' | 'alone' | 'resolved';

export const METRIC_LABEL: Record<PlanMetric, [one: string, many: string]> = {
  lectures: ['lecture finished', 'lectures finished'],
  designs: ['design scored', 'designs scored'],
  designs3: ['design at 3 or more', 'designs at 3 or more'],
  remembered: ['lecture remembered at day 30', 'lectures remembered at day 30'],
  mocks: ['mock done', 'mocks done'],
  mocks3: ['mock at 3 or more', 'mocks at 3 or more'],
  mocks4: ['mock at 4 or more', 'mocks at 4 or more'],
  problems: ['new problem solved', 'new problems solved'],
  alone: ['new problem solved alone', 'new problems solved alone'],
  resolved: ['revision remembered', 'revisions remembered'],
};

export interface PlanMilestoneDef {
  id: string;
  track: 'sd' | 'dsa';
  title: string;
  metric: PlanMetric;
  count: number;
}

export const PLAN_MILESTONE_SINCE: DayKey = COURSE_START;
const PREFIX = 'ms_plan_';

const def = (track: PlanMilestoneDef['track'], metric: PlanMetric, count: number, title: string): PlanMilestoneDef => ({
  id: `${PREFIX}${track}-${metric}-${count}`,
  track,
  metric,
  count,
  title: `${track === 'sd' ? 'System Design' : 'DSA'} · ${title}`,
});

export const PLAN_MILESTONES: PlanMilestoneDef[] = [
  def('sd', 'designs', 1, 'First system designed from a blank page'),
  def('sd', 'lectures', 1, 'First lecture finished'),
  def('sd', 'mocks', 1, 'First mock interview done'),
  def('sd', 'lectures', 3, '3 lectures finished'),
  def('sd', 'designs3', 1, 'First design scored 3 or more'),
  def('sd', 'lectures', 5, '5 lectures finished'),
  def('sd', 'mocks3', 1, 'A mock interview scored 3 or more'),
  def('sd', 'remembered', 5, '5 lectures still remembered a month later'),
  def('sd', 'designs3', 3, '3 different designs scored 3 or more'),
  def('sd', 'lectures', 9, '9 lectures finished'),
  def('sd', 'lectures', 13, '13 lectures finished'),
  def('sd', 'designs3', 6, '6 different designs scored 3 or more'),
  def('sd', 'remembered', 12, '12 lectures still remembered a month later'),
  def('sd', 'lectures', 17, '17 lectures finished, enough to start applying'),
  def('sd', 'designs3', 9, '9 different designs scored 3 or more'),
  def('sd', 'mocks4', 3, 'Interview ready: 3 mocks scored 4 or more'),
  def('sd', 'lectures', 23, '23 lectures finished'),
  def('sd', 'lectures', 28, '28 lectures finished'),
  def('dsa', 'problems', 10, '10 new problems solved'),
  def('dsa', 'resolved', 25, '25 revisions remembered'),
  def('dsa', 'problems', 25, '25 new problems solved'),
  def('dsa', 'alone', 10, '10 new problems solved with no help'),
  def('dsa', 'problems', 40, '40 new problems solved'),
  def('dsa', 'resolved', 75, '75 revisions remembered'),
  def('dsa', 'problems', 60, '60 new problems solved'),
  def('dsa', 'alone', 25, '25 new problems solved with no help'),
  def('dsa', 'problems', 80, '80 new problems solved'),
  def('dsa', 'resolved', 150, '150 revisions remembered'),
];

const BY_ID = new Map(PLAN_MILESTONES.map((d) => [d.id, d]));
export const planMilestoneDef = (id: string): PlanMilestoneDef | undefined => BY_ID.get(id);
/** The link of a plan milestone, from its own id: a copy of the app from before them drops the link when it saves. */
export const planMilestoneLink = (id: string): MilestoneLink | undefined => (BY_ID.has(id) ? { kind: 'plan', id } : undefined);
