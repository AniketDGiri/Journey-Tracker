import type { AppState, DayKey, PracticeItem } from '../domain/types';
import type { Milestone, MilestoneLink } from '../domain/lifePlan';
import { CAMPAIGN_END, CAMPAIGN_GOAL_TITLE, FINAL_XP, RETIRED_STAGES, STAGES, STAGE_XP, STAR_XP, TRACK_LABEL, courseStageLink, stageMilestoneId, type StageDef, type Track } from '../domain/campaign';
import { addDays, diffDays, endOfMonth, startOfMonth, startOfWeek } from '../lib/date';
import { courseStats } from './courseStats';
import { courseLogOf } from './lessonGoals';
import { isLearned } from './revision';
import { completedOn, type Ctx } from './actions';
import { grant, grantedFor } from './progression';
import { reverseXp } from './undo';
import { lifePlanOf } from './lifePlan';

export type StageState = 'locked' | 'available' | 'in-progress' | 'cleared';

export interface StageView {
  def: StageDef;
  state: StageState;
  /** The cards that count. */
  cards: PracticeItem[];
  /** Cards to learn to clear it. */
  need: number;
  /** Learned so far (can pass `need` on DSA). */
  learned: number;
  /** Counted from the very start of the track: lectures done in all (System Design), else `learned`. */
  reached: number;
  /** What earns each star of a System Design level, and how far it is. */
  goals?: { label: string; have: number; need: number }[];
  independent: number;
  progress: number;
  stars: 0 | 1 | 2 | 3;
  clearedOn?: DayKey;
  due: DayKey;
  /** Its milestone, when the stage stands behind one. */
  milestoneId?: string;
  /** XP it is worth now (cleared) or when cleared (not yet). */
  xp: number;
  overdue: boolean;
}

export interface TrackView {
  track: Track;
  stages: StageView[];
  cleared: number;
  need: number;
  /** Learned toward the stages (each stage counts up to its need). */
  done: number;
  progress: number;
  /** The stage to push next: in progress or available, fewest cards left. */
  next?: StageView;
}

const DAY_ZERO = '0000-00-00';

/** Has it passed its day-7 revision (three good recalls on the ladder)? */
const revised = (i: PracticeItem) => i.review.successCount >= 3 || i.review.stage >= 3;

function cardsOf(state: AppState, def: StageDef): PracticeItem[] {
  if (def.itemIds) return def.itemIds.map((id) => state.items.find((i) => i.id === id)).filter((i): i is PracticeItem => !!i);
  const topics = new Set(def.topicIds);
  return state.items.filter((i) => topics.has(i.topicId));
}

/** The default due date: stages spread over 2027 by how much work each is, ending with the final one. */
function defaultDues(defs: StageDef[], needs: number[]): DayKey[] {
  const total = needs.reduce((a, b) => a + b, 0) || 1;
  let sum = 0;
  return defs.map((d, n) => {
    if (d.final) return CAMPAIGN_END;
    sum += needs[n];
    const month = Math.min(12, Math.max(1, Math.ceil((sum / total) * 12)));
    return endOfMonth(`2027-${String(month).padStart(2, '0')}-01`);
  });
}

const prereqsOf = (def: StageDef, defs: StageDef[]): string[] => {
  const n = defs.indexOf(def);
  return n > 0 ? [defs[n - 1].id] : [];
};

/**
 * System Design: a level a cycle's worth of lectures, counted over the whole course so they can be taken in any
 * order. Its cards are the lectures that filled it, in the order you finished them.
 */
