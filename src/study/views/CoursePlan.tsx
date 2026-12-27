import { useState } from 'react';
import { Check, ChevronDown, Coffee, NotebookPen, Play, RotateCcw, Undo2 } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { Badge, Button, Panel } from '../components/ui';
import { cn } from '../lib/cn';
import { fmtMin } from '../engine/studytime';
import { formatDay, formatDayInline, weekday } from '../lib/date';
import { EXTRA_GROUPS, FINAL_MOCKS, NOTES_MIN, PLAN_CYCLES, WATCH_MIN, type FridayDesign, type PlanCycle, type PlanLine } from '../domain/coursePlan';
import { coursePlanOf, coursePlanView, lessonProgress, logLesson, revise, revisionBoxes, scoreFriday, scoreMock, setCatchup, setLater, setLessonLength, tickLine, undoLesson, undoRevision, untickLine, type CoursePlanView, type LessonProgress, type RevisionBox } from '../engine/coursePlan';

/**
 * Study → Course Plan: the AlgoCamp plan, one line at a time. The page shows the line you are on and
 * counts what you have done; what is left is only in the full checklist, closed until you open it.
 */

/** Where to find a lesson in the course. */
const inCourse = (l: PlanLine) => `Course section${l.sections.length > 1 ? 's' : ''} ${l.sections.join(' and ')}`;

/** "Video 1h 40m + notes 2h 30m = 4h 10m · 5 days". */
function LessonTime({ p }: { p: LessonProgress }) {
  const days = Math.ceil(p.watchTotal / WATCH_MIN);
  return (
    <>
      Video {p.estimated && 'about '}
      {fmtMin(p.watchTotal)} + notes {fmtMin(p.notesTotal)} = <span className="font-medium text-ink-soft">{fmtMin(p.watchTotal + p.notesTotal)}</span> · {days} day{days === 1 ? '' : 's'}
    </>
  );
}

