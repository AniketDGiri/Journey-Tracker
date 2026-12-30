import type { AppState, DayKey } from '../domain/types';
import { emptyTodos, startOf, type TaskMeta, type Todo, type TodoArea, type TodoState } from '../domain/todos';
import { emptyDayPlan, type DayPlan, type PlanTask } from '../domain/productivity';
import { uid } from '../lib/id';
import { ActionError, moveGoal, planRevisions, removeGoal, type Ctx } from './actions';
import { planQuestionRevisions } from './questions';
import { NOTES_MIN, WATCH_MIN } from '../domain/coursePlan';
import { lessonDays, lessonGoals, lessonProgress, roundMinutes } from './coursePlan';
import { isLessonGoal, lineOf } from './lessonGoals';
import { isDesignDay, lectureDay } from '../domain/retention';
import { evaluateGoals } from './plan';
import { carryOver, dayBlocks, dayPlan, prodOf, removeTask, setOutcome, updateTask, writeDayBlocks } from './productivity';

/**
 * The to-do inbox and what it adds to the Planner's task list: a Personal/Work area, the order
 * (the first three are the day's main tasks) and the hour a task is put on the clock.
 */

export const todosOf = (state: AppState): TodoState => state.todos ?? emptyTodos();
export const taskMeta = (state: AppState, id: string): TaskMeta => todosOf(state).meta[id] ?? {};
/** When a task starts on the clock (minutes from midnight), if it is on it. */
export const taskStart = (state: AppState, id: string): number | undefined => startOf(todosOf(state).meta[id]);

const clip = (s: string, n = 160) => s.trim().slice(0, n);

function withTodos(state: AppState, fn: (t: TodoState) => TodoState): AppState {
  return { ...state, todos: fn(todosOf(state)) };
}

function setMeta(t: TodoState, id: string, patch: Partial<TaskMeta> | null): TodoState {
  const meta = { ...t.meta };
  if (patch === null) delete meta[id];
  else {
    const next: TaskMeta = { ...meta[id], ...patch };
    if (next.hour === undefined) delete next.hour;
    if (next.start === undefined) delete next.start;
    if (next.goal === undefined) delete next.goal;
    if (next.revision === undefined) delete next.revision;
    if (!next.adhoc) delete next.adhoc;
    if (next.area === undefined) delete next.area;
    if (Object.keys(next).length) meta[id] = next;
    else delete meta[id];
  }
  return { ...t, meta };
}

function editDay(state: AppState, day: DayKey, ctx: Ctx, fn: (d: DayPlan) => DayPlan): AppState {
  const p = prodOf(state);
  return { ...state, productivity: { ...p, days: { ...p.days, [day]: { ...fn(p.days[day] ?? emptyDayPlan()), at: ctx.now } } } };
}

/** Moves `list[from]` so it sits at `to` (an index in the list as it is now). */
function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to > from ? to - 1 : to)), 0, x);
  return next;
}

// ── Inbox ────────────────────────────────────────────────────────────────

export function addTodo(state: AppState, input: { title: string; area: TodoArea; date?: DayKey; min?: number; adhoc?: boolean }, ctx: Ctx): AppState {
  const title = clip(input.title);
  if (!title) throw new ActionError('Write the to-do first.');
  const todo: Todo = { id: uid('todo'), title, area: input.area, createdAt: ctx.now, ...(input.adhoc ? { adhoc: true } : {}) };
  const next = withTodos(state, (t) => ({ ...t, inbox: [...t.inbox, todo] }));
  return input.date ? scheduleTodo(next, todo.id, input.date, ctx, input.min) : next;
}

export function updateTodo(state: AppState, id: string, patch: { title?: string; done?: boolean; area?: TodoArea }, ctx: Ctx): AppState {
  if (!todosOf(state).inbox.some((x) => x.id === id)) throw new ActionError('That to-do no longer exists.');
  if (patch.title !== undefined && !clip(patch.title)) throw new ActionError('A to-do needs a name.');
  return withTodos(state, (t) => ({
    ...t,
    inbox: t.inbox.map((x): Todo => {
      if (x.id !== id) return x;
      const done = patch.done ?? !!x.done;
      const { done: _d, doneAt: _a, ...rest } = x;
      return {
        ...rest,
        ...(patch.title !== undefined ? { title: clip(patch.title) } : {}),
        ...(patch.area ? { area: patch.area } : {}),
        ...(done ? { done: true, doneAt: x.done && x.doneAt ? x.doneAt : ctx.today } : {}),
      };
    }),
  }));
}

