import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Check, Flame, Swords } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { PROD_CLEAR_AT, prodSummary, type ProdSummary } from '../engine/productivity';
import { cn } from '../lib/cn';
import { Bar, Ring } from './ui';

/** The Productivity System summary, recomputed whenever a plan changes. */
export function useProd(): ProdSummary {
  const { state, today } = useStore();
  const p = state.productivity;
  // Only plans (and the day) feed it, so other changes don't recompute it.
  return useMemo(() => prodSummary(state, today), [p, today]);
}

/** Level, rank, streak and today's planning quest, on every Productivity tab. */
export function ProdStrip({ onQuest }: { onQuest?: () => void }) {
  const { state } = useStore();
  const prod = useProd();
  if (!state.settings.gamification) return null;
  const q = prod.today;
  return (
    <section aria-label="Productivity System status" className="relative flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-arc-soft/40 bg-surface px-4 py-3 shadow-glow-arc">
      <span aria-hidden="true" className="absolute -left-px -top-px h-3 w-3 rounded-tl-xl border-l-2 border-t-2 border-arc-soft" />
      <span aria-hidden="true" className="absolute -bottom-px -right-px h-3 w-3 rounded-br-xl border-b-2 border-r-2 border-arc-soft" />
      <div className="flex items-center gap-3">
        <Ring value={prod.level.progress} size={44} stroke={3} tone="arc" label={`Productivity level ${prod.level.level}`}>
          <span className="num text-sm font-semibold">{prod.level.level}</span>
        </Ring>
        <div>
          <p className="num text-[10px] tracking-[0.18em] text-arc-soft">[ PRODUCTIVITY SYSTEM ]</p>
          <p className="text-sm font-semibold">{prod.rank.name}</p>
        </div>
      </div>
      <div className="min-w-[160px] flex-1">
        <div className="flex items-baseline justify-between text-[11px] text-ink-muted">
          <span>Lv {prod.level.level + 1} in</span>
          <span className="num">
            {prod.level.intoLevel.toLocaleString()} / {prod.level.forNext.toLocaleString()} XP
          </span>
        </div>
        <Bar value={prod.level.progress} tone="arc" className="mt-1.5" label="Productivity XP to next level" />
      </div>
      <div className="flex items-center gap-1.5 text-sm" title="Days in a row with the planning quest cleared">
        <Flame size={15} className={prod.streak ? 'text-ember' : 'text-ink-faint'} aria-hidden="true" />
        <span className="num font-semibold">{prod.streak}</span>
        <span className="text-xs text-ink-muted">day streak</span>
      </div>
      <button
        type="button"
        onClick={onQuest}
        className={cn(
          'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
          q.perfect ? 'border-jade/50 text-jade' : q.cleared ? 'border-arc-soft/50 text-arc-soft' : 'border-line-strong text-ink hover:border-violet/50',
        )}
      >
        <Swords size={14} aria-hidden="true" />
        Today’s quest <span className="num">{q.done}/{q.total}</span>
        {!q.cleared && <span className="text-[11px] text-ink-muted">· clear at {PROD_CLEAR_AT}</span>}
      </button>
    </section>
  );
}

const SEEN_KEY = 'ascend.prod.seen.v1';

interface Seen {
  achievements: string[];
  level: number;
  quests: string[];
  raids: number;
  gates: number;
}

function readSeen(): Seen | null {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}

function writeSeen(s: Seen) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: notifications just repeat less reliably */
  }
}

/**
 * System notifications for Productivity: achievements, level-ups, a cleared day, Raid or Gate.
 * The first run only records what is already earned, so old progress never floods the screen.
 */
