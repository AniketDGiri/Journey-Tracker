import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Coffee, RotateCcw } from 'lucide-react';
import type { Domain } from '../domain/types';
import { DOMAIN_META } from '../domain/catalog';
import { NOTES_MIN, WATCH_MIN } from '../domain/coursePlan';
import { CONCEPTS_A_WEEK, dsaFocus, isDesignDay, lectureDay, PROBLEM_LIMIT, SESSIONS_A_DAY, STUDY_DAY_LABEL, studyDay, TIME_BOX } from '../domain/retention';
import { RECALL_WORD } from '../domain/revisionStrategy';
import { moveGoal, removeGoal } from '../engine/actions';
import { conceptsNextWeek, conceptsOfWeek, conceptsToPick, pickConcept, unfinishedThisWeek } from '../engine/concepts';
import { coursePlanView, lessonDays } from '../engine/coursePlan';
import { sessionsToday } from '../engine/courseTimeline';
import { designDayWork } from '../engine/designDay';
import { evaluateGoals, type GoalView } from '../engine/plan';
import { mustCatchUp, revisionToday, topicFreshness, type SubjectToday, type TodayRevision } from '../engine/retention';
import { isLearned } from '../engine/revision';
import { fmtMin } from '../engine/studytime';
import { cn } from '../lib/cn';
import { diffDays, formatDay, formatDayInline, shortWeekday } from '../lib/date';
import { useOpenQuestions, useOpenTab } from '../lib/workspaceTab';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { Button, Panel } from './ui';

function Dot({ done }: { done: boolean }) {
  return (
    <span className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border', done ? 'border-jade bg-jade text-black' : 'border-line-strong')}>
      {done && <Check size={12} strokeWidth={3} aria-label="Done" />}
    </span>
  );
}

function RevisionRow({ e, done }: { e: TodayRevision; done?: boolean }) {
  const { today } = useStore();
  const { open } = useUI();
  const why = done ? 'Revised today' : e.fresh ? `Older${e.last ? `, last seen ${formatDayInline(e.last, today)}` : ''}` : e.due && e.due < today ? `Was due ${formatDayInline(e.due, today)}` : 'Due today';
  return (
    <li className="flex items-start gap-2.5 py-2">
      <Dot done={!!done} />
      <div className="min-w-0 flex-1">
        <p className={cn('break-words text-sm', done && 'text-ink-soft')}>{e.title}</p>
        <p className="text-xs text-ink-muted">
          {why}
          {e.topic && ` · ${e.topic}`}
        </p>
      </div>
      {!done && (
        <Button size="sm" variant="secondary" aria-label={`Revise ${e.title}`} onClick={() => open({ type: 'focus', domain: e.domain, only: e.id })}>
          <RotateCcw size={13} aria-hidden="true" /> Revise
        </Button>
      )}
    </li>
  );
}

function RevisionList({ day, empty }: { day: SubjectToday; empty?: string }) {
  if (!day.todo.length && !day.done.length) return empty ? <p className="py-2 text-sm text-ink-muted">{empty}</p> : null;
  return (
    <>
      <ul className="divide-y divide-line/60">
        {day.done.map((e) => (
          <RevisionRow key={e.id} e={e} done />
        ))}
        {day.todo.map((e) => (
          <RevisionRow key={e.id} e={e} />
        ))}
      </ul>
      {day.waiting.length > 0 && <p className="pb-1 text-xs text-ink-muted">{day.waiting.length} more can wait for another day.</p>}
    </>
  );
}

/** One part of the day, with the most time it should take. */
function Part({ n, title, minutes, children }: { n: number; title: string; minutes?: number; children: ReactNode }) {
  return (
    <li className="min-w-0">
      <h3 className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
        <span className="num text-ink-muted">{n}</span>
        {title}
        {minutes !== undefined && <span className="num text-xs font-normal text-ink-muted">up to {fmtMin(minutes)}</span>}
      </h3>
      <div className="mt-1">{children}</div>
    </li>
  );
}

