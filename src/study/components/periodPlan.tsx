import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarPlus, Check, Diamond, Flag, ListPlus, Plane, Plus, Star, Trash2 } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { EVENT_KINDS, TONE_HEX, type EventKind, type LifeGoal, type Milestone } from '../domain/lifePlan';
import { byImportance, lifePlanOf, monthEnd, monthStart } from '../engine/lifePlan';
import { readPlan } from '../engine/lifePlanRead';
import { addEvent, carryMilestones, deleteEvent, eventsBetween, monthReport, planTaskFor, prioritizeMilestone, tickMilestone, weekReport, weekTrend } from '../engine/periods';
import { addDays, daysBetween, formatDay, parseDayKey, shortWeekday, startOfWeek } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Panel } from './ui';
import { AreaDot, GoalProgress, StatusBadge, priorityLabel, useOpenGoal } from './lifePlan';

/**
 * The life plan inside the Planner's Month and Week views: the goals and milestones of the period,
 * a calendar, and planned against done. Read from the Goals page's data and the Planner's own tasks.
 */

const hours = (min: number) => (min >= 60 ? `${(min / 60).toFixed(min % 60 ? 1 : 0)} h` : `${min} min`);

function MilestoneTick({ m, size = 'md' }: { m: Milestone; size?: 'sm' | 'md' }) {
  const { act } = useStore();
  // Done because its linked study work is done: nothing to tick here.
  const auto = !!m.auto?.done;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!m.doneAt}
      aria-label={m.doneAt ? `${m.title}: not done` : `${m.title}: done`}
      disabled={auto}
      title={auto ? `Done from your study work: ${m.auto!.detail}` : m.auto ? `Linked to study work: ${m.auto.detail}` : undefined}
      onClick={() => act((s, c) => tickMilestone(s, m.id, !m.doneAt, c), { success: m.doneAt ? undefined : `Milestone done · ${m.title}`, silent: !!m.doneAt })}
      className={cn('grid shrink-0 place-items-center rounded-md border-[1.5px] transition-colors', size === 'sm' ? 'h-4 w-4' : 'h-5 w-5', m.doneAt ? 'border-jade bg-jade/80 text-white' : 'border-line-strong hover:border-violet-soft')}
    >
      {m.doneAt && <Check size={size === 'sm' ? 10 : 12} strokeWidth={3} />}
    </button>
  );
}

// ── Month ────────────────────────────────────────────────────────────────

