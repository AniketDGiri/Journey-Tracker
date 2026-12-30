import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Eye, ExternalLink, NotebookPen, ParkingMeter, SkipForward, Sparkles, Timer } from 'lucide-react';
import type { DayKey, Domain, RecallQuality, ReviewState } from '../../domain/types';
import { DOMAIN_META, KIND_LABELS } from '../../domain/catalog';
import { useStore } from '../../store/AppStore';
import { useUI } from '../../store/ui';
import { editItem, logProgress, planRevisions, reviewItem, rescheduleItem } from '../../engine/actions';
import { daysOverdue, nextInterval } from '../../engine/revision';
import { ladderOf } from '../../engine/ladders';
import { lectureQuestions } from '../../engine/lectureQuestions';
import { revisionToday } from '../../engine/retention';
import { askWithLecture, planQuestionRevisions, questionReview, reviseQuestion, setQuestionConfidence } from '../../engine/questions';
import { RECALL_HINT, RECALL_LABEL, SESSION_STEPS, ladderProgress, ladderStep, revisionDay, revisionPrompts } from '../../domain/revisionStrategy';
import { addDays, diffDays, formatDay, shortWeekday } from '../../lib/date';
import { cn } from '../../lib/cn';
import { Bar, Button, Confidence, Empty, Modal, Segmented } from '../ui';
import { DiffBadge, DomainTag } from '../bits';
import { ParkForm, questionsPlace } from '../revision';
import { nextStudyDay } from '../../engine/revisionCaps';
import { followsLadder } from '../../engine/revisionCalendar';

/**
 * A revision session, one card at a time, in four steps: brain dump with notes closed, find the
 * gaps against your notes, explain it without notes, apply it. Then grade the recall honestly
 * (good climbs the ladder, partial repeats the gap, poor comes back tomorrow) and plan the next one.
 * Anything worth exploring goes to the Parking Lot (that section's questions), not down a
 * rabbit hole. The queue is frozen when the session opens so grading doesn't reshuffle it.
 */
export function FocusSheet({ domain: d0, only }: { domain?: Domain; only?: string }) {
  const { state, act, derived, today } = useStore();
  const { close } = useUI();
  const [filter, setFilter] = useState<Domain | 'all'>(only ? 'all' : (d0 ?? 'all'));
  const plan = useMemo(
    () => {
      if (only) return { now: [only], waiting: [] };
      // DSA and System Design by the day's limits, with what Keep fresh adds; Low-Level Design has no limit.
      const days = (['dsa', 'hld'] as const).map((d) => revisionToday(state, today, d));
      const lld = [...[...derived.queues.overdue, ...derived.queues.today].map((i) => i), ...[...derived.questionQueues.overdue, ...derived.questionQueues.today].map((e) => e.q)].filter((e) => e.domain === 'lld');
      return { now: [...days.flatMap((d) => d.todo), ...lld].map((e) => e.id), waiting: days.flatMap((d) => d.waiting).map((e) => e.id) };
    },
    // Freeze on open only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [more, setMore] = useState(false);
  const initial = useMemo(() => (more ? [...plan.now, ...plan.waiting] : plan.now), [plan, more]);
  const queue = useMemo(
    () => initial.filter((id) => filter === 'all' || (state.items.find((i) => i.id === id) ?? state.questions?.find((x) => x.id === id))?.domain === filter),
    [initial, filter, state.items, state.questions],
  );
  const [done, setDone] = useState<Record<string, RecallQuality | 'skipped'>>({});
  const [xp, setXp] = useState(0);

  const waiting = more ? 0 : plan.waiting.filter((id) => filter === 'all' || (state.items.find((i) => i.id === id) ?? state.questions?.find((x) => x.id === id))?.domain === filter).length;
  const keepGoing = waiting > 0 && (
    <Button variant="secondary" onClick={() => setMore(true)}>
      Keep going, {waiting} more waiting
    </Button>
  );

  const remaining = queue.filter((id) => !done[id]);
  const currentId = remaining[0];
  const completed = queue.length - remaining.length;
  const tally = Object.values(done).reduce<Record<string, number>>((m, q) => ({ ...m, [q]: (m[q] ?? 0) + 1 }), {});
  const planned = state.settings.revisionMode !== 'auto';

  return (
    <Modal open onClose={close} title="Revision session" wide>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Filter domain"
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[{ value: 'all', label: 'All' }, ...(['dsa', 'hld', 'lld'] as Domain[]).map((d) => ({ value: d, label: DOMAIN_META[d].short }))]}
          />
          <span className="num ml-auto text-xs text-ink-muted">
            {completed} / {queue.length}
          </span>
        </div>
        <Bar value={queue.length ? completed / queue.length : 0} tone="arc" label="Revision progress" />

        {queue.length === 0 ? (
          <Empty icon={<Sparkles size={22} />} title="Nothing due">
            {waiting ? 'You’ve done today’s revisions.' : 'You’re all caught up.'}
            {keepGoing && <span className="mt-3 block">{keepGoing}</span>}
          </Empty>
        ) : !currentId ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <Sparkles size={28} className="text-violet-soft" aria-hidden="true" />
            <p className="text-lg font-semibold">Revision complete</p>
            <p className="text-sm text-ink-muted">
              {tally.success ?? 0} good · {tally.partial ?? 0} partial · {tally.fail ?? 0} poor
              {tally.skipped ? ` · ${tally.skipped} skipped` : ''}
            </p>
            {state.settings.gamification && xp > 0 && <p className="num text-sm text-violet-soft">+{xp} XP</p>}
            <p className="max-w-sm text-xs text-ink-muted">Forgetting isn’t failure: the system caught it, and it comes back sooner. Explore what you parked in a separate session.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={close}>
                Done
              </Button>
              {keepGoing}
            </div>
          </div>
        ) : (
          <RevisionCard
            key={currentId}
            id={currentId}
            planned={planned}
            onXp={(n) => setXp((x) => x + n)}
            onDone={(q) => setDone((d) => ({ ...d, [currentId]: q }))}
            today={today}
            act={act}
          />
        )}
      </div>
    </Modal>
  );
}

