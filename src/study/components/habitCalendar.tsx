import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Flame, Pencil, Plus, Trash2 } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { MAX_HABIT_CATS, type HabitTone } from '../domain/habits';
import { useStore } from '../store/AppStore';
import { addHabitCat, dayComplete, doneOn, habitCats, habitStreak, removeHabitCat, renameHabitCat, toggleHabit } from '../engine/habits';
import { addDays, addMonths, daysBetween, endOfMonth, monthYear, startOfMonth, startOfWeek } from '../lib/date';
import { cn } from '../lib/cn';
import { Button, Panel } from './ui';
import { useOpenPlannerDay } from './todos';

/**
 * Growth → Growth Calendar: a wall calendar. Each day carries a tag per category (Career, Fitness,
 * Personal…); a ticked tag is struck through, and a day with every tag ticked gets a red cross.
 */

const TONE: Record<HabitTone, string> = {
  arc: 'border-arc-soft/50 bg-arc-soft/15 text-arc-soft',
  jade: 'border-jade/50 bg-jade/15 text-jade',
  rose: 'border-rose/50 bg-rose/15 text-rose',
  violet: 'border-violet-soft/50 bg-violet-soft/15 text-violet-soft',
  ember: 'border-ember/50 bg-ember/15 text-ember',
};
const DOT: Record<HabitTone, string> = { arc: 'bg-arc-soft', jade: 'bg-jade', rose: 'bg-rose', violet: 'bg-violet-soft', ember: 'bg-ember' };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A hand-drawn red cross over a finished day. */
function Cross() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)]">
      <path d="M14 18 C 38 42, 60 62, 86 84" fill="none" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <path d="M84 14 C 62 38, 40 60, 16 86" fill="none" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Its own page, at the top of the menu. A date opens that day in the Planner. */
export function GrowthCalendarPage() {
  const openDay = useOpenPlannerDay();
  return <HabitCalendar openDay={openDay} />;
}

