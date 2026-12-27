import { useMemo, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, CalendarPlus, Check, ChevronDown, ChevronsDownUp, ChevronsUpDown, Flag, FolderPlus, GripVertical, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { AppState, Difficulty, Domain, PracticeItem, Topic } from '../domain/types';
import type { Ctx } from '../engine/actions';
import { CONCEPT_LEVELS, questionXp, type ConceptLevel, type Question, type QuestionPriority } from '../domain/questions';
import { shownItems } from '../domain/tracks';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { addQuestion, answerQuestionOn, conceptLevel, deleteQuestion, isReady, questionsOf, setAnswered, toggleConceptKnown, updateQuestion, type QuestionInput } from '../engine/questions';
import { DoneOnButton } from './DoneOn';
import { NO_TOPIC, addQuestionTopic, deleteQuestionTopic, nudgeQuestion, nudgeQuestionTopic, placeQuestion, questionGroups, renameQuestionTopic, type QuestionGroup } from '../engine/questionTopics';
import { grantedFor } from '../engine/progression';
import { formatDay, monthYear, startOfWeek } from '../lib/date';
import { evaluateGoals, type GoalView } from '../engine/plan';
import { cn } from '../lib/cn';
import { Bar, Button, Empty, Segmented } from './ui';
import { DiffDot } from './bits';
import { SystemTag, SystemWindow } from './system';

type Filter = 'all' | 'open' | 'ready' | 'answered';
/** The composer's topic choice for a new one. */
const NEW_TOPIC = '__new';

interface Draft {
  text: string;
  topicId: string;
  difficulty: Difficulty;
  priority: QuestionPriority;
  source: string;
  concepts: QuestionInput['concepts'];
  /** Answered on this day ('' = still open). */
  answeredOn: string;
  /** Question topic (group key), NO_TOPIC or NEW_TOPIC. */
  group: string;
  newTopic: string;
}

const blank = (group = NO_TOPIC): Draft => ({ text: '', topicId: '', difficulty: 'medium', priority: 'normal', source: '', concepts: [], answeredOn: '', group, newTopic: '' });
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function LevelDot({ level }: { level: ConceptLevel }) {
  return <span aria-hidden="true" className={cn('h-[7px] w-[7px] shrink-0 rounded-full', CONCEPT_LEVELS[level].dot)} />;
}

/**
 * DSA / System Design → Questions: what you're stuck on, and the concepts that unlock each answer.
 * Questions sit under topics you name, in your own order: open a topic to see its questions in
 * the flow you want to revise them in, add one straight into it, and move them up or down.
 */
export function QuestionsTab({ domain, topics, compose }: { domain: Domain; topics: Topic[]; /** Open with a new question that came up there, e.g. a lecture. */ compose?: string }) {
  const { state, act, today } = useStore();
  const { open } = useUI();
  /** Where the composer is open: '' at the top, a group key inside that group, undefined closed. */
  const [composerAt, setComposerAt] = useState<string | undefined>(compose === undefined ? undefined : '');
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState<Draft>(() => ({ ...blank(), source: compose ?? '' }));
  const [conceptText, setConceptText] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [diff, setDiff] = useState<Difficulty | 'all'>('all');
  const [menu, setMenu] = useState<string>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [newTopic, setNewTopic] = useState('');
  const [renaming, setRenaming] = useState<{ key: string; name: string }>();
  const [dragging, setDragging] = useState<string>();
  const [dropAt, setDropAt] = useState<string>();

  const items = useMemo(() => new Map(state.items.map((i) => [i.id, i])), [state.items]);
  // Only what is shown (e.g. not the hidden Java track).
  const own = useMemo(() => { const shown = new Set(topics.map((t) => t.id)); return shownItems(state).filter((i) => i.domain === domain && shown.has(i.topicId)); }, [state, domain, topics]);
  const topicName = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);
  const all = useMemo(() => questionsOf(state, domain), [state, domain]);
  const groups = useMemo(() => questionGroups(state, domain, topics), [state, domain, topics]);
  const groupOf = useMemo(() => new Map(groups.flatMap((g) => g.questions.map((x) => [x.id, g.key] as const))), [groups]);
  const named = groups.filter((g) => g.key !== NO_TOPIC);

  // Open plan entries per question (Week Plan), soonest first.
  const plans = useMemo(() => {
    const m = new Map<string, GoalView[]>();
    for (const v of evaluateGoals(state, today)) {
      if (!v.goal.questionId || v.status === 'done') continue;
      m.set(v.goal.questionId, [...(m.get(v.goal.questionId) ?? []), v].sort((a, b) => a.windowStart.localeCompare(b.windowStart)));
    }
    return m;
  }, [state, today]);
  const planLabel = (v: GoalView) =>
    v.goal.period === 'day' ? formatDay(v.goal.start, today) : v.goal.period === 'week' ? (v.goal.start === startOfWeek(today) ? 'This week' : `Week of ${formatDay(v.goal.start)}`) : monthYear(v.goal.start);
  const plan = (x: Question) => {
    setMenu(undefined);
    open({ type: 'plan', questionId: x.id });
  };

  const answered = all.filter((x) => x.answeredAt).length;
  const ready = all.filter((x) => isReady(x, items)).length;
  const open_ = all.length - answered;
  const xp = all.reduce((n, x) => n + grantedFor(state, 'question', x.id), 0);

  // Filters narrow each topic's list; the order (and each question's number) stays the topic's own.
  const needle = q.trim().toLowerCase();
  const filtering = filter !== 'all' || diff !== 'all' || !!needle;
  const matches = (x: Question, g: QuestionGroup) => {
    if (filter === 'open' && x.answeredAt) return false;
    if (filter === 'answered' && !x.answeredAt) return false;
    if (filter === 'ready' && !isReady(x, items)) return false;
    if (diff !== 'all' && x.difficulty !== diff) return false;
    const hay = `${x.text} ${g.name} ${topicName.get(x.topicId ?? '') ?? ''} ${x.source ?? ''} ${x.concepts.map((c) => c.name).join(' ')}`.toLowerCase();
    return !needle || hay.includes(needle);
  };
  const shown = groups
    .map((g) => ({ g, rows: g.questions.map((x, i) => ({ x, n: i + 1 })).filter(({ x }) => matches(x, g)) }))
    .filter(({ g, rows }) => rows.length > 0 || (!filtering && g.key !== NO_TOPIC));
  const isOpen = (key: string) => filtering || expanded.has(key) || composerAt === key;
  const toggleGroup = (key: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  // ── Topics ──
  const createTopic = (e: FormEvent) => {
    e.preventDefault();
    const name = newTopic.trim();
    if (!name) return;
    let made = '';
    const ok = act(
      (s, ctx) => {
        const r = addQuestionTopic(s, domain, name, topics, ctx);
        made = r.id;
        return r.state;
      },
      { success: `Topic added · ${name}` },
    );
    if (ok) {
      setNewTopic('');
      if (made) setExpanded((s) => new Set(s).add(made));
    }
  };
  const saveRename = (e: FormEvent) => {
    e.preventDefault();
    if (!renaming) return;
    const { key, name } = renaming;
    if (act((s, ctx) => renameQuestionTopic(s, domain, key, name, topics, ctx), { success: 'Topic renamed' })) setRenaming(undefined);
  };
  const removeTopic = (g: QuestionGroup) => {
    if (!window.confirm(`Delete the topic “${g.name}”?\n\nIts ${g.questions.length} question${g.questions.length === 1 ? '' : 's'} stay, under “No topic”.`)) return;
    act((s, ctx) => deleteQuestionTopic(s, domain, g.key, topics, ctx), { success: `Topic deleted · ${g.name}` });
  };

  // ── Order ──
  const nudge = (x: Question, by: -1 | 1) => act((s, ctx) => nudgeQuestion(s, domain, x.id, by, topics, ctx), { silent: true });
  const moveTo = (x: Question, key: string) => {
    setMenu(undefined);
    const g = groups.find((y) => y.key === key);
    act((s, ctx) => placeQuestion(s, domain, x.id, key, Number.MAX_SAFE_INTEGER, topics, ctx), { success: `Moved to ${g?.name ?? 'No topic'}` });
  };
  /** Drop on a row (index = its place) or a topic header (index = its length): the dragged one goes there. */
  const drop = (e: DragEvent, key: string, index: number) => {
    e.preventDefault();
    const id = dragging;
    setDragging(undefined);
    setDropAt(undefined);
    if (!id) return;
    // Within one topic, dropping below itself: the list without it is one shorter above the target.
    const g = groups.find((y) => y.key === key);
    const from = g?.questions.findIndex((x) => x.id === id) ?? -1;
    const at = from >= 0 && from < index ? index - 1 : index;
    if (from >= 0 && from === at) return;
    act((s, ctx) => placeQuestion(s, domain, id, key, at, topics, ctx), { silent: true });
  };

  // ── Composer ──
  const startNew = (group = NO_TOPIC, at = '') => {
    setEditing(undefined);
    setDraft(blank(group));
    setConceptText('');
    setComposerAt(at);
  };
  const startEdit = (x: Question) => {
    setEditing(x.id);
    setDraft({ text: x.text, topicId: x.topicId ?? '', difficulty: x.difficulty, priority: x.priority, source: x.source ?? '', concepts: x.concepts.map((c) => ({ ...c })), answeredOn: x.answeredAt ?? '', group: groupOf.get(x.id) ?? NO_TOPIC, newTopic: '' });
    setConceptText('');
    setComposerAt('');
    setMenu(undefined);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const close = () => {
    setComposerAt(undefined);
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
  const conceptNeedle = conceptText.trim().toLowerCase();
  const pool = own.filter((i) => !picked.has(i.id));
  const suggestions = (conceptNeedle ? pool.filter((i) => i.title.toLowerCase().includes(conceptNeedle)) : pool.filter((i) => !draft.topicId || i.topicId === draft.topicId)).slice(0, 8);
  const draftGroupName = draft.group === NEW_TOPIC ? draft.newTopic.trim() : groups.find((g) => g.key === draft.group && g.key !== NO_TOPIC)?.name;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (draft.group === NEW_TOPIC && !draft.newTopic.trim()) return;
    const input: QuestionInput = { domain, topicId: draft.topicId || undefined, text: draft.text, difficulty: draft.difficulty, priority: draft.priority, source: draft.source, concepts: draft.concepts };
    const on = draft.answeredOn && draft.answeredOn <= today ? draft.answeredOn : '';
    const when = on ? (on === today ? 'today' : formatDay(on, today)) : '';
    let landed = draft.group;
    /** Puts the question last in the chosen topic, making the topic first if it is new. */
    const file = (s: AppState, id: string, ctx: Ctx): AppState => {
      if (draft.group === NEW_TOPIC) {
        const t = addQuestionTopic(s, domain, draft.newTopic, topics, ctx);
        landed = t.id;
        return placeQuestion(t.state, domain, id, t.id, Number.MAX_SAFE_INTEGER, topics, ctx);
      }
      if (editing && groupOf.get(id) === draft.group) return s;
      if (!editing && draft.group === NO_TOPIC) return s;
      return placeQuestion(s, domain, id, draft.group, Number.MAX_SAFE_INTEGER, topics, ctx);
    };
    const where = draftGroupName ? ` · ${draftGroupName}` : '';
    if (editing) {
      const was = all.find((x) => x.id === editing)?.answeredAt;
      const moved = !!on && on !== was;
      if (
        act(
          (s, ctx) => {
            let next = updateQuestion(s, editing, input, ctx);
            if (moved) next = answerQuestionOn(next, editing, on, ctx);
            return file(next, editing, ctx);
          },
          { success: moved ? `Question updated · answered ${when}` : 'Question updated' },
        )
      )
        close();
    } else if (
      act(
        (s, ctx) => {
          const r = addQuestion(s, input, ctx);
          return file(on ? answerQuestionOn(r.state, r.id, on, ctx) : r.state, r.id, ctx);
        },
        { success: on ? `Question added${where} · answered ${when}` : `Question added${where}` },
      )
    ) {
      // Keep adding to the same topic (a new one now exists, so pick it).
      setDraft(blank(landed));
      setConceptText('');
      if (landed !== NO_TOPIC) setExpanded((s) => new Set(s).add(landed));
    }
  };

  const toggle = (x: Question) => act((s, ctx) => setAnswered(s, x.id, !x.answeredAt, ctx), { success: x.answeredAt ? `Reopened · ${x.text}` : `Question cleared · ${x.text}` });
  const remove = (x: Question) => {
    setMenu(undefined);
    if (window.confirm(`Delete this question?\n\n“${x.text}”${x.answeredAt ? `\n\nThe ${grantedFor(state, 'question', x.id)} XP it earned is taken back.` : ''}`))
      act((s, ctx) => deleteQuestion(s, x.id, ctx), { success: 'Question deleted' });
  };

  const counts: Record<Filter, number> = { all: all.length, open: open_, ready, answered };
  const editingAnswered = !!editing && !!all.find((x) => x.id === editing)?.answeredAt;

  const composer = (
    <form onSubmit={submit} className="st-panel flex animate-rise flex-col gap-4 border-violet/40 p-4 sm:p-5" aria-label={editing ? 'Edit question' : 'New question'}>
      <div className="flex items-center justify-between gap-2">
        <p className="num text-xs tracking-[0.18em] text-violet-soft">
          [ {editing ? 'EDIT QUESTION' : 'NEW QUESTION'}
          {!editing && draftGroupName ? ` · ${draftGroupName.toUpperCase()}` : ''} ]
        </p>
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
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-ink-soft" htmlFor={`qtopic-${domain}`}>
            Topic
          </label>
          <select id={`qtopic-${domain}`} className="st-input" value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value })}>
            {named.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name}
              </option>
            ))}
            <option value={NO_TOPIC}>No topic</option>
            <option value={NEW_TOPIC}>+ New topic…</option>
          </select>
          {draft.group === NEW_TOPIC && (
            <input className="st-input" value={draft.newTopic} onChange={(e) => setDraft({ ...draft, newTopic: e.target.value })} placeholder="New topic name, e.g. Kafka" aria-label="New topic name" />
          )}
        </div>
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
          <span className="text-xs font-medium text-ink-soft">{editingAnswered ? 'Answered on' : 'Already answered? Answered on'}</span>
          <input
            type="date"
            className="st-input num sm:w-44"
            max={today}
            value={draft.answeredOn}
            onChange={(e) => setDraft({ ...draft, answeredOn: e.target.value && e.target.value <= today ? e.target.value : e.target.value ? today : '' })}
            aria-label="Answered on"
          />
        </label>
        {draft.answeredOn && !editingAnswered && (
          <Button type="button" variant="ghost" size="sm" className="h-10" onClick={() => setDraft({ ...draft, answeredOn: '' })}>
            Clear
          </Button>
        )}
        <span className="basis-full text-[11px] text-ink-muted">
          {editingAnswered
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
        <Button type="submit" variant="primary" size="sm" disabled={!draft.text.trim() || (draft.group === NEW_TOPIC && !draft.newTopic.trim())}>
          {editing ? 'Save changes' : 'Add question'}
        </Button>
      </div>
    </form>
  );

  const row = (x: Question, n: number, g: QuestionGroup, last: boolean) => {
    const done = !!x.answeredAt;
    const rdy = isReady(x, items);
    const planned = plans.get(x.id)?.[0];
    const ordered = g.key !== NO_TOPIC;
    return (
      <div
        key={x.id}
        role="row"
        draggable={ordered || named.length > 0}
        onDragStart={(e) => {
          setDragging(x.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', x.id);
        }}
        onDragEnd={() => {
          setDragging(undefined);
          setDropAt(undefined);
        }}
        onDragOver={(e) => {
          if (!dragging || !ordered) return;
          e.preventDefault();
          setDropAt(x.id);
        }}
        onDrop={(e) => ordered && drop(e, g.key, n - 1)}
        className={cn(
          'grid grid-cols-[28px_40px_minmax(0,1fr)_auto] sm:grid-cols-[52px_44px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-line/70 px-3 py-3 transition-colors sm:px-5 xl:grid-cols-[52px_44px_minmax(240px,1fr)_240px_96px_150px_120px] xl:gap-x-4 xl:gap-y-0 xl:py-2.5 hover:bg-surface-2/40',
          rdy && 'bg-violet/[0.04]',
          dragging === x.id && 'opacity-40',
          dropAt === x.id && dragging !== x.id && 'shadow-[inset_0_2px_0_0_rgba(139,92,246,0.9)]',
        )}
      >
        <span role="cell" className="col-start-1 row-span-3 row-start-1 flex items-center gap-0.5 self-start xl:col-start-auto xl:row-span-1 xl:row-start-auto xl:self-center">
          {ordered ? (
            <>
              <GripVertical size={14} className="hidden shrink-0 cursor-grab text-ink-faint sm:block" aria-hidden="true" />
              <span className="flex flex-col items-center">
                <button type="button" disabled={n === 1} onClick={() => nudge(x, -1)} aria-label={`Move up: ${x.text}`} className="grid h-5 w-6 place-items-center rounded text-ink-faint hover:text-ink disabled:opacity-30">
                  <ArrowUp size={11} aria-hidden="true" />
                </button>
                <span className="num text-xs font-semibold text-violet-soft" title={`Number ${n} in ${g.name}`}>
                  {n}
                </span>
                <button type="button" disabled={last} onClick={() => nudge(x, 1)} aria-label={`Move down: ${x.text}`} className="grid h-5 w-6 place-items-center rounded text-ink-faint hover:text-ink disabled:opacity-30">
                  <ArrowDown size={11} aria-hidden="true" />
                </button>
              </span>
            </>
          ) : (
            <span className="num w-full text-center text-xs text-ink-faint">·</span>
          )}
        </span>
        <span role="cell" className="col-start-2 row-span-3 row-start-1 self-start xl:col-start-auto xl:row-span-1 xl:row-start-auto xl:self-center">
          <button type="button" aria-pressed={done} aria-label={`${done ? 'Mark as open' : 'Mark as answered'}: ${x.text}`} onClick={() => toggle(x)} className="grid h-11 w-11 place-items-center">
            <span className={cn('grid h-5 w-5 place-items-center rounded-md border-[1.5px] transition-colors', done ? 'border-violet bg-violet' : rdy ? 'border-violet-soft' : 'border-line-strong hover:border-violet-soft')}>
              {done && <Check size={13} strokeWidth={3.2} className="text-white" aria-hidden="true" />}
            </span>
          </button>
        </span>
        <div role="cell" className="col-start-3 row-start-1 flex min-w-0 flex-col gap-1.5 xl:col-start-auto xl:row-start-auto">
          <p className={cn('text-sm leading-snug', done ? 'font-medium text-ink-muted line-through' : 'font-semibold text-ink')}>{x.text}</p>
          {(x.source || x.priority === 'high' || (!done && planned)) && (
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
              {x.source && <span>{x.source}</span>}
              {x.priority === 'high' && (
                <span className="flex items-center gap-1 text-ember-soft">
                  <Flag size={12} aria-hidden="true" /> High priority
                </span>
              )}
              {!done && planned && (
                <span className={cn('flex items-center gap-1', planned.status === 'missed' ? 'text-ember-soft' : 'text-violet-soft')}>
                  <CalendarPlus size={12} aria-hidden="true" />
                  {planned.status === 'missed' ? `Plan missed · ${planLabel(planned)}` : `Planned · ${planLabel(planned)}`}
                </span>
              )}
            </p>
          )}
        </div>
        <div role="cell" className="col-span-2 col-start-3 row-start-2 flex min-w-0 flex-wrap gap-1.5 xl:col-span-1 xl:col-start-auto xl:row-start-auto">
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
                  linked ? open({ type: 'item', itemId: c.itemId! }) : act((s, ctx) => toggleConceptKnown(s, x.id, c.id, ctx), { success: c.known ? `Unmarked · ${c.name}` : `Learned · ${c.name}` })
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
        <div role="cell" className="col-start-3 row-start-3 flex items-center gap-2 text-sm text-ink-soft xl:col-start-auto xl:row-start-auto">
          <DiffDot difficulty={x.difficulty} />
          {cap(x.difficulty)}
        </div>
        <div role="cell" className="col-start-4 row-start-3 flex flex-col items-end gap-1 xl:col-start-auto xl:row-start-auto xl:items-start">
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
        <div role="cell" className="relative col-start-4 row-start-1 flex items-center gap-1 self-start justify-self-end xl:col-start-auto xl:row-start-auto xl:self-center xl:justify-self-end">
          <DoneOnButton
            label={x.text}
            done={done}
            value={x.answeredAt}
            today={today}
            className="h-9 w-9 [&>button]:h-9 [&>button]:w-9"
            onPick={(d) => act((s, ctx) => answerQuestionOn(s, x.id, d, ctx), { success: `${done ? 'Moved' : 'Answered'}: ${x.text} · ${d === today ? 'today' : formatDay(d, today)}` })}
          />
          {!done && (
            <button
              type="button"
              aria-label={`Add “${x.text}” to plan`}
              title={planned ? 'Planned — add another date' : 'Add to daily / weekly / monthly plan'}
              onClick={() => plan(x)}
              className={cn('grid h-9 w-9 place-items-center rounded-lg transition-colors', planned ? 'text-violet-soft hover:bg-violet/15' : 'text-ink-muted hover:bg-surface-2 hover:text-ink')}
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
              <div role="menu" className="absolute right-0 top-10 z-20 w-52 overflow-hidden rounded-lg border border-line-strong bg-surface-3 py-1 shadow-xl">
                {!done && (
                  <button role="menuitem" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink-soft hover:bg-surface-2 hover:text-ink" onClick={() => plan(x)}>
                    <CalendarPlus size={14} aria-hidden="true" /> Add to plan
                  </button>
                )}
                <button role="menuitem" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink-soft hover:bg-surface-2 hover:text-ink" onClick={() => startEdit(x)}>
                  <Pencil size={14} aria-hidden="true" /> Edit
                </button>
                {named.length > 0 && (
                  <label className="flex flex-col gap-1 border-y border-line px-3 py-2 text-xs text-ink-muted">
                    Move to topic
                    <select className="st-input h-8 text-sm" value={g.key} onChange={(e) => moveTo(x, e.target.value)}>
                      {named.map((y) => (
                        <option key={y.key} value={y.key}>
                          {y.name}
                        </option>
                      ))}
                      <option value={NO_TOPIC}>No topic</option>
                    </select>
                  </label>
                )}
                <button role="menuitem" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-rose hover:bg-rose/10" onClick={() => remove(x)}>
                  <Trash2 size={14} aria-hidden="true" /> Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  const iconBtn = 'grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30';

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
              {answered}/{all.length} answered · {named.length} topic{named.length === 1 ? '' : 's'}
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
        <Button variant="primary" size="sm" className="self-start lg:self-center" aria-expanded={composerAt === '' && !editing} onClick={() => (composerAt === '' && !editing ? close() : startNew(named[0]?.key ?? NO_TOPIC))}>
          <Plus size={14} aria-hidden="true" /> Add question
        </Button>
      </SystemWindow>

      {composerAt === '' && composer}

      {/* Topics */}
      <section className="st-panel" aria-label="Questions by topic">
        <div className="flex flex-wrap items-center gap-2.5 p-4 sm:px-5">
          <form onSubmit={createTopic} className="flex min-w-[240px] flex-[1_1_280px] gap-2">
            <input className="st-input min-w-0 flex-1" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} placeholder="New topic, e.g. Kafka, Caching, Rate limiting" aria-label="New topic name" />
            <Button type="submit" variant="secondary" size="sm" className="h-10" disabled={!newTopic.trim()}>
              <FolderPlus size={14} aria-hidden="true" /> Add topic
            </Button>
          </form>
          {!filtering && shown.length > 1 && (
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setExpanded(new Set(shown.map(({ g }) => g.key)))}>
                <ChevronsUpDown size={14} aria-hidden="true" /> Open all
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setExpanded(new Set())}>
                <ChevronsDownUp size={14} aria-hidden="true" /> Close all
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 border-t border-line p-4 sm:px-5">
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
          <select className="st-input sm:w-36" value={diff} onChange={(e) => setDiff(e.target.value as Difficulty | 'all')} aria-label="Filter by difficulty">
            <option value="all">Any difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>

        {all.length === 0 && named.length === 0 ? (
          <div className="border-t border-line p-4 sm:p-5">
            <Empty title="No questions logged yet">
              {domain === 'dsa'
                ? 'Write down the problems or questions you can’t crack yet (from an interview, a contest or a video) and the patterns you need first.'
                : 'Name a topic above (say, Kafka), then add the questions you can’t answer yet under it, in the order you want to revise them.'}
              <div className="mt-3">
                <Button size="sm" variant="primary" onClick={() => startNew()}>
                  <Plus size={14} aria-hidden="true" /> Add your first question
                </Button>
              </div>
            </Empty>
          </div>
        ) : (
          <ul aria-label="Topics">
            {shown.map(({ g, rows }) => {
              const isNamed = g.key !== NO_TOPIC;
              const ti = named.findIndex((y) => y.key === g.key);
              const opened = isOpen(g.key);
              const done = g.questions.filter((x) => x.answeredAt).length;
              return (
                <li key={g.key} className="border-t border-line">
                  <div
                    className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 sm:flex-nowrap sm:px-5', opened && 'bg-surface-2/40')}
                    onDragOver={(e) => {
                      if (!dragging || !isNamed) return;
                      e.preventDefault();
                      setDropAt(g.key);
                    }}
                    onDrop={(e) => isNamed && drop(e, g.key, g.questions.length)}
                  >
                    {renaming?.key === g.key ? (
                      <form onSubmit={saveRename} className="flex min-w-0 flex-1 gap-2">
                        <input className="st-input h-9 min-w-0 flex-1" value={renaming.name} onChange={(e) => setRenaming({ key: g.key, name: e.target.value })} aria-label="Topic name" autoFocus />
                        <Button type="submit" size="sm" variant="primary" disabled={!renaming.name.trim()}>
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRenaming(undefined)}>
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={opened}
                        onClick={() => toggleGroup(g.key)}
                        disabled={filtering}
                        className={cn('flex min-w-[min(100%,14rem)] flex-1 items-center gap-2.5 rounded-md py-1 text-left', dropAt === g.key && 'ring-1 ring-violet')}
                      >
                        <ChevronDown size={16} aria-hidden="true" className={cn('shrink-0 text-ink-muted transition-transform', !opened && '-rotate-90')} />
                        <span className={cn('truncate text-sm font-semibold', isNamed ? 'text-ink' : 'text-ink-muted')}>{g.name}</span>
                        <span className="num shrink-0 text-xs text-ink-muted">{filtering ? `${rows.length} of ${g.questions.length}` : `${done}/${g.questions.length} answered`}</span>
                        {g.questions.length > 0 && (
                          <span className="hidden w-24 shrink-0 sm:block">
                            <Bar value={done / g.questions.length} tone="arc" label={`${done} of ${g.questions.length} answered`} />
                          </span>
                        )}
                      </button>
                    )}
                    {renaming?.key !== g.key && isNamed && (
                      <div className="ml-auto flex shrink-0 items-center gap-0.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            startNew(g.key, g.key);
                            setExpanded((s) => new Set(s).add(g.key));
                          }}
                          aria-label={`Add a question to ${g.name}`}
                        >
                          <Plus size={14} aria-hidden="true" /> <span className="hidden sm:inline">Add</span>
                        </Button>
                        <button type="button" className={iconBtn} disabled={ti <= 0} onClick={() => act((s, ctx) => nudgeQuestionTopic(s, domain, g.key, -1, topics, ctx), { silent: true })} aria-label={`Move topic up: ${g.name}`} title="Move topic up">
                          <ArrowUp size={14} aria-hidden="true" />
                        </button>
                        <button type="button" className={iconBtn} disabled={ti >= named.length - 1} onClick={() => act((s, ctx) => nudgeQuestionTopic(s, domain, g.key, 1, topics, ctx), { silent: true })} aria-label={`Move topic down: ${g.name}`} title="Move topic down">
                          <ArrowDown size={14} aria-hidden="true" />
                        </button>
                        <button type="button" className={iconBtn} onClick={() => setRenaming({ key: g.key, name: g.name })} aria-label={`Rename topic ${g.name}`} title="Rename">
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <button type="button" className={cn(iconBtn, 'hover:text-rose')} onClick={() => removeTopic(g)} aria-label={`Delete topic ${g.name}`} title="Delete topic (its questions stay)">
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                  {opened && (
                    <div role="table" aria-label={`${g.name} questions`}>
                      {composerAt === g.key && <div className="border-t border-line p-3 sm:px-5">{composer}</div>}
                      {rows.map(({ x, n }) => row(x, n, g, n === g.questions.length))}
                      {rows.length === 0 && composerAt !== g.key && (
                        <p className="border-t border-line/70 px-5 py-6 text-center text-sm text-ink-muted">
                          No questions in this topic yet.{' '}
                          <button type="button" className="text-violet-soft hover:underline" onClick={() => startNew(g.key, g.key)}>
                            Add the first one
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            {shown.length === 0 && <li className="border-t border-line px-5 py-12 text-center text-sm text-ink-muted">No questions match these filters.</li>}
          </ul>
        )}

        {all.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[11px] text-ink-muted">
            {CONCEPT_LEVELS.map((l) => (
              <span key={l.level} className="flex items-center gap-1.5">
                <LevelDot level={l.level} /> {l.label}
              </span>
            ))}
            <span className="sm:ml-auto">Numbers are each topic’s revision order: drag a question or use the arrows to change it. A question is ready once every concept is learned.</span>
          </p>
        )}
      </section>
    </div>
  );
}
