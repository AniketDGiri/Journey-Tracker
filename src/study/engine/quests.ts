import type { ActivityEvent, AppState, DayKey, Domain, QuestDays } from '../domain/types';
import { DEFAULT_QUEST_DAYS } from '../domain/defaults';
import { addDays, diffDays, endOfMonth, startOfMonth, startOfWeek, weekday } from '../lib/date';
import { NOTES_MIN, WATCH_MIN } from '../domain/coursePlan';
import { grantedFor } from './progression';
import { evaluateGoals } from './plan';
import { JAVA_TRACK } from '../domain/catalog';
import { javaShown } from '../domain/tracks';
import { isLearned } from './revision';
import { answeredQuestions, questionsRevisedOn } from './questions';
import { revisionToday } from './retention';
import { revisionTally } from './revisionCalendar';
import type { TopicStats } from './mastery';
import { MASTERED_TOPIC, UNLOCK_THRESHOLD } from './mastery';

/**
 * Quests are derived from logged activity — never from a checkbox. A quest
 * becomes claimable once the underlying work is recorded; claiming is one click.
 */

export type QuestAction =
  | { type: 'log'; domain: Domain }
  | { type: 'revise' }
  | { type: 'navigate'; to: string };

export interface Quest {
  id: string;
  /** XP ledger ref — unique per period. */
  ref: string;
  cadence: 'daily' | 'weekly' | 'monthly' | 'mission';
  domain?: Domain;
  title: string;
  detail: string;
  progress: number;
  target: number;
  complete: boolean;
  claimed: boolean;
  reward: number;
  action?: QuestAction;
  /** Optional extra: claimable for XP, but never needed to finish the day and never penalised. */
  bonus?: boolean;
  /** Daily quests: the work actually logged, uncapped (`progress` stops at the target). */
  achieved?: number;
}

/** The quests that count toward finishing a day, week or month (bonus quests excluded). */
export const requiredOf = (qs: Quest[]) => qs.filter((q) => !q.bonus);

const PRACTICE_TYPES = new Set(['solve', 'learn', 'progress', 'attempt', 'session']);

function distinct(evs: ActivityEvent[], key: (e: ActivityEvent) => string | undefined): number {
  return new Set(evs.map((e) => key(e) ?? e.id)).size;
}

/**
 * The quests set for `day`. From `planOnlySince` on, that is only what Week Plan holds
 * for the day: one quest per planned item, plus its planned revisions. Before it, the
 * weekly rhythm's track quests (narrowed by any hand-picked questPlan) — history stays as it was.
 */
export function dailyQuests(state: AppState, day: DayKey): Quest[] {
  const all = availableDailyQuests(state, day);
  const plan = state.questPlan?.[day];
  return plan ? all.filter((q) => isPlannedQuest(q) || plan.includes(q.id)) : all;
}

/** Quest ids for planned items are `plan:<goal id>`. */
export const PLANNED_PREFIX = 'plan:';
export const isPlannedQuest = (q: Pick<Quest, 'id'>) => q.id.startsWith(PLANNED_PREFIX);

/** Whether `day`'s daily quests come only from Week Plan (no automatic track quests). */
export const planOnly = (state: AppState, day: DayKey): boolean => !!state.planOnlySince && day >= state.planOnlySince;

/** Whether plan-driven quests apply to a period starting `start` (never before they existed). */
const planQuestsOn = (state: AppState, start: DayKey, startOf: (d: DayKey) => DayKey) => !state.planQuestsSince || start >= startOf(state.planQuestsSince);

