import { useEffect, useState } from 'react';
import { CalendarPlus, Check, ChevronDown, Coffee, ExternalLink, Pencil, Plus, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { Badge, Button, Panel } from '../components/ui';
import { LessonBar, LessonLog, LessonTime, PlannedLectures } from '../components/lectures';
import { LectureQuestions, OpenedQuestion, OtherQuestionsPanel } from '../components/lectureQuestions';
import { PrimerPanel, PrimerReads } from '../components/primer';
import { readsForCard, readsForDesign } from '../domain/primer';
import { cn } from '../lib/cn';
import { fmtMin } from '../engine/studytime';
import { formatDay, formatDayInline, weekday } from '../lib/date';
import { useWantedQuestion } from '../lib/workspaceTab';
import { lectureOfQuestion, questionCount } from '../engine/lectureQuestions';
import { myLines } from '../engine/lessonGoals';
import { moveGoal } from '../engine/actions';
import { designDayWork } from '../engine/designDay';
import { isDesignDay, lectureDay } from '../domain/retention';
import { EXTRA_GROUPS, FINAL_MOCKS, NOTES_MIN, PLAN_CYCLES, PLAN_LINES, WATCH_MIN, type FridayDesign, type PlanCycle, type PlanLine } from '../domain/coursePlan';
import { coursePlanOf, coursePlanView, lessonDays, lessonGoals, lessonProgress, removeLecture, revise, revisionBoxes, scoreFriday, scoreMock, setCatchup, setLater, tickLine, undoRevision, untickLine, type CoursePlanView, type RevisionBox } from '../engine/coursePlan';

/**
 * System Design → Course: the AlgoCamp plan and the lectures you add, in any order. It shows the lecture you are
 * on and counts what you have done; what is left is only in the full checklist, closed until you open it.
 */

/** Where to find a lesson in the course. */
const inCourse = (l: PlanLine) => l.own ? 'Added by you' : `Course section${l.sections.length > 1 ? 's' : ''} ${l.sections.join(' and ')}`;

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
        {inCourse(line)}. <WatchLink line={line} /> {todayDone ? 'Today’s new learning is done.' : `Each day: ${WATCH_MIN} min watching, then ${NOTES_MIN} min of notes.`}
      </p>
      <LectureQuestions key={`${line.id}-questions`} line={line} open />
      <PrimerReads key={`${line.id}-primer`} reads={readsForCard(line.id)} title="Read in your last 20 minutes, from the System Design Primer" open />
    </div>
  );
}

