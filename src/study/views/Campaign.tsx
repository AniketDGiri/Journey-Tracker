import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Crown, Flag, Lock, Map as MapIcon, Sparkles, Star, Swords, Target, Trophy } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { Badge, Bar, Button, Modal, Panel, Ring, Segmented } from '../components/ui';
import { StatusBadge } from '../components/bits';
import { cn } from '../lib/cn';
import { addMonths, diffDays, formatDay, monthYear } from '../lib/date';
import { CAMPAIGN_END, TRACK_LABEL, type Track } from '../domain/campaign';
import {
  applyStageMilestones,
  buckets,
  campaignGoal,
  clearedHistory,
  paceOf,
  stageMilestonePlan,
  trackView,
  weekStreak,
  type Bucket,
  type Pace,
  type PaceView,
  type Span,
  type StageView,
  type TrackView,
} from '../engine/campaign';
import { isLearned } from '../engine/revision';

/**
 * Study → Campaign: System Design levels and DSA stages as two maps. Everything here is read from your cards
 * (engine/campaign); the only thing it saves is the stage milestones, when you choose to put them on your goal.
 */

const TONE: Record<Track, 'arc' | 'violet'> = { hld: 'arc', dsa: 'violet' };
const PACE_META: Record<Pace, { label: string; tone: 'jade' | 'arc' | 'rose' | 'violet' }> = {
  ahead: { label: 'Ahead', tone: 'jade' },
  'on-track': { label: 'On track', tone: 'arc' },
  behind: { label: 'Behind', tone: 'rose' },
  done: { label: 'Complete', tone: 'violet' },
};
const GOLD = '#fbbf24';
const fmt1 = (n: number) => (n >= 10 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString());

