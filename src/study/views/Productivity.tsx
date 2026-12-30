import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Award, CalendarClock, Diamond, Check, ChevronLeft, Clock, Zap, ChevronRight, CornerDownRight, Flame, Plus, TriangleAlert } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { BLOCK_CATEGORIES, OUTCOMES, type Outcome } from '../domain/productivity';
import { useStore } from '../store/AppStore';
import {
  MIN_BLOCKS,
  MONTH_DAYS_TO_CLEAR,
  PROD_CLEAR_AT,
  PROD_XP,
  WEEK_DAYS_TO_CLEAR,
  dayBudget,
  dayOutcomes,
  hoursLabel,
  usesTaskOutcomes,
  dayPlan,
  monthPlan,
  monthlyGate,
  prodDayQuest,
  setDayHours,
  setDayReview,
  setOutcome,
  setPeriodText,
  setProductivitySettings,
  weekPlan,
  weeklyRaid,
  type ProdObjective,
  type Scope,
} from '../engine/productivity';
import { addDays, addMonths, daysBetween, endOfMonth, formatDay, monthYear, parseDayKey, shortWeekday, startOfMonth, startOfWeek } from '../lib/date';
import { useFollowToday } from '../lib/followToday';
import { cn } from '../lib/cn';
import { Badge, Bar, Button, Panel, Ring, Segmented } from '../components/ui';
import { SystemTag, SystemWindow } from '../components/system';
import { CommitInput, CommitTextarea, ProdStrip, Tick, useProd } from '../components/productivity';
import { LIFE_RANKS } from '../engine/life';
import { AddFromTodos, DayTaskRow, TaskListEnd, TopTasks, takeDayToOpen, takeMonthToOpen } from '../components/todos';
import { DayTimeline } from '../components/timeline';
import { CalendarSync } from '../components/calendarSync';
import { StudyPlanTasks } from '../components/studyTasks';
import { MonthPlanSection, WeekPlanSection } from '../components/periodPlan';
import { weekPriorityMilestone } from '../engine/periods';
import { setMilestoneDone } from '../engine/lifePlan';
import { useOpenReview } from './Reviews';

/** Opens the guided review (Plan → Reviews) of this week or month. */
function GuidedReviewButton({ kind, day }: { kind: 'week' | 'month'; day: DayKey }) {
  const openReview = useOpenReview();
  return (
    <Button size="sm" variant="ghost" onClick={() => openReview(kind, day)}>
      Guided review <ArrowRight size={13} aria-hidden="true" />
    </Button>
  );
}
import { lectureDay } from '../domain/retention';
import { addTodo, adhocOn, carryOverTasks, lecturesPassing, replanCandidates, replanRest, taskStart } from '../engine/todos';
import { MAIN_TASKS, type TodoArea } from '../domain/todos';

type Tab = 'day' | 'week' | 'month' | 'status';
const TAB_KEY = 'ascend.prod.tab';

function readTab(): Tab {
  try {
    const t = window.localStorage.getItem(TAB_KEY);
    return t === 'week' || t === 'month' || t === 'status' ? t : 'day';
  } catch {
    return 'day';
  }
}

const longDate = (d: DayKey) => parseDayKey(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const hoursText = (min: number) => `${(min / 60).toFixed(1)} h`;

/** Plan the day, the week and the month — then check the plan against reality. */
export function Productivity() {
  const { today } = useStore();
  const [tab, setTabState] = useState<Tab>(readTab);
  const [day, setDay] = useFollowToday(today);
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      window.localStorage.setItem(TAB_KEY, t);
    } catch {
      /* remembered for this visit only */
    }
  };
  const openDay = (d: DayKey) => {
    setDay(d);
    setTab('day');
    window.scrollTo({ top: 0 });
  };
  // Sent here from the To-do page to look at one day.
  useEffect(() => {
    const d = takeDayToOpen();
    if (d) openDay(d);
    // Sent here from the Year plan to look at one month.
    const m = takeMonthToOpen();
    if (m) {
      setDay(m);
      setTab('month');
    }
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <ProdStrip onQuest={() => openDay(today)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Planning view"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'status', label: 'Status' },
          ]}
        />
        <p className="text-xs text-ink-muted">Decide what matters, estimate it, put it on the clock, then check the day has room for it.</p>
      </div>
      {tab === 'day' && <DayView day={day} setDay={setDay} />}
      {tab === 'week' && <WeekView day={day} setDay={setDay} openDay={openDay} />}
      {tab === 'month' && <MonthView day={day} setDay={setDay} openDay={openDay} openWeek={(d) => (setDay(d), setTab('week'))} />}
      {tab === 'status' && <StatusView />}
    </div>
  );
}

// ── Shared pieces ────────────────────────────────────────────────────────

function PeriodNav({ onPrev, onNext, onNow, isNow, unit }: { onPrev: () => void; onNext: () => void; onNow: () => void; isNow: boolean; unit: string }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" aria-label={`Previous ${unit}`} onClick={onPrev}>
        <ChevronLeft size={16} />
      </Button>
      <Button variant="secondary" size="sm" onClick={onNow} disabled={isNow}>
        {unit === 'day' ? 'Today' : `This ${unit}`}
      </Button>
      <Button variant="ghost" size="icon" aria-label={`Next ${unit}`} onClick={onNext}>
        <ChevronRight size={16} />
      </Button>
    </div>
  );
}

