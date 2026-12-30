import { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, CalendarClock, Check, Flag, Pause, Play, Plus, Settings2, Target, Trash2, Undo2 } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { readPlan } from '../engine/lifePlanRead';
import { AREA_TONES, GOAL_TYPES, MEASURE_SOURCES, TONE_HEX, type AreaTone, type GoalType, type LifeArea } from '../domain/lifePlan';
import { STATUS_META, addArea, byImportance, deleteGoal, goalView, isCounted, lifePlanOf, setGoalDone, setGoalState, setMeasureNow, shiftGoal, summarize, updateArea, type GoalStatus, type GoalView } from '../engine/lifePlan';
import { formatDay, monthYear } from '../lib/date';
import { cn } from '../lib/cn';
import { Badge, Button, Empty, Field, Modal, Panel } from '../components/ui';
import { PlanMilestoneSetup, RedateMilestones } from '../components/planMilestones';
import { AreaDot, GoalEditor, GoalProgress, MilestoneList, StatusBadge, measureLabel, priorityLabel, takeGoalToOpen, typeLabel } from '../components/lifePlan';

/** Plan → Goals: every goal by life area, each broken into milestones. */

type StatusFilter = 'all' | 'active' | GoalStatus;

export function Goals() {
  const { state, today } = useStore();
  const p = readPlan(state, today);
  const views = useMemo(() => p.goals.map((g) => goalView(p, g, today)), [p, today]);
  const [selected, setSelected] = useState<string | undefined>(() => takeGoalToOpen());
  const [area, setArea] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [type, setType] = useState<GoalType | 'all'>('all');
  const [editor, setEditor] = useState<{ goalId?: string; areaId?: string } | null>(null);
  const [areasOpen, setAreasOpen] = useState(false);

  // A goal opened from another page shows even if the filters would hide it.
  useEffect(() => {
    if (!selected) return;
    const v = views.find((x) => x.goal.id === selected);
    if (v && !isCounted(v)) setStatus('all');
    if (v && v.status === 'done' && status === 'active') setStatus('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = views.filter((v) => {
    if (area !== 'all' && v.goal.areaId !== area) return false;
    if (type !== 'all' && v.goal.type !== type) return false;
    if (status === 'active') return v.status !== 'done' && isCounted(v);
    if (status === 'all') return true;
    return v.status === status;
  });
  const areas = p.areas.filter((a) => !a.archived || shown.some((v) => v.goal.areaId === a.id));
  const sel = views.find((v) => v.goal.id === selected);
  const sum = summarize(views);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ GOALS ]</p>
          <h1 className="mt-1 text-2xl font-semibold">Goals by life area</h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {sum.activePrimary} primary · {sum.activeFocus - sum.activePrimary} secondary active · {sum.done} achieved
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setAreasOpen(true)}>
            <Settings2 size={14} aria-hidden="true" /> Life areas
          </Button>
          <Button variant="primary" size="sm" onClick={() => setEditor({ areaId: area === 'all' ? undefined : area })}>
            <Plus size={14} aria-hidden="true" /> New goal
          </Button>
        </div>
      </div>

      {sum.overloaded && (
        <p className="rounded-lg border border-ember/40 bg-ember/[0.07] px-4 py-2.5 text-sm text-ember-soft" role="status">
          {sum.overloaded}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select className="st-input sm:w-64" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Filter by life area">
          <option value="all">All life areas</option>
          {p.areas
            .filter((a) => !a.archived)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
        <select className="st-input sm:w-44" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Filter by status">
          <option value="active">Not done yet</option>
          <option value="all">Every goal</option>
          {(Object.keys(STATUS_META) as GoalStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </select>
        <select className="st-input sm:w-40" value={type} onChange={(e) => setType(e.target.value as GoalType | 'all')} aria-label="Filter by type">
          <option value="all">Every type</option>
          {GOAL_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {p.goals.length === 0 ? (
        <Empty icon={<Target size={22} />} title="No goals yet">
          Start with your three most important goals for the year: one per area that matters most right now. Then break each into monthly milestones.
          <div className="mt-3">
            <Button size="sm" variant="primary" onClick={() => setEditor({})}>
              <Plus size={14} aria-hidden="true" /> Add your first goal
            </Button>
          </div>
        </Empty>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-5">
            {areas.map((a) => {
              const list = shown.filter((v) => v.goal.areaId === a.id).sort(byImportance);
              const all = views.filter((v) => v.goal.areaId === a.id && isCounted(v));
              if (!list.length && area !== a.id && (status !== 'active' || all.length)) return null;
              const avg = all.length ? all.reduce((n, v) => n + v.progress, 0) / all.length : 0;
              return (
                <section key={a.id} className="st-panel p-3" aria-label={a.name}>
                  <header className="flex items-center gap-2 px-1 pb-2">
                    <AreaDot area={a} />
                    <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{a.name}</h2>
                    {all.length > 0 && <span className="num text-xs text-ink-muted">{Math.round(avg * 100)}%</span>}
                    <button type="button" onClick={() => setEditor({ areaId: a.id })} aria-label={`New goal in ${a.name}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink">
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  </header>
                  {a.objective && <p className="px-1 pb-2 text-xs text-ink-muted">{a.objective}</p>}
                  {list.length === 0 ? (
                    <p className="px-1 pb-1 text-xs text-ink-faint">No goals here{status === 'active' ? ' yet' : ' match'}.</p>
                  ) : (
                    <ul className="flex flex-col">
                      {list.map((v) => (
                        <li key={v.goal.id}>
                          <button
                            type="button"
                            onClick={() => setSelected(v.goal.id)}
                            aria-current={selected === v.goal.id ? 'true' : undefined}
                            className={cn('flex w-full flex-col gap-1.5 rounded-lg px-2 py-2 text-left transition-colors', selected === v.goal.id ? 'bg-surface-3 ring-1 ring-violet/50' : 'hover:bg-surface-2/60')}
                          >
                            <span className="flex items-center gap-2">
                              {v.goal.type === 'primary' && <Flag size={12} className="shrink-0 text-violet-soft" aria-label="Primary goal" />}
                              <span className={cn('min-w-0 flex-1 truncate text-sm', v.status === 'done' ? 'text-ink-muted line-through' : 'font-medium')}>{v.goal.title}</span>
                              <StatusBadge status={v.status} />
                            </span>
                            <GoalProgress v={v} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
          <div className="lg:sticky lg:top-4 lg:col-span-7">{sel ? <GoalDetail v={sel} onEdit={() => setEditor({ goalId: sel.goal.id })} onDeleted={() => setSelected(undefined)} /> : <Panel title="Goal"><p className="text-sm text-ink-muted">Pick a goal to see its milestones, progress and what’s next.</p></Panel>}</div>
        </div>
      )}

      <GoalEditor open={!!editor} onClose={() => setEditor(null)} goal={editor?.goalId ? p.goals.find((g) => g.id === editor.goalId) : undefined} areaId={editor?.areaId} onSaved={(id) => id && setSelected(id)} />
      <AreasEditor open={areasOpen} onClose={() => setAreasOpen(false)} areas={p.areas} />
    </div>
  );
}

function GoalDetail({ v, onEdit, onDeleted }: { v: GoalView; onEdit: () => void; onDeleted: () => void }) {
  const { state, act, today } = useStore();
  const p = lifePlanOf(state);
  const g = v.goal;
  const [now, setNow] = useState(g.measure ? String(g.measure.current) : '');
  const [nowFor, setNowFor] = useState(g.id + (g.measure?.current ?? ''));
  if (nowFor !== g.id + (g.measure?.current ?? '')) {
    setNowFor(g.id + (g.measure?.current ?? ''));
    setNow(g.measure ? String(g.measure.current) : '');
  }
  const dependents = p.goals.filter((x) => x.dependsOn.includes(g.id));
  const live = g.state === 'active' || g.state === 'paused';

  return (
    <section className="st-panel flex flex-col gap-4 p-4 sm:p-5" aria-label={g.title}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs text-ink-muted">
            <AreaDot area={v.area} /> {v.area?.name ?? 'No area'}
          </p>
          <h2 className={cn('mt-1 text-lg font-semibold', v.status === 'done' && 'text-ink-muted line-through')}>{g.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <StatusBadge status={v.status} />
            <Badge tone={g.type === 'primary' ? 'violet' : 'muted'}>{typeLabel(g.type)}</Badge>
            <Badge tone={g.priority === 'critical' ? 'rose' : g.priority === 'high' ? 'ember' : 'muted'}>{priorityLabel(g.priority)}</Badge>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={onEdit}>
          Edit
        </Button>
      </div>

      {g.outcome && (
        <p className="rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-sm">
          <span className="text-ink-muted">Done looks like: </span>
          {g.outcome}
        </p>
      )}
      {g.description && <p className="whitespace-pre-line text-sm text-ink-soft">{g.description}</p>}

      <div className="flex flex-col gap-2">
        <GoalProgress v={v} />
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span>{measureLabel(v)}</span>
          <span>
            {monthYear(`${g.start}-01`)} → {formatDay(g.target, today)}
          </span>
          <span>{Math.round(v.elapsed * 100)}% of the time gone</span>
          {v.reason && <span className={STATUS_META[v.status].text}>{v.reason}</span>}
        </p>
        {g.measure && g.measure.source && g.measure.source !== 'manual' && (
          <p className="text-xs text-ink-muted">Now is read from: {MEASURE_SOURCES.find((x) => x.id === g.measure!.source)?.label.toLowerCase()}. It updates by itself.</p>
        )}
        {g.measure && (!g.measure.source || g.measure.source === 'manual') && live && !g.doneAt && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              act((s, c) => setMeasureNow(s, g.id, Number(now.replace(/[₹,\s]/g, '')), c), { success: 'Progress updated' });
            }}
          >
            <label htmlFor="g-now" className="text-xs text-ink-soft">
              Now
            </label>
            <input id="g-now" className="st-input num h-9 w-32" inputMode="decimal" value={now} onChange={(e) => setNow(e.target.value)} />
            <span className="text-xs text-ink-muted">{g.measure.unit}</span>
            <Button size="sm" variant="secondary" type="submit" disabled={now.trim() === String(g.measure.current)}>
              Update
            </Button>
          </form>
        )}
      </div>

      {(v.waitingOn.length > 0 || dependents.length > 0) && (
        <div className="flex flex-col gap-1 text-xs text-ink-muted">
          {v.waitingOn.length > 0 && <p>Waiting on: {v.waitingOn.map((x) => x.title).join(', ')}</p>}
          {dependents.length > 0 && <p>Needed for: {dependents.map((x) => x.title).join(', ')}</p>}
        </div>
      )}

      <div>
        <h3 className="st-label mb-2">Milestones</h3>
        <div className="mb-2 empty:hidden">
          <PlanMilestoneSetup goalId={g.id} />
        </div>
        <RedateMilestones goalId={g.id} />
        <MilestoneList key={g.id} v={v} />
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {g.doneAt ? (
          <Button size="sm" variant="secondary" onClick={() => act((s, c) => setGoalDone(s, g.id, null, c), { success: 'Goal reopened' })}>
            <Undo2 size={14} aria-hidden="true" /> Reopen
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => act((s, c) => setGoalDone(s, g.id, c.today, c), { success: `Achieved · ${g.title}` })}>
            <Check size={14} aria-hidden="true" /> Mark achieved
          </Button>
        )}
        {live && !g.doneAt && (
          <>
            <Button size="sm" variant="ghost" onClick={() => act((s, c) => setGoalState(s, g.id, g.state === 'paused' ? 'active' : 'paused', c), { success: g.state === 'paused' ? 'Goal resumed' : 'Goal paused' })}>
              {g.state === 'paused' ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />} {g.state === 'paused' ? 'Resume' : 'Pause'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => act((s, c) => shiftGoal(s, g.id, 1, c), { success: 'Moved a month later, with its open milestones' })} title="Move start, target and open milestones one month later">
              <CalendarClock size={14} aria-hidden="true" /> Push a month
            </Button>
            <Button size="sm" variant="ghost" onClick={() => act((s, c) => setGoalState(s, g.id, 'dropped', c), { success: 'Goal dropped' })}>
              Drop
            </Button>
          </>
        )}
        {g.state === 'archived' || g.state === 'dropped' ? (
          <Button size="sm" variant="ghost" onClick={() => act((s, c) => setGoalState(s, g.id, 'active', c), { success: 'Goal restored' })}>
            <ArchiveRestore size={14} aria-hidden="true" /> Restore
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => act((s, c) => setGoalState(s, g.id, 'archived', c), { success: 'Goal archived' })}>
            <Archive size={14} aria-hidden="true" /> Archive
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-rose hover:bg-rose/10"
          onClick={() => {
            if (!window.confirm(`Delete “${g.title}” and its ${v.milestones.length} milestone${v.milestones.length === 1 ? '' : 's'}? This can’t be undone. (Archive keeps it.)`)) return;
            if (act((s) => deleteGoal(s, g.id), { success: 'Goal deleted' })) onDeleted();
          }}
        >
          <Trash2 size={14} aria-hidden="true" /> Delete
        </Button>
      </div>
    </section>
  );
}

function AreasEditor({ open, onClose, areas }: { open: boolean; onClose: () => void; areas: LifeArea[] }) {
  const { act } = useStore();
  const [name, setName] = useState('');
  const [tone, setTone] = useState<AreaTone>('violet');
  return (
    <Modal open={open} onClose={onClose} title="Life areas" wide>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-3">
          {areas.map((a) => (
            <li key={a.id} className={cn('flex flex-col gap-2 rounded-lg border border-line p-3', a.archived && 'opacity-60')}>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="st-input h-9 w-28"
                  value={a.tone}
                  onChange={(e) => act((s) => updateArea(s, a.id, { tone: e.target.value as AreaTone }), { silent: true })}
                  aria-label={`Colour of ${a.name}`}
                  style={{ color: TONE_HEX[a.tone] }}
                >
                  {AREA_TONES.map((t) => (
                    <option key={t} value={t} style={{ color: TONE_HEX[t] }}>
                      ● {t}
                    </option>
                  ))}
                </select>
                <CommitText className="h-9 min-w-0 flex-1 font-medium" value={a.name} label={`Name of ${a.name}`} onCommit={(v) => act((s) => updateArea(s, a.id, { name: v }), { silent: true })} />
                <Button size="sm" variant="ghost" onClick={() => act((s) => updateArea(s, a.id, { archived: !a.archived }), { success: a.archived ? 'Area restored' : 'Area archived' })}>
                  {a.archived ? 'Restore' : 'Archive'}
                </Button>
              </div>
              <CommitText className="h-9 w-full text-sm" value={a.objective} placeholder="This year’s objective for this area (one line)" label={`Objective for ${a.name}`} onCommit={(v) => act((s) => updateArea(s, a.id, { objective: v }), { silent: true })} />
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-end gap-2 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (act((s) => addArea(s, { name, tone }).state, { success: `Area added · ${name.trim()}` })) setName('');
          }}
        >
          <Field label="New area" htmlFor="area-name">
            <input id="area-name" className="st-input w-64" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spirituality, Home" />
          </Field>
          <select className="st-input h-10 w-28" value={tone} onChange={(e) => setTone(e.target.value as AreaTone)} aria-label="Colour" style={{ color: TONE_HEX[tone] }}>
            {AREA_TONES.map((t) => (
              <option key={t} value={t} style={{ color: TONE_HEX[t] }}>
                ● {t}
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={!name.trim()}>
            <Plus size={14} aria-hidden="true" /> Add area
          </Button>
        </form>
      </div>
    </Modal>
  );
}

/** A text input that saves when it loses focus (or on Enter), and only when changed. */
function CommitText({ value, onCommit, className, placeholder, label }: { value: string; onCommit: (v: string) => void; className?: string; placeholder?: string; label: string }) {
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setV(value);
  }
  return (
    <input
      className={cn('st-input', className)}
      value={v}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onCommit(v)}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}
