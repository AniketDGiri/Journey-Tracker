import { useMemo, useState } from 'react';
import { CalendarDays, Check, RotateCcw, Search, X } from 'lucide-react';
import type { DayKey, Domain, ReviewState } from '../domain/types';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { planRevisions } from '../engine/actions';
import { ladderOf } from '../engine/ladders';
import { nextStudyDay, revisionCaps } from '../engine/revisionCaps';
import { isLearned } from '../engine/revision';
import { answeredQuestions, planQuestionRevisions } from '../engine/questions';
import { useOpenQuestions } from '../lib/workspaceTab';
import { addDays, formatDay, formatDayInline, shortWeekday, startOfWeek, studyWeekday, weekday } from '../lib/date';
import { cn } from '../lib/cn';
import { Button, Panel, Segmented } from '../components/ui';
import { DomainTag } from '../components/bits';
import { SystemTag, SystemWindow } from '../components/system';

const WEEKS_AHEAD = 4;
/** More revisions than this on one day starts to feel like a slog. */
const HEAVY_DAY = 6;

const isWeekend = (d: DayKey) => weekday(d) === 0 || weekday(d) === 6;

/** The next `n` weekdays, today included when it is one. */
function nextWeekdays(today: DayKey, n: number): DayKey[] {
  const out = [studyWeekday(today)];
  while (out.length < n) out.push(studyWeekday(addDays(out[out.length - 1], 1)));
  return out;
}

/** Monday to Friday from today on, a week at a time. A weekend day shows only when something is on it. */
function planWeeks(today: DayKey, has: (d: DayKey) => boolean): DayKey[][] {
  const monday = startOfWeek(today);
  const weeks = Array.from({ length: WEEKS_AHEAD + 1 }, (_, i) => Array.from({ length: 7 }, (_, k) => addDays(monday, i * 7 + k)).filter((d) => d >= today && (!isWeekend(d) || has(d))));
  return weeks.filter((days) => days.length).slice(0, WEEKS_AHEAD);
}

/** "2 days ago" reads lower-case mid-sentence; a calendar date ("Oct 22") keeps its capital. */
const inline = formatDayInline;

const fullDay = (d: DayKey, today: DayKey) => `${shortWeekday(d)} ${formatDay(d)}${d === today ? ' · today' : ''}`;

type Show = 'unplanned' | 'planned' | 'all';

/** A completed item or an answered question: both go on the same revision plan. */
interface Entry {
  id: string;
  question: boolean;
  domain: Domain;
  title: string;
  topicId?: string;
  review: ReviewState;
}

/** Opens an entry: the item's sheet, or the question where it lives. */
function useOpenEntry() {
  const { open } = useUI();
  const openQuestions = useOpenQuestions();
  return (e: Entry) => (e.question ? openQuestions(e.domain, e.id) : open({ type: 'item', itemId: e.id }));
}

