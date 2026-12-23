import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { Check, GripVertical, Plus, Trash2, X, Zap } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { BLOCK_CATEGORIES, type BlockCategory, type BlockEvent as Block, type PlanTask } from '../domain/productivity';
import { MAIN_TASKS, clockTime, type TodoArea } from '../domain/todos';
import { useStore } from '../store/AppStore';
import { PROD_XP, clockHours, dayBlocks, dayPlan, updateTask } from '../engine/productivity';
import { linkRevision, linkStudyGoal, setTaskStart, taskForGoal, taskForRevision, taskMeta, taskStart } from '../engine/todos';
import { addBlock, applyTemplate, deleteTemplate, removeBlock, restoreOfficeDay, saveTemplate, setBlockDone, tasksIn, templatesOf, updateBlock } from '../engine/timeline';
import { OFFICE_DAY } from '../domain/templates';
import { cn } from '../lib/cn';
import { Button } from './ui';
import { tickProps, useDropTarget } from './todos';
import { useUI } from '../store/ui';

/**
 * The day as a calendar, in one column: blocks (the purpose of each stretch of time) with the tasks
 * on the clock inside them, each as tall as it lasts. Drag to move, drag the bottom edge to resize.
 */

/** Pixels per minute: an hour is 60 px tall. */
const PPM = 1;
/** Tasks move and resize in quarter hours; blocks in whole hours. */
const SNAP = 15;
/** Pixels a block's title line takes; tasks in the block start below it. */
const BLOCK_HEADER = 18;
const snap = (m: number) => Math.round(m / SNAP) * SNAP;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const CAT_STYLE: Record<BlockCategory, string> = {
  deep: 'border-violet-soft/50 bg-violet-soft/[0.13]',
  meetings: 'border-ember/50 bg-ember/[0.13]',
  learning: 'border-arc-soft/50 bg-arc-soft/[0.13]',
  admin: 'border-ink-faint/60 bg-ink-faint/[0.12]',
  break: 'border-jade/50 bg-jade/[0.13]',
  personal: 'border-rose/50 bg-rose/[0.13]',
  buffer: 'border-dashed border-ember-soft/60 bg-ember-soft/[0.06]',
};
const AREA_STYLE: Record<TodoArea | 'none', string> = {
  work: 'border-arc-soft/70 bg-arc-soft/[0.22]',
  personal: 'border-rose/70 bg-rose/[0.2]',
  none: 'border-violet/70 bg-violet/[0.22]',
};

// ── Dragging with the pointer (mouse, pen and touch) ─────────────────────

type Mode = 'move' | 'resize';

/**
 * Drag to move or resize. With a mouse the whole event moves; on touch only its grip does, so the
 * timeline still scrolls under a finger. A click (no movement) is left to `onClick`.
 */
function useAdjust(onEnd: (dy: number, mode: Mode) => void) {
  const [drag, setDrag] = useState<{ mode: Mode; dy: number } | null>(null);
  const cur = useRef<{ y: number; mode: Mode; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const begin = (mode: Mode, anyPointer: boolean) => (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (!anyPointer && e.pointerType === 'touch')) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    cur.current = { y: e.clientY, mode, moved: false };
  };
  const handlers = (mode: Mode, anyPointer = true) => ({
    onPointerDown: begin(mode, anyPointer),
    onPointerMove: (e: RPointerEvent<HTMLElement>) => {
      const c = cur.current;
      if (!c) return;
      const dy = e.clientY - c.y;
      if (Math.abs(dy) > 3) c.moved = true;
      if (c.moved) setDrag({ mode: c.mode, dy });
    },
    onPointerUp: (e: RPointerEvent<HTMLElement>) => {
      const c = cur.current;
      cur.current = null;
      setDrag(null);
      if (!c?.moved) return;
      dragged.current = true;
      window.setTimeout(() => (dragged.current = false), 0);
      onEnd(e.clientY - c.y, c.mode);
    },
    onPointerCancel: () => {
      cur.current = null;
      setDrag(null);
    },
  });
  /** Was the click that just happened the end of a drag? */
  const wasDrag = () => dragged.current;
  return { drag, handlers, wasDrag };
}

