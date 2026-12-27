import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, ChevronDown, Clock, GripVertical, Inbox, Trash2, Undo2, X, Zap } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { MAIN_TASKS, TODO_AREAS, clockTime, type Todo, type TodoArea } from '../domain/todos';
import { hourKey, type PlanTask } from '../domain/productivity';
import { useStore } from '../store/AppStore';
import { PROD_XP, clockHours, dayPlan, updateTask } from '../engine/productivity';
import {
  addTodo,
  linkStudyGoal,
  taskForGoal,
  outcomesToTasks,
  placeTaskAt,
  clearDoneTodos,
  deletePlannedTask,
  moveTaskToDay,
  placeTodo,
  removeTodo,
  renameTask,
  reorderTask,
  scheduleTodo,
  scheduledTodos,
  setTaskAdhoc,
  setTaskArea,
  setTaskHour,
  taskMeta,
  todosOf,
  unscheduleTask,
  updateTodo,
  type RevisionRef,
  type ScheduledTodo,
} from '../engine/todos';
import { addDays, formatDay, shortWeekday } from '../lib/date';
import { cn } from '../lib/cn';
import { setTaskDone, studyLink } from '../engine/timeline';
import { evaluateGoals } from '../engine/plan';
import { studyTasksFor } from './studyTasks';
import { StudyColumn } from './studyTodo';
import { DomainTag } from './bits';
import { Button, Panel } from './ui';
import { SystemTag } from './system';
import { CommitInput, ProdStrip, Tick } from './productivity';
import { useUI } from '../store/ui';

// ── Drag and drop ────────────────────────────────────────────────────────

/** What is being dragged: a task in a day's plan, an undated to-do, or a study goal or revision planned for a day (not a task yet). */
export type DragItem =
  | { kind: 'task'; day: DayKey; id: string; title: string }
  | { kind: 'todo'; id: string; title: string }
  | { kind: 'study'; day: DayKey; id: string; title: string; goal?: string; rev?: RevisionRef };

// One drag at a time. Dragging follows the pointer itself (not the browser's drag and drop,
// which some setups never start): a press that moves a few pixels lifts a copy of the row, and
// letting go over a drop target (`data-drop`) drops it there.
type Target = { accept: (d: DragItem) => boolean; onDrop: (d: DragItem, at: DropPoint) => void; setOver: (on: boolean) => void };
/** Where the pointer was let go. */
export type DropPoint = { clientX: number; clientY: number };
const targets = new Map<string, Target>();
let pressed = false;

const EDITABLE = 'input, select, textarea, [contenteditable="true"]';

/** The innermost drop target under a point that takes the item. */
function targetAt(x: number, y: number, item: DragItem): Target | undefined {
  let el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]') ?? null;
  while (el) {
    const t = targets.get(el.dataset.drop ?? '');
    if (t?.accept(item)) return t;
    el = el.parentElement?.closest<HTMLElement>('[data-drop]') ?? null;
  }
  return undefined;
}

/** Scrolls the page, or the scroll box under the pointer, when the pointer nears its edge. */
function edgeScroll(x: number, y: number) {
  const EDGE = 56;
  const step = (d: number) => Math.sign(d) * Math.min(18, Math.abs(d) / 2 + 4);
  let box = document.elementFromPoint(x, y) as HTMLElement | null;
  while (box && box !== document.body) {
    const st = getComputedStyle(box);
    if (/(auto|scroll)/.test(st.overflowY) && box.scrollHeight > box.clientHeight) {
      const r = box.getBoundingClientRect();
      if (y < r.top + EDGE && box.scrollTop > 0) return void (box.scrollTop -= step(r.top + EDGE - y));
      if (y > r.bottom - EDGE && box.scrollTop + box.clientHeight < box.scrollHeight) return void (box.scrollTop += step(y - (r.bottom - EDGE)));
    }
    box = box.parentElement;
  }
  if (y < EDGE + 48) window.scrollBy(0, -step(EDGE + 48 - y));
  else if (y > window.innerHeight - EDGE - 64) window.scrollBy(0, step(y - (window.innerHeight - EDGE - 64)));
}

