import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { CalendarPlus, Check, Flag, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { Difficulty, Domain, PracticeItem, Topic } from '../domain/types';
import { CONCEPT_LEVELS, questionXp, type ConceptLevel, type Question, type QuestionPriority } from '../domain/questions';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { addQuestion, answerQuestionOn, conceptLevel, deleteQuestion, isReady, questionsOf, setAnswered, toggleConceptKnown, updateQuestion, type QuestionInput } from '../engine/questions';
import { DoneOnButton } from './DoneOn';
import { grantedFor } from '../engine/progression';
import { formatDay, monthYear, startOfWeek } from '../lib/date';
import { evaluateGoals, type GoalView } from '../engine/plan';
import { cn } from '../lib/cn';
import { Bar, Button, Empty, Segmented } from './ui';
import { DiffDot } from './bits';
import { SystemTag, SystemWindow } from './system';

type Filter = 'all' | 'open' | 'ready' | 'answered';
type Sort = 'newest' | 'ready' | 'hard' | 'priority';

interface Draft {
  text: string;
  topicId: string;
  difficulty: Difficulty;
  priority: QuestionPriority;
  source: string;
  concepts: QuestionInput['concepts'];
  /** Answered on this day ('' = still open). */
  answeredOn: string;
}

const blank = (topicId = ''): Draft => ({ text: '', topicId, difficulty: 'medium', priority: 'normal', source: '', concepts: [], answeredOn: '' });
const DIFF_RANK: Record<Difficulty, number> = { hard: 0, medium: 1, easy: 2 };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function LevelDot({ level }: { level: ConceptLevel }) {
  return <span aria-hidden="true" className={cn('h-[7px] w-[7px] shrink-0 rounded-full', CONCEPT_LEVELS[level].dot)} />;
}

/** DSA / System Design → Questions: what you're stuck on, and the concepts that unlock each answer. */
export function QuestionsTab({ domain, topics }: { domain: Domain; topics: Topic[] }) {
  const { state, act, today } = useStore();
  const { open } = useUI();
  const [composer, setComposer] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState<Draft>(blank);
  const [conceptText, setConceptText] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState('all');
  const [diff, setDiff] = useState<Difficulty | 'all'>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [menu, setMenu] = useState<string>();

  const items = useMemo(() => new Map(state.items.map((i) => [i.id, i])), [state.items]);
  // Only items under visible topics (e.g. not the hidden Java track).
  const own = useMemo(() => { const shown = new Set(topics.map((t) => t.id)); return state.items.filter((i) => i.domain === domain && shown.has(i.topicId)); }, [state.items, domain, topics]);
  const topicName = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);
  const all = useMemo(() => questionsOf(state, domain), [state, domain]);

  // Open plan entries per question (Week Plan), soonest first.
  const plans = useMemo(() => {
    const m = new Map<string, GoalView[]>();
    for (const v of evaluateGoals(state, today)) {
      if (!v.goal.questionId || v.status === "done") continue;
      m.set(v.goal.questionId, [...(m.get(v.goal.questionId) ?? []), v].sort((a, b) => a.windowStart.localeCompare(b.windowStart)));
    }
    return m;
  }, [state, today]);
  const planLabel = (v: GoalView) =>
    v.goal.period === "day" ? formatDay(v.goal.start, today) : v.goal.period === "week" ? (v.goal.start === startOfWeek(today) ? "This week" : `Week of ${formatDay(v.goal.start)}`) : monthYear(v.goal.start);
  const plan = (x: Question) => {
    setMenu(undefined);
    open({ type: "plan", questionId: x.id });
  };

  const answered = all.filter((x) => x.answeredAt).length;
  const ready = all.filter((x) => isReady(x, items)).length;
  const open_ = all.length - answered;
  const xp = all.reduce((n, x) => n + grantedFor(state, 'question', x.id), 0);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = all.filter((x) => {
      if (filter === 'open' && x.answeredAt) return false;
      if (filter === 'answered' && !x.answeredAt) return false;
      if (filter === 'ready' && !isReady(x, items)) return false;
      if (topic !== 'all' && (x.topicId ?? '') !== topic) return false;
      if (diff !== 'all' && x.difficulty !== diff) return false;
      const hay = `${x.text} ${topicName.get(x.topicId ?? '') ?? ''} ${x.source ?? ''} ${x.concepts.map((c) => c.name).join(' ')}`.toLowerCase();
      return !needle || hay.includes(needle);
    });
    const newest = (a: Question, b: Question) => b.createdAt.localeCompare(a.createdAt) || b.updatedAt.localeCompare(a.updatedAt);
    const by: Record<Sort, (a: Question, b: Question) => number> = {
      newest,
      ready: (a, b) => Number(isReady(b, items)) - Number(isReady(a, items)) || Number(!!a.answeredAt) - Number(!!b.answeredAt) || newest(a, b),
      hard: (a, b) => DIFF_RANK[a.difficulty] - DIFF_RANK[b.difficulty] || newest(a, b),
      priority: (a, b) => Number(b.priority === 'high') - Number(a.priority === 'high') || Number(!!a.answeredAt) - Number(!!b.answeredAt) || newest(a, b),
    };
    return list.sort(by[sort]);
  }, [all, filter, q, topic, diff, sort, items, topicName]);

  // ── Composer ──
  const startNew = () => {
    setEditing(undefined);
    setDraft(blank(topic === 'all' ? '' : topic));
    setConceptText('');
    setComposer(true);
  };
  const startEdit = (x: Question) => {
    setEditing(x.id);
    setDraft({ text: x.text, topicId: x.topicId ?? '', difficulty: x.difficulty, priority: x.priority, source: x.source ?? '', concepts: x.concepts.map((c) => ({ ...c })), answeredOn: x.answeredAt ?? '' });
    setConceptText('');
    setComposer(true);
    setMenu(undefined);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const close = () => {
    setComposer(false);
    setEditing(undefined);
  };
  const addConcept = (name: string, item?: PracticeItem) => {
    const n = (item?.title ?? name).trim();
    if (!n) return;
    // Typing an item's exact title links it, so its progress shows.
    const match = item ?? own.find((i) => i.title.toLowerCase() === n.toLowerCase());
    const key = match?.id ?? n.toLowerCase();
    setConceptText('');
    if (draft.concepts.some((c) => (c.itemId ?? c.name.toLowerCase()) === key)) return;
    setDraft((d) => ({ ...d, concepts: [...d.concepts, match ? { name: match.title, itemId: match.id } : { name: n }] }));
  };
  const conceptKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    addConcept(conceptText);
  };
  const picked = new Set(draft.concepts.map((c) => c.itemId).filter(Boolean));
  const needle = conceptText.trim().toLowerCase();
  const pool = own.filter((i) => !picked.has(i.id));
  const suggestions = (needle ? pool.filter((i) => i.title.toLowerCase().includes(needle)) : pool.filter((i) => !draft.topicId || i.topicId === draft.topicId)).slice(0, 8);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input: QuestionInput = { domain, topicId: draft.topicId || undefined, text: draft.text, difficulty: draft.difficulty, priority: draft.priority, source: draft.source, concepts: draft.concepts };
    const on = draft.answeredOn && draft.answeredOn <= today ? draft.answeredOn : '';
    const when = on ? (on === today ? 'today' : formatDay(on, today)) : '';
    if (editing) {
      const was = all.find((x) => x.id === editing)?.answeredAt;
      const moved = !!on && on !== was;
      if (act((s, ctx) => { const next = updateQuestion(s, editing, input, ctx); return moved ? answerQuestionOn(next, editing, on, ctx) : next; }, { success: moved ? `Question updated · answered ${when}` : 'Question updated' })) close();
    } else if (act((s, ctx) => { const r = addQuestion(s, input, ctx); return on ? answerQuestionOn(r.state, r.id, on, ctx) : r.state; }, { success: on ? `Question added · answered ${when}` : 'Question added to the log' })) {
      setDraft(blank(draft.topicId));
      setConceptText('');
    }
  };

  const toggle = (x: Question) =>
    act((s, ctx) => setAnswered(s, x.id, !x.answeredAt, ctx), { success: x.answeredAt ? `Reopened · ${x.text}` : `Question cleared · ${x.text}` });
  const remove = (x: Question) => {
    setMenu(undefined);
    if (window.confirm(`Delete this question?\n\n“${x.text}”${x.answeredAt ? `\n\nThe ${grantedFor(state, 'question', x.id)} XP it earned is taken back.` : ''}`))
      act((s, ctx) => deleteQuestion(s, x.id, ctx), { success: 'Question deleted' });
  };

  const counts: Record<Filter, number> = { all: all.length, open: open_, ready, answered };

  return (
    <div className="flex flex-col gap-4">
      {/* Log status */}
      <SystemWindow label="Question log" className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <SystemTag>QUESTION LOG</SystemTag>
          <p className="mt-2 text-sm text-ink-soft">
            Every question you can’t answer yet is a locked gate. Learn the concepts behind it, then clear it for <span className="num text-arc-soft">XP</span>.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <div className="w-40 shrink-0">
              <Bar value={all.length ? answered / all.length : 0} tone="arc" label={`${answered} of ${all.length} answered`} />
            </div>
            <span className="num whitespace-nowrap text-xs text-ink-soft">
              {answered}/{all.length} answered
            </span>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-4 lg:px-4">
          <div>
            <dt className="st-label">Open</dt>
            <dd className="num mt-1 text-lg font-semibold">{open_}</dd>
          </div>
          <div>
            <dt className="st-label">Ready</dt>
            <dd className={cn('num mt-1 text-lg font-semibold', ready > 0 && 'text-violet-soft')}>{ready}</dd>
          </div>
          <div>
            <dt className="st-label">XP earned</dt>
            <dd className="num mt-1 text-lg font-semibold text-arc-soft">{xp.toLocaleString()}</dd>
          </div>
        </dl>
        <Button variant="primary" size="sm" className="self-start lg:self-center" aria-expanded={composer && !editing} onClick={() => (composer && !editing ? close() : startNew())}>
          <Plus size={14} aria-hidden="true" /> Add question
        </Button>
      </SystemWindow>

      {/* Composer */}
      {composer && (
        <form onSubmit={submit} className="st-panel flex animate-rise flex-col gap-4 border-violet/40 p-4 sm:p-5" aria-label={editing ? 'Edit question' : 'New question'}>
          <div className="flex items-center justify-between gap-2">
            <p className="num text-xs tracking-[0.18em] text-violet-soft">[ {editing ? 'EDIT QUESTION' : 'NEW QUESTION'} ]</p>
            <button type="button" className="rounded-md p-1 text-ink-muted hover:text-ink" onClick={close} aria-label="Close">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-soft">What are you stuck on?</span>
            <textarea
              className="st-input min-h-[76px] resize-y py-2.5 leading-relaxed"
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              placeholder="e.g. Why does Kafka only guarantee ordering within a partition?"
              autoFocus
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-ink-soft">Topic</span>
              <select className="st-input" value={draft.topicId} onChange={(e) => setDraft({ ...draft, topicId: e.target.value })}>
                <option value="">No topic</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-ink-soft">Difficulty</span>
              <select className="st-input" value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as Difficulty })}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-ink-soft">Priority</span>
              <select className="st-input" value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as QuestionPriority })}>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-ink-soft">Where did it come up?</span>
              <input className="st-input" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} placeholder="Interview, work, video…" />
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-x-3 gap-y-1.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-ink-soft">{editing && all.find((x) => x.id === editing)?.answeredAt ? 'Answered on' : 'Already answered? Answered on'}</span>
              <input
                type="date"
                className="st-input num sm:w-44"
                max={today}
                value={draft.answeredOn}
                onChange={(e) => setDraft({ ...draft, answeredOn: e.target.value && e.target.value <= today ? e.target.value : e.target.value ? today : '' })}
                aria-label="Answered on"
              />
            </label>
            {draft.answeredOn && !(editing && all.find((x) => x.id === editing)?.answeredAt) && (
              <Button type="button" variant="ghost" size="sm" className="h-10" onClick={() => setDraft({ ...draft, answeredOn: '' })}>
                Clear
              </Button>
            )}
            <span className="basis-full text-[11px] text-ink-muted">
              {editing && all.find((x) => x.id === editing)?.answeredAt
                ? 'Pick another day to move the answer (and its XP) there. To reopen it, untick it in the list.'
                : draft.answeredOn
                  ? `Saved as answered ${draft.answeredOn === today ? 'today' : formatDay(draft.answeredOn, today).toLowerCase()}: its XP counts on that day.`
                  : 'Solved this earlier? Pick the day and it’s saved as answered then. Leave empty if it’s still open.'}
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            <label htmlFor={`qc-${domain}`} className="text-xs font-medium text-ink-soft">
              Concepts to learn before I can answer this <span className="font-normal text-ink-muted">· type your own or pick from your items</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id={`qc-${domain}`}
                className="st-input min-w-0 flex-[1_1_240px]"
                value={conceptText}
                onChange={(e) => setConceptText(e.target.value)}
                onKeyDown={conceptKey}
                placeholder="Type a concept and press Enter"
              />
              <Button type="button" variant="secondary" size="sm" className="h-10" disabled={!conceptText.trim()} onClick={() => addConcept(conceptText)}>
                <Plus size={14} aria-hidden="true" /> Add concept
              </Button>
            </div>
            {draft.concepts.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Selected concepts">
                {draft.concepts.map((c, k) => (
                  <li key={c.itemId ?? c.name} className="inline-flex min-h-[34px] items-center gap-2 rounded-full border border-violet/60 bg-violet/15 pl-3 text-xs font-medium text-ink">
                    <LevelDot level={conceptLevel({ id: '', ...c }, items)} />
                    {c.name}
                    <button
                      type="button"
                      className="grid h-8 w-8 place-items-center rounded-full text-ink-muted hover:text-ink"
                      aria-label={`Remove concept ${c.name}`}
                      onClick={() => setDraft({ ...draft, concepts: draft.concepts.filter((_, i) => i !== k) })}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {suggestions.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="st-label">{conceptText.trim() ? 'Matching items' : draft.topicId ? `From ${topicName.get(draft.topicId)}` : 'From your items'}</span>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      onClick={() => addConcept(i.title, i)}
                      className="inline-flex min-h-[34px] max-w-full items-center gap-2 rounded-full border border-dashed border-line-strong bg-surface-2 px-3 text-xs font-medium text-ink-soft hover:border-violet hover:text-ink"
                    >
                      <LevelDot level={conceptLevel({ id: '', name: i.title, itemId: i.id }, items)} />
                      <span className="truncate">{i.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {editing && <span className="mr-auto text-[11px] text-ink-muted">Changing difficulty or priority re-prices the XP of an answered question.</span>}
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={!draft.text.trim()}>
              {editing ? 'Save changes' : 'Add question'}
            </Button>
          </div>
        </form>
      )}

      {/* Filters + table */}
      <section className="st-panel" aria-label="Questions">
        <div className="flex flex-wrap items-center gap-2.5 p-4 sm:px-5">
          <Segmented
            size="sm"
            label="Question status"
            value={filter}
            onChange={setFilter}
            options={(['all', 'open', 'ready', 'answered'] as Filter[]).map((f) => ({
              value: f,
              label: (
                <span className="flex items-center gap-1.5">
                  {cap(f)}
                  <span className="num text-[11px] opacity-80">{counts[f]}</span>
                </span>
              ),
            }))}
          />
          <div className="relative min-w-[200px] flex-[1_1_220px]">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
            <input className="st-input pl-8" placeholder="Search question, topic, source or concept" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search questions" />
          </div>
          <select className="st-input sm:w-44" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic">
            <option value="all">All topics</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value="">No topic</option>
          </select>
          <select className="st-input sm:w-36" value={diff} onChange={(e) => setDiff(e.target.value as Difficulty | 'all')} aria-label="Filter by difficulty">
            <option value="all">Any difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <select className="st-input sm:w-44" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort questions">
            <option value="newest">Sort: newest</option>
            <option value="ready">Sort: ready to answer</option>
            <option value="priority">Sort: high priority</option>
            <option value="hard">Sort: hardest</option>
          </select>
        </div>

        {all.length === 0 ? (
          <div className="border-t border-line p-4 sm:p-5">
            <Empty title="No questions logged yet">
              {domain === 'dsa' ? 'Write down the problems or questions you can’t crack yet (from an interview, a contest or a video) and the patterns you need first.' : 'Write down what you can’t answer yet (from an interview, work or a video) and the concepts you need first.'}
              <div className="mt-3">
                <Button size="sm" variant="primary" onClick={startNew}>
                  <Plus size={14} aria-hidden="true" /> Add your first question
                </Button>
              </div>
            </Empty>
          </div>
        ) : (
          <div>
            <div role="table" aria-label="Questions">
              <div role="row" className="hidden grid-cols-[44px_minmax(240px,1fr)_240px_96px_150px_120px] items-center gap-x-4 border-t xl:grid border-line px-5 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                <span role="columnheader">
                  <span className="sr-only">Answered</span>
                </span>
                <span role="columnheader">Question</span>
                <span role="columnheader">Concepts to learn</span>
                <span role="columnheader">Difficulty</span>
                <span role="columnheader">Status</span>
                <span role="columnheader">
                  <span className="sr-only">Actions</span>
                </span>
              </div>
              {rows.map((x) => {
                const done = !!x.answeredAt;
                const rdy = isReady(x, items);
                const planned = plans.get(x.id)?.[0];
                return (
                  <div
                    key={x.id}
                    role="row"
                    className={cn('grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-line/70 px-3 py-3 transition-colors sm:px-5 xl:grid-cols-[44px_minmax(240px,1fr)_240px_96px_150px_120px] xl:gap-x-4 xl:gap-y-0 xl:py-2.5 hover:bg-surface-2/40', rdy && 'bg-violet/[0.04]')}
                  >
                    <span role="cell" className="col-start-1 row-span-3 row-start-1 self-start xl:col-start-auto xl:row-span-1 xl:row-start-auto xl:self-center">
                      <button
                        type="button"
                        aria-pressed={done}
                        aria-label={`${done ? 'Mark as open' : 'Mark as answered'}: ${x.text}`}
                        onClick={() => toggle(x)}
                        className="grid h-11 w-11 place-items-center"
                      >
                        <span className={cn('grid h-5 w-5 place-items-center rounded-md border-[1.5px] transition-colors', done ? 'border-violet bg-violet' : rdy ? 'border-violet-soft' : 'border-line-strong hover:border-violet-soft')}>
                          {done && <Check size={13} strokeWidth={3.2} className="text-white" aria-hidden="true" />}
                        </span>
                      </button>
                    </span>
                    <div role="cell" className="col-start-2 row-start-1 flex min-w-0 flex-col gap-1.5 xl:col-start-auto xl:row-start-auto">
                      <p className={cn('text-sm leading-snug', done ? 'font-medium text-ink-muted line-through' : 'font-semibold text-ink')}>{x.text}</p>
                      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
                        <span>{x.topicId ? topicName.get(x.topicId) ?? 'Removed topic' : 'No topic'}</span>
                        {x.source && (
                          <>
                            <span aria-hidden="true" className="h-[3px] w-[3px] rounded-full bg-ink-faint" />
                            <span>{x.source}</span>
                          </>
                        )}
                        {x.priority === 'high' && (
                          <span className="flex items-center gap-1 text-ember-soft">
                            <Flag size={12} aria-hidden="true" /> High priority
                          </span>
                        )}
                        {!done && planned && (
                          <span className={cn("flex items-center gap-1", planned.status === "missed" ? "text-ember-soft" : "text-violet-soft")}>
                            <CalendarPlus size={12} aria-hidden="true" />
                            {planned.status === "missed" ? `Plan missed · ${planLabel(planned)}` : `Planned · ${planLabel(planned)}`}
                          </span>
                        )}
                      </p>
                    </div>
                    <div role="cell" className="col-span-2 col-start-2 row-start-2 flex min-w-0 flex-wrap gap-1.5 xl:col-span-1 xl:col-start-auto xl:row-start-auto">
                      {x.concepts.length === 0 && <span className="text-xs text-ink-faint">—</span>}
                      {x.concepts.map((c) => {
                        const lv = conceptLevel(c, items);
                        const linked = !!c.itemId && items.has(c.itemId);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            title={`${CONCEPT_LEVELS[lv].label}${linked ? ' · open item' : c.known ? ' · click to unmark' : ' · click when learned'}`}
                            onClick={() =>
                              linked
                                ? open({ type: 'item', itemId: c.itemId! })
                                : act((s, ctx) => toggleConceptKnown(s, x.id, c.id, ctx), { success: c.known ? `Unmarked · ${c.name}` : `Learned · ${c.name}` })
                            }
                            className={cn(
                              'inline-flex h-[26px] max-w-full items-center gap-1.5 rounded-full border bg-surface-2 px-2.5 text-xs transition-colors hover:border-violet hover:text-ink',
                              lv >= 2 ? 'border-violet/40 text-ink-soft' : 'border-line-strong text-ink-soft',
                              !linked && 'border-dashed',
                            )}
                          >
                            <LevelDot level={lv} />
                            <span className="truncate">{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div role="cell" className="col-start-2 row-start-3 flex items-center gap-2 text-sm text-ink-soft xl:col-start-auto xl:row-start-auto">
                      <DiffDot difficulty={x.difficulty} />
                      {cap(x.difficulty)}
                    </div>
                    <div role="cell" className="col-start-3 row-start-3 flex flex-col items-end gap-1 xl:col-start-auto xl:row-start-auto xl:items-start">
                      <span
                        className={cn(
                          'inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium',
                          done ? 'border-arc/50 bg-arc/10 text-arc-soft' : rdy ? 'border-violet/60 bg-violet/20 text-violet-soft shadow-[0_0_14px_-4px_rgba(139,92,246,0.7)]' : 'border-line-strong bg-surface-2 text-ink-muted',
                        )}
                      >
                        {done ? 'Answered' : rdy ? 'Ready to answer' : 'Open'}
                      </span>
                      <span className="text-[11px] text-ink-muted">
                        {done ? `Answered ${formatDay(x.answeredAt!, today).toLowerCase()} · +${grantedFor(state, 'question', x.id)} XP` : `Added ${formatDay(x.createdAt, today).toLowerCase()} · ${questionXp(x)} XP`}
                      </span>
                    </div>
                    <div role="cell" className="relative col-start-3 row-start-1 flex items-center gap-1 self-start justify-self-end xl:col-start-auto xl:row-start-auto xl:self-center xl:justify-self-end">
                      <DoneOnButton
                        label={x.text}
                        done={done}
                        value={x.answeredAt}
                        today={today}
                        className="h-9 w-9 [&>button]:h-9 [&>button]:w-9"
                        onPick={(d) =>
                          act((s, ctx) => answerQuestionOn(s, x.id, d, ctx), { success: `${done ? 'Moved' : 'Answered'}: ${x.text} · ${d === today ? 'today' : formatDay(d, today)}` })
                        }
                      />
                      {!done && (
                        <button
                          type="button"
                          aria-label={`Add “${x.text}” to plan`}
                          title={planned ? "Planned — add another date" : "Add to daily / weekly / monthly plan"}
                          onClick={() => plan(x)}
                          className={cn("grid h-9 w-9 place-items-center rounded-lg transition-colors", planned ? "text-violet-soft hover:bg-violet/15" : "text-ink-muted hover:bg-surface-2 hover:text-ink")}
                        >
                          <CalendarPlus size={16} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`More actions: ${x.text}`}
                        aria-haspopup="menu"
                        aria-expanded={menu === x.id}
                        onClick={() => setMenu(menu === x.id ? undefined : x.id)}
                        className="grid h-9 w-9 place-items-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink"
                      >
                        <MoreHorizontal size={16} aria-hidden="true" />
                      </button>
                      {menu === x.id && (
                        <>
                          <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(undefined)} />
                          <div role="menu" className="absolute right-0 top-10 z-20 w-44 overflow-hidden rounded-lg border border-line-strong bg-surface-3 py-1 shadow-xl">
                            {!done && (
                              <button role="menuitem" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink-soft hover:bg-surface-2 hover:text-ink" onClick={() => plan(x)}>
                                <CalendarPlus size={14} aria-hidden="true" /> Add to plan
                              </button>
                            )}
                            <button role="menuitem" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink-soft hover:bg-surface-2 hover:text-ink" onClick={() => startEdit(x)}>
                              <Pencil size={14} aria-hidden="true" /> Edit
                            </button>
                            <button role="menuitem" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-rose hover:bg-rose/10" onClick={() => remove(x)}>
                              <Trash2 size={14} aria-hidden="true" /> Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {rows.length === 0 && <p className="border-t border-line px-5 py-12 text-center text-sm text-ink-muted">No questions match these filters.</p>}
            </div>
          </div>
        )}

        {all.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[11px] text-ink-muted">
            {CONCEPT_LEVELS.map((l) => (
              <span key={l.level} className="flex items-center gap-1.5">
                <LevelDot level={l.level} /> {l.label}
              </span>
            ))}
            <span className="sm:ml-auto">A question is ready once every concept is learned. Solid chips follow your items; dashed ones you tick yourself.</span>
          </p>
        )}
      </section>
    </div>
  );
}
