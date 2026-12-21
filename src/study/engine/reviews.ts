import type { AppState, DayKey } from '../domain/types';
import type { LifeReview, ReviewSnapshot } from '../domain/lifePlan';
import { isCardioOnly } from '../domain/fitness';
import { addDays, addMonths, daysBetween, startOfMonth, startOfWeek } from '../lib/date';
import { ActionError, type Ctx } from './actions';
import { dayPlan, setOutcome, setPeriodText, weekPlan, monthPlan } from './productivity';
import { minutesByDay } from './studytime';
import { goalView, isCounted, lifePlanOf, monthEnd } from './lifePlan';
import { readPlan } from './lifePlanRead';
import { entriesIn, moneyOf, totals } from './money';

/**
 * Guided weekly and monthly reviews. Each starts from the facts (what was planned, done and
 * missed, which goals moved, which slipped), read from the plan and the logs; you answer the
 * questions that need you. Saving keeps a frozen copy of the numbers as history, fills the
 * Planner's own review (so the Weekly Raid and Monthly Gate count it) and turns "next priorities"
 * into the next week's or month's outcomes.
 */

export interface Question {
  id: string;
  label: string;
  hint?: string;
  placeholder: string;
}

export const WEEK_QUESTIONS: Question[] = [
  { id: 'why', label: 'Why did I miss it?', placeholder: 'Patterns, not excuses: too much planned, interruptions, energy…' },
  { id: 'learned', label: 'What did I learn?', placeholder: 'About the work, and about how I plan' },
  { id: 'next', label: 'Next week’s three priorities', hint: 'One per line. They become next week’s outcomes in the Planner.', placeholder: 'Finish HLD caching module\nThree mock DSA rounds\nBook flights for Japan' },
];

export const MONTH_QUESTIONS: Question[] = [
  { id: 'achievements', label: 'My most important achievements', placeholder: 'What you are proud of this month (the list above is what the app saw)' },
  { id: 'progressed', label: 'Which goals progressed, and why?', placeholder: 'What made the difference' },
  { id: 'delayed', label: 'Which goals were delayed, and why?', placeholder: 'What got in the way' },
  { id: 'realistic', label: 'Was my planning realistic?', placeholder: 'Too much? Too little? What would you plan differently?' },
  { id: 'stop', label: 'What should I stop doing?', placeholder: 'One habit or commitment to drop' },
  { id: 'next', label: 'What should I prioritize next month?', hint: 'One per line (up to three). They become next month’s outcomes in the Planner.', placeholder: 'Mock interviews twice a week\nSave ₹50,000\nPlan the Japan trip' },
];

export const reviewKey = (kind: 'week' | 'month', start: DayKey) => `${kind}:${start}`;

export interface Fact {
  title: string;
  done: boolean;
  kind: 'task' | 'milestone';
}

export interface ReviewFacts {
  kind: 'week' | 'month';
  start: DayKey;
  end: DayKey;
  /** Everything planned in the period (tasks and milestones due). */
  items: Fact[];
  /** Planned on days already gone (or due), not done. */
  missed: Fact[];
  snapshot: ReviewSnapshot;
}

/** The facts a week's or month's review starts from. */
export function reviewFacts(state: AppState, kind: 'week' | 'month', day: DayKey, today: DayKey): ReviewFacts {
  const start = kind === 'week' ? startOfWeek(day) : startOfMonth(day);
  const end = kind === 'week' ? addDays(start, 6) : monthEnd(start.slice(0, 7));
  const p = readPlan(state, today);
  const items: Fact[] = [];
  const missed: Fact[] = [];
  for (const d of daysBetween(start, end)) {
    for (const t of dayPlan(state, d).tasks) {
      const f: Fact = { title: t.title, done: t.done, kind: 'task' };
      items.push(f);
      if (!t.done && d < today) missed.push(f);
    }
  }
  const live = (goalId: string) => {
    const g = p.goals.find((x) => x.id === goalId);
    return !!g && g.state !== 'dropped' && g.state !== 'archived';
  };
  for (const m of p.milestones.filter((x) => x.due >= start && x.due <= end && live(x.goalId))) {
    const f: Fact = { title: m.title, done: !!m.doneAt, kind: 'milestone' };
    items.push(f);
    if (!m.doneAt && m.due < today) missed.push(f);
  }
  const inPeriod = (d?: DayKey) => !!d && d >= start && d <= end;
  const achievements = [...p.goals.filter((g) => inPeriod(g.doneAt)).map((g) => `Achieved: ${g.title}`), ...p.milestones.filter((m) => inPeriod(m.doneAt)).map((m) => m.title)];
  const views = p.goals.map((g) => goalView(p, g, today)).filter(isCounted);
  const progressed = views.filter((v) => v.milestones.some((m) => inPeriod(m.doneAt)) || inPeriod(v.goal.doneAt)).map((v) => v.goal.title);
  const delayed = views.filter((v) => v.status === 'delayed' || v.status === 'at-risk').map((v) => `${v.goal.title}${v.reason ? ` (${v.reason})` : ''}`);
  const study = minutesByDay(state);
  const studyMin = daysBetween(start, end).reduce((n, d) => n + (study.get(d) ?? 0), 0);
  const workouts = new Set((state.fitness?.logs ?? []).filter((l) => !isCardioOnly(l) && inPeriod(l.date)).map((l) => l.date)).size;
  const m = moneyOf(state);
  const saved = kind === 'month' ? totals(entriesIn(m, start.slice(0, 7))).saved : totals(m.entries.filter((e) => !e.deleted && inPeriod(e.date))).saved;
  return {
    kind,
    start,
    end,
    items,
    missed,
    snapshot: {
      planned: items.length,
      completed: items.filter((f) => f.done).length,
      missed: missed.length,
      milestonesDue: items.filter((f) => f.kind === 'milestone').length,
      milestonesDone: items.filter((f) => f.kind === 'milestone' && f.done).length,
      achievements: achievements.slice(0, 30),
      delayed: delayed.slice(0, 30),
      progressed: progressed.slice(0, 30),
      studyMin,
      workouts,
      saved: Math.round(saved),
    },
  };
}