/** Keeps a button inside an event from starting a drag. */
const stop = { onPointerDown: (e: RPointerEvent) => e.stopPropagation() };

function MiniTick({ done, label, onClick, disabled }: { done: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      title={label}
      disabled={disabled}
      {...stop}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'grid h-4 w-4 shrink-0 place-items-center rounded border disabled:opacity-30',
        done ? 'border-jade/70 bg-jade/20 text-jade' : 'border-line-strong bg-surface/60 text-transparent hover:border-violet/60',
      )}
    >
      <Check size={10} />
    </button>
  );
}

function ResizeHandle({ props, label }: { props: ReturnType<ReturnType<typeof useAdjust>['handlers']>; label: string }) {
  return (
    <span {...props} title={label} aria-hidden="true" className="group/rs absolute inset-x-0 bottom-0 z-[15] flex h-2.5 cursor-ns-resize touch-none items-end justify-center">
      <span className="mb-0.5 h-1 w-8 rounded-full bg-ink-faint/50 opacity-0 transition-opacity group-hover/rs:opacity-100 [@media(hover:none)]:opacity-70" />
    </span>
  );
}

// ── The timeline ─────────────────────────────────────────────────────────

interface Placed {
  task: PlanTask;
  rank: number;
  start: number;
  end: number;
  col: number;
  cols: number;
}

/** Side-by-side columns for tasks whose times overlap, like a calendar. */
function layout(items: { task: PlanTask; rank: number; start: number }[]): Placed[] {
  const sorted = items.map((x) => ({ ...x, end: x.start + Math.max(SNAP, x.task.min) })).sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const close = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    cluster = [];
  };
  for (const x of sorted) {
    if (x.start >= clusterEnd) close();
    const ends: number[] = [];
    cluster.forEach((p) => (ends[p.col] = Math.max(ends[p.col] ?? 0, p.end)));
    let col = ends.findIndex((e) => e <= x.start);
    if (col < 0) col = ends.length;
    const p: Placed = { ...x, col, cols: 1 };
    cluster.push(p);
    out.push(p);
    clusterEnd = Math.max(clusterEnd, x.end);
  }
  close();
  return out;
}

function useNow(on: boolean): number {
  const at = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };
  const [now, setNow] = useState(at);
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(at()), 60_000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

type Editing = { start: number; end: number; block?: Block };

/** Free stretches of the day (no block), cut at each hour so each gets its own "+ Block" target. */
function freeSlots(blocks: Block[], dayStart: number, dayEnd: number): { start: number; end: number; gapEnd: number }[] {
  const out: { start: number; end: number; gapEnd: number }[] = [];
  let at = dayStart;
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  for (const b of [...sorted, { start: dayEnd, end: dayEnd }]) {
    const gapEnd = Math.min(b.start, dayEnd);
    for (let s = at; s < gapEnd; ) {
      const e = Math.min(gapEnd, (Math.floor(s / 60) + 1) * 60);
      if (e - s >= SNAP) out.push({ start: s, end: e, gapEnd });
      s = e;
    }
    at = Math.max(at, b.end);
  }
  return out;
}

