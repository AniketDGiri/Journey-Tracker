import type { AppState, Difficulty } from '../domain/types';
import type { PlanLine } from '../domain/coursePlan';
import type { Question, QuestionPriority, QuestionTopic } from '../domain/questions';
import { ActionError, type Ctx } from './actions';
import { allLines, lineOf } from './lessonGoals';
import { addQuestion, questionsOf, updateQuestion } from './questions';

/**
 * System Design questions live under the lecture they came up in (Course page).
 *
 * A lecture's questions are a question topic with the lecture's own id, so they are saved with
 * `state.questionTopics` and need no field of their own. A question that is in no lecture's topic
 * still belongs to one when it says so: asked "Lecture: <title>", or parked while revising it.
 */

const TOPIC_PREFIX = 'qt_lec_';
const topicIdOf = (lineId: string) => TOPIC_PREFIX + lineId;
const SOURCE_PREFIX = 'Lecture: ';
export const lectureSource = (title: string) => SOURCE_PREFIX + title;

const norm = (s: string) => s.trim().toLowerCase();

export interface OtherQuestions {
  name: string;
  questions: Question[];
}

interface Filed {
  byLecture: Map<string, Question[]>;
  lectureOf: Map<string, string>;
  /** Questions of no lecture, under the topic they are in. */
  other: OtherQuestions[];
}

/** One pass over the questions per state: every lecture row on the page asks for its own. */
const cache = new WeakMap<AppState, Filed>();

function filed(state: AppState): Filed {
  const hit = cache.get(state);
  if (hit) return hit;
  const lines = allLines(state);
  const ids = new Set(lines.map((l) => l.id));
  const byTitle = new Map(lines.map((l) => [norm(l.title), l.id]));
  // Stored newest first; shown in the order they were asked.
  const all = questionsOf(state, 'hld').reverse();
  const topics = (state.questionTopics ?? []).filter((t) => t.domain === 'hld');
  const topicOf = new Map<string, QuestionTopic>();
  for (const t of topics) for (const id of t.ids) if (!topicOf.has(id)) topicOf.set(id, t);
  const studyTopic = new Map(state.topics.map((t) => [t.id, t.name]));

  const byLecture = new Map<string, Question[]>();
  const lectureOf = new Map<string, string>();
  const other = new Map<string, Question[]>();
  const push = (m: Map<string, Question[]>, k: string, q: Question) => m.set(k, [...(m.get(k) ?? []), q]);
  for (const q of all) {
    const topic = topicOf.get(q.id);
    const own = topic?.id.startsWith(TOPIC_PREFIX) ? topic.id.slice(TOPIC_PREFIX.length) : undefined;
    const said = q.source?.startsWith(SOURCE_PREFIX) ? byTitle.get(norm(q.source.slice(SOURCE_PREFIX.length))) : undefined;
    const lecture = own && ids.has(own) ? own : (said ?? (q.parkedFrom ? byTitle.get(norm(q.parkedFrom)) : undefined));
    if (lecture) {
      lectureOf.set(q.id, lecture);
      push(byLecture, lecture, q);
    } else push(other, topic?.name ?? studyTopic.get(q.topicId ?? '') ?? 'No lecture', q);
  }
  const out: Filed = { byLecture, lectureOf, other: [...other].map(([name, questions]) => ({ name, questions })) };
  cache.set(state, out);
  return out;
}

/** The questions of one lecture, oldest first. */
export const lectureQuestions = (state: AppState, lineId: string): Question[] => filed(state).byLecture.get(lineId) ?? [];
/** The lecture a question belongs to. */
export const lectureOfQuestion = (state: AppState, questionId: string): string | undefined => filed(state).lectureOf.get(questionId);
/** Questions that belong to no lecture on the page. */
export const otherQuestions = (state: AppState): OtherQuestions[] => filed(state).other;

/** Questions of several lectures together, for a chapter's line. */
export function questionCount(state: AppState, lines: PlanLine[]): { all: number; answered: number } {
  const qs = lines.flatMap((l) => lectureQuestions(state, l.id));
  return { all: qs.length, answered: qs.filter((q) => q.answeredAt).length };
}

/** Puts questions last in a lecture's topic, and out of any other System Design topic. */
function file(state: AppState, qids: string[], line: PlanLine, ctx: Ctx): AppState {
  const id = topicIdOf(line.id);
  const moving = new Set(qids);
  const list = state.questionTopics ?? [];
  const had = list.find((t) => t.id === id);
  const rest = list.map((t) => (t.domain === 'hld' && t.id !== id && t.ids.some((x) => moving.has(x)) ? { ...t, ids: t.ids.filter((x) => !moving.has(x)) } : t));
  const topic: QuestionTopic = { id, domain: 'hld', name: line.title, ids: [...(had?.ids ?? []).filter((x) => !moving.has(x)), ...qids], createdAt: had?.createdAt ?? ctx.now };
  return { ...state, questionTopics: had ? rest.map((t) => (t.id === id ? topic : t)) : [...rest, topic] };
}

const lecture = (state: AppState, lineId: string): PlanLine => {
  const line = lineOf(state, lineId);
  if (!line) throw new ActionError('That lecture no longer exists.');
  return line;
};

/** A new question on a lecture. */
export function askOnLecture(state: AppState, lineId: string, text: string, ctx: Ctx): AppState {
  const line = lecture(state, lineId);
  const r = addQuestion(state, { domain: 'hld', text, difficulty: 'medium', priority: 'normal', source: lectureSource(line.title), concepts: [] }, ctx);
  return file(r.state, [r.id], line, ctx);
}

export interface LectureQuestionEdit {
  text: string;
  difficulty: Difficulty;
  priority: QuestionPriority;
  /** Move it to this lecture. Left out, it stays where it is. */
  lectureId?: string;
}

/** Changes a question's words, difficulty, priority or lecture. Everything else on it stays. */
export function editLectureQuestion(state: AppState, id: string, edit: LectureQuestionEdit, ctx: Ctx): AppState {
  const q = (state.questions ?? []).find((x) => x.id === id);
  if (!q) throw new ActionError('That question no longer exists.');
  const from = lectureOfQuestion(state, id);
  const to = edit.lectureId && edit.lectureId !== from ? lecture(state, edit.lectureId) : undefined;
  // "Lecture: …" follows the move; where else it came up (an interview, a video) is kept.
  const source = to && q.source?.startsWith(SOURCE_PREFIX) ? lectureSource(to.title) : q.source;
  const next = updateQuestion(state, id, { domain: q.domain, topicId: q.topicId, text: edit.text, difficulty: edit.difficulty, priority: edit.priority, source, concepts: q.concepts }, ctx);
  return to ? file(next, [id], to, ctx) : next;
}

/** A lecture you added is getting a new name: its questions keep belonging to it. Call before the rename. */
export function renameLectureQuestions(state: AppState, lineId: string, title: string, ctx: Ctx): AppState {
  const line = lineOf(state, lineId);
  const mine = lectureQuestions(state, lineId);
  if (!line || !mine.length) return state;
  const ids = new Set(mine.map((q) => q.id));
  const was = norm(lectureSource(line.title));
  const next = file(state, [...ids], { ...line, title }, ctx);
  return { ...next, questions: (next.questions ?? []).map((q) => (ids.has(q.id) && q.source && norm(q.source) === was ? { ...q, source: lectureSource(title), updatedAt: ctx.now } : q)) };
}