export const savedReview = (state: AppState, kind: 'week' | 'month', day: DayKey): LifeReview | undefined =>
  lifePlanOf(state).reviews[reviewKey(kind, kind === 'week' ? startOfWeek(day) : startOfMonth(day))];

/** Saved reviews, newest first. */
export const reviewHistory = (state: AppState, kind?: 'week' | 'month') =>
  Object.values(lifePlanOf(state).reviews)
    .filter((r) => !kind || r.kind === kind)
    .sort((a, b) => b.start.localeCompare(a.start));

const lines = (s: string | undefined) => (s ?? '').split('\n').map((x) => x.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);

export function saveReview(state: AppState, kind: 'week' | 'month', day: DayKey, answers: Record<string, string>, ctx: Ctx, realistic?: number): AppState {
  const facts = reviewFacts(state, kind, day, ctx.today);
  if (facts.start > ctx.today) throw new ActionError('That period hasn’t started yet.');
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers)) if (v.trim()) clean[k] = v.trim().slice(0, 4000);
  if (!Object.keys(clean).length && !realistic) throw new ActionError('Answer at least one question first.');
  const review: LifeReview = { kind, start: facts.start, answers: clean, ...(realistic ? { realistic: Math.max(1, Math.min(5, Math.round(realistic))) } : {}), snapshot: facts.snapshot, savedAt: ctx.now };
  const p = lifePlanOf(state);
  let next: AppState = { ...state, lifePlan: { ...p, reviews: { ...p.reviews, [reviewKey(kind, facts.start)]: review } } };

  // The Planner's own review fields, so its Weekly Raid / Monthly Gate count the review.
  const s = facts.snapshot;
  const wins = kind === 'week' ? [`Done ${s.completed} of ${s.planned} planned.`, clean.learned].filter(Boolean).join(' ') : clean.achievements ?? s.achievements.slice(0, 5).join('; ');
  const blocked = kind === 'week' ? clean.why : [clean.delayed, clean.stop].filter(Boolean).join(' · ');
  const nextText = lines(clean.next).join(' · ');
  if (wins) next = setPeriodText(next, kind, facts.start, 'wins', wins, ctx);
  if (blocked) next = setPeriodText(next, kind, facts.start, 'blocked', blocked, ctx);
  if (nextText) next = setPeriodText(next, kind, facts.start, 'next', nextText, ctx);

  // "Next priorities" become the next period's outcomes, in its empty slots.
  const nextStart = kind === 'week' ? addDays(facts.start, 7) : addMonths(facts.start, 1);
  const plan = kind === 'week' ? weekPlan(next, nextStart) : monthPlan(next, nextStart);
  const free = [0, 1, 2].filter((i) => !plan.outcomes[i]?.text.trim());
  const have = new Set(plan.outcomes.map((o) => o.text.trim().toLowerCase()));
  for (const text of lines(clean.next).filter((t) => !have.has(t.toLowerCase())).slice(0, free.length)) next = setOutcome(next, kind, nextStart, free.shift()!, { text }, ctx);
  return next;
}

export function deleteReview(state: AppState, kind: 'week' | 'month', start: DayKey): AppState {
  const p = lifePlanOf(state);
  const { [reviewKey(kind, start)]: _gone, ...rest } = p.reviews;
  return { ...state, lifePlan: { ...p, reviews: rest } };
}