export function RevisionPlan() {
  const { state, today, act } = useStore();
  const { open } = useUI();
  const [domain, setDomain] = useState<'all' | Domain>('all');
  const [show, setShow] = useState<Show>('unplanned');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'recent' | 'least'>('recent');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [other, setOther] = useState('');

  const quickDays = nextWeekdays(today, 5);
  const moveTo = nextStudyDay(today);
  const caps = revisionCaps(state);
  const topicName = useMemo(() => new Map(state.topics.map((t) => [t.id, t.name])), [state.topics]);
  const openEntry = useOpenEntry();
  const completed = useMemo<Entry[]>(
    () => [
      ...state.items.filter(isLearned).map((it) => ({ id: it.id, question: false, domain: it.domain, title: it.title, topicId: it.topicId, review: it.review })),
      // Answered questions (DSA and System Design) are revised too; "completed" is the day they were answered.
      ...answeredQuestions(state).map(({ q, review }) => ({ id: q.id, question: true, domain: q.domain, title: q.text, topicId: q.topicId, review: { ...review, firstStudiedAt: review.firstStudiedAt ?? q.answeredAt } })),
    ],
    [state],
  );
  const byDay = useMemo(() => {
    const m = new Map<DayKey, Entry[]>();
    for (const it of completed) {
      const d = it.review.nextReviewAt;
      if (d) m.set(d, [...(m.get(d) ?? []), it]);
    }
    return m;
  }, [completed]);
  const weeks = planWeeks(today, (d) => byDay.has(d));
  const missed = completed.filter((it) => it.review.nextReviewAt && it.review.nextReviewAt < today);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return completed
      .filter((it) => domain === 'all' || it.domain === domain)
      .filter((it) => (show === 'all' ? true : show === 'planned' ? !!it.review.nextReviewAt : !it.review.nextReviewAt))
      .filter((it) => !q || it.title.toLowerCase().includes(q) || (topicName.get(it.topicId ?? '') ?? '').toLowerCase().includes(q))
      .sort(
        (a, b) =>
          // Least revised first: fewest revisions, then the one revised longest ago.
          (sort === 'least' ? a.review.history.length - b.review.history.length || (a.review.lastReviewedAt ?? '').localeCompare(b.review.lastReviewedAt ?? '') : 0) ||
          (b.review.lastStudiedAt ?? '').localeCompare(a.review.lastStudiedAt ?? '') ||
          a.title.localeCompare(b.title),
      );
  }, [completed, domain, show, query, topicName, sort]);

  const plan = (ids: string[], date: DayKey | null) => {
    if (!ids.length) return;
    const n = ids.length;
    const questions = new Set(completed.filter((e) => e.question).map((e) => e.id));
    act((s, ctx) => planQuestionRevisions(planRevisions(s, ids.filter((id) => !questions.has(id)), date, ctx), ids.filter((id) => questions.has(id)), date, ctx), {
      success: date ? `${n} item${n > 1 ? 's' : ''} planned ${n > 1 ? 'from' : 'for'} ${fullDay(date, today)}` : `${n} item${n > 1 ? 's' : ''} taken off the plan`,
    });
    setPicked(new Set());
  };
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allShown = list.length > 0 && list.every((it) => picked.has(it.id));
  const unplannedCount = completed.filter((it) => !it.review.nextReviewAt).length;

  return (
    <div className="flex flex-col gap-5">
      <SystemWindow label="Revision plan">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <SystemTag>REVISION PLAN</SystemTag>
            <h2 className="mt-2 text-lg font-semibold">Revise on weekdays, a little at a time</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Revisions are dated for you: DSA mostly on Tuesday, Thursday and Friday, System Design mostly on Monday and Wednesday, up to {caps.dsa} DSA and {caps.hld} System Design a day. Anything more moves to the next day with room. DSA and System Design without a date are in Keep fresh, so they come back in your Today list. You can still pick a day yourself.
            </p>
          </div>
          <dl className="flex gap-6">
            <div>
              <dt className="st-label">Completed</dt>
              <dd className="num mt-1 text-xl font-semibold">{completed.length}</dd>
            </div>
            <div>
              <dt className="st-label">No date</dt>
              <dd className={cn('num mt-1 text-xl font-semibold', unplannedCount > 0 && 'text-ink-soft')}>{unplannedCount}</dd>
            </div>
          </dl>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {weeks.map((days, i) => (
            <div key={days[0] ?? i} className={cn('rounded-lg border p-3', i === 0 ? 'border-arc-soft/60 bg-arc/5' : 'border-line')}>
              <p className="st-label">{startOfWeek(days[0]) === startOfWeek(today) ? 'This week' : startOfWeek(days[0]) === addDays(startOfWeek(today), 7) ? 'Next week' : `Week of ${formatDay(startOfWeek(days[0]))}`}</p>
              {days.map((d) => {
                const items = byDay.get(d) ?? [];
                return (
                  <div key={d} className="mt-2">
                    <p className="flex items-center justify-between text-xs">
                      <span className={cn('font-medium', d === today ? 'text-arc-soft' : 'text-ink')}>{fullDay(d, today)}</span>
                      <span className={cn('num', items.length > HEAVY_DAY ? 'text-ember-soft' : 'text-ink-muted')} title={items.length > HEAVY_DAY ? 'A heavy day — consider moving some to another day' : undefined}>
                        {items.length}
                        {items.length > HEAVY_DAY && ' · heavy'}
                      </span>
                    </p>
                    {items.length ? (
                      <ul className="mt-1 flex flex-col gap-1">
                        {items.map((it) => (
                          <li key={it.id} className="group flex items-center gap-1.5 text-xs">
                            <DomainTag domain={it.domain} />
                            <button type="button" className="min-w-0 flex-1 truncate text-left text-ink-soft hover:text-ink" onClick={() => openEntry(it)}>
                              {it.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => plan([it.id], null)}
                              aria-label={`Take “${it.title}” off the plan`}
                              className="grid h-5 w-5 place-items-center rounded text-ink-faint opacity-0 hover:bg-surface-3 hover:text-ink focus:opacity-100 group-hover:opacity-100"
                            >
                              <X size={12} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[11px] text-ink-faint">Nothing planned</p>
                    )}
                  </div>
                );
              })}
              {days.includes(today) && (byDay.get(today)?.length ?? 0) > 0 && (
                <Button size="sm" variant="primary" className="mt-3 w-full" onClick={() => open({ type: 'focus' })}>
                  <RotateCcw size={13} aria-hidden="true" /> Start today’s revision
                </Button>
              )}
            </div>
          ))}
        </div>

        {missed.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-rose/40 bg-rose/5 px-3 py-2.5 text-sm">
            <span className="text-ink">
              {missed.length} planned revision{missed.length > 1 ? 's' : ''} slipped past {missed.length > 1 ? 'their days' : 'its day'}.
            </span>
            <Button size="sm" variant="secondary" className="ml-auto" onClick={() => plan(missed.map((it) => it.id), moveTo)}>
              {missed.length > 1 ? 'Spread out from' : 'Move to'} {fullDay(moveTo, today)}
            </Button>
          </div>
        )}
      </SystemWindow>

      <Panel title="Completed">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Show"
            size="sm"
            value={show}
            onChange={(v) => {
              setShow(v);
              setPicked(new Set());
            }}
            options={[
              { value: 'unplanned', label: 'Not planned' },
              { value: 'planned', label: 'Planned' },
              { value: 'all', label: 'All' },
            ]}
          />
          <Segmented
            label="Domain"
            size="sm"
            value={domain}
            onChange={setDomain}
            options={[
              { value: 'all', label: 'All' },
              { value: 'dsa', label: 'DSA' },
              { value: 'hld', label: 'HLD' },
              { value: 'lld', label: 'LLD' },
            ]}
          />
          <Segmented
            label="Sort"
            size="sm"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'recent', label: 'Recently completed' },
              { value: 'least', label: 'Least revised first' },
            ]}
          />
          <label className="relative ml-auto min-w-0 flex-[0_1_260px]">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, question or topic" aria-label="Search completed items" className="st-input h-8 w-full pl-8 text-sm" />
          </label>
        </div>

        {picked.size > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-violet/40 bg-violet/10 px-3 py-2 text-xs">
            <span className="font-medium text-ink">{picked.size} selected · plan for</span>
            {quickDays.map((d) => (
              <Button key={d} size="sm" variant="secondary" onClick={() => plan([...picked], d)}>
                {fullDay(d, today)}
              </Button>
            ))}
            <input type="date" min={today} value={other} onChange={(e) => setOther(e.target.value)} aria-label="Another day" className="st-input num h-8 w-40 py-1 text-xs" />
            <Button size="sm" variant="primary" disabled={!other} onClick={() => plan([...picked], other)}>
              Plan
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => plan([...picked], null)}>
              Remove from plan
            </Button>
          </div>
        )}

        {list.length ? (
          <>
            <label className="mt-3 flex items-center gap-2 border-b border-line pb-2 text-[11px] text-ink-muted">
              <input type="checkbox" checked={allShown} onChange={() => setPicked(allShown ? new Set() : new Set(list.map((it) => it.id)))} className="h-4 w-4 accent-violet" />
              Select all {list.length} shown
            </label>
            <ul className="flex flex-col divide-y divide-line/60">
              {list.map((it) => (
                <CompletedRow key={it.id} item={it} topic={topicName.get(it.topicId ?? '') ?? ''} picked={picked.has(it.id)} onPick={() => toggle(it.id)} days={quickDays.slice(0, 2)} onPlan={(d) => plan([it.id], d)} />
              ))}
            </ul>
          </>
        ) : (
          <p className="py-8 text-center text-sm text-ink-muted">
            {completed.length === 0
              ? 'Nothing completed yet. Items you solve or understand, and questions you answer, show up here, ready to plan.'
              : show === 'unplanned'
                ? 'Everything completed is on the plan.'
                : 'Nothing matches.'}
          </p>
        )}
      </Panel>
    </div>
  );
}

