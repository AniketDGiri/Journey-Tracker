import type { AppState, PracticeItem } from './types';
import type { Question } from './questions';
import { JAVA_TRACK } from './catalog';
import { SD_PHASES } from './sdRoadmapData';
import { sdTopicId } from './sdRoadmap';

/**
 * What the app leaves out. Hiding never deletes: topics, items, questions and history stay saved as they are.
 *
 * - The Java track inside DSA, unless switched on in Settings.
 * - The Notion System Design roadmap (its topics, cards and questions): the course is the plan, and the roadmap is
 *   only a link on the System Design page. A card or question of it you have worked on stays, so its revisions do too.
 */
export const javaShown = (state: Pick<AppState, 'settings'>): boolean => !!state.settings.showJava;

const ROADMAP_TOPICS = new Set(SD_PHASES.map((p) => sdTopicId(p.key)));

/** Yours to keep: a card you added (the roadmap's own have ids starting hld:), or one with any progress or note. */
const workedOn = (i: PracticeItem): boolean =>
  (!!i.custom && !i.id.startsWith('hld:')) || i.status !== 'not-started' || i.confidence > 0 || i.timeSpentMin > 0 || !!i.notes.trim() || i.review.history.length > 0 || !!i.review.nextReviewAt || !!i.subItems?.some((s) => s.done) || Object.values(i.rubric).some(Boolean);

/** A roadmap card nobody has touched. */
const untouchedRoadmap = (i: PracticeItem): boolean => ROADMAP_TOPICS.has(i.topicId) && !workedOn(i);

/** Topics not shown right now: the hidden Java track's, and the roadmap's with nothing worked on in them. */
export function hiddenTopicIds(state: Pick<AppState, 'settings' | 'topics' | 'items'>): Set<string> {
  const java = !javaShown(state);
  const kept = new Set(state.items.filter((i) => ROADMAP_TOPICS.has(i.topicId) && workedOn(i)).map((i) => i.topicId));
  return new Set(state.topics.filter((t) => (java && t.track === JAVA_TRACK) || (ROADMAP_TOPICS.has(t.id) && !kept.has(t.id))).map((t) => t.id));
}

/** The items shown right now. */
export function shownItems(state: Pick<AppState, 'settings' | 'topics' | 'items'>): PracticeItem[] {
  const hidden = hiddenTopicIds(state);
  return state.items.filter((i) => !hidden.has(i.topicId) && !untouchedRoadmap(i));
}

/** The state without the roadmap, for counts and mastery (the Java track is left to each page). */
export function withoutRoadmap(state: AppState): AppState {
  const hidden = hiddenTopicIds(state);
  return { ...state, topics: state.topics.filter((t) => !(ROADMAP_TOPICS.has(t.id) && hidden.has(t.id))), items: state.items.filter((i) => !untouchedRoadmap(i)) };
}

/** A roadmap question you haven't answered, revised, planned or noted anything on. */
export function hiddenQuestion(state: Pick<AppState, 'questionReviews' | 'goals'>): (q: Question) => boolean {
  const planned = new Set(state.goals.map((g) => g.questionId).filter(Boolean));
  return (q) => q.domain === 'hld' && q.id.startsWith('q_sd_') && !q.answeredAt && !state.questionReviews?.[q.id] && !planned.has(q.id) && !q.concepts.some((c) => c.known);
}
