import type { AppState, DayKey, Domain } from '../domain/types';
import type { MilestoneLink } from '../domain/lifePlan';
import { DOMAIN_META } from '../domain/catalog';
import { completedOn } from './actions';
import { trackView } from './campaign';
import { evaluateGoals } from './plan';
import { planMilestoneProgress } from './planMilestones';
import { isLearned } from './revision';

/**
 * Milestones linked to study work complete themselves from what the study side records: items
 * learned, Week Plan goals done, questions answered. Nothing is entered twice.
 */

export interface LinkProgress {
  /** 0–1 */
  progress: number;
  done: boolean;
  /** The day the last needed piece was done (when done). */
  doneAt?: DayKey;
  /** "12 of 20 items learned in Caching" */
  detail: string;
}

const domainLabel = (d: Domain | 'all') => (d === 'all' ? 'all subjects' : (DOMAIN_META[d]?.label ?? d));
const latest = (days: (DayKey | undefined)[]) => days.filter((d): d is DayKey => !!d).sort().pop();

export function linkProgress(state: AppState, link: MilestoneLink, today: DayKey): LinkProgress {
  switch (link.kind) {
    case 'plan':
      return planMilestoneProgress(state, link.id);
    case 'stage': {
      const s = trackView(state, 'hld', today).stages.find((x) => x.def.id === link.stageId);
      if (!s) return { progress: 0, done: false, detail: 'That level no longer exists' };
      const { level, mocks } = s.def;
      const have = Math.min(s.reached, level?.lectures ?? s.need);
      return {
        progress: level ? have / level.lectures : s.progress,
        done: s.state === 'cleared',
        ...(s.clearedOn ? { doneAt: s.clearedOn } : {}),
        detail: level ? `${have} of ${level.lectures} lectures done` : `${have} of ${s.need} mocks at ${mocks?.min} or more`,
      };
    }
    case 'topic': {
      const topic = state.topics.find((t) => t.id === link.topicId);
      const items = state.items.filter((i) => i.topicId === link.topicId);
      const learned = items.filter(isLearned);
      // A topic counts as covered at its target (or all its items, if fewer exist yet).
      const need = Math.max(1, Math.min(topic?.target || items.length, items.length || 1));
      const done = learned.length >= need && items.length > 0;
      return {
        progress: Math.min(1, learned.length / need),
        done,
        ...(done ? { doneAt: latest(learned.map((i) => completedOn(state, i))) } : {}),
        detail: topic ? `${learned.length} of ${need} items learned in ${topic.name}` : 'That topic no longer exists',
      };
    }
    case 'items': {
      const items = link.itemIds.map((id) => state.items.find((i) => i.id === id)).filter((i): i is NonNullable<typeof i> => !!i);
      const learned = items.filter(isLearned);
      const done = items.length > 0 && learned.length === items.length;
      return {
        progress: items.length ? learned.length / items.length : 0,
        done,
        ...(done ? { doneAt: latest(learned.map((i) => completedOn(state, i))) } : {}),
        detail: `${learned.length} of ${items.length} item${items.length === 1 ? '' : 's'} learned`,
      };
    }
    case 'studyGoals': {
      const views = evaluateGoals(state, today).filter((v) => link.goalIds.includes(v.goal.id));
      const done = views.filter((v) => v.status === 'done');
      const all = views.length > 0 && done.length === views.length;
      return {
        progress: views.length ? done.length / views.length : 0,
        done: all,
        ...(all ? { doneAt: latest(done.map((v) => v.completedOn)) } : {}),
        detail: views.length ? `${done.length} of ${views.length} Week Plan goal${views.length === 1 ? '' : 's'} done` : 'Its Week Plan goals were removed',
      };
    }
    case 'count': {
      // A Campaign DSA stage: items of these topics learned, whenever (one learned with no date counts too).
      if (link.topicIds?.length && link.what === 'learned') {
        const topics = new Set(link.topicIds);
        const days = state.items
          .filter((i) => topics.has(i.topicId) && isLearned(i))
          .map((i) => completedOn(state, i) ?? '')
          .sort();
        const done = days.length >= link.count;
        const names = link.topicIds.map((id) => state.topics.find((t) => t.id === id)?.name).filter(Boolean);
        return {
          progress: Math.min(1, days.length / link.count),
          done,
          ...(done && days[link.count - 1] ? { doneAt: days[link.count - 1] } : {}),
          detail: `${Math.min(days.length, link.count)} of ${link.count} problems solved in ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`,
        };
      }
      const inDomain = (d: Domain) => link.domain === 'all' || d === link.domain;
      let days: DayKey[];
      if (link.what === 'questions') {
        days = (state.questions ?? []).filter((q) => inDomain(q.domain) && q.answeredAt && q.answeredAt >= link.since).map((q) => q.answeredAt!);
      } else {
        days = state.items
          .filter((i) => inDomain(i.domain) && isLearned(i))
          .map((i) => completedOn(state, i))
          .filter((d): d is DayKey => !!d && d >= link.since);
      }
      days.sort();
      const done = days.length >= link.count;
      return {
        progress: Math.min(1, days.length / link.count),
        done,
        ...(done ? { doneAt: days[link.count - 1] } : {}),
        detail: `${Math.min(days.length, link.count)} of ${link.count} ${link.what === 'questions' ? 'questions answered' : 'items learned'} in ${domainLabel(link.domain)} since ${link.since}`,
      };
    }
  }
}

/** A short label for the kind of link, for the milestone form and lists. */
export function linkLabel(state: AppState, link: MilestoneLink): string {
  switch (link.kind) {
    case 'plan':
      return 'Counted from your study work';
    case 'stage':
      return 'System Design level';
    case 'topic':
      return `Topic: ${state.topics.find((t) => t.id === link.topicId)?.name ?? 'removed'}`;
    case 'items':
      return `${link.itemIds.length} item${link.itemIds.length === 1 ? '' : 's'}`;
    case 'studyGoals':
      return `${link.goalIds.length} Week Plan goal${link.goalIds.length === 1 ? '' : 's'}`;
    case 'count':
      return `${link.count} ${link.what === 'questions' ? 'questions' : 'items'} · ${domainLabel(link.domain)}`;
  }
}
