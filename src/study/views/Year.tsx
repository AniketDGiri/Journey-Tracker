import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Diamond, Plane, Plus } from 'lucide-react';
import { useUI } from '../store/ui';
import { TRIP_STATUS, tripsOf } from '../engine/trips';
import { formatDay } from '../lib/date';
import { useStore } from '../store/AppStore';
import { readPlan } from '../engine/lifePlanRead';
import { TONE_HEX } from '../domain/lifePlan';
import { STATUS_META, byImportance, goalsInYear, isCounted, milestonesInMonth, summarize, type GoalStatus, type GoalView } from '../engine/lifePlan';
import { parseDayKey } from '../lib/date';
import { cn } from '../lib/cn';
import { Button, Empty, Panel } from '../components/ui';
import { AreaDot, GoalEditor, useOpenGoal } from '../components/lifePlan';
import { useOpenPlannerMonth } from '../components/todos';

/** Plan → Year: every goal on one timeline, January to December, with the year's numbers. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Statuses in the order the summary bar shows them. */
const BAR_ORDER: GoalStatus[] = ['done', 'in-progress', 'at-risk', 'delayed', 'upcoming', 'paused'];

/** Where a day falls in the year, 0–1 (so bars and milestones line up with the month columns). */
function yearPos(day: string, year: number): number {
  const d = parseDayKey(day);
  if (d.getFullYear() < year) return 0;
  if (d.getFullYear() > year) return 1;
  const days = new Date(year, d.getMonth() + 1, 0).getDate();
  return (d.getMonth() + (d.getDate() - 1) / days) / 12;
}

