import type { AppState, Domain, Topic } from '../domain/types';
import type { Question, QuestionTopic } from '../domain/questions';
import { ActionError, type Ctx } from './actions';
import { questionsOf } from './questions';
import { uid } from '../lib/id';

/**
 * Question topics (a section's Questions tab): the player names a topic, it becomes a section,
 * and its questions sit in it in the player's own order, the flow to revise them in.
 *
 * Before the first topic of a section is saved, questions already tagged with a study topic are
 * shown grouped under that topic's name; the first change saves those groups as real topics.
 */

/** Questions not in any topic. */
export const NO_TOPIC = 'none';
/** Key of a group read from questions' study topic, before any topic was saved. */
const IMPLIED = 'study:';

export interface QuestionGroup {
  key: string;
  name: string;
  /** Saved topic id (absent for "No topic" and for groups not saved yet). */
  topicId?: string;
  questions: Question[];
}

/** The section's topics, without the Notion roadmap's while none of their questions is shown. */
export function questionTopicsOf(state: AppState, domain: Domain): QuestionTopic[] {
  const mine = (state.questionTopics ?? []).filter((t) => t.domain === domain);
  if (!mine.some((t) => t.id.startsWith('qt_sd_'))) return mine;
  const shown = new Set(questionsOf(state, domain).map((q) => q.id));
  return mine.filter((t) => !t.id.startsWith('qt_sd_') || t.ids.some((id) => shown.has(id)));
}

/** Oldest first; questions are stored newest first, so on the same day the later one in the list is older. */
const oldestFirst = (list: Question[]) => {
  const at = new Map(list.map((q, i) => [q.id, i]));
  return (a: Question, b: Question) => a.createdAt.localeCompare(b.createdAt) || at.get(b.id)! - at.get(a.id)!;
};

/** The section's groups in order, each with its questions in order; "No topic" last (only if it has any). */
export function questionGroups(state: AppState, domain: Domain, studyTopics: Topic[]): QuestionGroup[] {
  const all = questionsOf(state, domain);
  const byAge = oldestFirst(all);
  const byId = new Map(all.map((q) => [q.id, q]));
  const saved = questionTopicsOf(state, domain);
  const placed = new Set<string>();
  const groups: QuestionGroup[] = saved.map((t) => {
    const questions = t.ids.filter((id) => byId.has(id) && !placed.has(id) && !!placed.add(id)).map((id) => byId.get(id)!);
    return { key: t.id, topicId: t.id, name: t.name, questions };
  });
  if (!saved.length) {
    const names = new Map(studyTopics.map((t) => [t.id, t.name]));
    for (const st of studyTopics) {
      const questions = all.filter((q) => q.topicId === st.id).sort(byAge);
      if (!questions.length) continue;
      questions.forEach((q) => placed.add(q.id));
      groups.push({ key: IMPLIED + st.id, name: names.get(st.id) ?? 'Topic', questions });
    }
  }
  const rest = all.filter((q) => !placed.has(q.id)).sort(byAge);
  if (rest.length) groups.push({ key: NO_TOPIC, name: 'No topic', questions: rest });
  return groups;
}

/** Saves the implied groups as topics, once, so every change works on saved topics. */
function materialize(state: AppState, domain: Domain, studyTopics: Topic[], ctx: Ctx): AppState {
  if (questionTopicsOf(state, domain).length) return state;
  const implied = questionGroups(state, domain, studyTopics).filter((g) => g.key.startsWith(IMPLIED));
  if (!implied.length) return state;
  const made: QuestionTopic[] = implied.map((g) => ({ id: uid('qt'), domain, name: g.name, ids: g.questions.map((q) => q.id), createdAt: ctx.now }));
  return { ...state, questionTopics: [...(state.questionTopics ?? []), ...made] };
}