function Header({ tag, title, sub, nav }: { tag: string; title: string; sub?: string; nav: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <SystemTag>{tag}</SystemTag>
        <h2 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
        {sub && <p className="mt-1 text-xs text-ink-muted">{sub}</p>}
      </div>
      {nav}
    </div>
  );
}

/** A quest's objectives as a row of numbered steps, ticked as they are met. */
function QuestSteps({ objectives, short }: { objectives: ProdObjective[]; short: string[] }) {
  return (
    <ol className={cn('mt-4 grid gap-2', objectives.length === 5 ? 'sm:grid-cols-5' : 'sm:grid-cols-4')}>
      {objectives.map((o, i) => (
        <li key={o.id} className={cn('rounded-lg border px-3 py-2.5', o.done ? 'border-jade/40 bg-jade/[0.07]' : 'border-line bg-surface-2/60')}>
          <p className={cn('flex items-center gap-1.5 text-xs font-semibold', o.done ? 'text-jade' : 'text-ember-soft')}>
            {o.done ? <Check size={12} aria-hidden="true" /> : <span className="num">{i + 1}</span>}
            <span>· {short[i]}</span>
          </p>
          <p className="mt-1 text-xs text-ink">{o.label.replace(/^[^:]+:\s*/, '').replace(/^./, (x) => x.toUpperCase())}</p>
          <p className="num mt-0.5 truncate text-[11px] text-ink-muted" title={o.detail}>
            {o.detail}
          </p>
        </li>
      ))}
    </ol>
  );
}

function OutcomeList({ scope, day, outcomes, placeholders }: { scope: Scope; day: DayKey; outcomes: Outcome[]; placeholders: string[] }) {
  const { act, state } = useStore();
  const game = state.settings.gamification;
  const xp = scope === 'day' ? PROD_XP.outcome : scope === 'week' ? PROD_XP.weekOutcome : PROD_XP.monthOutcome;
  return (
    <ol className="flex flex-col gap-2.5">
      {Array.from({ length: OUTCOMES }, (_, i) => {
        const o = outcomes[i] ?? { text: '', done: false };
        return (
          <li key={i} className="flex items-center gap-2.5">
            <span
              className={cn('num grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold', i === 0 ? 'bg-violet text-white shadow-glow' : 'bg-surface-3 text-ink-soft')}
              title={scope === 'week' && weekPriorityMilestone(state, day, i) ? 'Linked to a goal milestone: ticking it ticks the milestone too' : undefined}
            >
              {scope === 'week' && weekPriorityMilestone(state, day, i) ? <Diamond size={13} aria-label="Linked to a milestone" /> : i + 1}
            </span>
            <CommitInput
              value={o.text}
              placeholder={placeholders[i]}
              aria-label={`Outcome ${i + 1}`}
              className={cn(o.done && 'text-ink-muted line-through decoration-ink-faint')}
              onCommit={(text) => act((s, c) => setOutcome(s, scope, day, i, { text }, c), { silent: true })}
            />
            <Tick
              done={o.done}
              label={o.done ? `Outcome ${i + 1} not done` : `Mark outcome ${i + 1} done`}
              disabled={!o.text.trim()}
              onClick={() =>
                act((s, c) => {
                  const next = setOutcome(s, scope, day, i, { done: !o.done }, c);
                  const m = scope === 'week' ? weekPriorityMilestone(s, day, i) : undefined;
                  return m && !!m.doneAt === o.done ? setMilestoneDone(next, m.id, o.done ? null : c.today, c) : next;
                }, {
                  silent: o.done,
                  success: `${scope === 'day' && i === 0 ? 'Main Quest complete' : 'Outcome achieved'}${game ? ` · +${xp} XP` : ''}`,
                })
              }
            />
          </li>
        );
      })}
    </ol>
  );
}

function ReviewFields({ fields, values, onCommit }: { fields: { key: string; label: string; placeholder: string }[]; values: Record<string, string>; onCommit: (key: string, v: string) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {fields.map((f) => (
        <label key={f.key} className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink-soft">{f.label}</span>
          <CommitTextarea value={values[f.key] ?? ''} placeholder={f.placeholder} onCommit={(v) => onCommit(f.key, v)} />
        </label>
      ))}
    </div>
  );
}

// ── Day ──────────────────────────────────────────────────────────────────

