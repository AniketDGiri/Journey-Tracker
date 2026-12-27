import { useMemo, useState } from 'react';
import { CalendarPlus, Check, NotebookPen, Play, Plus, Search, Undo2, X } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { EXTRA_GROUPS, NOTES_MIN, PLAN_CYCLES, WATCH_MIN, type PlanLine } from '../domain/coursePlan';
import { addLecture, coursePlanView, editLecture, lessonDays, lessonGoals, lessonProgress, logLesson, planLesson, roundMinutes, roundsLeft, setLessonLength, setRoundHalf, undoLesson, type LessonProgress } from '../engine/coursePlan';
import { lineOf, myLecturesOf, myLines } from '../engine/lessonGoals';
import { moveGoal, onDay, removeGoal } from '../engine/actions';
import type { GoalView } from '../engine/plan';
import { fmtMin } from '../engine/studytime';
import { isDesignDay, lectureDay } from '../domain/retention';
import { addDays, formatDay, shortWeekday, startOfWeek } from '../lib/date';
import { cn } from '../lib/cn';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { Button, Field, Modal, Panel } from './ui';

/**
 * System Design lectures wherever work is planned: Quests, Week Plan, the Planner and To-do.
 * A planned lecture is one round, 20 minutes watching and 30 minutes of notes (engine/lessonGoals).
 */

/** "Video 1h 40m + notes 2h 30m = 4h 10m · 5 days". */
export function LessonTime({ p }: { p: LessonProgress }) {
  const days = Math.ceil(p.watchTotal / WATCH_MIN);
  return (
    <>
      Video {p.estimated && 'about '}
      {fmtMin(p.watchTotal)} + notes {fmtMin(p.notesTotal)} = <span className="font-medium text-ink-soft">{fmtMin(p.watchTotal + p.notesTotal)}</span> · {days} day{days === 1 ? '' : 's'}
    </>
  );
}

