import { createContext, useContext, useState, type FormEvent } from 'react';
import { CalendarPlus, Check, ChevronDown, Flag, MessageCircleQuestion, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Difficulty } from '../domain/types';
import type { Question } from '../domain/questions';
import { EXTRA_GROUPS, PLAN_CYCLES, type PlanLine } from '../domain/coursePlan';
import { askOnLecture, editLectureQuestion, lectureOfQuestion, lectureQuestions, otherQuestions } from '../engine/lectureQuestions';
import { myLines } from '../engine/lessonGoals';
import { answerQuestionOn, deleteQuestion, setAnswered } from '../engine/questions';
import { grantedFor } from '../engine/progression';
import { cn } from '../lib/cn';
import { formatDay, formatDayInline } from '../lib/date';
import { useStore } from '../store/AppStore';
import { useUI } from '../store/ui';
import { DoneOnButton } from './DoneOn';
import { Button, Panel } from './ui';

/** The question opened from another page (a plan, a revision): its list opens and it is marked. */
export const OpenedQuestion = createContext<{ id: string } | undefined>(undefined);

/** Whether a list is open. Being sent to one of its questions opens it. */
function useOpened(ids: string[], start: boolean) {
  const target = useContext(OpenedQuestion);
  const here = !!target && ids.includes(target.id);
  const [seen, setSeen] = useState(target);
  const [open, setOpen] = useState(start || here);
  if (seen !== target) {
    setSeen(target);
    if (here) setOpen(true);
  }
  return [open, setOpen] as const;
}