function startPress(e: PointerEvent<HTMLElement>, item: DragItem) {
  if (pressed || e.button !== 0 || (e.target as HTMLElement).closest(EDITABLE)) return;
  pressed = true;
  const row = (e.currentTarget.closest('[data-drag-row]') as HTMLElement | null) ?? e.currentTarget;
  const x0 = e.clientX;
  const y0 = e.clientY;
  let ghost: HTMLElement | null = null;
  let over: Target | undefined;
  let last = { x: x0, y: y0 };
  let timer = 0;
  const offset = { x: x0 - row.getBoundingClientRect().left, y: y0 - row.getBoundingClientRect().top };
  const hover = () => {
    const t = targetAt(last.x, last.y, item);
    if (t !== over) {
      over?.setOver(false);
      t?.setOver(true);
      over = t;
    }
  };
  const move = (ev: globalThis.PointerEvent) => {
    last = { x: ev.clientX, y: ev.clientY };
    if (!ghost) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      const r = row.getBoundingClientRect();
      ghost = row.cloneNode(true) as HTMLElement;
      Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', width: `${r.width}px`, pointerEvents: 'none', zIndex: '9999', opacity: '0.85', boxShadow: '0 8px 24px rgba(0,0,0,.45)', margin: '0' });
      document.body.appendChild(ghost);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      window.getSelection()?.removeAllRanges();
      // Keep scrolling while the pointer rests near an edge.
      timer = window.setInterval(() => {
        edgeScroll(last.x, last.y);
        hover();
      }, 30);
    }
    ev.preventDefault();
    ghost.style.transform = `translate(${ev.clientX - offset.x}px, ${ev.clientY - offset.y}px)`;
    hover();
  };
  const end = (ev: globalThis.PointerEvent, drop: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.clearInterval(timer);
    pressed = false;
    if (!ghost) return;
    ghost.remove();
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    over?.setOver(false);
    last = { x: ev.clientX, y: ev.clientY };
    const t = drop ? targetAt(last.x, last.y, item) : undefined;
    // The press was a drag, not a click on whatever it started on (a click follows straight away, if at all).
    const swallow = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener('click', swallow, true);
    window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    t?.onDrop(item, { clientX: last.x, clientY: last.y });
  };
  const up = (ev: globalThis.PointerEvent) => end(ev, true);
  const cancel = (ev: globalThis.PointerEvent) => end(ev, false);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
}

/** Props for a drag handle: press and move to drag its row (`data-drag-row`). */
export function dragHandle(item: DragItem) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => startPress(e, item),
    style: { touchAction: 'none' } as const,
    onDragStart: (e: DragEvent<HTMLElement>) => e.preventDefault(),
  };
}

/**
 * Props that make a whole row draggable, not just its ⠿ handle: grabbing it anywhere but a text
 * box or a dropdown (where a press selects text or opens the list) drags it.
 */
export function useRowDrag(item: DragItem | null) {
  if (!item) return {};
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => startPress(e, item),
    onDragStart: (e: DragEvent<HTMLElement>) => e.preventDefault(),
  };
}

/** A place something can be dropped on; `over` while something it accepts hovers it. */
export function useDropTarget(accept: (d: DragItem) => boolean, onDrop: (d: DragItem, at: DropPoint) => void) {
  const [over, setOver] = useState(false);
  const id = useId();
  const latest = useRef({ accept, onDrop });
  useEffect(() => {
    latest.current = { accept, onDrop };
  });
  useEffect(() => {
    targets.set(id, { accept: (d) => latest.current.accept(d), onDrop: (d, at) => latest.current.onDrop(d, at), setOver });
    return () => void targets.delete(id);
  }, [id, setOver]);
  return { over, props: { 'data-drop': id } };
}

const DROP_LINE = 'shadow-[inset_0_2px_0_0_rgb(var(--c-violet))]';

export function Grip({ item, label }: { item: DragItem; label: string }) {
  return (
    <span {...dragHandle(item)} title={label} aria-hidden="true" className="shrink-0 cursor-grab rounded p-0.5 text-ink-faint hover:bg-surface-3 hover:text-ink active:cursor-grabbing">
      <GripVertical size={14} />
    </span>
  );
}

function IconBtn({ label, onClick, children, danger, disabled }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn('shrink-0 rounded-md p-1 text-ink-faint hover:bg-surface-3 disabled:opacity-30', danger ? 'hover:text-rose' : 'hover:text-ink')}
    >
      {children}
    </button>
  );
}

// ── Picking a date ───────────────────────────────────────────────────────

