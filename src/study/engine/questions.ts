import type { AppState, Difficulty, Domain, PracticeItem } from '../domain/types';
import { questionXp, type ConceptLevel, type Question, type QuestionConcept, type QuestionPriority } from '../domain/questions';
import { ActionError, type Ctx } from './actions';
import { grant } from './progression';
import { isLearned } from './revision';
import { reverseXp } from './undo';
import { uid } from '../lib/id';

export const questionsOf = (state: AppState, domain?: Domain): Question[] => (state.questions ?? []).filter((q) => !domain || q.domain === domain);

/** Progress of a concept: a linked item's own progress, or the player's tick for a free-text one. */
export function conceptLevel(concept: QuestionConcept, items: Map<string, PracticeItem>): ConceptLevel {
  const it = concept.itemId ? items.get(concept.itemId) : undefined;
  if (!it) return concept.known ? 3 : 0;
  if (it.status === 'independent') return 3;
  if (isLearned(it)) return 2;
  return it.status === 'not-started' ? 0 : 1;
}

/** Every concept behind an open question is learned: it can be answered now. */
export function isReady(q: Question, items: Map<string, PracticeItem>): boolean {
  return !q.answeredAt && q.concepts.length > 0 && q.concepts.every((c) => conceptLevel(c, items) >= 2);
}

export interface QuestionInput {
  domain: Domain;
  topicId?: string;
  text: string;
  difficulty: Difficulty;
  priority: QuestionPriority;
  source?: string;
  /** New concepts arrive without an id. */
  concepts: { id?: string; name: string; itemId?: string; known?: boolean }[];
}

function clean(input: QuestionInput, existing: QuestionConcept[] = []): Omit<Question, 'id' | 'createdAt' | 'updatedAt' | 'answeredAt'> {
  const text = input.text.trim();
  if (!text) throw new ActionError('Write the question first.');
  const seen = new Set<string>();
  const concepts: QuestionConcept[] = [];
  for (const c of input.concepts) {
    const name = c.name.trim();
    const key = c.itemId ?? name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const prev = existing.find((e) => e.id === c.id);
    concepts.push({ id: c.id ?? uid('qc'), name, ...(c.itemId ? { itemId: c.itemId } : {}), ...((c.known ?? prev?.known) && !c.itemId ? { known: true } : {}) });
  }
  return {
    domain: input.domain,
    ...(input.topicId ? { topicId: input.topicId } : {}),
    text,
    difficulty: input.difficulty,
    priority: input.priority,
    ...(input.source?.trim() ? { source: input.source.trim() } : {}),
    concepts,
  };
}

export function addQuestion(state: AppState, input: QuestionInput, ctx: Ctx): { state: AppState; id: string } {
  const q: Question = { id: uid('q'), ...clean(input), createdAt: ctx.today, updatedAt: ctx.now };
  return { state: { ...state, questions: [q, ...(state.questions ?? [])] }, id: q.id };
}

const find = (state: AppState, id: string) => {
  const q = (state.questions ?? []).find((x) => x.id === id);
  if (!q) throw new ActionError('That question no longer exists.');
  return q;
};

const put = (state: AppState, q: Question): AppState => ({ ...state, questions: (state.questions ?? []).map((x) => (x.id === q.id ? q : x)) });

/** XP for an answered question follows its difficulty and priority, so editing those re-prices it. */
function settleXp(state: AppState, q: Question, ctx: Ctx): AppState {
  if (!q.answeredAt) return reverseXp(state, 'question', q.id, `Question reopened · ${q.text}`, ctx);
  const target = questionXp(q);
  const raised = grant(state, { type: 'question', ref: q.id, target, reason: `Question answered · ${q.text}`, domain: q.domain }, ctx.today, ctx.now).state;
  return reverseXp(raised, 'question', q.id, `Question re-rated · ${q.text}`, ctx, target);
}

export function updateQuestion(state: AppState, id: string, input: QuestionInput, ctx: Ctx): AppState {
  const q = find(state, id);
  const next: Question = { ...q, ...clean(input, q.concepts), topicId: input.topicId || undefined, source: input.source?.trim() || undefined, updatedAt: ctx.now };
  return settleXp(put(state, next), next, ctx);
}

/** Answered ↔ open. Answering earns XP; reopening takes it back. */
export function setAnswered(state: AppState, id: string, answered: boolean, ctx: Ctx): AppState {
  const q = find(state, id);
  if (!!q.answeredAt === answered) return state;
  const next: Question = { ...q, answeredAt: answered ? ctx.today : undefined, updatedAt: ctx.now };
  return settleXp(put(state, next), next, ctx);
}

/** A free-text concept is ticked off by hand; a linked one follows its item. */
export function toggleConceptKnown(state: AppState, id: string, conceptId: string, ctx: Ctx): AppState {
  const q = find(state, id);
  const c = q.concepts.find((x) => x.id === conceptId);
  if (!c) throw new ActionError('That concept no longer exists.');
  if (c.itemId && state.items.some((i) => i.id === c.itemId)) throw new ActionError('This concept follows its item: log progress on the item instead.');
  return put(state, { ...q, concepts: q.concepts.map((x) => (x.id === conceptId ? { ...x, known: !x.known || undefined } : x)), updatedAt: ctx.now });
}

export function deleteQuestion(state: AppState, id: string, ctx: Ctx): AppState {
  const q = find(state, id);
  const gone = reverseXp(state, 'question', q.id, `Question deleted · ${q.text}`, ctx);
  // Its plan entries go with it.
  return { ...gone, questions: (gone.questions ?? []).filter((x) => x.id !== id), goals: gone.goals.filter((g) => g.questionId !== id) };
}