export function removeTodo(state: AppState, id: string): AppState {
  return withTodos(state, (t) => ({ ...t, inbox: t.inbox.filter((x) => x.id !== id) }));
}

export function clearDoneTodos(state: AppState, area: TodoArea): AppState {
  return withTodos(state, (t) => ({ ...t, inbox: t.inbox.filter((x) => !(x.done && x.area === area)) }));
}

/**
 * Drops to-do `id` into `area`, just before to-do `beforeId` (or at the end of the area).
 * Dragging within a column reorders it; dragging across moves it to the other column.
 */
export function placeTodo(state: AppState, id: string, area: TodoArea, beforeId?: string): AppState {
  const t = todosOf(state);
  const from = t.inbox.findIndex((x) => x.id === id);
  if (from < 0) throw new ActionError('That to-do no longer exists.');
  if (beforeId === id) return state;
  const moved = { ...t.inbox[from], area };
  const rest = t.inbox.filter((x) => x.id !== id);
  let at = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1;
  if (at < 0) {
    // After the last one of that area.
    const last = rest.map((x) => x.area).lastIndexOf(area);
    at = last < 0 ? rest.length : last + 1;
  }
  rest.splice(at, 0, moved);
  return withTodos(state, (s) => ({ ...s, inbox: rest }));
}

/** Gives a to-do a date: it becomes a task in that day's plan (estimate 30 min, changeable there). */
export function scheduleTodo(state: AppState, id: string, day: DayKey, ctx: Ctx, min = 30): AppState {
  const todo = todosOf(state).inbox.find((x) => x.id === id);
  if (!todo) throw new ActionError('That to-do no longer exists.');
  if (!(Number.isFinite(min) && min >= 0 && min <= 960)) throw new ActionError('Estimate between 0 and 960 minutes.');
  const task: PlanTask = { id: todo.id, title: todo.title, min: Math.round(min), done: !!todo.done, ...(todo.done ? { doneAt: todo.doneAt ?? ctx.today } : {}) };
  const next = editDay(state, day, ctx, (d) => ({ ...d, tasks: [...d.tasks, task] }));
  return withTodos(next, (t) => setMeta({ ...t, inbox: t.inbox.filter((x) => x.id !== id) }, id, { area: todo.area, adhoc: todo.adhoc }));
}

// ── Tasks in a day's plan ────────────────────────────────────────────────

function findTask(state: AppState, day: DayKey, id: string): PlanTask {
  const task = dayPlan(state, day).tasks.find((x) => x.id === id);
  if (!task) throw new ActionError('That task no longer exists.');
  return task;
}

/**
 * Takes a task off the clock. Before the timeline, a task dropped on an empty hour also became
 * that hour's block; such a block is given back (if nothing else changed it).
 */
function releaseHour(state: AppState, day: DayKey, task: PlanTask, ctx: Ctx): AppState {
  const start = taskStart(state, task.id);
  if (start === undefined) return state;
  const hour = Math.floor(start / 60);
  const next = withTodos(state, (t) => setMeta(t, task.id, { hour: undefined, start: undefined }));
  if (taskMeta(state, task.id).start !== undefined) return next;
  // Only a pre-timeline entry (hour only) can have filled a block.
  const blocks = dayBlocks(next, day);
  const filledBy = blocks.find((b) => b.start <= hour * 60 && b.end > hour * 60 && b.text === task.title && !b.done);
  return filledBy ? writeDayBlocks(next, day, blocks.filter((b) => b !== filledBy), ctx) : next;
}

/**
 * Puts a task on the clock at `start` minutes from midnight (null takes it off). It lasts as long
 * as its estimate, and counts towards the day's scheduled time (see dayBudget).
 */