export function ProdWatcher() {
  const { state, status, toast } = useStore();
  const prod = useProd();
  const last = useRef('');
  useEffect(() => {
    if (status !== 'ready' || !state.productivity) return;
    const earned = prod.achievements.filter((a) => a.earned).map((a) => a.def.id);
    const quests = prod.recent.filter((q) => q.cleared).map((q) => q.day);
    const key = `${earned.join(',')}|${prod.level.level}|${quests[0] ?? ''}|${prod.raidsCleared}|${prod.gatesCleared}`;
    if (key === last.current) return;
    last.current = key;
    const seen = readSeen();
    const now: Seen = { achievements: earned, level: prod.level.level, quests: quests.slice(0, 60), raids: prod.raidsCleared, gates: prod.gatesCleared };
    if (!seen) return writeSeen(now);
    if (state.settings.gamification) {
      if (prod.today.cleared && !seen.quests.includes(prod.today.day)) {
        toast({ tone: 'success', title: '[SYSTEM] Planning quest cleared', detail: prod.today.perfect ? 'All five objectives. Perfect day.' : `${prod.today.done}/${prod.today.total} objectives. Your streak is safe.` });
      }
      if (prod.raidsCleared > seen.raids) toast({ tone: 'level', title: '[SYSTEM] Weekly Raid cleared', detail: 'The week went to plan.' });
      if (prod.gatesCleared > seen.gates) toast({ tone: 'level', title: '[SYSTEM] Monthly Gate cleared', detail: 'A whole month, conquered.' });
      for (const a of prod.achievements) if (a.earned && !seen.achievements.includes(a.def.id)) toast({ tone: 'level', title: `[SYSTEM] Achievement unlocked: ${a.def.name}`, detail: a.def.description });
      if (prod.level.level > seen.level) toast({ tone: 'level', title: `[SYSTEM] Level up! Productivity level ${prod.level.level}`, detail: `You are a ${prod.rank.name}.` });
    }
    // Things taken back (unticked) are forgotten too, so earning them again announces again.
    writeSeen(now);
  }, [status, prod, state.productivity, state.settings.gamification, toast]);
  return null;
}

// ── Text that saves when you leave it ────────────────────────────────────

/**
 * A text field that keeps what you type locally and saves it when you leave the field, press
 * Enter (single line) or the field goes away — one save per edit, not one per keystroke.
 */
function useCommitted(value: string, commit: (v: string) => void) {
  const [draft, setDraft] = useState(value);
  const editing = useRef(false);
  const latest = useRef({ draft, value, commit });
  latest.current = { draft, value, commit };
  // Someone else (another device, an undo) changed it while you weren't typing: show that.
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);
  const save = () => {
    editing.current = false;
    const { draft: d, value: v, commit: c } = latest.current;
    if (d !== v) c(d);
  };
  // Leaving the page mid-edit still saves.
  useEffect(() => () => {
    const { draft: d, value: v, commit: c } = latest.current;
    if (editing.current && d !== v) c(d);
  }, []);
  return {
    value: draft,
    onChange: (e: { target: { value: string } }) => {
      editing.current = true;
      setDraft(e.target.value);
    },
    onBlur: save,
  };
}

export function CommitInput({ value, onCommit, className, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>) {
  const c = useCommitted(value, onCommit);
  return (
    <input
      {...rest}
      {...c}
      className={cn('st-input', className)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        rest.onKeyDown?.(e);
      }}
    />
  );
}

export function CommitTextarea({ value, onCommit, className, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onBlur'>) {
  const c = useCommitted(value, onCommit);
  return <textarea {...rest} {...c} className={cn('st-input min-h-[72px] resize-y py-2', className)} />;
}

/** A tick box: done or not. */
export function Tick({ done, onClick, label, disabled, size = 'md' }: { done: boolean; onClick: () => void; label: string; disabled?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'grid shrink-0 place-items-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-6 w-6' : 'h-8 w-8',
        done ? 'border-jade/60 bg-jade/15 text-jade' : 'border-line-strong text-transparent hover:border-violet/60 hover:text-ink-faint',
      )}
    >
      <Check size={size === 'sm' ? 12 : 14} />
    </button>
  );
}
