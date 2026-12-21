import type { AppState, DayKey } from '../domain/types';
import type { LifePlanState } from '../domain/lifePlan';
import { isCardioOnly } from '../domain/fitness';
import { addDays, addMonths, daysBetween, endOfMonth, startOfMonth, startOfWeek } from '../lib/date';
import { dayPlan } from './productivity';
import { minutesByDay } from './studytime';
import { goalView, isCounted, monthStart, type GoalStatus, type GoalView } from './lifePlan';
import { readPlan } from './lifePlanRead';
import { entriesIn, moneyOf, totals } from './money';

/**
 * Plan → Insights: the numbers behind the charts, for a chosen year, month or week and
 * (optionally) one life area or goal status. Everything is read from the plan and the logs.
 */

export interface InsightFilter {
  year: number;
  /** "01"…"12", or 'all'. */
  month: string;
  /** A Monday inside the month, or 'all'. */
  week: string;
  area: string;
  status: GoalStatus | 'all';
}

export function periodOf(f: InsightFilter): { from: DayKey; to: DayKey; unit: 'year' | 'month' | 'week' } {
  if (f.week !== 'all') return { from: f.week, to: addDays(f.week, 6), unit: 'week' };
  if (f.month !== 'all') {
    const from = `${f.year}-${f.month}-01`;
    return { from, to: endOfMonth(from), unit: 'month' };
  }
  return { from: `${f.year}-01-01`, to: `${f.year}-12-31`, unit: 'year' };
}

/** Mondays of the weeks that touch a month. */
export function weeksOfMonth(year: number, month: string): DayKey[] {
  const first = `${year}-${month}-01`;
  const out: DayKey[] = [];
  for (let w = startOfWeek(first); w <= endOfMonth(first); w = addDays(w, 7)) out.push(w);
  return out;
}

const inArea = (p: LifePlanState, goalId: string, area: string) => area === 'all' || p.goals.find((g) => g.id === goalId)?.areaId === area;

/** Goals worked on in the period (started by its end, target not before its start), filtered. */
export function goalsInPeriod(state: AppState, f: InsightFilter, today: DayKey): GoalView[] {
  const p = readPlan(state, today);
  const { from, to } = periodOf(f);
  return p.goals
    .filter((g) => monthStart(g.start) <= to && g.target >= from && (f.area === 'all' || g.areaId === f.area))
    .map((g) => goalView(p, g, today))
    .filter((v) => isCounted(v) && (f.status === 'all' || v.status === f.status));
}

export interface Bucket {
  label: string;
  from: DayKey;
  to: DayKey;
  planned: number;
  done: number;
}

/** Planned (tasks + milestones due) against done, by day (week), by week (month) or by month (year). */
export function plannedVsDone(state: AppState, f: InsightFilter, today: DayKey): Bucket[] {
  const p = readPlan(state, today);
  const { from, to, unit } = periodOf(f);
  const ranges: { label: string; from: DayKey; to: DayKey }[] =
    unit === 'week'
      ? daysBetween(from, to).map((d) => ({ label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(new Date(`${d}T12:00:00`).getDay() + 6) % 7], from: d, to: d }))
      : unit === 'month'
        ? weeksOfMonth(f.year, f.month).map((w) => ({ label: `${Number(w.slice(8))}/${Number(w.slice(5, 7))}`, from: w < from ? from : w, to: addDays(w, 6) > to ? to : addDays(w, 6) }))
        : Array.from({ length: 12 }, (_, i) => {
            const m = `${f.year}-${String(i + 1).padStart(2, '0')}-01`;
            return { label: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'][i], from: m, to: endOfMonth(m) };
          });
  return ranges.map((r) => {
    let planned = 0;
    let done = 0;
    if (r.from <= today) {
      for (const d of daysBetween(r.from, r.to)) {
        for (const t of dayPlan(state, d).tasks) {
          if (f.area !== 'all') {
            const m = p.milestones.find((x) => x.id === p.taskLinks[t.id]);
            if (!m || !inArea(p, m.goalId, f.area)) continue;
          }
          planned++;
          if (t.done) done++;
        }
      }
      for (const m of p.milestones) {
        if (m.due < r.from || m.due > r.to || !inArea(p, m.goalId, f.area)) continue;
        planned++;
        if (m.doneAt) done++;
      }
    }
    return { ...r, planned, done };
  });
}