export function setTaskStart(state: AppState, day: DayKey, id: string, start: number | null, ctx: Ctx): AppState {
  const task = findTask(state, day, id);
  if (start !== null && !(Number.isInteger(start) && start >= 0 && start < 24 * 60)) throw new ActionError('Pick a time of the day.');
  const cur = taskStart(state, id);
  if ((cur ?? null) === start) return state;
  // Moving within the clock keeps it; only taking it off (or a pre-timeline hour fill) is released.
  let next = cur !== undefined && (start === null || taskMeta(state, id).start === undefined) ? releaseHour(state, day, task, ctx) : state;
  if (start === null) return next;
  next = withTodos(next, (t) => setMeta(t, id, { start, hour: Math.floor(start / 60) }));
  // Tasks put on the clock need some length to show; give an unestimated one 30 minutes.
  if (!task.min) next = updateTask(next, day, id, { min: 30 }, ctx);
  return next;
}

/** On the clock at the start of `hour` (null takes it off). */
export function setTaskHour(state: AppState, day: DayKey, id: string, hour: number | null, ctx: Ctx): AppState {
  if (hour !== null && !(Number.isInteger(hour) && hour >= 0 && hour <= 23)) throw new ActionError('Pick an hour of the day.');
  return setTaskStart(state, day, id, hour === null ? null : hour * 60, ctx);
}

/** Moves a task so it sits just before `beforeId` (or last): the first three are the main tasks. */
export function reorderTask(state: AppState, day: DayKey, id: string, beforeId: string | null, ctx: Ctx): AppState {
  const tasks = dayPlan(state, day).tasks;
  const from = tasks.findIndex((x) => x.id === id);
  if (from < 0) throw new ActionError('That task no longer exists.');
  if (beforeId === id) return state;
  const to = beforeId ? tasks.findIndex((x) => x.id === beforeId) : tasks.length;
  if (to < 0) throw new ActionError('That task no longer exists.');
  const next = move(tasks, from, to);
  if (next.every((x, i) => x === tasks[i])) return state;
  return editDay(state, day, ctx, (d) => ({ ...d, tasks: next }));
}

/** Puts a task at `index` in the day's ranking (0–2 are the day's top three). */
export function placeTaskAt(state: AppState, day: DayKey, id: string, index: number, ctx: Ctx): AppState {
  const tasks = dayPlan(state, day).tasks;
  const from = tasks.findIndex((x) => x.id === id);
  if (from < 0) throw new ActionError('That task no longer exists.');
  if (from === index) return state;
  // reorderTask inserts before an id: moving down, that is the task just after the target spot.
  const before = from > index ? tasks[index]?.id : tasks[index + 1]?.id;
  return reorderTask(state, day, id, before ?? null, ctx);
}

/**
 * Outcomes written as text on a day that now ranks tasks: they become that day's top tasks, in
 * the same order, and the text is cleared.
 */
export function outcomesToTasks(state: AppState, day: DayKey, ctx: Ctx): AppState {
  const written = dayPlan(state, day).outcomes.map((o) => o.text.trim()).filter(Boolean);
  if (!written.length) throw new ActionError('No written outcomes to turn into tasks.');
  let next = state;
  written.forEach((title, i) => {
    const existing = dayPlan(next, day).tasks.find((t) => t.title.toLowerCase() === title.toLowerCase());
    if (!existing) next = addTodo(next, { title, area: 'work', date: day }, ctx);
    const id = existing?.id ?? dayPlan(next, day).tasks[dayPlan(next, day).tasks.length - 1].id;
    next = placeTaskAt(next, day, id, i, ctx);
  });
  for (let i = 0; i < 3; i++) next = setOutcome(next, 'day', day, i, { text: '' }, ctx);
  return next;
}

/** One place up or down. */
export function nudgeTask(state: AppState, day: DayKey, id: string, by: -1 | 1, ctx: Ctx): AppState {
  const tasks = dayPlan(state, day).tasks;
  const i = tasks.findIndex((x) => x.id === id);
  if (i < 0) throw new ActionError('That task no longer exists.');
  const j = i + by;
  if (j < 0 || j >= tasks.length) return state;
  return reorderTask(state, day, id, by < 0 ? tasks[j].id : (tasks[j + 1]?.id ?? null), ctx);
}

