import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Compass, SquareParking, Search, Undo2 } from 'lucide-react';
import type { DayKey, Domain, RecallQuality, ReviewEntry } from '../domain/types';
import { DOMAIN_META } from '../domain/catalog';
import { hiddenTopicIds } from '../domain/tracks';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { planRevisions, updateSettings } from '../engine/actions';
import { isLearned } from '../engine/revision';
import { answeredQuestions, parkingLot, parkQuestion, planQuestionRevisions } from '../engine/questions';
import {
  LADDER_STEPS,
  RECALL_LABEL,
  REVISION_RULES,
  DAY_SPLIT,
  SESSION_STEPS,
  STRATEGY_INTERVALS,
  WEEKLY_CYCLE,
  ladderRows,
  revisionDay,
  usesStrategyLadder,
} from '../domain/revisionStrategy';
import { ALONE_LADDER, HELPED_LADDER, LECTURE_LADDER } from '../domain/retention';
import { ladderOf } from '../engine/ladders';
import { addDays, addMonths, endOfMonth, formatDay, monthYear, shortWeekday, startOfMonth, startOfWeek } from '../lib/date';
import { useFollowToday } from '../lib/followToday';
import { levelRevisions } from '../engine/revisionCaps';
import { nextRevisionOf, undoReview, type ReviewRef } from '../engine/undoReview';
import { autoRevisionSince, revisionsBetween, type RevisionEvent, type RevisionStatus } from '../engine/revisionCalendar';
import { cn } from '../lib/cn';
import { useOpenQuestions } from '../lib/workspaceTab';
import { Button, Panel, Segmented } from './ui';
import { DomainTag } from './bits';

const RECALL_TONE: Record<RecallQuality, string> = { success: 'text-jade', partial: 'text-ember-soft', fail: 'text-rose' };

/** Where a section's questions are. */
export const questionsPlace = (d: Domain) => (d === 'hld' ? 'HLD → Course' : `${DOMAIN_META[d].short} → Questions`);

// ── Parking Lot ──────────────────────────────────────────────────────────

/**
 * Park something you found while revising. It becomes a question in its section (the
 * Questions tab of DSA or LLD, the Course page of System Design), so the revision stays short and the curiosity isn't lost.
 */