/** Plan-only periods size the DSA targets from the DSA problems planned in them (Java concepts excluded). */
function plannedDsa(state: AppState, from: DayKey, to: DayKey, asOf: DayKey): number {
  const java = new Set(state.topics.filter((x) => x.track === JAVA_TRACK).map((x) => x.id));
  return evaluateGoals(state, asOf).filter((v) => v.item?.domain === 'dsa' && !java.has(v.item.topicId) && v.windowStart >= from && v.windowEnd <= to).length;
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export type StudyTrack = keyof QuestDays;

export const STUDY_TRACKS: { id: StudyTrack; quest: string; label: string }[] = [
  { id: 'hld', quest: 'daily-hld', label: 'HLD' },
  { id: 'lld', quest: 'daily-lld', label: 'LLD' },
  { id: 'dsa', quest: 'daily-dsa', label: 'DSA' },
  { id: 'java', quest: 'daily-java', label: 'Java' },
];

/** Whether `track`'s daily quest was set on `day` by the weekly rhythm. Never on a plan-only day. */
export const scheduledOn = (state: AppState, track: StudyTrack, day: DayKey): boolean =>
  !planOnly(state, day) && (state.settings.questDays ?? DEFAULT_QUEST_DAYS)[track].includes(weekday(day));

/** How many days in [from, to] the track is scheduled. */
export function scheduledDays(state: AppState, track: StudyTrack, from: DayKey, to: DayKey): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (scheduledOn(state, track, d)) n++;
  return n;
}

/** The tracks whose quests are set on `day`, in display order. */
export const focusOf = (state: AppState, day: DayKey): StudyTrack[] =>
  STUDY_TRACKS.filter((t) => scheduledOn(state, t.id, day) && (t.id !== 'java' || javaShown(state))).map((t) => t.id);

/**
 * Study work logged on `day` per track, counted the way the quests count it.
 * Measured on every day — a day a track isn't scheduled still pays down its backlog.
 */
export function questWork(state: AppState, day: DayKey): Record<StudyTrack, number> {
  const todays = state.activity.filter((a) => a.date === day);
  const javaTopics = new Set(state.topics.filter((x) => x.track === JAVA_TRACK).map((x) => x.id));
  const items = (pred: (a: ActivityEvent) => boolean) => distinct(todays.filter(pred), (e) => e.itemId);
  return {
    dsa: items((a) => a.domain === 'dsa' && a.type === 'solve'),
    java: items((a) => !!a.topicId && javaTopics.has(a.topicId) && PRACTICE_TYPES.has(a.type)),
    hld: items((a) => a.domain === 'hld' && PRACTICE_TYPES.has(a.type)),
    lld: items((a) => a.domain === 'lld' && PRACTICE_TYPES.has(a.type)),
  };
}