/** One thing to do. */
function Then({ done, title, detail, action }: { done: boolean; title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-2.5 py-2">
      <Dot done={done} />
      <div className="min-w-0 flex-[1_1_160px]">
        <p className={cn('break-words text-sm', done && 'text-ink-soft')}>{title}</p>
        {detail && <p className="text-xs text-ink-muted">{detail}</p>}
      </div>
      {!done && action}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="py-1 text-xs text-ink-muted">{children}</p>;

/** Something planned for today in Week Plan. */
function PlannedRow({ v }: { v: GoalView }) {
  const { open } = useUI();
  const openTab = useOpenTab();
  const openQuestions = useOpenQuestions();
  const go = () => (v.lesson ? openTab('hld', 'course') : v.question ? openQuestions(v.question.domain, v.question.id) : open({ type: 'item', itemId: v.goal.itemId }));
  return (
    <Then
      done={v.status === 'done'}
      title={v.title}
      detail={v.lesson ? `Lecture: ${WATCH_MIN} min watching, ${NOTES_MIN} min notes` : 'From your week plan'}
      action={
        <Button size="sm" variant="secondary" aria-label={`Open ${v.title}`} onClick={go}>
          Open <ArrowRight size={13} aria-hidden="true" />
        </Button>
      }
    />
  );
}

/** The concepts picked for this week, for the time left on a System Design day. */
function ConceptsThisWeek() {
  const { state, today } = useStore();
  const list = conceptsOfWeek(state, today, today);
  if (!list.length) return <Note>Answer a question you wrote down, 15 min each and 2 at most.</Note>;
  return (
    <>
      {list.map((v) => (
        <PlannedRow key={v.goal.id} v={v} />
      ))}
      <Note>New concepts for this week: 15 min each, 2 at most today.</Note>
    </>
  );
}

/** Friday: what the week left open. DSA can be done today; a lecture goes to the next System Design day. */
function Unfinished() {
  const { state, act, today } = useStore();
  const list = unfinishedThisWeek(state, today);
  if (!list.length) return <Note>Nothing is left over from this week.</Note>;
  return (
    <ul className="divide-y divide-line/60">
      {list.map((v) => {
        const to = v.lesson && isDesignDay(today) ? lessonDays(state, v.goal.itemId, lectureDay(today), 1)[0] : today;
        const when = to === today ? 'today' : `${shortWeekday(to)} ${formatDay(to)}`;
        return (
          <li key={v.goal.id} className="flex flex-wrap items-center gap-2.5 py-2">
            <div className="min-w-0 flex-[1_1_160px]">
              <p className="break-words text-sm">{v.title}</p>
              <p className="text-xs text-ink-muted">Planned for {shortWeekday(v.goal.start)}</p>
            </div>
            <Button size="sm" variant="secondary" aria-label={`Move ${v.title} to ${when}`} onClick={() => act((s, ctx) => moveGoal(s, v.goal.id, 'day', to, ctx), { success: `Moved to ${when}` })}>
              Move to {when}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** Friday: up to three new concepts for next week, from the questions written down. */
function PickConcepts() {
  const { state, act, today } = useStore();
  const [all, setAll] = useState(false);
  const picked = conceptsNextWeek(state, today);
  const list = conceptsToPick(state, today);
  if (!picked.length && !list.length) return null;
  const full = picked.length >= CONCEPTS_A_WEEK;
  return (
    <div className="mt-2">
      <p className="st-label">
        New concepts for next week · {picked.length} of {CONCEPTS_A_WEEK}
      </p>
      <ul className="divide-y divide-line/60">
        {picked.map((v) => (
          <li key={v.goal.id} className="flex items-start gap-2.5 py-2">
            <p className="min-w-0 flex-1 break-words text-sm">{v.title}</p>
            <Button size="sm" variant="ghost" aria-label={`Take out ${v.title}`} onClick={() => act((s) => removeGoal(s, v.goal.id), { success: 'Taken out of next week' })}>
              Take out
            </Button>
          </li>
        ))}
        {!full &&
          (all ? list : list.slice(0, 4)).map((q) => (
            <li key={q.id} className="flex items-start gap-2.5 py-2">
              <p className="min-w-0 flex-1 break-words text-sm text-ink-soft">{q.text}</p>
              <Button size="sm" variant="secondary" aria-label={`Pick ${q.text}`} onClick={() => act((s, ctx) => pickConcept(s, q.id, ctx), { success: 'Picked for next week' })}>
                Pick
              </Button>
            </li>
          ))}
      </ul>
      {!full && list.length > 4 && (
        <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </Button>
      )}
      <Note>Skip what a later lecture covers. The rest can stay where it is.</Note>
    </div>
  );
}

/** The study day in order: revise one subject, learn the other, then the time left. */
export function TodayStudy() {
  const { state, today } = useStore();
  const { navigate } = useUI();
  const openTab = useOpenTab();
  const kind = studyDay(today);
  const dsa = useMemo(() => revisionToday(state, today, 'dsa'), [state, today]);
  const hld = useMemo(() => revisionToday(state, today, 'hld'), [state, today]);
  const goals = useMemo(() => evaluateGoals(state, today).filter((v) => (v.domain === 'dsa' || v.domain === 'hld') && v.goal.period === 'day' && v.goal.start === today), [state, today]);
  const course = useMemo(() => coursePlanView(state, today), [state, today]);

  if (kind === 'weekend')
    return (
      <Panel title="Today">
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Coffee size={16} className="shrink-0 text-jade" aria-hidden="true" /> It’s the weekend, so nothing is planned. Your revisions are here on Monday.
        </p>
      </Panel>
    );

  const catchUp = mustCatchUp(state, today);
  const learnedToday = state.items.some((i) => i.domain === 'dsa' && isLearned(i) && i.review.firstStudiedAt === today);
  const dsaMin = state.sessions.reduce((n, s) => (s.domain === 'dsa' && s.date === today ? n + s.durationMin : n), 0);
  const sessions = sessionsToday(state, today);
  const work = isDesignDay(today) && kind !== 'mocks' ? designDayWork(state, today) : undefined;
  const planned = goals.map((v) => <PlannedRow key={v.goal.id} v={v} />);
  const openCourse = (
    <Button size="sm" variant="secondary" onClick={() => openTab('hld', 'course')}>
      Open <ArrowRight size={13} aria-hidden="true" />
    </Button>
  );
  const design = work && (
    <Then
      done={work.done}
      title={work.kind === 'mock' ? 'Mock interview' : work.kind === 'again' ? `Design it again: ${work.design.title}` : `Design: ${work.design.title}`}
      detail={work.kind === 'mock' ? 'Ideally with another person, then score it' : `Blank page first, then ${work.kind === 'again' ? 'check what you missed' : 'score it'}. Asked at ${work.design.seenAt}`}
      action={openCourse}
    />
  );

  return (
    <Panel title={`Today · ${STUDY_DAY_LABEL[kind]}`}>
      {catchUp && <p className="mb-4 rounded-lg border border-ember/40 bg-ember/[0.07] px-3 py-2.5 text-sm">{work ? 'Several revisions are waiting. Do those first, then only the design.' : 'Several revisions are waiting. Do just the revisions today and leave new learning for another day.'}</p>}
      <ol className="grid gap-x-6 gap-y-5 xl:grid-cols-3">
        {kind === 'dsa' && (
          <>
            <Part n={1} title="Revise System Design" minutes={TIME_BOX.hldRevision}>
              <RevisionList day={hld} empty="Nothing to revise." />
              <Note>Met a new concept? Write it down as a question and carry on.</Note>
            </Part>
            <Part n={2} title={catchUp ? 'Revise DSA' : 'Learn DSA'} minutes={TIME_BOX.learnDsa}>
              <RevisionList day={dsa} />
              {planned}
              {!catchUp && !goals.some((v) => v.domain === 'dsa') && (
                <Then
                  done={learnedToday}
                  title={dsaFocus(today)}
                  action={
                    <Button size="sm" variant="secondary" onClick={() => navigate('dsa')}>
                      Pick one <ArrowRight size={13} aria-hidden="true" />
                    </Button>
                  }
                />
              )}
              {dsaMin >= TIME_BOX.learnDsa ? (
                <p className="py-1 text-xs text-ember-soft">{fmtMin(dsaMin)} of DSA logged today. Stop here and finish it on Friday.</p>
              ) : (
                <Note>
                  {dsaMin > 0 && `${fmtMin(dsaMin)} logged today. `}
                  {PROBLEM_LIMIT}
                </Note>
              )}
            </Part>
            <Part n={3} title="Spare time" minutes={30}>
              <Note>Only for DSA that ran over. Still not solved? Leave it for Friday.</Note>
            </Part>
          </>
        )}
        {kind === 'hld' && (
          <>
            <Part n={1} title="Revise DSA" minutes={TIME_BOX.dsaRevision}>
              <RevisionList day={dsa} empty="Nothing to revise." />
              <Note>Solve each one again from an empty editor.</Note>
            </Part>
            <Part n={2} title="Learn System Design" minutes={TIME_BOX.learnHld}>
              {catchUp && !planned.length && <Note>Leave the lecture for another day.</Note>}
              {planned}
              {!catchUp &&
                !goals.some((v) => v.lesson) &&
                (course.current ? (
                  <Then done={sessions >= SESSIONS_A_DAY} title={course.current.title} detail={`${SESSIONS_A_DAY} sessions, each ${WATCH_MIN} min watching and ${NOTES_MIN} min notes`} action={openCourse} />
                ) : (
                  <Then done={false} title="Every lecture is done" detail="Revise and practise designs from here" />
                ))}
              <Note>{sessions > 0 ? `${sessions} of ${SESSIONS_A_DAY} sessions done today. ` : ''}Go one level deep. Write down anything further as a question.</Note>
            </Part>
            <Part n={3} title="Last part of the day" minutes={40}>
              <RevisionList day={hld} />
              <ConceptsThisWeek />
            </Part>
          </>
        )}
        {kind === 'timed' && (
          <>
            <Part n={1} title="DSA with a timer" minutes={TIME_BOX.timedDsa}>
              <RevisionList day={dsa} empty="Nothing is due. Solve any older problem with a timer." />
            </Part>
            <Part n={2} title="Design a system" minutes={TIME_BOX.design}>
              {design}
              <RevisionList day={hld} />
            </Part>
            <Part n={3} title="Finish the week" minutes={TIME_BOX.finishUp}>
              {planned}
              <Unfinished />
              <PickConcepts />
            </Part>
          </>
        )}
        {(kind === 'catch-up' || kind === 'mocks') && (
          <>
            <Part n={1} title="Revise DSA">
              <RevisionList day={dsa} empty="Nothing to revise." />
            </Part>
            <Part n={2} title="Revise System Design">
              <RevisionList day={hld} empty="Nothing to revise." />
            </Part>
            <Part n={3} title={kind === 'mocks' ? 'Mocks' : 'Finish what is open'}>
              {design}
              {planned}
              {kind === 'mocks' ? (
                <Then done={false} title="A mock interview, nothing new" action={openCourse} />
              ) : (
                <>
                  <Unfinished />
                  {!isDesignDay(today) && <Then done={false} title="Lectures you left unclear, and a mock on Friday" action={openCourse} />}
                  {isDesignDay(today) && <PickConcepts />}
                </>
              )}
            </Part>
          </>
        )}
      </ol>
    </Panel>
  );
}

const TONE = { success: 'text-jade', partial: 'text-ember-soft', fail: 'text-rose' } as const;

const ago = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

/** When each topic was last revised and how it went, longest ago first. */
export function FreshnessPanel({ domain }: { domain?: Domain }) {
  const { state, today } = useStore();
  const [all, setAll] = useState(false);
  const rows = useMemo(() => topicFreshness(state, domain), [state, domain]);
  if (!rows.length) return null;
  return (
    <Panel title="How fresh each topic is" className="md:col-span-2">
      <p className="mb-2 text-sm text-ink-muted">
        {domain === 'lld' ? 'Longest untouched first.' : 'Longest untouched first. On days with room, the Today list brings the top ones back.'}
      </p>
      <ul className="divide-y divide-line/60">
        {(all ? rows : rows.slice(0, 8)).map((r) => (
          <li key={r.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-sm">
            <span className="min-w-0 flex-[1_1_200px]">
              {r.name} {!domain && <span className="text-xs text-ink-muted">· {DOMAIN_META[r.domain].short}</span>}
            </span>
            <span className="text-xs text-ink-muted">
              {r.revised ? (
                <>
                  Revised {ago(diffDays(r.revised.on, today))}, <span className={TONE[r.revised.quality]}>{RECALL_WORD[r.revised.quality]}</span>
                </>
              ) : r.last ? (
                `Studied ${ago(diffDays(r.last, today))}, not revised yet`
              ) : (
                'Not revised yet'
              )}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > 8 && (
        <Button size="sm" variant="ghost" className="mt-2" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </Button>
      )}
    </Panel>
  );
}
