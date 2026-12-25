import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { BarChart3, CalendarCheck, Check, ChevronLeft, ChevronRight, Dumbbell, LineChart, NotebookPen, Settings2, Utensils } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { FITNESS_GOALS, FITNESS_WEEKS, type FitnessGoal } from '../domain/fitnessOS';
import { fitnessOSOf, progressOf, setDayEntry, setDayWeight, setFitnessOSTargets, setFitnessProfile, setWeekWaist, bucketOf, monthBuckets, periodStats, startDateOf, targetsOf, weekOf, weekRow, weekRows, type Bucket, type DayRow, type DayPatch, type WeekRow } from '../engine/fitnessOS';
import { setNutritionTargets } from '../engine/nutrition';
import { setFitnessTargets } from '../engine/fitnessPlan';
import { addDays, addMonths, monthYear, parseDayKey, startOfMonth } from '../lib/date';
import { getPhase } from '../engine/fitness';
import { isCardioOnly } from '../domain/fitness';
import { cn } from '../lib/cn';
import { Button, Panel, Segmented } from '../components/ui';
import { FitnessConsistency } from './Fitness';
import { Workout } from './Workout';
import { Nutrition } from './Nutrition';

/**
 * Fitness, laid out like the coach's FitnessOS workbook: Progress (the dashboard), Daily log,
 * Training plan, Diet plan and Setup ("Start here"). Weight, calorie/protein targets, training
 * days and logged workouts are the app's existing data; the rest is `fitnessOS` (domain/fitnessOS).
 */

type Tab = 'progress' | 'log' | 'training' | 'diet' | 'dashboard' | 'setup';
const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'progress', label: 'Progress', icon: <LineChart size={14} aria-hidden="true" /> },
  { id: 'log', label: 'Daily log', icon: <NotebookPen size={14} aria-hidden="true" /> },
  { id: 'training', label: 'Training plan', icon: <Dumbbell size={14} aria-hidden="true" /> },
  { id: 'diet', label: 'Diet plan', icon: <Utensils size={14} aria-hidden="true" /> },
  { id: 'dashboard', label: 'Dashboard', icon: <BarChart3 size={14} aria-hidden="true" /> },
  { id: 'setup', label: 'Setup', icon: <Settings2 size={14} aria-hidden="true" /> },
];
const TAB_KEY = 'ascend.fitness.tab';

/** Series colours (validated together for colour-blind separation in both themes). */
const C_UPPER = '#3b82f6';
const C_LOWER = '#d97706';
const C_WEIGHT = '#8b5cf6';
const C_CAL = '#3b82f6';
const C_TARGET = '#10b981';

const dayLabel = (d: string) => parseDayKey(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shortDate = (d: string) => parseDayKey(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const f1 = (n?: number) => (n === undefined ? '' : n.toFixed(1));
const f0 = (n?: number) => (n === undefined ? '' : Math.round(n).toLocaleString());

export function FitnessPage() {
  const [tab, setTabState] = useState<Tab>(() => {
    const t = typeof window !== 'undefined' ? window.localStorage.getItem(TAB_KEY) : null;
    return TABS.some((x) => x.id === t) ? (t as Tab) : 'progress';
  });
  const [jump, setJump] = useState(0);
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      window.localStorage.setItem(TAB_KEY, t);
    } catch {
      /* private mode */
    }
  };
  const logToday = () => {
    setTab('log');
    setJump((n) => n + 1);
  };

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="Fitness" className="flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface-2 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => (t.id === 'log' ? logToday() : setTab(t.id))}
            className={cn(
              'flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors',
              tab === t.id ? 'bg-surface-3 text-ink shadow-[inset_0_0_0_1px_rgba(139,92,246,0.45)]' : 'text-ink-muted hover:text-ink',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'progress' && <ProgressTab onLogToday={logToday} onSetup={() => setTab('setup')} />}
      {tab === 'log' && <DailyLogTab jump={jump} onSetup={() => setTab('setup')} />}
      {tab === 'training' && <TrainingTab />}
      {tab === 'diet' && <Nutrition />}
      {tab === 'dashboard' && <DashboardTab />}
      {tab === 'setup' && <SetupTab onDone={() => setTab('progress')} />}
    </div>
  );
}

// ── Inputs ───────────────────────────────────────────────────────────────