function courseTrack(state: AppState): TrackView {
  const milestones = new Map((state.lifePlan?.milestones ?? []).map((m) => [m.id, m]));
  const c = courseStats(state);
  let before = 0;
  let open = false;
  const stages = STAGES.hld.map((def): StageView => {
    const m = milestones.get(stageMilestoneId(def.id));
    const days = def.mocks ? c.mocks.filter((x) => x.score >= def.mocks!.min).map((x) => x.date) : c.lectures.slice(before, def.level!.lectures).map((l) => l.on);
    const need = def.mocks ? def.mocks.count : def.level!.lectures - before;
    const cards = def.level ? c.lectures.slice(before, def.level.lectures).map((l) => l.card) : [];
    const learned = days.length;
    const cleared = learned >= need;
    const goals = def.level && [
      { label: 'Lectures done', have: Math.min(c.lectures.length, def.level.lectures), need: def.level.lectures },
      { label: 'Designs scored 3 or more', have: Math.min(c.designsAt3, def.level.designs), need: def.level.designs },
      { label: 'Lectures remembered at day 30', have: Math.min(c.remembered30, def.level.lectures), need: def.level.lectures },
    ];
    const stars: StageView['stars'] = !cleared ? 0 : !goals ? 3 : goals[1].have < goals[1].need ? 1 : goals[2].have < goals[2].need ? 2 : 3;
    // One level at a time: the ones after it wait. Mocks can be done any time.
    const locked = !cleared && !def.mocks && open;
    if (!cleared && !def.mocks) open = true;
    if (def.level) before = def.level.lectures;
    return {
      def,
      state: cleared ? 'cleared' : locked ? 'locked' : learned > 0 ? 'in-progress' : 'available',
      cards,
      need,
      learned,
      reached: def.level ? c.lectures.length : learned,
      ...(goals ? { goals } : {}),
      independent: learned,
      progress: Math.min(1, learned / need),
      stars,
      ...(cleared && days[need - 1] ? { clearedOn: days[need - 1] } : {}),
      due: m?.due ?? (def.level ?? def.mocks)!.due,
      ...(m ? { milestoneId: m.id } : {}),
      xp: stageXp(def, cleared ? stars : 3),
      // Lectures go at your own pace: a level is never shown as late.
      overdue: false,
    };
  });
  const levels = stages.filter((s) => s.def.level);
  const need = before;
  const done = Math.min(c.lectures.length, need);
  const next = levels.find((s) => s.state !== 'cleared') ?? stages.find((s) => s.state !== 'cleared');
  return { track: 'hld', stages, cleared: stages.filter((s) => s.state === 'cleared').length, need, done, progress: done / need, ...(next ? { next } : {}) };
}

/** Is a stage cleared, and with how many stars, from its cards. */
function cardStage(state: AppState, def: StageDef) {
  const cards = cardsOf(state, def);
  const learnedCards = cards.filter(isLearned);
  const need = def.quota ? Math.min(def.quota, cards.length || def.quota) : Math.max(1, cards.length);
  const independentCards = learnedCards.filter((i) => i.status === 'independent');
  const cleared = cards.length > 0 && learnedCards.length >= need;
  const stars: StageView['stars'] = !cleared ? 0 : independentCards.filter(revised).length >= need ? 3 : independentCards.length >= Math.ceil(need / 2) ? 2 : 1;
  return { def, cards, learnedCards, need, independentCards, cleared, stars };
}

/** How far each stage of a track is, from the cards (nothing is stored). */
export function trackView(state: AppState, track: Track, today: DayKey): TrackView {
  if (track === 'hld') return courseTrack(state);
  const defs = STAGES[track];
  const milestones = new Map((state.lifePlan?.milestones ?? []).map((m) => [m.id, m]));
  const base = defs.map((def) => cardStage(state, def));
  const dues = defaultDues(
    defs,
    base.map((b) => b.need),
  );
  const views: StageView[] = base.map(({ def, cards, learnedCards, need, independentCards, cleared, stars }, n) => {
    const learned = learnedCards.length;
    const days = learnedCards.map((i) => completedOn(state, i) ?? DAY_ZERO).sort();
    const clearedOn = cleared ? days[need - 1] : undefined;
    const m = milestones.get(stageMilestoneId(def.id));
    const due = m?.due ?? dues[n];
    return {
      def,
      state: cleared ? 'cleared' : learned > 0 || cards.some((i) => i.status !== 'not-started') ? 'in-progress' : 'available',
      cards,
      need,
      learned,
      reached: learned,
      independent: independentCards.length,
      progress: Math.min(1, learned / need),
      stars,
      ...(clearedOn && clearedOn !== DAY_ZERO ? { clearedOn } : {}),
      due,
      ...(m ? { milestoneId: m.id } : {}),
      xp: stageXp(def, cleared ? stars : 3),
      overdue: !cleared && due < today,
    };
  });
  // A stage is locked (only a suggestion: you can still study it) until what comes before it is 40% done.
  const byId = new Map(views.map((v) => [v.def.id, v]));
  for (const v of views) {
    if (v.state !== 'available') continue;
    const before = prereqsOf(v.def, defs).map((id) => byId.get(id)!);
    if (before.some((b) => b && b.state !== 'cleared' && b.progress < 0.4)) v.state = 'locked';
  }
  const need = views.reduce((a, v) => a + v.need, 0);
  const done = views.reduce((a, v) => a + Math.min(v.learned, v.need), 0);
  const open = views.filter((v) => v.state === 'in-progress' || v.state === 'available');
  // Stages you have started come first; then the one with fewest cards left.
  const started = (v: StageView) => (v.state === 'in-progress' ? 0 : 1);
  const next = [...open].sort((a, b) => started(a) - started(b) || a.need - a.learned - (b.need - b.learned) || views.indexOf(a) - views.indexOf(b))[0];
  return { track, stages: views, cleared: views.filter((v) => v.state === 'cleared').length, need, done, progress: need ? done / need : 0, ...(next ? { next } : {}) };
}

