import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, BookOpen, Check, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { GOAL_TYPES, MEASURE_SOURCES, PRIORITIES, TONE_HEX, type GoalMeasure, type MeasureSource, type GoalType, type LifeArea, type LifeGoal, type Milestone, type MilestoneLink, type Priority } from '../domain/lifePlan';
import { STATUS_META, addGoal, addMilestone, deleteMilestone, lifePlanOf, monthEnd, monthOf, setMilestoneDone, updateGoal, updateMilestone, type GoalInput, type GoalStatus, type GoalView } from '../engine/lifePlan';
import { addMonths, formatDay } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Field, Modal } from './ui';
import { MilestoneLinkEditor } from './milestoneLink';
import { linkLabel } from '../engine/careerLinks';

/** Shared pieces of the Life plan pages (Overview, Year, Goals). */

export function StatusBadge({ status, className }: { status: GoalStatus; className?: string }) {
  const s = STATUS_META[status];
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface-2 px-2 text-[11px] font-medium', s.text, className)}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', s.dot)} />
      {s.label}
    </span>
  );
}

export function AreaDot({ area, className }: { area?: LifeArea; className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)} style={{ background: area ? TONE_HEX[area.tone] : '#64748b' }} />;
}

export const typeLabel = (t: GoalType) => GOAL_TYPES.find((x) => x.id === t)?.label ?? t;
export const priorityLabel = (p: Priority) => PRIORITIES.find((x) => x.id === p)?.label ?? p;

/** Progress bar in the goal's status colour, with the number. */
export function GoalProgress({ v, className }: { v: GoalView; className?: string }) {
  const tone = v.status === 'done' ? 'jade' : v.status === 'delayed' || v.status === 'at-risk' ? 'ember' : v.status === 'paused' || v.status === 'upcoming' ? 'muted' : 'arc';
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Bar value={v.progress} tone={tone} label={`${v.goal.title}: ${Math.round(v.progress * 100)}% done`} />
      <span className="num w-9 shrink-0 text-right text-xs text-ink-soft">{Math.round(v.progress * 100)}%</span>
    </div>
  );
}

/** How the progress is measured, in a few words. */
export function measureLabel(v: GoalView) {
  const m = v.goal.measure;
  if (m) return `${fmt(m.current)} / ${fmt(m.target)} ${m.unit}`.trim();
  if (v.milestones.length) return `${v.milestones.filter((x) => x.doneAt).length} of ${v.milestones.length} milestones`;
  return v.goal.doneAt ? 'Achieved' : 'No milestones yet';
}
const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(1));

// ── Goal editor ──────────────────────────────────────────────────────────

interface Draft {
  areaId: string;
  title: string;
  description: string;
  type: GoalType;
  priority: Priority;
  start: string;
  target: string;
  outcome: string;
  measured: boolean;
  unit: string;
  mStart: string;
  mTarget: string;
  mNow: string;
  source: MeasureSource;
  dependsOn: string[];
}

function draftOf(goal: LifeGoal | undefined, areaId: string | undefined, today: string, areas: LifeArea[]): Draft {
  if (goal)
    return {
      areaId: goal.areaId,
      title: goal.title,
      description: goal.description,
      type: goal.type,
      priority: goal.priority,
      start: goal.start,
      target: goal.target,
      outcome: goal.outcome,
      measured: !!goal.measure,
      unit: goal.measure?.unit ?? '',
      mStart: goal.measure ? String(goal.measure.start) : '',
      mTarget: goal.measure ? String(goal.measure.target) : '',
      mNow: goal.measure ? String(goal.measure.current) : '',
      source: goal.measure?.source ?? 'manual',
      dependsOn: goal.dependsOn,
    };
  return {
    areaId: areaId ?? areas.find((a) => !a.archived)?.id ?? '',
    title: '',
    description: '',
    type: 'secondary',
    priority: 'medium',
    start: monthOf(today),
    target: monthEnd(monthOf(addMonths(today, 2))),
    outcome: '',
    measured: false,
    unit: '',
    mStart: '',
    mTarget: '',
    mNow: '',
    source: 'manual',
    dependsOn: [],
  };
}