export function setTaskArea(state: AppState, day: DayKey, id: string, area: TodoArea | null): AppState {
  findTask(state, day, id);
  return withTodos(state, (t) => setMeta(t, id, { area: area ?? undefined }));
}

/**
 * Moves a task to another day (off the clock: the hour belonged to the old day). A task that
 * stands for a study goal or a revision takes it along, so its quest moves to that day too.
 */
export function moveTaskToDay(state: AppState, from: DayKey, id: string, to: DayKey, ctx: Ctx): AppState {
  if (from === to) return state;
  const task = findTask(state, from, id);
  if (!task.done && isDesignDay(to) && isLectureTask(state, id)) throw new ActionError('Fridays are for designing, not lectures. Pick another day.');
  let next = releaseHour(state, from, task, ctx);
  next = editDay(next, from, ctx, (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== id) }));
  next = editDay(next, to, ctx, (d) => ({ ...d, tasks: [...d.tasks, task] }));
  return task.done ? next : moveLinkedPlan(next, taskMeta(state, id), to, ctx);
}

function isLectureTask(state: AppState, id: string): boolean {
  const goal = state.goals.find((g) => g.id === taskMeta(state, id).goal);
  return !!goal && isLessonGoal(goal);
}

/** Where a task lands when a whole day moves to `to`: a lecture goes to the next System Design day with room for it. */
function landsOn(state: AppState, id: string, to: DayKey): DayKey {
  const goal = state.goals.find((g) => g.id === taskMeta(state, id).goal);
  return goal && isLessonGoal(goal) ? lessonDays(state, goal.itemId, lectureDay(to), 1)[0] : to;
}

/** Lectures among tasks moving to `to` that go to the next System Design day instead. */
export const lecturesPassing = (state: AppState, tasks: PlanTask[], to: DayKey): number => tasks.filter((t) => landsOn(state, t.id, to) !== to).length;

/** Re-plans the study goal or revision a task stands for onto `to` (kept where it was if it can't be). */
function moveLinkedPlan(state: AppState, m: TaskMeta, to: DayKey, ctx: Ctx): AppState {
  try {
    if (m.goal) {
      const g = state.goals.find((x) => x.id === m.goal);
      return !g || (g.period === 'day' && g.start === to) ? state : moveGoal(state, g.id, 'day', to, ctx);
    }
    if (m.revision) return m.revision.question ? planQuestionRevisions(state, [m.revision.id], to, ctx) : planRevisions(state, [m.revision.id], to, ctx);
  } catch (e) {
    if (!(e instanceof ActionError)) throw e;
  }
  return state;
}

/** Takes a task off its day and back into the to-do inbox. */
export function unscheduleTask(state: AppState, day: DayKey, id: string, ctx: Ctx): AppState {
  const task = findTask(state, day, id);
  const area = taskMeta(state, id).area ?? 'work';
  let next = releaseHour(state, day, task, ctx);
  next = editDay(next, day, ctx, (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== id) }));
  const todo: Todo = { id, title: task.title, area, createdAt: ctx.now, ...(task.done ? { done: true, doneAt: task.doneAt ?? ctx.today } : {}), ...(taskMeta(state, id).adhoc ? { adhoc: true } : {}) };
  return withTodos(next, (t) => setMeta({ ...t, inbox: [...t.inbox, todo] }, id, null));
}

/** Removing a task from the plan: its hour is freed and its details dropped. */
export function forgetTask(state: AppState, day: DayKey, id: string, ctx: Ctx): AppState {
  const task = dayPlan(state, day).tasks.find((x) => x.id === id);
  if (!task) return state;
  return withTodos(releaseHour(state, day, task, ctx), (t) => setMeta(t, id, null));
}

/** Tasks carried over to a new id keep their area (not their hour: that was the old day's). */
export function copyArea(state: AppState, pairs: [from: string, to: string][]): AppState {
  const t = todosOf(state);
  if (!pairs.some(([a]) => t.meta[a]?.area || t.meta[a]?.goal)) return state;
  return withTodos(state, (s) =>
    pairs.reduce((acc, [a, b]) => (s.meta[a]?.area || s.meta[a]?.goal ? setMeta(acc, b, { area: s.meta[a].area, goal: s.meta[a].goal }) : acc), s),
  );
}