export function HabitCalendar({ openDay }: { openDay: (d: DayKey) => void }) {
  const { state, act, today } = useStore();
  const [month, setMonth] = useState(() => startOfMonth(today));
  const [editing, setEditing] = useState(false);
  const cats = habitCats(state);
  const first = startOfMonth(month);
  const last = endOfMonth(month);
  const gridStart = startOfWeek(first);
  const gridEnd = addDays(startOfWeek(last), 6);
  const days = daysBetween(gridStart, gridEnd);
  const inMonth = daysBetween(first, last).filter((d) => d <= today);
  const crossed = inMonth.filter((d) => dayComplete(state, d)).length;
  const streak = habitStreak(state, today);
  const isNow = first === startOfMonth(today);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{monthYear(first)}</h2>
          <p className="mt-1 text-xs text-ink-muted">Tick a tag when that part of the day is done. Finish them all and the day gets crossed off.</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft size={16} />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setMonth(startOfMonth(today))} disabled={isNow}>
            This month
          </Button>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight size={16} />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
        <span>
          <span className="num text-lg font-semibold">{crossed}</span>
          <span className="text-ink-muted"> / {inMonth.length} days crossed off</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Flame size={15} className={streak ? 'text-ember' : 'text-ink-faint'} aria-hidden="true" />
          <span className="num text-lg font-semibold">{streak}</span>
          <span className="text-ink-muted">day streak</span>
        </span>
        {cats.map((c) => (
          <span key={c.id} className="flex items-center gap-1.5 text-ink-muted">
            <span className={cn('h-2 w-2 rounded-full', DOT[c.tone])} aria-hidden="true" />
            {c.label} <span className="num text-ink">{inMonth.filter((d) => doneOn(state, d).has(c.id)).length}</span>
          </span>
        ))}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEditing((e) => !e)}>
          <Pencil size={13} aria-hidden="true" /> {editing ? 'Done' : 'Categories'}
        </Button>
      </div>

      {editing && <CategoryEditor />}

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="grid grid-cols-7 border-b border-line bg-surface-2/50">
          {WEEKDAYS.map((w) => (
            <div key={w} className="px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const outside = d < first || d > last;
            const future = d > today;
            const done = doneOn(state, d);
            const all = dayComplete(state, d);
            return (
              <div
                key={d}
                className={cn(
                  'relative min-h-[92px] border-line p-1 sm:min-h-[118px] sm:p-1.5',
                  i % 7 !== 6 && 'border-r',
                  i < days.length - 7 && 'border-b',
                  outside && 'bg-surface-2/30',
                  d === today && 'ring-2 ring-inset ring-violet/70',
                )}
              >
                {!outside && (
                  <>
                    <button
                      type="button"
                      onClick={() => openDay(d)}
                      title="Open this day in the planner"
                      className={cn('num absolute right-1.5 top-1 rounded px-1 text-sm font-semibold hover:bg-surface-3 sm:text-base', all ? 'text-ink-muted' : future ? 'text-ink-faint' : 'text-ink')}
                    >
                      {Number(d.slice(8))}
                    </button>
                    <div className="mt-6 flex flex-col gap-1 sm:mt-7">
                      {cats.map((c) => {
                        const ticked = done.has(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            role="checkbox"
                            aria-checked={ticked}
                            disabled={future}
                            onClick={() => act((s) => toggleHabit(s, d, c.id), { silent: true })}
                            aria-label={`${c.label} on ${d}: ${ticked ? 'done' : 'not done'}`}
                            title={future ? 'Not yet' : ticked ? `${c.label}: done (click to undo)` : `${c.label}: mark done`}
                            className={cn(
                              'flex min-w-0 items-center gap-1 rounded border px-1 py-px text-left text-[10px] font-medium leading-4 transition-opacity disabled:cursor-not-allowed sm:text-[11px]',
                              TONE[c.tone],
                              ticked && 'opacity-50 line-through decoration-2',
                              future && 'opacity-35',
                            )}
                          >
                            {ticked ? <Check size={10} className="shrink-0" aria-hidden="true" /> : <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[c.tone])} aria-hidden="true" />}
                            <span className="hidden truncate sm:inline">{c.label}</span>
                            <span className="sm:hidden">{c.label.slice(0, 1)}</span>
                          </button>
                        );
                      })}
                    </div>
                    {all && <Cross />}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CategoryEditor() {
  const { state, act } = useStore();
  const cats = habitCats(state);
  const [name, setName] = useState('');
  return (
    <Panel title="Categories">
      <ul className="flex flex-col gap-2">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', DOT[c.tone])} aria-hidden="true" />
            <input
              className="st-input h-9 min-w-0 flex-1"
              defaultValue={c.label}
              aria-label={`Rename ${c.label}`}
              onBlur={(e) => e.target.value.trim() !== c.label && act((s) => renameHabitCat(s, c.id, e.target.value), { silent: true })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            <Button size="icon" variant="ghost" aria-label={`Remove ${c.label}`} disabled={cats.length <= 1} onClick={() => act((s) => removeHabitCat(s, c.id), { success: `${c.label} removed` })}>
              <Trash2 size={14} />
            </Button>
          </li>
        ))}
      </ul>
      {cats.length < MAX_HABIT_CATS && (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (act((s) => addHabitCat(s, name), { success: `${name.trim()} added` })) setName('');
          }}
        >
          <input className="st-input h-9 min-w-0 flex-1" placeholder="New category, e.g. Learning" value={name} onChange={(e) => setName(e.target.value)} aria-label="New category" />
          <Button type="submit" size="sm" variant="secondary" disabled={!name.trim()}>
            <Plus size={13} aria-hidden="true" /> Add
          </Button>
        </form>
      )}
      <p className="mt-2 text-[11px] text-ink-muted">A day is crossed off when every category is ticked. Removing a category changes what counts, for past days too.</p>
    </Panel>
  );
}
