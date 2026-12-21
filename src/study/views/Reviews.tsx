import { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, History, NotebookPen, X } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import type { LifeReview } from '../domain/lifePlan';
import { rupees } from '../domain/money';
import { MONTH_QUESTIONS, WEEK_QUESTIONS, deleteReview, reviewFacts, reviewHistory, savedReview, saveReview, type Fact } from '../engine/reviews';
import { monthPlan, weekPlan } from '../engine/productivity';
import { addDays, addMonths, formatDay, monthYear, startOfMonth, startOfWeek, toDayKey } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Panel, Segmented } from '../components/ui';

/**
 * Plan → Reviews: a guided look back at a week or a month. The facts come first (read from the
 * plan and the logs), then the questions only you can answer. Saved reviews are kept as history.
 */

type Kind = 'week' | 'month';

const OPEN_REVIEW = 'ascend.plan.openReview';

/** Opens the guided review of a week or month from another page. */
export function useOpenReview() {
  const { navigate } = useUI();
  return (kind: Kind, day: string) => {
    try {
      window.sessionStorage.setItem(OPEN_REVIEW, `${kind}:${day}`);
    } catch {
      /* opens on the default period */
    }
    navigate('reviews');
    window.scrollTo({ top: 0 });
  };
}

function takeReviewToOpen(): { kind: Kind; day: string } | undefined {
  try {
    const v = window.sessionStorage.getItem(OPEN_REVIEW);
    window.sessionStorage.removeItem(OPEN_REVIEW);
    if (!v) return undefined;
    const [kind, day] = v.split(':');
    return kind === 'week' || kind === 'month' ? { kind, day } : undefined;
  } catch {
    return undefined;
  }
}

/** Reviews look back: early in a week (Mon–Thu) the default is last week; early in a month (1st–7th), last month. */
function defaultDay(kind: Kind, today: string): string {
  if (kind === 'week') {
    const dow = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
    return dow <= 3 ? addDays(startOfWeek(today), -7) : startOfWeek(today);
  }
  return Number(today.slice(8)) <= 7 ? addMonths(startOfMonth(today), -1) : startOfMonth(today);
}

export function Reviews() {
  const { today } = useStore();
  const [initial] = useState(takeReviewToOpen);
  const [kind, setKind] = useState<Kind>(initial?.kind ?? 'week');
  const [day, setDay] = useState(initial?.day ?? defaultDay(initial?.kind ?? 'week', today));
  const start = kind === 'week' ? startOfWeek(day) : startOfMonth(day);
  const shift = (n: number) => setDay(kind === 'week' ? addDays(start, 7 * n) : addMonths(start, n));
  const future = start > today;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ REVIEWS ]</p>
          <h1 className="mt-1 text-2xl font-semibold">{kind === 'week' ? `Week of ${formatDay(start)} – ${formatDay(addDays(start, 6))}` : monthYear(start)}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">Look back honestly, keep what worked, change one thing. Reviews are saved as history.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" onClick={() => shift(-1)} aria-label={kind === 'week' ? 'Previous week' : 'Previous month'}>
              <ChevronLeft size={16} />
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDay(defaultDay(kind, today))}>
              {kind === 'week' ? 'Week to review' : 'Month to review'}
            </Button>
            <Button size="icon" variant="ghost" onClick={() => shift(1)} aria-label={kind === 'week' ? 'Next week' : 'Next month'}>
              <ChevronRight size={16} />
            </Button>
          </div>
          <Segmented
            label="Review kind"
            value={kind}
            onChange={(k) => {
              setKind(k);
              setDay(defaultDay(k, today));
            }}
            options={[
              { value: 'week', label: 'Weekly' },
              { value: 'month', label: 'Monthly' },
            ]}
          />
        </div>
      </div>

      {future ? (
        <Panel>
          <p className="text-sm text-ink-muted">This {kind} hasn’t started yet. Reviews look back at what happened.</p>
        </Panel>
      ) : (
        <ReviewForm key={`${kind}:${start}`} kind={kind} start={start} />
      )}

      <HistoryPanel kind={kind} onOpen={(r) => setDay(r.start)} current={start} />
    </div>
  );
}