/** "Plan for…": today, tomorrow, the next few days by name, or any date. */
export function PlanFor({ onPick, label = 'Plan for…', exclude, className }: { onPick: (d: DayKey) => void; label?: string; exclude?: DayKey; className?: string }) {
  const { today } = useStore();
  const [other, setOther] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((d) => d !== exclude);
  if (other) {
    return (
      <span className={cn('flex shrink-0 items-center gap-1', className)}>
        <input
          type="date"
          autoFocus
          min={today}
          aria-label="Pick a date"
          className="st-input num h-8 w-[140px] px-2 text-xs"
          onChange={(e) => {
            if (!e.target.value) return;
            onPick(e.target.value);
            setOther(false);
          }}
        />
        <IconBtn label="Cancel" onClick={() => setOther(false)}>
          <X size={13} />
        </IconBtn>
      </span>
    );
  }
  return (
    <select
      aria-label={label}
      value=""
      className={cn('st-input h-8 w-[118px] shrink-0 px-1.5 text-xs', className)}
      onChange={(e) => {
        const v = e.target.value;
        if (v === 'other') setOther(true);
        else if (v) onPick(v);
      }}
    >
      <option value="">{label}</option>
      {days.map((d) => (
        <option key={d} value={d}>
          {d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : `${shortWeekday(d)} ${formatDay(d)}`}
        </option>
      ))}
      <option value="other">Other date…</option>
    </select>
  );
}

/** The date a new to-do goes to: none, a day this week by name, or any date from a calendar. */
function WhenPicker({ value, onChange }: { value: DayKey | ''; onChange: (d: DayKey | '') => void }) {
  const { today } = useStore();
  const [pick, setPick] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const name = (d: DayKey) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : `${shortWeekday(d)} ${formatDay(d)}`);
  if (pick) {
    return (
      <span className="flex items-center gap-1">
        <input type="date" autoFocus min={today} value={value} aria-label="Date for the new to-do" className="st-input num h-9 w-[150px] px-2 text-xs" onChange={(e) => onChange(e.target.value)} />
        <IconBtn label="Back to the list of days" onClick={() => setPick(false)}>
          <X size={13} />
        </IconBtn>
      </span>
    );
  }
  return (
    <select aria-label="When" className="st-input h-9 w-[128px] shrink-0 px-1.5 text-xs" value={value} onChange={(e) => (e.target.value === 'pick' ? setPick(true) : onChange(e.target.value))}>
      <option value="">No date</option>
      {days.map((d) => (
        <option key={d} value={d}>
          {name(d)}
        </option>
      ))}
      {value && !days.includes(value) && <option value={value}>{`${shortWeekday(value)} ${formatDay(value)}`}</option>}
      <option value="pick">Pick a date…</option>
    </select>
  );
}

// ── To-do page ────────────────────────────────────────────────────────────

const OPEN_DAY_KEY = 'ascend.prod.openDay';

/** The day the To-do page asked the Planner to open, once. */
export function takeDayToOpen(): DayKey | undefined {
  try {
    const d = window.sessionStorage.getItem(OPEN_DAY_KEY);
    window.sessionStorage.removeItem(OPEN_DAY_KEY);
    return d ?? undefined;
  } catch {
    return undefined;
  }
}

const OPEN_MONTH_KEY = 'ascend.prod.openMonth';

/** The month another page asked the Planner to open (its first day), once. */
export function takeMonthToOpen(): DayKey | undefined {
  try {
    const d = window.sessionStorage.getItem(OPEN_MONTH_KEY);
    window.sessionStorage.removeItem(OPEN_MONTH_KEY);
    return d ?? undefined;
  } catch {
    return undefined;
  }
}

/** Opens a month ("2026-12") in the Planner's Month view from another page. */
export function useOpenPlannerMonth(): (month: string) => void {
  const { navigate } = useUI();
  return (month: string) => {
    try {
      window.sessionStorage.setItem(OPEN_MONTH_KEY, `${month}-01`);
    } catch {
      /* the Planner opens where it was */
    }
    navigate('productivity');
    window.scrollTo({ top: 0 });
  };
}

/** Opens a day in the Planner from another page. */
export function useOpenPlannerDay(): (d: DayKey) => void {
  const { navigate } = useUI();
  return (d: DayKey) => {
    try {
      window.sessionStorage.setItem(OPEN_DAY_KEY, d);
    } catch {
      /* the Planner opens on today instead */
    }
    navigate('productivity');
    window.scrollTo({ top: 0 });
  };
}