// The gauge's pointed ends (as in a game HP bar). The frame and the track share it, the track inset by 2px.
const GAUGE_SHAPE = 'polygon(7px 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 7px 100%, 0 50%)';

/**
 * How many times an item has been revised, as a segmented gauge: one cell per revision up to
 * the end of the revision ladder. Amber while it's still being built, green once it's full.
 */
export function RevisionGauge({ count, target, className }: { count: number; target: number; className?: string }) {
  const full = count >= target;
  const extra = Math.max(0, count - target);
  return (
    <span className={cn('flex items-center gap-2', className)}>
      <span
        role="meter"
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.min(count, target)}
        aria-label={`Revised ${count} time${count === 1 ? '' : 's'} of ${target}`}
        title={`Revised ${count}× — ${full ? 'the whole ladder is done' : `${target - count} more to finish the ladder`}`}
        className={cn('relative block h-[18px] w-[150px] shrink-0', full ? 'bg-jade/80' : count ? 'bg-jade/55' : 'bg-line-strong')}
        style={{ clipPath: GAUGE_SHAPE }}
      >
        <span className="absolute inset-[2px] flex gap-[2px] bg-void px-[7px] py-[2px]" style={{ clipPath: GAUGE_SHAPE }}>
          {Array.from({ length: target }, (_, i) => (
            <span
              key={i}
              className={cn('flex-1 rounded-[1px]', i < count ? (full ? 'text-jade' : 'text-ember') : 'text-jade/10')}
              // Thin vertical stripes in the cell's colour, like the reference bar.
              style={{ backgroundImage: 'repeating-linear-gradient(90deg, currentColor 0 3px, transparent 3px 4px)', backgroundColor: i < count ? 'transparent' : 'currentColor' }}
            />
          ))}
        </span>
      </span>
      <span className={cn('num w-12 shrink-0 text-[11px]', full ? 'text-jade' : count ? 'text-ember-soft' : 'text-ink-faint')}>
        {Math.min(count, target)}/{target}
        {extra > 0 && <span className="text-jade"> +{extra}</span>}
      </span>
    </span>
  );
}

