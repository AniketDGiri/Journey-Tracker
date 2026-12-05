import { BookOpen, Check, ListPlus, NotebookPen } from 'lucide-react';
import { linkStudyGoal, taskForGoal } from '../engine/todos';
import type { DayKey } from '../domain/types';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { toggleSubItem } from '../engine/actions';
import { setAnswered } from '../engine/questions';
import { evaluateGoals, sortGoals, type GoalView } from '../engine/plan';
import { formatDay, startOfWeek } from '../lib/date';
import { useOpenQuestions } from '../lib/workspaceTab';
import { cn } from '../lib/cn';
import { DomainTag } from './bits';

/**
 * Study goals planned for a day (Week Plan → day) and for its week, shown in the Planner's task
 * list. They are read straight from the study plan, never copied, so ticking one here or there is
 * the same tick: a question is answered, a step ticked; a whole item is done once work is logged.
 */
export function studyTasksFor(views: GoalView[], day: DayKey): GoalView[] {
  const ws = startOfWeek(day);
  return sortGoals(
    views.filter((v) => {
      if (v.goal.period === 'day') return v.goal.start === day;
      if (v.goal.period !== 'week' || v.goal.start !== ws) return false;
      // A week goal shows on every day of its week until done, then on the day it was done.
      return v.status !== 'done' || v.completedOn === day;
    }),
  );
}

export function StudyPlanTasks({ day }: { day: DayKey }) {
  const { state, today } = useStore();
  // Goals already among this day's tasks are shown (and ranked) in the task list instead.
  const list = studyTasksFor(evaluateGoals(state, today), day).filter((v) => !taskForGoal(state, day, v.goal.id));
  if (!list.length) return null;
  const done = list.filter((v) => v.status === 'done').length;
  return (
    <section aria-label="From your study plan" className="mt-4 border-t border-line pt-3">
      <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
        <BookOpen size={12} aria-hidden="true" /> From your study plan
        <span className="num ml-auto normal-case tracking-normal">
          {done} of {list.length} done
        </span>
      </h4>
      <ul className="mt-1.5 flex flex-col gap-1">
        {list.map((v) => (
          <StudyRow key={v.goal.id} view={v} day={day} />
        ))}
      </ul>
      <p className="mt-1.5 text-[10px] text-ink-faint">Planned in Week Plan. Ticking here ticks it there too. Add one to your tasks to rank it, make it a top task or put it on the clock.</p>
    </section>
  );
}

function StudyRow({ view, day }: { view: GoalView; day: DayKey }) {
  const { act, today } = useStore();
  const { open } = useUI();
  const openQuestions = useOpenQuestions();
  const { goal, item, subItem, question, status } = view;
  const done = status === 'done';
  const box = (on: boolean) =>
    cn('grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-colors', on ? 'border-jade/60 bg-jade/15 text-jade' : 'border-line-strong text-transparent hover:border-violet/60 hover:text-ink-faint');

  let tick;
  if (question) {
    const on = !!question.answeredAt;
    tick = (
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        aria-label={on ? `${question.text}: reopen` : `${question.text}: answered`}
        className={box(on)}
        onClick={() => act((s, c) => setAnswered(s, question.id, !on, c), { success: on ? `Reopened · ${question.text}` : `Question cleared · ${question.text}` })}
      >
        <Check size={12} />
      </button>
    );
  } else if (subItem && item) {
    tick = (
      <button
        type="button"
        role="checkbox"
        aria-checked={subItem.done}
        aria-label={subItem.done ? `${subItem.title}: not done` : `${subItem.title}: done`}
        className={box(subItem.done)}
        onClick={() => act((s, c) => toggleSubItem(s, item.id, subItem.id, c), { success: subItem.done ? undefined : `Done: ${subItem.title}`, silent: subItem.done })}
      >
        <Check size={12} />
      </button>
    );
  } else if (item) {
    // A whole item is done by logging work on it (that is what Week Plan counts too).
    tick = done ? (
      <span className={box(true)} role="img" aria-label={`${item.title}: done`} title={view.completedOn ? `Work logged ${formatDay(view.completedOn, today)}` : 'Done'}>
        <Check size={12} />
      </span>
    ) : (
      <button
        type="button"
        aria-label={`${item.title}: log work to complete`}
        title="Log work to complete it"
        className={cn(box(false), 'text-ink-faint')}
        onClick={() => open({ type: 'log', domain: item.domain, itemId: item.id })}
      >
        <NotebookPen size={11} />
      </button>
    );
  } else tick = <span className={box(false)} aria-hidden="true" />;

  return (
    <li className="flex items-center gap-2 py-0.5">
      {tick}
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => (item ? open({ type: 'item', itemId: item.id }) : question && openQuestions(question.domain))}
        disabled={!item && !question}
      >
        <span className={cn('block truncate text-sm', done ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink')}>{view.title}</span>
        <span className="flex items-center gap-1.5 text-[10px] text-ink-muted">
          {view.domain && <DomainTag domain={view.domain} />}
          {question && <span>Question</span>}
          {view.parent && <span className="truncate">in {view.parent}</span>}
          {goal.period === 'week' && <span>This week</span>}
          {status === 'missed' && <span className="text-ember-soft">Not done</span>}
        </span>
      </button>
      {!done && (
        <button
          type="button"
          onClick={() => act((s, c) => linkStudyGoal(s, day, goal.id, c), { success: 'Added to your tasks' })}
          aria-label={`Add ${view.title} to your tasks`}
          title="Add to your tasks (rank it, make it a top task, put it on the clock)"
          className="shrink-0 rounded-md p-1 text-ink-faint hover:bg-surface-3 hover:text-ink"
        >
          <ListPlus size={14} />
        </button>
      )}
    </li>
  );
}