export function Year() {
  const { state, today } = useStore();
  const p = readPlan(state, today);
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [area, setArea] = useState('all');
  const [status, setStatus] = useState<GoalStatus | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const openMonth = useOpenPlannerMonth();
  const openGoal = useOpenGoal();
  const all = useMemo(() => goalsInYear(p, year, today).filter(isCounted), [p, year, today]);
  const views = all.filter((v) => (area === 'all' || v.goal.areaId === area) && (status === 'all' || v.status === status));
  const sum = summarize(views);
  const thisYear = Number(today.slice(0, 4));
  const todayPos = year === thisYear ? yearPos(today, year) : null;
  const areas = p.areas.filter((a) => views.some((v) => v.goal.areaId === a.id));
  const { navigate } = useUI();
  const trips = tripsOf(state, today).filter((v) => v.trip.end >= `${year}-01-01` && v.trip.tasks.reduce((mn, t) => (t.due < mn ? t.due : mn), v.trip.start) <= `${year}-12-31`);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ YEAR PLAN ]</p>
          <h1 className="mt-1 text-2xl font-semibold">{year}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">Every goal across the year. Click a month to plan it, or a goal to open it.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" onClick={() => setYear(year - 1)} aria-label="Previous year">
              <ChevronLeft size={16} />
            </Button>
            <Button size="sm" variant="secondary" disabled={year === thisYear} onClick={() => setYear(thisYear)}>
              This year
            </Button>
            <Button size="icon" variant="ghost" onClick={() => setYear(year + 1)} aria-label="Next year">
              <ChevronRight size={16} />
            </Button>
          </div>
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
            <Plus size={14} aria-hidden="true" /> New goal
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Goals" value={sum.total} />
        <Tile label="Done" value={sum.done} tone="text-jade" />
        <Tile label="In progress" value={sum.inProgress} tone="text-arc-soft" />
        <Tile label="At risk" value={sum.atRisk} tone="text-ember-soft" />
        <Tile label="Delayed" value={sum.delayed} tone="text-rose" />
        <Tile label="Complete" value={`${Math.round(sum.completion * 100)}%`} tone="text-violet-soft" hint="Average progress across these goals" />
      </div>

      {sum.overloaded && (
        <p className="rounded-lg border border-ember/40 bg-ember/[0.07] px-4 py-2.5 text-sm text-ember-soft" role="status">
          {sum.overloaded}
        </p>
      )}

      {sum.total > 0 && <StatusBar views={views} />}

      <Panel
        title="Timeline"
        action={
          <div className="flex flex-wrap gap-2">
            <select className="st-input h-8 w-48 text-sm" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Filter by life area">
              <option value="all">All life areas</option>
              {p.areas
                .filter((a) => !a.archived)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
            <select className="st-input h-8 w-36 text-sm" value={status} onChange={(e) => setStatus(e.target.value as GoalStatus | 'all')} aria-label="Filter by status">
              <option value="all">Any status</option>
              {BAR_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>
        }
      >
        {all.length === 0 && trips.length === 0 ? (
          <Empty title={`No goals in ${year} yet`}>
            Add the few goals that would make {year} a good year, then give each monthly milestones. They show here as bars across the months.
            <div className="mt-3">
              <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
                <Plus size={14} aria-hidden="true" /> Add a goal
              </Button>
            </div>
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              {/* Month header: opens the month in the Planner. */}
              <div className="grid grid-cols-[250px_1fr] items-end gap-3 pb-2">
                <span className="text-[11px] uppercase tracking-wider text-ink-muted">Goal</span>
                <div className="grid grid-cols-12">
                  {MONTHS.map((m, i) => {
                    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
                    const ms = milestonesInMonth(p, key).filter((x) => area === 'all' || x.goal.areaId === area);
                    const done = ms.filter((x) => x.m.doneAt).length;
                    const current = year === thisYear && i === Number(today.slice(5, 7)) - 1;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => openMonth(key)}
                        title={`Plan ${m} ${year} in the Planner`}
                        className={cn('flex flex-col items-center rounded-md py-1 text-xs transition-colors hover:bg-surface-2', current ? 'font-semibold text-violet-soft' : 'text-ink-soft')}
                      >
                        {m}
                        <span className={cn('num text-[10px]', ms.length ? (done === ms.length ? 'text-jade' : 'text-ink-muted') : 'text-transparent')}>
                          {ms.length ? `${done}/${ms.length}` : '·'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {views.length === 0 && <p className="py-8 text-center text-sm text-ink-muted">No goals match these filters.</p>}
              {areas.map((a) => (
                <div key={a.id} className="border-t border-line py-2">
                  <p className="flex items-center gap-2 pb-1 text-xs font-semibold text-ink-soft">
                    <AreaDot area={a} /> {a.name}
                  </p>
                  {views
                    .filter((v) => v.goal.areaId === a.id)
                    .sort(byImportance)
                    .map((v) => (
                      <GanttRow key={v.goal.id} v={v} year={year} today={today} todayPos={todayPos} onOpen={() => openGoal(v.goal.id)} />
                    ))}
                </div>
              ))}
              {trips.length > 0 && area === 'all' && status === 'all' && (
                <div className="border-t border-line py-2">
                  <p className="flex items-center gap-2 pb-1 text-xs font-semibold text-ink-soft">
                    <Plane size={12} style={{ color: "#0ea5e9" }} aria-hidden="true" /> Trips
                  </p>
                  {trips.map((v) => {
                    const prepFrom = v.trip.tasks.reduce((mn, t) => (t.due < mn ? t.due : mn), v.trip.start);
                    const a = yearPos(prepFrom, year);
                    const b = yearPos(v.trip.start, year);
                    const c = Math.min(1, yearPos(v.trip.end, year) + 1 / 365);
                    return (
                      <div key={v.trip.id} className="grid grid-cols-[250px_1fr] items-center gap-3 py-1">
                        <button type="button" onClick={() => navigate('travel')} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-surface-2" title={`${v.trip.name} · ${TRIP_STATUS[v.status].label}`}>
                          <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: "#0ea5e9" }} aria-hidden="true" />
                          <span className={cn('min-w-0 flex-1 truncate text-sm', v.status === 'cancelled' && 'text-ink-muted line-through')}>{v.trip.name}</span>
                          <span className="num shrink-0 text-[11px]" style={{ color: TRIP_STATUS[v.status].hex }}>
                            {v.trip.tasks.length ? `${v.tasksDone}/${v.trip.tasks.length}` : TRIP_STATUS[v.status].label}
                          </span>
                        </button>
                        <div className="relative h-7">
                          <div className="absolute inset-0 grid grid-cols-12" aria-hidden="true">
                            {MONTHS.map((m) => (
                              <span key={m} className="border-l border-line/60" />
                            ))}
                          </div>
                          {todayPos !== null && <span className="absolute inset-y-0 w-px bg-violet-soft/80" style={{ left: `${todayPos * 100}%` }} aria-hidden="true" />}
                          {b > a && <span className="absolute top-2.5 h-2 rounded-l-md" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%`, background: v.behind ? '#f59e0b55' : '#0ea5e933', boxShadow: `inset 0 0 0 1px ${v.behind ? '#f59e0b99' : '#0ea5e966'}` }} title="Preparation" />}
                          <button type="button" onClick={() => navigate('travel')} className="absolute top-1.5 h-4 rounded-md" style={{ left: `${b * 100}%`, width: `${Math.max(0.01, c - b) * 100}%`, background: v.status === 'cancelled' ? '#47556988' : '#0ea5e9' }} aria-label={`${v.trip.name}: ${formatDay(v.trip.start)} to ${formatDay(v.trip.end)}`} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[11px] text-ink-muted">
                {BAR_ORDER.map((s) => (
                  <span key={s} className="flex items-center gap-1.5">
                    <span className="h-2 w-3 rounded-sm" style={{ background: STATUS_META[s].hex }} aria-hidden="true" /> {STATUS_META[s].label}
                  </span>
                ))}
                <span className="flex items-center gap-1.5">
                  <Diamond size={10} className="fill-current" aria-hidden="true" /> Milestone (filled when done)
                </span>
                <span className="sm:ml-auto">The darker part of a bar is how much of the goal is done.</span>
              </div>
            </div>
          </div>
        )}
      </Panel>

      <GoalEditor open={adding} onClose={() => setAdding(false)} onSaved={(id) => id && openGoal(id)} />
    </div>
  );
}

function Tile({ label, value, tone, hint }: { label: string; value: number | string; tone?: string; hint?: string }) {
  return (
    <div className="st-panel p-3.5" title={hint}>
      <p className="st-label">{label}</p>
      <p className={cn('num mt-1.5 text-2xl font-semibold', tone)}>{value}</p>
    </div>
  );
}

/** One stacked bar: how the year's goals split by status. */
function StatusBar({ views }: { views: GoalView[] }) {
  const counts = BAR_ORDER.map((s) => ({ s, n: views.filter((v) => v.status === s).length })).filter((x) => x.n);
  const total = counts.reduce((n, x) => n + x.n, 0);
  return (
    <div className="st-panel p-4">
      <p className="st-label mb-2.5">Where the year’s goals stand</p>
      <div className="flex h-3 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={counts.map((x) => `${x.n} ${STATUS_META[x.s].label.toLowerCase()}`).join(', ')}>
        {counts.map((x) => (
          <span key={x.s} style={{ width: `${(x.n / total) * 100}%`, background: STATUS_META[x.s].hex }} title={`${STATUS_META[x.s].label}: ${x.n}`} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        {counts.map((x) => (
          <span key={x.s} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_META[x.s].hex }} aria-hidden="true" />
            {STATUS_META[x.s].label} <span className="num text-ink-soft">{x.n}</span>
          </span>
        ))}
      </p>
    </div>
  );
}

function GanttRow({ v, year, today, todayPos, onOpen }: { v: GoalView; year: number; today: string; todayPos: number | null; onOpen: () => void }) {
  const from = yearPos(`${v.goal.start}-01`, year);
  // To the end of the target day.
  const to = Math.min(1, yearPos(v.goal.target, year) + 1 / 365);
  const width = Math.max(0.012, to - from);
  const hex = STATUS_META[v.status].hex;
  const areaHex = v.area ? TONE_HEX[v.area.tone] : '#64748b';
  const ms = v.milestones.filter((m) => m.due.startsWith(String(year)));
  return (
    <div className="grid grid-cols-[250px_1fr] items-center gap-3 py-1">
      <button type="button" onClick={onOpen} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-surface-2" title={`${v.goal.title} · ${STATUS_META[v.status].label}`}>
        <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: areaHex }} aria-hidden="true" />
        <span className={cn('min-w-0 flex-1 truncate text-sm', v.status === 'done' && 'text-ink-muted line-through')}>{v.goal.title}</span>
        <span className="num shrink-0 text-[11px]" style={{ color: hex }} title={STATUS_META[v.status].label}>
          {Math.round(v.progress * 100)}%
        </span>
      </button>
      <div className="relative h-7">
        {/* Month guides */}
        <div className="absolute inset-0 grid grid-cols-12" aria-hidden="true">
          {MONTHS.map((m) => (
            <span key={m} className="border-l border-line/60" />
          ))}
        </div>
        {todayPos !== null && <span className="absolute inset-y-0 w-px bg-violet-soft/80" style={{ left: `${todayPos * 100}%` }} aria-hidden="true" />}
        <button
          type="button"
          onClick={onOpen}
          className="absolute top-1.5 h-4 overflow-hidden rounded-md text-left"
          style={{ left: `${from * 100}%`, width: `${width * 100}%`, background: `${hex}40`, boxShadow: `inset 0 0 0 1px ${hex}99` }}
          aria-label={`${v.goal.title}: ${STATUS_META[v.status].label.toLowerCase()}, ${Math.round(v.progress * 100)}% done`}
        >
          <span className="block h-full" style={{ width: `${v.progress * 100}%`, background: hex }} />
        </button>
        {ms.map((m) => (
          <span
            key={m.id}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${yearPos(m.due, year) * 100}%`, color: m.doneAt ? '#10b981' : m.due < today ? '#f43f5e' : '#e5e7eb' }}
            title={`${m.title} · ${m.doneAt ? 'done' : `due ${m.due}`}`}
          >
            <Diamond size={11} strokeWidth={2.5} className={m.doneAt ? 'fill-current' : 'fill-surface'} aria-hidden="true" />
          </span>
        ))}
      </div>
    </div>
  );
}