export function DayTimeline({ day }: { day: DayKey }) {
  const { state, act, today } = useStore();
  const hours = clockHours(state);
  const startH = hours[0];
  const endH = hours[hours.length - 1] + 1;
  const dayStart = startH * 60;
  const dayEnd = endH * 60;
  const plan = dayPlan(state, day);
  const blocks = dayBlocks(state, day).filter((b) => b.end > dayStart && b.start < dayEnd);
  const onClock = plan.tasks.map((task, rank) => ({ task, rank, start: taskStart(state, task.id) })).filter((x): x is { task: PlanTask; rank: number; start: number } => x.start !== undefined);
  const shown = onClock.filter((x) => x.start >= dayStart && x.start < dayEnd);
  const placed = layout(shown);
  const free = freeSlots(blocks, dayStart, dayEnd);
  const [editing, setEditing] = useState<Editing | null>(null);
  const col = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const isToday = day === today;
  const now = useNow(isToday);
  const y = (min: number) => (min - dayStart) * PPM;

  // Open on the morning's first plan, or on now for today.
  useEffect(() => {
    const first = isToday ? now - 60 : Math.min(...blocks.map((b) => b.start), ...shown.map((x) => x.start), dayStart + 180) - 30;
    scroller.current?.scrollTo({ top: Math.max(0, y(first)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  const drop = useDropTarget(
    (d) => (d.kind === 'task' || d.kind === 'study') && d.day === day,
    (d, e) => {
      if (d.kind === 'todo') return;
      const rect = col.current?.getBoundingClientRect();
      if (!rect) return;
      const point = clamp(Math.floor((e.clientY - rect.top) / PPM / SNAP) * SNAP + dayStart, dayStart, dayEnd - SNAP);
      const host = blocks.find((b) => point >= b.start && point < b.end);
      // Dropped on a block: it joins the block, after the tasks already in it (if they leave room).
      const after = host ? Math.max(host.start, ...tasksIn(state, day, host).filter((t) => t.id !== d.id).map((t) => (taskStart(state, t.id) ?? 0) + Math.max(SNAP, t.min))) : point;
      const at = host ? (after <= host.end - SNAP ? after : point) : point;
      act(
        (s, c) => {
          if (d.kind === 'task') return setTaskStart(s, day, d.id, at, c);
          // A study goal or revision from the plan becomes a task first, then goes on the clock.
          const linked = d.goal ? linkStudyGoal(s, day, d.goal, c) : d.rev ? linkRevision(s, day, d.rev, c) : s;
          const task = d.goal ? taskForGoal(linked, day, d.goal) : d.rev ? taskForRevision(linked, day, d.rev) : undefined;
          return task ? setTaskStart(linked, day, task.id, at, c) : linked;
        },
        { success: host ? `${d.title} added to ${host.text} at ${clockTime(at)}` : `${d.title} at ${clockTime(at)}` });
    },
  );

  return (
    <div>
      <TemplateBar day={day} />
      <div className="mb-1 flex text-[10px] uppercase tracking-wider text-ink-faint">
        <span className="w-12 shrink-0" />
        <span className="flex-1 pl-2">Blocks and their tasks</span>
      </div>
      <div ref={scroller} className="max-h-[640px] overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface-2/30">
        <div className="relative flex" style={{ height: (dayEnd - dayStart) * PPM + 8 }}>
          {/* Hour labels */}
          <div className="relative w-12 shrink-0" aria-hidden="true">
            {hours.map((h) => (
              <span key={h} className="num absolute right-2 -translate-y-1/2 text-[10px] text-ink-muted" style={{ top: y(h * 60) + (h === startH ? 7 : 0) }}>
                {clockTime(h * 60)}
              </span>
            ))}
          </div>
          <div ref={col} {...drop.props} className={cn('relative flex-1 border-l border-line', drop.over && 'bg-violet/[0.05] ring-1 ring-inset ring-violet/40')}>
            {/* Grid */}
            {hours.map((h) => (
              <div key={h} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-line/70" style={{ top: y(h * 60) }}>
                <div className="absolute inset-x-0 top-[30px] border-t border-dashed border-line/30" />
              </div>
            ))}

            {/* Free hours: click to add a block */}
            {free.map((f) => (
              <button
                key={f.start}
                type="button"
                onClick={(e) => {
                  // Starts at the quarter hour clicked, an hour long (or up to the next block).
                  const r = e.currentTarget.getBoundingClientRect();
                  const at = e.clientY ? clamp(f.start + Math.floor((e.clientY - r.top) / PPM / SNAP) * SNAP, f.start, f.end - SNAP) : f.start;
                  setEditing({ start: at, end: Math.min(at + 60, f.gapEnd) });
                }}
                aria-label={`Add a block at ${clockTime(f.start)}`}
                className="group absolute inset-x-0 flex items-center justify-center text-[11px] text-ink-faint"
                style={{ top: y(f.start), height: (f.end - f.start) * PPM }}
              >
                <span className="flex items-center gap-1 rounded-md px-2 py-1 opacity-0 transition-opacity group-hover:bg-surface-3 group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-40">
                  <Plus size={11} /> Block
                </span>
              </button>
            ))}

            {blocks.map((b) => (
              <BlockEvent key={b.id} day={day} b={b} others={blocks} dayStart={dayStart} dayEnd={dayEnd} onEdit={() => setEditing({ start: b.start, end: b.end, block: b })} />
            ))}
            {placed.map((p) => (
              <TaskEvent key={p.task.id} day={day} p={p} dayStart={dayStart} dayEnd={dayEnd} floor={blocks.find((b) => p.start >= b.start && p.start < b.end)?.start} />
            ))}

            {isToday && now >= dayStart && now <= dayEnd && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-rose" style={{ top: y(now) }}>
                <span className="absolute -left-1.5 -top-[5px] h-2 w-2 rounded-full bg-rose" />
              </div>
            )}

            {editing && <BlockEditor day={day} editing={editing} top={y(editing.start)} onClose={() => setEditing(null)} />}
          </div>
        </div>
      </div>
      {onClock.length > shown.length && (
        <p className="mt-2 text-[11px] text-ember-soft">
          {onClock.length - shown.length} task{onClock.length - shown.length === 1 ? ' is' : 's are'} on the clock outside the hours shown ({clockTime(dayStart)}–{clockTime(dayEnd)}). Widen the day in Status → settings, or take
          {onClock.length - shown.length === 1 ? ' it' : ' them'} off in the To-do page.
        </p>
      )}
    </div>
  );
}

// ── Day templates ────────────────────────────────────────────────────────

/** Lay a saved layout on the day in one click, or save this day's blocks as one. */
function TemplateBar({ day }: { day: DayKey }) {
  const { state, act } = useStore();
  const list = templatesOf(state);
  const has = dayBlocks(state, day).length > 0;
  const [id, setId] = useState(list[0]?.id ?? '');
  const [mode, setMode] = useState<'idle' | 'save' | 'manage'>('idle');
  const [name, setName] = useState('');
  const chosen = list.find((t) => t.id === id) ?? list[0];
  const apply = (how: 'fill' | 'replace') => {
    if (!chosen) return;
    const dry = applyTemplate(state, day, chosen.id, how, { today: day, now: '' });
    act((s, c) => applyTemplate(s, day, chosen.id, how, c).state, {
      success: dry.skipped ? `Added ${dry.added} blocks · ${dry.skipped} skipped (that time already had a block)` : `${chosen.name} laid on the day`,
    });
  };
  return (
    <div className="mb-3 rounded-lg border border-line bg-surface-2/40 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Template</span>
        {list.length ? (
          <select aria-label="Day template" className="st-input h-8 min-w-0 flex-[1_1_140px] px-2 text-xs" value={chosen?.id ?? ''} onChange={(e) => setId(e.target.value)}>
            {list.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.blocks.length} blocks
              </option>
            ))}
          </select>
        ) : (
          <span className="flex-1 text-xs text-ink-faint">No templates saved</span>
        )}
        {chosen && (
          <Button size="sm" variant="secondary" onClick={() => apply('fill')} title={has ? 'Add the template’s blocks around the ones this day already has' : 'Fill the day with this template'}>
            {has ? 'Fill free time' : 'Apply'}
          </Button>
        )}
        {chosen && has && (
          <Button size="sm" variant="ghost" onClick={() => apply('replace')} title="Clear this day’s blocks and use the template">
            Replace
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setMode(mode === 'idle' ? 'save' : 'idle')} disabled={!has} title="Save this day’s blocks as a template">
          Save as…
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMode(mode === 'manage' ? 'idle' : 'manage')} aria-label="Manage templates" title="Manage templates">
          ⋯
        </Button>
      </div>
      {mode === 'save' && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (act((s) => saveTemplate(s, day, name), { success: `Saved template “${name.trim()}”` })) {
              setName('');
              setMode('idle');
            }
          }}
        >
          <input autoFocus className="st-input h-8 min-w-0 flex-[1_1_160px] text-xs" placeholder="Template name, e.g. Weekend" aria-label="Template name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="sm" variant="primary" disabled={!name.trim()}>
            Save
          </Button>
          <span className="text-[10px] text-ink-faint">Same name replaces that template.</span>
        </form>
      )}
      {mode === 'manage' && (
        <ul className="mt-2 flex flex-col gap-1">
          {list.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="num text-ink-faint">{t.blocks.length} blocks</span>
              <button type="button" className="rounded p-1 text-ink-faint hover:text-rose" aria-label={`Delete template ${t.name}`} onClick={() => act((s) => deleteTemplate(s, t.id), { success: 'Template deleted' })}>
                <Trash2 size={12} />
              </button>
            </li>
          ))}
          {!list.some((t) => t.id === OFFICE_DAY.id) && (
            <li>
              <Button size="xs" variant="ghost" onClick={() => act((s) => restoreOfficeDay(s), { success: 'Office day is back' })}>
                Restore “{OFFICE_DAY.name}”
              </Button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// ── A block ──────────────────────────────────────────────────────────────

function BlockEvent({ day, b, others, dayStart, dayEnd, onEdit }: { day: DayKey; b: Block; others: Block[]; dayStart: number; dayEnd: number; onEdit: () => void }) {
  const { state, act } = useStore();
  const len = b.end - b.start;
  // Free room around it, so a drag stops at the neighbouring blocks instead of failing.
  const prevEnd = Math.max(dayStart, ...others.filter((o) => o.id !== b.id && o.end <= b.start).map((o) => o.end));
  const nextStart = Math.min(dayEnd, ...others.filter((o) => o.id !== b.id && o.start >= b.end).map((o) => o.start));
  const moveTo = (dy: number) => clamp(snap(b.start + dy / PPM), prevEnd, nextStart - len);
  const endTo = (dy: number) => clamp(snap(b.end + dy / PPM), b.start + SNAP, nextStart);
  const { drag, handlers, wasDrag } = useAdjust((dy, mode) => {
    if (mode === 'move') {
      const at = moveTo(dy);
      if (at !== b.start) act((s, c) => updateBlock(s, day, b.id, { start: at, end: at + len }, c), { silent: true });
    } else {
      const end = endTo(dy);
      if (end !== b.end) act((s, c) => updateBlock(s, day, b.id, { end }, c), { silent: true });
    }
  });
  const start = drag?.mode === 'move' ? moveTo(drag.dy) : b.start;
  const end = drag?.mode === 'resize' ? endTo(drag.dy) : start + len;
  const cat = BLOCK_CATEGORIES.find((c) => c.id === b.cat) ?? BLOCK_CATEGORIES[0];
  const height = (Math.min(end, dayEnd) - Math.max(start, dayStart)) * PPM - 2;
  const inside = tasksIn(state, day, b).length;
  const style: CSSProperties = { top: (Math.max(start, dayStart) - dayStart) * PPM + 1, height: Math.max(14, height) };
  const mins = end - start;
  return (
    <div
      {...handlers('move', false)}
      onClick={() => !wasDrag() && onEdit()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onEdit())}
      aria-label={`${b.text}, ${clockTime(b.start)} to ${clockTime(b.end)}. Edit`}
      className={cn(
        'absolute inset-x-1 cursor-grab select-none overflow-hidden rounded-md border border-l-[3px] px-1.5 py-0.5 text-[11px] active:cursor-grabbing',
        CAT_STYLE[b.cat],
        b.done && 'opacity-70',
        drag && 'z-30 shadow-lg ring-1 ring-violet/60',
      )}
      style={style}
    >
      <div className="flex items-start gap-1">
        <span {...handlers('move')} className="-ml-0.5 shrink-0 touch-none text-ink-faint [@media(hover:hover)]:hidden" aria-hidden="true">
          <GripVertical size={12} />
        </span>
        <span className={cn('mt-[3px] h-1.5 w-1.5 shrink-0 rounded-sm', cat.dot)} aria-hidden="true" />
        <span className={cn('min-w-0 flex-1 truncate font-medium leading-tight', b.done && 'text-ink-muted line-through decoration-ink-faint')}>{b.text}</span>
        <span className="num shrink-0 text-[10px] leading-tight text-ink-muted">
          {clockTime(start)}–{clockTime(end)} · {mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}` : `${mins}m`}
          {inside ? ` · ${inside} task${inside === 1 ? '' : 's'}` : ''}
        </span>
        <MiniTick
          done={!!b.done}
          label={b.done ? `${b.text}: not done` : `${b.text}: done${inside ? ` (and its ${inside} task${inside === 1 ? '' : 's'})` : ''}`}
          onClick={() => act((s, c) => setBlockDone(s, day, b.id, !b.done, c), { silent: true })}
        />
      </div>
      <ResizeHandle props={handlers('resize')} label="Drag to change how long" />
    </div>
  );
}

const toMin = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
};

function BlockEditor({ day, editing, top, onClose }: { day: DayKey; editing: Editing; top: number; onClose: () => void }) {
  const { act } = useStore();
  const b = editing.block;
  const [text, setText] = useState(b?.text ?? '');
  const [cat, setCat] = useState<BlockCategory>(b?.cat ?? (editing.start >= 12 * 60 && editing.start < 14 * 60 ? 'break' : 'deep'));
  const [from, setFrom] = useState(clockTime(editing.start));
  const [to, setTo] = useState(clockTime(editing.end % (24 * 60) === 0 && editing.end ? 24 * 60 - 1 : editing.end));
  const save = () => {
    const start = toMin(from);
    const end = to === '23:59' ? 24 * 60 : toMin(to);
    const ok = b
      ? act((s, c) => updateBlock(s, day, b.id, { text, cat, start, end }, c), { silent: true })
      : act((s, c) => addBlock(s, day, { start, end, text, cat }, c), { silent: true });
    if (ok) onClose();
  };
  return (
    <div
      className="absolute inset-x-1 z-40 rounded-lg border border-violet/50 bg-surface p-2.5 shadow-2xl"
      style={{ top: Math.max(0, top) }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      role="dialog"
      aria-label={b ? 'Edit block' : 'New block'}
    >
      <p className="mb-1.5 text-[11px] text-ink-muted">{b ? 'Edit block' : 'New block'}</p>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input autoFocus className="st-input h-9 min-w-0 flex-[1_1_160px]" placeholder="What is this time for?" aria-label="Block" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Category" className="st-input h-9 w-[132px] px-2 text-xs" value={cat} onChange={(e) => setCat(e.target.value as BlockCategory)}>
          {BLOCK_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <span className="flex items-center gap-1 text-xs text-ink-muted">
          <input type="time" step={SNAP * 60} aria-label="Starts" className="st-input num h-9 w-[104px] px-2 text-xs" value={from} onChange={(e) => setFrom(e.target.value)} />
          –
          <input type="time" step={SNAP * 60} aria-label="Ends" className="st-input num h-9 w-[104px] px-2 text-xs" value={to} onChange={(e) => setTo(e.target.value)} />
        </span>
        <span className="flex items-center gap-1">
          <Button type="submit" size="sm" variant="primary" disabled={!b && !text.trim()}>
            Save
          </Button>
          {b && (
            <Button
              size="sm"
              variant="ghost"
              aria-label="Delete block"
              onClick={() => {
                if (act((s, c) => removeBlock(s, day, b.id, c), { silent: true })) onClose();
              }}
            >
              <Trash2 size={13} />
            </Button>
          )}
          <Button size="sm" variant="ghost" aria-label="Cancel" onClick={onClose}>
            <X size={13} />
          </Button>
        </span>
      </form>
      <p className="mt-1.5 text-[10px] text-ink-faint">Drag a block to move it, or its bottom edge to make it longer or shorter, in 15-minute steps.</p>
    </div>
  );
}

// ── A task ───────────────────────────────────────────────────────────────

function TaskEvent({ day, p, dayStart, dayEnd, floor }: { day: DayKey; p: Placed; dayStart: number; dayEnd: number; floor?: number }) {
  const store = useStore();
  const { state, act } = store;
  const { open } = useUI();
  const { task } = p;
  const area = taskMeta(state, task.id).area ?? 'none';
  const game = state.settings.gamification;
  const len = Math.max(SNAP, task.min);
  const moveTo = (dy: number) => clamp(snap(p.start + dy / PPM), dayStart, dayEnd - SNAP);
  const sizeTo = (dy: number) => clamp(snap(len + dy / PPM), SNAP, Math.max(SNAP, dayEnd - p.start));
  const { drag, handlers } = useAdjust((dy, mode) => {
    if (mode === 'move') {
      const at = moveTo(dy);
      if (at !== p.start) act((s, c) => setTaskStart(s, day, task.id, at, c), { silent: true });
    } else {
      const m = sizeTo(dy);
      if (m !== task.min) act((s, c) => updateTask(s, day, task.id, { min: m }, c), { silent: true });
    }
  });
  const start = drag?.mode === 'move' ? moveTo(drag.dy) : p.start;
  const mins = drag?.mode === 'resize' ? sizeTo(drag.dy) : len;
  // A task in a block sits below the block's title line, so both stay readable.
  const timeTop = (start - dayStart) * PPM + 1;
  const top = !drag && floor !== undefined ? Math.max(timeTop, (floor - dayStart) * PPM + 1 + BLOCK_HEADER) : timeTop;
  const height = Math.max(20, timeTop + Math.min(mins, dayEnd - start) * PPM - 2 - top);
  const style: CSSProperties = {
    top,
    height,
    left: drag ? 14 : `calc(14px + (100% - 26px) * ${p.col / p.cols})`,
    width: drag ? 'calc(100% - 26px)' : `calc((100% - 26px) / ${p.cols} - 4px)`,
  };
  return (
    <div
      {...handlers('move', false)}
      className={cn(
        'absolute cursor-grab select-none overflow-hidden rounded-md border px-1.5 py-0.5 text-[11px] active:cursor-grabbing',
        AREA_STYLE[area],
        task.done && 'opacity-60',
        drag ? 'z-30 shadow-lg ring-1 ring-violet/60' : 'z-10',
      )}
      style={style}
      title={`${task.title} · ${clockTime(start)}–${clockTime(start + mins)}`}
    >
      <div className="flex items-center gap-1">
        <span {...handlers('move')} className="-ml-0.5 shrink-0 touch-none text-ink-faint [@media(hover:hover)]:hidden" aria-hidden="true">
          <GripVertical size={12} />
        </span>
        <MiniTick done={task.done} {...tickProps(store, open, day, task, game ? `Task done · +${PROD_XP.task} XP` : 'Task done')} />
        {p.rank < MAIN_TASKS && (
          <span className="num grid h-4 w-4 shrink-0 place-items-center rounded-full bg-violet text-[9px] font-semibold text-white" title={`Main task ${p.rank + 1}`}>
            {p.rank + 1}
          </span>
        )}
        {taskMeta(state, task.id).adhoc && <Zap size={10} className="shrink-0 text-ember-soft" aria-label="Ad-hoc" />}
        <span className={cn('min-w-0 flex-1 truncate font-medium', task.done && 'line-through')}>{task.title}</span>
        <button
          type="button"
          {...stop}
          onClick={() => act((s, c) => setTaskStart(s, day, task.id, null, c), { silent: true })}
          aria-label={`Take ${task.title} off the clock`}
          title="Back to the task list"
          className="shrink-0 rounded p-0.5 text-ink-faint hover:text-rose"
        >
          <X size={11} />
        </button>
      </div>
      {height >= 34 && (
        <p className="num mt-0.5 truncate text-[10px] text-ink-muted">
          {clockTime(start)}–{clockTime(start + mins)} · {mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}` : `${mins}m`}
        </p>
      )}
      <ResizeHandle props={handlers('resize')} label="Drag to change how long it takes" />
    </div>
  );
}