/** A spreadsheet-like number cell: saves on blur or Enter; empty clears. */
function NumInput({
  value,
  onCommit,
  label,
  placeholder,
  disabled,
  className,
  decimals = 0,
  title,
}: {
  value?: number;
  onCommit: (n: number | null) => boolean;
  label: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  decimals?: number;
  title?: string;
}) {
  const shown = value === undefined ? '' : decimals ? value.toFixed(decimals) : String(value);
  const [v, setV] = useState(shown);
  const [was, setWas] = useState(shown);
  if (was !== shown) {
    setWas(shown);
    setV(shown);
  }
  const commit = () => {
    const t = v.trim().replace(/,/g, '');
    if (t === shown) return;
    const n = t === '' ? null : Number(t);
    if (n !== null && !Number.isFinite(n)) return setV(shown);
    if (!onCommit(n === null ? null : Number(n.toFixed(decimals)))) setV(shown);
  };
  return (
    <input
      className={cn('st-input num h-8 w-full px-2 text-right text-sm', className)}
      inputMode={decimals ? 'decimal' : 'numeric'}
      value={v}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label}
      title={title}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

function TextInput({ value, onCommit, label, placeholder, disabled, className, type = 'text' }: { value: string; onCommit: (s: string) => boolean; label: string; placeholder?: string; disabled?: boolean; className?: string; type?: string }) {
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setV(value);
  }
  return (
    <input
      type={type}
      className={cn('st-input h-8 w-full px-2 text-sm', className)}
      value={v}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && !onCommit(v) && setV(value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

// ── Progress ─────────────────────────────────────────────────────────────

function ProgressTab({ onLogToday, onSetup }: { onLogToday: () => void; onSetup: () => void }) {
  const { state, act, today } = useStore();
  const weeks = useMemo(() => weekRows(state, today), [state, today]);
  const p = useMemo(() => progressOf(state, today, weeks), [state, today, weeks]);
  const t = targetsOf(state);
  const os = fitnessOSOf(state);
  const setUp = !!os.profile.startDate;
  const current = weekOf(p.start, today);
  // Charts run from Week 1 to the current week (or the last week with data, if later).
  const lastData = weeks.reduce((m, w, i) => (w.weight !== undefined || w.cal !== undefined || w.upper !== undefined || w.lower !== undefined ? i : m), -1);
  const shown = weeks.slice(0, Math.max(1, Math.min(weeks.length, Math.max(current, lastData) + 1)));

  const subtitle = !setUp && !state.nutrition.weights.length ? 'Set up your sheet to begin' : today < p.start ? `Starts ${dayLabel(p.start)}` : `${dayLabel(today)}  ·  Day ${p.day}  ·  Week ${p.week}`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ FITNESS ]</p>
          <h1 className="mt-1 text-2xl font-semibold">{p.name ? `FitnessOS for ${p.name}` : 'FitnessOS'}</h1>
          <p className="mt-0.5 whitespace-pre text-sm text-ink-muted">{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!setUp && (
            <Button size="sm" variant="secondary" onClick={onSetup}>
              <Settings2 size={14} aria-hidden="true" /> Set up your sheet
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={onLogToday}>
            <CalendarCheck size={14} aria-hidden="true" /> Log today
          </Button>
        </div>
      </div>

      <DayCard onOpenLog={onLogToday} />

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Targets" className="lg:col-span-5">
          <label className="flex flex-col gap-1 text-xs text-ink-soft">
            Step 1 · Your goal
            <select className="st-input h-9 w-full px-2 text-sm" value={p.goal} onChange={(e) => act((s) => setFitnessProfile(s, { goal: e.target.value as FitnessGoal }), { success: 'Goal saved' })}>
              {FITNESS_GOALS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
          <p className="mb-2 mt-4 text-xs text-ink-soft">Step 2 · Your daily targets</p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            <TargetField label="Calories (kcal)">
              <NumInput label="Calories target" value={t.cal} onCommit={(n) => n !== null && !!act((s) => setNutritionTargets(s, n, s.nutrition.proteinGoal), { success: 'Target saved' })} />
            </TargetField>
            <TargetField label="Protein (g)">
              <NumInput label="Protein target" value={t.protein} onCommit={(n) => n !== null && !!act((s) => setNutritionTargets(s, s.nutrition.calorieBudget, n), { success: 'Target saved' })} />
            </TargetField>
            <TargetField label="Steps">
              <NumInput label="Steps target" value={t.steps} onCommit={(n) => !!act((s) => setFitnessOSTargets(s, { steps: n }), { success: 'Target saved' })} />
            </TargetField>
            <TargetField label="Sleep (h)">
              <NumInput label="Sleep target" decimals={1} value={t.sleepH} onCommit={(n) => !!act((s) => setFitnessOSTargets(s, { sleepH: n }), { success: 'Target saved' })} />
            </TargetField>
            <TargetField label="Training days / week">
              <NumInput label="Training days a week" value={t.trainingDays} onCommit={(n) => n !== null && !!act((s) => setFitnessTargets(s, { sessionsPerWeek: n }), { success: 'Target saved' })} />
            </TargetField>
          </div>
        </Panel>

        <Panel title="Your progress" className="lg:col-span-7">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Starting weight" value={p.startWeight !== undefined ? `${f1(p.startWeight)} kg` : '—'} sub={p.startWeightGuessed ? 'first weigh-in' : undefined} />
            <Stat label="Now · weekly avg" value={p.nowWeight !== undefined ? `${f1(p.nowWeight)} kg` : '—'} />
            <Stat label={p.changeLabel} value={p.changeText} bad={p.good === false} good={p.good === true} />
          </div>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="py-1 font-medium">Waist (in)</th>
                <th className="py-1 text-right font-medium">Start</th>
                <th className="py-1 text-right font-medium">Now</th>
                <th className="py-1 text-right font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Upper', p.upper],
                  ['Lower', p.lower],
                ] as const
              ).map(([l, w]) => (
                <tr key={l} className="border-t border-line/60">
                  <td className="py-1.5">{l}</td>
                  <td className="num py-1.5 text-right">{w.start !== undefined ? f1(w.start) : '—'}</td>
                  <td className="num py-1.5 text-right">{w.now !== undefined ? f1(w.now) : '—'}</td>
                  <td className="num py-1.5 text-right">{w.change ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.offWeek && <p className="mt-3 rounded-md border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember-soft">One off week is normal. Monthly trend matters more.</p>}
        </Panel>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="Weight (weekly average, kg)">
          <WeekChart weeks={shown} current={current} unit="kg" decimals={1} series={[{ name: 'Avg weight', color: C_WEIGHT, values: shown.map((w) => w.weight) }]} reference={p.startWeight !== undefined ? { value: p.startWeight, label: `start ${f1(p.startWeight)}` } : undefined} />
        </Panel>
        <Panel title="Waist (inches)">
          <WeekChart
            weeks={shown}
            current={current}
            unit="in"
            decimals={1}
            series={[
              { name: 'Upper waist', color: C_UPPER, values: shown.map((w) => w.upper) },
              { name: 'Lower waist', color: C_LOWER, values: shown.map((w) => w.lower) },
            ]}
          />
        </Panel>
        <Panel title="Calories (weekly average, kcal)">
          <WeekChart weeks={shown} current={current} unit="kcal" bars series={[{ name: 'Avg calories', color: C_CAL, values: shown.map((w) => w.cal) }]} reference={{ value: t.cal, label: `target ${t.cal.toLocaleString()}` }} />
        </Panel>
        <Panel title="Protein (weekly average, g)">
          <WeekChart weeks={shown} current={current} unit="g" bars series={[{ name: 'Avg protein', color: C_CAL, values: shown.map((w) => w.protein) }]} reference={{ value: t.protein, label: `target ${t.protein} g` }} />
        </Panel>
        <Panel title="Steps (weekly average)">
          <WeekChart weeks={shown} current={current} unit="steps" bars series={[{ name: 'Avg steps', color: C_CAL, values: shown.map((w) => w.steps) }]} reference={t.steps !== undefined ? { value: t.steps, label: `target ${t.steps.toLocaleString()}` } : undefined} />
        </Panel>
        <Panel title="Sleep (weekly average, hours)">
          <WeekChart weeks={shown} current={current} unit="h" decimals={1} bars series={[{ name: 'Avg sleep', color: C_CAL, values: shown.map((w) => w.sleepH) }]} reference={t.sleepH !== undefined ? { value: t.sleepH, label: `target ${t.sleepH.toFixed(1)} h` } : undefined} />
        </Panel>
        <Panel title="Workouts (days trained per week)">
          <WeekChart weeks={shown} current={current} unit="days" bars series={[{ name: 'Workouts', color: C_CAL, values: shown.map((w) => (w.start <= today ? w.workouts : undefined)) }]} reference={{ value: t.trainingDays, label: `target ${t.trainingDays} a week` }} />
        </Panel>
      </div>

      <WeeklySummary weeks={weeks} current={current} />
    </>
  );
}

// ── Day card ─────────────────────────────────────────────────────────────

/**
 * What's done on a day, at a glance: the six Daily log entries (done = logged; the number turns
 * green when it meets its target) and the workouts logged that day. The strip below picks a day
 * of the current week.
 */
function DayCard({ onOpenLog }: { onOpenLog: () => void }) {
  const { state, today } = useStore();
  const [day, setDay] = useState(today);
  const start = startDateOf(state, today);
  const t = targetsOf(state);
  const wk = weekOf(start, day);
  const week = weekRow(state, start, Math.max(0, wk), today);
  const d = week.days.find((x) => x.date === day) ?? week.days[0];
  const logs = state.fitness.logs.filter((l) => l.date === day);
  const workoutNames = logs.map((l) => {
    if (isCardioOnly(l)) return `Cardio ${l.cardioMin} min`;
    const w = getPhase(l.phaseId)?.workouts.find((x) => x.id === l.workoutId);
    return `${w?.code ?? 'Workout'}${l.durationMin ? ` · ${l.durationMin} min` : ''}${l.cardioMin ? ` + ${l.cardioMin} min cardio` : ''}`;
  });
  const items = dayItems(d, t, logs.length);
  const done = items.filter((i) => i.done).length;
  const isToday = day === today;
  return (
    <section className="st-panel p-4 sm:p-5" aria-label="Day summary">
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="st-label">{isToday ? 'Today' : dayLabel(day)}</h2>
        <span className={cn('num rounded-full px-2 py-0.5 text-xs font-semibold', done === items.length ? 'bg-jade/15 text-jade' : done === 0 ? 'bg-surface-3 text-ink-muted' : 'bg-violet/15 text-violet-soft')}>
          {done} of {items.length} done
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous day" disabled={day <= start} onClick={() => setDay(addDays(day, -1))}>
            <ChevronLeft size={16} />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}>
            <ChevronRight size={16} />
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenLog}>
            Log in Daily log <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </header>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((i) => (
          <div key={i.label} className={cn('rounded-lg border p-2.5', i.done ? 'border-line' : 'border-dashed border-line')}>
            <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              <span className={cn('grid h-3.5 w-3.5 place-items-center rounded-full', i.done ? 'bg-jade text-white' : 'border border-line-strong')} aria-hidden="true">
                {i.done && <Check size={9} strokeWidth={3} />}
              </span>
              {i.label}
              <span className="sr-only">{i.done ? 'done' : 'not done'}</span>
            </p>
            <p className={cn('num mt-1 text-base font-semibold', !i.done ? 'text-ink-faint' : i.met === true ? 'text-jade' : i.met === false ? 'text-ember-soft' : 'text-ink')}>{i.value}</p>
            <p className="truncate text-[10px] text-ink-muted">{i.label === 'Workout' && workoutNames.length ? workoutNames.join(', ') : i.sub}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1.5" role="group" aria-label="Days of this week">
        {week.days.map((x) => {
          const n = dayItems(x, t, state.fitness.logs.filter((l) => l.date === x.date).length).filter((i) => i.done).length;
          return (
            <button
              key={x.date}
              type="button"
              disabled={x.future || x.date < start}
              onClick={() => setDay(x.date)}
              aria-pressed={x.date === day}
              title={`${dayLabel(x.date)}: ${n} of 6 done${x.workout ? ', workout' : ''}`}
              className={cn('flex flex-col items-center gap-1 rounded-md border px-1 py-1.5 text-[10px] transition-colors disabled:opacity-40', x.date === day ? 'border-violet/60 bg-violet/10 text-violet-soft' : 'border-line text-ink-muted hover:text-ink')}
            >
              <span>{parseDayKey(x.date).toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span className="flex h-1.5 w-full max-w-[44px] overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                <span className={cn('h-full', n === 6 ? 'bg-jade' : 'bg-violet')} style={{ width: `${(n / 6) * 100}%` }} />
              </span>
              <span className="num">{x.future ? '' : `${n}/6`}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface DayItem {
  label: string;
  done: boolean;
  /** Target met (green) or missed (amber); undefined when there's no target to compare with. */
  met?: boolean;
  value: string;
  sub: string;
}

/** `sessions`: workouts logged that day (strength and cardio-only). */
function dayItems(d: DayRow, t: ReturnType<typeof targetsOf>, sessions = 0): DayItem[] {
  return [
    { label: 'Weight', done: d.weight !== undefined, value: d.weight !== undefined ? `${f1(d.weight)} kg` : '—', sub: 'morning weigh-in' },
    { label: 'Calories', done: d.cal !== undefined, met: d.cal === undefined ? undefined : d.cal <= t.cal, value: d.cal !== undefined ? f0(d.cal) : '—', sub: `target ${t.cal.toLocaleString()}${d.calFromMeals ? ' · from meals' : ''}` },
    { label: 'Protein', done: d.protein !== undefined, met: d.protein === undefined ? undefined : d.protein >= t.protein, value: d.protein !== undefined ? `${f0(d.protein)} g` : '—', sub: `target ${t.protein} g` },
    { label: 'Steps', done: d.steps !== undefined, met: d.steps === undefined || t.steps === undefined ? undefined : d.steps >= t.steps, value: d.steps !== undefined ? f0(d.steps) : '—', sub: t.steps !== undefined ? `target ${t.steps.toLocaleString()}` : 'no target set' },
    { label: 'Sleep', done: d.sleepH !== undefined, met: d.sleepH === undefined || t.sleepH === undefined ? undefined : d.sleepH >= t.sleepH, value: d.sleepH !== undefined ? `${f1(d.sleepH)} h` : '—', sub: t.sleepH !== undefined ? `target ${t.sleepH.toFixed(1)} h` : 'no target set' },
    { label: 'Workout', done: d.workout || sessions > 0, value: sessions ? `${sessions} logged` : d.workout ? 'Done' : '—', sub: d.workout ? 'ticked in Daily log' : `${t.trainingDays} a week` },
  ];
}

function TargetField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
      {label}
      {children}
    </label>
  );
}

function Stat({ label, value, sub, bad, good }: { label: string; value: string; sub?: string; bad?: boolean; good?: boolean }) {
  return (
    <div className={cn('rounded-lg border p-3', bad ? 'border-rose/50 bg-rose/10' : 'border-line')}>
      <p className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">{label}</p>
      <p className={cn('num mt-1 text-lg font-semibold sm:text-xl', bad ? 'text-rose' : good ? 'text-jade' : '')}>{value}</p>
      {sub && <p className="text-[10px] text-ink-faint">{sub}</p>}
    </div>
  );
}

function WeeklySummary({ weeks, current }: { weeks: WeekRow[]; current: number }) {
  const { act, today } = useStore();
  const ref = useRef<HTMLTableRowElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Open with the current week in view (inside the table's own scroll, not the page's).
  useEffect(() => {
    if (box.current && ref.current) box.current.scrollTop = Math.max(0, ref.current.offsetTop - 160);
  }, [current]);
  return (
    <Panel title="Weekly summary" action={<span className="text-[11px] text-ink-muted">Averages fill in by themselves. Type only the waist numbers, once a week.</span>}>
      <div ref={box} className="max-h-[520px] overflow-auto">
        <table className="w-full min-w-[880px] text-sm [&_td]:px-2 [&_th]:px-2">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
              <th className="py-1.5 font-medium">Week</th>
              <th className="py-1.5 font-medium">Dates</th>
              <th className="py-1.5 text-right font-medium">Avg weight (kg)</th>
              <th className="py-1.5 text-right font-medium">Calories</th>
              <th className="py-1.5 text-right font-medium">Protein (g)</th>
              <th className="py-1.5 text-right font-medium">Steps</th>
              <th className="py-1.5 text-right font-medium">Sleep (h)</th>
              <th className="py-1.5 text-right font-medium">Workouts</th>
              <th className="w-24 py-1.5 text-right font-medium">Upper waist (in)</th>
              <th className="w-24 py-1.5 text-right font-medium">Lower waist (in)</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => {
              const isCur = w.index === current;
              return (
                <tr key={w.start} ref={isCur ? ref : undefined} className={cn('border-t border-line/50', isCur ? 'bg-violet/[0.12]' : w.index % 2 === 1 && 'bg-surface-2/60')}>
                  <td className={cn('whitespace-nowrap py-1', isCur && 'font-semibold text-violet-soft')}>Week {w.index + 1}</td>
                  <td className="whitespace-nowrap py-1 text-ink-muted">
                    {shortDate(w.start)} – {shortDate(w.end)}
                  </td>
                  <td className="num py-1 text-right">{f1(w.weight)}</td>
                  <td className="num py-1 text-right">{f0(w.cal)}</td>
                  <td className="num py-1 text-right">{f0(w.protein)}</td>
                  <td className="num py-1 text-right">{f0(w.steps)}</td>
                  <td className="num py-1 text-right">{f1(w.sleepH)}</td>
                  <td className="num py-1 text-right">{w.any ? `${w.workouts}/7` : ''}</td>
                  <td className="py-0.5">
                    <NumInput label={`Week ${w.index + 1} upper waist`} decimals={1} value={w.upper} disabled={w.start > today} onCommit={(n) => !!act((s, c) => setWeekWaist(s, w, { upper: n }, c), { silent: true })} />
                  </td>
                  <td className="py-0.5">
                    <NumInput label={`Week ${w.index + 1} lower waist`} decimals={1} value={w.lower} disabled={w.start > today} onCommit={(n) => !!act((s, c) => setWeekWaist(s, w, { lower: n }, c), { silent: true })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ── Chart ────────────────────────────────────────────────────────────────

interface Series {
  name: string;
  color: string;
  values: (number | undefined)[];
}

/** Round axis bounds and 3–6 ticks on 1/2/2.5/5 × 10ⁿ steps. */
function niceScale(min: number, max: number, minStep = 0) {
  if (max === min) {
    max += 1;
    min = Math.max(0, min - 1);
  }
  const raw = (max - min) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(minStep, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? 10 * mag);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { lo, hi, ticks };
}

type ChartProps = { series: Series[]; current: number; unit: string; decimals?: number; bars?: boolean; reference?: { value: number; label: string }; empty?: string };

/** A chart over the workbook's weeks (W1, W2, …). */
function WeekChart({ weeks, ...rest }: ChartProps & { weeks: WeekRow[] }) {
  return <Chart {...rest} labels={weeks.map((w) => ({ short: `W${w.index + 1}`, long: `Week ${w.index + 1} · ${shortDate(w.start)}–${shortDate(w.end)}` }))} />;
}

/** One-axis chart: lines (gaps where a slot has no value) or bars, a dashed reference line, crosshair + tooltip on hover. */
function Chart({ labels, series, current, unit, decimals = 0, bars, reference, empty }: ChartProps & { labels: { short: string; long: string }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 320;
  const H = 150;
  const pad = { l: 36, r: 8, t: 10, b: 20 };
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== undefined));
  const fmt = (n: number) => (decimals ? n.toFixed(decimals) : Math.round(n).toLocaleString());
  if (!all.length)
    return (
      <div className="grid h-[150px] place-items-center rounded-lg border border-dashed border-line px-4 text-center text-xs text-ink-muted">
        {empty ?? (series.length > 1 ? 'Type your waist numbers in the Weekly summary below to draw this chart.' : 'Log a few days in the Daily log to draw this chart.')}
      </div>
    );
  const vals = reference ? [...all, reference.value] : all;
  const { lo, hi, ticks } = niceScale(bars ? 0 : Math.min(...vals), Math.max(...vals), decimals ? 0 : 1);
  const n = labels.length;
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const step = pw / n;
  const x = (i: number) => pad.l + step * (i + 0.5);
  const y = (v: number) => pad.t + ph - ((v - lo) / (hi - lo)) * ph;
  const labelEvery = Math.max(1, Math.ceil(n / 8));

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.floor((px - pad.l) / step);
    setHover(i >= 0 && i < n ? i : null);
  };

  const paths = series.map((s) => {
    let d = '';
    let pen = false;
    s.values.forEach((v, i) => {
      if (v === undefined) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  });

  const tip = hover !== null ? labels[hover] : null;
  const bw = Math.max(2, Math.min(18, step - 2));

  return (
    <div className="relative">
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-soft">
          {series.map((s) => (
            <span key={s.name} className="flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded-full" style={{ background: s.color }} aria-hidden="true" /> {s.name}
            </span>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label={`${series.map((s) => s.name).join(' and ')}, ${unit}: ${labels.map((l, i) => `${l.short} ${series.map((s) => (s.values[i] !== undefined ? fmt(s.values[i]!) : 'none')).join('/')}`).join(', ')}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((tv) => (
          <g key={tv}>
            <line x1={pad.l} x2={W - pad.r} y1={y(tv)} y2={y(tv)} stroke="currentColor" className="text-line" strokeWidth={0.5} />
            <text x={pad.l - 4} y={y(tv) + 3} textAnchor="end" fontSize="8.5" fill="currentColor" className="text-ink-faint">
              {fmt(tv)}
            </text>
          </g>
        ))}
        {current >= 0 && current < n && <rect x={x(current) - step / 2} y={pad.t} width={step} height={ph} fill="#8b5cf6" opacity={0.08} />}
        {reference && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(reference.value)} y2={y(reference.value)} stroke={C_TARGET} strokeDasharray="4 3" strokeWidth={1.25} />
          </g>
        )}
        {bars
          ? series[0].values.map((v, i) =>
              v === undefined ? null : <rect key={i} x={x(i) - bw / 2} y={y(v)} width={bw} height={Math.max(0, y(lo) - y(v))} rx={Math.min(4, bw / 2)} fill={series[0].color} opacity={hover === null || hover === i ? 0.9 : 0.5} />,
            )
          : series.map((s, si) => (
              <g key={s.name}>
                <path d={paths[si]} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {s.values.map((v, i) => (v === undefined ? null : <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 3} fill={s.color} stroke="var(--surface)" strokeWidth={1.5} />))}
              </g>
            ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ph} stroke="currentColor" className="text-ink-faint" strokeWidth={0.75} />}
        {labels.map((l, i) =>
          i % labelEvery === 0 || i === n - 1 ? (
            <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="8.5" fill="currentColor" className={i === current ? 'text-violet-soft' : 'text-ink-faint'}>
              {l.short}
            </text>
          ) : null,
        )}
      </svg>
      {reference && (
        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-muted">
          <span className="w-4 border-t-[1.5px] border-dashed" style={{ borderColor: C_TARGET }} aria-hidden="true" /> {reference.label}
        </p>
      )}
      {tip && (
        <div className="pointer-events-none absolute top-6 z-10 min-w-[130px] rounded-md border border-line-strong bg-surface-2 px-2.5 py-1.5 text-[11px] shadow-lg" style={{ left: `${Math.min(70, Math.max(0, (x(hover!) / W) * 100 - 15))}%` }}>
          <p className="font-medium text-ink">
            {tip.long}
          </p>
          {series.map((s) => (
            <p key={s.name} className="flex items-center gap-1.5 text-ink-soft">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              {s.name}: <span className="num text-ink">{s.values[hover!] !== undefined ? `${fmt(s.values[hover!]!)} ${unit}` : '—'}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Daily log ────────────────────────────────────────────────────────────

function DailyLogTab({ jump, onSetup }: { jump: number; onSetup: () => void }) {
  const { state, today } = useStore();
  const weeks = useMemo(() => weekRows(state, today), [state, today]);
  const t = targetsOf(state);
  const start = startDateOf(state, today);
  const current = weekOf(start, today);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? weeks : weeks.slice(0, Math.max(current + 2, Math.min(FITNESS_WEEKS, 4)));
  const setUp = !!fitnessOSOf(state).profile.startDate;

  useEffect(() => {
    // After layout settles (the tab has just mounted), bring today into view.
    const t = window.setTimeout(() => document.getElementById(`fos-day-${today}`)?.scrollIntoView({ block: 'center', behavior: jump > 1 ? 'smooth' : 'auto' }), 60);
    return () => window.clearTimeout(t);
  }, [jump, today]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ FITNESS ]</p>
          <h1 className="mt-1 text-2xl font-semibold">Daily log</h1>
          <p className="mt-0.5 text-sm text-ink-muted">2 minutes a day. Missed a day? Leave it empty and keep going.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!setUp && (
            <Button size="sm" variant="secondary" onClick={onSetup}>
              <Settings2 size={14} aria-hidden="true" /> Set up your sheet
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => document.getElementById(`fos-day-${today}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>
            Jump to today <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="st-panel">
        <div className="sticky top-14 z-10 hidden rounded-t-[inherit] grid-cols-[120px_repeat(5,minmax(0,1fr))_64px_minmax(0,1.6fr)] gap-2 border-b border-line bg-surface px-3 py-2 text-[11px] uppercase tracking-wider text-ink-muted sm:grid">
          <span>Date</span>
          <HeadCell label="Weight (kg)" />
          <HeadCell label="Calories" target={`Target ${t.cal.toLocaleString()}`} />
          <HeadCell label="Protein (g)" target={`Target ${t.protein.toLocaleString()}`} />
          <HeadCell label="Steps" target={t.steps !== undefined ? `Target ${t.steps.toLocaleString()}` : undefined} />
          <HeadCell label="Sleep (h)" target={t.sleepH !== undefined ? `Target ${t.sleepH.toFixed(1)}` : undefined} />
          <HeadCell label="Workout" target={`${t.trainingDays} / week`} center />
          <span>Notes</span>
        </div>
        {visible.map((w) => (
          <WeekBlock key={w.start} week={w} current={w.index === current} />
        ))}
        {!showAll && visible.length < weeks.length && (
          <div className="border-t border-line p-3 text-center">
            <Button size="sm" variant="ghost" onClick={() => setShowAll(true)}>
              Show all {weeks.length} weeks
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

function HeadCell({ label, target, center }: { label: string; target?: string; center?: boolean }) {
  return (
    <span className={cn('flex flex-col', center ? 'items-center' : 'items-end')}>
      {label}
      {target && <span className="normal-case tracking-normal text-[10px] text-ink-faint">{target}</span>}
    </span>
  );
}

function WeekBlock({ week, current }: { week: WeekRow; current: boolean }) {
  return (
    <div className="border-t border-line first:border-t-0">
      <p className={cn('bg-surface-2 px-3 py-1.5 text-xs font-semibold', current ? 'text-violet-soft' : 'text-ink-soft')}>
        Week {week.index + 1} · {shortDate(week.start)} – {shortDate(week.end)}
      </p>
      {week.days.map((d) => (
        <DayLine key={d.date} d={d} />
      ))}
      <div className="grid grid-cols-3 gap-2 border-t border-line/60 bg-surface-2/50 px-3 py-1.5 text-xs sm:grid-cols-[120px_repeat(5,minmax(0,1fr))_64px_minmax(0,1.6fr)]">
        <span className="col-span-3 font-medium text-ink-soft sm:col-span-1">Week average</span>
        <Avg label="Weight" v={f1(week.weight)} />
        <Avg label="Calories" v={f0(week.cal)} />
        <Avg label="Protein" v={f0(week.protein)} />
        <Avg label="Steps" v={f0(week.steps)} />
        <Avg label="Sleep" v={f1(week.sleepH)} />
        <span className="num sm:text-center">
          <span className="text-ink-muted sm:hidden">Workouts </span>
          {week.any ? `${week.workouts}/7` : ''}
        </span>
      </div>
    </div>
  );
}

function Avg({ label, v }: { label: string; v: string }) {
  return (
    <span className="num sm:text-right">
      <span className="text-ink-muted sm:hidden">{label} </span>
      {v || <span className="text-ink-faint sm:hidden">—</span>}
    </span>
  );
}

function DayLine({ d }: { d: DayRow }) {
  const { act, today } = useStore();
  const isToday = d.date === today;
  const day = (patch: DayPatch) => !!act((s, c) => setDayEntry(s, d.date, patch, c), { silent: true });
  const mealsTip = 'From your meal log. Type a number to use yours instead.';
  return (
    <div id={`fos-day-${d.date}`} className={cn('grid grid-cols-4 items-center gap-x-2 gap-y-1 border-t border-line/40 px-3 py-1.5 sm:grid-cols-[120px_repeat(5,minmax(0,1fr))_64px_minmax(0,1.6fr)] sm:gap-y-0', isToday && 'bg-violet/[0.12] ring-1 ring-inset ring-violet/50', d.future && 'opacity-50')}>
      <span className={cn('col-span-4 text-sm sm:col-span-1', isToday ? 'font-semibold text-violet-soft' : 'text-ink-soft')}>
        {dayLabel(d.date)}
        {isToday && <span className="ml-1 text-[10px] uppercase tracking-wider">· today</span>}
      </span>
      <Cell label="Weight (kg)">
        <NumInput label={`Weight on ${d.date}`} decimals={1} value={d.weight} disabled={d.future} onCommit={(n) => !!act((s, c) => setDayWeight(s, d.date, n, c), { silent: true })} />
      </Cell>
      <Cell label="Calories">
        <NumInput label={`Calories on ${d.date}`} value={d.calFromMeals ? undefined : d.cal} placeholder={d.calFromMeals ? String(d.cal) : undefined} title={d.calFromMeals ? mealsTip : undefined} disabled={d.future} onCommit={(n) => day({ cal: n })} />
      </Cell>
      <Cell label="Protein (g)">
        <NumInput label={`Protein on ${d.date}`} value={d.proteinFromMeals ? undefined : d.protein} placeholder={d.proteinFromMeals ? String(d.protein) : undefined} title={d.proteinFromMeals ? mealsTip : undefined} disabled={d.future} onCommit={(n) => day({ protein: n })} />
      </Cell>
      <Cell label="Steps">
        <NumInput label={`Steps on ${d.date}`} value={d.steps} disabled={d.future} onCommit={(n) => day({ steps: n })} />
      </Cell>
      <Cell label="Sleep (h)">
        <NumInput label={`Sleep on ${d.date}`} decimals={1} value={d.sleepH} disabled={d.future} onCommit={(n) => day({ sleepH: n })} />
      </Cell>
      <Cell label="Workout" center>
        <input
          type="checkbox"
          className="h-5 w-5 accent-[#10b981]"
          checked={d.workout}
          disabled={d.future || d.workoutLogged}
          title={d.workoutLogged ? 'A workout is logged on this day (Training plan).' : undefined}
          aria-label={`Workout on ${d.date}`}
          onChange={(e) => day({ workout: e.target.checked })}
        />
      </Cell>
      <div className="col-span-2 sm:col-span-1">
        <TextInput label={`Notes on ${d.date}`} value={d.notes} placeholder={d.future ? '' : 'Notes'} disabled={d.future} onCommit={(s) => day({ notes: s })} />
      </div>
    </div>
  );
}

function Cell({ label, children, center }: { label: string; children: ReactNode; center?: boolean }) {
  return (
    <label className={cn('flex flex-col gap-0.5 sm:block', center && 'items-center sm:text-center')}>
      <span className="text-[10px] text-ink-muted sm:hidden">{label}</span>
      {children}
    </label>
  );
}

// ── Training plan ────────────────────────────────────────────────────────

function TrainingTab() {
  const [view, setView] = useState<'workout' | 'consistency'>('workout');
  return (
    <>
      <Segmented
        label="Training plan"
        value={view}
        onChange={setView}
        options={[
          { value: 'workout', label: 'Phase workouts' },
          { value: 'consistency', label: 'Consistency & records' },
        ]}
      />
      {view === 'workout' ? <Workout /> : <FitnessConsistency />}
    </>
  );
}

// ── Dashboard ────────────────────────────────────────────────────────────

/** A week by day, or a month by week: what was logged and how often each target was met. */
function DashboardTab() {
  const { state, today } = useStore();
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(today);
  const start = startDateOf(state, today);
  const t = targetsOf(state);
  const p = progressOf(state, today);

  let buckets: Bucket[];
  let title: string;
  let atEnd: boolean;
  let atStart: boolean;
  if (mode === 'week') {
    const wk = Math.max(0, weekOf(start, anchor));
    const w = weekRow(state, start, wk, today);
    buckets = w.days.map((d) => bucketOf([d], parseDayKey(d.date).toLocaleDateString(undefined, { weekday: 'short' }), dayLabel(d.date), d.date === today));
    title = `Week ${wk + 1} · ${shortDate(w.start)} – ${shortDate(w.end)}`;
    atEnd = w.end >= today;
    atStart = wk === 0;
  } else {
    buckets = monthBuckets(state, anchor, today);
    title = monthYear(anchor);
    atEnd = startOfMonth(anchor) >= startOfMonth(today);
    atStart = startOfMonth(anchor) <= startOfMonth(start);
  }
  const days = buckets.flatMap((b) => b.days);
  const st = periodStats(days, t);
  const step = (n: number) => setAnchor(mode === 'week' ? addDays(anchor, 7 * n) : addMonths(anchor, n));
  const avgNote = mode === 'week' ? '' : ' (weekly average)';
  const cur = buckets.findIndex((b) => b.current);
  const workoutTarget = mode === 'week' ? t.trainingDays : Math.round((t.trainingDays * st.days) / 7);
  const frac = ([a, b]: [number, number]) => (b ? `${a}/${b} days` : '—');
  const chart = (props: Omit<ChartProps, 'current' | 'empty'>) => <Chart {...props} current={cur} labels={buckets.map((b) => ({ short: b.short, long: b.long }))} empty="Nothing logged in this period yet." />;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ FITNESS ]</p>
          <h1 className="mt-1 text-2xl font-semibold">Dashboard</h1>
          <p className="mt-0.5 text-sm text-ink-muted">How much you did, and how often you hit your targets.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Period"
            size="sm"
            value={mode}
            onChange={(m) => {
              setMode(m);
              setAnchor(today);
            }}
            options={[
              { value: 'week', label: 'Weekly' },
              { value: 'month', label: 'Monthly' },
            ]}
          />
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label={`Previous ${mode}`} disabled={atStart} onClick={() => step(-1)}>
              <ChevronLeft size={16} />
            </Button>
            <span className="min-w-[170px] text-center text-sm font-medium" aria-live="polite">
              {title}
            </span>
            <Button variant="ghost" size="icon" aria-label={`Next ${mode}`} disabled={atEnd} onClick={() => step(1)}>
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        <Stat label="Days logged" value={`${st.logged}/${st.days}`} good={st.days > 0 && st.logged === st.days} />
        <Stat label="Workouts" value={`${st.workouts}/${workoutTarget}`} good={st.workouts >= workoutTarget && workoutTarget > 0} sub={mode === 'week' ? 'target a week' : 'target for the days so far'} />
        <Stat label="Calories in budget" value={frac(st.cal)} sub={`≤ ${t.cal.toLocaleString()} kcal`} />
        <Stat label="Protein hit" value={frac(st.protein)} sub={`≥ ${t.protein} g`} />
        <Stat label="Steps hit" value={t.steps !== undefined ? frac(st.steps) : '—'} sub={t.steps !== undefined ? `≥ ${t.steps.toLocaleString()}` : 'no target set'} />
        <Stat label="Sleep hit" value={t.sleepH !== undefined ? frac(st.sleep) : '—'} sub={t.sleepH !== undefined ? `≥ ${t.sleepH.toFixed(1)} h` : 'no target set'} />
        <Stat label="Weight change" value={st.weightChange !== undefined ? `${st.weightChange > 0 ? '+' : st.weightChange < 0 ? '−' : ''}${f1(Math.abs(st.weightChange))} kg` : '—'} sub="first to last weigh-in" />
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Panel title={mode === 'week' ? 'Workouts by day' : 'Workouts by week (days trained)'}>{chart({ unit: 'days', bars: true, series: [{ name: 'Workouts', color: C_CAL, values: buckets.map((b) => (b.days.every((d) => d.future) ? undefined : b.workouts)) }], reference: mode === 'month' ? { value: t.trainingDays, label: `target ${t.trainingDays} a week` } : undefined })}</Panel>
        <Panel title={`Calories${avgNote}, kcal`}>{chart({ unit: 'kcal', bars: true, series: [{ name: 'Calories', color: C_CAL, values: buckets.map((b) => b.cal) }], reference: { value: t.cal, label: `target ${t.cal.toLocaleString()}` } })}</Panel>
        <Panel title={`Protein${avgNote}, g`}>{chart({ unit: 'g', bars: true, series: [{ name: 'Protein', color: C_CAL, values: buckets.map((b) => b.protein) }], reference: { value: t.protein, label: `target ${t.protein} g` } })}</Panel>
        <Panel title={`Steps${avgNote}`}>{chart({ unit: 'steps', bars: true, series: [{ name: 'Steps', color: C_CAL, values: buckets.map((b) => b.steps) }], reference: t.steps !== undefined ? { value: t.steps, label: `target ${t.steps.toLocaleString()}` } : undefined })}</Panel>
        <Panel title={`Sleep${avgNote}, hours`}>{chart({ unit: 'h', decimals: 1, bars: true, series: [{ name: 'Sleep', color: C_CAL, values: buckets.map((b) => b.sleepH) }], reference: t.sleepH !== undefined ? { value: t.sleepH, label: `target ${t.sleepH.toFixed(1)} h` } : undefined })}</Panel>
        <Panel title={`Weight${avgNote}, kg`}>{chart({ unit: 'kg', decimals: 1, series: [{ name: 'Weight', color: C_WEIGHT, values: buckets.map((b) => b.weight) }], reference: p.startWeight !== undefined ? { value: p.startWeight, label: `start ${f1(p.startWeight)}` } : undefined })}</Panel>
      </div>
    </>
  );
}

// ── Setup ("Start here") ─────────────────────────────────────────────────

function SetupTab({ onDone }: { onDone: () => void }) {
  const { state, act, today } = useStore();
  const pr = fitnessOSOf(state).profile;
  const guess = startDateOf(state, today);
  const save = (patch: Parameters<typeof setFitnessProfile>[1]) => !!act((s) => setFitnessProfile(s, patch), { success: 'Saved' });
  return (
    <>
      <div>
        <p className="num text-xs tracking-[0.18em] text-arc-soft">[ FITNESS ]</p>
        <h1 className="mt-1 text-2xl font-semibold">Start here</h1>
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="1 · Fill in your details" className="lg:col-span-6">
          <div className="flex flex-col gap-3">
            <SetupRow label="First name" hint="Type your first name.">
              <TextInput label="First name" value={pr.firstName} onCommit={(v) => save({ firstName: v })} />
            </SetupRow>
            <SetupRow label="Start date" hint={pr.startDate ? 'Every date in the Daily log counts from this day.' : `Not set: using ${dayLabel(guess)}, the first day you logged anything.`}>
              <TextInput type="date" label="Start date" value={pr.startDate ?? ''} onCommit={(v) => save({ startDate: v || null })} />
            </SetupRow>
            <SetupRow label="Starting weight (kg)" hint="Weigh in the morning, before you eat or drink.">
              <NumInput label="Starting weight" decimals={1} value={pr.startWeightKg} placeholder={state.nutrition.weights[0] ? String(state.nutrition.weights[0].kg) : undefined} onCommit={(n) => save({ startWeightKg: n })} />
            </SetupRow>
            <SetupRow label="Starting upper waist (in)" hint="Use a tape, in inches.">
              <NumInput label="Starting upper waist" decimals={1} value={pr.startUpperWaistIn} onCommit={(n) => save({ startUpperWaistIn: n })} />
            </SetupRow>
            <SetupRow label="Starting lower waist (in)" hint="Use a tape, in inches.">
              <NumInput label="Starting lower waist" decimals={1} value={pr.startLowerWaistIn} onCommit={(n) => save({ startLowerWaistIn: n })} />
            </SetupRow>
          </div>
        </Panel>
        <div className="flex flex-col gap-5 lg:col-span-6">
          <Steps
            title="2 · Set your targets"
            items={[
              'On the Progress tab, pick your goal: Lose fat, Build muscle, or Maintain / recomp. Working on a health marker like blood sugar or cholesterol? Pick the goal that fits your weight.',
              'Fill in your daily targets there: calories, protein, steps, sleep, and training days a week.',
              'Already know your targets? Type them in and start logging today.',
            ]}
          />
          <Steps
            title="3 · Every day: 2 minutes"
            items={[
              'Open the Daily log (or tap “Log today” on Progress).',
              'Weigh yourself in the morning, before you eat or drink, and type it under Weight.',
              'Type the calories and protein you ate. A close guess is fine. Days you log meals on the Diet plan fill in by themselves.',
              'Type your steps from your phone or watch, and how many hours you slept last night.',
              'Tick Workout if you trained. Days with a logged workout tick themselves.',
              'Missed a day? Leave it empty and keep going.',
            ]}
          />
          <Steps title="4 · Once a week" items={['Measure your upper and lower waist with a tape, in inches, the same way on the same day each week.', 'Type both numbers in that week’s row of the Weekly summary on Progress.']} />
          <Steps
            title="What it does for you"
            bullet
            items={[
              'Works out your weekly averages by itself.',
              'Shows where you started, where you are now, and how much you’ve lost or gained, and draws your charts.',
              'Your weight goes up and down every day. That’s normal: watch the weekly average.',
            ]}
          />
          <Button variant="primary" className="self-start" onClick={onDone}>
            Done? Go to Progress <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </>
  );
}

function SetupRow({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 sm:grid-cols-[180px_1fr] sm:items-center sm:gap-3">
      <span className="text-sm text-ink-soft">{label}</span>
      <span className="flex flex-col gap-0.5">
        {children}
        <span className="text-[11px] text-ink-muted">{hint}</span>
      </span>
    </label>
  );
}

function Steps({ title, items, bullet }: { title: string; items: string[]; bullet?: boolean }) {
  return (
    <Panel title={title}>
      <ol className="flex flex-col gap-2 text-sm text-ink-soft">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="num w-4 shrink-0 text-right text-ink-faint">{bullet ? '•' : i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