/** 0–100%: watching in violet, then notes in blue. */
function LessonBar({ p, title, big }: { p: LessonProgress; title: string; big?: boolean }) {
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
function LessonLog({ line, p }: { line: PlanLine; p: LessonProgress }) {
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
          <label htmlFor={`len-${line.id}`}>{p.estimated ? 'The course doesn’t show this length, so it’s a guess. Real length:' : 'You set this length. Change it:'}</label>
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

/** A square tick box, at least 32px to tap. */
function Tick({ checked, onClick, label, disabled, size = 'md' }: { checked: boolean; onClick: () => void; label: string; disabled?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-soft disabled:cursor-default">
      <span
        className={cn(
          'grid place-items-center rounded-md border transition-colors',
          size === 'sm' ? 'h-5 w-5' : 'h-6 w-6',
          checked ? 'border-jade bg-jade text-black' : disabled ? 'border-line' : 'border-line-strong bg-surface-2 hover:border-violet',
        )}
      >
        {checked && <Check size={size === 'sm' ? 13 : 15} strokeWidth={3} aria-hidden="true" />}
      </span>
    </button>
  );
}

/** 1–5. Pressing the current score again clears it. */
function Score({ value, onChange, label }: { value?: number; onChange: (v: number | null) => void; label: string }) {
  return (
    <div role="group" aria-label={`Score for ${label}`} className="flex shrink-0 gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          aria-label={value === n ? `Clear the score ${n} for ${label}` : `Score ${label} ${n} of 5`}
          onClick={() => onChange(value === n ? null : n)}
          className={cn(
            'num h-8 w-8 rounded-md border text-xs font-medium transition-colors',
            value === n ? 'border-violet bg-violet/25 text-ink' : 'border-line bg-surface-2 text-ink-muted hover:border-violet/50 hover:text-ink',
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

/** Day 3 · 14 · 30 · 90 for one plan card. */
function RevisionTicks({ id, title, view }: { id: string; title: string; view: CoursePlanView }) {
  const { act, today } = useStore();
  const boxes = revisionBoxes(view.cards.get(id), today);
  const hint = (b: RevisionBox) =>
    b.done ? `Day ${b.day} revision of ${title}, done ${formatDayInline(b.done, today)}` : b.due ? `Day ${b.day} revision of ${title}, planned for ${formatDayInline(b.due, today)}` : `Day ${b.day} revision of ${title}`;
  return (
    <div className="flex shrink-0 gap-1">
      {boxes.map((b) => (
        <div key={b.day} className="flex w-12 flex-col items-center">
          <span className="text-[10px] text-ink-muted">Day {b.day}</span>
          <Tick
            size="sm"
            checked={!!b.done}
            disabled={!b.canTick && !b.canUndo}
            label={hint(b)}
            onClick={() => act((s, ctx) => (b.done ? undoRevision(s, id, ctx) : revise(s, id, true, ctx)), { success: b.done ? 'Revision taken back' : 'Revision done' })}
          />
          <span className="num h-3.5 whitespace-nowrap text-[10px] text-ink-muted">{b.due ? formatDay(b.due).replace(/^\w+, /, '') : ''}</span>
        </div>
      ))}
    </div>
  );
}

/** The current lesson's length, its bar, and today's buttons. */
function CurrentProgress({ line }: { line: PlanLine }) {
  const { state, today } = useStore();
  const p = lessonProgress(state, line, today);
  const todayDone = p.today.watch > 0 && p.today.notes > 0;
  return (
    <div className="mt-4 flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-void/30 p-3 sm:p-4">
      <p className="text-sm text-ink-muted">
        <LessonTime p={p} />
      </p>
      <div>
        <LessonBar p={p} title={line.title} big />
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-violet" aria-hidden="true" /> Watched {fmtMin(p.watched)} of {fmtMin(p.watchTotal)}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-arc" aria-hidden="true" /> Notes {fmtMin(p.noted)} of {fmtMin(p.notesTotal)}
          </span>
          <span className="font-medium text-ink-soft">{p.left > 0 ? `${fmtMin(p.left)} left` : 'All done, ready to tick'}</span>
        </p>
      </div>
      <LessonLog key={line.id} line={line} p={p} />
      <p className="text-xs text-ink-muted">
        {inCourse(line)}. {todayDone ? 'Today’s new learning is done.' : `Each day: ${WATCH_MIN} min watching, then ${NOTES_MIN} min of notes.`}
      </p>
    </div>
  );
}

function LineRow({ line, view, current }: { line: PlanLine; view: CoursePlanView; current?: boolean }) {
  const { state, act, today } = useStore();
  const [logging, setLogging] = useState(false);
  const p = lessonProgress(state, line, today);
  const done = view.isDone(line.id);
  const later = !done && !!coursePlanOf(state).later[line.id];
  return (
    <li className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 py-2', current && 'rounded-lg bg-violet/10 px-2')}>
      <Tick checked={done} label={done ? `Undo “${line.title}”` : `“${line.title}” done and revised once`} onClick={() => act((s, ctx) => (done ? untickLine(s, line.id, ctx) : tickLine(s, line.id, ctx)), { success: done ? 'Tick taken back' : 'Done and first revision' })} />
      <div className="min-w-0 flex-[1_1_180px]">
        <p className={cn('text-sm', done ? 'text-ink-soft' : 'text-ink')}>
          {line.title} {line.tryFirst && <span className="text-xs text-ink-muted">· try it first</span>}
        </p>
        <p className="text-xs text-ink-muted">
          <LessonTime p={p} />
        </p>
        {!done && <p className="text-xs text-ink-muted">{inCourse(line)}</p>}
      </div>
      {!done && !current && (
        <Button size="sm" variant="ghost" aria-expanded={logging} aria-label={`Log time on ${line.title}`} onClick={() => setLogging((v) => !v)}>
          Log time
        </Button>
      )}
      {later && (
        <Button size="sm" variant="ghost" onClick={() => act((s, ctx) => setLater(s, line.id, false, ctx))}>
          <Undo2 size={13} aria-hidden="true" /> Bring back
        </Button>
      )}
      {done && <RevisionTicks id={line.id} title={line.title} view={view} />}
      {!done && (
        <div className="flex w-full flex-col gap-2 pl-11">
          <LessonBar p={p} title={line.title} />
          {logging && !current && <LessonLog line={line} p={p} />}
        </div>
      )}
    </li>
  );
}

function FridayRow({ design, view }: { design: FridayDesign; view: CoursePlanView }) {
  const { state, act } = useStore();
  const score = coursePlanOf(state).scores[design.id]?.score;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <div className="min-w-0 flex-[1_1_180px]">
        <p className="text-sm">{design.title}</p>
        <p className="text-xs text-ink-muted">
          {design.note ? `${design.note} · ` : ''}Asked at {design.seenAt}
        </p>
      </div>
      <Score value={score} label={design.title} onChange={(v) => act((s, ctx) => scoreFriday(s, design.id, v, ctx), { success: v === null ? 'Score cleared' : `Scored ${v} of 5` })} />
      {design.card && view.isDone(design.card) && <RevisionTicks id={design.card} title={design.title} view={view} />}
    </li>
  );
}

function CatchupRows({ cycle, view }: { cycle: PlanCycle; view: CoursePlanView }) {
  const { state, act } = useStore();
  const { catchup } = cycle;
  if (!catchup) return null;
  const done = view.catchupDone(cycle);
  const mock = `Mock ${PLAN_CYCLES.indexOf(cycle) + 1}`;
  return (
    <ul className="divide-y divide-line/60">
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <Tick checked={done} label={done ? `Undo “${catchup.title}”` : `“${catchup.title}” done`} onClick={() => act((s, ctx) => setCatchup(s, cycle, !done, ctx), { success: done ? 'Tick taken back' : 'Done' })} />
        <p className="min-w-0 flex-[1_1_180px] text-sm">{catchup.title}</p>
        {catchup.card && done && <RevisionTicks id={catchup.card} title={catchup.title} view={view} />}
      </li>
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <p className="min-w-0 flex-[1_1_180px] text-sm">{mock} on Friday</p>
        <Score value={coursePlanOf(state).mocks[cycle.id]?.score} label={mock} onChange={(v) => act((s, ctx) => scoreMock(s, cycle.id, v, ctx), { success: v === null ? 'Score cleared' : `Scored ${v} of 5` })} />
      </li>
    </ul>
  );
}

function CycleBody({ cycle, view, lines }: { cycle: PlanCycle; view: CoursePlanView; lines: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {lines && (
        <section>
          <h3 className="st-label mb-1">Lessons</h3>
          <ul className="divide-y divide-line/60">
            {cycle.lines.map((l) => (
              <LineRow key={l.id} line={l} view={view} current={view.current?.id === l.id} />
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="st-label mb-1">Friday designs, one a week</h3>
        <ul className="divide-y divide-line/60">
          {cycle.fridays.map((f) => (
            <FridayRow key={f.id} design={f} view={view} />
          ))}
        </ul>
      </section>
      {cycle.catchup && (
        <section>
          <h3 className="st-label mb-1">Catch-up week</h3>
          <CatchupRows cycle={cycle} view={view} />
        </section>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="num mt-0.5 text-xl font-semibold">{value}</dd>
    </div>
  );
}

export function CoursePlan() {
  const { state, today, act } = useStore();
  const { open } = useUI();
  const [shown, setShown] = useState<string>();
  const view = coursePlanView(state, today);
  const { current, due, cycle, revisedToday: revised } = view;
  const wd = weekday(today);
  const weekend = wd === 0 || wd === 6;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Lessons done" value={`${view.lessonsDone}`} />
        <Stat label="Designs tried" value={`${view.designsTried}`} />
        <Stat label="Designs at 3 or more" value={`${view.designsAt3}`} />
        <Stat label="Latest mock" value={view.latestMock ? `${view.latestMock.score} of 5` : 'None yet'} />
      </dl>

      {weekend && (
        <p className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
          <Coffee size={16} className="shrink-0 text-jade" aria-hidden="true" /> It’s the weekend, so nothing is planned. This continues on Monday.
        </p>
      )}

      <Panel title="Your current line">
        {current ? (
          <>
            <h2 className="text-2xl font-semibold leading-tight">{current.title}</h2>
            <p className="mt-2 max-w-2xl text-sm text-ink-soft">
              {current.tryFirst ? 'Try this design on a blank page before the lesson. ' : ''}
              Seen it before? Recall what you remember, then go through only what you forgot. Tick it when you can explain it without notes.
            </p>
            <CurrentProgress line={current} />
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => act((s, ctx) => tickLine(s, current.id, ctx), { success: 'Done and first revision' })}>
                <Check size={16} aria-hidden="true" /> Done and revised once
              </Button>
              <Button variant="ghost" onClick={() => act((s, ctx) => setLater(s, current.id, true, ctx), { success: 'Kept for the catch-up week' })}>
                Still unclear, come back later
              </Button>
            </div>
            {view.upNext && <p className="mt-4 text-xs text-ink-muted">After this: {view.upNext.title}</p>}
          </>
        ) : (
          <p className="text-sm text-ink-soft">{view.later.length ? 'Every other line is done. Bring back what you set aside below.' : 'Every lesson is done. From here it’s revision and mocks.'}</p>
        )}
      </Panel>

      <Panel title="Revise today">
        {due && !revised ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-[1_1_180px] text-base font-medium">{due.title}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => open({ type: 'focus', only: due.id })}>
                <RotateCcw size={13} aria-hidden="true" /> Start revision
              </Button>
              <Button size="sm" onClick={() => act((s, ctx) => revise(s, due.id, true, ctx), { success: 'Revision done' })}>
                I remembered it
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act((s, ctx) => revise(s, due.id, false, ctx), { success: 'It comes back in about 3 days' })}>
                Mostly forgot
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-ink-soft">{revised ? `${revised.title}: done for today. One a day is enough.` : 'Nothing to revise today. Use the time for your current line.'}</p>
            {revised && (
              <Button size="sm" variant="ghost" onClick={() => act((s, ctx) => undoRevision(s, revised.id, ctx), { success: 'Revision taken back' })}>
                <Undo2 size={13} aria-hidden="true" /> Undo
              </Button>
            )}
          </div>
        )}
      </Panel>

      {view.later.length > 0 && (
        <Panel title="Come back to these in the catch-up week">
          <ul className="divide-y divide-line/60">
            {view.later.map((l) => (
              <LineRow key={l.id} line={l} view={view} />
            ))}
          </ul>
        </Panel>
      )}

      {cycle && (
        <Panel title={`Cycle ${PLAN_CYCLES.indexOf(cycle) + 1}: ${cycle.title}`}>
          <CycleBody cycle={cycle} view={view} lines={false} />
          <p className="mt-3 text-xs text-ink-muted">Score yourself on scoping, a working design, depth and communication. Your score is the lowest of the four.</p>
        </Panel>
      )}

      <Panel title="Full checklist">
        <div className="flex flex-col divide-y divide-line">
          {PLAN_CYCLES.map((c, i) => {
            const isOpen = shown === c.id;
            const n = c.lines.filter((l) => view.isDone(l.id)).length;
            return (
              <section key={c.id}>
                <button type="button" aria-expanded={isOpen} onClick={() => setShown(isOpen ? undefined : c.id)} className="flex min-h-11 w-full items-center gap-2 py-2 text-left hover:text-violet-soft">
                  <ChevronDown size={15} className={cn('shrink-0 text-ink-muted transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {i + 1}. {c.title}
                    </span>
                    <span className="block text-xs text-ink-muted">{c.when}</span>
                  </span>
                  {n > 0 && <Badge tone="jade">{n === c.lines.length ? 'All lessons done' : `${n} done`}</Badge>}
                </button>
                {isOpen && (
                  <div className="pb-4 sm:pl-6">
                    <CycleBody cycle={c} view={view} lines />
                  </div>
                )}
              </section>
            );
          })}
          <section>
            <button type="button" aria-expanded={shown === 'final'} onClick={() => setShown(shown === 'final' ? undefined : 'final')} className="flex min-h-11 w-full items-center gap-2 py-2 text-left hover:text-violet-soft">
              <ChevronDown size={15} className={cn('shrink-0 text-ink-muted transition-transform', shown === 'final' && 'rotate-180')} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Revision and mocks</span>
                <span className="block text-xs text-ink-muted">23 Aug – 19 Sep, two mocks a week</span>
              </span>
            </button>
            {shown === 'final' && (
              <ul className="divide-y divide-line/60 pb-4 sm:pl-6">
                {FINAL_MOCKS.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
                    <p className="min-w-0 flex-[1_1_120px] text-sm">{m.title}</p>
                    <Score value={coursePlanOf(state).mocks[m.id]?.score} label={m.title} onChange={(v) => act((s, ctx) => scoreMock(s, m.id, v, ctx), { success: v === null ? 'Score cleared' : `Scored ${v} of 5` })} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Panel>

      <Panel title="Extra lessons">
        <button type="button" aria-expanded={shown === 'extra'} onClick={() => setShown(shown === 'extra' ? undefined : 'extra')} className="flex min-h-11 w-full items-center gap-2 text-left hover:text-violet-soft">
          <ChevronDown size={15} className={cn('shrink-0 text-ink-muted transition-transform', shown === 'extra' && 'rotate-180')} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">The rest of the course</span>
            <span className="block text-xs text-ink-muted">Optional. You don’t need these to start applying.</span>
          </span>
          {view.extrasDone > 0 && <Badge tone="jade">{view.extrasDone} done</Badge>}
        </button>
        {shown === 'extra' && (
          <div className="mt-3 flex flex-col gap-4 sm:pl-6">
            {EXTRA_GROUPS.map((g) => (
              <section key={g.title}>
                <h3 className="st-label mb-1">{g.title}</h3>
                <ul className="divide-y divide-line/60">
                  {g.lines.map((l) => (
                    <LineRow key={l.id} line={l} view={view} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