/** How active each day was (0–4), from done tasks and milestones, study time and workouts, for the area. */
export function activityByDay(state: AppState, f: InsightFilter, today: DayKey): { day: DayKey; level: number; score: number; future: boolean }[] {
  const p = readPlan(state, today);
  const { from, to } = periodOf(f);
  const study = minutesByDay(state);
  const workouts = new Set((state.fitness?.logs ?? []).filter((l) => !isCardioOnly(l)).map((l) => l.date));
  const studyCounts = f.area === 'all' || f.area === 'career' || f.area === 'learning' || /learn|career|skill/i.test(p.areas.find((a) => a.id === f.area)?.name ?? '');
  const fitnessCounts = f.area === 'all' || f.area === 'fitness' || /fitness|health/i.test(p.areas.find((a) => a.id === f.area)?.name ?? '');
  const msDone = new Map<DayKey, number>();
  for (const m of p.milestones) if (m.doneAt && inArea(p, m.goalId, f.area)) msDone.set(m.doneAt, (msDone.get(m.doneAt) ?? 0) + 1);
  return daysBetween(from, to).map((day) => {
    if (day > today) return { day, level: 0, score: 0, future: true };
    let score = 0;
    for (const t of dayPlan(state, day).tasks) {
      if (!t.done) continue;
      if (f.area !== 'all') {
        const m = p.milestones.find((x) => x.id === p.taskLinks[t.id]);
        if (!m || !inArea(p, m.goalId, f.area)) continue;
      }
      score++;
    }
    score += 2 * (msDone.get(day) ?? 0);
    if (studyCounts) score += Math.floor((study.get(day) ?? 0) / 30);
    if (fitnessCounts && workouts.has(day)) score += 2;
    const level = score === 0 ? 0 : score <= 1 ? 1 : score <= 3 ? 2 : score <= 5 ? 3 : 4;
    return { day, level, score, future: false };
  });
}

export interface MonthLook {
  month: string;
  milestonesDone: number;
  goalsAchieved: number;
  tasksDone: number;
  tasksPlanned: number;
  studyMin: number;
  workouts: number;
  saved: number;
}

/** The last three months (oldest first): how life moved, month by month. */
export function lookBack(state: AppState, today: DayKey, n = 3): MonthLook[] {
  const p = readPlan(state, today);
  const study = minutesByDay(state);
  const m = moneyOf(state);
  return Array.from({ length: n }, (_, i) => {
    const first = addMonths(startOfMonth(today), -(n - 1 - i));
    const last = endOfMonth(first);
    const inMonth = (d?: string) => !!d && d >= first && d <= last;
    let tasksDone = 0;
    let tasksPlanned = 0;
    let studyMin = 0;
    for (const d of daysBetween(first, last)) {
      const t = dayPlan(state, d).tasks;
      tasksPlanned += t.length;
      tasksDone += t.filter((x) => x.done).length;
      studyMin += study.get(d) ?? 0;
    }
    return {
      month: first,
      milestonesDone: p.milestones.filter((x) => inMonth(x.doneAt)).length,
      goalsAchieved: p.goals.filter((g) => inMonth(g.doneAt)).length,
      tasksDone,
      tasksPlanned,
      studyMin,
      workouts: new Set((state.fitness?.logs ?? []).filter((l) => !isCardioOnly(l) && inMonth(l.date)).map((l) => l.date)).size,
      saved: Math.round(totals(entriesIn(m, first.slice(0, 7))).saved),
    };
  });
}