// ── Ad-hoc work ──────────────────────────────────────────────────────────

export function setTaskAdhoc(state: AppState, day: DayKey, id: string, adhoc: boolean): AppState {
  findTask(state, day, id);
  return withTodos(state, (t) => setMeta(t, id, { adhoc }));
}

/** Tasks on a day that came up unplanned, and their estimated minutes. */
export function adhocOn(state: AppState, day: DayKey): { count: number; min: number; titles: string[] } {
  const meta = todosOf(state).meta;
  const list = dayPlan(state, day).tasks.filter((t) => meta[t.id]?.adhoc);
  return { count: list.length, min: list.reduce((n, t) => n + t.min, 0), titles: list.map((t) => t.title) };
}

// ── Re-planning the rest of the day ──────────────────────────────────────

/** Unfinished tasks below the top three: what "move the rest to tomorrow" would move. */
export function replanCandidates(state: AppState, day: DayKey): PlanTask[] {
  return dayPlan(state, day).tasks.filter((t, i) => i >= 3 && !t.done);
}

/** Moves every unfinished task below the top three to `to` (tomorrow), keeping their order. */
export function replanRest(state: AppState, day: DayKey, to: DayKey, ctx: Ctx): AppState {
  const moving = replanCandidates(state, day);
  if (!moving.length) throw new ActionError('Nothing below the top three is left to move.');
  return moving.reduce((s, t) => moveTaskToDay(s, day, t.id, landsOn(s, t.id, to), ctx), state);
}

// ── Study goals as tasks ─────────────────────────────────────────────────

/** The task on `day` that stands for study goal `goalId`, if any. */
export function taskForGoal(state: AppState, day: DayKey, goalId: string): PlanTask | undefined {
  const meta = todosOf(state).meta;
  return dayPlan(state, day).tasks.find((t) => meta[t.id]?.goal === goalId);
}

/** A planned lecture takes 50 minutes; its last round only what is left after the rounds before it. */
function lessonMinutes(state: AppState, goalId: string, id: string, ctx: Ctx): number {
  const line = lineOf(state, id);
  if (!line) return WATCH_MIN + NOTES_MIN;
  const p = lessonProgress(state, line, ctx.today);
  const open = lessonGoals(state, ctx.today).filter((v) => v.goal.itemId === id && v.status === 'open');
  const before = Math.max(0, open.findIndex((v) => v.goal.id === goalId));
  return roundMinutes({ ...p, watched: Math.min(p.watchTotal, p.watched + before * WATCH_MIN), noted: Math.min(p.notesTotal, p.noted + before * NOTES_MIN) }) || WATCH_MIN + NOTES_MIN;
}

/**
 * Makes a study goal (Week Plan) one of the day's tasks, so it can be ranked, made a top task and
 * put on the clock. Its done-ness stays the goal's (see dayPlan). `at` places it in the ranking.
 */
export function linkStudyGoal(state: AppState, day: DayKey, goalId: string, ctx: Ctx, at?: number): AppState {
  let next = state;
  let task = taskForGoal(state, day, goalId);
  if (!task) {
    const view = evaluateGoals(state, ctx.today).find((v) => v.goal.id === goalId);
    if (!view) throw new ActionError('That study goal is no longer planned.');
    const title = clip(view.parent ? `${view.title} · ${view.parent}` : view.title);
    task = { id: uid('task'), title, min: view.lesson ? lessonMinutes(state, goalId, view.goal.itemId, ctx) : 30, done: false };
    const t = task;
    next = editDay(next, day, ctx, (d) => ({ ...d, tasks: [...d.tasks, t] }));
    next = withTodos(next, (s) => setMeta(s, t.id, { goal: goalId }));
  }
  return at === undefined ? next : placeTaskAt(next, day, task.id, at, ctx);
}

// ── Revisions as tasks ──────────────────────────────────────────────────

