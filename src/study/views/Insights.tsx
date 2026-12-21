import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, BarChart3, CalendarRange, Minus } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { TONE_HEX } from '../domain/lifePlan';
import { rupees } from '../domain/money';
import { STATUS_META, byImportance, type GoalStatus, type GoalView } from '../engine/lifePlan';
import { readPlan } from '../engine/lifePlanRead';
import { activityByDay, goalsInPeriod, lookBack, periodOf, plannedVsDone, weeksOfMonth, type InsightFilter, type MonthLook } from '../engine/insights';
import { formatDay, monthYear } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Panel } from '../components/ui';
import { AreaDot, useOpenGoal } from '../components/lifePlan';

/**
 * Plan → Insights: how the plan is going, as pictures. One filter bar (year, month, week, life area,
 * goal status) drives every chart; the three-month look-back sits on top, unfiltered.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const STATUSES: GoalStatus[] = ['done', 'in-progress', 'at-risk', 'delayed', 'upcoming', 'paused'];
const LEVELS = ['rgba(148,163,184,0.12)', '#10b98144', '#10b98188', '#10b981cc', '#10b981'];

export function Insights() {
  const { state, today } = useStore();
  const p = readPlan(state, today);
  const [f, setF] = useState<InsightFilter>(() => ({ year: Number(today.slice(0, 4)), month: today.slice(5, 7), week: 'all', area: 'all', status: 'all' }));
  const set = (patch: Partial<InsightFilter>) => setF((x) => ({ ...x, ...patch }));
  const period = periodOf(f);
  const goals = useMemo(() => goalsInPeriod(state, f, today), [state, f, today]);
  const buckets = useMemo(() => plannedVsDone(state, f, today), [state, f, today]);
  const days = useMemo(() => activityByDay(state, f, today), [state, f, today]);
  const looks = useMemo(() => lookBack(state, today), [state, today]);
  const years = [...new Set([Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1, ...p.goals.map((g) => Number(g.start.slice(0, 4)))])].sort();
  const periodLabel = period.unit === 'week' ? `Week of ${formatDay(period.from)}` : period.unit === 'month' ? monthYear(period.from) : String(f.year);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="num text-xs tracking-[0.18em] text-arc-soft">[ INSIGHTS ]</p>
        <h1 className="mt-1 text-2xl font-semibold">How the plan is going</h1>
        <p className="mt-0.5 text-sm text-ink-muted">Pictures of your progress. Use the filters to look at a year, a month or a week, one life area, or one kind of goal.</p>
      </div>

      <LookBack looks={looks} />

      <div className="z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface/95 p-3 backdrop-blur lg:sticky lg:top-0">
        <CalendarRange size={15} className="text-ink-muted" aria-hidden="true" />
        <select className="st-input h-9 w-24" value={f.year} onChange={(e) => set({ year: Number(e.target.value), week: 'all' })} aria-label="Year">
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select className="st-input h-9 w-32" value={f.month} onChange={(e) => set({ month: e.target.value, week: 'all' })} aria-label="Month">
          <option value="all">Whole year</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, '0')}>
              {m}
            </option>
          ))}
        </select>
        <select className="st-input h-9 w-36" value={f.week} onChange={(e) => set({ week: e.target.value })} aria-label="Week" disabled={f.month === 'all'}>
          <option value="all">Whole month</option>
          {f.month !== 'all' &&
            weeksOfMonth(f.year, f.month).map((w) => (
              <option key={w} value={w}>
                Week of {formatDay(w)}
              </option>
            ))}
        </select>
        <select className="st-input h-9 w-56" value={f.area} onChange={(e) => set({ area: e.target.value })} aria-label="Life area">
          <option value="all">All life areas</option>
          {p.areas
            .filter((a) => !a.archived)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
        <select className="st-input h-9 w-36" value={f.status} onChange={(e) => set({ status: e.target.value as GoalStatus | 'all' })} aria-label="Goal status">
          <option value="all">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </select>
        <span className="ml-auto text-xs text-ink-muted">Showing {periodLabel}</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Goal status" className="lg:col-span-5">
          <Donut goals={goals} />
        </Panel>
        <Panel title="Progress by life area" className="lg:col-span-7">
          <AreaBars goals={goals} />
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title={`Planned vs done · by ${period.unit === 'year' ? 'month' : period.unit === 'month' ? 'week' : 'day'}`} className="lg:col-span-7">
          <PlannedDone buckets={buckets} today={today} />
        </Panel>
        <Panel title="Consistency" className="lg:col-span-5">
          <Heatmap days={days} unit={period.unit} />
        </Panel>
      </div>

      <GoalTable goals={goals} />
    </div>
  );
}

// ── Three-month look-back ────────────────────────────────────────────────

function LookBack({ looks }: { looks: MonthLook[] }) {
  const rows: { label: string; get: (m: MonthLook) => number; fmt: (n: number) => string }[] = [
    { label: 'Milestones done', get: (m) => m.milestonesDone, fmt: String },
    { label: 'Goals achieved', get: (m) => m.goalsAchieved, fmt: String },
    { label: 'Planner tasks done', get: (m) => (m.tasksPlanned ? m.tasksDone / m.tasksPlanned : 0), fmt: (n) => `${Math.round(n * 100)}%` },
    { label: 'Study hours', get: (m) => m.studyMin / 60, fmt: (n) => n.toFixed(1) },
    { label: 'Workouts', get: (m) => m.workouts, fmt: String },
    { label: 'Saved', get: (m) => m.saved, fmt: (n) => rupees(n) },
  ];
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <BarChart3 size={13} aria-hidden="true" /> The last three months
        </span>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
              <th className="py-1.5 font-medium" />
              {looks.map((m) => (
                <th key={m.month} className="py-1.5 text-right font-medium">
                  {monthYear(m.month)}
                </th>
              ))}
              <th className="w-12 py-1.5 text-right font-medium">Trend</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const a = r.get(looks[looks.length - 2] ?? looks[0]);
              const b = r.get(looks[looks.length - 1]);
              const dir = b > a * 1.05 + 1e-9 ? 'up' : b < a * 0.95 - 1e-9 ? 'down' : 'flat';
              return (
                <tr key={r.label} className="border-t border-line/60">
                  <td className="py-1.5 text-ink-soft">{r.label}</td>
                  {looks.map((m) => (
                    <td key={m.month} className="num py-1.5 text-right">
                      {r.fmt(r.get(m))}
                    </td>
                  ))}
                  <td className="py-1.5 text-right">
                    {dir === 'up' ? <ArrowUp size={14} className="ml-auto text-jade" aria-label="up" /> : dir === 'down' ? <ArrowDown size={14} className="ml-auto text-rose" aria-label="down" /> : <Minus size={14} className="ml-auto text-ink-faint" aria-label="about the same" />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-ink-muted">This month is still running. Trend compares it with last month.</p>
    </Panel>
  );
}

// ── Charts ───────────────────────────────────────────────────────────────

function Donut({ goals }: { goals: GoalView[] }) {
  const counts = STATUSES.map((s) => ({ s, n: goals.filter((v) => v.status === s).length })).filter((x) => x.n);
  const total = counts.reduce((n, x) => n + x.n, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  if (!total) return <p className="text-sm text-ink-muted">No goals match these filters.</p>;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label={counts.map((x) => `${x.n} ${STATUS_META[x.s].label.toLowerCase()}`).join(', ')}>
        <circle cx={70} cy={70} r={r} fill="none" stroke="rgba(148,163,184,0.15)" strokeWidth={18} />
        {counts.map((x) => {
          const len = (x.n / total) * c;
          const el = (
            <circle key={x.s} cx={70} cy={70} r={r} fill="none" stroke={STATUS_META[x.s].hex} strokeWidth={18} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)">
              <title>{`${STATUS_META[x.s].label}: ${x.n}`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
        <text x={70} y={68} textAnchor="middle" fontSize="26" fontWeight="600" fill="currentColor">
          {total}
        </text>
        <text x={70} y={86} textAnchor="middle" fontSize="10" fill="currentColor" className="text-ink-muted">
          goals
        </text>
      </svg>
      <ul className="flex flex-col gap-1.5 text-sm">
        {counts.map((x) => (
          <li key={x.s} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_META[x.s].hex }} aria-hidden="true" />
            <span className="w-24">{STATUS_META[x.s].label}</span>
            <span className="num text-ink-soft">{x.n}</span>
            <span className="num text-[11px] text-ink-muted">{Math.round((x.n / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AreaBars({ goals }: { goals: GoalView[] }) {
  const byArea = new Map<string, GoalView[]>();
  for (const v of goals) byArea.set(v.goal.areaId, [...(byArea.get(v.goal.areaId) ?? []), v]);
  const rows = [...byArea.values()]
    .map((list) => ({ area: list[0].area, list, avg: list.reduce((n, v) => n + v.progress, 0) / list.length, time: list.reduce((n, v) => n + v.elapsed, 0) / list.length }))
    .sort((a, b) => b.avg - a.avg);
  if (!rows.length) return <p className="text-sm text-ink-muted">No goals match these filters.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map(({ area, list, avg, time }) => (
        <li key={area?.id ?? 'none'}>
          <div className="flex items-center gap-2 text-sm">
            <AreaDot area={area} />
            <span className="min-w-0 flex-1 truncate">{area?.name ?? 'No area'}</span>
            <span className="text-[11px] text-ink-muted">
              {list.length} goal{list.length === 1 ? '' : 's'}
            </span>
            <span className="num w-10 text-right text-sm font-semibold">{Math.round(avg * 100)}%</span>
          </div>
          <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3">
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${avg * 100}%`, background: area ? TONE_HEX[area.tone] : '#64748b' }} />
            <span className="absolute inset-y-0 w-0.5 bg-ink-soft" style={{ left: `${time * 100}%` }} title={`${Math.round(time * 100)}% of the time gone`} />
          </div>
        </li>
      ))}
      <li className="text-[11px] text-ink-muted">Bar: average progress of the area’s goals. Tick: how much of their time has gone. A bar short of its tick is behind.</li>
    </ul>
  );
}

function PlannedDone({ buckets, today }: { buckets: ReturnType<typeof plannedVsDone>; today: string }) {
  const w = 560;
  const h = 150;
  const max = Math.max(1, ...buckets.map((b) => b.planned));
  const bw = w / buckets.length;
  const total = buckets.reduce((a, b) => ({ planned: a.planned + b.planned, done: a.done + b.done }), { planned: 0, done: 0 });
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h + 18}`} className="w-full" role="img" aria-label={`Planned ${total.planned}, done ${total.done}`}>
        {buckets.map((b, i) => {
          const ph = (b.planned / max) * h;
          const dh = (b.done / max) * h;
          const future = b.from > today;
          return (
            <g key={b.from}>
              <title>{`${b.label}: ${b.done} of ${b.planned} done`}</title>
              <rect x={i * bw + bw * 0.18} y={h - ph} width={bw * 0.64} height={ph} rx={3} fill="none" stroke="rgba(148,163,184,0.5)" />
              <rect x={i * bw + bw * 0.18} y={h - dh} width={bw * 0.64} height={dh} rx={3} fill={b.planned && b.done === b.planned ? '#10b981' : '#3b82f6'} opacity={0.85} />
              {b.planned > 0 && (
                <text x={i * bw + bw / 2} y={h - ph - 4} textAnchor="middle" fontSize="11" fill="currentColor" className="text-ink-muted">
                  {Math.round((b.done / b.planned) * 100)}%
                </text>
              )}
              <text x={i * bw + bw / 2} y={h + 14} textAnchor="middle" fontSize="11" fill="currentColor" className={future ? 'text-ink-faint' : 'text-ink-soft'}>
                {b.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-[11px] text-ink-muted">
        Outline: planned (Planner tasks and milestones due). Fill: done. In total {total.done} of {total.planned}
        {total.planned ? ` (${Math.round((total.done / total.planned) * 100)}%)` : ''}. With a life area chosen, only milestones and tasks planned for them count.
      </p>
    </div>
  );
}

function Heatmap({ days, unit }: { days: ReturnType<typeof activityByDay>; unit: 'year' | 'month' | 'week' }) {
  // Lay out as weeks (columns) × weekdays (rows), starting on the first Monday.
  const first = days[0]?.day;
  if (!first) return null;
  const pad = (new Date(`${first}T12:00:00`).getDay() + 6) % 7;
  const cells: ((typeof days)[number] | null)[] = [...Array(pad).fill(null), ...days];
  const cols = Math.ceil(cells.length / 7);
  const active = days.filter((d) => !d.future && d.level > 0).length;
  const past = days.filter((d) => !d.future).length;
  const size = unit === 'year' ? 'h-2.5' : unit === 'month' ? 'h-6' : 'h-10';
  return (
    <div>
      <div className="flex gap-[3px] overflow-x-auto">
        {Array.from({ length: cols }, (_, c) => (
          <div key={c} className="flex flex-1 flex-col gap-[3px]" style={{ minWidth: unit === 'year' ? 8 : 22 }}>
            {Array.from({ length: 7 }, (_, r) => {
              const d = cells[c * 7 + r];
              return d ? (
                <span key={r} className={cn('rounded-sm', size)} style={{ background: d.future ? 'transparent' : LEVELS[d.level], outline: d.future ? '1px dashed rgba(148,163,184,0.18)' : undefined }} title={`${formatDay(d.day)}: ${d.future ? 'not yet' : d.score ? `activity ${d.score}` : 'nothing logged'}`} />
              ) : (
                <span key={r} className={size} />
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
        Less
        {LEVELS.map((c, i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} aria-hidden="true" />
        ))}
        More · active on {active} of {past} days
      </p>
      <p className="mt-1 text-[11px] text-ink-faint">Counts done tasks and milestones, every 30 min of study, and workouts (for the chosen area).</p>
    </div>
  );
}

function GoalTable({ goals }: { goals: GoalView[] }) {
  const { today } = useStore();
  const open = useOpenGoal();
  const list = [...goals].sort(byImportance);
  return (
    <Panel title={`Goals in this period · ${list.length}`}>
      {list.length === 0 ? (
        <p className="text-sm text-ink-muted">No goals match these filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="py-1.5 font-medium">Goal</th>
                <th className="py-1.5 font-medium">Status</th>
                <th className="w-48 py-1.5 font-medium">Progress</th>
                <th className="py-1.5 text-right font-medium">Target</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {list.map((v) => (
                <tr key={v.goal.id} className="border-t border-line/60">
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <AreaDot area={v.area} />
                      <span className="truncate">{v.goal.title}</span>
                    </span>
                  </td>
                  <td className={cn('py-2 text-xs', STATUS_META[v.status].text)}>{STATUS_META[v.status].label}</td>
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <Bar value={v.progress} tone={v.status === 'done' ? 'jade' : v.status === 'delayed' || v.status === 'at-risk' ? 'ember' : 'arc'} label={`${Math.round(v.progress * 100)}%`} />
                      <span className="num w-9 text-right text-xs">{Math.round(v.progress * 100)}%</span>
                    </span>
                  </td>
                  <td className="py-2 text-right text-xs text-ink-muted">{formatDay(v.goal.target, today)}</td>
                  <td className="py-2 text-right">
                    <button type="button" onClick={() => open(v.goal.id)} aria-label={`Open ${v.goal.title}`} className="text-ink-faint hover:text-ink">
                      <ArrowRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