function DayView({ day, setDay }: { day: DayKey; setDay: (d: DayKey) => void }) {
  const { state, act, today } = useStore();
  const plan = dayPlan(state, day);
  const quest = prodDayQuest(state, day);
  const budget = dayBudget(state, day);
  const game = state.settings.gamification;
  const yesterday = addDays(day, -1);
  const prev = dayPlan(state, yesterday);
  const firstMove = prev.review.next.trim();
  const hasTitle = (t: string) => plan.tasks.some((x) => x.title.toLowerCase() === t.toLowerCase());
  const carry = prev.tasks.filter((t) => !t.done && !hasTitle(t.title));
  const silent = { silent: true } as const;

  return (
    <div className="flex flex-col gap-5">
      <Header
        tag="DAILY PLAN"
        title={longDate(day)}
        sub={day === today ? 'Today' : formatDay(day, today)}
        nav={<PeriodNav unit="day" isNow={day === today} onPrev={() => setDay(addDays(day, -1))} onNext={() => setDay(addDays(day, 1))} onNow={() => setDay(today)} />}
      />

      <SystemWindow label="Daily Quest">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="num text-xs tracking-[0.18em] text-arc-soft">[ DAILY QUEST · PLAN THE DAY ]</p>
            <p className="mt-1.5 text-sm text-ink-soft">
              Meet {PROD_CLEAR_AT} of {quest.total} to clear the day; all {quest.total} is a perfect day.
              {game && (
                <>
                  {' '}
                  Reward <span className="num text-violet-soft">+{PROD_XP.questCleared} XP</span>, perfect <span className="num text-violet-soft">+{PROD_XP.questPerfect} more</span>.
                </>
              )}
            </p>
          </div>
          <Ring value={quest.done / quest.total} size={56} stroke={3} tone={quest.perfect ? 'jade' : 'arc'} label={`${quest.done} of ${quest.total} objectives met`}>
            <span className="num text-sm font-semibold">
              {quest.done}/{quest.total}
            </span>
          </Ring>
        </div>
        <QuestSteps objectives={quest.objectives} short={['Choose', 'Estimate', 'Block', 'Execute', 'Review']} />
      </SystemWindow>

      {(firstMove && !hasTitle(firstMove)) || carry.length ? (
        <div className="flex flex-col gap-2">
          {firstMove && !hasTitle(firstMove) && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-violet/40 bg-violet/[0.07] px-4 py-2.5 text-sm">
              <CornerDownRight size={15} className="text-violet-soft" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="text-ink-muted">First move you set {formatDay(yesterday, today).toLowerCase() === 'yesterday' ? 'yesterday' : `on ${formatDay(yesterday)}`}: </span>
                <span className="font-medium">{firstMove}</span>
              </span>
              <Button size="sm" variant="secondary" onClick={() => act((s, c) => addTodo(s, { title: firstMove, area: 'work', date: day }, c), { success: 'Added as a task' })}>
                Add as task
              </Button>
            </div>
          )}
          {carry.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line-strong bg-surface-2/60 px-4 py-2.5 text-sm">
              <ArrowRight size={15} className="text-ink-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-ink-soft">
                {carry.length} unfinished task{carry.length === 1 ? '' : 's'} from {formatDay(yesterday, today).toLowerCase()} ({hoursText(carry.reduce((n, t) => n + t.min, 0))})
              </span>
              <Button size="sm" variant="secondary" onClick={() => act((s, c) => carryOverTasks(s, yesterday, day, c), { success: `Carried over ${carry.length} task${carry.length === 1 ? '' : 's'}` })}>
                Carry over
              </Button>
            </div>
          )}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-8">
          {usesTaskOutcomes(day) ? (
            <Panel title="Top 3 tasks">
              <TopTasks day={day} />
            </Panel>
          ) : (
            <Panel title="Top three outcomes">
              <OutcomeList
                scope="day"
                day={day}
                outcomes={plan.outcomes}
                placeholders={['Main Quest: the one thing that must happen today', 'Second most important outcome', 'Third outcome']}
              />
            </Panel>
          )}

          <Panel title="Time blocks" action={<CalendarSync day={day} />}>
            <DayTimeline day={day} />
            <p className="mt-3 text-[11px] text-ink-muted">Drag a task from the list onto the timeline. Click free time to add a block. Drag blocks and tasks to move them, or their bottom edge to change how long they take, in 15-minute steps. Ticking a block ticks the tasks inside it, and a block is ticked once all its tasks are done{game ? ` (+${PROD_XP.blockKept} XP an hour)` : ''}.</p>
          </Panel>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-4">
          <BudgetPanel day={day} />
          <TaskPanel day={day} />
        </div>
      </div>

      <Panel title="Evening review">
        {adhocOn(state, day).count > 0 && (
          <p className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ember-soft">
            <Zap size={12} aria-hidden="true" /> Came up today: {adhocOn(state, day).titles.join(' · ')}
          </p>
        )}
        <ReviewFields
          fields={[
            { key: 'moved', label: 'What moved forward today?', placeholder: 'One concrete result' },
            { key: 'blocked', label: 'What got in the way?', placeholder: 'Interruption, underestimate, distraction' },
            { key: 'next', label: 'Tomorrow’s first move', placeholder: 'The very first task you will start' },
          ]}
          values={plan.review as unknown as Record<string, string>}
          onCommit={(k, v) => act((s, c) => setDayReview(s, day, k as 'moved', v, c), silent)}
        />
        <p className="mt-3 text-[11px] text-ink-muted">
          Answer two of the three to clear the Review step{game ? ` (+${PROD_XP.review} XP)` : ''}. Tomorrow’s first move shows up on tomorrow’s plan.
        </p>
      </Panel>
      {budget.scheduled === 0 && plan.tasks.length === 0 && !quest.planned && day >= today && (
        <p className="text-center text-xs text-ink-muted">Nothing planned for this day yet. Start with the Main Quest.</p>
      )}
    </div>
  );
}