/** 0–100%: watching in violet, then notes in blue. */
export function LessonBar({ p, title, big }: { p: LessonProgress; title: string; big?: boolean }) {
  const total = p.watchTotal + p.notesTotal;
  return (
    <div className="flex items-center gap-2">
      <div role="progressbar" aria-label={`Progress on ${title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent} className={cn('flex min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3', big ? 'h-3' : 'h-1.5')}>
        <div className="h-full bg-violet transition-[width] duration-500" style={{ width: `${(p.watched / total) * 100}%` }} />
        <div className="h-full bg-arc transition-[width] duration-500" style={{ width: `${(p.noted / total) * 100}%` }} />
      </div>
      <span className={cn('num shrink-0 text-right', big ? 'w-12 text-base font-semibold' : 'w-9 text-xs text-ink-soft')}>{p.percent}%</span>
    </div>
  );
}

/** Adds today's 20 minutes of watching or 30 minutes of notes, takes the last one back, and sets a length the course doesn't show. */
export function LessonLog({ line, p }: { line: PlanLine; p: LessonProgress }) {
  const { act } = useStore();
  const [length, setLength] = useState('');
  const watch = Math.min(WATCH_MIN, p.watchTotal - p.watched);
  const notes = Math.min(NOTES_MIN, p.notesTotal - p.noted);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={watch <= 0} onClick={() => act((s, ctx) => logLesson(s, line.id, 'watch', ctx), { success: `Watched ${watch} min` })}>
          <Play size={13} className="text-violet-soft" aria-hidden="true" /> {watch > 0 ? `Watched ${watch} min` : 'All watched'}
        </Button>
        <Button size="sm" disabled={notes <= 0} onClick={() => act((s, ctx) => logLesson(s, line.id, 'notes', ctx), { success: `Notes ${notes} min` })}>
          <NotebookPen size={13} className="text-arc-soft" aria-hidden="true" /> {notes > 0 ? `Wrote notes ${notes} min` : 'Notes finished'}
        </Button>
        {p.logged && (
          <Button size="sm" variant="ghost" onClick={() => act((s, ctx) => undoLesson(s, line.id, ctx), { success: 'Last entry taken back' })}>
            <Undo2 size={13} aria-hidden="true" /> Undo last
          </Button>
        )}
      </div>
      {line.estimated && (
        <form
          className="flex flex-wrap items-center gap-2 text-xs text-ink-muted"
          onSubmit={(e) => {
            e.preventDefault();
            if (act((s, ctx) => setLessonLength(s, line.id, Number(length), ctx), { success: 'Length saved' })) setLength('');
          }}
        >
          <label htmlFor={`len-${line.id}`}>{p.estimated ? (line.own ? 'Length not set, so an hour is assumed. Real length:' : 'The course doesn’t show this length, so it’s a guess. Real length:') : 'You set this length. Change it:'}</label>
          <input id={`len-${line.id}`} type="number" min={1} max={1200} step={1} value={length} onChange={(e) => setLength(e.target.value)} placeholder={`${p.watchTotal}`} className="st-input num h-8 w-20 py-1 text-xs" />
          min
          <Button size="sm" type="submit" disabled={!length}>
            Save
          </Button>
        </form>
      )}
    </div>
  );
}

/** The two halves of a planned round, each its own button; pressing a done one takes it back. `day` records them on that (past) day. */
export function RoundButtons({ view, day }: { view: GoalView; day?: DayKey }) {
  const { state, act, today } = useStore();
  const line = lineOf(state, view.goal.itemId);
  const l = view.lesson;
  if (!line || !l) return null;
  const p = lessonProgress(state, line, today);
  const half = (kind: 'watch' | 'notes') => {
    const on = kind === 'watch' ? l.watchOn : l.notesOn;
    const by = kind === 'watch' ? l.watchBy : l.notesBy;
    const min = kind === 'watch' ? Math.min(WATCH_MIN, p.watchTotal - p.watched) : Math.min(NOTES_MIN, p.notesTotal - p.noted);
    const done = !!by || view.status === 'done';
    const what = kind === 'watch' ? 'Watch' : 'Notes';
    const size = kind === 'watch' ? WATCH_MIN : NOTES_MIN;
    const Icon = done ? Check : kind === 'watch' ? Play : NotebookPen;
    return (
      <Button
        size="sm"
        variant="secondary"
        aria-pressed={done}
        disabled={done && !on}
        aria-label={done ? `${what} for ${line.title}: done${on ? ', press to undo' : ''}` : `${what} ${min} min of ${line.title}: mark done`}
        title={done ? (on ? 'Done. Press to undo' : 'Nothing left of this') : 'Mark done'}
        className={cn('whitespace-nowrap', done && 'border-jade/50 text-jade')}
        onClick={() => act((s, ctx) => setRoundHalf(s, view, kind, !on, day && day < today ? onDay(day, ctx) : ctx), { success: on ? 'Taken back' : `${kind === 'watch' ? 'Watched' : 'Notes'} ${min} min · ${line.title}` })}
      >
        <Icon size={13} className={done ? '' : kind === 'watch' ? 'text-violet-soft' : 'text-arc-soft'} aria-hidden="true" /> {what} {done ? '' : `${min || size} min`}
      </Button>
    );
  };
  return (
    <span className="flex shrink-0 flex-wrap gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
      {half('watch')}
      {half('notes')}
    </span>
  );
}

/** "Lecture · 39% · 1h 18m left". */
export function LectureMeta({ id }: { id: string }) {
  const { state, today } = useStore();
  const line = lineOf(state, id);
  if (!line) return null;
  const p = lessonProgress(state, line, today);
  return (
    <span className="num min-w-0 truncate">
      Lecture · {p.percent}%{p.left > 0 ? ` · ${fmtMin(p.left)} left` : ''}
    </span>
  );
}

export function PlanLectureButton({ day, label = 'Plan a lecture', className }: { day?: DayKey; label?: string; className?: string }) {
  const { open } = useUI();
  return (
    <Button size="sm" variant="secondary" className={className} onClick={() => open({ type: 'lecture', day })}>
      <CalendarPlus size={14} aria-hidden="true" /> {label}
    </Button>
  );
}

const dayName = (d: DayKey, today: DayKey) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : `${shortWeekday(d)} ${formatDay(d)}`);

/** Every lecture planned from today on, by day, to see ahead what you will study. */
export function PlannedLectures({ title = 'Planned lectures' }: { title?: string }) {
  const { state, act, today } = useStore();
  const { open } = useUI();
  const groups = useMemo(() => {
    const ws = startOfWeek(today);
    const out = new Map<string, { label: string; list: GoalView[] }>();
    for (const v of lessonGoals(state, today)) {
      const { period, start } = v.goal;
      if (v.windowEnd < today) continue;
      const label = period === 'day' ? dayName(start, today) : period === 'week' ? (start === ws ? 'Any day this week' : `Any day, week of ${formatDay(start)}`) : `Any day in the month from ${formatDay(start)}`;
      const g = out.get(label) ?? { label, list: [] };
      g.list.push(v);
      out.set(label, g);
    }
    return [...out.values()];
  }, [state, today]);
  return (
    <Panel title={title} action={<PlanLectureButton />}>
      {groups.length ? (
        <div className="flex max-h-[420px] flex-col gap-3 overflow-y-auto">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h3 className="st-label">{g.label}</h3>
              <ul className="flex flex-col divide-y divide-line/60">
                {g.list.map((v) => (
                  <li key={v.goal.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                    <div className="min-w-0 flex-[1_1_180px]">
                      <p className={cn('text-sm', v.status === 'done' ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink')}>{v.title}</p>
                      <p className="text-[11px] text-ink-muted">
                        <LectureMeta id={v.goal.itemId} />
                      </p>
                    </div>
                    {v.windowStart <= today ? <RoundButtons view={v} /> : <span className="num text-xs text-ink-muted">{WATCH_MIN} + {NOTES_MIN} min</span>}
                    <span className="flex">
                      {v.status !== 'done' && (
                        <button type="button" className="grid h-8 w-8 place-items-center rounded-md text-ink-faint hover:bg-surface-3 hover:text-ink" aria-label={`Move “${v.title}” to another day`} title="Move" onClick={() => open({ type: 'lecture', lessonId: v.goal.itemId, goalId: v.goal.id })}>
                          <CalendarPlus size={14} />
                        </button>
                      )}
                      <button type="button" className="grid h-8 w-8 place-items-center rounded-md text-ink-faint hover:bg-surface-3 hover:text-rose" aria-label={`Remove “${v.title}” from the plan`} title="Remove from plan" onClick={() => act((s) => removeGoal(s, v.goal.id), { success: 'Removed from plan' })}>
                        <X size={14} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">No lectures planned yet. Pick any lecture and the day you want to study it.</p>
      )}
    </Panel>
  );
}

const GROUPS: { title: string; lines: PlanLine[] }[] = [...PLAN_CYCLES.map((c, i) => ({ title: `${i + 1}. ${c.title}`, lines: c.lines })), ...EXTRA_GROUPS.map((g) => ({ title: `Extra: ${g.title}`, lines: g.lines }))];

/** Pick any lecture, in any order. Finished ones are left out. */
function LecturePicker({ onPick }: { onPick: (id: string) => void }) {
  const { state, today } = useStore();
  const { open } = useUI();
  const [q, setQ] = useState('');
  const view = coursePlanView(state, today);
  const needle = q.trim().toLowerCase();
  const mine = myLines(state);
  const groups = [...(mine.length ? [{ title: 'Added by you', lines: mine }] : []), ...GROUPS].map((g) => ({ ...g, lines: g.lines.filter((l) => !view.isDone(l.id) && l.title.toLowerCase().includes(needle)) })).filter((g) => g.lines.length);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="lecture-q" className="text-xs font-medium text-ink-soft">
        Which lecture?
      </label>
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
        <input id="lecture-q" className="st-input pl-8" placeholder="Search lectures…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </div>
      <div className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-line">
        {!groups.length && <p className="px-3 py-3 text-xs text-ink-muted">No lecture matches.</p>}
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3 className="st-label sticky top-0 bg-surface-2 px-3 py-1.5">{g.title}</h3>
            <ul>
              {g.lines.map((l) => {
                const p = lessonProgress(state, l, today);
                return (
                  <li key={l.id}>
                    <button type="button" onClick={() => onPick(l.id)} className="flex w-full items-center gap-3 border-b border-line/60 px-3 py-2 text-left hover:bg-surface-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm">{l.title}</span>
                        <span className="num block text-[11px] text-ink-muted">
                          {p.left > 0 ? `${p.estimated ? 'about ' : ''}${fmtMin(p.left)} left` : 'All logged, ready to tick'}
                        </span>
                      </span>
                      <span className="num text-xs text-ink-muted">{p.percent}%</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <button type="button" className="flex min-h-8 items-center gap-1.5 self-start text-xs font-medium text-violet-soft hover:underline" onClick={() => open({ type: 'my-lecture' })}>
        <Plus size={13} aria-hidden="true" /> Not in the list? Add your own lecture
      </button>
    </div>
  );
}

/** Add a lecture the course list doesn't have, or change one you added. */
export function MyLectureSheet({ id }: { id?: string }) {
  const { state, act } = useStore();
  const { close } = useUI();
  const have = id ? myLecturesOf(state).list.find((m) => m.id === id) : undefined;
  const [title, setTitle] = useState(have?.title ?? '');
  const [minutes, setMinutes] = useState(have && !have.estimated ? `${have.minutes}` : '');
  const [link, setLink] = useState(have?.link ?? '');
  const save = () => {
    const input = { title, link, ...(minutes ? { minutes: Number(minutes) } : {}) };
    if (act((s, ctx) => (id ? editLecture(s, id, input, ctx) : addLecture(s, input, ctx)), { success: id ? 'Lecture updated' : `Added: ${title.trim()}` })) close();
  };
  return (
    <Modal
      open
      onClose={close}
      title={id ? 'Edit lecture' : 'Add a lecture'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="my-lecture" disabled={!title.trim()}>
            {id ? 'Save' : 'Add lecture'}
          </Button>
        </>
      }
    >
      <form
        id="my-lecture"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Lecture name" htmlFor="ml-title">
          <input id="ml-title" className="st-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Redis internals" autoFocus />
        </Field>
        <Field label="Length in minutes" htmlFor="ml-min" hint="Leave it empty if you don’t know. You can set it later.">
          <input id="ml-min" type="number" min={1} max={1200} step={1} className="st-input num w-32" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        <Field label="Link (optional)" htmlFor="ml-link">
          <input id="ml-link" type="url" className="st-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        </Field>
        <p className="text-xs text-ink-muted">It works like every other lecture: a progress bar, planning on any day, revisions on day 3, 14, 30 and 90, and it counts towards your next level.</p>
      </form>
    </Modal>
  );
}

/** Plan a lecture for any day (or several study days in a row), or any day of a week; or move a planned one. */
export function LectureSheet({ lessonId, day: initial, week, goalId }: { lessonId?: string; day?: DayKey; week?: boolean; goalId?: string }) {
  const { state, act, today } = useStore();
  const { close } = useUI();
  const [picked, setPicked] = useState(lessonId);
  const [period, setPeriod] = useState<'day' | 'week'>(week ? 'week' : 'day');
  const [day, setDay] = useState<DayKey>(initial && initial >= today && !isDesignDay(initial) ? initial : lectureDay(initial && initial >= today ? initial : today));
  const [count, setCount] = useState(1);
  const line = picked ? lineOf(state, picked) : undefined;
  const moving = goalId ? state.goals.find((g) => g.id === goalId) : undefined;
  const p: LessonProgress | undefined = line && lessonProgress(state, line, today);
  const max = p ? Math.max(1, roundsLeft(p)) : 1;
  const n = Math.min(count, max);
  const finished = !!p && p.left <= 0;
  const friday = period === 'day' && !!day && isDesignDay(day);
  const valid = !!day && !friday && (period === 'week' ? startOfWeek(day) >= startOfWeek(today) : day >= today);
  const days = line && valid && period === 'day' && !moving ? (n === 1 ? [day] : lessonDays(state, line.id, day, n)) : [];
  const planned = line ? lessonGoals(state, today).filter((v) => v.goal.itemId === line.id && v.goal.id !== goalId && v.status !== 'done' && v.windowEnd >= today) : [];
  const next = lectureDay(addDays(today, 1));
  const chips: { label: string; period: 'day' | 'week'; day: DayKey }[] = [
    ...(isDesignDay(today) ? [] : [{ label: 'Today', period: 'day' as const, day: today }]),
    { label: dayName(next, today), period: 'day', day: next },
    ...(isDesignDay(today) ? [] : [{ label: 'Any day this week', period: 'week' as const, day: today }]),
    { label: 'Any day next week', period: 'week', day: addDays(startOfWeek(today), 7) },
  ];
  const isOn = (c: (typeof chips)[number]) => c.period === period && (period === 'week' ? startOfWeek(c.day) === startOfWeek(day) : c.day === day);

  const save = () => {
    if (!line) return;
    const when = period === 'week' ? (startOfWeek(day) === startOfWeek(today) ? 'this week' : `the week of ${formatDay(startOfWeek(day))}`) : n > 1 && !moving ? `${n} days` : dayName(day, today).toLowerCase();
    const ok = act((s, ctx) => (moving ? moveGoal(s, moving.id, period, day, ctx) : planLesson(s, { id: line.id, period, day, count: n }, ctx)), { success: `${moving ? 'Moved to' : 'Planned for'} ${when}: ${line.title}` });
    if (!ok) return;
    if (moving || lessonId) close();
    else {
      // Opened without a lecture: stay, so more can be planned.
      setPicked(undefined);
      setCount(1);
    }
  };

  return (
    <Modal
      open
      onClose={close}
      title={moving ? 'Move lecture' : 'Plan a lecture'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {lessonId ? 'Cancel' : 'Close'}
          </Button>
          <Button variant="primary" onClick={save} disabled={!line || !valid || (finished && !moving)}>
            {moving ? 'Move' : n > 1 && period === 'day' ? `Plan ${n} days` : 'Add to plan'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {line && p ? (
          <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2/50 px-3 py-2.5">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-sm font-medium">{line.title}</p>
              {!lessonId && (
                <button type="button" className="text-xs font-medium text-violet-soft hover:underline" onClick={() => setPicked(undefined)}>
                  Change
                </button>
              )}
            </div>
            <p className="text-xs text-ink-muted">
              <LessonTime p={p} />
            </p>
            <LessonBar p={p} title={line.title} />
            {finished && <p className="text-xs text-ink-soft">This lecture is finished, so there is nothing left to plan.</p>}
          </div>
        ) : (
          <LecturePicker onPick={setPicked} />
        )}

        <fieldset>
          <legend className="mb-2 text-xs font-medium text-ink-soft">When?</legend>
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <Button
                key={c.label}
                size="sm"
                variant={isOn(c) ? 'primary' : 'secondary'}
                aria-pressed={isOn(c)}
                onClick={() => {
                  setPeriod(c.period);
                  setDay(c.day);
                }}
              >
                {c.label}
              </Button>
            ))}
          </div>
          <div className="mt-3">
            <Field label="Or pick a date" htmlFor="lecture-day">
              <input
                id="lecture-day"
                type="date"
                className="st-input num w-48"
                min={today}
                value={period === 'day' ? day : ''}
                onChange={(e) => {
                  setPeriod('day');
                  setDay(e.target.value);
                }}
              />
            </Field>
            {friday && (
              <p role="alert" className="mt-2 text-xs text-ember-soft">
                Fridays are for designing, not lectures. Pick another day.
              </p>
            )}
          </div>
        </fieldset>

        {line && !moving && period === 'day' && max > 1 && (
          <div>
            <p className="mb-2 text-xs font-medium text-ink-soft">For how many days?</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" aria-label="One day less" disabled={n <= 1} onClick={() => setCount(n - 1)}>
                −
              </Button>
              <span className="num w-8 text-center text-sm" aria-live="polite">
                {n}
              </span>
              <Button size="sm" aria-label="One day more" disabled={n >= max} onClick={() => setCount(n + 1)}>
                +
              </Button>
              <Button size="sm" variant="ghost" disabled={n === max} onClick={() => setCount(max)}>
                Until it’s finished ({max} days)
              </Button>
            </div>
            {n > 1 && <p className="mt-2 text-xs text-ink-muted">{days.map((d) => dayName(d, today)).join(' · ')}</p>}
          </div>
        )}

        <p className="text-xs text-ink-muted">
          {p && p.left > 0 ? `${roundMinutes(p) < WATCH_MIN + NOTES_MIN ? 'The last part takes' : 'Each day takes'} ${roundMinutes(p)} min` : `Each day takes ${WATCH_MIN + NOTES_MIN} min`}: watching, then notes. It shows in your quests, Week Plan, Planner and To-do.
        </p>

        {planned.length > 0 && <p className="text-xs text-ink-soft">Already planned: {planned.map((v) => (v.goal.period === 'day' ? dayName(v.goal.start, today) : `week of ${formatDay(v.goal.start)}`)).join(' · ')}</p>}
      </div>
    </Modal>
  );
}
