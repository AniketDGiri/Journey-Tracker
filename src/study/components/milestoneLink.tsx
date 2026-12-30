import { useMemo, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { DOMAINS, type Domain } from '../domain/types';
import { DOMAIN_META } from '../domain/catalog';
import { hiddenTopicIds, shownItems } from '../domain/tracks';
import type { MilestoneLink } from '../domain/lifePlan';
import { linkProgress } from '../engine/careerLinks';
import { evaluateGoals } from '../engine/plan';
import { isLearned } from '../engine/revision';
import { formatDay, monthYear, startOfWeek } from '../lib/date';
import { cn } from '../lib/cn';

/**
 * Links a milestone to study work it stands for (a topic, items, Week Plan goals, or a count),
 * so it completes from the study records. Shows the progress that link has right now.
 */

type Kind = 'none' | MilestoneLink['kind'];

const KINDS: { id: Kind; label: string }[] = [
  { id: 'none', label: 'Not linked: I tick it myself' },
  { id: 'topic', label: 'A skill-tree topic, fully learned' },
  { id: 'items', label: 'Specific items, learned' },
  { id: 'studyGoals', label: 'Week Plan goals, done' },
  { id: 'count', label: 'A number of items or questions' },
];

export function MilestoneLinkEditor({ value, onChange }: { value: MilestoneLink | null; onChange: (l: MilestoneLink | null) => void }) {
  const { state, today } = useStore();
  const kind: Kind = value?.kind ?? 'none';
  const hidden = useMemo(() => hiddenTopicIds(state), [state]);
  const topics = state.topics.filter((t) => !hidden.has(t.id) || (value?.kind === 'topic' && value.topicId === t.id));
  // A System Design level or a plan milestone can only be linked by its own milestone.
  const kinds = value?.kind === 'plan' ? [{ id: 'plan' as Kind, label: 'Your study plan: it ticks itself' }] : value?.kind === 'stage' ? [{ id: 'stage' as Kind, label: 'A System Design level' }] : KINDS;
  const pick = (k: Kind) => {
    if (k === 'stage' || k === 'plan') return;
    if (k === 'none') return onChange(null);
    if (k === 'topic') return onChange({ kind: 'topic', topicId: topics[0]?.id ?? '' });
    if (k === 'items') return onChange({ kind: 'items', itemIds: [] });
    if (k === 'studyGoals') return onChange({ kind: 'studyGoals', goalIds: [] });
    onChange({ kind: 'count', what: 'learned', domain: 'dsa', count: 20, since: today });
  };
  const preview = value && (value.kind !== 'items' || value.itemIds.length) && (value.kind !== 'studyGoals' || value.goalIds.length) ? linkProgress(state, value, today) : undefined;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2/40 p-2.5">
      <label className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <BookOpen size={13} aria-hidden="true" /> Counts from my study work
        <select className="st-input h-8 min-w-0 flex-1 text-sm" value={kind} onChange={(e) => pick(e.target.value as Kind)} aria-label="Link to study work">
          {kinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>

      {value?.kind === 'topic' && (
        <select className="st-input h-9 w-full text-sm" value={value.topicId} onChange={(e) => onChange({ kind: 'topic', topicId: e.target.value })} aria-label="Topic">
          {DOMAINS.map((d) => (
            <optgroup key={d} label={DOMAIN_META[d].label}>
              {topics
                .filter((t) => t.domain === d)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}

      {value?.kind === 'items' && <ItemsPicker ids={value.itemIds} onChange={(itemIds) => onChange({ kind: 'items', itemIds })} />}

      {value?.kind === 'studyGoals' && <StudyGoalsPicker ids={value.goalIds} onChange={(goalIds) => onChange({ kind: 'studyGoals', goalIds })} />}

      {value?.kind === 'count' && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input
            type="number"
            min={1}
            className="st-input num h-9 w-20"
            value={value.count}
            onChange={(e) => onChange({ ...value, count: Math.max(1, Number(e.target.value) || 1) })}
            aria-label="How many"
          />
          <select className="st-input h-9 w-44" value={value.what} onChange={(e) => onChange({ ...value, what: e.target.value as 'learned' | 'questions' })} aria-label="What">
            <option value="learned">items learned</option>
            <option value="questions">questions answered</option>
          </select>
          <span className="text-xs text-ink-muted">in</span>
          <select className="st-input h-9 w-44" value={value.domain} onChange={(e) => onChange({ ...value, domain: e.target.value as Domain | 'all' })} aria-label="Subject">
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN_META[d].label}
              </option>
            ))}
            <option value="all">All subjects</option>
          </select>
          <span className="text-xs text-ink-muted">from</span>
          <input type="date" className="st-input num h-9 w-40" value={value.since} onChange={(e) => e.target.value && onChange({ ...value, since: e.target.value })} aria-label="Counting from" />
        </div>
      )}

      {preview && (
        <p className="flex items-center gap-2 text-[11px] text-ink-muted">
          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-3">
            <span className="block h-full rounded-full bg-jade" style={{ width: `${preview.progress * 100}%` }} />
          </span>
          Now: {preview.detail}
          {preview.done && <span className="text-jade">· done</span>}
        </p>
      )}
    </div>
  );
}

function ItemsPicker({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { state } = useStore();
  const [q, setQ] = useState('');
  const chosen = ids.map((id) => state.items.find((i) => i.id === id)).filter((i): i is NonNullable<typeof i> => !!i);
  const needle = q.trim().toLowerCase();
  const results = needle
    ? shownItems(state).filter((i) => !ids.includes(i.id) && i.title.toLowerCase().includes(needle)).slice(0, 8)
    : [];
  return (
    <div className="flex flex-col gap-2">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {chosen.map((i) => (
            <li key={i.id} className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border pl-2.5 text-xs', isLearned(i) ? 'border-jade/50 text-jade' : 'border-line-strong text-ink-soft')}>
              <span className="max-w-[200px] truncate">{i.title}</span>
              <button type="button" onClick={() => onChange(ids.filter((x) => x !== i.id))} aria-label={`Remove ${i.title}`} className="grid h-7 w-7 place-items-center text-ink-faint hover:text-ink">
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input className="st-input h-9 w-full text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your items to add (problems, concepts, designs)" aria-label="Search items" />
      {results.length > 0 && (
        <ul className="flex flex-col rounded-lg border border-line">
          {results.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => (onChange([...ids, i.id]), setQ(''))} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-surface-2">
                <span className="text-[10px] uppercase text-ink-faint">{DOMAIN_META[i.domain].short}</span>
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
                {isLearned(i) && <span className="text-[10px] text-jade">learned</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StudyGoalsPicker({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { state, today } = useStore();
  const views = evaluateGoals(state, today).filter((v) => ids.includes(v.goal.id) || v.status !== 'done');
  const when = (v: (typeof views)[number]) =>
    v.goal.period === 'day' ? formatDay(v.goal.start, today) : v.goal.period === 'week' ? `Week of ${formatDay(startOfWeek(v.goal.start))}` : monthYear(v.goal.start);
  if (!views.length) return <p className="text-xs text-ink-muted">No open Week Plan goals. Plan study items in Week Plan first, then link them here.</p>;
  return (
    <ul className="flex max-h-48 flex-col overflow-y-auto rounded-lg border border-line">
      {views.map((v) => (
        <li key={v.goal.id}>
          <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm hover:bg-surface-2">
            <input type="checkbox" checked={ids.includes(v.goal.id)} onChange={(e) => onChange(e.target.checked ? [...ids, v.goal.id] : ids.filter((x) => x !== v.goal.id))} />
            <span className="min-w-0 flex-1 truncate">{v.title}</span>
            <span className="shrink-0 text-[10px] text-ink-muted">{when(v)}</span>
            {v.status === 'done' && <span className="text-[10px] text-jade">done</span>}
          </label>
        </li>
      ))}
    </ul>
  );
}