function BudgetPanel({ day }: { day: DayKey }) {
  const { state, act } = useStore();
  const b = dayBudget(state, day);
  // Meals, breaks and personal time are on the timeline too, but the budget is for work and study.
  const work = b.scheduled - b.byCategory.break - b.byCategory.personal;
  const over = work > b.hours;
  return (
    <Panel title="Time budget">
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm text-ink-soft">Work + study hours I can realistically use</span>
        <CommitInput
          type="number"
          inputMode="decimal"
          min={0}
          max={18}
          step={0.5}
          value={String(b.hours)}
          aria-label="Hours I can realistically use"
          className="num h-9 w-20 text-right"
          onCommit={(v) => act((s, c) => setDayHours(s, day, Number(v), c), { silent: true })}
        />
      </label>
      <div className="mt-4 flex items-baseline justify-between text-sm">
        <span className="text-ink-soft" title="Everything on the timeline except breaks, meals and personal time">Work + study planned</span>
        <span className={cn('num font-semibold', over && 'text-ember-soft')}>
          {hoursLabel(work)} of {b.hours} h
        </span>
      </div>
      <Bar value={b.hours ? work / b.hours : 0} tone={over ? 'ember' : 'violet'} className="mt-1.5" label="Hours scheduled" />
      {over && <p className="mt-1.5 text-[11px] text-ember-soft">{hoursLabel(work - b.hours)} more work planned than you said you can use.</p>}
      <ul className="mt-4 flex flex-col gap-2.5">
        {BLOCK_CATEGORIES.map((c) => (
          <li key={c.id}>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-ink-soft">
                <span className={cn('h-2.5 w-2.5 rounded-sm', c.dot)} aria-hidden="true" />
                {c.label}
              </span>
              <span className="num text-ink-muted">{hoursLabel(b.byCategory[c.id])}</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <div className={cn('h-full rounded-full', c.dot)} style={{ width: `${Math.min(100, (b.byCategory[c.id] / Math.max(1, b.hours)) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-ink-muted">
        Whole day on the timeline: {hoursLabel(b.scheduled)} (breaks {hoursLabel(b.byCategory.break)}, personal {hoursLabel(b.byCategory.personal)}).
      </p>
    </Panel>
  );
}

function TaskPanel({ day }: { day: DayKey }) {
  const { state, act, today } = useStore();
  const plan = dayPlan(state, day);
  const b = dayBudget(state, day);
  // Tasks put on the clock move to Time blocks; the list keeps the rest, in rank order.
  const listed = plan.tasks.map((t, i) => ({ t, i })).filter(({ t }) => taskStart(state, t.id) === undefined);
  const onClock = plan.tasks.filter((t) => taskStart(state, t.id) !== undefined);
  const [title, setTitle] = useState('');
  const [min, setMin] = useState('30');
  const done = plan.tasks.filter((t) => t.done).length;
  const [area, setArea] = useState<TodoArea>('work');
  const [adhoc, setAdhoc] = useState(false);
  const [confirmMove, setConfirmMove] = useState(false);
  const rest = replanCandidates(state, day);
  const adh = adhocOn(state, day);
  const add = () => {
    const ok = act((s, c) => addTodo(s, { title, area, date: day, min: Number(min) || 0, adhoc }, c), { silent: true });
    if (ok) setTitle('');
  };
  const fit = (() => {
    if (!plan.tasks.length && !b.scheduled) return { tone: 'muted', text: 'Add tasks and time blocks to see whether the day adds up.' };
    if (plan.tasks.length && !b.openMin) return { tone: 'jade', text: 'Every task done.' };
    if (!b.focus) return { tone: 'ember', text: `Open tasks need ${hoursText(b.openMin)}, but no focus time (deep work, learning, admin) is blocked yet.` };
    if (b.slack >= 0) return { tone: 'jade', text: `Fits: ${hoursText(b.openMin)} of tasks in ${hoursLabel(b.focus)} of focus time, ${b.slack.toFixed(1)} h spare.` };
    return { tone: 'ember', text: `Short by ${(-b.slack).toFixed(1)} h: ${hoursText(b.openMin)} of tasks, ${hoursLabel(b.focus)} of focus time. Block more or cut a task.` };
  })();
  return (
    <Panel title="Task list" action={<span className="num text-xs text-ink-muted">{done} of {plan.tasks.length} done</span>}>
      {listed.length > 0 && (
        <p className="mb-2 text-[11px] text-ink-muted">
          Drag <span className="text-ink-soft">⋮⋮</span> to rank: the top {MAIN_TASKS} are the day’s main tasks. Drag a task onto the timeline in Time blocks to put it on the clock; it moves there.
        </p>
      )}
      <ul className="flex flex-col gap-1.5">
        {listed.map(({ t, i }, k) => (
          <Fragment key={t.id}>
            {i >= MAIN_TASKS && k > 0 && listed[k - 1].i < MAIN_TASKS && <li aria-hidden="true" className="mt-1 text-[10px] uppercase tracking-wider text-ink-faint">Then, if there’s time</li>}
            <DayTaskRow
              day={day}
              task={t}
              index={i}
              above={listed[k - 1]?.t.id}
              below={listed[k + 1] ? { id: listed[k + 1].t.id, next: listed[k + 2]?.t.id ?? null } : undefined}
            />
          </Fragment>
        ))}
        {listed.length > 1 && <TaskListEnd day={day} />}
      </ul>
      {onClock.length > 0 && (
        <p className={cn('flex items-center gap-1.5 text-xs text-arc-soft', listed.length > 0 && 'mt-2')}>
          <Clock size={12} aria-hidden="true" />
          {onClock.length} task{onClock.length === 1 ? '' : 's'} on the clock ({onClock.filter((t) => t.done).length} done). Tick {onClock.length === 1 ? 'it' : 'them'} on the timeline; ✕ there brings one back here.
        </p>
      )}
      <form
        className={cn('flex flex-wrap items-center gap-2', plan.tasks.length > 0 && 'mt-3')}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="st-input h-9 min-w-0 basis-full" placeholder="Add a to-do for this day" aria-label="New task" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select aria-label="New task: Personal or Work" className="st-input h-9 min-w-0 flex-1 px-1.5 text-xs" value={area} onChange={(e) => setArea(e.target.value as TodoArea)}>
          <option value="work">Work</option>
          <option value="personal">Personal</option>
        </select>
        <input className="st-input num h-9 w-[68px] shrink-0 px-2 text-right" type="number" min={0} max={960} step={5} aria-label="New task: minutes" value={min} onChange={(e) => setMin(e.target.value)} />
        <Button type="submit" size="icon" variant="secondary" aria-label="Add task" disabled={!title.trim()}>
          <Plus size={15} />
        </Button>
        <label className="flex basis-full items-center gap-1.5 text-[11px] text-ink-muted" title="It came up unplanned (an interruption)">
          <input type="checkbox" className="h-3.5 w-3.5 accent-violet" checked={adhoc} onChange={(e) => setAdhoc(e.target.checked)} />
          <Zap size={11} className="text-ember-soft" aria-hidden="true" /> Ad-hoc: it came up today
        </label>
      </form>
      {(adh.count > 0 || rest.length > 0) && (
        <div className="mt-3 flex flex-col gap-2 rounded-lg border border-line bg-surface-2/40 px-3 py-2 text-xs">
          {adh.count > 0 && (
            <p className="flex items-center gap-1.5 text-ember-soft">
              <Zap size={12} aria-hidden="true" /> {adh.count} ad-hoc task{adh.count === 1 ? '' : 's'} today ({hoursText(adh.min)})
            </p>
          )}
          {rest.length > 0 &&
            (confirmMove ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink-soft">
                  Move {rest.length} unfinished task{rest.length === 1 ? '' : 's'} below the top 3 to {formatDay(addDays(day, 1), today).toLowerCase()}?{lecturesPassing(state, rest, addDays(day, 1)) > 0 && ` Lectures go to ${formatDay(lectureDay(addDays(day, 1)))}, the next System Design day.`}
                </span>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() => {
                    act((s, c) => replanRest(s, day, addDays(day, 1), c), { success: `Moved ${rest.length} task${rest.length === 1 ? '' : 's'} to ${formatDay(addDays(day, 1), today).toLowerCase()}` });
                    setConfirmMove(false);
                  }}
                >
                  Move
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setConfirmMove(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <button type="button" className="flex items-center gap-1.5 text-left text-ink-soft hover:text-violet-soft" onClick={() => setConfirmMove(true)}>
                <CalendarClock size={12} aria-hidden="true" /> Re-plan the rest of the day: move {rest.length} unfinished task{rest.length === 1 ? '' : 's'} below the top 3 to tomorrow
              </button>
            ))}
        </div>
      )}
      <AddFromTodos day={day} />
      <StudyPlanTasks day={day} />
      <div className="mt-4 border-t border-line pt-3">
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-ink-soft">Work still to do</span>
          <span className="num font-semibold">{hoursText(b.openMin)}</span>
        </div>
        <p className={cn('mt-1.5 text-xs', fit.tone === 'jade' ? 'text-jade' : fit.tone === 'ember' ? 'text-ember-soft' : 'text-ink-muted')}>{fit.text}</p>
      </div>
    </Panel>
  );
}

// ── Week ─────────────────────────────────────────────────────────────────

function QuestWindow({ tag, quest, short, reward }: { tag: string; quest: { objectives: ProdObjective[]; done: number; total: number; cleared: boolean }; short: string[]; reward: number }) {
  const { state } = useStore();
  return (
    <SystemWindow label={tag}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ {tag} ]</p>
          <p className="mt-1.5 text-sm text-ink-soft">
            {quest.cleared ? <span className="text-jade">Cleared.</span> : `Meet 3 of ${quest.total} to clear it.`}
            {state.settings.gamification && (
              <>
                {' '}
                Reward <span className="num text-violet-soft">+{reward} XP</span>.
              </>
            )}
          </p>
        </div>
        <Ring value={quest.done / quest.total} size={56} stroke={3} tone={quest.cleared ? 'jade' : 'arc'} label={`${quest.done} of ${quest.total} met`}>
          <span className="num text-sm font-semibold">
            {quest.done}/{quest.total}
          </span>
        </Ring>
      </div>
      <QuestSteps objectives={quest.objectives} short={short} />
    </SystemWindow>
  );
}

function DayChip({ day, onOpen }: { day: DayKey; onOpen: () => void }) {
  const { state, today } = useStore();
  const q = prodDayQuest(state, day);
  const plan = dayPlan(state, day);
  const b = dayBudget(state, day);
  const main = dayOutcomes(state, day)[0];
  const missed = day < today && !q.cleared;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors hover:border-violet/50',
          day === today ? 'border-violet/50 bg-violet/[0.06]' : 'border-line',
        )}
      >
        <div className="w-12 shrink-0">
          <p className="text-[11px] uppercase tracking-wider text-ink-muted">{shortWeekday(day)}</p>
          <p className="num text-sm font-semibold">{formatDay(day)}</p>
        </div>
        <Ring value={q.done / q.total} size={34} stroke={2.5} tone={q.perfect ? 'jade' : 'arc'} label={`${q.done} of ${q.total}`}>
          <span className="num text-[10px]">{q.done}</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className={cn('truncate text-sm', main?.text ? (main.done ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink') : 'text-ink-faint')}>{main?.text || 'No Main Quest'}</p>
          <p className="num text-[11px] text-ink-muted">
            {plan.tasks.filter((t) => t.done).length}/{plan.tasks.length} tasks · {hoursLabel(b.scheduled)} blocked
            {adhocOn(state, day).count > 0 && <span className="text-ember-soft"> · ⚡{adhocOn(state, day).count} ad-hoc</span>}
          </p>
        </div>
        {q.perfect ? <Badge tone="jade">Perfect</Badge> : q.cleared ? <Badge tone="arc">Cleared</Badge> : missed && q.planned ? <Badge tone="rose">Missed</Badge> : null}
      </button>
    </li>
  );
}

function WeekView({ day, setDay, openDay }: { day: DayKey; setDay: (d: DayKey) => void; openDay: (d: DayKey) => void }) {
  const { state, act, today } = useStore();
  const start = startOfWeek(day);
  const raid = weeklyRaid(state, day);
  const wp = weekPlan(state, day);
  const silent = { silent: true } as const;
  return (
    <div className="flex flex-col gap-5">
      <Header
        tag="WEEKLY PLAN"
        title={`Week of ${formatDay(start)} – ${formatDay(addDays(start, 6))}`}
        sub={start === startOfWeek(today) ? 'This week' : undefined}
        nav={<PeriodNav unit="week" isNow={start === startOfWeek(today)} onPrev={() => setDay(addDays(start, -7))} onNext={() => setDay(addDays(start, 7))} onNow={() => setDay(today)} />}
      />
      <QuestWindow tag="WEEKLY RAID" quest={raid} short={['Plan', 'Discipline', 'Execute', 'Review']} reward={PROD_XP.raidCleared} />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <Panel title="This week’s focus">
            <CommitInput
              value={wp.theme}
              placeholder="One line: what is this week about?"
              aria-label="Week theme"
              className="mb-4"
              onCommit={(v) => act((s, c) => setPeriodText(s, 'week', day, 'theme', v, c), silent)}
            />
            <p className="st-label mb-2.5">Three outcomes for the week</p>
            <OutcomeList scope="week" day={day} outcomes={wp.outcomes} placeholders={['The result that would make this week a win', 'Second outcome', 'Third outcome']} />
          </Panel>
          <Panel title="Weekly review" action={<GuidedReviewButton kind="week" day={day} />}>
            <ReviewFields
              fields={[
                { key: 'wins', label: 'Wins this week', placeholder: 'What actually got done' },
                { key: 'blocked', label: 'What got in the way?', placeholder: 'Patterns, not excuses' },
                { key: 'next', label: 'Next week’s focus', placeholder: 'One change for next week' },
              ]}
              values={wp.review as unknown as Record<string, string>}
              onCommit={(k, v) => act((s, c) => setPeriodText(s, 'week', day, k as 'wins', v, c), silent)}
            />
          </Panel>
        </div>
        <Panel
          title={`Days · ${raid.clearedDays} of ${WEEK_DAYS_TO_CLEAR} cleared`}
          className="lg:col-span-5"
          action={(() => {
            const w = daysBetween(start, addDays(start, 6)).map((d) => adhocOn(state, d));
            const n = w.reduce((a, x) => a + x.count, 0);
            return n ? <span className="num text-[11px] text-ember-soft" title="Tasks that came up unplanned this week">⚡ {n} ad-hoc · {hoursText(w.reduce((a, x) => a + x.min, 0))}</span> : undefined;
          })()}
        >
          <ul className="flex flex-col gap-2">
            {daysBetween(start, addDays(start, 6)).map((d) => (
              <DayChip key={d} day={d} onOpen={() => openDay(d)} />
            ))}
          </ul>
        </Panel>
      </div>
      <WeekPlanSection day={day} openDay={openDay} />
    </div>
  );
}

// ── Month ────────────────────────────────────────────────────────────────

function MonthView({ day, setDay, openDay, openWeek }: { day: DayKey; setDay: (d: DayKey) => void; openDay: (d: DayKey) => void; openWeek: (d: DayKey) => void }) {
  const { state, act, today } = useStore();
  const first = startOfMonth(day);
  const last = endOfMonth(day);
  const gate = monthlyGate(state, day);
  const mp = monthPlan(state, day);
  const silent = { silent: true } as const;
  const gridStart = startOfWeek(first);
  const cells = daysBetween(gridStart, addDays(startOfWeek(last), 6));
  const weeks = cells.filter((_, i) => i % 7 === 0);
  return (
    <div className="flex flex-col gap-5">
      <Header
        tag="MONTHLY PLAN"
        title={parseDayKey(first).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        sub={first === startOfMonth(today) ? 'This month' : undefined}
        nav={<PeriodNav unit="month" isNow={first === startOfMonth(today)} onPrev={() => setDay(addMonths(first, -1))} onNext={() => setDay(addMonths(first, 1))} onNow={() => setDay(today)} />}
      />
      <QuestWindow tag="MONTHLY GATE" quest={gate} short={['Plan', 'Discipline', 'Execute', 'Review']} reward={PROD_XP.gateCleared} />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <Panel title="This month’s focus">
            <CommitInput
              value={mp.theme}
              placeholder="One line: what is this month about?"
              aria-label="Month theme"
              className="mb-4"
              onCommit={(v) => act((s, c) => setPeriodText(s, 'month', day, 'theme', v, c), silent)}
            />
            <p className="st-label mb-2.5">Three outcomes for the month</p>
            <OutcomeList scope="month" day={day} outcomes={mp.outcomes} placeholders={['The milestone this month is for', 'Second outcome', 'Third outcome']} />
          </Panel>
          <Panel title="Monthly review" action={<GuidedReviewButton kind="month" day={day} />}>
            <ReviewFields
              fields={[
                { key: 'wins', label: 'Wins this month', placeholder: 'Milestones reached' },
                { key: 'blocked', label: 'What got in the way?', placeholder: 'What to protect against' },
                { key: 'next', label: 'Next month’s focus', placeholder: 'The one thing to change' },
              ]}
              values={mp.review as unknown as Record<string, string>}
              onCommit={(k, v) => act((s, c) => setPeriodText(s, 'month', day, k as 'wins', v, c), silent)}
            />
          </Panel>
        </div>
        <div className="flex flex-col gap-5 lg:col-span-5">
          <Panel title={`Days · ${gate.clearedDays} of ${MONTH_DAYS_TO_CLEAR} cleared`}>
            <div className="grid grid-cols-7 gap-1.5 text-center" role="grid" aria-label={`${monthYear(first)} days`}>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
                <span key={w} className="text-[10px] uppercase tracking-wider text-ink-faint">
                  {w}
                </span>
              ))}
              {cells.map((d) => {
                const inMonth = d >= first && d <= last;
                const q = prodDayQuest(state, d);
                const tone = q.perfect ? 'border-jade/60 bg-jade/20 text-jade' : q.cleared ? 'border-arc-soft/60 bg-arc/15 text-arc-soft' : d < today && q.planned ? 'border-rose/40 bg-rose/10 text-rose' : q.planned ? 'border-violet/40 text-ink' : 'border-line text-ink-muted';
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => openDay(d)}
                    title={`${formatDay(d)}: ${q.done}/${q.total}${q.perfect ? ' · perfect' : q.cleared ? ' · cleared' : ''}`}
                    className={cn('num aspect-square rounded-md border text-xs transition-colors hover:border-violet', tone, !inMonth && 'opacity-30', d === today && 'ring-1 ring-violet-soft')}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-ink-muted">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-jade/50" aria-hidden="true" /> Perfect</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-arc/50" aria-hidden="true" /> Cleared</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose/40" aria-hidden="true" /> Planned, not cleared</span>
            </div>
          </Panel>
          <Panel title="Weekly Raids">
            <ul className="flex flex-col divide-y divide-line/60">
              {weeks.map((w) => {
                const r = weeklyRaid(state, w);
                const wp = weekPlan(state, w);
                return (
                  <li key={w}>
                    <button type="button" onClick={() => openWeek(w)} className="flex w-full items-center gap-3 py-2.5 text-left hover:text-violet-soft">
                      <span className="num w-28 shrink-0 text-xs text-ink-soft">
                        {formatDay(w)} – {formatDay(addDays(w, 6))}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">{wp.theme || wp.outcomes[0]?.text || <span className="text-ink-faint">Not planned</span>}</span>
                      {r.cleared ? <Badge tone="jade">Cleared</Badge> : <span className="num text-[11px] text-ink-muted">{r.done}/{r.total}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>
      <MonthPlanSection day={day} openDay={openDay} />
    </div>
  );
}

// ── Status ───────────────────────────────────────────────────────────────

function StatusView() {
  const { state, act } = useStore();
  const prod = useProd();
  const p = state.productivity;
  const earned = prod.achievements.filter((a) => a.earned).length;
  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <SystemWindow label="Status" className="self-start lg:col-span-5">
        <p className="num text-xs tracking-[0.18em] text-arc-soft">[ STATUS ]</p>
        <div className="mt-3 flex items-center gap-4">
          <Ring value={prod.level.progress} size={72} stroke={3} tone="arc" label={`Productivity level ${prod.level.level}`}>
            <div className="flex flex-col items-center leading-none">
              <span className="text-[9px] uppercase tracking-widest text-ink-muted">Lv</span>
              <span className="num text-xl font-semibold">{prod.level.level}</span>
            </div>
          </Ring>
          <div className="min-w-0">
            <p className="text-lg font-semibold">{prod.rank.name}</p>
            <p className="text-xs text-ink-muted">{prod.rank.blurb}</p>
            <p className="num mt-1 text-xs text-ink-soft">
              {prod.level.intoLevel.toLocaleString()} / {prod.level.forNext.toLocaleString()} XP to Lv {prod.level.level + 1}
            </p>
          </div>
        </div>
        {prod.nextRank && <p className="mt-2 text-[11px] text-ink-muted">{prod.nextRank.name} at level {prod.nextRank.minLevel}.</p>}
        <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4">
          {[
            { k: 'Streak', v: prod.streak, sub: `best ${prod.bestStreak}`, icon: true },
            { k: 'Cleared', v: prod.clearedDays, sub: 'days' },
            { k: 'Perfect', v: prod.perfectDays, sub: 'days' },
            { k: 'Raids', v: prod.raidsCleared, sub: 'weeks cleared' },
            { k: 'Gates', v: prod.gatesCleared, sub: 'months cleared' },
            { k: 'Badges', v: earned, sub: `of ${prod.achievements.length}` },
          ].map((x) => (
            <div key={x.k}>
              <dt className="st-label">{x.k}</dt>
              <dd className="num mt-1 flex items-center gap-1 text-lg font-semibold">
                {x.icon && <Flame size={15} className={prod.streak ? 'text-ember' : 'text-ink-faint'} aria-hidden="true" />}
                {x.v}
              </dd>
              <p className="num text-[11px] text-ink-muted">{x.sub}</p>
            </div>
          ))}
        </dl>
        <p className="st-label mb-2 mt-4">XP by source · {prod.xp.toLocaleString()} total</p>
        <ul className="flex flex-col gap-2">
          {prod.sources.map((s) => (
            <li key={s.label} className="flex items-center gap-3 text-sm">
              <span className="w-32 shrink-0 text-ink-soft">{s.label}</span>
              <Bar value={prod.xp ? s.xp / prod.xp : 0} tone="arc" className="flex-1" label={`${s.label} XP`} />
              <span className="num w-14 shrink-0 text-right text-xs text-ink-muted">{s.xp}</span>
            </li>
          ))}
        </ul>
        <p className="st-label mb-2 mt-5">Ranks</p>
        <p className="text-[11px] leading-relaxed text-ink-muted">{LIFE_RANKS.map((r) => `${r.name.replace(' Hunter', '')} (Lv ${r.minLevel})`).join(' · ')}</p>
      </SystemWindow>

      <div className="flex flex-col gap-5 lg:col-span-7">
        <Panel title={`Achievements · ${earned} of ${prod.achievements.length}`}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {prod.achievements.map((a) => (
              <li key={a.def.id} className={cn('rounded-lg border px-3 py-2.5', a.earned ? 'border-violet/40 bg-violet/[0.07]' : 'border-line')}>
                <div className="flex items-center gap-2">
                  <Award size={14} className={a.earned ? 'text-violet-soft' : 'text-ink-faint'} aria-hidden="true" />
                  <p className={cn('text-sm font-medium', !a.earned && 'text-ink-soft')}>{a.def.name}</p>
                  <span className="num ml-auto text-[11px] text-ink-muted">+{PROD_XP.achievement * (a.def.reward ?? 1)}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-muted">{a.def.description}</p>
                {!a.earned && <Bar value={a.current / a.target} tone="muted" className="mt-2" label={`${a.def.name} progress`} />}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="How XP is earned">
          <ul className="grid gap-x-6 gap-y-1.5 text-xs text-ink-soft sm:grid-cols-2">
            <li>Day cleared ({PROD_CLEAR_AT} of 5) <span className="num text-violet-soft">+{PROD_XP.questCleared}</span>, perfect <span className="num text-violet-soft">+{PROD_XP.questPerfect}</span></li>
            <li>Each outcome achieved <span className="num text-violet-soft">+{PROD_XP.outcome}</span></li>
            <li>Each task done <span className="num text-violet-soft">+{PROD_XP.task}</span> (up to {PROD_XP.taskCap} a day)</li>
            <li>Each hour kept as planned <span className="num text-violet-soft">+{PROD_XP.blockKept}</span></li>
            <li>Evening review <span className="num text-violet-soft">+{PROD_XP.review}</span></li>
            <li>Week planned <span className="num text-violet-soft">+{PROD_XP.weekPlanned}</span>, outcome <span className="num text-violet-soft">+{PROD_XP.weekOutcome}</span>, review <span className="num text-violet-soft">+{PROD_XP.weekReview}</span></li>
            <li>Weekly Raid cleared ({WEEK_DAYS_TO_CLEAR}+ days and 3 of 4) <span className="num text-violet-soft">+{PROD_XP.raidCleared}</span></li>
            <li>Month planned <span className="num text-violet-soft">+{PROD_XP.monthPlanned}</span>, outcome <span className="num text-violet-soft">+{PROD_XP.monthOutcome}</span>, review <span className="num text-violet-soft">+{PROD_XP.monthReview}</span></li>
            <li>Monthly Gate cleared ({MONTH_DAYS_TO_CLEAR}+ days and 3 of 4) <span className="num text-violet-soft">+{PROD_XP.gateCleared}</span></li>
            <li>Block step needs {MIN_BLOCKS}+ hours with a purpose</li>
          </ul>
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-ink-muted">
            <TriangleAlert size={12} className="mt-px shrink-0" aria-hidden="true" />
            XP is worked out from your plans, so unticking something takes its XP back. It is separate from interview-prep XP and the Life System.
          </p>
        </Panel>
        <Panel title="Your day">
          <div className="grid gap-4 sm:grid-cols-3">
            <SettingNumber label="Hours a day (default)" value={p?.hoursPerDay ?? 8} min={1} max={18} step={0.5} onCommit={(v) => act((s) => setProductivitySettings(s, { hoursPerDay: v }), { success: 'Saved' })} />
            <SettingNumber label="Clock starts at" value={p?.startHour ?? 6} min={0} max={22} step={1} suffix=":00" onCommit={(v) => act((s) => setProductivitySettings(s, { startHour: v }), { success: 'Saved' })} />
            <SettingNumber label="Clock ends at" value={p?.endHour ?? 21} min={1} max={23} step={1} suffix=":00" onCommit={(v) => act((s) => setProductivitySettings(s, { endHour: v }), { success: 'Saved' })} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function SettingNumber({ label, value, min, max, step, suffix, onCommit }: { label: string; value: number; min: number; max: number; step: number; suffix?: string; onCommit: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-ink-soft">{label}</span>
      <span className="flex items-center gap-1.5">
        <CommitInput type="number" min={min} max={max} step={step} value={String(value)} className="num h-9 w-24" onCommit={(v) => onCommit(Number(v))} />
        {suffix && <span className="num text-xs text-ink-muted">{suffix}</span>}
      </span>
    </label>
  );
}