/** The saved topic a group key now stands for (implied keys resolve by name after materializing). */
function resolve(state: AppState, domain: Domain, key: string, studyTopics: Topic[]): string | undefined {
  if (key === NO_TOPIC) return undefined;
  if (!key.startsWith(IMPLIED)) return key;
  const name = studyTopics.find((t) => t.id === key.slice(IMPLIED.length))?.name;
  return questionTopicsOf(state, domain).find((t) => t.name === name)?.id;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function editTopics(state: AppState, fn: (list: QuestionTopic[]) => QuestionTopic[]): AppState {
  return { ...state, questionTopics: fn(state.questionTopics ?? []) };
}

export function addQuestionTopic(state: AppState, domain: Domain, name: string, studyTopics: Topic[], ctx: Ctx): { state: AppState; id: string } {
  const n = name.trim().slice(0, 80);
  if (!n) throw new ActionError('Name the topic first.');
  let next = materialize(state, domain, studyTopics, ctx);
  const existing = questionTopicsOf(next, domain).find((t) => sameName(t.name, n));
  if (existing) return { state: next, id: existing.id };
  const t: QuestionTopic = { id: uid('qt'), domain, name: n, ids: [], createdAt: ctx.now };
  next = editTopics(next, (list) => [...list, t]);
  return { state: next, id: t.id };
}

export function renameQuestionTopic(state: AppState, domain: Domain, key: string, name: string, studyTopics: Topic[], ctx: Ctx): AppState {
  const n = name.trim().slice(0, 80);
  if (!n) throw new ActionError('A topic needs a name.');
  const next = materialize(state, domain, studyTopics, ctx);
  const id = resolve(next, domain, key, studyTopics);
  if (!id) throw new ActionError('That topic no longer exists.');
  if (questionTopicsOf(next, domain).some((t) => t.id !== id && sameName(t.name, n))) throw new ActionError('There is already a topic with that name.');
  return editTopics(next, (list) => list.map((t) => (t.id === id ? { ...t, name: n } : t)));
}

/** Deletes the topic only: its questions move to "No topic". */
export function deleteQuestionTopic(state: AppState, domain: Domain, key: string, studyTopics: Topic[], ctx: Ctx): AppState {
  const next = materialize(state, domain, studyTopics, ctx);
  const id = resolve(next, domain, key, studyTopics);
  if (!id) throw new ActionError('That topic no longer exists.');
  const out = editTopics(next, (list) => list.filter((t) => t.id !== id));
  if (questionTopicsOf(out, domain).length) return out;
  // The last topic gone: questions' study topics would group them again, so those links go too.
  return { ...out, questions: (out.questions ?? []).map((q) => (q.domain === domain && q.topicId ? { ...q, topicId: undefined, updatedAt: ctx.now } : q)) };
}

/** Moves a topic one place up or down among the section's topics. */
export function nudgeQuestionTopic(state: AppState, domain: Domain, key: string, by: -1 | 1, studyTopics: Topic[], ctx: Ctx): AppState {
  const next = materialize(state, domain, studyTopics, ctx);
  const id = resolve(next, domain, key, studyTopics);
  const list = next.questionTopics ?? [];
  const mine = questionTopicsOf(next, domain);
  const i = mine.findIndex((t) => t.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= mine.length) return next;
  const a = list.indexOf(mine[i]);
  const b = list.indexOf(mine[j]);
  const out = [...list];
  [out[a], out[b]] = [out[b], out[a]];
  return { ...next, questionTopics: out };
}

/**
 * Puts question `qid` in the group `key` at `index` (its position in that group's list; past the
 * end = last). `NO_TOPIC` takes it out of every topic.
 */
export function placeQuestion(state: AppState, domain: Domain, qid: string, key: string, index: number, studyTopics: Topic[], ctx: Ctx): AppState {
  if (!questionsOf(state, domain).some((q) => q.id === qid)) throw new ActionError('That question no longer exists.');
  const next = materialize(state, domain, studyTopics, ctx);
  const target = resolve(next, domain, key, studyTopics);
  if (key !== NO_TOPIC && !target) throw new ActionError('That topic no longer exists.');
  const live = new Set(questionsOf(next, domain).map((q) => q.id));
  const out = editTopics(next, (list) =>
    list.map((t) => {
      if (t.domain !== domain) return t;
      const ids = t.ids.filter((id) => id !== qid);
      if (t.id !== target) return ids.length === t.ids.length ? t : { ...t, ids };
      // Index among the questions shown (deleted ones are skipped), mapped back to the stored list.
      const shown = ids.filter((id) => live.has(id));
      const before = shown[Math.max(0, index)];
      const at = before === undefined ? ids.length : ids.indexOf(before);
      return { ...t, ids: [...ids.slice(0, at), qid, ...ids.slice(at)] };
    }),
  );
  return out;
}

/** One place up or down within its topic. */
export function nudgeQuestion(state: AppState, domain: Domain, qid: string, by: -1 | 1, studyTopics: Topic[], ctx: Ctx): AppState {
  const g = questionGroups(state, domain, studyTopics).find((x) => x.questions.some((q) => q.id === qid));
  if (!g || g.key === NO_TOPIC) return state;
  const i = g.questions.findIndex((q) => q.id === qid);
  const j = i + by;
  if (j < 0 || j >= g.questions.length) return state;
  // Placing at j: the list without it, so moving down lands after the next one.
  return placeQuestion(state, domain, qid, g.key, j, studyTopics, ctx);
}