/** Create or edit a goal. `onSaved` gets the goal's id. */
export function GoalEditor({ open, onClose, goal, areaId, onSaved }: { open: boolean; onClose: () => void; goal?: LifeGoal; areaId?: string; onSaved?: (id: string) => void }) {
  const { state, act, today } = useStore();
  const p = lifePlanOf(state);
  const areas = p.areas.filter((a) => !a.archived || a.id === goal?.areaId);
  const [d, setD] = useState<Draft>(() => draftOf(goal, areaId, today, areas));
  const [key, setKey] = useState(goal?.id ?? `new-${areaId}`);
  if ((goal?.id ?? `new-${areaId}`) !== key) {
    setKey(goal?.id ?? `new-${areaId}`);
    setD(draftOf(goal, areaId, today, areas));
  }
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  // The dialog focuses its close button first; start in the goal's name instead.
  useEffect(() => {
    if (open) window.setTimeout(() => document.getElementById('g-title')?.focus(), 0);
  }, [open]);
  const others = p.goals.filter((g) => g.id !== goal?.id && g.state !== 'archived' && g.state !== 'dropped');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const num = (s: string) => Number(s.replace(/[₹,\s]/g, ''));
    const measure: GoalMeasure | null = d.measured
      ? { unit: d.unit, start: num(d.mStart), target: num(d.mTarget), current: d.mNow.trim() && d.source === 'manual' ? num(d.mNow) : num(d.mStart), ...(d.source !== 'manual' ? { source: d.source } : {}) }
      : null;
    const input: GoalInput = { areaId: d.areaId, title: d.title, description: d.description, type: d.type, priority: d.priority, start: d.start, target: d.target, outcome: d.outcome, measure, dependsOn: d.dependsOn };
    let id = goal?.id ?? '';
    const ok = act(
      (s, c) => {
        if (goal) return updateGoal(s, goal.id, input, c);
        const r = addGoal(s, input, c);
        id = r.id;
        return r.state;
      },
      { success: goal ? 'Goal saved' : `Goal added · ${d.title.trim()}` },
    );
    if (ok) {
      onClose();
      onSaved?.(id);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={goal ? 'Edit goal' : 'New goal'}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="goal-form" disabled={!d.title.trim() || !d.areaId}>
            {goal ? 'Save goal' : 'Add goal'}
          </Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Goal" htmlFor="g-title">
          <input id="g-title" className="st-input w-full" value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Switch to a senior backend role" autoFocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Life area" htmlFor="g-area">
            <select id="g-area" className="st-input w-full" value={d.areaId} onChange={(e) => set({ areaId: e.target.value })}>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" htmlFor="g-type" hint={GOAL_TYPES.find((t) => t.id === d.type)?.hint}>
              <select id="g-type" className="st-input w-full" value={d.type} onChange={(e) => set({ type: e.target.value as GoalType })}>
                {GOAL_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Priority" htmlFor="g-pri">
              <select id="g-pri" className="st-input w-full" value={d.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
                {PRIORITIES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Work starts" htmlFor="g-start">
            <input id="g-start" type="month" className="st-input num w-full" value={d.start} onChange={(e) => e.target.value && set({ start: e.target.value })} />
          </Field>
          <Field label="Target date" htmlFor="g-target">
            <input id="g-target" type="date" className="st-input num w-full" value={d.target} onChange={(e) => e.target.value && set({ target: e.target.value })} />
          </Field>
        </div>
        <Field label="What does done look like?" htmlFor="g-outcome">
          <input id="g-outcome" className="st-input w-full" value={d.outcome} onChange={(e) => set({ outcome: e.target.value })} placeholder="e.g. An offer for a senior backend role at a product company" />
        </Field>
        <Field label="Notes" htmlFor="g-desc">
          <textarea id="g-desc" className="st-input min-h-[64px] w-full resize-y py-2" value={d.description} onChange={(e) => set({ description: e.target.value })} placeholder="Why it matters, constraints, anything useful" />
        </Field>
        <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
          <legend className="px-1 text-xs font-medium text-ink-soft">How is progress measured?</legend>
          <div className="flex flex-wrap gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="g-measure" checked={!d.measured} onChange={() => set({ measured: false })} /> By milestones done
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="g-measure" checked={d.measured} onChange={() => set({ measured: true })} /> By a number (kg, ₹, km…)
            </label>
          </div>
          {d.measured && (
            <Field label="Where does “now” come from?" htmlFor="g-src" hint={d.source === 'manual' ? 'You update the number yourself on the goal.' : 'Read from your data, so progress moves on its own. For saved, invested and workouts, From is what you start the count at (usually 0).'}>
              <select
                id="g-src"
                className="st-input w-full"
                value={d.source}
                onChange={(e) => {
                  const source = e.target.value as MeasureSource;
                  const unit = MEASURE_SOURCES.find((x) => x.id === source)?.unit;
                  set({ source, ...(unit && !d.unit ? { unit } : {}), ...(source !== 'manual' && source !== 'weight' && !d.mStart ? { mStart: '0' } : {}) });
                }}
              >
                {MEASURE_SOURCES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {d.measured && (
            <div className={cn('grid grid-cols-2 gap-3', d.source === 'manual' ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
              <Field label="Unit" htmlFor="g-unit">
                <input id="g-unit" className="st-input w-full" value={d.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="kg" />
              </Field>
              <Field label="From" htmlFor="g-ms">
                <input id="g-ms" className="st-input num w-full" inputMode="decimal" value={d.mStart} onChange={(e) => set({ mStart: e.target.value })} placeholder="82" />
              </Field>
              <Field label="To" htmlFor="g-mt">
                <input id="g-mt" className="st-input num w-full" inputMode="decimal" value={d.mTarget} onChange={(e) => set({ mTarget: e.target.value })} placeholder="75" />
              </Field>
              {d.source === 'manual' && (
                <Field label="Now" htmlFor="g-mn">
                  <input id="g-mn" className="st-input num w-full" inputMode="decimal" value={d.mNow} onChange={(e) => set({ mNow: e.target.value })} placeholder="same as From" />
                </Field>
              )}
            </div>
          )}
        </fieldset>
        {others.length > 0 && (
          <Field label="Depends on (optional)" htmlFor="g-deps" hint="Goals that need to be achieved first.">
            <select
              id="g-deps"
              multiple
              className="st-input min-h-[84px] w-full py-1"
              value={d.dependsOn}
              onChange={(e) => set({ dependsOn: [...e.target.selectedOptions].map((o) => o.value) })}
            >
              {others.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </Field>
        )}
      </form>
    </Modal>
  );
}

// ── Milestones ───────────────────────────────────────────────────────────

/** A goal's milestones: tick, edit, reorder by date, set dependencies, add. */
/** "Today" becomes "today"; a month keeps its capital. */
const inSentence = (day: string) => day.replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase());

/** Open milestones shown before "Show all". */
const SHOWN = 6;

export function MilestoneList({ v }: { v: GoalView }) {
  const { state, act, today } = useStore();
  const p = lifePlanOf(state);
  const [editing, setEditing] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  // A long list shows what comes next; what is reached stays in sight under it.
  const open = v.milestones.filter((m) => !m.doneAt);
  const long = open.length > SHOWN + 2;
  const list = long ? [...(all ? open : open.slice(0, SHOWN)), ...v.milestones.filter((m) => m.doneAt).reverse()] : v.milestones;
  const title = (id: string) => p.milestones.find((m) => m.id === id)?.title ?? 'a removed milestone';

  return (
    <div className="flex flex-col gap-1">
      {v.milestones.length === 0 && !adding && <p className="py-1 text-sm text-ink-muted">No milestones yet. Break the goal into monthly steps so its progress and next action are clear.</p>}
      <ul className="flex flex-col">
        {list.map((m) =>
          editing === m.id ? (
            <li key={m.id} className="py-1.5">
              <MilestoneForm goalId={v.goal.id} m={m} onDone={() => setEditing(undefined)} />
            </li>
          ) : (
            <li key={m.id} className="group flex items-start gap-2.5 py-1.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={!!m.doneAt}
                aria-label={m.doneAt ? `${m.title}: not done` : `${m.title}: done`}
                disabled={!!m.auto?.done || m.link?.kind === 'plan'}
                title={m.auto?.done ? 'Done from your study work' : m.link?.kind === 'plan' ? 'Ticks itself when the work is done' : undefined}
                onClick={() => act((s, c) => setMilestoneDone(s, m.id, m.doneAt ? null : c.today, c), { success: m.doneAt ? undefined : `Milestone done · ${m.title}`, silent: !!m.doneAt })}
                className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-[1.5px] transition-colors', m.doneAt ? 'border-jade bg-jade/80 text-white' : 'border-line-strong hover:border-violet-soft')}
              >
                {m.doneAt && <Check size={12} strokeWidth={3} />}
              </button>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm', m.doneAt ? 'text-ink-muted line-through' : 'text-ink')}>{m.title}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-muted">
                  <span className={cn(!m.doneAt && m.due < today && 'text-rose')}>
                    {m.doneAt ? `Done ${inSentence(formatDay(m.doneAt, today))}` : `Due ${inSentence(formatDay(m.due, today))}`}
                    {!m.doneAt && m.due < today && ' · overdue'}
                  </span>
                  {m.dependsOn.length > 0 && (
                    <span className="flex items-center gap-1">
                      <Link2 size={11} aria-hidden="true" /> after {m.dependsOn.map(title).join(', ')}
                    </span>
                  )}
                  {v.next?.id === m.id && !m.doneAt && (
                    <span className="flex items-center gap-1 text-violet-soft">
                      <ArrowRight size={11} aria-hidden="true" /> next
                    </span>
                  )}
                </span>
                {m.auto && (
                  <span className="mt-1 flex items-center gap-2 text-[11px] text-ink-muted" title={m.link ? linkLabel(state, m.link) : undefined}>
                    <BookOpen size={11} className="shrink-0 text-arc-soft" aria-hidden="true" />
                    <span className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-surface-3">
                      <span className="block h-full rounded-full bg-jade" style={{ width: `${m.auto.progress * 100}%` }} />
                    </span>
                    <span className="truncate">{m.auto.detail}</span>
                  </span>
                )}
              </span>
              <button type="button" onClick={() => setEditing(m.id)} aria-label={`Edit ${m.title}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink">
                <Pencil size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => window.confirm(`Delete the milestone “${m.title}”?`) && act((s) => deleteMilestone(s, m.id), { success: 'Milestone deleted' })}
                aria-label={`Delete ${m.title}`}
                className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-rose/10 hover:text-rose"
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </li>
          ),
        )}
      </ul>
      {long && (
        <Button size="sm" variant="ghost" className="self-start" aria-expanded={all} onClick={() => setAll((x) => !x)}>
          {all ? 'Show only the next ones' : `Show all ${open.length} to come`}
        </Button>
      )}
      {adding ? (
        <MilestoneForm goalId={v.goal.id} onDone={() => setAdding(false)} keepOpen />
      ) : (
        <Button size="sm" variant="ghost" className="self-start" onClick={() => setAdding(true)}>
          <Plus size={14} aria-hidden="true" /> Add milestone
        </Button>
      )}
    </div>
  );
}

function MilestoneForm({ goalId, m, onDone, keepOpen }: { goalId: string; m?: Milestone; onDone: () => void; keepOpen?: boolean }) {
  const { state, act, today } = useStore();
  const p = lifePlanOf(state);
  const goal = p.goals.find((g) => g.id === goalId);
  const lastDue = p.milestones.filter((x) => x.goalId === goalId).reduce((mx, x) => (x.due > mx ? x.due : mx), '');
  const nextMonth = lastDue ? monthEnd(monthOf(addMonths(lastDue.slice(0, 7) + '-01', 1))) : monthEnd(goal && goal.start > monthOf(today) ? goal.start : monthOf(today));
  const [title, setTitle] = useState(m?.title ?? '');
  const [due, setDue] = useState(m?.due ?? nextMonth);
  const [deps, setDeps] = useState<string[]>(m?.dependsOn ?? []);
  const [link, setLink] = useState<MilestoneLink | null>(m?.link ?? null);
  const choices = p.milestones.filter((x) => x.id !== m?.id && x.goalId === goalId);
  const incomplete = (link?.kind === 'items' && !link.itemIds.length) || (link?.kind === 'studyGoals' && !link.goalIds.length) || (link?.kind === 'topic' && !link.topicId);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { title, due, dependsOn: deps, link: incomplete ? null : link };
    const ok = act((s, c) => (m ? updateMilestone(s, m.id, input) : addMilestone(s, goalId, input, c).state), { success: m ? 'Milestone saved' : `Milestone added · ${title.trim()}` });
    if (!ok) return;
    if (keepOpen) {
      setTitle('');
      setDue(monthEnd(monthOf(addMonths(due.slice(0, 7) + '-01', 1))));
      setDeps([]);
      setLink(null);
    } else onDone();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg border border-violet/40 bg-violet/[0.04] p-2.5">
      <div className="flex flex-wrap gap-2">
        <input className="st-input h-9 min-w-0 flex-[1_1_200px]" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Finish HLD fundamentals" aria-label="Milestone" autoFocus />
        <input type="date" className="st-input num h-9 w-40" value={due} onChange={(e) => e.target.value && setDue(e.target.value)} aria-label="Due" />
      </div>
      {choices.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          After
          <select className="st-input h-8 min-w-0 flex-1 text-sm" value={deps[0] ?? ''} onChange={(e) => setDeps(e.target.value ? [e.target.value] : [])} aria-label="Depends on milestone">
            <option value="">— nothing, can start any time</option>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <MilestoneLinkEditor value={link} onChange={setLink} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          {keepOpen ? 'Done' : 'Cancel'}
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={!title.trim()}>
          {m ? 'Save' : 'Add'}
        </Button>
      </div>
    </form>
  );
}

/** A goal row for lists: area, title, status, progress, next step. Click opens it on the Goals page. */
export function GoalRow({ v, compact }: { v: GoalView; compact?: boolean }) {
  const { today } = useStore();
  const open = useOpenGoal();
  return (
    <button type="button" onClick={() => open(v.goal.id)} className="flex w-full flex-col gap-1.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-2/60">
      <span className="flex items-center gap-2">
        <AreaDot area={v.area} />
        <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', v.status === 'done' && 'text-ink-muted line-through')}>{v.goal.title}</span>
        <StatusBadge status={v.status} />
      </span>
      <GoalProgress v={v} />
      {!compact && (
        <span className="flex flex-wrap gap-x-3 text-[11px] text-ink-muted">
          <span>{measureLabel(v)}</span>
          <span>Target {inSentence(formatDay(v.goal.target, today))}</span>
          {v.next && v.status !== 'done' && <span className="text-violet-soft">Next: {v.next.title}</span>}
          {v.reason && <span className={STATUS_META[v.status].text}>{v.reason}</span>}
        </span>
      )}
    </button>
  );
}

const OPEN_GOAL = 'ascend.plan.openGoal';

/** Opens a goal on the Goals page from anywhere. */
export function useOpenGoal() {
  const { navigate } = useUI();
  return (id: string) => {
    try {
      window.sessionStorage.setItem(OPEN_GOAL, id);
    } catch {
      /* the Goals page opens without it */
    }
    navigate('goals');
    window.scrollTo({ top: 0 });
  };
}

/** The goal another page asked the Goals page to open, once. */
export function takeGoalToOpen(): string | undefined {
  try {
    const id = window.sessionStorage.getItem(OPEN_GOAL) ?? undefined;
    window.sessionStorage.removeItem(OPEN_GOAL);
    return id;
  } catch {
    return undefined;
  }
}

export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink">
      <X size={15} aria-hidden="true" />
    </button>
  );
}
