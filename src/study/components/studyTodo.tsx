import { useMemo, type ReactNode } from 'react';
import { AlertTriangle, BookOpen, CalendarClock, Check, ChevronDown, ListPlus, RotateCcw, Sun } from 'lucide-react';
import type { AppState, DayKey } from '../domain/types';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { evaluateGoals, sortGoals, type GoalView } from '../engine/plan';
import { revisionsBetween, type RevisionEvent } from '../engine/revisionCalendar';
import { assignGoal, assignRevision, linkRevision, linkStudyGoal, taskForGoal, taskForRevision } from '../engine/todos';
import { addDays, formatDay, shortWeekday } from '../lib/date';
import { useOpenQuestions } from '../lib/workspaceTab';
import { cn } from '../lib/cn';
import { DomainTag } from './bits';
import { Button, Panel } from './ui';
import { PlanFor } from './todos';
import { studyTasksFor } from './studyTasks';
import { LectureMeta, PlanLectureButton, RoundButtons } from './lectures';

/**
 * To-do → Study: what the study side still owes, so it can be picked into today's plan.
 *  - Overdue: revisions whose day passed, and Week Plan items whose day or week ended undone.
 *  - Today: today's planned items not done yet, and the revisions due today.
 *  - Coming up: the next 7 days, to pull something forward.
 * Nothing is copied: picking moves the revision or the plan entry itself, so quests, Week Plan,
 * the revision queue and the Planner all follow.
 */

const AHEAD = 7;

/** Planned goals that ended undone (the item or step still isn't done). */
function missedGoals(state: AppState, today: DayKey): GoalView[] {
  return sortGoals(evaluateGoals(state, today).filter((v) => v.domain && v.status === 'missed' && v.windowEnd < today)).sort((a, b) => a.windowEnd.localeCompare(b.windowEnd));
}

/** Day goals planned for the next few days (not today), still open. */
function upcomingGoals(state: AppState, today: DayKey): GoalView[] {
  const end = addDays(today, AHEAD);
  return evaluateGoals(state, today)
    .filter((v) => v.domain && v.goal.period === 'day' && v.goal.start > today && v.goal.start <= end && v.status !== 'done')
    .sort((a, b) => a.goal.start.localeCompare(b.goal.start) || a.title.localeCompare(b.title));
}