export const stageXp = (def: StageDef, stars: number) => (stars ? STAGE_XP + STAR_XP * (stars - 1) + (def.final ? FINAL_XP : 0) : 0);

// ── Pace and history ────────────────────────────────────────────────────

/** Cards of a track learned, by day (the day each was completed). */
export function learnedDays(state: AppState, track: Track): DayKey[] {
  if (track === 'hld') return courseStats(state).lectures.map((l) => l.on);
  const ids = new Set(STAGES[track].flatMap((d) => cardsOf(state, d).map((i) => i.id)));
  return state.items
    .filter((i) => ids.has(i.id) && isLearned(i))
    .map((i) => completedOn(state, i))
    .filter((d): d is DayKey => !!d)
    .sort();
}

export type Pace = 'ahead' | 'on-track' | 'behind' | 'done';

export interface PaceView {
  pace: Pace;
  /** Cards a week needed from now to finish by the end. */
  needPerWeek: number;
  /** Cards a week over the last 4 weeks. */
  recentPerWeek: number;
  remaining: number;
  /** When you finish at the recent pace (none if you haven't learned any lately). */
  finish?: DayKey;
  weeksLeft: number;
}

export function paceOf(state: AppState, t: TrackView, today: DayKey): PaceView {
  const remaining = t.need - t.done;
  const weeksLeft = Math.max(1, diffDays(today, CAMPAIGN_END) / 7);
  const since = addDays(startOfWeek(today), -28);
  const recent = learnedDays(state, t.track).filter((d) => d >= since).length;
  const recentPerWeek = recent / 4;
  const needPerWeek = remaining / weeksLeft;
  const pace: Pace = remaining <= 0 ? 'done' : recentPerWeek >= needPerWeek * 1.1 ? 'ahead' : recentPerWeek >= needPerWeek * 0.9 ? 'on-track' : 'behind';
  const finish = remaining <= 0 ? today : recentPerWeek > 0 ? addDays(today, Math.ceil((remaining / recentPerWeek) * 7)) : undefined;
  return { pace, needPerWeek, recentPerWeek, remaining, ...(finish ? { finish } : {}), weeksLeft: Math.round(weeksLeft) };
}

export type Span = 'week' | 'month' | 'year';