export function Stars({ n, size = 12 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} of 3 stars`}>
      {[1, 2, 3].map((k) => (
        <Star key={k} size={size} aria-hidden="true" className={k <= n ? 'drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]' : 'text-ink-faint'} style={k <= n ? { color: GOLD, fill: GOLD } : undefined} />
      ))}
    </span>
  );
}

function StageNode({ s, selected, onSelect, today }: { s: StageView; selected: boolean; onSelect: () => void; today: string }) {
  const fresh = s.clearedOn && diffDays(s.clearedOn, today) <= 7;
  const tone = TONE[s.def.track];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'group relative flex h-full min-h-[132px] w-full flex-col gap-2 rounded-xl border p-3 text-left transition',
        s.state === 'cleared' && 'border-jade/50 bg-jade/[0.07]',
        s.state === 'in-progress' && (tone === 'arc' ? 'border-arc/50 bg-arc/[0.06]' : 'border-violet/50 bg-violet/[0.07]'),
        s.state === 'available' && 'border-line-strong bg-surface-2',
        s.state === 'locked' && 'border-line bg-surface opacity-60 hover:opacity-90',
        selected && 'ring-2 ring-violet-soft/70',
        fresh && 'shadow-[0_0_24px_rgba(16,185,129,0.35)]',
      )}
      style={s.def.final && s.state !== 'cleared' ? { borderColor: 'rgba(251,191,36,0.45)' } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <span className="num text-[11px] uppercase text-ink-faint">{s.def.tag}</span>
          {fresh && <span className="rounded-full bg-jade px-1.5 py-px text-[9px] font-bold text-black">NEW</span>}
        </span>
        {s.state === 'cleared' ? (
          <CheckCircle2 size={16} className="text-jade" aria-label="Cleared" />
        ) : s.state === 'locked' ? (
          <Lock size={14} className="text-ink-faint" aria-label="Locked" />
        ) : s.def.final ? (
          <Crown size={16} style={{ color: GOLD }} aria-hidden="true" />
        ) : (
          <Swords size={14} className={tone === 'arc' ? 'text-arc-soft' : 'text-violet-soft'} aria-hidden="true" />
        )}
      </div>
      <p className="line-clamp-3 text-sm font-medium leading-snug" title={s.def.name}>
        {s.def.name}
      </p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Bar value={s.def.level ? Math.min(1, s.reached / s.def.level.lectures) : s.progress} tone={s.state === 'cleared' ? 'jade' : tone} label={`${s.def.name} progress`} />
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="num text-ink-muted">
            {s.def.level ? `${Math.min(s.reached, s.def.level.lectures)}/${s.def.level.lectures}` : `${Math.min(s.learned, s.need)}/${s.need}`}
          </span>
          {s.state === 'cleared' ? <Stars n={s.stars} size={11} /> : <span className={cn('num', s.overdue ? 'text-rose' : 'text-ink-faint')}>{s.overdue ? 'overdue' : `by ${formatDay(s.due).replace(/^\w+, /, '')}`}</span>}
        </div>
      </div>
    </button>
  );
}

/** A System Design level: what earns each star, and the lectures that filled it. */
function LevelDetail({ s, today }: { s: StageView; today: string }) {
  const { open } = useUI();
  const left = Math.max(0, s.need - s.learned);
  return (
    <div className="rounded-xl border border-line-strong bg-surface-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="st-label">{s.state === 'cleared' ? `Reached ${s.clearedOn ? formatDay(s.clearedOn, today) : ''}` : s.state === 'locked' ? `${s.def.tag} · opens after the one before` : s.def.tag}</p>
          <h3 className="mt-1 text-lg font-semibold">{s.def.name}</h3>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">{s.def.blurb}</p>
        </div>
        <div className="flex items-center gap-3">
          <Stars n={s.stars} size={16} />
          <Badge tone="violet">
            <Sparkles size={11} aria-hidden="true" /> {s.xp} XP
          </Badge>
        </div>
      </div>
      {s.goals ? (
        <ul className="mt-4 flex flex-col gap-3">
          {s.goals.map((g, n) => (
            <li key={g.label} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 sm:grid-cols-[auto_220px_1fr_auto]">
              <Star size={14} aria-label={`Star ${n + 1}`} style={g.have >= g.need ? { color: GOLD, fill: GOLD } : undefined} className={g.have >= g.need ? '' : 'text-ink-faint'} />
              <span className="flex justify-between gap-2 text-sm">
                {g.label}
                <span className="num text-xs text-ink-muted sm:hidden">
                  {g.have}/{g.need}
                </span>
              </span>
              <span className="col-start-2 sm:col-start-auto">
                <Bar value={g.have / g.need} tone={g.have >= g.need ? 'jade' : 'arc'} label={g.label} />
              </span>
              <span className="num hidden w-12 text-right text-xs text-ink-muted sm:block">
                {g.have}/{g.need}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm">
          <span className="num font-semibold">{Math.min(s.learned, s.need)}</span> of {s.need} mocks done at 4 or more. Mocks are in the Course tab, at the end of each cycle and after the last one.
        </p>
      )}
      {s.cards.length > 0 && (
        <div className="mt-4">
          <p className="st-label mb-2">{s.state === 'cleared' ? 'Lectures that got you here' : 'Counted so far'}</p>
          <ul className="flex flex-wrap gap-1.5">
            {s.cards.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => open({ type: 'item', itemId: i.id })} className="flex min-h-8 items-center gap-1.5 rounded-lg border border-jade/40 bg-jade/[0.07] px-2.5 text-sm hover:border-jade">
                  <CheckCircle2 size={13} className="text-jade" aria-hidden="true" /> {i.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {s.def.level && s.state !== 'cleared' && s.state !== 'locked' && (
        <p className="mt-3 text-sm text-ink-soft">
          <span className="num font-semibold text-ink">{left}</span> more lecture{left === 1 ? '' : 's'} to reach it.
        </p>
      )}
    </div>
  );
}

function StageDetail({ s, today }: { s: StageView; today: string }) {
  const { open } = useUI();
  const left = s.cards.filter((i) => !isLearned(i));
  const doing = left.filter((i) => i.status !== 'not-started');
  const shown = [...doing, ...left.filter((i) => i.status === 'not-started')].slice(0, 8);
  const cardWord = s.def.track === 'dsa' ? 'problems' : 'cards';
  return (
    <div className="rounded-xl border border-line-strong bg-surface-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="st-label">{s.state === 'cleared' ? 'Cleared' : s.state === 'locked' ? 'Locked · suggested later' : s.state === 'in-progress' ? 'In progress' : 'Ready to start'}</p>
          <h3 className="mt-1 text-lg font-semibold">{s.def.name}</h3>
          {s.def.blurb && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{s.def.blurb}</p>}
        </div>
        <div className="flex items-center gap-3">
          <Stars n={s.stars} size={16} />
          <Badge tone="violet">
            <Sparkles size={11} aria-hidden="true" /> {s.xp} XP
          </Badge>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <dt className="st-label">Learned</dt>
          <dd className="num text-lg">
            {s.learned}
            <span className="text-sm text-ink-muted">/{s.need}</span>
          </dd>
        </div>
        <div>
          <dt className="st-label">Left to clear</dt>
          <dd className="num text-lg">{Math.max(0, s.need - s.learned)}</dd>
        </div>
        <div>
          <dt className="st-label">Independent</dt>
          <dd className="num text-lg">{s.independent}</dd>
        </div>
        <div>
          <dt className="st-label">{s.state === 'cleared' ? 'Cleared on' : 'Due'}</dt>
          <dd className={cn('num text-lg', s.overdue && 'text-rose')}>{formatDay(s.clearedOn ?? s.due, today)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-ink-muted">
        ★ clear it ({s.def.quota ? `${s.need} ${cardWord} solved` : `every ${s.def.itemIds ? 'item' : 'card'} at least understood`}) · ★★ half of them done independently · ★★★ all of them independent and past their day-7 revision.
        {s.def.quota ? ` ${s.cards.length} ${cardWord} in these topics; any ${s.need} count.` : ''}
      </p>
      {s.state !== 'cleared' && shown.length > 0 && (
        <div className="mt-4">
          <p className="st-label mb-2">{doing.length ? 'Pick up where you are' : 'Start with'}</p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {shown.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => open({ type: 'item', itemId: i.id })} className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-sm hover:border-line-strong">
                  <span className="truncate">{i.title}</span>
                  <StatusBadge item={i} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function CampaignMap({ t, today }: { t: TrackView; today: string }) {
  const [sel, setSel] = useState<string | undefined>(() => t.next?.def.id);
  const selected = t.stages.find((s) => s.def.id === sel);
  return (
    <div className="flex flex-col gap-4">
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label={`${TRACK_LABEL[t.track]} stages`}>
        {t.stages.map((s) => (
          <li key={s.def.id} className="relative">
            <StageNode s={s} today={today} selected={sel === s.def.id} onSelect={() => setSel(sel === s.def.id ? undefined : s.def.id)} />
          </li>
        ))}
      </ol>
      {selected && (selected.def.track === 'hld' ? <LevelDetail s={selected} today={today} /> : <StageDetail s={selected} today={today} />)}
    </div>
  );
}

function PaceLine({ t, p }: { t: TrackView; p: PaceView }) {
  const meta = PACE_META[p.pace];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{TRACK_LABEL[t.track]}</span>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>
      <Bar value={t.progress} tone={TONE[t.track]} label={`${TRACK_LABEL[t.track]} campaign progress`} />
      <p className="text-[11px] text-ink-muted">
        <span className="num text-ink-soft">
          {t.done}/{t.need}
        </span>{' '}
        · {t.cleared}/{t.stages.length} stages · needs <span className="num text-ink-soft">{fmt1(p.needPerWeek)}</span>/wk, you do <span className="num text-ink-soft">{fmt1(p.recentPerWeek)}</span>/wk
        {p.finish && p.pace !== 'done' ? <> · finish ≈ {monthYear(p.finish)}</> : null}
      </p>
    </div>
  );
}

function Header({ views, paces, today }: { views: TrackView[]; paces: PaceView[]; today: string }) {
  const { state } = useStore();
  const goal = campaignGoal(state);
  const need = views.reduce((a, t) => a + t.need, 0);
  const done = views.reduce((a, t) => a + t.done, 0);
  const cleared = views.reduce((a, t) => a + t.cleared, 0);
  const stages = views.reduce((a, t) => a + t.stages.length, 0);
  const end = goal?.target ?? CAMPAIGN_END;
  const nexts = views.map((t) => t.next).filter((s): s is StageView => !!s);
  return (
    <section className="st-panel relative overflow-hidden p-5">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_220px_at_0%_0%,rgba(59,130,246,0.14),transparent),radial-gradient(600px_220px_at_100%_0%,rgba(139,92,246,0.16),transparent)]" aria-hidden="true" />
      <div className="relative grid gap-5 lg:grid-cols-3">
        <div className="flex items-center gap-4">
          <Ring value={need ? done / need : 0} size={84} stroke={5} label={`Campaign ${Math.round((done / (need || 1)) * 100)}% done`}>
            <span className="num text-xl font-semibold">{Math.round((done / (need || 1)) * 100)}%</span>
          </Ring>
          <div>
            <p className="st-label flex items-center gap-1.5 text-violet-soft">
              <MapIcon size={12} aria-hidden="true" /> Campaign
            </p>
            <h2 className="mt-1 text-lg font-semibold leading-snug">{goal?.title ?? 'System Design & DSA for interviews'}</h2>
            <p className="text-sm text-ink-muted">
              <span className="num text-ink-soft">{cleared}</span>/{stages} stages cleared · <span className="num text-ink-soft">{Math.max(0, diffDays(today, end))}</span> days left
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {views.map((t, n) => (
            <PaceLine key={t.track} t={t} p={paces[n]} />
          ))}
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2/60 p-3">
          <p className="st-label flex items-center gap-1.5">
            <Target size={12} aria-hidden="true" /> Next unlock
          </p>
          {nexts.length ? (
            nexts.map((s) => (
              <p key={s.def.id} className="text-sm">
                <span className="num font-semibold text-ink">{s.need - s.learned}</span> more {s.def.track === 'dsa' ? 'problem' : s.def.mocks ? 'good mock' : 'lecture'}
                {s.need - s.learned === 1 ? '' : 's'} to clear <span className="font-medium">{s.def.name}</span>{' '}
                <span className="text-xs text-violet-soft">+{s.xp} XP</span>
              </p>
            ))
          ) : (
            <p className="text-sm text-ink-soft">Every stage is cleared. Legend.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function Columns({ rows, tone }: { rows: Bucket[]; tone: 'arc' | 'violet' }) {
  const max = Math.max(1, ...rows.map((r) => r.learned));
  return (
    <div className="flex h-28 items-end gap-1.5" role="img" aria-label={rows.map((r) => `${r.label}: ${r.learned}`).join(', ')}>
      {rows.map((r) => (
        <div key={r.start} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="num text-[10px] text-ink-muted">{r.learned || ''}</span>
          <div
            className={cn('w-full rounded-t', r.learned === 0 ? 'bg-surface-3' : tone === 'arc' ? 'bg-arc-soft' : 'bg-violet-soft', !r.current && r.learned > 0 && 'opacity-50')}
            style={{ height: `${Math.max(3, (r.learned / max) * 80)}px` }}
            title={`${r.label}: ${r.learned} learned · ${r.steps} steps · ${r.revisions} revisions`}
          />
          <span className={cn('w-full truncate text-center text-[10px]', r.current ? 'text-ink' : 'text-ink-faint')}>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

function YearLine({ rows, tone, finish }: { rows: Bucket[]; tone: 'arc' | 'violet'; finish?: string }) {
  const W = 360;
  const H = 180;
  const L = 28;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.planned, r.total)));
  const x = (n: number) => (rows.length < 2 ? L : L + (n / (rows.length - 1)) * (W - L - 14));
  const y = (v: number) => H - 22 - (v / max) * (H - 40);
  const plan = rows.map((r, n) => `${x(n)},${y(r.planned)}`).join(' ');
  const past = rows.filter((r) => !r.future);
  const actual = past.map((r, n) => `${x(n)},${y(r.total)}`).join(' ');
  const last = past[past.length - 1];
  const color = tone === 'arc' ? 'rgb(var(--c-arc-soft))' : 'rgb(var(--c-violet-soft))';
  const every = rows.length > 8 ? 2 : 1;
  const ticks = [0, Math.round(max / 2), max];
  return (
    <figure className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Cumulative learned against the plan: ${last?.total ?? 0} now, ${rows[rows.length - 1]?.planned ?? 0} planned by the end`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} stroke="rgb(var(--c-surface-3))" strokeWidth="1" />
            <text x={L - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="rgb(var(--c-ink-muted))">
              {v}
            </text>
          </g>
        ))}
        <polyline points={plan} fill="none" stroke="rgb(var(--c-ink-muted))" strokeWidth="1.5" strokeDasharray="4 3" />
        <polyline points={actual} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
        {last && (
          <>
            <circle cx={x(past.length - 1)} cy={y(last.total)} r="4" fill={color} />
            <text x={x(past.length - 1) + 6} y={y(last.total) - 6} fontSize="10" fill={color}>
              {last.total}
            </text>
          </>
        )}
        {rows.map((r, n) =>
          n % every === 0 || n === rows.length - 1 ? (
            <text key={r.start} x={x(n)} y={H - 6} textAnchor="middle" fontSize="9" fill={r.current ? 'rgb(var(--c-ink))' : 'rgb(var(--c-ink-muted))'}>
              {r.label}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className="flex flex-wrap gap-3 text-[11px] text-ink-muted">
        <span>┅ plan (stage due dates)</span>
        <span style={{ color }}>━ you</span>
        {finish && <span>at your recent pace you finish ≈ {monthYear(finish)}</span>}
      </figcaption>
    </figure>
  );
}

function Progress({ views, paces, today }: { views: TrackView[]; paces: PaceView[]; today: string }) {
  const { state } = useStore();
  const [span, setSpan] = useState<Span>('week');
  return (
    <Panel
      title="Progress over time"
      action={
        <Segmented
          size="sm"
          label="Period"
          value={span}
          onChange={setSpan}
          options={[
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {views.map((t, n) => {
          const rows = buckets(state, t, span, today);
          const cur = rows.find((r) => r.current);
          const prev = rows.filter((r) => !r.current && !r.future).slice(-4);
          const avg = prev.length ? prev.reduce((a, r) => a + r.learned, 0) / prev.length : 0;
          const p = paces[n];
          const streak = weekStreak(state, t.track, p.needPerWeek, today);
          // Stages due this month or next.
          const months = [today.slice(0, 7), addMonths(today, 1).slice(0, 7)];
          const monthStages = t.stages.filter((s) => months.includes(s.due.slice(0, 7)));
          return (
            <div key={t.track} className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">{TRACK_LABEL[t.track]}</h3>
                <span className="text-xs text-ink-muted">
                  <span className="num text-ink-soft">{p.remaining}</span> left · <span className="num text-ink-soft">{p.weeksLeft}</span> weeks to go
                </span>
              </div>
              {span === 'year' ? (
                <YearLine rows={rows} tone={TONE[t.track]} finish={p.pace !== 'done' ? p.finish : undefined} />
              ) : (
                <Columns rows={rows} tone={TONE[t.track]} />
              )}
              {span !== 'year' && cur && (
                <dl className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-surface-2/60 p-2.5 text-center">
                  <div>
                    <dt className="st-label">{span === 'week' ? 'This week' : 'This month'}</dt>
                    <dd className="num text-base">{cur.learned}</dd>
                    <dd className={cn('text-[10px]', cur.learned >= avg ? 'text-jade' : 'text-ink-faint')}>
                      {avg ? `${cur.learned >= avg ? '▲' : '▼'} vs avg ${fmt1(avg)}` : 'learned'}
                    </dd>
                  </div>
                  <div>
                    <dt className="st-label">{t.track === 'hld' ? 'Study logged' : 'Steps ticked'}</dt>
                    <dd className="num text-base">{cur.steps}</dd>
                  </div>
                  <div>
                    <dt className="st-label">Revisions</dt>
                    <dd className="num text-base">{cur.revisions}</dd>
                  </div>
                </dl>
              )}
              {span === 'week' && (
                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  Last 4 weeks at {Math.max(1, Math.ceil(p.needPerWeek))}+/wk:
                  {streak.last4.map((ok, k) => (
                    <span key={k} className={cn('h-3 w-3 rounded-sm', ok ? (t.track === 'hld' ? 'bg-arc-soft' : 'bg-violet-soft') : 'bg-surface-3')} aria-label={ok ? 'met' : 'missed'} />
                  ))}
                  {streak.streak > 0 && <span className="text-jade">🔥 {streak.streak}-week streak</span>}
                </p>
              )}
              {span === 'month' && (
                <div className="text-xs text-ink-muted">
                  {monthStages.length ? (
                    <ul className="flex flex-col gap-1">
                      {monthStages.map((s) => (
                        <li key={s.def.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            Due {formatDay(s.due, today)} · {s.def.name}
                          </span>
                          <span className={cn('num', s.state === 'cleared' ? 'text-jade' : 'text-ink-soft')}>{s.state === 'cleared' ? 'cleared' : `${s.need - s.learned} left`}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No stage is due this month or next. Keep chipping at {t.next?.def.name ?? 'the map'}.</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function History({ views, today }: { views: TrackView[]; today: string }) {
  const list = clearedHistory(views);
  return (
    <Panel title="Hall of fame">
      {list.length ? (
        <ol className="flex flex-col gap-2">
          {list.map((s) => (
            <li key={s.def.id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-2/60 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <Trophy size={14} className="shrink-0" style={{ color: GOLD }} aria-hidden="true" />
                <span className="truncate text-sm">
                  {TRACK_LABEL[s.def.track]} · {s.def.name}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-3 text-xs text-ink-muted">
                <Stars n={s.stars} size={11} />
                <span className="num text-violet-soft">+{s.xp} XP</span>
                {s.clearedOn && <span>{formatDay(s.clearedOn, today)}</span>}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Flag size={14} aria-hidden="true" /> Your first cleared stage lands here, with its date, stars and XP.
        </p>
      )}
    </Panel>
  );
}

export function MilestoneSetup() {
  const { state, today, act } = useStore();
  const [open, setOpen] = useState(false);
  const plan = useMemo(() => stageMilestonePlan(state, today), [state, today]);
  if (!plan.goalId || (!plan.add.length && !plan.replace.length)) return null;
  const titleOf = (id: string) => [...plan.add, ...(state.lifePlan?.milestones ?? [])].find((m) => m.id === id)?.title ?? id;
  return (
    <section className="st-panel flex flex-wrap items-center justify-between gap-3 p-4" style={{ borderColor: 'rgba(251,191,36,0.3)' }}>
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="text-sm font-medium">Your goal still has the old milestones</p>
        <p className="text-xs text-ink-muted">
          Swap {plan.replace.length} old one{plan.replace.length === 1 ? '' : 's'} for {plan.add.length} new one{plan.add.length === 1 ? '' : 's'} that follow your course and DSA stages. They show on Overview, Year and Goals, and tick themselves.
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Review and replace
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Replace the old milestones"
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                act((s, c) => applyStageMilestones(s, c.today), { success: `${plan.replace.length} old removed, ${plan.add.length} new added` });
                setOpen(false);
              }}
            >
              Remove {plan.replace.length}, add {plan.add.length}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="st-label mb-2">Removed ({plan.replace.length})</p>
            <ul className="flex flex-col gap-1 text-sm text-ink-soft">
              {plan.replace.map((m) => (
                <li key={m.id} className="flex justify-between gap-2">
                  <span className="truncate line-through decoration-ink-faint">{m.title}</span>
                  <span className="num shrink-0 text-xs text-ink-faint">{m.doneAt ? 'done' : m.due}</span>
                </li>
              ))}
              {!plan.replace.length && <li className="text-ink-muted">None</li>}
            </ul>
          </div>
          <div>
            <p className="st-label mb-2">Added ({plan.add.length})</p>
            <ul className="flex flex-col gap-1 text-sm">
              {plan.add.map((m) => (
                <li key={m.id} className="flex justify-between gap-2">
                  <span className="truncate">{m.title}</span>
                  <span className="num shrink-0 text-xs text-ink-muted">{m.due}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {plan.repoint.length > 0 && (
          <div className="mt-4">
            <p className="st-label mb-2">Waits on a stage instead ({plan.repoint.length})</p>
            <ul className="flex flex-col gap-1 text-sm text-ink-soft">
              {plan.repoint.map((r) => (
                <li key={r.id}>
                  {r.title}: after <span className="line-through decoration-ink-faint">{r.from.map((id) => titleOf(id)).join(', ')}</span> → after {r.to.map((id) => titleOf(id)).join(', ')}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-4 text-xs text-ink-muted">Removed milestones can’t be brought back. The cards and progress behind them stay. Low-Level Design and mock-interview milestones stay too. Week priorities and planner tasks that pointed at a removed milestone are cleared. Due dates can be changed on the Goals page.</p>
      </Modal>
    </section>
  );
}

export function Campaign() {
  const { state, today } = useStore();
  const [track, setTrack] = useState<Track>('hld');
  const views = useMemo(() => (['hld', 'dsa'] as const).map((t) => trackView(state, t, today)), [state, today]);
  const paces = useMemo(() => views.map((t) => paceOf(state, t, today)), [state, views, today]);
  const t = views.find((v) => v.track === track)!;
  return (
    <div className="flex flex-col gap-5">
      <Header views={views} paces={paces} today={today} />
      <MilestoneSetup />
      <Panel
        title={`${TRACK_LABEL[track]} map · ${t.cleared}/${t.stages.length} cleared`}
        action={
          <Segmented
            size="sm"
            label="Track"
            value={track}
            onChange={setTrack}
            options={[
              { value: 'hld', label: 'System Design' },
              { value: 'dsa', label: 'DSA' },
            ]}
          />
        }
      >
        <CampaignMap key={track} t={t} today={today} />
      </Panel>
      <Progress views={views} paces={paces} today={today} />
      <History views={views} today={today} />
    </div>
  );
}

/** Dashboard: pace and the next unlock, one line per track. */
export function CampaignCard() {
  const { state, today } = useStore();
  const { navigate } = useUI();
  const views = useMemo(() => (['hld', 'dsa'] as const).map((t) => trackView(state, t, today)), [state, today]);
  const paces = useMemo(() => views.map((t) => paceOf(state, t, today)), [state, views, today]);
  return (
    <Panel
      title="Campaign"
      action={
        <Button variant="link" size="xs" className="-mr-2" onClick={() => navigate('campaign')}>
          Open map <ArrowRight size={12} aria-hidden="true" />
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {views.map((t, n) => (
          <div key={t.track} className="flex flex-col gap-1.5">
            <PaceLine t={t} p={paces[n]} />
            {t.next && (
              <p className="text-xs text-ink-soft">
                Next: <span className="num font-semibold text-ink">{t.next.need - t.next.learned}</span> more to clear {t.next.def.name} <span className="text-violet-soft">+{t.next.xp} XP</span>
              </p>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