export function TodoPage() {
  const { today } = useStore();
  const openDay = useOpenPlannerDay();
  return (
    <div className="flex flex-col gap-5">
      <ProdStrip onQuest={() => openDay(today)} />
      <TodoView openDay={openDay} />
    </div>
  );
}

/** Productivity → To-do: write things down as they come, Personal and Work, and give them a day. */
export function TodoView({ openDay }: { openDay: (d: DayKey) => void }) {
  const { state, today } = useStore();
  const scheduled = scheduledTodos(state, today);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <SystemTag>TO-DO</SystemTag>
        <h2 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">Write it down before it slips</h2>
        <p className="mt-1 max-w-2xl text-xs text-ink-muted">
          Jot down anything you remember during the day. Give it a date and it joins that day’s task list in the Planner, where you rank the three main tasks and drag them onto an hour.
        </p>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {TODO_AREAS.map((a) => (
          <TodoColumn key={a.id} area={a.id} label={a.label} scheduled={scheduled.filter((s) => s.area === a.id)} openDay={openDay} />
        ))}
        <div className="md:col-span-2 xl:col-span-1">
          <StudyColumn openDay={openDay} />
        </div>
      </div>
    </div>
  );
}

function TodoColumn({ area, label, scheduled, openDay }: { area: TodoArea; label: string; scheduled: ScheduledTodo[]; openDay: (d: DayKey) => void }) {
  const { state, act, today } = useStore();
  const all = todosOf(state).inbox.filter((t) => t.area === area);
  const open = all.filter((t) => !t.done);
  const done = all.filter((t) => t.done);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState<DayKey | ''>('');
  const drop = useDropTarget(
    (d) => d.kind === 'todo',
    (d) => act((s) => placeTodo(s, d.id, area), { silent: true }),
  );
  const add = (e: FormEvent) => {
    e.preventDefault();
    const date = when || undefined;
    const ok = act((s, c) => addTodo(s, { title, area, date }, c), { success: date ? `Added to ${formatDay(date, today).toLowerCase()}’s plan` : undefined, silent: !date });
    if (ok) {
      setTitle('');
      setWhen('');
    }
  };
  const days = [...new Set(scheduled.map((s) => s.day))];
  const openCount = open.length + scheduled.filter((s) => !s.task.done).length;

  return (
    <Panel title={label} action={<span className="num text-xs text-ink-muted">{openCount} open</span>}>
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <input
          className="st-input h-9 min-w-0 flex-[1_1_180px]"
          placeholder={`Add a ${label.toLowerCase()} to-do`}
          aria-label={`New ${label.toLowerCase()} to-do`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <span className="flex items-center gap-2">
          <WhenPicker value={when} onChange={setWhen} />
          <Button type="submit" size="sm" variant="secondary" disabled={!title.trim()}>
            Add
          </Button>
        </span>
      </form>

      <section aria-label={`${label}: not planned yet`} className="mt-4">
        <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          <Inbox size={12} aria-hidden="true" /> Not planned yet
        </h4>
        <ul {...drop.props} className={cn('mt-1.5 flex min-h-[40px] flex-col gap-1 rounded-lg', drop.over && 'bg-violet/[0.06] ring-1 ring-violet/40')}>
          {open.map((t) => (
            <InboxRow key={t.id} todo={t} />
          ))}
          {!open.length && <li className="py-2 text-center text-xs text-ink-faint">{drop.over ? 'Drop here' : 'Nothing waiting. Add what’s on your mind.'}</li>}
        </ul>
      </section>

      {days.length > 0 && (
        <section aria-label={`${label}: planned`} className="mt-4">
          <h4 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Planned</h4>
          <div className="mt-1.5 flex flex-col gap-2.5">
            {days.map((d) => (
              <div key={d}>
                <button type="button" onClick={() => openDay(d)} className={cn('text-xs font-medium hover:text-violet-soft', d < today ? 'text-rose' : d === today ? 'text-arc-soft' : 'text-ink-soft')}>
                  {d < today ? `Overdue · ${formatDay(d)}` : d === today ? 'Today' : `${shortWeekday(d)} ${formatDay(d, today)}`}
                </button>
                <ul className="mt-1 flex flex-col gap-1">
                  {scheduled
                    .filter((s) => s.day === d)
                    .map((s) => (
                      <PlannedRow key={s.task.id} item={s} openDay={openDay} />
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {done.length > 0 && (
        <details className="group mt-4">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-ink-muted hover:text-ink">
            <ChevronDown size={13} className="transition-transform group-open:rotate-180" aria-hidden="true" />
            Done without a date ({done.length})
          </summary>
          <ul className="mt-1.5 flex flex-col gap-1">
            {done.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <Tick size="sm" done label={`${t.title}: not done`} onClick={() => act((s, c) => updateTodo(s, t.id, { done: false }, c), { silent: true })} />
                <span className="min-w-0 flex-1 truncate text-sm text-ink-muted line-through decoration-ink-faint">{t.title}</span>
              </li>
            ))}
          </ul>
          <Button size="xs" variant="ghost" className="mt-1.5" onClick={() => act((s) => clearDoneTodos(s, area), { success: 'Cleared' })}>
            Clear done
          </Button>
        </details>
      )}
    </Panel>
  );
}

function InboxRow({ todo }: { todo: Todo }) {
  const { act, today } = useStore();
  const other = todo.area === 'work' ? 'personal' : 'work';
  const drop = useDropTarget(
    (d) => d.kind === 'todo' && d.id !== todo.id,
    (d) => act((s) => placeTodo(s, d.id, todo.area, todo.id), { silent: true }),
  );
  const rowDrag = useRowDrag({ kind: 'todo', id: todo.id, title: todo.title });
  return (
    <li data-drag-row {...rowDrag} {...drop.props} className={cn('flex items-center gap-1.5 rounded-md bg-surface py-0.5', drop.over && DROP_LINE)}>
      <Grip item={{ kind: 'todo', id: todo.id, title: todo.title }} label="Drag to reorder, or to the other column" />
      <Tick size="sm" done={false} label={`${todo.title}: done`} onClick={() => act((s, c) => updateTodo(s, todo.id, { done: true }, c), { silent: true })} />
      {todo.adhoc && <Zap size={11} className="shrink-0 text-ember-soft" aria-label="Ad-hoc" />}
      <CommitInput value={todo.title} aria-label="To-do" className="h-8 min-w-0 flex-1" onCommit={(v) => act((s, c) => updateTodo(s, todo.id, { title: v }, c), { silent: true })} />
      <PlanFor onPick={(d) => act((s, c) => scheduleTodo(s, todo.id, d, c), { success: `Planned for ${formatDay(d, today).toLowerCase()}` })} />
      <IconBtn label={`Move to ${other === 'work' ? 'Work' : 'Personal'}`} onClick={() => act((s, c) => updateTodo(s, todo.id, { area: other }, c), { silent: true })}>
        <ArrowLeftRight size={13} />
      </IconBtn>
      <IconBtn danger label={`Delete ${todo.title}`} onClick={() => act((s) => removeTodo(s, todo.id), { silent: true })}>
        <Trash2 size={13} />
      </IconBtn>
    </li>
  );
}

function PlannedRow({ item, openDay }: { item: ScheduledTodo; openDay: (d: DayKey) => void }) {
  const { act, state, today } = useStore();
  const { day, task, start } = item;
  const meta = taskMeta(state, task.id);
  const game = state.settings.gamification;
  return (
    <li className="flex items-center gap-1.5">
      <Tick
        size="sm"
        done={task.done}
        label={task.done ? `${task.title}: not done` : `${task.title}: done`}
        onClick={() => act((s, c) => setTaskDone(s, day, task.id, !task.done, c), { silent: task.done, success: game ? `Task done · +${PROD_XP.task} XP` : 'Task done' })}
      />
      <button
        type="button"
        onClick={() => openDay(day)}
        title="Open in the Day planner"
        className={cn('min-w-0 flex-1 truncate text-left text-sm hover:text-violet-soft', task.done && 'text-ink-muted line-through decoration-ink-faint')}
      >
        {task.title}
      </button>
      {meta.adhoc && <Zap size={11} className="shrink-0 text-ember-soft" aria-label="Ad-hoc" />}
      {start !== undefined && (
        <span className="num flex shrink-0 items-center gap-1 text-[11px] text-arc-soft">
          <Clock size={11} aria-hidden="true" />
          {clockTime(start)}
        </span>
      )}
      {!task.done && <PlanFor label="Move to…" exclude={day} onPick={(d) => act((s, c) => moveTaskToDay(s, day, task.id, d, c), { success: `Moved to ${formatDay(d, today).toLowerCase()}` })} />}
      <IconBtn label="Back to not planned" onClick={() => act((s, c) => unscheduleTask(s, day, task.id, c), { silent: true })}>
        <Undo2 size={13} />
      </IconBtn>
    </li>
  );
}

// ── Ticking a task (plain, or standing for a study goal) ─────────────────

type Store = ReturnType<typeof useStore>;

/**
 * What a task's tick box does. A plain task (or a study question or step) is ticked; a whole study
 * item is done by logging work on it, so its box opens the log sheet.
 */
export function tickProps(store: Store, open: ReturnType<typeof useUI>['open'], day: DayKey, task: PlanTask, success: string) {
  const link = studyLink(store.state, task.id);
  if (link?.kind === 'revision') {
    if (task.done) return { onClick: () => {}, disabled: true, label: `${task.title}: done (revised)` };
    return { onClick: () => open({ type: 'focus', domain: link.domain, only: link.itemId ?? link.questionId }), disabled: false, label: `${task.title}: revise now` };
  }
  if (link?.kind === 'item') {
    if (task.done) return { onClick: () => {}, disabled: true, label: `${task.title}: done (work logged)` };
    return { onClick: () => open({ type: 'log', domain: link.domain, itemId: link.itemId, ...(day < store.today ? { date: day } : {}) }), disabled: false, label: `${task.title}: log work to complete` };
  }
  return {
    onClick: () => store.act((s, c) => setTaskDone(s, day, task.id, !task.done, c), { silent: task.done, success }),
    disabled: false,
    label: task.done ? `${task.title}: not done` : `${task.title}: done`,
  };
}

// ── The Day planner's task list ──────────────────────────────────────────

const AREA_TAG: Record<TodoArea, string> = { personal: 'border-rose/40 text-rose', work: 'border-arc-soft/50 text-arc-soft' };

/**
 * One task in a day's list: rank (drag or arrows), Personal/Work, the hour it goes on the clock,
 * estimate. `index` is its rank in the whole day; `above`/`below` are the listed tasks next to it
 * (tasks already on the clock are not listed, so the arrows step over them).
 */
export function DayTaskRow({ day, task, index, above, below }: { day: DayKey; task: PlanTask; index: number; above?: string; below?: { id: string; next: string | null } }) {
  const store = useStore();
  const { state, act } = store;
  const { open } = useUI();
  const link = studyLink(state, task.id);
  const meta = taskMeta(state, task.id);
  const main = index < MAIN_TASKS;
  const silent = { silent: true } as const;
  const game = state.settings.gamification;
  const hours = clockHours(state);
  const drop = useDropTarget(
    (d) => d.kind === 'task' && d.day === day && d.id !== task.id,
    (d) => act((s, c) => reorderTask(s, day, d.id, task.id, c), silent),
  );
  const rowDrag = useRowDrag({ kind: 'task', day, id: task.id, title: task.title });
  const nextArea: Record<string, TodoArea | null> = { none: 'work', work: 'personal', personal: null };
  return (
    <li data-drag-row {...rowDrag} {...drop.props} className={cn('rounded-lg border bg-surface px-1.5 py-1.5', main ? 'border-violet/35' : 'border-line', drop.over && DROP_LINE)}>
      <div className="flex items-center gap-1.5">
        <Grip item={{ kind: 'task', day, id: task.id, title: task.title }} label="Drag to rank, or onto an hour in Time blocks" />
        <span
          className={cn('num grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold', main ? 'bg-violet text-white' : 'bg-surface-3 text-ink-muted')}
          title={main ? `Main task ${index + 1}` : undefined}
        >
          {index + 1}
        </span>
        <Tick size="sm" done={task.done} {...tickProps(store, open, day, task, game ? `Task done · +${PROD_XP.task} XP` : 'Task done')} />
        <CommitInput
          value={task.title}
          aria-label="Task"
          className={cn('h-8 min-w-0 flex-1', task.done && 'text-ink-muted line-through decoration-ink-faint')}
          onCommit={(v) => act((s, c) => renameTask(s, day, task.id, v, c), silent)}
        />
        <IconBtn danger label={`Remove ${task.title}`} onClick={() => act((s, c) => deletePlannedTask(s, day, task.id, c), link && !task.done ? { success: link.kind === 'revision' ? 'Revision taken off your plan. Plan it again in Quests → Revision plan.' : 'Removed from your plan' } : silent)}>
          <Trash2 size={13} />
        </IconBtn>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-[22px]">
        {link ? (
          <span className="flex h-6 items-center" title="From your study plan (Week Plan): ticking it ticks it there" aria-label="From your study plan">
            {link.domain ? <DomainTag domain={link.domain} /> : <span className="text-[10px] text-violet-soft">Study</span>}
          </span>
        ) : (
        <button
          type="button"
          onClick={() => act((s) => setTaskArea(s, day, task.id, nextArea[meta.area ?? 'none']), silent)}
          title="Personal or Work (click to change)"
          className={cn('h-6 rounded-full border px-2 text-[10px] font-medium', meta.area ? AREA_TAG[meta.area] : 'border-dashed border-line-strong text-ink-faint hover:text-ink')}
        >
          {meta.area === 'work' ? 'Work' : meta.area === 'personal' ? 'Personal' : '+ Area'}
        </button>
        )}
        <button
          type="button"
          onClick={() => act((s) => setTaskAdhoc(s, day, task.id, !meta.adhoc), silent)}
          aria-pressed={!!meta.adhoc}
          aria-label={meta.adhoc ? `${task.title}: ad-hoc (click to unmark)` : `Mark ${task.title} as ad-hoc`}
          title={meta.adhoc ? 'Ad-hoc: it came up unplanned' : 'Mark as ad-hoc (came up unplanned)'}
          className={cn('grid h-6 w-6 place-items-center rounded-full border', meta.adhoc ? 'border-ember-soft/60 bg-ember-soft/10 text-ember-soft' : 'border-dashed border-line-strong text-ink-faint hover:text-ink')}
        >
          <Zap size={11} />
        </button>
        <select
          aria-label={`${task.title}: time`}
          value=""
          className={cn('st-input num h-7 w-[78px] px-1.5 py-0 text-[11px] leading-none')}
          onChange={(e) => act((s, c) => setTaskHour(s, day, task.id, e.target.value === '' ? null : Number(e.target.value), c), silent)}
        >
          <option value="">No time</option>
          {hours
            .sort((a, b) => a - b)
            .map((h) => (
              <option key={h} value={h}>
                {hourKey(h)}:00
              </option>
            ))}
        </select>
        <CommitInput
          type="number"
          inputMode="numeric"
          min={0}
          max={960}
          step={5}
          value={String(task.min)}
          aria-label={`${task.title}: minutes`}
          className="num h-7 w-[54px] shrink-0 px-2 py-0 text-right text-xs"
          onCommit={(v) => act((s, c) => updateTask(s, day, task.id, { min: Number(v) || 0 }, c), silent)}
        />
        <span className="text-[11px] text-ink-muted">min</span>
        <span className="ml-auto flex">
          <IconBtn label="Move up" disabled={!above} onClick={() => above && act((s, c) => reorderTask(s, day, task.id, above, c), silent)}>
            <ArrowUp size={13} />
          </IconBtn>
          <IconBtn label="Move down" disabled={!below} onClick={() => below && act((s, c) => reorderTask(s, day, task.id, below.next, c), silent)}>
            <ArrowDown size={13} />
          </IconBtn>
        </span>
      </div>
    </li>
  );
}

/** Drop zone after the last task: dragging a task here makes it last. */
export function TaskListEnd({ day }: { day: DayKey }) {
  const { act } = useStore();
  const drop = useDropTarget(
    (d) => d.kind === 'task' && d.day === day,
    (d) => act((s, c) => reorderTask(s, day, d.id, null, c), { silent: true }),
  );
  return <li {...drop.props} aria-hidden="true" className={cn('h-2 rounded', drop.over && DROP_LINE)} />;
}

const TOP_HINTS = ['Main Quest: the task that must happen today', 'Second most important task', 'Third task'];

/**
 * The day's top three: picked from the day's tasks (which come from the to-do list). They are the
 * first three of the task list, so picking one here moves it up there, and ticking one ticks the task.
 */
export function TopTasks({ day }: { day: DayKey }) {
  const store = useStore();
  const { state, act, today } = store;
  const { open } = useUI();
  const study = studyTasksFor(evaluateGoals(state, today), day).filter((v) => !taskForGoal(state, day, v.goal.id) && v.status !== 'done');
  const plan = dayPlan(state, day);
  const tasks = plan.tasks;
  const game = state.settings.gamification;
  const written = plan.outcomes.map((o) => o.text.trim()).filter(Boolean);
  const areaOf = (id: string) => taskMeta(state, id).area;
  return (
    <div>
      {written.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line-strong bg-surface-2/60 px-3 py-2 text-xs">
          <span className="min-w-0 flex-1 text-ink-soft">
            You wrote these outcomes before: <span className="text-ink">{written.join(' · ')}</span>
          </span>
          <Button size="xs" variant="secondary" onClick={() => act((s, c) => outcomesToTasks(s, day, c), { success: 'Added as the day’s top tasks' })}>
            Make them tasks
          </Button>
        </div>
      )}
      <ol className="flex flex-col gap-2.5">
        {Array.from({ length: MAIN_TASKS }, (_, i) => {
          const t = tasks[i];
          const area = t ? areaOf(t.id) : undefined;
          return (
            <li key={i} className="flex items-center gap-2.5">
              <span className={cn('num grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold', i === 0 ? 'bg-violet text-white shadow-glow' : 'bg-surface-3 text-ink-soft')}>{i + 1}</span>
              <select
                aria-label={`Top task ${i + 1}`}
                value={t?.id ?? ''}
                disabled={!tasks.length && !study.length}
                className={cn('st-input h-10 min-w-0 flex-1 px-2.5 text-sm', !t && 'text-ink-faint', t?.done && 'text-ink-muted')}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  if (v.startsWith('goal:')) act((s, c) => linkStudyGoal(s, day, v.slice(5), c, Math.min(i, tasks.length)), { success: 'Added from your study plan' });
                  else act((s, c) => placeTaskAt(s, day, v, i, c), { silent: true });
                }}
              >
                {!t && <option value="">{TOP_HINTS[i]}</option>}
                {tasks.map((x, k) => (
                  <option key={x.id} value={x.id} disabled={k < i && k < MAIN_TASKS}>
                    {x.done ? '✓ ' : ''}
                    {x.title}
                  </option>
                ))}
                {study.length > 0 && (
                  <optgroup label="From your study plan">
                    {study.map((v) => (
                      <option key={v.goal.id} value={`goal:${v.goal.id}`}>
                        {v.domain ? `${v.domain.toUpperCase()} · ` : ''}
                        {v.title}
                        {v.parent ? ` · ${v.parent}` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {area && <span className={cn('hidden h-6 shrink-0 items-center rounded-full border px-2 text-[10px] font-medium sm:flex', AREA_TAG[area])}>{area === 'work' ? 'Work' : 'Personal'}</span>}
              {t ? (
                <Tick done={t.done} {...tickProps(store, open, day, t, `${i === 0 ? 'Main Quest complete' : 'Top task done'}${game ? ` · +${PROD_XP.outcome + PROD_XP.task} XP` : ''}`)} />
              ) : (
                <Tick done={false} disabled label={`Pick top task ${i + 1} first`} onClick={() => {}} />
              )}
            </li>
          );
        })}
      </ol>
      {tasks.length === 0 ? (
        <div className="mt-3">
          <p className="text-xs text-ink-muted">No tasks on this day yet. Pick from your study plan above, plan to-dos for it from the To-do page, or pull them in here:</p>
          <AddFromTodos day={day} />
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-ink-muted">
          Picked from this day’s tasks and your study plan for it. They’re the first three in the task list: picking one here moves it up there, and dragging there changes them here.
        </p>
      )}
    </div>
  );
}

/** Undated to-dos, to pull into this day's list. */
export function AddFromTodos({ day }: { day: DayKey }) {
  const { state, act, today } = useStore();
  const open = todosOf(state).inbox.filter((t) => !t.done);
  if (!open.length) return null;
  return (
    <select
      aria-label="Add from your to-do list"
      value=""
      className="st-input mt-2 h-9 w-full px-2 text-xs"
      onChange={(e) => e.target.value && act((s, c) => scheduleTodo(s, e.target.value, day, c), { success: `Added to ${formatDay(day, today).toLowerCase()}’s plan` })}
    >
      <option value="">+ Add from your to-do list ({open.length})</option>
      {TODO_AREAS.map((a) => {
        const list = open.filter((t) => t.area === a.id);
        return list.length ? (
          <optgroup key={a.id} label={a.label}>
            {list.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
    </select>
  );
}