function EditForm({ q, onClose }: { q: Question; onClose: () => void }) {
  const { state, act } = useStore();
  const at = lectureOfQuestion(state, q.id);
  const [text, setText] = useState(q.text);
  const [difficulty, setDifficulty] = useState<Difficulty>(q.difficulty);
  const [high, setHigh] = useState(q.priority === 'high');
  const [lectureId, setLectureId] = useState(at ?? '');
  const mine = myLines(state);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (act((s, ctx) => editLectureQuestion(s, q.id, { text, difficulty, priority: high ? 'high' : 'normal', lectureId: lectureId || undefined }, ctx), { success: 'Question updated' })) onClose();
  };
  const remove = () => {
    if (window.confirm(`Delete this question?\n\n“${q.text}”${q.answeredAt ? `\n\nThe ${grantedFor(state, 'question', q.id)} XP it earned is taken back.` : ''}`)) act((s, ctx) => deleteQuestion(s, q.id, ctx), { success: 'Question deleted' });
  };
  return (
    <form onSubmit={save} aria-label="Edit question" className="flex flex-col gap-3 rounded-lg border border-line bg-void/30 p-3">
      <textarea className="st-input min-h-16 resize-y py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} aria-label="Question" autoFocus />
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-[1_1_200px] flex-col gap-1 text-xs text-ink-muted">
          Lecture
          <select className="st-input h-9 text-sm" value={lectureId} onChange={(e) => setLectureId(e.target.value)}>
            {!at && <option value="">No lecture</option>}
            {mine.length > 0 && (
              <optgroup label="Added by you">
                {mine.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </optgroup>
            )}
            {[...PLAN_CYCLES, ...EXTRA_GROUPS].map((g) => (
              <optgroup key={g.title} label={g.title}>
                {g.lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Difficulty
          <select className="st-input h-9 text-sm" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" checked={high} onChange={(e) => setHigh(e.target.checked)} /> High priority
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={!text.trim()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto text-rose" onClick={remove}>
          <Trash2 size={13} aria-hidden="true" /> Delete
        </Button>
      </div>
    </form>
  );
}

function QuestionRow({ q }: { q: Question }) {
  const { act, today } = useStore();
  const { open } = useUI();
  const target = useContext(OpenedQuestion);
  const [editing, setEditing] = useState(false);
  const done = !!q.answeredAt;
  // Under its own lecture, "Lecture: …" says nothing new.
  const cameUp = q.parkedFrom ? 'Parked while revising' : q.source?.startsWith('Lecture: ') ? '' : q.source;
  if (editing)
    return (
      <li className="py-2">
        <EditForm q={q} onClose={() => setEditing(false)} />
      </li>
    );
  return (
    <li data-question={q.id} className={cn('flex flex-wrap items-start gap-x-2 py-1.5', target?.id === q.id && 'rounded-lg bg-violet/10 ring-1 ring-violet/50')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Reopen “${q.text}”` : `“${q.text}” answered`}
        title={done ? 'Reopen' : 'I can answer it'}
        onClick={() => act((s, ctx) => setAnswered(s, q.id, !done, ctx), { success: done ? 'Question reopened' : 'Question answered' })}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-soft"
      >
        <span className={cn('grid h-5 w-5 place-items-center rounded-md border transition-colors', done ? 'border-jade bg-jade text-black' : 'border-line-strong bg-surface-2 hover:border-violet')}>
          {done && <Check size={13} strokeWidth={3} aria-hidden="true" />}
        </span>
      </button>
      <div className="min-w-0 flex-[1_1_180px] pt-1.5">
        <p className={cn('break-words text-sm', done ? 'text-ink-soft' : 'text-ink')}>{q.text}</p>
        <p className="flex flex-wrap gap-x-2 text-xs text-ink-muted">
          {done && <span className="text-jade">Answered {formatDayInline(q.answeredAt!, today)}</span>}
          {q.priority === 'high' && !done && (
            <span className="flex items-center gap-1 text-ember-soft">
              <Flag size={11} aria-hidden="true" /> High priority
            </span>
          )}
          {cameUp && <span>{cameUp}</span>}
          {q.concepts.length > 0 && <span>Learn first: {q.concepts.map((c) => c.name).join(', ')}</span>}
        </p>
      </div>
      <div className="ml-auto flex shrink-0 items-center">
        <DoneOnButton
          label={q.text}
          done={done}
          value={q.answeredAt}
          today={today}
          onPick={(d) => act((s, ctx) => answerQuestionOn(s, q.id, d, ctx), { success: `Answered ${d === today ? 'today' : formatDay(d, today)}` })}
        />
        {!done && (
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Plan “${q.text}”`} title="Plan it for a day" onClick={() => open({ type: 'plan', questionId: q.id })}>
            <CalendarPlus size={13} aria-hidden="true" />
          </Button>
        )}
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit “${q.text}”`} title="Edit, move or delete" onClick={() => setEditing(true)}>
          <Pencil size={13} aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

const answeredOf = (qs: Question[]) => qs.filter((q) => q.answeredAt).length;

/** The questions of one lecture: how many, which are answered, and a line to add the next one. */
export function LectureQuestions({ line, open: startOpen = false }: { line: PlanLine; open?: boolean }) {
  const { state, act } = useStore();
  const qs = lectureQuestions(state, line.id);
  const [open, setOpen] = useOpened(qs.map((q) => q.id), startOpen);
  const [text, setText] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (act((s, ctx) => askOnLecture(s, line.id, text, ctx), { success: 'Question added' })) setText('');
  };
  return (
    <div className="w-full">
      <button type="button" aria-expanded={open} aria-label={`Questions on ${line.title}`} onClick={() => setOpen(!open)} className="flex min-h-8 items-center gap-1.5 text-left text-xs text-ink-soft hover:text-violet-soft">
        <MessageCircleQuestion size={13} className="shrink-0" aria-hidden="true" />
        <span>{qs.length ? `Questions · ${answeredOf(qs)} of ${qs.length} answered` : 'Add a question'}</span>
        <ChevronDown size={13} className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <>
          {qs.length > 0 && (
            <ul className="divide-y divide-line/60">
              {qs.map((q) => (
                <QuestionRow key={q.id} q={q} />
              ))}
            </ul>
          )}
          <form onSubmit={add} className="mt-1 flex gap-2 pb-1">
            <input className="st-input h-9 min-w-0 flex-1 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. How do I estimate the storage?" aria-label={`New question on ${line.title}`} />
            <Button type="submit" size="sm" variant="secondary" className="h-9" disabled={!text.trim()}>
              <Plus size={13} aria-hidden="true" /> Add
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

/** Questions from before, or of a lecture you removed. Absent when there are none. */
export function OtherQuestionsPanel() {
  const { state } = useStore();
  const groups = otherQuestions(state);
  const all = groups.flatMap((g) => g.questions);
  const [open, setOpen] = useOpened(all.map((q) => q.id), false);
  if (!all.length) return null;
  return (
    <Panel title="Other questions">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-2 text-left hover:text-violet-soft">
        <ChevronDown size={15} className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Not under a lecture</span>
          <span className="block text-xs text-ink-muted">
            {answeredOf(all)} of {all.length} answered. Press the pencil on one to move it to a lecture.
          </span>
        </span>
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-4 sm:pl-6">
          {groups.map((g) => (
            <section key={g.name}>
              <h3 className="st-label mb-1">{g.name}</h3>
              <ul className="divide-y divide-line/60">
                {g.questions.map((q) => (
                  <QuestionRow key={q.id} q={q} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}