/** Opens a lecture you added, when it has a link. */
function WatchLink({ line }: { line: PlanLine }) {
  if (!line.link) return null;
  return (
    <a href={line.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-violet-soft hover:underline">
      Open it <ExternalLink size={11} aria-hidden="true" />
    </a>
  );
}

function LineRow({ line, view, current }: { line: PlanLine; view: CoursePlanView; current?: boolean }) {
  const { state, act, today } = useStore();
  const { open } = useUI();
  const [logging, setLogging] = useState(false);
  const p = lessonProgress(state, line, today);
  const done = view.isDone(line.id);
  const later = !done && !!coursePlanOf(state).later[line.id];
  const planned = done ? [] : lessonGoals(state, today).filter((v) => v.goal.itemId === line.id && v.status !== 'done' && v.windowEnd >= today);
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
        {(!done || line.link) && (
          <p className="text-xs text-ink-muted">
            {inCourse(line)} <WatchLink line={line} />
          </p>
        )}
        {!done && planned.length > 0 && (
          <p className="text-xs text-violet-soft">
            Planned: {planned.slice(0, 3).map((v) => (v.goal.period === 'day' ? formatDay(v.goal.start, today) : `week of ${formatDay(v.goal.start)}`)).join(' · ')}
            {planned.length > 3 && ` and ${planned.length - 3} more`}
          </p>
        )}
      </div>
      {!done && (
        <span className="ml-auto flex shrink-0">
          <Button size="sm" variant="ghost" aria-label={`Plan ${line.title}`} onClick={() => open({ type: 'lecture', lessonId: line.id })}>
            <CalendarPlus size={13} aria-hidden="true" /> Plan
          </Button>
          {!current && (
            <Button size="sm" variant="ghost" aria-expanded={logging} aria-label={`Log time on ${line.title}`} onClick={() => setLogging((v) => !v)}>
              Log time
            </Button>
          )}
        </span>
      )}
      {line.own && (
        <span className={cn('flex shrink-0', done && 'ml-auto')}>
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${line.title}`} title="Edit" onClick={() => open({ type: 'my-lecture', id: line.id })}>
            <Pencil size={13} aria-hidden="true" />
          </Button>
          {!done && (
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label={`Remove ${line.title}`}
              title="Remove"
              onClick={() => {
                if (window.confirm(`Remove “${line.title}”?\n\nIts progress and planned days go too. Study time already recorded stays in your history, and its questions move to Other questions.`)) act((s, ctx) => removeLecture(s, line.id, ctx), { success: 'Lecture removed' });
              }}
            >
              <Trash2 size={13} aria-hidden="true" />
            </Button>
          )}
        </span>
      )}
      {later && (
        <Button size="sm" variant="ghost" onClick={() => act((s, ctx) => setLater(s, line.id, false, ctx))}>
          <Undo2 size={13} aria-hidden="true" /> Bring back
        </Button>
      )}
      {done && <RevisionTicks id={line.id} title={line.title} view={view} />}
      <div className="w-full pl-11">
        <LectureQuestions line={line} />
        {!current && <PrimerReads reads={readsForCard(line.id)} title="Primer reading" />}
      </div>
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
  const answers = readsForDesign(design.design);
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
      {answers.length > 0 && (score ? <PrimerReads reads={answers} title="Compare with the primer’s answer" /> : <p className="w-full text-xs text-ink-muted">Score it to open the primer’s answer.</p>)}
    </li>
  );
}

function MockRow({ cycle }: { cycle: PlanCycle }) {
  const { state, act } = useStore();
  const mock = `Mock ${PLAN_CYCLES.indexOf(cycle) + 1}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <p className="min-w-0 flex-[1_1_180px] text-sm">{mock} on Friday</p>
      <Score value={coursePlanOf(state).mocks[cycle.id]?.score} label={mock} onChange={(v) => act((s, ctx) => scoreMock(s, cycle.id, v, ctx), { success: v === null ? 'Score cleared' : `Scored ${v} of 5` })} />
    </li>
  );
}

/** Friday: the one thing to design, in place of the current lecture. */
function DesignDay({ view }: { view: CoursePlanView }) {
  const { state, act, today } = useStore();
  const { open } = useUI();
  const work = designDayWork(state, today);
  const planned = lessonGoals(state, today).filter((v) => v.goal.period === 'day' && v.goal.start === today && v.status !== 'done');
  return (
    <Panel title={work?.kind === 'mock' ? 'Today: mock interview' : 'Today: design a system'}>
      {!work ? (
        <p className="text-sm text-ink-soft">Pick any design below and do it again from a blank page.</p>
      ) : (
        <>
          <p className="max-w-2xl text-sm text-ink-soft">
            {work.done
              ? 'Done for today. That’s all the System Design for this Friday.'
              : work.kind === 'mock'
                ? 'Answer one question out loud in 60 minutes, ideally with another person. Then score it.'
                : work.kind === 'again'
                  ? 'You’ve tried every design so far, so design this one again. Use a blank page first, then check what you missed.'
                  : 'Design it on a blank page in 40 minutes, before opening any notes. Then score yourself and list your gaps.'}
          </p>
          {work.kind === 'again' ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-[1_1_180px]">
                <p className="text-base font-medium">{work.design.title}</p>
                <p className="text-xs text-ink-muted">Asked at {work.design.seenAt}</p>
              </div>
              {work.done ? (
                <Badge tone="jade">Revised today</Badge>
              ) : (
                <Button variant="primary" onClick={() => open({ type: 'focus', only: work.card.id })}>
                  <RotateCcw size={16} aria-hidden="true" /> Design it again
                </Button>
              )}
            </div>
          ) : (
            <ul className="mt-2">{work.kind === 'mock' ? <MockRow cycle={work.cycle} /> : <FridayRow design={work.design} view={view} />}</ul>
          )}
        </>
      )}
      {planned.map((v) => {
        const to = lessonDays(state, v.goal.itemId, lectureDay(today), 1)[0];
        return (
          <div key={v.goal.id} className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-ember/40 bg-ember/[0.07] px-3 py-2.5">
            <p className="min-w-0 flex-[1_1_180px] text-sm">{v.title} was planned for today, but Fridays have no lectures.</p>
            <Button size="sm" onClick={() => act((s, ctx) => moveGoal(s, v.goal.id, 'day', to, ctx), { success: `Moved to ${formatDay(to)}` })}>
              Move to {formatDay(to)}
            </Button>
          </div>
        );
      })}
      {view.current && <p className="mt-4 text-xs text-ink-muted">No lecture today. {view.current.title} continues on Monday.</p>}
    </Panel>
  );
}

function CatchupRows({ cycle, view }: { cycle: PlanCycle; view: CoursePlanView }) {
  const { act } = useStore();
  const { catchup } = cycle;
  if (!catchup) return null;
  const done = view.catchupDone(cycle);
  return (
    <ul className="divide-y divide-line/60">
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <Tick checked={done} label={done ? `Undo “${catchup.title}”` : `“${catchup.title}” done`} onClick={() => act((s, ctx) => setCatchup(s, cycle, !done, ctx), { success: done ? 'Tick taken back' : 'Done' })} />
        <p className="min-w-0 flex-[1_1_180px] text-sm">{catchup.title}</p>
        {catchup.card && done && <RevisionTicks id={catchup.card} title={catchup.title} view={view} />}
        {catchup.card && readsForCard(catchup.card).length > 0 && (
          <div className="w-full pl-11">
            <PrimerReads reads={readsForCard(catchup.card)} title="Primer reading" />
          </div>
        )}
      </li>
      <MockRow cycle={cycle} />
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
  const plannedNow = !!current && lessonGoals(state, today).some((v) => v.goal.itemId === current.id && v.goal.period === 'day' && v.goal.start === today);
  const wd = weekday(today);
  const weekend = wd === 0 || wd === 6;
  const designDay = isDesignDay(today);
  const mine = myLines(state);

  // Sent here for one question: open the part of the page it is in, then bring it into view.
  const [asked, setAsked] = useState<{ id: string }>();
  useWantedQuestion((id) => {
    const at = lectureOfQuestion(state, id);
    if (at && at !== current?.id) {
      const chapter = PLAN_CYCLES.find((c) => c.lines.some((l) => l.id === at));
      if (chapter) setShown(chapter.id);
      else if (EXTRA_GROUPS.some((g) => g.lines.some((l) => l.id === at))) setShown('extra');
    }
    setAsked({ id });
  });
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => document.querySelector(`[data-question="${CSS.escape(asked.id)}"]`)?.scrollIntoView({ block: 'center' }), 60);
    return () => window.clearTimeout(t);
  }, [asked]);

  return (
    <OpenedQuestion.Provider value={asked}>
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Lectures done" value={`${view.lessonsDone}`} />
        <Stat label="Designs tried" value={`${view.designsTried}`} />
        <Stat label="Designs at 3 or more" value={`${view.designsAt3}`} />
        <Stat label="Latest mock" value={view.latestMock ? `${view.latestMock.score} of 5` : 'None yet'} />
      </dl>

      {weekend && (
        <p className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
          <Coffee size={16} className="shrink-0 text-jade" aria-hidden="true" /> It’s the weekend, so nothing is planned. This continues on Monday.
        </p>
      )}

      {designDay ? <DesignDay view={view} /> : <Panel title={plannedNow ? 'Planned for today' : 'Your current lecture'}>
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
              {PLAN_LINES.some((l) => l.id === current.id) && (
                <Button variant="ghost" onClick={() => act((s, ctx) => setLater(s, current.id, true, ctx), { success: 'Kept for the catch-up week' })}>
                  Still unclear, come back later
                </Button>
              )}
              <Button variant="ghost" onClick={() => open({ type: 'lecture' })}>
                Choose another lecture
              </Button>
            </div>
            {view.upNext && <p className="mt-4 text-xs text-ink-muted">Next in the course: {view.upNext.title}. You can take lectures in any order: press Plan or Log time on any of them below.</p>}
          </>
        ) : (
          <p className="text-sm text-ink-soft">{view.later.length ? 'Every other line is done. Bring back what you set aside below.' : 'Every lesson is done. From here it’s revision and mocks.'}</p>
        )}
      </Panel>}

      <PlannedLectures />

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
            <p className="text-sm text-ink-soft">{revised ? `${revised.title}: done for today. One a day is enough.` : `Nothing to revise today. Use the time for ${designDay ? 'today’s design' : 'your current lecture'}.`}</p>
            {revised && (
              <Button size="sm" variant="ghost" onClick={() => act((s, ctx) => undoRevision(s, revised.id, ctx), { success: 'Revision taken back' })}>
                <Undo2 size={13} aria-hidden="true" /> Undo
              </Button>
            )}
          </div>
        )}
      </Panel>

      <Panel
        title="Added by you"
        action={
          <Button size="sm" variant="secondary" onClick={() => open({ type: 'my-lecture' })}>
            <Plus size={14} aria-hidden="true" /> Add a lecture
          </Button>
        }
      >
        {mine.length ? (
          <ul className="divide-y divide-line/60">
            {mine.map((l) => (
              <LineRow key={l.id} line={l} view={view} current={current?.id === l.id} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">New lecture in the course, or something you found elsewhere? Add it here and it’s planned, tracked and revised like the rest.</p>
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
        <Panel title={`Chapter ${PLAN_CYCLES.indexOf(cycle) + 1}: ${cycle.title}`}>
          <CycleBody cycle={cycle} view={view} lines={false} />
          <p className="mt-3 text-xs text-ink-muted">Score yourself on scoping, a working design, depth and communication. Your score is the lowest of the four.</p>
        </Panel>
      )}

      <Panel title="Full checklist">
        <div className="flex flex-col divide-y divide-line">
          {PLAN_CYCLES.map((c, i) => {
            const isOpen = shown === c.id;
            const n = c.lines.filter((l) => view.isDone(l.id)).length;
            const asks = questionCount(state, c.lines);
            return (
              <section key={c.id}>
                <button type="button" aria-expanded={isOpen} onClick={() => setShown(isOpen ? undefined : c.id)} className="flex min-h-11 w-full items-center gap-2 py-2 text-left hover:text-violet-soft">
                  <ChevronDown size={15} className={cn('shrink-0 text-ink-muted transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {i + 1}. {c.title}
                    </span>
                    <span className="block text-xs text-ink-muted">
                      {c.when}
                      {asks.all > 0 && ` · ${asks.answered} of ${asks.all} question${asks.all === 1 ? '' : 's'} answered`}
                    </span>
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

      <OtherQuestionsPanel />

      <PrimerPanel />
    </div>
    </OpenedQuestion.Provider>
  );
}