type Act = ReturnType<typeof useStore>['act'];

function useElapsed() {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - start) / 1000));
  return { seconds: s, label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
}

/** DSA and System Design (domain/retention) never start over. */
const GENTLE_RECALL_HINT: Record<RecallQuality, string> = {
  success: 'Moves on to its next date',
  partial: 'Some gaps: repeat the same gap',
  fail: 'Go through it again, repeat in 3 days',
};

function RevisionCard({ id, planned: plannedMode, onXp, onDone, today, act }: { id: string; planned: boolean; onXp: (n: number) => void; onDone: (q: RecallQuality | 'skipped') => void; today: DayKey; act: Act }) {
  const { state } = useStore();
  const item = state.items.find((i) => i.id === id);
  const question = item ? undefined : state.questions?.find((x) => x.id === id);
  const domain = (item?.domain ?? question?.domain ?? 'dsa') as Domain;
  const title = item?.title ?? question?.text ?? '';
  const topic = state.topics.find((t) => t.id === (item?.topicId ?? question?.topicId));
  const review: ReviewState = item?.review ?? questionReview(state, id);
  const ladder = ladderOf(state, id);
  const { intervals, gentle } = ladder;
  // A lecture is revised with its answered questions.
  const lectureQs = item?.domain === 'hld' ? lectureQuestions(state, id).filter((q) => q.answeredAt) : [];
  const [asked, setAsked] = useState<Record<string, boolean>>({});
  // Which revision this is, fixed when the card opens (grading moves the ladder on).
  const [n] = useState(() => ladderProgress(review.history, gentle).level + 1);
  // Past its dates, or never dated: Keep fresh brought it back.
  const [fresh] = useState(() => gentle && (n > intervals.length || !review.nextReviewAt));
  const step = ladderStep(n);
  const prompts = revisionPrompts(domain, item ? item.kind : 'question');
  const hint = gentle ? GENTLE_RECALL_HINT : RECALL_HINT;
  const elapsed = useElapsed();
  // Ladder-scheduled topics (completed after the cut-over) get their next date by themselves.
  const [planned] = useState(() => plannedMode && !gentle && !followsLadder(state, review, item ? item.review.firstStudiedAt : question?.answeredAt));

  const [stepIx, setStepIx] = useState(0);
  const [dump, setDump] = useState('');
  const [gaps, setGaps] = useState('');
  const [gapsSaved, setGapsSaved] = useState(false);
  const [confidence, setConfidence] = useState(item?.confidence ?? (question ? (questionReview(state, id).confidence ?? 0) : 0));
  const [graded, setGraded] = useState<{ quality: RecallQuality; interval: number }>();

  const late = review.nextReviewAt && review.nextReviewAt < today ? diffDays(review.nextReviewAt, today) : item ? daysOverdue(item, today) : 0;

  const grade = (q: RecallQuality) => {
    const { interval } = nextInterval(review.stage < 0 ? 0 : review.stage, q, ladder);
    const fb = act(
      (s, ctx) => {
        let next = item ? reviewItem(s, id, q, ctx) : reviseQuestion(s, id, q, ctx);
        for (const [qid, ok] of Object.entries(asked)) next = askWithLecture(next, qid, ok, ctx);
        if (confidence && item && confidence !== item.confidence) next = logProgress(next, id, { confidence }, ctx);
        if (confidence && question) next = setQuestionConfidence(next, id, confidence, ctx);
        return next;
      },
      { silent: true },
    );
    if (fb) {
      onXp(fb.xp);
      setGraded({ quality: q, interval });
    }
  };
  const planNext = (date: DayKey) => {
    if (act((s, ctx) => (item ? planRevisions(s, [id], date, ctx) : planQuestionRevisions(s, [id], date, ctx)), { success: `Next revision: ${formatDay(date, today)}` })) onDone(graded!.quality);
  };
  const postponeTo = nextStudyDay(today, domain);
  const postpone = () => {
    if (act((s, ctx) => (item ? rescheduleItem(s, id, postponeTo, ctx) : planQuestionRevisions(s, [id], postponeTo, ctx)), { silent: true })) onDone('skipped');
  };
  const saveGaps = () => {
    if (!item || !gaps.trim()) return;
    const stamp = `[${today}] Revision gaps: ${gaps.trim()}`;
    if (act((s, ctx) => editItem(s, id, { notes: item.notes ? `${item.notes}\n${stamp}` : stamp }, ctx), { success: 'Gaps added to your notes' })) setGapsSaved(true);
  };

  const cur = SESSION_STEPS[stepIx];
  const budget = SESSION_STEPS.reduce((m, s) => m + s.minutes, 0);

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-line-strong bg-surface-2/60 p-5" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <DomainTag domain={domain} />
        {topic && <span>{topic.name}</span>}
        <span aria-hidden="true">·</span>
        <span>{item ? KIND_LABELS[item.kind] : 'Question'}</span>
        <DiffBadge difficulty={item?.difficulty ?? question?.difficulty} />
        {late > 0 && <span className="text-ember-soft">{late}d overdue</span>}
        <span className={cn('num ml-auto flex items-center gap-1', elapsed.seconds > 15 * 60 ? 'text-ember-soft' : 'text-ink-muted')} title={`Aim for about ${budget}–15 minutes`}>
          <Timer size={12} aria-hidden="true" /> {elapsed.label} / ~{budget}–15 min
        </span>
      </div>
      <h3 className="text-xl font-semibold leading-snug">{title}</h3>

      {/* Where this revision sits on the ladder */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet/30 bg-violet/5 px-3 py-2 text-xs">
        <span className="font-medium text-violet-soft">
          {fresh ? 'Keep fresh' : `Revision ${n} · Day ${revisionDay(Math.min(n, intervals.length), intervals)}`} · {step.label}
        </span>
        <span className="text-ink-soft">{step.goal}</span>
        <span className="ml-auto rounded bg-surface-3 px-1.5 text-[10px] uppercase tracking-wider text-ink-muted">{step.kind}</span>
      </div>

      {graded ? (
        <NextRevision quality={graded.quality} hint={hint[graded.quality]} interval={graded.interval} planned={planned} today={today} ended={gentle} nextAt={(item ? item.review : questionReview(state, id)).nextReviewAt} onPlan={planNext} onLater={() => onDone(graded.quality)} />
      ) : (
        <>
          {/* The four steps */}
          <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label="Revision steps">
            {SESSION_STEPS.map((s, i) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => setStepIx(i)}
                  aria-current={i === stepIx ? 'step' : undefined}
                  className={cn(
                    'flex w-full flex-col rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                    i === stepIx ? 'border-violet/60 bg-violet/15 text-ink' : i < stepIx ? 'border-jade/40 text-ink-soft' : 'border-line text-ink-muted hover:text-ink',
                  )}
                >
                  <span className="font-medium">
                    {i + 1}. {s.title}
                  </span>
                  <span className="num text-[10px] opacity-70">{s.minutes} min</span>
                </button>
              </li>
            ))}
          </ol>

          <section className="flex flex-col gap-3" aria-label={cur.title}>
            <p className="text-sm text-ink-soft">{cur.hint}</p>
            {cur.key === 'dump' && (
              <textarea
                value={dump}
                onChange={(e) => setDump(e.target.value)}
                rows={5}
                autoFocus
                placeholder={item?.kind === 'problem' ? 'Pattern, approach, edge cases, complexity…' : 'What it is, why it exists, how it works, trade-offs…'}
                aria-label="Brain dump"
                className="st-input min-h-28 text-sm"
              />
            )}
            {cur.key === 'gaps' && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-line bg-void/40 p-3">
                  <p className="st-label mb-1.5 flex items-center gap-1">
                    <Eye size={11} aria-hidden="true" /> {item ? 'Your notes' : 'Concepts behind it'}
                  </p>
                  {item ? (
                    <>
                      {item.notes ? <pre className="max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[12px] text-ink-soft">{item.notes}</pre> : <p className="text-sm text-ink-muted">No notes yet. Add some after this revision.</p>}
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-violet-soft hover:underline">
                          Open problem <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      )}
                    </>
                  ) : question?.concepts.length ? (
                    <ul className="flex flex-wrap gap-2">
                      {question.concepts.map((c) => (
                        <li key={c.id} className="rounded-full border border-line-strong px-2.5 py-1 text-xs text-ink-soft">
                          {c.name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-ink-muted">No concepts listed for this question.</p>
                  )}
                  {question?.source && <p className="mt-2 text-xs text-ink-muted">Came up in: {question.source}</p>}
                </div>
                <div className="flex flex-col gap-2">
                  {dump.trim() && (
                    <div className="rounded-lg border border-line p-3">
                      <p className="st-label mb-1">What you recalled</p>
                      <p className="whitespace-pre-wrap text-xs text-ink-soft">{dump}</p>
                    </div>
                  )}
                  <textarea
                    value={gaps}
                    onChange={(e) => {
                      setGaps(e.target.value);
                      setGapsSaved(false);
                    }}
                    rows={3}
                    placeholder="What you missed or got half right, e.g. rebalancing: forgotten"
                    aria-label="Gaps you found"
                    className="st-input text-sm"
                  />
                  {item && (
                    <Button size="xs" variant="secondary" className="self-start" disabled={!gaps.trim() || gapsSaved} onClick={saveGaps}>
                      <NotebookPen size={12} aria-hidden="true" /> {gapsSaved ? 'Added to notes' : 'Add gaps to my notes'}
                    </Button>
                  )}
                </div>
              </div>
            )}
            {(cur.key === 'explain' || cur.key === 'apply') && (
              <ul className="flex flex-col gap-1.5 rounded-lg border border-line bg-void/30 p-3 text-sm">
                {prompts[cur.key].map((p) => (
                  <li key={p} className="flex gap-2 text-ink-soft">
                    <span className="text-arc-soft" aria-hidden="true">
                      ›
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-between">
              <Button size="sm" variant="ghost" disabled={stepIx === 0} onClick={() => setStepIx((i) => i - 1)}>
                <ArrowLeft size={13} aria-hidden="true" /> Back
              </Button>
              {stepIx < SESSION_STEPS.length - 1 && (
                <Button size="sm" variant="secondary" onClick={() => setStepIx((i) => i + 1)}>
                  Next: {SESSION_STEPS[stepIx + 1].title} <ArrowRight size={13} aria-hidden="true" />
                </Button>
              )}
            </div>
          </section>

          {lectureQs.length > 0 && (
            <div className="rounded-lg border border-line p-3">
              <p className="text-sm font-medium">Its questions</p>
              <p className="mb-1 text-xs text-ink-muted">Answer each without notes. One you miss comes back alone in 3 days.</p>
              <ul className="divide-y divide-line/60">
                {lectureQs.map((q) => (
                  <li key={q.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-[1_1_200px] break-words text-sm">{q.text}</span>
                    <span role="group" aria-label={`How “${q.text}” went`} className="ml-auto flex gap-1">
                      {([true, false] as const).map((ok) => (
                        <Button key={String(ok)} size="sm" variant={asked[q.id] === ok ? 'primary' : 'secondary'} aria-pressed={asked[q.id] === ok} onClick={() => setAsked(({ [q.id]: was, ...rest }) => (was === ok ? rest : { ...rest, [q.id]: ok }))}>
                          {ok ? 'Remembered' : 'Missed'}
                        </Button>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Parking lot */}
          <div className="rounded-lg border border-dashed border-line-strong p-3">
            <p className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <ParkingMeter size={13} className="text-arc-soft" aria-hidden="true" />
              <span className="font-medium text-ink">Parking lot.</span>
              <span>
                Met a new concept? If you can’t finish this revision without it, spend 5 minutes at most. Otherwise park it in {questionsPlace(domain)} and carry on.{domain === 'hld' && ' On Friday you pick up to 3 for next week.'}
              </span>
            </p>
            <ParkForm domain={domain} topicId={item?.topicId ?? question?.topicId} from={title} />
          </div>

          {/* Grade */}
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="st-label">How sure are you now?</span>
              <Confidence value={confidence} onChange={setConfidence} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['fail', 'partial', 'success'] as RecallQuality[]).map((q) => (
                <Button key={q} variant={q === 'success' ? 'primary' : 'secondary'} className="h-auto flex-col gap-0.5 py-2.5" onClick={() => grade(q)}>
                  <span>{RECALL_LABEL[q]}</span>
                  <span className="text-[10px] font-normal opacity-70">{hint[q]}</span>
                </Button>
              ))}
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" size="sm" onClick={postpone}>
                Postpone to {shortWeekday(postponeTo)} {formatDay(postponeTo)}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onDone('skipped')}>
                <SkipForward size={13} aria-hidden="true" /> Skip for now
              </Button>
            </div>
          </div>
        </>
      )}
    </article>
  );
}

/** After grading: when the next revision should be, by the ladder. Planned mode lets you put it on the plan in one click. */
function NextRevision({ quality, hint, interval, planned, today, ended, nextAt, onPlan, onLater }: { quality: RecallQuality; hint: string; interval: number; planned: boolean; today: DayKey; ended: boolean; nextAt?: DayKey; onPlan: (d: DayKey) => void; onLater: () => void }) {
  const suggested = addDays(today, interval);
  const [other, setOther] = useState('');
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-void/30 p-4">
      <p className="text-sm">
        Logged as <span className={cn('font-semibold', quality === 'success' ? 'text-jade' : quality === 'partial' ? 'text-ember-soft' : 'text-rose')}>{RECALL_LABEL[quality]}</span>. {hint}.
      </p>
      {planned ? (
        <>
          <p className="text-xs text-ink-muted">
            By the ladder, the next revision is {interval === 1 ? 'tomorrow' : `in ${interval} days`}.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={() => onPlan(suggested)}>
              <CalendarDays size={13} aria-hidden="true" /> Plan for {shortWeekday(suggested)} {formatDay(suggested)}
            </Button>
            <input type="date" min={today} value={other} onChange={(e) => setOther(e.target.value)} aria-label="Another day" className="st-input num h-8 w-40 py-1 text-xs" />
            <Button size="sm" variant="secondary" disabled={!other} onClick={() => onPlan(other)}>
              Plan
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={onLater}>
              I’ll plan it later <ArrowRight size={13} aria-hidden="true" />
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-ink-muted">Next revision: {nextAt ? formatDay(nextAt, today) : ended ? 'no fixed date. It’s in Keep fresh and comes back when a day has room' : formatDay(suggested, today)}.</p>
          <Button size="sm" variant="primary" className="ml-auto" onClick={onLater}>
            Next <ArrowRight size={13} aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
