import { BookOpen, Check, ListPlus, NotebookPen, RotateCcw } from 'lucide-react';
import { linkRevision, linkStudyGoal, taskForGoal, taskForRevision } from '../engine/todos';
import { revisionsBetween, type RevisionEvent } from '../engine/revisionCalendar';
import type { DayKey } from '../domain/types';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { tickGoal } from '../engine/timeline';
import { evaluateGoals, sortGoals, type GoalView } from '../engine/plan';
import { formatDay, startOfWeek } from '../lib/date';
import { useOpenQuestions } from '../lib/workspaceTab';
import { cn } from '../lib/cn';
import { DomainTag } from './bits';
import { roundDoneBy } from '../engine/coursePlan';
import { LectureMeta, RoundButtons } from './lectures';
import { Grip, useRowDrag } from './todos';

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
  // Goals and revisions already among this day's tasks are shown (and ranked) in the task list instead.
  const list = studyTasksFor(evaluateGoals(state, today), day).filter((v) => !taskForGoal(state, day, v.goal.id));
  const revs = revisionsBetween(state, day, day, today).filter((e) => e.status !== 'projected' && !taskForRevision(state, day, { id: e.id, question: e.question }));
  if (!list.length && !revs.length) return null;
  const done = list.filter((v) => v.status === 'done').length + revs.filter((e) => e.status === 'done').length;
  const total = list.length + revs.length;
  return (
    <section aria-label="From your study plan" className="mt-4 border-t border-line pt-3">
      <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
        <BookOpen size={12} aria-hidden="true" /> From your study plan
        <span className="num ml-auto normal-case tracking-normal">
          {done} of {total} done
        </span>
      </h4>
      <ul className="mt-1.5 flex flex-col gap-1">
        {list.map((v) => (
          <StudyRow key={v.goal.id} view={v} day={day} />
        ))}
        {revs.map((e) => (
          <RevisionTaskRow key={e.key} ev={e} day={day} />
        ))}
      </ul>
      <p className="mt-1.5 text-[10px] text-ink-faint">Planned in Week Plan. Ticking here ticks it there too. Add one to your tasks to rank it or make it a top task, or drag it onto Time blocks to put it on the clock.</p>
    </section>
  );
}

/** A revision planned for the day (from the revision plan, the ladder or the To-do page). */
function RevisionTaskRow({ ev, day }: { ev: RevisionEvent; day: DayKey }) {
  const { act } = useStore();
  const { open } = useUI();
  const done = ev.status === 'done';
  const drag = { kind: 'study' as const, day, id: ev.key, title: ev.title, rev: { id: ev.id, question: ev.question } };
  const rowDrag = useRowDrag(done ? null : drag);
  return (
    <li data-drag-row {...rowDrag} className="flex items-center gap-2 py-0.5">
      {!done && <Grip item={drag} label="Drag onto an hour in Time blocks" />}
      <button
        type="button"
        disabled={done}
        onClick={() => open({ type: 'focus', domain: ev.domain, only: ev.id })}
        aria-label={done ? `${ev.title}: revised` : `Revise ${ev.title} now`}
        title={done ? 'Revised' : 'Revise it now (grades your recall)'}
        className={cn(
          'grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-colors',
          done ? 'border-jade/60 bg-jade/15 text-jade' : 'border-arc-soft/50 text-arc-soft hover:border-arc-soft',
        )}
      >
        {done ? <Check size={12} /> : <RotateCcw size={11} />}
      </button>
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-sm', done ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink')}>{ev.title}</span>
        <span className="flex items-center gap-1.5 text-[10px] text-ink-muted">
          <DomainTag domain={ev.domain} />
          <span>{ev.question ? 'Question revision' : 'Revision'}</span>
          {ev.status === 'missed' && <span className="text-ember-soft">Not done</span>}
        </span>
      </span>
      {!done && (
        <button
          type="button"
          onClick={() => act((s, c) => linkRevision(s, day, { id: ev.id, question: ev.question }, c), { success: 'Added to your tasks' })}
          aria-label={`Add revision of ${ev.title} to your tasks`}
          title="Add to your tasks (rank it, make it a top task, put it on the clock)"
          className="shrink-0 rounded-md p-1 text-ink-faint hover:bg-surface-3 hover:text-ink"
        >
          <ListPlus size={14} />
        </button>
      )}
    </li>
  );
}

function StudyRow({ view, day }: { view: GoalView; day: DayKey }) {
  const { act, today } = useStore();
  const { open } = useUI();
  const openQuestions = useOpenQuestions();
  const { goal, item, subItem, question, status } = view;
  // A past day's lecture counts there only if it was done by then.
  const done = view.lesson && day < today ? roundDoneBy(view, day) : status === 'done';
  const drag = { kind: 'study' as const, day, id: goal.id, title: view.title, goal: goal.id };
  const rowDrag = useRowDrag(done ? null : drag);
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
        onClick={() => act((s, c) => tickGoal(s, goal.id, !on, day, c), { success: on ? `Reopened · ${question.text}` : `Question cleared · ${question.text}` })}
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
        onClick={() => act((s, c) => tickGoal(s, goal.id, !subItem.done, day, c), { success: subItem.done ? undefined : `Done: ${subItem.title}`, silent: subItem.done })}
      >
        <Check size={12} />
      </button>
    );
  } else if (view.lesson) {
    // Ticks both halves of the day's lecture, or takes them back; the buttons beside it do one at a time.
    tick = (
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `${view.title}: not done` : `${view.title}: watched and notes written`}
        className={box(done)}
        onClick={() => act((s, c) => tickGoal(s, goal.id, !done, day, c), { success: done ? undefined : `Done: ${view.title}`, silent: done })}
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
        onClick={() => open({ type: 'log', domain: item.domain, itemId: item.id, ...(day < today ? { date: day } : {}) })}
      >
        <NotebookPen size={11} />
      </button>
    );
  } else tick = <span className={box(false)} aria-hidden="true" />;

  return (
    <li data-drag-row {...rowDrag} className={cn('flex items-center gap-2 py-0.5', view.lesson && 'flex-wrap')}>
      {!done && <Grip item={drag} label="Drag onto an hour in Time blocks" />}
      {tick}
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => (item ? open({ type: 'item', itemId: item.id }) : question && openQuestions(question.domain, question.id))}
        disabled={!item && !question}
      >
        <span className={cn('block truncate text-sm', done ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink')}>{view.title}</span>
        <span className="flex items-center gap-1.5 text-[10px] text-ink-muted">
          {view.domain && <DomainTag domain={view.domain} />}
          {question && <span>Question</span>}
          {view.lesson && <LectureMeta id={goal.itemId} />}
          {view.parent && <span className="truncate">in {view.parent}</span>}
          {goal.period === 'week' && <span>This week</span>}
          {status === 'missed' && <span className="text-ember-soft">Not done</span>}
        </span>
      </button>
      {view.lesson && !done && day <= today && (
        <div className="order-last w-full pl-8">
          <RoundButtons view={view} day={day} />
        </div>
      )}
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