/** Every daily quest that could be set for `day`, chosen or not. Tracks not scheduled for the day are left out. */
export function availableDailyQuests(state: AppState, today: DayKey): Quest[] {
  const t = state.settings.targets;
  const xp = state.settings.xp;
  const todays = state.activity.filter((a) => a.date === today);
  const work = questWork(state, today);
  const on = (track: StudyTrack) => scheduledOn(state, track, today);
  const mk = (q: Omit<Quest, 'ref' | 'claimed' | 'complete' | 'cadence' | 'reward'>): Quest => {
    const ref = `${q.id}:${today}`;
    return {
      ...q,
      ref,
      cadence: 'daily',
      reward: xp.dailyQuest,
      complete: q.progress >= q.target,
      claimed: grantedFor(state, 'quest', ref) > 0,
      progress: Math.min(q.progress, q.target),
      achieved: q.progress,
    };
  };

  const quests: Quest[] = [];
  if (t.hldPerDay > 0 && on('hld')) {
    quests.push(
      mk({
        id: 'daily-hld',
        domain: 'hld',
        title: t.hldPerDay > 1 ? `Advance ${t.hldPerDay} system design concepts or exercises` : 'Advance one system design concept or exercise',
        detail: 'Learn a concept or move a design through its rubric.',
        progress: work.hld,
        target: t.hldPerDay,
        action: { type: 'log', domain: 'hld' },
      }),
    );
  }
  if (t.lldPerDay > 0 && on('lld')) {
    quests.push(
      mk({
        id: 'daily-lld',
        domain: 'lld',
        title: t.lldPerDay > 1 ? `Implement or study ${t.lldPerDay} LLD items` : 'Implement or study one LLD item',
        detail: 'A pattern, a principle, or a machine-coding step.',
        progress: work.lld,
        target: t.lldPerDay,
        action: { type: 'log', domain: 'lld' },
      }),
    );
  }
  if (t.dsaPerDay > 0 && on('dsa')) {
    quests.push(
      mk({
        id: 'daily-dsa',
        domain: 'dsa',
        title: `Solve ${t.dsaPerDay} DSA problem${t.dsaPerDay > 1 ? 's' : ''}`,
        detail: 'Independent or with hints — log the outcome honestly.',
        progress: work.dsa,
        target: t.dsaPerDay,
        action: { type: 'log', domain: 'dsa' },
      }),
    );
  }
  if ((t.javaPerDay ?? 0) > 0 && on('java') && javaShown(state) && state.topics.some((x) => x.track === JAVA_TRACK)) {
    quests.push(
      mk({
        id: 'daily-java',
        domain: 'dsa',
        title: `Study ${t.javaPerDay} Java concept${t.javaPerDay > 1 ? 's' : ''}`,
        detail: 'Learn it, write a small program with it, log the outcome.',
        progress: work.java,
        target: t.javaPerDay,
        action: { type: 'navigate', to: 'dsa' },
      }),
    );
  }
  const reviewedToday = distinct(
    todays.filter((a) => a.type === 'review' && a.itemId), // question revisions are counted below
    (e) => e.itemId,
  );
  const planned = state.settings.revisionMode !== 'auto';
  // Planned mode: only what you planned for this very day; nothing is asked of other days.
  const dueOn = (next?: DayKey) => !!next && (planned ? next === today : diffDays(next, today) >= 0);
  // Answered questions are revised alongside items.
  const questionsRevised = questionsRevisedOn(state, today);
  const dueIn = new Map<Domain, number>();
  const dues = [
    ...state.items.filter((it) => isLearned(it) && dueOn(it.review.nextReviewAt)).map((it) => it.domain),
    ...answeredQuestions(state).filter((e) => e.review.lastReviewedAt !== today && dueOn(e.review.nextReviewAt)).map((e) => e.q.domain),
  ];
  for (const d of dues) dueIn.set(d, (dueIn.get(d) ?? 0) + 1);
  // Never more than the Today list asks for: past the day's limit (or when older ones came first) the rest can wait.
  const stillDue = [...dueIn].reduce((n, [d, count]) => n + (d === 'lld' ? count : Math.min(count, revisionToday(state, today, d).todo.filter((e) => !e.fresh).length)), 0);
  const revDone = reviewedToday + questionsRevised;
  const revTarget = planned ? stillDue + revDone : Math.min(t.reviewsPerDay, stillDue + revDone);
  if (revTarget > 0) {
    quests.push(
      mk({
        id: 'daily-revise',
        title: planned ? `Clear ${revTarget} revision${revTarget > 1 ? 's' : ''} due` : `Clear ${revTarget} revision${revTarget > 1 ? 's' : ''}`,
        detail: planned ? 'Planned by you, or set by the revision ladder. Recall first, then check your notes.' : 'Recall first, then check your notes.',
        progress: revDone,
        target: revTarget,
        action: { type: 'revise' },
      }),
    );
  }
  // Each item planned for this very day (Week Plan) is its own quest: done when its work is logged by the end of the day.
  if (planQuestsOn(state, today, (d) => d)) {
    for (const v of evaluateGoals(state, today)) {
      if (!v.domain || v.goal.period !== 'day' || v.goal.start !== today) continue;
      if (v.question) {
        quests.push(
          mk({
            id: `${PLANNED_PREFIX}${v.goal.id}`,
            domain: v.domain,
            title: `Answer: ${v.title}`,
            detail: 'A planned question — mark it answered once you can explain it.',
            progress: v.completedOn && v.completedOn <= today ? 1 : 0,
            target: 1,
            action: { type: 'navigate', to: v.domain },
          }),
        );
        continue;
      }
      if (!v.item) continue;
      if (v.lesson) {
        // Watching and notes count one each, by the end of the day.
        const by = (d?: DayKey) => (d && d <= today ? 1 : 0);
        const done = v.completedOn && v.completedOn <= today;
        quests.push(
          mk({
            id: `${PLANNED_PREFIX}${v.goal.id}`,
            domain: v.item.domain,
            title: v.title,
            detail: `Lecture: ${WATCH_MIN} min watching, then ${NOTES_MIN} min of notes.`,
            progress: done ? 2 : by(v.lesson.watchBy) + by(v.lesson.notesBy),
            target: 2,
            action: { type: 'navigate', to: 'course' },
          }),
        );
        continue;
      }
      quests.push(
        mk({
          id: `${PLANNED_PREFIX}${v.goal.id}`,
          domain: v.item.domain,
          title: v.parent ? `${v.title} · ${v.parent}` : v.title,
          detail: v.subItem ? 'A planned step — tick it when it’s done.' : 'Planned in Week Plan. Mark it done, or log the work.',
          progress: v.completedOn && v.completedOn <= today ? 1 : 0,
          target: 1,
          action: v.subItem ? { type: 'navigate', to: v.item.domain } : { type: 'log', domain: v.item.domain },
        }),
      );
    }
  }
  return quests;
}