export type RevisionRef = { id: string; question?: boolean };

const sameRev = (a: RevisionRef | undefined, b: RevisionRef) => !!a && a.id === b.id && !!a.question === !!b.question;

export function taskForRevision(state: AppState, day: DayKey, rev: RevisionRef): PlanTask | undefined {
  const meta = todosOf(state).meta;
  return dayPlan(state, day).tasks.find((t) => sameRev(meta[t.id]?.revision, rev));
}

/** What is being revised: the item's title or the question's text. */
function revisionTitle(state: AppState, rev: RevisionRef): string {
  const title = rev.question ? state.questions?.find((q) => q.id === rev.id)?.text : state.items.find((i) => i.id === rev.id)?.title;
  if (!title) throw new ActionError('That revision no longer exists.');
  return title;
}

/** Makes a revision one of the day's tasks (15 min), so it can be ranked and put on the clock. */
export function linkRevision(state: AppState, day: DayKey, rev: RevisionRef, ctx: Ctx, at?: number): AppState {
  let next = state;
  let task = taskForRevision(state, day, rev);
  if (!task) {
    const t: PlanTask = { id: uid('task'), title: clip(`Revise: ${revisionTitle(state, rev)}`), min: 15, done: false };
    task = t;
    next = editDay(next, day, ctx, (d) => ({ ...d, tasks: [...d.tasks, t] }));
    next = withTodos(next, (s) => setMeta(s, t.id, { revision: rev.question ? { id: rev.id, question: true } : { id: rev.id } }));
  }
  return at === undefined ? next : placeTaskAt(next, day, task.id, at, ctx);
}

/** Unfinished tasks for the same revision or study goal on other days (from today on, and overdue ones). */
function staleLinks(state: AppState, keep: DayKey, match: (m: TaskMeta) => boolean): { day: DayKey; id: string }[] {
  const meta = todosOf(state).meta;
  const out: { day: DayKey; id: string }[] = [];
  for (const day of Object.keys(prodOf(state).days)) {
    if (day === keep) continue;
    for (const t of dayPlan(state, day).tasks) if (!t.done && meta[t.id] && match(meta[t.id])) out.push({ day, id: t.id });
  }
  return out;
}

function dropLinks(state: AppState, links: { day: DayKey; id: string }[], ctx: Ctx): AppState {
  return links.reduce((s, l) => editDay(forgetTask(s, l.day, l.id, ctx), l.day, ctx, (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== l.id) })), state);
}

/**
 * Deletes a task from the Planner for good. An unfinished task that stands for a goal planned for a day,
 * or for the revision planned that day, takes that plan with it, and any unfinished copy on another day:
 * left behind, it would come back as a quest, or as a task on another day. A week or month goal stays planned
 * (only its place on this day goes), and finished work stays recorded.
 */
export function deletePlannedTask(state: AppState, day: DayKey, id: string, ctx: Ctx): AppState {
  const task = dayPlan(state, day).tasks.find((t) => t.id === id);
  if (!task) return state;
  const { goal, revision } = taskMeta(state, id);
  let next = removeTask(forgetTask(state, day, id, ctx), day, id, ctx);
  if (task.done) return next;
  if (goal && state.goals.some((g) => g.id === goal && g.period === 'day')) {
    next = dropLinks(next, staleLinks(next, day, (m) => m.goal === goal), ctx);
    next = removeGoal(next, goal);
  }
  if (revision) {
    const review = revision.question ? state.questionReviews?.[revision.id] : state.items.find((i) => i.id === revision.id)?.review;
    if (review?.nextReviewAt === day) {
      next = dropLinks(next, staleLinks(next, day, (m) => sameRev(m.revision, revision)), ctx);
      next = revision.question ? planQuestionRevisions(next, [revision.id], null, ctx) : planRevisions(next, [revision.id], null, ctx);
    }
  }
  return next;
}