export function MonthPlanSection({ day, openDay }: { day: string; openDay: (d: string) => void }) {
  const { state, act, today } = useStore();
  const p = lifePlanOf(state);
  const month = day.slice(0, 7);
  const r = useMemo(() => monthReport(state, month, today), [state, month, today]);
  const openGoal = useOpenGoal();
  const goals = [...r.goals].sort(byImportance);
  const msOf = (g: LifeGoal) => r.milestones.filter((x) => x.goal.id === g.id);
  const area = (id: string) => p.areas.find((a) => a.id === id);
  const past = monthEnd(month) < today;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Flag size={13} aria-hidden="true" /> This month’s goals
            </span>
          }
          className="lg:col-span-7"
        >
          {goals.length === 0 ? (
            <p className="text-sm text-ink-muted">No goals run this month. Add goals on the Goals page and give them milestones for this month.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line/60">
              {goals.map((v) => (
                <li key={v.goal.id} className="flex flex-col gap-2 py-3 first:pt-0">
                  <button type="button" onClick={() => openGoal(v.goal.id)} className="flex items-center gap-2 text-left hover:text-violet-soft">
                    <AreaDot area={v.area} />
                    <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', v.status === 'done' && 'text-ink-muted line-through')}>{v.goal.title}</span>
                    <span className="hidden text-[11px] text-ink-muted sm:inline">{priorityLabel(v.goal.priority)}</span>
                    <StatusBadge status={v.status} />
                  </button>
                  <GoalProgress v={v} />
                  <p className="flex flex-wrap gap-x-3 text-[11px] text-ink-muted">
                    <span>Target {formatDay(v.goal.target, today).toLowerCase()}</span>
                    {v.goal.outcome && <span className="truncate">Done looks like: {v.goal.outcome}</span>}
                  </p>
                  {msOf(v.goal).length > 0 ? (
                    <ul className="flex flex-col gap-1 pl-4">
                      {msOf(v.goal).map(({ m }) => (
                        <li key={m.id} className="flex items-center gap-2 text-sm">
                          <MilestoneTick m={m} size="sm" />
                          <span className={cn('min-w-0 flex-1 truncate', m.doneAt && 'text-ink-muted line-through')}>{m.title}</span>
                          <span className={cn('shrink-0 text-[11px]', !m.doneAt && m.due < today ? 'text-rose' : 'text-ink-muted')}>{formatDay(m.due, today)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    v.status !== 'done' && <p className="pl-4 text-[11px] text-ember-soft">No milestone this month for this goal.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="flex flex-col gap-5 lg:col-span-5">
          <Panel title={past ? 'Planned vs done' : 'Planned vs done so far'}>
            <div className="flex flex-col gap-3">
              <Ratio label="Milestones" done={r.milestonesDone} of={r.milestones.length} />
              <Ratio label="Month outcomes" done={r.outcomesDone} of={r.outcomesSet} />
              <Ratio label="Planner tasks" done={r.tasksDone} of={r.tasksPlanned} />
            </div>
            {r.byArea.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <p className="st-label mb-2">Milestones by area</p>
                <ul className="flex flex-col gap-2">
                  {r.byArea.map((a) => (
                    <li key={a.areaId} className="flex items-center gap-2 text-xs">
                      <AreaDot area={area(a.areaId)} />
                      <span className="w-32 shrink-0 truncate text-ink-soft">{area(a.areaId)?.name ?? 'Area'}</span>
                      <Bar value={a.done / a.due} tone="jade" label={`${a.done} of ${a.due}`} />
                      <span className="num w-8 shrink-0 text-right text-ink-muted">
                        {a.done}/{a.due}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
          {(r.carry.length > 0 || r.achievements.length > 0) && (
            <Panel title={r.carry.length ? 'Carry forward' : 'Achieved this month'}>
              {r.carry.length > 0 && (
                <>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {r.carry.map(({ m, goal }) => (
                      <li key={m.id} className="flex items-center gap-2">
                        <MilestoneTick m={m} size="sm" />
                        <span className="min-w-0 flex-1 truncate">{m.title}</span>
                        <span className="hidden max-w-[40%] truncate text-[11px] text-ink-faint sm:block">{goal.title}</span>
                      </li>
                    ))}
                  </ul>
                  <Button size="sm" variant="secondary" className="mt-3" onClick={() => act((s) => carryMilestones(s, r.carry.map((x) => x.m.id)), { success: `Moved ${r.carry.length} to next month` })}>
                    Move {r.carry.length === 1 ? 'it' : `all ${r.carry.length}`} to next month <ArrowRight size={13} aria-hidden="true" />
                  </Button>
                </>
              )}
              {r.achievements.length > 0 && (
                <div className={cn(r.carry.length > 0 && 'mt-4 border-t border-line pt-3')}>
                  {r.carry.length > 0 && <p className="st-label mb-2">Achieved this month</p>}
                  <ul className="flex flex-col gap-1 text-sm">
                    {r.achievements.slice(0, 8).map((a, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <Star size={12} className="shrink-0 text-jade" aria-hidden="true" /> <span className="truncate">{a}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>

      <MonthCalendar month={month} openDay={openDay} />
    </div>
  );
}

function Ratio({ label, done, of }: { label: string; done: number; of: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-ink-soft">{label}</span>
        <span className="num text-ink">{of ? `${done} / ${of} · ${Math.round((done / of) * 100)}%` : <span className="text-ink-faint">none planned</span>}</span>
      </div>
      <Bar className="mt-1.5" value={of ? done / of : 0} tone={of && done === of ? 'jade' : 'arc'} label={`${label}: ${done} of ${of}`} />
    </div>
  );
}

const KIND_DOT: Record<EventKind, string> = { event: 'bg-violet-soft', deadline: 'bg-rose', payment: 'bg-ember', trip: 'bg-arc' };

/** The month as a calendar: milestones, goal targets and events on their days; click a day to plan it. */
function MonthCalendar({ month, openDay }: { month: string; openDay: (d: string) => void }) {
  const { state, act, today } = useStore();
  const p = readPlan(state, today);
  const first = monthStart(month);
  const last = monthEnd(month);
  const cells = daysBetween(startOfWeek(first), addDays(startOfWeek(last), 6));
  const events = eventsBetween(state, first, last);
  const [form, setForm] = useState({ date: today.startsWith(month) ? today : first, title: '', kind: 'event' as EventKind, areaId: '' });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (act((s, c) => addEvent(s, { date: form.date, title: form.title, kind: form.kind, areaId: form.areaId || undefined }, c), { success: 'Added to the calendar' })) setForm({ ...form, title: '' });
  };

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <CalendarPlus size={13} aria-hidden="true" /> Month calendar
        </span>
      }
    >
      <div className="overflow-x-auto">
        <div className="grid min-w-[640px] grid-cols-7 gap-1">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
            <span key={w} className="pb-1 text-center text-[10px] uppercase tracking-wider text-ink-faint">
              {w}
            </span>
          ))}
          {cells.map((d) => {
            const inMonth = d >= first && d <= last;
            const ms = p.milestones.filter((m) => m.due === d && p.goals.some((g) => g.id === m.goalId && g.state !== 'dropped' && g.state !== 'archived'));
            const targets = p.goals.filter((g) => g.target === d && g.state !== 'dropped' && g.state !== 'archived');
            const ev = events.filter((x) => x.date === d);
            const tasks = dayPlan(state, d);
            return (
              <div key={d} className={cn('flex min-h-[88px] flex-col gap-0.5 rounded-lg border p-1.5', inMonth ? 'border-line bg-surface-2/30' : 'border-transparent opacity-35', d === today && 'border-violet/60 bg-violet/[0.06]')}>
                <button type="button" onClick={() => openDay(d)} className="flex items-center justify-between text-left" title="Open this day in the Planner">
                  <span className={cn('num text-xs', d === today ? 'font-semibold text-violet-soft' : 'text-ink-soft')}>{Number(d.slice(8))}</span>
                  {tasks.total > 0 && (
                    <span className={cn('num text-[10px]', tasks.done === tasks.total ? 'text-jade' : 'text-ink-faint')}>
                      {tasks.done}/{tasks.total}
                    </span>
                  )}
                </button>
                {p.trips
                  .filter((t) => !t.cancelled && t.start <= d && t.end >= d)
                  .map((t) => (
                    <span key={t.id} className="flex items-center gap-1 truncate rounded px-1 text-[10px] text-white" style={{ background: '#0ea5e9cc' }} title={`Trip: ${t.name}`}>
                      <Plane size={9} className="shrink-0" aria-hidden="true" /> <span className="truncate">{t.name}</span>
                    </span>
                  ))}
                {targets.map((g) => (
                  <span key={g.id} className="flex items-center gap-1 truncate rounded bg-violet/15 px-1 text-[10px] text-violet-soft" title={`Goal target: ${g.title}`}>
                    <Flag size={9} className="shrink-0" aria-hidden="true" /> <span className="truncate">{g.title}</span>
                  </span>
                ))}
                {ms.map((m) => {
                  const g = p.goals.find((x) => x.id === m.goalId);
                  const a = p.areas.find((x) => x.id === g?.areaId);
                  return (
                    <span key={m.id} className={cn('flex items-center gap-1 truncate text-[10px]', m.doneAt ? 'text-ink-faint line-through' : !m.doneAt && m.due < today ? 'text-rose' : 'text-ink-soft')} title={`Milestone: ${m.title}${g ? ` (${g.title})` : ''}`}>
                      <Diamond size={9} className="shrink-0" style={{ color: a ? TONE_HEX[a.tone] : undefined }} aria-hidden="true" /> <span className="truncate">{m.title}</span>
                    </span>
                  );
                })}
                {ev.map((x) => (
                  <span key={x.id} className="group flex items-center gap-1 truncate text-[10px] text-ink-soft" title={`${EVENT_KINDS.find((k) => k.id === x.kind)?.label}: ${x.title}`}>
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', KIND_DOT[x.kind])} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{x.title}</span>
                    <button type="button" onClick={() => window.confirm(`Remove “${x.title}” from the calendar?`) && act((s) => deleteEvent(s, x.id), { success: 'Removed' })} aria-label={`Remove ${x.title}`} className="hidden shrink-0 text-ink-faint hover:text-rose group-hover:block">
                      <Trash2 size={10} />
                    </button>
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <input type="date" className="st-input num h-9 w-40" value={form.date} onChange={(e) => e.target.value && setForm({ ...form, date: e.target.value })} aria-label="Date" />
        <input className="st-input h-9 min-w-0 flex-[1_1_200px]" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Add a birthday, bill, deadline or trip day" aria-label="What" />
        <select className="st-input h-9 w-32" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as EventKind })} aria-label="Kind">
          {EVENT_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <select className="st-input h-9 w-48" value={form.areaId} onChange={(e) => setForm({ ...form, areaId: e.target.value })} aria-label="Life area">
          <option value="">No life area</option>
          {p.areas
            .filter((a) => !a.archived)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
        <Button size="sm" variant="secondary" type="submit" className="h-9" disabled={!form.title.trim()}>
          <Plus size={14} aria-hidden="true" /> Add
        </Button>
      </form>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1">
          <Diamond size={10} aria-hidden="true" /> Milestone
        </span>
        <span className="flex items-center gap-1">
          <Flag size={10} aria-hidden="true" /> Goal target
        </span>
        {EVENT_KINDS.map((k) => (
          <span key={k.id} className="flex items-center gap-1">
            <span className={cn('h-1.5 w-1.5 rounded-full', KIND_DOT[k.id])} aria-hidden="true" /> {k.label}
          </span>
        ))}
        <span className="sm:ml-auto">Numbers: Planner tasks done / planned. Click a day to plan it.</span>
      </p>
    </Panel>
  );
}

const dayPlan = (state: ReturnType<typeof useStore>['state'], d: string) => {
  const t = state.productivity?.days[d]?.tasks ?? [];
  return { total: t.length, done: t.filter((x) => x.done).length };
};

// ── Week ─────────────────────────────────────────────────────────────────

export function WeekPlanSection({ day, openDay }: { day: string; openDay: (d: string) => void }) {
  const { state, act, today } = useStore();
  const p = readPlan(state, today);
  const start = startOfWeek(day);
  const end = addDays(start, 6);
  const r = useMemo(() => weekReport(state, start, today), [state, start, today]);
  const trend = useMemo(() => weekTrend(state, start, today), [state, start, today]);
  const goalOf = (m: Milestone) => p.goals.find((g) => g.id === m.goalId);
  const areaOf = (m: Milestone) => p.areas.find((a) => a.id === goalOf(m)?.areaId);
  // Deadlines this week, plus overdue ones still open (when looking at this week).
  const isCurrent = start === startOfWeek(today);
  const due = [
    ...(isCurrent ? p.milestones.filter((m) => !m.doneAt && m.due < start) : []),
    ...p.milestones.filter((m) => m.due >= start && m.due <= end),
  ].filter((m) => {
    const g = goalOf(m);
    return g && g.state === 'active' && !g.doneAt;
  });
  const links = p.weekLinks[start] ?? [];
  const pct = r.planned ? Math.round((r.completed / r.planned) * 100) : null;
  const max = Math.max(1, ...r.days.map((d) => d.tasksPlanned + d.milestones.length));
  const totalMin = r.timeByArea.reduce((n, x) => n + x.min, 0);

  return (
    <div className="flex flex-col gap-5">
      <Panel title="The week, day by day">
        <div className="grid grid-cols-7 gap-1.5">
          {r.days.map((d) => {
            const planned = d.tasksPlanned + d.milestones.length;
            const done = d.tasksDone + d.milestones.filter((x) => x.m.doneAt).length;
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => openDay(d.day)}
                className={cn('flex min-h-[132px] flex-col gap-1 rounded-lg border p-1.5 text-left transition-colors hover:border-violet/50', d.day === today ? 'border-violet/60 bg-violet/[0.06]' : 'border-line bg-surface-2/30')}
              >
                <span className="text-[10px] uppercase tracking-wider text-ink-muted">{shortWeekday(d.day)}</span>
                <span className={cn('num text-sm font-semibold', d.day === today && 'text-violet-soft')}>{Number(d.day.slice(8))}</span>
                {/* Planned (outline) vs done (fill). */}
                <span className="relative mt-auto h-14 w-full" aria-label={`${done} of ${planned} done`} role="img">
                  <span className="absolute bottom-0 left-1/2 w-3 -translate-x-1/2 rounded-sm border border-line-strong" style={{ height: `${(planned / max) * 100}%` }} />
                  <span className={cn('absolute bottom-0 left-1/2 w-3 -translate-x-1/2 rounded-sm', d.day < today && done < planned ? 'bg-ember/80' : 'bg-jade/80')} style={{ height: `${(done / max) * 100}%` }} />
                </span>
                <span className="num text-center text-[10px] text-ink-muted">{planned ? `${done}/${planned}` : '—'}</span>
                {d.milestones.slice(0, 2).map(({ m }) => (
                  <span key={m.id} className={cn('flex items-center gap-1 truncate text-[10px]', m.doneAt ? 'text-ink-faint line-through' : 'text-ink-soft')}>
                    <Diamond size={9} className="shrink-0" style={{ color: areaOf(m) ? TONE_HEX[areaOf(m)!.tone] : undefined }} aria-hidden="true" />
                    <span className="truncate">{m.title}</span>
                  </span>
                ))}
                {d.events.slice(0, 2).map((x) => (
                  <span key={x.id} className="flex items-center gap-1 truncate text-[10px] text-ink-soft">
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', KIND_DOT[x.kind])} aria-hidden="true" />
                    <span className="truncate">{x.title}</span>
                  </span>
                ))}
                {(d.studyMin > 0 || d.workoutMin > 0) && (
                  <span className="truncate text-[10px] text-ink-faint">
                    {[d.studyMin ? `${hours(d.studyMin)} study` : '', d.workoutMin ? 'gym' : ''].filter(Boolean).join(' · ')}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">Bars: planned tasks and milestones (outline) against done (fill). Click a day to plan it.</p>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Deadlines this week" className="lg:col-span-7">
          {due.length === 0 ? (
            <p className="text-sm text-ink-muted">No milestones due this week{isCurrent ? ' and nothing overdue' : ''}.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {due
                .sort((a, b) => a.due.localeCompare(b.due))
                .map((m) => {
                  const g = goalOf(m)!;
                  const linked = links.includes(m.id);
                  return (
                    <li key={m.id} className="flex items-center gap-2.5 text-sm">
                      <MilestoneTick m={m} />
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate', m.doneAt && 'text-ink-muted line-through')}>{m.title}</span>
                        <span className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                          <AreaDot area={areaOf(m)} className="h-2 w-2" />
                          <span className="truncate">{g.title}</span>
                          <span className={cn(!m.doneAt && m.due < today && 'text-rose')}>· {m.due < start ? 'overdue' : formatDay(m.due, today).toLowerCase()}</span>
                        </span>
                      </span>
                      {!m.doneAt && (
                        <>
                          <button
                            type="button"
                            disabled={linked}
                            onClick={() => act((s, c) => prioritizeMilestone(s, start, m.id, c), { success: 'Made a priority for the week' })}
                            title={linked ? 'One of this week’s three priorities' : 'Make it one of this week’s three priorities'}
                            aria-label={`Make ${m.title} a week priority`}
                            className={cn('grid h-8 w-8 place-items-center rounded-lg', linked ? 'text-violet-soft' : 'text-ink-muted hover:bg-surface-2 hover:text-ink')}
                          >
                            <Star size={15} className={linked ? 'fill-current' : undefined} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => act((s, c) => planTaskFor(s, m.id, day >= today ? day : today, c), { success: `Task planned for ${formatDay(day >= today ? day : today, today).toLowerCase()}` })}
                            title="Plan a task for it (it then counts as time for this goal’s area)"
                            aria-label={`Plan a task for ${m.title}`}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink"
                          >
                            <ListPlus size={15} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
          <p className="mt-3 text-[11px] text-ink-muted">★ makes a milestone one of the week’s three priorities: ticking either ticks both. The list icon plans a task for it on the day you’re looking at.</p>
        </Panel>

        <Panel title="Planned vs actual" className="lg:col-span-5">
          <dl className="grid grid-cols-3 gap-3 text-center">
            <Stat label="Planned" value={r.planned} />
            <Stat label="Done" value={r.completed} tone="text-jade" />
            <Stat label="Done %" value={pct === null ? '—' : `${pct}%`} tone="text-violet-soft" />
            <Stat label="Missed" value={r.missed} tone={r.missed ? 'text-rose' : undefined} hint="Planned on days already gone, not done" />
            <Stat label="To carry" value={r.open} tone={r.open ? 'text-ember-soft' : undefined} hint="Still open: carry it to next week or drop it" />
            <Stat label="Milestones" value={`${r.milestonesDone}/${r.milestonesDue}`} tone="text-arc-soft" />
          </dl>
          <div className="mt-4 border-t border-line pt-3">
            <p className="st-label mb-2">Last 8 weeks</p>
            <Trend data={trend} />
          </div>
        </Panel>
      </div>

      <Panel title="Time by life area">
        {r.timeByArea.length === 0 ? (
          <p className="text-sm text-ink-muted">No time logged this week yet. Study sessions, workouts and done tasks (with estimates) count here; tasks planned for a milestone count for its goal’s area.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {r.timeByArea.map((x) => {
              const a = p.areas.find((y) => y.id === x.areaId);
              return (
                <li key={x.key} className="flex items-center gap-3 text-sm">
                  <span className="flex w-56 shrink-0 items-center gap-2 truncate">
                    {a ? <AreaDot area={a} /> : <span className="h-2.5 w-2.5 rounded-full bg-ink-faint" aria-hidden="true" />}
                    <span className="truncate">{x.label}</span>
                  </span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span className="block h-full rounded-full" style={{ width: `${(x.min / totalMin) * 100}%`, background: a ? TONE_HEX[a.tone] : '#64748b' }} />
                  </span>
                  <span className="num w-20 shrink-0 text-right text-xs text-ink-soft">{hours(x.min)}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-ink-muted">From study sessions, workouts and done Planner tasks. Week of {formatDay(start)} – {formatDay(end)}.</p>
      </Panel>
    </div>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: number | string; tone?: string; hint?: string }) {
  return (
    <div title={hint}>
      <dt className="text-[11px] text-ink-muted">{label}</dt>
      <dd className={cn('num text-lg font-semibold', tone)}>{value}</dd>
    </div>
  );
}

/** Completion rate per week as bars, with milestones done as a dot count above each. */
function Trend({ data }: { data: { start: string; rate: number | null; milestones: number; planned: number }[] }) {
  const { today } = useStore();
  const w = 280;
  const h = 72;
  const bw = w / data.length;
  const rated = data.filter((d) => d.rate !== null);
  const avg = rated.length ? rated.reduce((n, d) => n + (d.rate ?? 0), 0) / rated.length : null;
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h + 16}`} className="w-full" role="img" aria-label={`Done share per week for the last ${data.length} weeks${avg !== null ? `, average ${Math.round(avg * 100)}%` : ''}`}>
        {avg !== null && <line x1={0} x2={w} y1={h - avg * h} y2={h - avg * h} stroke="currentColor" className="text-ink-faint" strokeDasharray="3 3" strokeWidth={1} />}
        {data.map((d, i) => {
          const bh = (d.rate ?? 0) * h;
          const current = d.start === startOfWeek(today);
          return (
            <g key={d.start}>
              <title>{`Week of ${formatDay(d.start)}: ${d.rate === null ? 'nothing planned' : `${Math.round(d.rate * 100)}% of ${d.planned} done`}, ${d.milestones} milestone${d.milestones === 1 ? '' : 's'} done`}</title>
              <rect x={i * bw + bw * 0.2} y={h - bh} width={bw * 0.6} height={Math.max(bh, d.rate === null ? 0 : 1.5)} rx={2} fill={current ? '#8b5cf6' : '#3b82f6'} opacity={d.rate === null ? 0.2 : 0.85} />
              {d.milestones > 0 && (
                <text x={i * bw + bw / 2} y={Math.max(10, h - bh - 3)} textAnchor="middle" fontSize="9" fill="#10b981">
                  ◆{d.milestones}
                </text>
              )}
              <text x={i * bw + bw / 2} y={h + 12} textAnchor="middle" fontSize="8" fill="currentColor" className="text-ink-faint">
                {parseDayKey(d.start).getDate()}/{parseDayKey(d.start).getMonth() + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-[11px] text-ink-muted">Bar: share of planned items done. ◆ milestones done that week. Dashed: the average{avg !== null ? ` (${Math.round(avg * 100)}%)` : ''}.</p>
    </div>
  );
}