function ReviewForm({ kind, start }: { kind: Kind; start: string }) {
  const { state, act, today } = useStore();
  const facts = useMemo(() => reviewFacts(state, kind, start, today), [state, kind, start, today]);
  const saved = savedReview(state, kind, start);
  const [answers, setAnswers] = useState<Record<string, string>>(() => saved?.answers ?? {});
  const [realistic, setRealistic] = useState<number | undefined>(saved?.realistic);
  const questions = kind === 'week' ? WEEK_QUESTIONS : MONTH_QUESTIONS;
  const s = facts.snapshot;
  const pct = s.planned ? Math.round((s.completed / s.planned) * 100) : null;
  const ended = facts.end < today;
  const plannerReview = (kind === 'week' ? weekPlan(state, start) : monthPlan(state, start)).review;
  const hasPlanner = !saved && (plannerReview.wins || plannerReview.blocked || plannerReview.next);
  const changed = JSON.stringify(Object.fromEntries(Object.entries(answers).filter(([, v]) => v.trim()))) !== JSON.stringify(saved?.answers ?? {}) || realistic !== saved?.realistic;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <div className="flex flex-col gap-5 lg:col-span-5">
        <Panel title="What happened">
          <dl className="grid grid-cols-3 gap-3 text-center">
            <Stat label="Planned" value={s.planned} />
            <Stat label="Done" value={s.completed} tone="text-jade" />
            <Stat label="Done %" value={pct === null ? '—' : `${pct}%`} tone="text-violet-soft" />
            <Stat label="Missed" value={s.missed} tone={s.missed ? 'text-rose' : undefined} />
            <Stat label="Milestones" value={`${s.milestonesDone}/${s.milestonesDue}`} tone="text-arc-soft" />
            <Stat label="Study" value={`${(s.studyMin / 60).toFixed(1)} h`} />
            <Stat label="Workouts" value={s.workouts} />
            <Stat label="Saved" value={rupees(s.saved)} tone={s.saved < 0 ? 'text-rose' : undefined} />
          </dl>
          {pct !== null && <Bar className="mt-3" value={s.completed / s.planned} tone="jade" label={`${pct}% of what was planned is done`} />}
          {!ended && <p className="mt-2 text-[11px] text-ink-muted">This {kind} is still running: the numbers will change until it ends.</p>}
        </Panel>
        <FactList title="What I planned" items={facts.items} empty="Nothing was planned in the Planner or as milestones." />
        {facts.missed.length > 0 && <FactList title="What I missed" items={facts.missed} tone="text-rose" />}
        {s.achievements.length > 0 && <Simple title={kind === 'week' ? 'Achieved' : 'Achievements the app saw'} items={s.achievements} tone="text-jade" />}
        {kind === 'month' && s.progressed.length > 0 && <Simple title="Goals that moved" items={s.progressed} />}
        {kind === 'month' && s.delayed.length > 0 && <Simple title="Goals behind" items={s.delayed} tone="text-ember-soft" />}
      </div>

      <div className="flex flex-col gap-5 lg:col-span-7">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <NotebookPen size={13} aria-hidden="true" /> {kind === 'week' ? 'Weekly review' : 'Monthly review'}
            </span>
          }
          action={saved && <span className="text-[11px] text-jade">Saved {formatDay(toDayKey(new Date(saved.savedAt)), today).toLowerCase()}</span>}
        >
          {hasPlanner && (
            <div className="mb-4 rounded-lg border border-line bg-surface-2/40 p-3 text-xs text-ink-soft">
              <p className="st-label mb-1">Written in the Planner</p>
              {plannerReview.wins && <p>Wins: {plannerReview.wins}</p>}
              {plannerReview.blocked && <p>In the way: {plannerReview.blocked}</p>}
              {plannerReview.next && <p>Next: {plannerReview.next}</p>}
            </div>
          )}
          <div className="flex flex-col gap-4">
            {kind === 'week' && (
              <p className="text-xs text-ink-muted">What I planned, completed and missed is on the left. Answer the rest.</p>
            )}
            {questions.map((q) => (
              <label key={q.id} className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">{q.label}</span>
                {q.id === 'realistic' && (
                  <span className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="How realistic was the plan">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={realistic === n}
                        onClick={() => setRealistic(realistic === n ? undefined : n)}
                        className={cn('h-8 w-8 rounded-lg border text-sm', realistic === n ? 'border-violet bg-violet/20 text-ink' : 'border-line-strong text-ink-muted hover:text-ink')}
                      >
                        {n}
                      </button>
                    ))}
                    <span className="text-[11px] text-ink-muted">1 = wildly over-planned · 5 = just right</span>
                  </span>
                )}
                <textarea
                  className="st-input min-h-[72px] w-full resize-y py-2 text-sm leading-relaxed"
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  placeholder={q.placeholder}
                />
                {q.hint && <span className="text-[11px] text-ink-muted">{q.hint}</span>}
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {saved && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => window.confirm('Delete this saved review? The Planner’s review fields stay.') && act((st) => deleteReview(st, kind, start), { success: 'Review deleted' }) && (setAnswers({}), setRealistic(undefined))}
              >
                Delete
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={!changed} onClick={() => act((st, c) => saveReview(st, kind, start, answers, c, realistic), { success: saved ? 'Review updated' : 'Review saved' })}>
              <Check size={14} aria-hidden="true" /> {saved ? 'Update review' : 'Save review'}
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-ink-muted">Saving also fills the Planner’s {kind} review (so the {kind === 'week' ? 'Weekly Raid' : 'Monthly Gate'} counts it) and puts your next priorities into next {kind}’s outcomes.</p>
        </Panel>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return (
    <div>
      <dt className="text-[11px] text-ink-muted">{label}</dt>
      <dd className={cn('num text-base font-semibold', tone)}>{value}</dd>
    </div>
  );
}

