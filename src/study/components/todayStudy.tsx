import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Coffee, RotateCcw } from 'lucide-react';
import type { Domain } from '../domain/types';
import { DOMAIN_META } from '../domain/catalog';
import { NOTES_MIN, WATCH_MIN } from '../domain/coursePlan';
import { dsaFocus, isDesignDay, studyDay } from '../domain/retention';
import { RECALL_WORD } from '../domain/revisionStrategy';
import { coursePlanView, lessonProgress } from '../engine/coursePlan';
import { designDayWork } from '../engine/designDay';
import { evaluateGoals } from '../engine/plan';
import { mustCatchUp, revisionToday, topicFreshness, type SubjectToday, type TodayRevision } from '../engine/retention';
import { isLearned } from '../engine/revision';
import { cn } from '../lib/cn';
import { diffDays, formatDayInline } from '../lib/date';
import { useOpenTab } from '../lib/workspaceTab';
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

function Subject({ name, day, children }: { name: string; day: SubjectToday; children?: ReactNode }) {
  return (
    <section>
      <h3 className="text-base font-semibold">{name}</h3>
      <p className="st-label mt-3">Revise first</p>
      {day.todo.length + day.done.length > 0 ? (
        <ul className="divide-y divide-line/60">
          {day.done.map((e) => (
            <RevisionRow key={e.id} e={e} done />
          ))}
          {day.todo.map((e) => (
            <RevisionRow key={e.id} e={e} />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-ink-muted">Nothing to revise.</p>
      )}
      {day.waiting.length > 0 && <p className="pb-1 text-xs text-ink-muted">{day.waiting.length} more can wait for another day.</p>}
      {children && (
        <>
          <p className="st-label mt-2">Then</p>
          {children}
        </>
      )}
    </section>
  );
}

/** One thing to do after the revisions. */
function Then({ done, title, detail, action }: { done: boolean; title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-2.5 py-2">
      <Dot done={done} />
      <div className="min-w-0 flex-[1_1_160px]">
        <p className={cn('text-sm', done && 'text-ink-soft')}>{title}</p>
        {detail && <p className="text-xs text-ink-muted">{detail}</p>}
      </div>
      {!done && action}
    </div>
  );
}

/** The study day: what to revise in DSA and System Design, then what is new. */
export function TodayStudy() {
  const { state, today } = useStore();
  const { open, navigate } = useUI();
  const openTab = useOpenTab();
  const kind = studyDay(today);
  const dsa = useMemo(() => revisionToday(state, today, 'dsa'), [state, today]);
  const hld = useMemo(() => revisionToday(state, today, 'hld'), [state, today]);
  const goals = useMemo(() => evaluateGoals(state, today).filter((v) => v.item?.domain === 'dsa' && !v.lesson && v.goal.period === 'day' && v.goal.start === today), [state, today]);
  const course = useMemo(() => coursePlanView(state, today), [state, today]);

  if (kind === 'weekend')
    return (
      <Panel title="Today">
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Coffee size={16} className="shrink-0 text-jade" aria-hidden="true" /> It’s the weekend, so nothing is planned. Your revisions are here on Monday.
        </p>
      </Panel>
    );

  const catchUp = mustCatchUp([dsa, hld]);
  const learnedToday = state.items.some((i) => i.domain === 'dsa' && isLearned(i) && i.review.firstStudiedAt === today);
  const lesson = course.current && lessonProgress(state, course.current, today).today;
  const work = isDesignDay(today) && kind !== 'mocks' ? designDayWork(state, today) : undefined;
  const openCourse = (
    <Button size="sm" variant="secondary" onClick={() => openTab('hld', 'course')}>
      Open <ArrowRight size={13} aria-hidden="true" />
    </Button>
  );

  return (
    <Panel title="Today">
      {catchUp && <p className="mb-4 rounded-lg border border-ember/40 bg-ember/[0.07] px-3 py-2.5 text-sm">{work ? 'Several revisions are waiting. Do those first, then only the design.' : 'Several revisions are waiting. Do just the revisions today and leave new learning for tomorrow.'}</p>}
      <div className="grid gap-6 md:grid-cols-2">
        <Subject name={DOMAIN_META.dsa.label} day={dsa}>
          {catchUp ? undefined : kind === 'learn' && goals.length ? (
            goals.map((v) => (
              <Then
                key={v.goal.id}
                done={v.status === 'done'}
                title={v.title}
                detail="New, from your week plan"
                action={
                  <Button size="sm" variant="secondary" onClick={() => open({ type: 'item', itemId: v.goal.itemId })}>
                    Open <ArrowRight size={13} aria-hidden="true" />
                  </Button>
                }
              />
            ))
          ) : (
            <Then
              done={kind === 'learn' && learnedToday}
              title={dsaFocus(today)}
              action={
                kind === 'learn' && (
                  <Button size="sm" variant="secondary" onClick={() => navigate('dsa')}>
                    Pick one <ArrowRight size={13} aria-hidden="true" />
                  </Button>
                )
              }
            />
          )}
        </Subject>
        <Subject name={DOMAIN_META.hld.label} day={hld}>
          {work ? (
            <Then
              done={work.done}
              title={work.kind === 'mock' ? 'Mock interview' : work.kind === 'again' ? `Design it again: ${work.design.title}` : `Design: ${work.design.title}`}
              detail={work.kind === 'mock' ? 'No lecture today. Ideally with another person, then score it' : `No lecture today. Blank page first, then ${work.kind === 'again' ? 'check what you missed' : 'score it'}. Asked at ${work.design.seenAt}`}
              action={openCourse}
            />
          ) : catchUp ? undefined : kind === 'catch-up' ? (
            <Then done={false} title="Catch-up week: lectures you left unclear, and a mock on Friday" action={openCourse} />
          ) : kind === 'mocks' ? (
            <Then done={false} title="Revision and mocks: nothing new" action={openCourse} />
          ) : course.current && lesson ? (
            <Then done={lesson.watch > 0 && lesson.notes > 0} title={course.current.title} detail={`${WATCH_MIN} min watching, ${NOTES_MIN} min notes, questions as you go`} action={openCourse} />
          ) : (
            <Then done={false} title="Every lecture is done" detail="Revise and practise designs from here" />
          )}
        </Subject>
      </div>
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
