import { useMemo, useState } from 'react';
import { MONEY_HIDDEN } from '../lib/features';
import { AlertTriangle, ArrowRight, CalendarDays, Check, Compass, Flag, ListOrdered, Plus, Target } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { readPlan } from '../engine/lifePlanRead';
import { useUI } from '../store/ui';
import { STATUS_META, byImportance, goalView, goalsInYear, isActive, isCounted, milestonesInMonth, monthOf, overdueMilestones, setMilestoneDone, summarize, upcomingMilestones } from '../engine/lifePlan';
import { weekPlan } from '../engine/productivity';
import { formatDay, monthYear, startOfWeek, addDays } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Empty, Panel } from '../components/ui';
import { AreaDot, GoalEditor, GoalRow, useOpenGoal } from '../components/lifePlan';
import { useOpenPlannerMonth } from '../components/todos';
import { fitnessPlanOf, fitnessWeeks } from '../engine/fitnessPlan';
import { entriesIn, moneyOf, targetsOf, totals, yearMonths } from '../engine/money';
import { rupees } from '../domain/money';
import { nextTrip } from '../engine/trips';
import { Briefcase, Dumbbell, Plane, Wallet } from 'lucide-react';
import { domainMastery } from '../engine/mastery';
import { minutesByDay } from '../engine/studytime';
import { completedOn } from '../engine/actions';
import { isLearned } from '../engine/revision';
import { DOMAIN_META } from '../domain/catalog';
import { DOMAINS } from '../domain/types';

/**
 * Plan → Overview: the year at a glance. Built to answer, in a few seconds: what matters most this
 * year, what this month and week are for, and what is falling behind.
 */