function FactList({ title, items, empty, tone }: { title: string; items: Fact[]; empty?: string; tone?: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 8);
  return (
    <Panel title={`${title} · ${items.length}`}>
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {shown.map((f, i) => (
            <li key={i} className="flex items-center gap-2">
              {f.done ? <Check size={13} className="shrink-0 text-jade" aria-label="done" /> : <X size={13} className={cn('shrink-0', tone ?? 'text-ink-faint')} aria-label="not done" />}
              <span className={cn('min-w-0 flex-1 truncate', f.done && 'text-ink-muted')}>{f.title}</span>
              {f.kind === 'milestone' && <span className="shrink-0 text-[10px] text-violet-soft">milestone</span>}
            </li>
          ))}
        </ul>
      )}
      {items.length > 8 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 text-xs text-violet-soft hover:underline">
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </Panel>
  );
}

function Simple({ title, items, tone }: { title: string; items: string[]; tone?: string }) {
  return (
    <Panel title={title}>
      <ul className={cn('flex flex-col gap-1 text-sm', tone)}>
        {items.slice(0, 10).map((t, i) => (
          <li key={i} className="truncate">
            {t}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function HistoryPanel({ kind, onOpen, current }: { kind: Kind; onOpen: (r: LifeReview) => void; current: string }) {
  const { state } = useStore();
  const list = reviewHistory(state, kind);
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <History size={13} aria-hidden="true" /> {kind === 'week' ? 'Past weekly reviews' : 'Past monthly reviews'}
        </span>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-ink-muted">No saved {kind === 'week' ? 'weekly' : 'monthly'} reviews yet. They collect here, so you can see how your weeks and months went over time.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line/60">
          {list.map((r) => {
            const pct = r.snapshot.planned ? Math.round((r.snapshot.completed / r.snapshot.planned) * 100) : null;
            const first = r.answers.learned ?? r.answers.achievements ?? r.answers.why ?? Object.values(r.answers)[0];
            return (
              <li key={r.start}>
                <button type="button" onClick={() => onOpen(r)} className={cn('flex w-full items-center gap-3 py-2.5 text-left hover:text-violet-soft', r.start === current && 'text-violet-soft')}>
                  <span className="w-32 shrink-0 text-xs font-medium">{kind === 'week' ? `${formatDay(r.start)} – ${formatDay(addDays(r.start, 6))}` : monthYear(r.start)}</span>
                  <span className="hidden w-24 shrink-0 sm:block">{pct !== null && <Bar value={pct / 100} tone="jade" label={`${pct}% done`} />}</span>
                  <span className="num w-14 shrink-0 text-xs text-ink-muted">{pct === null ? '—' : `${pct}%`}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-ink-muted">{first}</span>
                  {r.realistic && <span className="shrink-0 text-[11px] text-ink-muted">realistic {r.realistic}/5</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