export function weeklyChallenges(state: AppState, today: DayKey): Quest[] {
  const ws = startOfWeek(today);
  const weekRevisions = revisionTally(state, ws, addDays(ws, 6), today);
  const we = addDays(ws, 6);
  const inWeek = state.activity.filter((a) => diffDays(ws, a.date) >= 0 && diffDays(a.date, we) >= 0);
  const itemById = new Map(state.items.map((i) => [i.id, i]));
  const reward = state.settings.xp.weeklyChallenge;
  const mk = (q: Omit<Quest, 'ref' | 'claimed' | 'complete' | 'cadence' | 'reward'>): Quest => {
    const ref = `${q.id}:${ws}`;
    return {
      ...q,
      ref,
      cadence: 'weekly',
      reward,
      complete: q.progress >= q.target,
      claimed: grantedFor(state, 'weekly', ref) > 0,
      progress: Math.min(q.progress, q.target),
    };
  };
  // Half of the week's DSA quota, 1 to 4: the rhythm's quota on older days, the DSA problems planned on plan-only ones.
  const dsaWeek = state.settings.targets.dsaPerDay * scheduledDays(state, 'dsa', ws, we) + (planOnly(state, we) ? plannedDsa(state, ws, we, today) : 0);
  const hardTarget = Math.min(4, Math.max(1, Math.round(dsaWeek / 2)));
  // Everything planned inside this week (day and week goals), from Week Plan.
  const plannedWeek = planQuestsOn(state, ws, startOfWeek) ? evaluateGoals(state, today).filter((v) => v.domain && v.windowStart >= ws && v.windowEnd <= we) : [];
  const lectures = plannedWeek.filter((v) => v.lesson);
  // Hand-planned revisions happen on fewer days than ladder-driven ones.
  const recallTarget = state.settings.revisionMode === 'auto' ? 15 : 10;
  return [
    mk({
      id: 'weekly-hard',
      domain: 'dsa',
      title: `Solve ${hardTarget} medium/hard problem${hardTarget > 1 ? 's' : ''} independently`,
      detail: 'No hints. Proves pattern recognition under pressure.',
      progress: distinct(
        inWeek.filter(
          (a) => a.type === 'solve' && a.domain === 'dsa' && a.status === 'independent' && a.difficulty !== 'easy',
        ),
        (e) => e.itemId,
      ),
      target: hardTarget,
      action: { type: 'log', domain: 'dsa' },
    }),
    mk({
      id: 'weekly-design',
      title: 'Complete one design or machine-coding exercise',
      detail: 'HLD design or LLD implementation, rubric filled.',
      progress: distinct(
        inWeek.filter((a) => {
          const k = a.itemId ? itemById.get(a.itemId)?.kind : undefined;
          return a.type === 'solve' && (k === 'design' || k === 'machine-coding');
        }),
        (e) => e.itemId,
      ),
      target: 1,
      action: { type: 'navigate', to: 'hld' },
    }),
    // This week's revisions (planned, or set by the ladder). A bonus: the daily quests already ask for each day's.
    ...(weekRevisions.total
      ? [
          mk({
            id: 'weekly-revisions',
            title: `Clear this week's ${plural(weekRevisions.total, 'revision')}`,
            detail: 'Every revision due Monday to Sunday. See them by day below.',
            progress: weekRevisions.done,
            target: weekRevisions.total,
            action: { type: 'revise' },
            bonus: true,
          }),
        ]
      : []),
    // This week's planned lectures. A bonus too: each is already a daily quest and part of the planned goals.
    ...(lectures.length
      ? [
          mk({
            id: 'weekly-lectures',
            domain: 'hld',
            title: `Study your ${plural(lectures.length, 'planned lecture day')}`,
            detail: `${WATCH_MIN} min watching and ${NOTES_MIN} min of notes each. See them by day below.`,
            progress: lectures.filter((v) => v.completedOn && v.completedOn <= we).length,
            target: lectures.length,
            action: { type: 'navigate', to: 'course' },
            bonus: true,
          }),
        ]
      : []),
    mk({
      id: 'weekly-recall',
      title: `Land ${recallTarget} successful recalls`,
      detail: 'Spaced repetition is where knowledge sticks.',
      progress: inWeek.filter((a) => a.type === 'review' && a.quality === 'success').length,
      target: recallTarget,
      action: { type: 'revise' },
    }),
    mk({
      id: 'weekly-days',
      title: 'Study on 5 different days',
      detail: 'Consistency beats intensity. Rest days are fine.',
      progress: new Set(inWeek.map((a) => a.date)).size,
      target: 5,
    }),
    ...(plannedWeek.length
      ? [
          mk({
            id: 'weekly-plan',
            title: `Achieve the ${plural(plannedWeek.length, 'goal')} you planned this week`,
            detail: 'Day and week goals from your Week Plan.',
            progress: plannedWeek.filter((v) => v.completedOn && v.completedOn <= we).length,
            target: plannedWeek.length,
            action: { type: 'navigate', to: 'plan' },
          }),
        ]
      : []),
  ];
}