export function ParkForm({ domain, topicId, from, className }: { domain?: Domain; topicId?: string; from?: string; className?: string }) {
  const { act } = useStore();
  const [text, setText] = useState('');
  const [pick, setPick] = useState<Domain>(domain ?? 'dsa');
  const [explore, setExplore] = useState(true);
  const [parked, setParked] = useState<string[]>([]);
  const target = domain ?? pick;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    const ok = act((s, ctx) => parkQuestion(s, { domain: target, topicId, text: t, from, explore }, ctx).state, {
      success: `Parked in ${questionsPlace(target)}`,
    });
    if (ok) {
      setParked((p) => [...p, t]);
      setText('');
    }
  };
  return (
    <form onSubmit={submit} className={cn('flex flex-col gap-2', className)} aria-label="Park a question">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Found something worth exploring? e.g. How does TIME_WAIT work?"
          aria-label="Question to park"
          className="st-input h-8 min-w-0 flex-[1_1_240px] text-sm"
        />
        {!domain && (
          <select value={pick} onChange={(e) => setPick(e.target.value as Domain)} aria-label="Section" className="st-input h-8 w-28 py-0 text-xs">
            {(['dsa', 'hld', 'lld'] as Domain[]).map((d) => (
              <option key={d} value={d}>
                {DOMAIN_META[d].short}
              </option>
            ))}
          </select>
        )}
        <Segmented
          label="When to explore"
          size="sm"
          value={explore ? 'explore' : 'later'}
          onChange={(v) => setExplore(v === 'explore')}
          options={[
            { value: 'explore', label: 'Explore' },
            { value: 'later', label: 'Later' },
          ]}
        />
        <Button type="submit" size="sm" variant="secondary" disabled={!text.trim()}>
          <SquareParking size={13} aria-hidden="true" /> Park
        </Button>
      </div>
      {parked.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Parked just now">
          {parked.map((p, i) => (
            <li key={i} className="flex items-center gap-1 rounded-full border border-arc-soft/40 px-2 py-0.5 text-[11px] text-arc-soft">
              <Check size={10} aria-hidden="true" /> {p}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Parked questions still to explore. */
export function ParkingLotPanel({ domain }: { domain?: Domain }) {
  const { state } = useStore();
  const openQuestions = useOpenQuestions();
  const list = parkingLot(state, domain);
  const explore = list.filter((q) => q.priority === 'high');
  const later = list.filter((q) => q.priority !== 'high');
  return (
    <Panel title={`Parking lot · ${list.length}`} className="md:col-span-2">
      <p className="mb-3 text-xs text-ink-muted">
        Revising and found something interesting? If you need it to understand the topic, look it up for at most 5 minutes. Otherwise park it here. It goes to
        {domain === 'hld' ? ' its lecture on the Course page' : domain ? ` the ${DOMAIN_META[domain].short} Questions tab` : ' that section’s questions'}.{domain !== 'dsa' && domain !== 'lld' && ' On Friday, the Today list lets you pick up to 3 System Design ones for next week.'}
      </p>
      <ParkForm domain={domain} />
      {list.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(
            [
              ['Explore', explore, 'text-arc-soft'],
              ['Later', later, 'text-ink-soft'],
            ] as const
          ).map(([label, qs, tone]) => (
            <div key={label}>
              <p className={cn('st-label mb-1', tone)}>
                {label} · {qs.length}
              </p>
              {qs.length === 0 ? (
                <p className="text-xs text-ink-faint">Nothing here.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line/60">
                  {qs.slice(0, 8).map((q) => (
                    <li key={q.id}>
                      <button type="button" onClick={() => openQuestions(q.domain, q.id)} className="flex w-full items-center gap-2 py-1.5 text-left hover:text-violet-soft">
                        <DomainTag domain={q.domain} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{q.text}</span>
                          {q.parkedFrom && q.parkedFrom !== 'Parking lot' && <span className="block truncate text-[11px] text-ink-muted">while revising {q.parkedFrom}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                  {qs.length > 8 && <li className="pt-1.5 text-[11px] text-ink-muted">+{qs.length - 8} more</li>}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

// ── Revision tracker ─────────────────────────────────────────────────────

interface TrackerRow {
  id: string;
  question: boolean;
  domain: Domain;
  title: string;
  topic?: string;
  learnedOn?: DayKey;
  next?: DayKey;
  history: ReviewEntry[];
  confidence: number;
  deepDives: number;
}

/**
 * Everything in revision, one row each: learned, next revision, last recall, confidence and the
 * deep dives parked while revising it. A row opens its Day 0 → Day 90 ladder.
 */
export function RevisionTracker({ domain }: { domain?: Domain }) {
  const { state, today } = useStore();
  const [show, setShow] = useState<'due' | 'all'>('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string>();
  const [limit, setLimit] = useState(15);

  const rows = useMemo<TrackerRow[]>(() => {
    const hidden = hiddenTopicIds(state);
    const topic = new Map(state.topics.map((t) => [t.id, t.name]));
    const dives = new Map<string, number>();
    for (const q of state.questions ?? []) if (q.parkedFrom) dives.set(q.parkedFrom, (dives.get(q.parkedFrom) ?? 0) + 1);
    const items: TrackerRow[] = state.items
      .filter((it) => isLearned(it) && !hidden.has(it.topicId) && (!domain || it.domain === domain))
      .map((it) => ({
        id: it.id,
        question: false,
        domain: it.domain,
        title: it.title,
        topic: topic.get(it.topicId),
        learnedOn: it.review.firstStudiedAt,
        next: it.review.nextReviewAt,
        history: it.review.history,
        confidence: it.confidence,
        deepDives: dives.get(it.title) ?? 0,
      }));
    const questions: TrackerRow[] = answeredQuestions(state, domain).map(({ q, review }) => ({
      id: q.id,
      question: true,
      domain: q.domain,
      title: q.text,
      topic: q.topicId ? topic.get(q.topicId) : undefined,
      learnedOn: q.answeredAt,
      next: review.nextReviewAt,
      history: review.history,
      confidence: review.confidence ?? 0,
      deepDives: dives.get(q.text) ?? 0,
    }));
    return [...items, ...questions].sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999') || (b.learnedOn ?? '').localeCompare(a.learnedOn ?? ''));
  }, [state, domain]);

  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => show === 'all' || (r.next && r.next <= today))
    .filter((r) => !q || r.title.toLowerCase().includes(q) || (r.topic ?? '').toLowerCase().includes(q));

  if (!rows.length) return null;
  return (
    <Panel title={`Revision tracker · ${rows.length}`} className="md:col-span-2">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          label="Show"
          size="sm"
          value={show}
          onChange={setShow}
          options={[
            { value: 'all', label: 'All' },
            { value: 'due', label: 'Due now' },
          ]}
        />
        <label className="relative ml-auto min-w-0 flex-[0_1_240px]">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search topic" aria-label="Search the revision tracker" className="st-input h-8 w-full pl-8 text-sm" />
        </label>
      </div>
      <div role="table" aria-label="Revision tracker" className="text-sm">
        <div role="row" className="hidden grid-cols-[minmax(0,1fr)_90px_120px_90px_90px_70px] gap-3 border-b border-line pb-2 md:grid">
          {['Topic', 'Learned', 'Next revision', 'Last recall', 'Confidence', 'Deep dives'].map((h) => (
            <span key={h} role="columnheader" className="st-label">
              {h}
            </span>
          ))}
        </div>
        {shown.slice(0, limit).map((r) => (
          <TrackerLine key={r.id} row={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? undefined : r.id)} />
        ))}
        {shown.length === 0 && <p className="py-6 text-center text-xs text-ink-muted">Nothing matches.</p>}
        {shown.length > limit && (
          <Button size="xs" variant="link" className="mt-2" onClick={() => setLimit((l) => l + 30)}>
            Show more ({shown.length - limit} left)
          </Button>
        )}
      </div>
    </Panel>
  );
}

function TrackerLine({ row: r, open, onToggle }: { row: TrackerRow; open: boolean; onToggle: () => void }) {
  const { state, today, act } = useStore();
  const { open: openSheet } = useUI();
  const openQuestions = useOpenQuestions();
  const last = r.history[r.history.length - 1];
  const ladder = ladderRows({ learnedOn: r.learnedOn, history: r.history, nextReviewAt: r.next, ...ladderOf(state, r.id), today });
  const nextRow = ladder.find((l) => l.next);
  const plan = (date: DayKey) =>
    act((s, ctx) => (r.question ? planQuestionRevisions(s, [r.id], date, ctx) : planRevisions(s, [r.id], date, ctx)), { success: `Revision planned for ${formatDay(date, today)}` });
  const suggested = nextRow?.date && nextRow.date > today ? nextRow.date : today;
  const done = ladder.filter((l) => l.done).length;
  return (
    <div role="row" className="border-b border-line/60 last:border-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="grid w-full grid-cols-2 gap-x-3 gap-y-1 py-2.5 text-left hover:bg-surface-2/40 md:grid-cols-[minmax(0,1fr)_90px_120px_90px_90px_70px] md:items-center">
        <span role="cell" className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-1">
          <ChevronDown size={13} className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
          <DomainTag domain={r.domain} />
          <span className="min-w-0">
            <span className="block truncate">{r.title}</span>
            <span className="block truncate text-[11px] text-ink-muted">
              {r.question ? 'Question' : r.topic}
              {r.question && r.topic ? ` · ${r.topic}` : ''} · {done}/{ladder.length} steps
            </span>
          </span>
        </span>
        <span role="cell" className="num text-xs text-ink-soft">
          <span className="md:hidden">Learned </span>
          {r.learnedOn ? formatDay(r.learnedOn, today) : '—'}
        </span>
        <span role="cell" className={cn('num text-xs', !r.next ? 'text-ink-faint' : r.next < today ? 'text-rose' : r.next === today ? 'text-violet-soft' : 'text-ink-soft')}>
          <span className="md:hidden">Next </span>
          {r.next ? formatDay(r.next, today) : r.domain === 'lld' ? 'Not planned' : 'Keep fresh'}
        </span>
        <span role="cell" className={cn('text-xs', last ? RECALL_TONE[last.quality] : 'text-ink-faint')}>
          <span className="text-ink-muted md:hidden">Last recall </span>
          {last ? RECALL_LABEL[last.quality] : '—'}
        </span>
        <span role="cell" className="num text-xs text-ink-soft">
          <span className="text-ink-muted md:hidden">Confidence </span>
          {r.confidence ? `${r.confidence}/5` : '—'}
        </span>
        <span role="cell" className="num text-xs text-ink-soft">
          <span className="text-ink-muted md:hidden">Deep dives </span>
          {r.deepDives || '—'}
        </span>
      </button>
      {open && (
        <div className="mb-3 rounded-lg border border-line bg-void/30 p-3">
          <p className="st-label mb-2">
            {r.title} · revision ladder {done}/{ladder.length}
          </p>
          <ol className="flex flex-col gap-1.5">
            {ladder.map((l) => (
              <li key={l.n} className={cn('flex items-start gap-2 text-xs', l.done ? 'text-ink-soft' : l.next ? 'text-ink' : 'text-ink-muted')}>
                <span
                  className={cn('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border', l.done ? 'border-jade/60 bg-jade/20 text-jade' : l.next ? 'border-violet-soft' : 'border-line-strong')}
                  aria-hidden="true"
                >
                  {l.done && <Check size={10} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="num font-medium">{l.date ? formatDay(l.date, today) : '—'}</span> · Day {l.day} · <span className="font-medium">{l.step.label}</span>
                  <span className="text-ink-muted"> — {l.step.goal}</span>
                </span>
                <span className={cn('shrink-0 rounded px-1.5 text-[10px] uppercase tracking-wider', l.step.kind === 'Application' ? 'bg-arc/10 text-arc-soft' : l.step.kind === 'Learn' ? 'bg-jade/10 text-jade' : 'bg-violet/10 text-violet-soft')}>
                  {l.done ? 'Done' : l.step.kind}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            {!r.next && (
              <Button size="xs" variant="primary" onClick={() => plan(suggested)}>
                <CalendarDays size={12} aria-hidden="true" /> Plan {nextRow?.step.label.toLowerCase() ?? 'revision'} for {formatDay(suggested, today)}
              </Button>
            )}
            <Button size="xs" variant="secondary" onClick={() => (r.question ? openQuestions(r.domain, r.id) : openSheet({ type: 'item', itemId: r.id }))}>
              Open {r.question ? 'in Questions' : 'item'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Guide ────────────────────────────────────────────────────────────────

/** How to revise: the four steps, the ladder, the five rules and a suggested week. */
export function RevisionGuide() {
  const { state, act } = useStore();
  const intervals = state.settings.intervals;
  const onLadder = usesStrategyLadder(intervals);
  return (
    <details className="st-panel group p-4 sm:p-5 md:col-span-2">
      <summary className="flex cursor-pointer list-none items-center gap-2">
        <Compass size={15} className="text-arc-soft" aria-hidden="true" />
        <span className="st-label">How to revise</span>
        <span className="text-xs text-ink-muted">Learn → Recall → Revise → Apply → Retain</span>
        <ChevronDown size={14} className="ml-auto text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <section>
          <h3 className="st-label mb-2">When things come back</h3>
          <dl className="mb-3 flex flex-col gap-1 text-xs">
            {(
              [
                ['DSA solved with help, and other questions', HELPED_LADDER.intervals],
                ['DSA solved alone', ALONE_LADDER.intervals],
                ['A lecture with its questions', LECTURE_LADDER.intervals],
              ] as const
            ).map(([what, gaps]) => (
              <div key={what} className="flex flex-wrap gap-x-2">
                <dt className="text-ink">{what}</dt>
                <dd className="text-ink-muted">day {gaps.map((_, i) => revisionDay(i + 1, [...gaps])).join(', ')}</dd>
              </div>
            ))}
          </dl>
          <p className="mb-3 text-xs text-ink-muted">Mostly forgotten: again in 3 days, then it carries on. After its last date it joins Keep fresh and comes back when a day has room, longest untouched first.</p>
          <h3 className="st-label mb-2">Low-Level Design</h3>
          <ol className="flex flex-col gap-1 text-xs">
            {LADDER_STEPS.slice(0, intervals.length + 1).map((s, n) => (
              <li key={n} className="flex gap-2">
                <span className="num w-14 shrink-0 text-ink-muted">Day {n === 0 ? 0 : revisionDay(n, intervals)}</span>
                <span>
                  <span className="font-medium text-ink">{s.label}</span>
                  <span className="text-ink-muted"> — {s.goal}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[11px] text-ink-muted">Good recall climbs a step. Partial repeats the same gap. Poor recall: relearn the missing part and test again tomorrow.</p>
          {!onLadder && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-violet/40 bg-violet/10 px-3 py-2 text-xs">
              <span>Your schedule is {intervals.join(' → ')} days between revisions.</span>
              <Button size="xs" variant="primary" onClick={() => act((s) => updateSettings(s, { intervals: STRATEGY_INTERVALS }), { success: 'Revision ladder: day 1, 3, 7, 14, 30, 60, 90' })}>
                Use day 1 · 3 · 7 · 14 · 30 · 60 · 90
              </Button>
            </div>
          )}
        </section>
        <section>
          <h3 className="st-label mb-2">Each revision, 10–15 minutes</h3>
          <ol className="flex flex-col gap-1.5 text-xs">
            {SESSION_STEPS.map((s, i) => (
              <li key={s.key} className="flex gap-2">
                <span className="num grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line-strong text-[10px]">{i + 1}</span>
                <span>
                  <span className="font-medium text-ink">
                    {s.title} <span className="num text-ink-muted">· {s.minutes} min</span>
                  </span>
                  <span className="block text-ink-muted">{s.hint}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h3 className="st-label mb-2">Five rules</h3>
          <ol className="flex list-decimal flex-col gap-1 pl-4 text-xs text-ink-soft">
            {REVISION_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
        </section>
        <section>
          <h3 className="st-label mb-2">A week, and a day</h3>
          <dl className="grid grid-cols-[64px_1fr] gap-x-2 gap-y-1 text-xs">
            {WEEKLY_CYCLE.map(([d, what]) => (
              <div key={d} className="contents">
                <dt className="text-ink-muted">{d}</dt>
                <dd className="text-ink-soft">{what}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
            <span className="bg-violet" style={{ width: '20%' }} />
            <span className="bg-arc-soft" style={{ width: '60%' }} />
            <span className="bg-jade" style={{ width: '20%' }} />
          </div>
          <ul className="mt-2 flex flex-col gap-0.5 text-[11px] text-ink-muted">
            {DAY_SPLIT.map(([what, min, hint]) => (
              <li key={what}>
                <span className="num text-ink-soft">{min} min</span> {what} — {hint}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-muted">More than 5 revisions waiting? Do only revisions that day and leave new learning for tomorrow.</p>
        </section>
      </div>
    </details>
  );
}

// ── Revision calendar ────────────────────────────────────────────────────

const STATUS_CHIP: Record<RevisionStatus, string> = {
  done: 'border-jade/50 text-jade',
  due: 'border-violet-soft/60 text-violet-soft',
  missed: 'border-rose/50 text-rose',
  projected: 'border-dashed border-line-strong text-ink-muted',
};

function statusLabel(e: RevisionEvent): string {
  if (e.status === 'done') return `Done · ${RECALL_LABEL[e.quality ?? 'success']}`;
  if (e.status === 'missed') return 'Missed';
  if (e.status === 'projected') return 'Projected';
  return 'Due';
}

/** Takes back a revision recorded by mistake, after a second press: it changes when the topic comes back. */
export function UndoRevision({ id, question, date, quality, title }: ReviewRef & { title: string }) {
  const { act, today, state, toast } = useStore();
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button size="xs" variant="ghost" className="shrink-0" aria-label={`Undo the revision of ${title}`} onClick={() => setAsking(true)}>
        <Undo2 size={12} aria-hidden="true" /> Undo
      </Button>
    );
  const undo = () => {
    let next: DayKey | undefined;
    const fb = act(
      (s, ctx) => {
        const out = undoReview(s, { id, question, date, quality }, ctx);
        // Its old day may have filled up since; then it takes the next free one.
        next = nextRevisionOf(levelRevisions(out, ctx), { id, question });
        return out;
      },
      { silent: true },
    );
    setAsking(false);
    if (fb) toast({ tone: 'info', title: `Revision undone · ${title}`, detail: next ? `Next revision: ${formatDay(next, today)}` : 'It has no revision date' });
  };
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs">
      <span className="text-ink-muted">Undo{state.settings.gamification ? ' and take its XP back' : ''}?</span>
      <Button size="xs" variant="primary" autoFocus onClick={undo}>
        Yes, undo
      </Button>
      <Button size="xs" variant="ghost" onClick={() => setAsking(false)}>
        Keep
      </Button>
    </span>
  );
}

/** What you revised on one day, to look back at or undo. Opens on the last day with any. */
export function RevisedOn({ domain }: { domain?: Domain }) {
  const { state, today } = useStore();
  const done = useMemo(() => revisionsBetween(state, addDays(today, -365), today, today, domain).filter((e) => e.status === 'done'), [state, today, domain]);
  const [picked, setPicked] = useState<DayKey>();
  const day = picked ?? done[done.length - 1]?.date ?? today;
  const list = done.filter((e) => e.date === day);
  if (!done.length) return null;
  // The arrows go from one day with revisions to the next.
  const before = [...done].reverse().find((e) => e.date < day)?.date;
  const after = done.find((e) => e.date > day)?.date;
  return (
    <Panel title={`Revised · ${formatDay(day, today)}`} className="md:col-span-2">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" disabled={!before} onClick={() => setPicked(before)} aria-label="Earlier day with revisions">
          <ChevronLeft size={14} />
        </Button>
        <Button size="sm" variant="ghost" disabled={!after} onClick={() => setPicked(after)} aria-label="Later day with revisions">
          <ChevronRight size={14} />
        </Button>
        <input type="date" max={today} value={day} onChange={(e) => e.target.value && setPicked(e.target.value)} aria-label="Day to look at" className="st-input num h-8 w-40 py-1 text-xs" />
        <span className="text-xs text-ink-muted">Recorded one by mistake? Undo puts its old date back.</span>
      </div>
      {list.length ? (
        <ul className="flex flex-col divide-y divide-line/60">
          {list.map((e) => (
            <EventLine key={e.key} e={e} />
          ))}
        </ul>
      ) : (
        <p className="py-3 text-xs text-ink-muted">Nothing revised on this day.</p>
      )}
    </Panel>
  );
}

function EventLine({ e }: { e: RevisionEvent }) {
  const { open } = useUI();
  const openQuestions = useOpenQuestions();
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
      <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium', STATUS_CHIP[e.status])}>{statusLabel(e)}</span>
      <DomainTag domain={e.domain} />
      <button type="button" onClick={() => (e.question ? openQuestions(e.domain, e.id) : open({ type: 'item', itemId: e.id }))} className="min-w-0 flex-[1_1_160px] truncate text-left text-sm hover:text-violet-soft">
        {e.question && <span className="mr-1 text-[10px] uppercase tracking-wider text-arc-soft">Q</span>}
        {e.title}
      </button>
      <span className="shrink-0 text-[11px] text-ink-muted">
        Revision {e.n} · {e.step}
      </span>
      {e.status === 'done' && <UndoRevision id={e.id} question={e.question} date={e.date} quality={e.quality} title={e.title} />}
    </li>
  );
}

/**
 * Revisions on a day, a week or a month: done, due, missed, and (for topics on the ladder) the
 * ones still to come if every recall goes well.
 */
export function RevisionAgenda({ from, to, mode, nav }: { from: DayKey; to: DayKey; mode: 'day' | 'week' | 'month'; nav?: ReactNode }) {
  const { state, today } = useStore();
  const { open } = useUI();
  const [showProjected, setShowProjected] = useState(true);
  const all = useMemo(() => revisionsBetween(state, from, to, today), [state, from, to, today]);
  const events = showProjected ? all : all.filter((e) => e.status !== 'projected');
  const count = (s: RevisionStatus) => all.filter((e) => e.status === s).length;
  const canRevise = from <= today && today <= to && all.some((e) => (e.date === today && e.status === 'due') || e.status === 'missed');
  const days = mode === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(from, i)) : [...new Set(events.map((e) => e.date))];
  const title = mode === 'day' ? `Revisions · ${formatDay(from, today)}` : mode === 'week' ? `Revisions · ${formatDay(from)} – ${formatDay(to)}` : `Revisions · ${monthYear(from)}`;
  return (
    <Panel
      title={title}
      action={
        canRevise ? (
          <Button size="xs" variant="primary" onClick={() => open({ type: 'focus' })}>
            Start revision session
          </Button>
        ) : undefined
      }
    >
      {nav}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span>
          <span className="num text-violet-soft">{count('due')}</span> due
        </span>
        <span>
          <span className="num text-jade">{count('done')}</span> done
        </span>
        {count('missed') > 0 && (
          <span>
            <span className="num text-rose">{count('missed')}</span> missed
          </span>
        )}
        <label className="ml-auto flex items-center gap-1.5">
          <input type="checkbox" checked={showProjected} onChange={(e) => setShowProjected(e.target.checked)} className="h-3.5 w-3.5 accent-violet" />
          Show projected ({count('projected')})
        </label>
      </div>
      {events.length === 0 && mode !== 'week' ? (
        <p className="py-4 text-center text-xs text-ink-muted">No revisions {mode === 'day' ? 'on this day' : 'this month'}.</p>
      ) : mode === 'day' ? (
        <ul className="flex flex-col divide-y divide-line/60">
          {events.map((e) => (
            <EventLine key={e.key} e={e} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col divide-y divide-line/60">
          {days.map((d) => {
            const list = events.filter((e) => e.date === d);
            return (
              <section key={d} className="py-2" aria-label={formatDay(d)}>
                <h4 className={cn('flex items-center gap-2 text-xs font-medium', d === today ? 'text-arc-soft' : 'text-ink-soft')}>
                  {shortWeekday(d)} {formatDay(d)}
                  {d === today && <span className="text-[10px] uppercase tracking-wider">Today</span>}
                  <span className="num ml-auto text-ink-faint">{list.length || ''}</span>
                </h4>
                {list.length ? (
                  <ul className="mt-1 flex flex-col">
                    {list.map((e) => (
                      <EventLine key={e.key} e={e} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-0.5 text-[11px] text-ink-faint">Nothing</p>
                )}
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] text-ink-muted">
        What you complete from {formatDay(autoRevisionSince(state) ?? today)} on gets its revision dates from the ladder automatically. Projected ones assume every recall goes well. Older topics keep the dates you plan in Revision plan.
      </p>
    </Panel>
  );
}

/** The weekly or monthly revision calendar, browsable to any week or month. */
export function RevisionCalendar({ period }: { period: 'week' | 'month' }) {
  const { today } = useStore();
  const [anchor, setAnchor] = useFollowToday(today);
  const from = period === 'week' ? startOfWeek(anchor) : startOfMonth(anchor);
  const to = period === 'week' ? addDays(from, 6) : endOfMonth(anchor);
  const step = (n: number) => setAnchor(period === 'week' ? addDays(from, 7 * n) : addMonths(from, n));
  const current = today >= from && today <= to;
  const nav = (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="ghost" onClick={() => step(-1)} aria-label={`Previous ${period}`}>
        <ChevronLeft size={14} />
      </Button>
      <Button size="sm" variant="ghost" onClick={() => step(1)} aria-label={`Next ${period}`}>
        <ChevronRight size={14} />
      </Button>
      <input type="date" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} aria-label="Jump to a date" className="st-input num h-8 w-40 py-1 text-xs" />
      {!current && (
        <Button size="sm" variant="ghost" onClick={() => setAnchor(today)}>
          This {period}
        </Button>
      )}
    </div>
  );
  return <RevisionAgenda from={from} to={to} mode={period} nav={nav} />;
}