export interface Bucket {
  start: DayKey;
  end: DayKey;
  label: string;
  learned: number;
  steps: number;
  revisions: number;
  /** Cumulative cards learned by its end (Year: actual line). */
  total: number;
  /** Cumulative cards planned by its end, from the stages' due dates (Year: plan line). */
  planned: number;
  current: boolean;
  future: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Week: the last 8 weeks. Month: the last 6 months. Year: every month from the first study to the end of 2027. */
export function buckets(state: AppState, t: TrackView, span: Span, today: DayKey): Bucket[] {
  const learned = learnedDays(state, t.track);
  const ids = new Set(t.stages.flatMap((s) => s.cards.map((i) => i.id)));
  // Steps: checklist steps ticked, or for System Design each stretch of watching or notes.
  const steps = t.track === 'hld' ? Object.values(courseLogOf(state).progress).flatMap((l) => l.map((e) => e.date)) : state.items.filter((i) => ids.has(i.id)).flatMap((i) => (i.subItems ?? []).filter((s) => s.done && s.doneAt).map((s) => s.doneAt!));
  const revisions = state.activity.filter((a) => a.type === 'review' && a.itemId && ids.has(a.itemId)).map((a) => a.date);
  const ranges: { start: DayKey; end: DayKey; label: string }[] = [];
  if (span === 'week') {
    const w = startOfWeek(today);
    for (let n = 7; n >= 0; n--) {
      const start = addDays(w, -7 * n);
      ranges.push({ start, end: addDays(start, 6), label: n === 0 ? 'This wk' : `${MONTHS[+start.slice(5, 7) - 1]} ${+start.slice(8)}` });
    }
  } else {
    const first = span === 'month' ? startOfMonth(addDays(startOfMonth(today), -150)) : startOfMonth([...learned, ...steps, today].sort()[0]);
    const last = span === 'month' ? startOfMonth(today) : startOfMonth(CAMPAIGN_END);
    for (let m = first; m <= last; m = startOfMonth(addDays(endOfMonth(m), 1))) {
      ranges.push({ start: m, end: endOfMonth(m), label: `${MONTHS[+m.slice(5, 7) - 1]}${m.slice(5, 7) === '01' || m === first ? ` ${m.slice(2, 4)}` : ''}` });
    }
  }
  const count = (days: DayKey[], a: DayKey, b: DayKey) => days.filter((d) => d >= a && d <= b).length;
  const plannedBy = (day: DayKey) => t.stages.filter((s) => s.due <= day && !s.def.mocks).reduce((a, s) => a + s.need, 0);
  return ranges.map((r) => ({
    ...r,
    learned: count(learned, r.start, r.end),
    steps: count(steps, r.start, r.end),
    revisions: count(revisions, r.start, r.end),
    total: learned.filter((d) => d <= r.end).length,
    planned: plannedBy(r.end),
    current: r.start <= today && today <= r.end,
    future: r.start > today,
  }));
}

/** Weeks in a row (ending this week, or last week if this one isn't met yet) with at least `target` cards learned. */
export function weekStreak(state: AppState, track: Track, target: number, today: DayKey): { streak: number; last4: boolean[] } {
  const days = learnedDays(state, track);
  const w = startOfWeek(today);
  const met = (start: DayKey) => days.filter((d) => d >= start && d <= addDays(start, 6)).length >= Math.max(1, Math.ceil(target));
  const last4 = [3, 2, 1, 0].map((n) => met(addDays(w, -7 * n)));
  let streak = met(w) ? 1 : 0;
  for (let n = 1; n < 104 && met(addDays(w, -7 * n)); n++) streak++;
  return { streak, last4 };
}

/** Cleared stages of both tracks, newest first. */
export function clearedHistory(views: TrackView[]): StageView[] {
  return views
    .flatMap((t) => t.stages.filter((s) => s.state === 'cleared'))
    .sort((a, b) => (b.clearedOn ?? '').localeCompare(a.clearedOn ?? ''));
}

// ── XP ──────────────────────────────────────────────────────────────────

const xpRef = (stageId: string) => `campaign:${stageId}`;

/**
 * Stage XP follows the stage: granted when it clears, topped up for each star, and taken back (in full or
 * down to its stars) when it no longer earns it, e.g. a status set back or an undone completion. Returns the
 * stages newly cleared, for the celebration.
 */
export function syncCampaign(state: AppState, ctx: Ctx): { state: AppState; cleared: string[] } {
  let next = state;
  const cleared: string[] = [];
  for (const track of ['hld', 'dsa'] as const) {
    for (const s of trackView(state, track, ctx.today).stages) {
      const ref = xpRef(s.def.id);
      const have = grantedFor(next, 'mission', ref);
      const want = s.state === 'cleared' ? stageXp(s.def, s.stars) : 0;
      if (want > have) {
        next = grant(next, { type: 'mission', ref, target: want, reason: `${have ? 'Stage star' : 'Stage cleared'} · ${TRACK_LABEL[track]} · ${s.def.name}`, domain: track }, ctx.today, ctx.now).state;
        if (!have) cleared.push(`Stage cleared · ${s.def.name}${'★'.repeat(s.stars)}`);
      } else if (want < have) {
        next = reverseXp(next, 'mission', ref, `Stage ${want ? 'star' : 'clear'} taken back · ${s.def.name}`, ctx, want);
      }
    }
  }
  // Stages System Design had before: what they earned stays, unless the work behind it is undone.
  for (const def of RETIRED_STAGES) {
    const have = grantedFor(next, 'mission', xpRef(def.id));
    if (have <= 0) continue;
    const s = cardStage(state, def);
    const want = s.cleared ? stageXp(def, s.stars) : 0;
    if (want < have) next = reverseXp(next, 'mission', xpRef(def.id), `Stage ${want ? 'star' : 'clear'} taken back · ${def.name}`, ctx, want);
  }
  return { state: next, cleared };
}

// ── Stage milestones ───────────────────────────────────────────────────

/** The interview goal the stage milestones go under. */
export const campaignGoal = (state: AppState) => lifePlanOf(state).goals.find((g) => CAMPAIGN_GOAL_TITLE.test(g.title) && g.state !== 'dropped' && g.state !== 'archived');

/** The milestone link a stage completes by. */
export function stageLink(def: StageDef): MilestoneLink {
  const level = courseStageLink(stageMilestoneId(def.id));
  if (level) return level;
  return { kind: 'count', what: 'learned', domain: 'dsa', count: def.quota ?? 1, since: '2020-01-01', topicIds: def.topicIds };
}

/** Today's System Design and DSA milestones of the goal (the ones the stages replace), and the stage milestones that would replace them. */
export interface StageMilestonePlan {
  goalId?: string;
  replace: Milestone[];
  add: Milestone[];
  /** Milestones that stay but waited on a replaced one: they wait on the stage milestone due by then instead. */
  repoint: { id: string; title: string; from: string[]; to: string[] }[];
}

export function stageMilestonePlan(state: AppState, today: DayKey): StageMilestonePlan {
  const goal = campaignGoal(state);
  if (!goal) return { replace: [], add: [], repoint: [] };
  const p = lifePlanOf(state);
  const mine = p.milestones.filter((m) => m.goalId === goal.id);
  const current = new Set([...STAGES.hld, ...STAGES.dsa].map((d) => stageMilestoneId(d.id)));
  // The hand-made System Design and DSA ones, and the stage milestones of the old roadmap phases.
  const replace = mine.filter((m) => (m.id.startsWith('ms_camp_') ? !current.has(m.id) : /^(HLD|DSA)\b/.test(m.title)));
  const have = new Set(mine.map((m) => m.id));
  const add: Milestone[] = [];
  for (const track of ['hld', 'dsa'] as const) {
    for (const s of trackView(state, track, today).stages) {
      const id = stageMilestoneId(s.def.id);
      if (have.has(id)) continue;
      add.push({ id, goalId: goal.id, title: s.def.level ? `${TRACK_LABEL[track]} · ${s.def.tag} · ${s.def.name} (${s.def.level.lectures} lectures)` : `${TRACK_LABEL[track]} · ${s.def.name}`, due: s.due, dependsOn: [], link: stageLink(s.def), createdAt: new Date(`${today}T12:00:00`).toISOString() });
    }
  }
  // A replaced dependency becomes the stage milestone of the same track due on or before it (the first stage if none).
  const gone = new Map(replace.map((m) => [m.id, m]));
  const stages = [...p.milestones.filter((m) => current.has(m.id)), ...add];
  const stand = (d: Milestone) => {
    const track = /^HLD\b/.test(d.title) || d.id.startsWith('ms_camp_hld-') ? 'ms_camp_hld-' : 'ms_camp_dsa-';
    const same = stages.filter((m) => m.id.startsWith(track)).sort((a, b) => a.due.localeCompare(b.due));
    return [...same].reverse().find((m) => m.due <= d.due) ?? same[0];
  };
  const repoint: StageMilestonePlan['repoint'] = [];
  for (const m of p.milestones) {
    if (gone.has(m.id) || !m.dependsOn.some((d) => gone.has(d))) continue;
    const to = [...new Set(m.dependsOn.map((d) => (gone.has(d) ? stand(gone.get(d)!)?.id : d)).filter((x): x is string => !!x))];
    repoint.push({ id: m.id, title: m.title, from: m.dependsOn, to });
  }
  return { goalId: goal.id, replace, add, repoint };
}

/**
 * Puts the stage milestones under the interview goal in place of its System Design and DSA milestones.
 * Week priorities and planner tasks that pointed at a replaced milestone are cleared. Other milestones
 * (Low-Level Design, the mock interview) stay; one that waited on a replaced milestone waits on the stage due by then.
 */
export function applyStageMilestones(state: AppState, today: DayKey): AppState {
  const plan = stageMilestonePlan(state, today);
  if (!plan.goalId || (!plan.add.length && !plan.replace.length)) return state;
  const p = lifePlanOf(state);
  const gone = new Set(plan.replace.map((m) => m.id));
  // Stage milestones go where the first replaced one was (or at the end), so the goal reads in order.
  const at = p.milestones.findIndex((m) => gone.has(m.id));
  const milestones: Milestone[] = [];
  p.milestones.forEach((m, n) => {
    if (n === at) milestones.push(...plan.add);
    if (gone.has(m.id)) return;
    const moved = plan.repoint.find((r) => r.id === m.id);
    milestones.push(moved ? { ...m, dependsOn: moved.to } : m);
  });
  if (at === -1) milestones.push(...plan.add);
  const taskLinks = Object.fromEntries(Object.entries(p.taskLinks).filter(([, m]) => !gone.has(m)));
  const weekLinks = Object.fromEntries(Object.entries(p.weekLinks).map(([w, ids]) => [w, ids.map((id) => (gone.has(id) ? '' : id))]));
  return { ...state, lifePlan: { ...p, milestones, taskLinks, weekLinks } };
}