/** Month-long challenges, sized from the daily targets so they stretch without being out of reach. */
export function monthlyChallenges(state: AppState, today: DayKey): Quest[] {
  const ms = startOfMonth(today);
  const monthRevisions = revisionTally(state, ms, endOfMonth(today), today);
  const me = endOfMonth(today);
  const inMonth = state.activity.filter((a) => a.date >= ms && a.date <= me);
  const itemById = new Map(state.items.map((i) => [i.id, i]));
  const t = state.settings.targets;
  const reward = state.settings.xp.monthlyChallenge;
  const mk = (q: Omit<Quest, 'ref' | 'claimed' | 'complete' | 'cadence' | 'reward'>): Quest => {
    const ref = `${q.id}:${ms}`;
    return {
      ...q,
      ref,
      cadence: 'monthly',
      reward,
      complete: q.progress >= q.target,
      claimed: grantedFor(state, 'monthly', ref) > 0,
      progress: Math.min(q.progress, q.target),
    };
  };
  // Three quarters of the rhythm's DSA quota on older days (room for an off weekend), plus every DSA problem planned on plan-only days.
  const fromPlan = planOnly(state, me);
  const dsaTarget = Math.max(fromPlan ? 1 : 5, Math.round(t.dsaPerDay * scheduledDays(state, 'dsa', ms, me) * 0.75) + (fromPlan ? plannedDsa(state, ms, me, today) : 0));
  const hoursTarget = Math.max(10, Math.round((t.minutesPerDay * 20) / 60));
  const minutes = state.sessions.filter((s) => s.date >= ms && s.date <= me).reduce((n, s) => n + s.durationMin, 0);
  const goals = evaluateGoals(state, today);
  // From Week Plan: the goals planned inside this month set the target. Without a plan, the old open-ended target.
  const plannedMonth = planQuestsOn(state, ms, startOfMonth) ? goals.filter((v) => v.domain && v.windowStart >= ms && v.windowEnd <= me) : [];
  const goalsDone = plannedMonth.length
    ? plannedMonth.filter((v) => v.completedOn && v.completedOn <= me).length
    : goals.filter((g) => g.status === 'done' && g.completedOn && g.completedOn >= ms && g.completedOn <= me).length;
  return [
    mk({
      id: 'monthly-dsa',
      domain: 'dsa',
      title: `Solve ${dsaTarget} DSA problems`,
      detail: 'Distinct problems, independent or with hints.',
      progress: distinct(inMonth.filter((a) => a.domain === 'dsa' && a.type === 'solve'), (e) => e.itemId),
      target: dsaTarget,
      action: { type: 'log', domain: 'dsa' },
    }),
    mk({
      id: 'monthly-design',
      title: 'Complete 3 design or machine-coding exercises',
      detail: 'Rubric-backed HLD designs or LLD builds.',
      progress: distinct(
        inMonth.filter((a) => {
          const k = a.itemId ? itemById.get(a.itemId)?.kind : undefined;
          return a.type === 'solve' && (k === 'design' || k === 'machine-coding');
        }),
        (e) => e.itemId,
      ),
      target: 3,
      action: { type: 'navigate', to: 'hld' },
    }),
    ...(monthRevisions.total
      ? [
          mk({
            id: 'monthly-revisions',
            title: `Clear this month's ${plural(monthRevisions.total, 'revision')}`,
            detail: 'Every revision due this month. See them by day below.',
            progress: monthRevisions.done,
            target: monthRevisions.total,
            action: { type: 'revise' },
            bonus: true,
          }),
        ]
      : []),
    mk({
      id: 'monthly-recall',
      title: 'Land 40 successful recalls',
      detail: 'A month of spaced repetition.',
      progress: inMonth.filter((a) => a.type === 'review' && a.quality === 'success').length,
      target: 40,
      action: { type: 'revise' },
    }),
    mk({
      id: 'monthly-days',
      title: 'Study on 20 different days',
      detail: 'Rest days are fine. Most days is the goal.',
      progress: new Set(inMonth.map((a) => a.date)).size,
      target: 20,
    }),
    mk({
      id: 'monthly-hours',
      title: `Log ${hoursTarget} hours of focused study`,
      detail: 'Timed or manually logged study sessions.',
      progress: Math.floor(minutes / 60),
      target: hoursTarget,
      action: { type: 'navigate', to: 'sessions' },
    }),
    mk({
      id: 'monthly-plan',
      title: plannedMonth.length ? `Achieve the ${plural(plannedMonth.length, 'goal')} you planned this month` : 'Achieve 10 planned goals',
      detail: plannedMonth.length ? 'Day, week and month goals from your Week Plan.' : 'Plan items for a day, week or month in Week Plan — then do them.',
      progress: goalsDone,
      target: plannedMonth.length || 10,
      action: { type: 'navigate', to: 'plan' },
    }),
  ];
}