/** Unfinished tasks whose goal was deleted, or whose revision was taken off the plan (not done), between two states. */
function orphanedLinks(prev: AppState, next: AppState): { day: DayKey; id: string }[] {
  const goals = new Set(prev.goals === next.goals ? [] : prev.goals.map((g) => g.id));
  if (goals.size) for (const g of next.goals) goals.delete(g.id);
  type Review = { nextReviewAt?: DayKey; history: unknown[] };
  const revs = new Set<string>();
  const off = (key: string, was: Review, is: Review | undefined) => {
    if (was.nextReviewAt && !is?.nextReviewAt && (is?.history.length ?? 0) <= was.history.length) revs.add(key);
  };
  if (prev.items !== next.items) {
    const now = new Map(next.items.map((i) => [i.id, i.review]));
    for (const i of prev.items) off(`i:${i.id}`, i.review, now.get(i.id));
  }
  if (prev.questionReviews !== next.questionReviews) for (const [id, r] of Object.entries(prev.questionReviews ?? {})) off(`q:${id}`, r, next.questionReviews?.[id]);
  if (!goals.size && !revs.size) return [];
  // Read before the change: with its goal gone, a finished task no longer knows it was done.
  const links = staleLinks(prev, '', (m) => (!!m.goal && goals.has(m.goal)) || (!!m.revision && revs.has(`${m.revision.question ? 'q' : 'i'}:${m.revision.id}`)));
  return links.filter((l) => prodOf(next).days[l.day]?.tasks.some((t) => t.id === l.id));
}

/**
 * Plans a revision for `day` and puts it in that day's task list. An unfinished task for it on
 * another day goes (the revision only happens once).
 */
export function assignRevision(state: AppState, rev: RevisionRef, day: DayKey, ctx: Ctx): AppState {
  let next = rev.question ? planQuestionRevisions(state, [rev.id], day, ctx) : planRevisions(state, [rev.id], day, ctx);
  next = dropLinks(next, staleLinks(next, day, (m) => sameRev(m.revision, rev)), ctx);
  return linkRevision(next, day, rev, ctx);
}

/**
 * Moves a Week Plan goal to `day` and puts it in that day's task list; an unfinished task for it
 * on another day goes.
 */
export function assignGoal(state: AppState, goalId: string, day: DayKey, ctx: Ctx): AppState {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) throw new ActionError('That study goal is no longer planned.');
  let next = g.period === 'day' && g.start === day ? state : moveGoal(state, goalId, 'day', day, ctx);
  next = dropLinks(next, staleLinks(next, day, (m) => m.goal === goalId), ctx);
  return linkStudyGoal(next, day, goalId, ctx);
}

/**
 * Unfinished tasks of one day copied onto another, keeping their Personal/Work area. Ones that
 * stand for a study goal or revision are moved instead, taking the goal or revision (and so its
 * quest) to the new day; a copy would leave it planned on the old one.
 */
export function carryOverTasks(state: AppState, from: DayKey, to: DayKey, ctx: Ctx): AppState {
  const meta = todosOf(state).meta;
  const have = new Set(dayPlan(state, to).tasks.map((x) => x.title.toLowerCase()));
  const linked = dayPlan(state, from).tasks.filter((x) => !x.done && (meta[x.id]?.goal || meta[x.id]?.revision) && !have.has(x.title.toLowerCase()));
  const moved = linked.reduce((s, x) => moveTaskToDay(s, from, x.id, landsOn(s, x.id, to), ctx), state);
  const plain = dayPlan(moved, from).tasks.filter((x) => !x.done && !have.has(x.title.toLowerCase()));
  if (!plain.length && linked.length) return moved;
  return copyOpenTasks(moved, from, to, ctx);
}

function copyOpenTasks(state: AppState, from: DayKey, to: DayKey, ctx: Ctx): AppState {
  const before = new Set(dayPlan(state, to).tasks.map((x) => x.id));
  const next = carryOver(state, from, to, ctx);
  const open = dayPlan(state, from).tasks.filter((x) => !x.done);
  const pairs: [string, string][] = [];
  for (const task of dayPlan(next, to).tasks) {
    if (before.has(task.id)) continue;
    const src = open.find((x) => x.title.toLowerCase() === task.title.toLowerCase());
    if (src) pairs.push([src.id, task.id]);
  }
  return copyArea(next, pairs);
}