export function StudyColumn({ openDay }: { openDay: (d: DayKey) => void }) {
  const { state, today } = useStore();
  const data = useMemo(() => {
    const overdueRevs = revisionsBetween(state, '2000-01-01', addDays(today, -1), today).filter((e) => e.status === 'missed');
    const todayRevs = revisionsBetween(state, today, today, today).filter((e) => e.status === 'due');
    const doneRevsToday = revisionsBetween(state, today, today, today).filter((e) => e.status === 'done').length;
    const aheadRevs = revisionsBetween(state, addDays(today, 1), addDays(today, AHEAD), today).filter((e) => e.status === 'due');
    const todayAll = studyTasksFor(evaluateGoals(state, today), today);
    return {
      overdueRevs,
      missed: missedGoals(state, today),
      todayGoals: todayAll.filter((v) => v.status !== 'done'),
      todayDone: todayAll.filter((v) => v.status === 'done').length + doneRevsToday,
      todayRevs,
      aheadRevs,
      ahead: upcomingGoals(state, today),
    };
  }, [state, today]);
  const overdue = data.overdueRevs.length + data.missed.length;
  const todayOpen = data.todayGoals.length + data.todayRevs.length;
  const aheadCount = data.ahead.length + data.aheadRevs.length;

  return (
    <Panel
      title="Study"
      action={
        <span className="num text-xs text-ink-muted">
          {overdue > 0 && <span className="text-rose">{overdue} overdue · </span>}
          {todayOpen} today
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-[1_1_180px] text-[11px] text-ink-muted">From your Week Plan and revisions. Pick what you can fit in today; the rest can wait for another day.</p>
        <PlanLectureButton />
      </div>

      <Section icon={<AlertTriangle size={12} aria-hidden="true" />} title="Overdue" tone="text-rose" count={overdue}>
        {overdue === 0 ? (
          <Empty>Nothing overdue. Nice.</Empty>
        ) : (
          <>
            {data.overdueRevs.map((e) => (
              <RevisionRow key={e.key} ev={e} when={`Revision was due ${formatDay(e.date, today).toLowerCase()}`} late />
            ))}
            {data.missed.map((v) => (
              <GoalRow key={v.goal.id} view={v} when={`${v.goal.period === 'day' ? `Planned ${formatDay(v.goal.start, today).toLowerCase()}` : `Planned for the ${v.goal.period} of ${formatDay(v.goal.start)}`} · not done`} late />
            ))}
          </>
        )}
      </Section>

      <Section icon={<Sun size={12} aria-hidden="true" />} title="Today" tone="text-arc-soft" count={todayOpen} extra={data.todayDone ? `${data.todayDone} done` : undefined}>
        {todayOpen === 0 ? (
          <Empty>{data.todayDone ? 'All of today’s study is done.' : 'Nothing planned for today yet. Pick something from above or below.'}</Empty>
        ) : (
          <>
            {/* Lectures first: they are the day's new learning, and a long revision list would hide them. */}
            {data.todayGoals.filter((v) => v.lesson).map((v) => (
              <GoalRow key={v.goal.id} view={v} when={v.goal.period === 'week' ? 'This week' : 'Planned today'} isToday />
            ))}
            {data.todayRevs.map((e) => (
              <RevisionRow key={e.key} ev={e} when="Revision due today" />
            ))}
            {data.todayGoals.filter((v) => !v.lesson).map((v) => (
              <GoalRow key={v.goal.id} view={v} when={v.goal.period === 'week' ? 'This week' : 'Planned today'} isToday />
            ))}
          </>
        )}
        <button type="button" onClick={() => openDay(today)} className="mt-1 text-[11px] text-ink-muted hover:text-violet-soft">
          Open today in the Planner →
        </button>
      </Section>

      {aheadCount > 0 && (
        <details className="group mt-4">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted hover:text-ink">
            <CalendarClock size={12} aria-hidden="true" /> Coming up · next {AHEAD} days
            <span className="num normal-case tracking-normal">({aheadCount})</span>
            <ChevronDown size={13} className="ml-auto transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="mt-1.5 flex flex-col gap-1">
            {data.aheadRevs.map((e) => (
              <RevisionRow key={e.key} ev={e} when={`Revision · ${shortWeekday(e.date)} ${formatDay(e.date)}`} />
            ))}
            {data.ahead.map((v) => (
              <GoalRow key={v.goal.id} view={v} when={`Planned ${shortWeekday(v.goal.start)} ${formatDay(v.goal.start)}`} />
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

function Section({ icon, title, tone, count, extra, children }: { icon: ReactNode; title: string; tone: string; count: number; extra?: string; children: ReactNode }) {
  return (
    <section aria-label={`Study: ${title}`} className="mt-4">
      <h4 className={cn('flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider', count ? tone : 'text-ink-muted')}>
        {icon} {title}
        <span className="num normal-case tracking-normal text-ink-muted">({count})</span>
        {extra && <span className="num ml-auto normal-case tracking-normal text-jade">{extra}</span>}
      </h4>
      <ul className="mt-1.5 flex flex-col gap-1">{children}</ul>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <li className="py-2 text-center text-xs text-ink-faint">{children}</li>;
}

/** Title + where it comes from; clicking opens the item, or the question. */
function Label({ title, sub, late, onOpen, kind }: { title: string; sub: string; late?: boolean; onOpen: () => void; kind: ReactNode }) {
  return (
    <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
      <span className="line-clamp-2 break-words text-sm leading-snug text-ink hover:text-violet-soft" title={title}>
        {title}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-ink-muted">
        {kind}
        <span className={cn('truncate', late && 'text-rose/90')}>{sub}</span>
      </span>
    </button>
  );
}

function TodayBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button size="xs" variant="secondary" className="shrink-0" onClick={onClick} aria-label={label} title={label}>
      Today
    </Button>
  );
}

/** "In tasks" once it is in today's Planner task list; otherwise a button to add it there. */
function TasksBtn({ inTasks, onAdd }: { inTasks: boolean; onAdd: () => void }) {
  return inTasks ? (
    <span className="flex shrink-0 items-center gap-1 text-[10px] text-jade" title="In today’s task list in the Planner: put it on the clock there">
      <Check size={11} aria-hidden="true" /> In tasks
    </span>
  ) : (
    <Button size="xs" variant="ghost" className="shrink-0" onClick={onAdd} title="Add to today’s task list (rank it, put it on the clock)">
      <ListPlus size={13} aria-hidden="true" /> Tasks
    </Button>
  );
}

function RevisionRow({ ev, when, late }: { ev: RevisionEvent; when: string; late?: boolean }) {
  const { act, state, today } = useStore();
  const { open } = useUI();
  const openQuestions = useOpenQuestions();
  const ref = { id: ev.id, question: ev.question };
  // Planned for that day and put in that day's task list in the Planner.
  const move = (d: DayKey) =>
    act((s, c) => assignRevision(s, ref, d, c), {
      success: d === today ? `Added to today’s plan · ${ev.title}` : `Revision planned for ${formatDay(d, today).toLowerCase()} · in that day’s tasks`,
    });
  const isToday = ev.date === today;
  const inTasks = isToday && !!taskForRevision(state, today, ref);
  return (
    <li className="flex items-center gap-1.5 py-0.5">
      <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-md border', late ? 'border-rose/50 text-rose' : 'border-arc-soft/50 text-arc-soft')} aria-hidden="true">
        <RotateCcw size={11} />
      </span>
      <Label
        title={ev.title}
        sub={when}
        late={late}
        onOpen={() => (ev.question ? openQuestions(ev.domain, ev.id) : open({ type: 'item', itemId: ev.id }))}
        kind={
          <>
            <DomainTag domain={ev.domain} />
            {ev.question && <span>Question</span>}
          </>
        }
      />
      {isToday ? (
        <TasksBtn inTasks={inTasks} onAdd={() => act((s, c) => linkRevision(s, today, ref, c), { success: 'Added to today’s tasks' })} />
      ) : (
        <TodayBtn label={`Revise ${ev.title} today`} onClick={() => move(today)} />
      )}
      <PlanFor label={isToday ? 'Move to…' : 'Other day…'} exclude={today} onPick={move} />
    </li>
  );
}

function GoalRow({ view, when, late, isToday }: { view: GoalView; when: string; late?: boolean; isToday?: boolean }) {
  const { act, state, today } = useStore();
  const { open } = useUI();
  const openQuestions = useOpenQuestions();
  const { goal, item, question } = view;
  const title = view.parent ? `${view.title} · ${view.parent}` : view.title;
  const inTasks = !!isToday && !!taskForGoal(state, today, goal.id);
  // Moved to a day, it is re-committed from today; on today it also joins the Planner's task list.
  const move = (d: DayKey) =>
    act((s, c) => assignGoal(s, goal.id, d, c), {
      success: d === today ? `Added to today’s plan · ${view.title}` : `Moved to ${formatDay(d, today).toLowerCase()} · in that day’s tasks`,
    });
  return (
    <li className={cn('flex items-center gap-1.5 py-0.5', isToday && view.lesson && 'flex-wrap')}>
      <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-md border', late ? 'border-rose/50 text-rose' : 'border-violet/50 text-violet-soft')} aria-hidden="true">
        <BookOpen size={11} />
      </span>
      <Label
        title={title}
        sub={when}
        late={late}
        onOpen={() => (item ? open({ type: 'item', itemId: item.id }) : question && openQuestions(question.domain, question.id))}
        kind={
          <>
            {view.domain && <DomainTag domain={view.domain} />}
            {question && <span>Question</span>}
            {view.lesson && <LectureMeta id={goal.itemId} />}
          </>
        }
      />
      {isToday && view.lesson && (
        <div className="order-last w-full pl-[30px]">
          <RoundButtons view={view} />
        </div>
      )}
      {isToday ? (
        <TasksBtn inTasks={inTasks} onAdd={() => act((s, c) => linkStudyGoal(s, today, goal.id, c), { success: 'Added to today’s tasks' })} />
      ) : (
        <TodayBtn label={`Do ${view.title} today`} onClick={() => move(today)} />
      )}
      <PlanFor label={isToday ? 'Move to…' : 'Other day…'} exclude={today} onPick={move} />
    </li>
  );
}
