import { useMemo, useState, type FormEvent } from 'react';
import { Dumbbell, HeartPulse, Moon, Plus, Scale, Trash2, Trophy } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { SCHEDULE_SLOTS, type ScheduleSlot } from '../domain/lifePlan';
import { addMeasurement, deleteMeasurement, fitnessPlanOf, fitnessWeek, fitnessWeeks, personalRecords, sessionsByMonth, setFitnessTargets, setScheduleDay, weighIns, type DayKind } from '../engine/fitnessPlan';
import { logWeight } from '../engine/nutrition';
import { readPlan } from '../engine/lifePlanRead';
import { byImportance, goalView, isCounted } from '../engine/lifePlan';
import { addDays, formatDay, parseDayKey, shortWeekday, startOfWeek } from '../lib/date';
import { cn } from '../lib/cn';
import { Button, Empty, Panel } from '../components/ui';
import { GoalRow } from '../components/lifePlan';

/**
 * Fitness → Training plan → Consistency: your own schedule and targets, and how consistently you keep them. Sessions,
 * cardio and records come from the workout log; weight from your weigh-ins.
 */

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const KIND_STYLE: Record<DayKind, { bg: string; label: string }> = {
  gym: { bg: '#10b981', label: 'Gym' },
  cardio: { bg: '#3b82f6', label: 'Cardio only' },
  rest: { bg: 'rgba(148,163,184,0.18)', label: 'Rest' },
  future: { bg: 'transparent', label: 'Not yet' },
};