/** Renaming a task renames the hour it filled on the clock too. */
export function renameTask(state: AppState, day: DayKey, id: string, title: string, ctx: Ctx): AppState {
  const task = findTask(state, day, id);
  let next = updateTask(state, day, id, { title }, ctx);
  const start = taskStart(state, id);
  const hour = start === undefined ? undefined : Math.floor(start / 60);
  const blocks = dayBlocks(next, day);
  const filledBy = hour === undefined ? undefined : blocks.find((b) => b.start <= hour * 60 && b.end > hour * 60 && b.text === task.title);
  if (filledBy) next = writeDayBlocks(next, day, blocks.map((b) => (b === filledBy ? { ...b, text: findTask(next, day, id).title } : b)), ctx);
  return next;
}

// ── Reading for the To-do tab ────────────────────────────────────────────

export interface ScheduledTodo {
  day: DayKey;
  task: PlanTask;
  area: TodoArea;
  /** Minutes from midnight, when on the clock. */
  start?: number;
}

/**
 * Tasks with a Personal/Work area that sit on a day: open ones from any day (an old open one is
 * overdue), and done ones from `today` on.
 */
export function scheduledTodos(state: AppState, today: DayKey): ScheduledTodo[] {
  const t = todosOf(state);
  const out: ScheduledTodo[] = [];
  for (const [day, plan] of Object.entries(prodOf(state).days)) {
    for (const task of plan.tasks) {
      const m = t.meta[task.id];
      if (!m?.area) continue;
      if (task.done && day < today) continue;
      const start = startOf(m);
      out.push({ day, task, area: m.area, ...(start !== undefined ? { start } : {}) });
    }
  }
  // Stable: within a day, the plan's order (its priority).
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

// ── Planned study work joins the Planner ─────────────────────────────────

/**
 * Whatever an action planned for a specific day — a Week Plan goal for a day, or a revision
 * picked for a date — becomes a task in that day's Planner (once), and an unfinished task for it
 * on another day goes. What an action took out of the plan leaves the Planner. Run after every action, comparing what it changed.
 */
export function linkPlanned(prev: AppState, next: AppState, ctx: Ctx): AppState {
  if (prev === next) return next;
  const wanted: { day: DayKey; goal?: string; rev?: RevisionRef }[] = [];
  if (prev.goals !== next.goals) {
    const old = new Map(prev.goals.map((g) => [g.id, g]));
    for (const g of next.goals) {
      if (g.period !== 'day' || g.start < ctx.today) continue;
      const o = old.get(g.id);
      if (!o || o.period !== g.period || o.start !== g.start) wanted.push({ day: g.start, goal: g.id });
    }
  }
  if (prev.items !== next.items) {
    const old = new Map(prev.items.map((i) => [i.id, i.review.nextReviewAt]));
    for (const it of next.items) {
      const at = it.review.nextReviewAt;
      if (at && it.review.planned && at >= ctx.today && old.get(it.id) !== at) wanted.push({ day: at, rev: { id: it.id } });
    }
  }
  if (prev.questionReviews !== next.questionReviews) {
    for (const [id, r] of Object.entries(next.questionReviews ?? {})) {
      const at = r.nextReviewAt;
      if (at && r.planned && at >= ctx.today && prev.questionReviews?.[id]?.nextReviewAt !== at) wanted.push({ day: at, rev: { id, question: true } });
    }
  }
  // What was taken out of the plan (or deleted) leaves the Planner too.
  let out = dropLinks(next, orphanedLinks(prev, next), ctx);
  for (const w of wanted) {
    try {
      if (w.goal) {
        const id = w.goal;
        out = dropLinks(out, staleLinks(out, w.day, (m) => m.goal === id), ctx);
        out = linkStudyGoal(out, w.day, id, ctx);
      } else if (w.rev) {
        const rev = w.rev;
        out = dropLinks(out, staleLinks(out, w.day, (m) => sameRev(m.revision, rev)), ctx);
        out = linkRevision(out, w.day, rev, ctx);
      }
    } catch (e) {
      // Something no longer plannable (a goal on a removed item, say) just stays off the Planner.
      if (!(e instanceof ActionError)) throw e;
    }
  }
  return out;
}