/** Topic milestones: prove (unlock threshold) and master. */
export function missions(state: AppState, stats: Map<string, TopicStats>): Quest[] {
  const out: Quest[] = [];
  const base = state.settings.xp.mission;
  const dependents = (id: string) => state.topics.filter((t) => t.prerequisites.includes(id)).map((t) => t.name);
  for (const s of stats.values()) {
    const unlockRef = `prove:${s.topic.id}`;
    const masterRef = `master:${s.topic.id}`;
    const proveClaimed = grantedFor(state, 'mission', unlockRef) > 0;
    const masterClaimed = grantedFor(state, 'mission', masterRef) > 0;
    const deps = dependents(s.topic.id);
    if (!proveClaimed && (s.started > 0 || s.mastery >= UNLOCK_THRESHOLD)) {
      out.push({
        id: unlockRef,
        ref: unlockRef,
        cadence: 'mission',
        domain: s.topic.domain,
        title: `Prove ${s.topic.name}`,
        detail: deps.length ? `Reach ${UNLOCK_THRESHOLD}% mastery · unlocks ${deps.join(', ')}` : `Reach ${UNLOCK_THRESHOLD}% mastery`,
        progress: Math.min(s.mastery, UNLOCK_THRESHOLD),
        target: UNLOCK_THRESHOLD,
        complete: s.mastery >= UNLOCK_THRESHOLD,
        claimed: false,
        reward: base,
        action: { type: 'navigate', to: s.topic.domain },
      });
    } else if (proveClaimed && !masterClaimed) {
      out.push({
        id: masterRef,
        ref: masterRef,
        cadence: 'mission',
        domain: s.topic.domain,
        title: `Master ${s.topic.name}`,
        detail: `Reach ${MASTERED_TOPIC}% — requires spaced recall, not just solves`,
        progress: Math.min(s.mastery, MASTERED_TOPIC),
        target: MASTERED_TOPIC,
        complete: s.mastery >= MASTERED_TOPIC,
        claimed: false,
        reward: base * 2,
        action: { type: 'navigate', to: s.topic.domain },
      });
    }
  }
  return out.sort((a, b) => Number(b.complete) - Number(a.complete) || b.progress / b.target - a.progress / a.target);
}