export function Overview() {
  const { state, today, act } = useStore();
  const { navigate } = useUI();
  const p = readPlan(state, today);
  const year = Number(today.slice(0, 4));
  const month = monthOf(today);
  const views = useMemo(() => goalsInYear(p, year, today).filter(isCounted), [p, year, today]);
  const sum = summarize(views);
  const top = [...views].filter((v) => v.status !== 'done' && v.goal.type !== 'future').sort(byImportance).slice(0, 5);
  const monthMs = milestonesInMonth(p, month);
  const overdue = overdueMilestones(p, today);
  const soon = upcomingMilestones(p, today, 14);
  const behind = views.filter((v) => v.status === 'delayed' || v.status === 'at-risk').sort(byImportance);
  const noNext = views.filter((v) => v.noNextAction);
  const week = weekPlan(state, today);
  const priorities = week.outcomes.filter((o) => o.text.trim());
  const openGoal = useOpenGoal();
  const openMonth = useOpenPlannerMonth();
  const [adding, setAdding] = useState(false);
  const openWeek = () => {
    try {
      window.localStorage.setItem('ascend.prod.tab', 'week');
    } catch {
      /* opens on the last tab */
    }
    navigate('productivity');
  };
  const areas = p.areas.filter((a) => !a.archived);

  if (!p.goals.length) {
    return (
      <div className="flex flex-col gap-5">
        <Header year={year} onAdd={() => setAdding(true)} />
        <Panel>
          <Empty icon={<Compass size={24} />} title="Plan your year, then work it month by month">
            <p className="mx-auto max-w-lg">
              Start with the few goals that would make {year} a good year: your job switch, a fitness target, a savings number, a trip. Give each a target date and monthly milestones.
              This page then shows what matters, what this month and week are for, and what’s slipping.
            </p>
            <div className="mt-3">
              <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
                <Plus size={14} aria-hidden="true" /> Add your first goal
              </Button>
            </div>
          </Empty>
        </Panel>
        <GoalEditor open={adding} onClose={() => setAdding(false)} onSaved={(id) => id && openGoal(id)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Header year={year} onAdd={() => setAdding(true)} />

      <div className="st-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6">
        <div className="min-w-0 flex-1">
          <p className="st-label">{year} so far</p>
          <div className="mt-2 flex items-center gap-3">
            <Bar value={sum.completion} tone="violet" label={`${Math.round(sum.completion * 100)}% of the year's goals done`} />
            <span className="num shrink-0 text-lg font-semibold text-violet-soft">{Math.round(sum.completion * 100)}%</span>
          </div>
        </div>
        <dl className="grid grid-cols-5 gap-3 text-center sm:gap-5">
          {[
            ['Goals', sum.total, ''],
            ['Done', sum.done, 'text-jade'],
            ['On track', sum.inProgress, 'text-arc-soft'],
            ['At risk', sum.atRisk, 'text-ember-soft'],
            ['Delayed', sum.delayed, 'text-rose'],
          ].map(([l, n, c]) => (
            <div key={l as string}>
              <dt className="text-[11px] text-ink-muted">{l}</dt>
              <dd className={cn('num text-lg font-semibold', c as string)}>{n}</dd>
            </div>
          ))}
        </dl>
      </div>

      {sum.overloaded && (
        <p className="flex items-start gap-2 rounded-lg border border-ember/40 bg-ember/[0.07] px-4 py-2.5 text-sm text-ember-soft" role="status">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {sum.overloaded}
        </p>
      )}

      <Signals />

      <CareerCard />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Target size={13} aria-hidden="true" /> Most important goals
            </span>
          }
          className="lg:col-span-7"
          action={
            <Button size="sm" variant="ghost" onClick={() => navigate('goals')}>
              All goals <ArrowRight size={13} aria-hidden="true" />
            </Button>
          }
        >
          {top.length === 0 ? <p className="text-sm text-ink-muted">Every goal this year is done. Time to set the next ones.</p> : <div className="flex flex-col gap-1">{top.map((v) => <GoalRow key={v.goal.id} v={v} />)}</div>}
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-2">
              <AlertTriangle size={13} aria-hidden="true" /> Needs attention
            </span>
          }
          className="lg:col-span-5"
        >
          {!behind.length && !overdue.length && !noNext.length ? (
            <p className="flex items-center gap-2 text-sm text-jade">
              <Check size={15} aria-hidden="true" /> Nothing is behind. Keep the next steps moving.
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5 text-sm">
              {behind.slice(0, 4).map((v) => (
                <li key={v.goal.id}>
                  <button type="button" onClick={() => openGoal(v.goal.id)} className="flex w-full items-start gap-2 text-left hover:text-ink">
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', STATUS_META[v.status].dot)} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{v.goal.title}</span>
                      <span className={cn('text-xs', STATUS_META[v.status].text)}>
                        {STATUS_META[v.status].label} · {v.reason}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {overdue.slice(0, 3).map(({ m, goal }) => (
                <li key={m.id} className="flex items-start gap-2">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={false}
                    aria-label={`${m.title}: done`}
                    onClick={() => act((s, c) => setMilestoneDone(s, m.id, c.today, c), { success: `Milestone done · ${m.title}` })}
                    className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border-[1.5px] border-rose/70 hover:border-jade"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{m.title}</span>
                    <span className="text-xs text-rose">
                      Overdue since {formatDay(m.due, today).toLowerCase()} · {goal.title}
                    </span>
                  </span>
                </li>
              ))}
              {noNext.slice(0, 3).map((v) => (
                <li key={`n-${v.goal.id}`}>
                  <button type="button" onClick={() => openGoal(v.goal.id)} className="flex w-full items-start gap-2 text-left">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ink-faint" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{v.goal.title}</span>
                      <span className="text-xs text-ink-muted">No next step: add a milestone</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-2">
              <CalendarDays size={13} aria-hidden="true" /> {monthYear(`${month}-01`)}: milestones
            </span>
          }
          className="lg:col-span-7"
          action={
            <Button size="sm" variant="ghost" onClick={() => openMonth(month)}>
              Plan the month <ArrowRight size={13} aria-hidden="true" />
            </Button>
          }
        >
          {monthMs.length === 0 ? (
            <p className="text-sm text-ink-muted">No milestones due this month. Open a goal and add what this month should achieve for it.</p>
          ) : (
            <>
              <div className="mb-3 flex items-center gap-3">
                <Bar value={monthMs.filter((x) => x.m.doneAt).length / monthMs.length} tone="jade" label="Milestones done this month" />
                <span className="num shrink-0 text-xs text-ink-soft">
                  {monthMs.filter((x) => x.m.doneAt).length}/{monthMs.length} done
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                {monthMs.map(({ m, goal }) => {
                  const area = p.areas.find((a) => a.id === goal.areaId);
                  return (
                    <li key={m.id} className="flex items-center gap-2.5 text-sm">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={!!m.doneAt}
                        aria-label={m.doneAt ? `${m.title}: not done` : `${m.title}: done`}
                        onClick={() => act((s, c) => setMilestoneDone(s, m.id, m.doneAt ? null : c.today, c), { success: m.doneAt ? undefined : `Milestone done · ${m.title}`, silent: !!m.doneAt })}
                        className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-md border-[1.5px]', m.doneAt ? 'border-jade bg-jade/80 text-white' : 'border-line-strong hover:border-violet-soft')}
                      >
                        {m.doneAt && <Check size={12} strokeWidth={3} />}
                      </button>
                      <AreaDot area={area} />
                      <span className={cn('min-w-0 flex-1 truncate', m.doneAt && 'text-ink-muted line-through')}>{m.title}</span>
                      <span className={cn('shrink-0 text-xs', !m.doneAt && m.due < today ? 'text-rose' : 'text-ink-muted')}>{formatDay(m.due, today)}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-2">
              <ListOrdered size={13} aria-hidden="true" /> This week’s three priorities
            </span>
          }
          className="lg:col-span-5"
          action={
            <Button size="sm" variant="ghost" onClick={openWeek}>
              Plan the week <ArrowRight size={13} aria-hidden="true" />
            </Button>
          }
        >
          {priorities.length === 0 ? (
            <p className="text-sm text-ink-muted">Not set yet. Pick this week’s three outcomes in the Planner’s Week view.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {priorities.map((o, i) => (
                <li key={i} className="flex items-center gap-2.5 text-sm">
                  <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold', o.done ? 'bg-jade/20 text-jade' : 'bg-surface-3 text-ink-soft')}>{o.done ? <Check size={11} /> : i + 1}</span>
                  <span className={cn('min-w-0 flex-1', o.done && 'text-ink-muted line-through')}>{o.text}</span>
                </li>
              ))}
            </ol>
          )}
          {soon.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="st-label mb-2">Coming up in 2 weeks</p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {soon.slice(0, 5).map(({ m, goal }) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <span className="num w-14 shrink-0 text-xs text-ink-muted">{formatDay(m.due, today)}</span>
                    <span className="min-w-0 flex-1 truncate">{m.title}</span>
                    <span className="hidden max-w-[40%] truncate text-xs text-ink-faint sm:block">{goal.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-3 text-[11px] text-ink-faint">
            Week of {formatDay(startOfWeek(today))} – {formatDay(addDays(startOfWeek(today), 6))}
          </p>
        </Panel>
      </div>

      <Panel title="Life areas" action={<Button size="sm" variant="ghost" onClick={() => navigate('year')}>Year timeline <ArrowRight size={13} aria-hidden="true" /></Button>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {areas.map((a) => {
            const list = p.goals.filter((g) => g.areaId === a.id).map((g) => goalView(p, g, today)).filter(isCounted);
            const yearList = views.filter((v) => v.goal.areaId === a.id);
            const avg = yearList.length ? yearList.reduce((n, v) => n + v.progress, 0) / yearList.length : 0;
            const active = list.filter(isActive);
            const worst = active.find((v) => v.status === 'delayed') ?? active.find((v) => v.status === 'at-risk');
            const next = [...active].sort(byImportance).find((v) => v.next)?.next;
            const nextTarget = [...yearList].filter((v) => v.status !== 'done').sort((x, y) => x.goal.target.localeCompare(y.goal.target))[0]?.goal.target;
            return (
              <button key={a.id} type="button" onClick={() => navigate('goals')} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-left transition-colors hover:border-violet/40">
                <span className="flex items-center gap-2">
                  <AreaDot area={a} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                  {worst && <span className={cn('h-2 w-2 rounded-full', STATUS_META[worst.status].dot)} title={STATUS_META[worst.status].label} />}
                </span>
                {a.objective ? <span className="line-clamp-2 text-xs text-ink-muted">{a.objective}</span> : <span className="text-xs text-ink-faint">No objective set</span>}
                <span className="flex items-center gap-2">
                  <Bar value={avg} tone={worst ? 'ember' : 'arc'} label={`${a.name}: ${Math.round(avg * 100)}%`} />
                  <span className="num w-9 shrink-0 text-right text-xs text-ink-soft">{Math.round(avg * 100)}%</span>
                </span>
                <span className="text-[11px] text-ink-muted">
                  {yearList.length ? `${active.length} active · ${yearList.filter((v) => v.status === 'done').length} done` : 'No goals this year'}
                  {nextTarget && ` · target ${formatDay(nextTarget, today).toLowerCase()}`}
                </span>
                {next && <span className="truncate text-[11px] text-violet-soft">Next: {next.title}</span>}
              </button>
            );
          })}
        </div>
      </Panel>

      <GoalEditor open={adding} onClose={() => setAdding(false)} onSaved={(id) => id && openGoal(id)} />
    </div>
  );
}

function Header({ year, onAdd }: { year: number; onAdd: () => void }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="num text-xs tracking-[0.18em] text-arc-soft">[ LIFE PLAN ]</p>
        <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold">
          <Flag size={20} className="text-violet-soft" aria-hidden="true" /> {year} overview
        </h1>
      </div>
      <Button size="sm" variant="primary" onClick={onAdd}>
        <Plus size={14} aria-hidden="true" /> New goal
      </Button>
    </div>
  );
}

/** Fitness, money and the next trip, each in one card: "am I keeping it up?" at a glance. */
function Signals() {
  const { state, today } = useStore();
  const { navigate } = useUI();
  const plan = fitnessPlanOf(state);
  const weeks = fitnessWeeks(state, today, today, 4);
  const thisWeek = weeks[weeks.length - 1];
  const avg = weeks.reduce((n, w) => n + w.sessions, 0) / weeks.length;
  const m = moneyOf(state);
  const t = targetsOf(m);
  const month = totals(entriesIn(m, today.slice(0, 7)));
  const monthIdx = Number(today.slice(5, 7));
  const yearSaved = yearMonths(m, today.slice(0, 4)).reduce((n, x) => n + x.t.saved, 0);
  const pace = t.annualSavings ? (t.annualSavings * monthIdx) / 12 : 0;
  const trip = nextTrip(state, today);
  const card = 'st-panel flex flex-col gap-2 p-4 text-left transition-colors hover:border-violet/40';
  const fitTone = avg >= plan.sessionsPerWeek ? 'text-jade' : avg >= plan.sessionsPerWeek * 0.75 ? 'text-ember-soft' : 'text-rose';
  const moneyTone = !t.monthlySavings ? 'text-ink' : month.saved >= t.monthlySavings ? 'text-jade' : 'text-ember-soft';
  return (
    <div className={cn('grid gap-3', MONEY_HIDDEN ? 'md:grid-cols-2' : 'md:grid-cols-3')}>
      <button type="button" className={card} onClick={() => navigate('fitness')}>
        <span className="st-label flex items-center gap-1.5">
          <Dumbbell size={13} aria-hidden="true" /> Fitness
        </span>
        <span className={cn('num text-xl font-semibold', fitTone)}>
          {thisWeek.sessions} / {plan.sessionsPerWeek} <span className="text-sm font-normal text-ink-muted">this week</span>
        </span>
        <span className="flex gap-1" aria-hidden="true">
          {thisWeek.days.map((d) => (
            <span key={d.day} className="h-1.5 flex-1 rounded-full" style={{ background: d.kind === 'gym' ? '#10b981' : d.kind === 'cardio' ? '#3b82f6' : d.kind === 'future' ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.3)' }} />
          ))}
        </span>
        <span className="text-xs text-ink-muted">{avg.toFixed(1)} a week over the last 4 weeks</span>
      </button>
      {!MONEY_HIDDEN && <button type="button" className={card} onClick={() => navigate('money')}>
        <span className="st-label flex items-center gap-1.5">
          <Wallet size={13} aria-hidden="true" /> Saving
        </span>
        <span className={cn('num text-xl font-semibold', moneyTone)}>
          {rupees(Math.round(month.saved))} <span className="text-sm font-normal text-ink-muted">this month{t.monthlySavings ? ` of ${rupees(t.monthlySavings)}` : ''}</span>
        </span>
        {t.annualSavings ? (
          <>
            <Bar value={yearSaved / t.annualSavings} tone={yearSaved >= pace ? 'jade' : 'ember'} label={`${rupees(Math.round(yearSaved))} of ${rupees(t.annualSavings)} saved this year`} />
            <span className="text-xs text-ink-muted">
              {rupees(Math.round(yearSaved))} this year · {yearSaved >= pace ? 'on pace' : `${rupees(Math.round(pace - yearSaved))} behind pace`}
            </span>
          </>
        ) : (
          <span className="text-xs text-ink-muted">Set savings targets in Money → Plan to see if you’re on pace.</span>
        )}
      </button>}
      <button type="button" className={card} onClick={() => navigate('travel')}>
        <span className="st-label flex items-center gap-1.5">
          <Plane size={13} aria-hidden="true" /> Next trip
        </span>
        {trip ? (
          <>
            <span className="truncate text-base font-semibold">{trip.trip.name}</span>
            <span className={cn('text-xs', trip.behind ? 'text-ember-soft' : 'text-ink-muted')}>
              {trip.daysToGo > 0 ? `In ${trip.daysToGo} days` : 'Travelling'} · {trip.trip.tasks.length ? `${trip.tasksDone}/${trip.trip.tasks.length} prepared` : 'no preparation tasks'}
              {trip.behind ? ` · ${trip.overdue.length} overdue` : ''}
            </span>
            {trip.next && <span className="truncate text-xs text-violet-soft">Next: {trip.next.title}</span>}
          </>
        ) : (
          <span className="text-sm text-ink-muted">No trip planned. Pick one now and book it months ahead.</span>
        )}
      </button>
    </div>
  );
}

/**
 * "Am I progressing towards my career switch?": the main career goal with its milestones (which
 * may complete from study work), next to what the study side says about the last few weeks.
 */
function CareerCard() {
  const { state, today, derived } = useStore();
  const { navigate } = useUI();
  const openGoal = useOpenGoal();
  const p = readPlan(state, today);
  const isCareer = (areaId: string) => areaId === 'career' || /career|job|work/i.test(p.areas.find((a) => a.id === areaId)?.name ?? '');
  const career = p.goals
    .filter((g) => isCareer(g.areaId))
    .map((g) => goalView(p, g, today))
    .filter((v) => isCounted(v) && v.status !== 'done')
    .sort(byImportance)[0];
  // Study pace: last 4 weeks against the 4 before.
  const minutes = minutesByDay(state);
  const sumMin = (from: number, to: number) => {
    let n = 0;
    for (let i = from; i < to; i++) n += minutes.get(addDays(today, -i)) ?? 0;
    return n;
  };
  const recent = sumMin(0, 28);
  const before = sumMin(28, 56);
  const learned = (from: number, to: number) =>
    state.items.filter((i) => {
      if (!isLearned(i)) return false;
      const d = completedOn(state, i);
      return !!d && d > addDays(today, -to) && d <= addDays(today, -from);
    }).length;
  const learnedRecent = learned(0, 28);
  const learnedBefore = learned(28, 56);
  const trend = (a: number, b: number) => (b === 0 ? (a > 0 ? 'up' : 'flat') : a > b * 1.1 ? 'up' : a < b * 0.9 ? 'down' : 'flat');
  const arrow = { up: '↑', down: '↓', flat: '→' } as const;
  const tone = { up: 'text-jade', down: 'text-rose', flat: 'text-ink-muted' } as const;
  const hoursTrend = trend(recent, before);
  const learnedTrend = trend(learnedRecent, learnedBefore);
  const linked = career?.milestones.filter((m) => m.link) ?? [];
  const open = career?.milestones.filter((m) => !m.doneAt).slice(0, 3) ?? [];

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Briefcase size={13} aria-hidden="true" /> Career switch
        </span>
      }
      action={
        <Button size="sm" variant="ghost" onClick={() => navigate('dashboard')}>
          Study dashboard <ArrowRight size={13} aria-hidden="true" />
        </Button>
      }
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-7">
          {career ? (
            <>
              <button type="button" onClick={() => openGoal(career.goal.id)} className="text-left">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{career.goal.title}</span>
                  <span className={cn('text-xs', STATUS_META[career.status].text)}>{STATUS_META[career.status].label}</span>
                </span>
                <span className="mt-2 flex items-center gap-3">
                  <Bar value={career.progress} tone={career.status === 'delayed' || career.status === 'at-risk' ? 'ember' : 'violet'} label={`${Math.round(career.progress * 100)}% done`} />
                  <span className="num shrink-0 text-sm font-semibold">{Math.round(career.progress * 100)}%</span>
                </span>
                <span className="mt-1 block text-xs text-ink-muted">
                  Target {formatDay(career.goal.target, today).toLowerCase()} · {Math.round(career.elapsed * 100)}% of the time gone
                  {linked.length > 0 && ` · ${linked.length} milestone${linked.length === 1 ? '' : 's'} counted from your study work`}
                </span>
              </button>
              {open.length > 0 && (
                <ul className="flex flex-col gap-1.5 border-t border-line pt-3 text-sm">
                  {open.map((m) => (
                    <li key={m.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">{m.title}</span>
                      {m.auto ? (
                        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted" title={m.auto.detail}>
                          <span className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-3">
                            <span className="block h-full rounded-full bg-jade" style={{ width: `${m.auto.progress * 100}%` }} />
                          </span>
                          {Math.round(m.auto.progress * 100)}%
                        </span>
                      ) : (
                        <span className={cn('shrink-0 text-[11px]', m.due < today ? 'text-rose' : 'text-ink-muted')}>{formatDay(m.due, today)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!linked.length && <p className="text-[11px] text-ink-muted">Tip: link its milestones to your study work (a topic, items, Week Plan goals or a count) so they tick themselves as you learn.</p>}
            </>
          ) : (
            <p className="text-sm text-ink-muted">No career goal yet. Add one in the Career area (e.g. “Switch to a senior backend role”) with monthly milestones linked to your DSA and System Design work.</p>
          )}
        </div>
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="grid grid-cols-3 gap-2">
            {DOMAINS.map((d) => {
              const m = domainMastery(derived.stats, d);
              return (
                <div key={d} className="rounded-lg border border-line bg-surface-2/40 p-2.5">
                  <p className="text-[11px] text-ink-muted">{DOMAIN_META[d].short}</p>
                  <p className="num text-lg font-semibold">{m}%</p>
                  <Bar value={m / 100} tone="arc" label={`${DOMAIN_META[d].label} mastery ${m}%`} />
                </div>
              );
            })}
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg border border-line bg-surface-2/40 p-2.5">
              <dt className="text-[11px] text-ink-muted">Study, last 4 weeks</dt>
              <dd className="num font-semibold">
                {(recent / 60).toFixed(1)} h <span className={cn('text-xs', tone[hoursTrend])}>{arrow[hoursTrend]} {(before / 60).toFixed(1)} h before</span>
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-surface-2/40 p-2.5">
              <dt className="text-[11px] text-ink-muted">Items learned, last 4 weeks</dt>
              <dd className="num font-semibold">
                {learnedRecent} <span className={cn('text-xs', tone[learnedTrend])}>{arrow[learnedTrend]} {learnedBefore} before</span>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </Panel>
  );
}