export function FitnessConsistency() {
  const { state, act, today } = useStore();
  const { navigate } = useUI();
  const plan = fitnessPlanOf(state);
  const week = fitnessWeek(state, today, today);
  const weeks = useMemo(() => fitnessWeeks(state, today, today, 16), [state, today]);
  const year = Number(today.slice(0, 4));
  const months = useMemo(() => sessionsByMonth(state, year), [state, year]);
  const prs = useMemo(() => personalRecords(state).slice(0, 10), [state]);
  const weights = weighIns(state);
  const p = readPlan(state, today);
  const goals = p.goals.filter((g) => g.areaId === 'fitness' || p.areas.find((a) => a.id === g.areaId && /fitness|health/i.test(a.name))).map((g) => goalView(p, g, today)).filter(isCounted).sort(byImportance);
  const last4 = weeks.slice(-4);
  const avg4 = last4.reduce((n, w) => n + w.sessions, 0) / 4;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ FITNESS ]</p>
          <h2 className="mt-1 text-2xl font-semibold">Training consistency</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Your schedule, your targets, and how well this week and the last few months kept them.</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => navigate('workout')}>
          <Dumbbell size={14} aria-hidden="true" /> Log a workout
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Sessions this week" value={`${week.sessions} / ${plan.sessionsPerWeek}`} tone={week.sessions >= plan.sessionsPerWeek ? 'text-jade' : 'text-arc-soft'} />
        <Tile label="Cardio this week" value={`${week.cardioMin} / ${plan.cardioMinPerWeek} min`} tone={week.cardioMin >= plan.cardioMinPerWeek ? 'text-jade' : 'text-arc-soft'} />
        <Tile label="Last 4 weeks" value={`${avg4.toFixed(1)} a week`} tone={avg4 >= plan.sessionsPerWeek ? 'text-jade' : avg4 >= plan.sessionsPerWeek * 0.75 ? 'text-ember-soft' : 'text-rose'} sub={`Target ${plan.sessionsPerWeek}`} />
        <Tile label="Latest weight" value={weights.length ? `${weights[weights.length - 1].kg} kg` : '—'} sub={weights.length ? formatDay(weights[weights.length - 1].date, today) : 'Log a weigh-in below'} />
      </div>

      <Panel title="This week: planned vs done">
        <div className="grid grid-cols-7 gap-1.5">
          {week.days.map((d, i) => {
            const kept = d.planned === 'gym' ? d.strength : d.planned === 'cardio' ? d.cardioMin > 0 : d.planned === 'rest' ? !d.strength : true;
            return (
              <div key={d.day} className={cn('flex flex-col items-center gap-1 rounded-lg border p-2 text-center', d.day === today ? 'border-violet/60 bg-violet/[0.06]' : 'border-line')}>
                <span className="text-[10px] uppercase tracking-wider text-ink-muted">{DAYS[i]}</span>
                <span className="text-[11px] text-ink-soft">{SCHEDULE_SLOTS.find((s) => s.id === d.planned)?.label}</span>
                <span className={cn('grid h-8 w-8 place-items-center rounded-full', d.kind === 'future' ? 'border border-dashed border-line-strong text-ink-faint' : '')} style={{ background: KIND_STYLE[d.kind].bg }} title={KIND_STYLE[d.kind].label}>
                  {d.kind === 'gym' ? <Dumbbell size={14} className="text-white" /> : d.kind === 'cardio' ? <HeartPulse size={14} className="text-white" /> : d.kind === 'rest' ? <Moon size={13} className="text-ink-muted" /> : null}
                </span>
                {d.kind !== 'future' && d.planned && <span className={cn('text-[10px]', kept ? 'text-jade' : 'text-rose')}>{kept ? 'kept' : 'missed'}</span>}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">
          {week.keptGym} of {week.plannedGym} planned gym days trained · {week.restDays} rest day{week.restDays === 1 ? '' : 's'} so far
        </p>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Consistency, last 16 weeks" className="lg:col-span-7">
          <Heatmap weeks={weeks} today={today} />
        </Panel>
        <Panel title="Sessions a week" className="lg:col-span-5">
          <WeekBars weeks={weeks.slice(-12)} target={plan.sessionsPerWeek} today={today} />
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title={`Sessions by month, ${year}`} className="lg:col-span-7">
          <MonthBars counts={months} current={Number(today.slice(5, 7)) - 1} target={Math.round((plan.sessionsPerWeek * 52) / 12)} />
        </Panel>
        <Panel title="Fitness goals" className="lg:col-span-5">
          {goals.length === 0 ? (
            <p className="text-sm text-ink-muted">No fitness goals yet. Add one on the Goals page, e.g. “Reach 75 kg” measured from your latest weigh-in, so it moves by itself.</p>
          ) : (
            <div className="flex flex-col gap-1">
              {goals.map((v) => (
                <GoalRow key={v.goal.id} v={v} />
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <WeightPanel />
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Trophy size={13} aria-hidden="true" /> Personal records
            </span>
          }
          className="lg:col-span-5"
        >
          {prs.length === 0 ? (
            <p className="text-sm text-ink-muted">Records appear here from the weights in your logged workouts.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line/60 text-sm">
              {prs.map((r) => (
                <li key={r.exercise} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate">{r.exercise}</span>
                  <span className="num shrink-0 font-semibold">
                    {r.weight} kg × {r.reps}
                  </span>
                  <span className="w-14 shrink-0 text-right text-[11px] text-ink-muted">{formatDay(r.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Measurements />
        <Panel title="My schedule and targets" className="lg:col-span-5">
          <p className="mb-3 text-xs text-ink-muted">What each day of the week is for. This is your plan; nothing is enforced.</p>
          <div className="grid grid-cols-7 gap-1.5">
            {DAYS.map((d, i) => (
              <label key={d} className="flex flex-col items-center gap-1 text-[11px] text-ink-muted">
                {d}
                <select className="st-input h-8 w-full px-1 text-xs" value={plan.schedule[i]} onChange={(e) => act((s) => setScheduleDay(s, i, e.target.value as ScheduleSlot), { silent: true })} aria-label={`Plan for ${d}`}>
                  {SCHEDULE_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <NumberSetting label="Gym sessions a week" value={plan.sessionsPerWeek} onCommit={(n) => act((s) => setFitnessTargets(s, { sessionsPerWeek: n }), { success: 'Target saved' })} />
            <NumberSetting label="Cardio minutes a week" value={plan.cardioMinPerWeek} onCommit={(n) => act((s) => setFitnessTargets(s, { cardioMinPerWeek: n }), { success: 'Target saved' })} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Tile({ label, value, tone, sub }: { label: string; value: string; tone?: string; sub?: string }) {
  return (
    <div className="st-panel p-3.5">
      <p className="st-label">{label}</p>
      <p className={cn('num mt-1.5 text-xl font-semibold', tone)}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-ink-muted">{sub}</p>}
    </div>
  );
}

function Heatmap({ weeks, today }: { weeks: ReturnType<typeof fitnessWeeks>; today: string }) {
  return (
    <div>
      <div className="flex gap-1">
        <div className="flex flex-col gap-1 pr-1 pt-4">
          {DAYS.map((d, i) => (
            <span key={d} className={cn('h-4 text-[9px] leading-4 text-ink-faint', i % 2 === 1 && 'invisible')}>
              {d}
            </span>
          ))}
        </div>
        {weeks.map((w) => (
          <div key={w.start} className="flex flex-1 flex-col gap-1">
            <span className="h-3 truncate text-center text-[9px] text-ink-faint">{parseDayKey(w.start).getDate() <= 7 ? parseDayKey(w.start).toLocaleDateString(undefined, { month: 'short' }) : ''}</span>
            {w.days.map((d) => (
              <span
                key={d.day}
                className={cn('h-4 rounded-sm', d.day === today && 'ring-1 ring-violet-soft')}
                style={{ background: d.kind === 'future' ? 'transparent' : KIND_STYLE[d.kind].bg, outline: d.kind === 'future' ? '1px dashed rgba(148,163,184,0.2)' : undefined }}
                title={`${shortWeekday(d.day)} ${formatDay(d.day)}: ${KIND_STYLE[d.kind].label}${d.cardioMin ? ` · ${d.cardioMin} min cardio` : ''}`}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-muted">
        {(['gym', 'cardio', 'rest'] as DayKind[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: KIND_STYLE[k].bg }} aria-hidden="true" /> {KIND_STYLE[k].label}
          </span>
        ))}
      </p>
    </div>
  );
}

function WeekBars({ weeks, target, today }: { weeks: ReturnType<typeof fitnessWeeks>; target: number; today: string }) {
  const w = 300;
  const h = 110;
  const max = Math.max(target, 7, ...weeks.map((x) => x.sessions));
  const bw = w / weeks.length;
  const y = (n: number) => h - (n / max) * h;
  const thisWeek = startOfWeek(today);
  return (
    <svg viewBox={`0 0 ${w} ${h + 14}`} className="w-full" role="img" aria-label={`Sessions per week for ${weeks.length} weeks against a target of ${target}`}>
      <line x1={0} x2={w} y1={y(target)} y2={y(target)} stroke="#10b981" strokeDasharray="4 3" strokeWidth={1} />
      <text x={w - 2} y={y(target) - 3} textAnchor="end" fontSize="9" fill="#10b981">
        target {target}
      </text>
      {weeks.map((wk, i) => (
        <g key={wk.start}>
          <title>{`Week of ${formatDay(wk.start)}: ${wk.sessions} sessions, ${wk.cardioMin} min cardio`}</title>
          <rect x={i * bw + bw * 0.18} y={y(wk.sessions)} width={bw * 0.64} height={h - y(wk.sessions)} rx={2} fill={wk.sessions >= target ? '#10b981' : wk.start === thisWeek ? '#8b5cf6' : '#3b82f6'} opacity={0.85} />
          <text x={i * bw + bw / 2} y={h + 11} textAnchor="middle" fontSize="8" fill="currentColor" className="text-ink-faint">
            {parseDayKey(wk.start).getDate()}/{parseDayKey(wk.start).getMonth() + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

function MonthBars({ counts, current, target }: { counts: number[]; current: number; target: number }) {
  const max = Math.max(target, 1, ...counts);
  return (
    <div>
      <div className="flex h-32 items-end gap-1.5">
        {counts.map((n, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${n} sessions`}>
            <span className="num text-[10px] text-ink-muted">{n || ''}</span>
            <span className={cn('w-full rounded-t-sm', i > current ? 'bg-surface-3' : n >= target ? 'bg-jade/80' : 'bg-arc/70')} style={{ height: `${Math.max(2, (n / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        {['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].map((m, i) => (
          <span key={i} className={cn('flex-1 text-center text-[10px]', i === current ? 'font-semibold text-violet-soft' : 'text-ink-faint')}>
            {m}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-ink-muted">Green: at or above about {target} sessions (your weekly target over a month).</p>
    </div>
  );
}

function WeightPanel() {
  const { state, act, today } = useStore();
  const all = weighIns(state);
  const recent = all.filter((w) => w.date >= addDays(today, -180));
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(today);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (act((s, c) => logWeight(s, date, Number(kg), c), { success: `Weight logged · ${kg} kg` })) setKg('');
  };
  const w = 640;
  const h = 170;
  const vals = recent.map((x) => x.kg);
  const lo = Math.min(...vals) - 1;
  const hi = Math.max(...vals) + 1;
  const x = (i: number) => (recent.length < 2 ? w / 2 : (i / (recent.length - 1)) * w);
  const y = (v: number) => h - ((v - lo) / (hi - lo || 1)) * h;
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Scale size={13} aria-hidden="true" /> Weight, last 6 months
        </span>
      }
      className="lg:col-span-7"
    >
      {recent.length === 0 ? (
        <Empty title="No weigh-ins yet">Log your weight below once or twice a week, at the same time of day.</Empty>
      ) : (
        <svg viewBox={`-8 -8 ${w + 16} ${h + 28}`} className="w-full" role="img" aria-label={`Weight from ${recent[0].kg} kg to ${recent[recent.length - 1].kg} kg`}>
          <polyline fill="none" stroke="#8b5cf6" strokeWidth={2.5} points={recent.map((p, i) => `${x(i)},${y(p.kg)}`).join(' ')} />
          {recent.map((p, i) => (
            <circle key={p.date} cx={x(i)} cy={y(p.kg)} r={3.5} fill="#8b5cf6">
              <title>{`${formatDay(p.date)}: ${p.kg} kg`}</title>
            </circle>
          ))}
          <text x={0} y={h + 16} fontSize="10" fill="currentColor" className="text-ink-muted">
            {formatDay(recent[0].date)} · {recent[0].kg} kg
          </text>
          <text x={w} y={h + 16} textAnchor="end" fontSize="10" fill="currentColor" className="text-ink-muted">
            {formatDay(recent[recent.length - 1].date)} · {recent[recent.length - 1].kg} kg
          </text>
        </svg>
      )}
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <input type="date" className="st-input num h-9 w-40" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Weigh-in date" />
        <input className="st-input num h-9 w-28" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="kg" aria-label="Weight in kg" />
        <Button size="sm" variant="secondary" type="submit" disabled={!(Number(kg) > 0)}>
          <Plus size={14} aria-hidden="true" /> Log weight
        </Button>
      </form>
    </Panel>
  );
}

function Measurements() {
  const { state, act, today } = useStore();
  const list = fitnessPlanOf(state).measurements;
  const [f, setF] = useState({ date: today, waist: '', chest: '', arms: '', hips: '', bodyFat: '' });
  const num = (s: string) => (s.trim() ? Number(s) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (act((s) => addMeasurement(s, { date: f.date, waist: num(f.waist), chest: num(f.chest), arms: num(f.arms), hips: num(f.hips), bodyFat: num(f.bodyFat) }), { success: 'Measurements saved' }))
      setF({ ...f, waist: '', chest: '', arms: '', hips: '', bodyFat: '' });
  };
  const cols = [
    ['waist', 'Waist cm'],
    ['chest', 'Chest cm'],
    ['arms', 'Arms cm'],
    ['hips', 'Hips cm'],
    ['bodyFat', 'Body fat %'],
  ] as const;
  return (
    <Panel title="Body measurements" className="lg:col-span-7">
      {list.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="py-1.5 font-medium">Date</th>
                {cols.map(([, l]) => (
                  <th key={l} className="py-1.5 text-right font-medium">
                    {l}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {[...list].reverse().map((m) => (
                <tr key={m.id} className="border-t border-line/60">
                  <td className="py-1.5">{formatDay(m.date, today)}</td>
                  {cols.map(([k]) => (
                    <td key={k} className="num py-1.5 text-right">
                      {m[k] ?? '—'}
                    </td>
                  ))}
                  <td className="w-8 text-right">
                    <button type="button" onClick={() => act((s) => deleteMeasurement(s, m.id), { silent: true })} aria-label="Delete these measurements" className="text-ink-faint hover:text-rose">
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form onSubmit={submit} className={cn('flex flex-wrap items-center gap-2', list.length > 0 && 'mt-3 border-t border-line pt-3')}>
        <input type="date" className="st-input num h-9 w-40" value={f.date} max={today} onChange={(e) => e.target.value && setF({ ...f, date: e.target.value })} aria-label="Date" />
        {cols.map(([k, l]) => (
          <input key={k} className="st-input num h-9 w-24" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={l} aria-label={l} />
        ))}
        <Button size="sm" variant="secondary" type="submit" disabled={!cols.some(([k]) => f[k].trim())}>
          <Plus size={14} aria-hidden="true" /> Save
        </Button>
      </form>
    </Panel>
  );
}

function NumberSetting({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setV(String(value));
  }
  return (
    <label className="flex flex-col gap-1 text-xs text-ink-soft">
      {label}
      <input
        className="st-input num h-9 w-full"
        inputMode="numeric"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => Number(v) !== value && v.trim() && onCommit(Number(v))}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
    </label>
  );
}