function CompletedRow({ item: it, topic, picked, onPick, days, onPlan }: { item: Entry; topic: string; picked: boolean; onPick: () => void; days: DayKey[]; onPlan: (d: DayKey | null) => void }) {
  const { state, today } = useStore();
  const openEntry = useOpenEntry();
  const next = it.review.nextReviewAt;
  const revised = it.review.history.length;
  const ladder = ladderOf(state, it.id).intervals.length;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Select “${it.title}”`} className="h-4 w-4 shrink-0 accent-violet" />
      <div className="min-w-0 flex-[1_1_260px]">
        <div className="flex items-center gap-2">
          <DomainTag domain={it.domain} />
          {it.question && <span className="rounded border border-arc-soft/50 px-1.5 text-[10px] uppercase tracking-wider text-arc-soft">Question</span>}
          <button type="button" className="truncate text-left text-sm text-ink hover:underline" onClick={() => openEntry(it)}>
            {it.title}
          </button>
        </div>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-ink-muted">
          {topic && <span>{topic}</span>}
          {it.review.firstStudiedAt && <span>· {it.question ? 'answered' : 'completed'} {inline(it.review.firstStudiedAt, today)}</span>}
          <span>· {revised ? `last revised ${inline(it.review.lastReviewedAt ?? today, today)}` : 'never revised'}</span>
        </p>
      </div>
      <RevisionGauge count={revised} target={ladder} />
      {next ? (
        <span className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs', next < today ? 'border-rose/50 text-rose' : 'border-arc-soft/60 text-arc-soft')}>
          <CalendarDays size={12} aria-hidden="true" />
          {fullDay(next, today)}
          <button type="button" onClick={() => onPlan(null)} aria-label="Take off the plan" className="ml-0.5 text-ink-muted hover:text-ink">
            <X size={12} />
          </button>
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-1.5">
          {days.map((d) => (
            <Button key={d} size="sm" variant="secondary" onClick={() => onPlan(d)} title={`Revise on ${fullDay(d, today)}`}>
              <Check size={12} aria-hidden="true" /> {shortWeekday(d)} {formatDay(d)}
            </Button>
          ))}
          <input
            type="date"
            min={today}
            value=""
            onChange={(e) => e.target.value && onPlan(e.target.value)}
            aria-label={`Pick another day for “${it.title}”`}
            title="Another day"
            className="st-input num h-8 w-36 py-1 text-xs"
          />
        </span>
      )}
    </li>
  );
}
