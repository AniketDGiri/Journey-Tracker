import { useMemo, useState, type ReactNode } from 'react';
import { CalendarDays, Trash2 } from 'lucide-react';
import type { GoalPeriod } from '../../domain/types';
import { useStore } from '../../store/AppStore';
import { useUI } from '../../store/ui';
import { addGoal, addGoals, addQuestionGoal, moveGoal, removeGoal } from '../../engine/actions';
import { evaluateGoals, periodStart, type GoalView } from '../../engine/plan';
import { addDays, addMonths, formatDay, monthYear, startOfWeek } from '../../lib/date';
import { cn } from '../../lib/cn';
import { Button, Field, Modal } from '../ui';
import { lineOf } from '../../engine/lessonGoals';
import { LectureSheet } from '../lectures';
import { GoalWhen, GoalStatusBadge, StepChecklist, WHOLE } from '../planner';

interface Option {
  key: string;
  label: string;
  sub: string;
  period: GoalPeriod;
  day: string;
}

/** The plan windows offered (today, tomorrow, this/next week, this/next month, a date) and the one picked. */
function usePeriod() {
  const { today } = useStore();
  const options: Option[] = useMemo(() => {
    const ws = startOfWeek(today);
    return [
      { key: 'today', label: 'Today', sub: formatDay(today), period: 'day', day: today },
      { key: 'tomorrow', label: 'Tomorrow', sub: formatDay(addDays(today, 1)), period: 'day', day: addDays(today, 1) },
      { key: 'week', label: 'This week', sub: `${formatDay(ws)} – ${formatDay(addDays(ws, 6))}`, period: 'week', day: today },
      { key: 'next-week', label: 'Next week', sub: `${formatDay(addDays(ws, 7))} – ${formatDay(addDays(ws, 13))}`, period: 'week', day: addDays(ws, 7) },
      { key: 'month', label: 'This month', sub: monthYear(today), period: 'month', day: today },
      { key: 'next-month', label: 'Next month', sub: monthYear(addMonths(today, 1)), period: 'month', day: addMonths(today, 1) },
    ];
  }, [today]);
  const [choice, setChoice] = useState<string>('today');
  const [date, setDate] = useState(addDays(today, 2));
  const target = choice === 'date' ? { period: 'day' as GoalPeriod, day: date } : options.find((o) => o.key === choice)!;
  const invalid = choice === 'date' && (!date || date < today);
  return { options, choice, setChoice, date, setDate, target, invalid };
}

function PeriodPicker({ p }: { p: ReturnType<typeof usePeriod> }) {
  const { today } = useStore();
  return (
    <>
      <fieldset>
        <legend className="mb-2 text-xs font-medium text-ink-soft">When will you do it?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Plan period">
          {[...p.options, { key: 'date', label: 'On a date', sub: 'Pick a day', period: 'day' as GoalPeriod, day: p.date }].map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={p.choice === o.key}
              onClick={() => p.setChoice(o.key)}
              className={cn(
                'flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors',
                p.choice === o.key ? 'border-violet bg-violet/10 shadow-[inset_0_0_0_1px_rgba(139,92,246,0.5)]' : 'border-line-strong hover:border-violet/40',
              )}
            >
              <span className="text-sm font-medium">{o.label}</span>
              <span className="text-[11px] text-ink-muted">{o.sub}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {p.choice === 'date' && (
        <Field label="Date" htmlFor="plan-date">
          <input id="plan-date" type="date" className="st-input num w-48" min={today} value={p.date} onChange={(e) => p.setDate(e.target.value)} />
        </Field>
      )}
    </>
  );
}

function AlreadyPlanned({ views }: { views: GoalView[] }) {
  const { act } = useStore();
  if (!views.length) return null;
  return (
    <div>
      <p className="st-label mb-2">Already planned</p>
      <ul className="flex flex-col gap-1.5">
        {views.map((v) => (
          <li key={v.goal.id} className="flex items-center gap-2 text-sm">
            <GoalWhen view={v} />
            <GoalStatusBadge status={v.status} />
            <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" aria-label="Remove from plan" onClick={() => act((s) => removeGoal(s, v.goal.id), { success: 'Removed from plan' })}>
              <Trash2 size={13} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[11px] text-ink-muted">
      <CalendarDays size={13} className="mt-px shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Add an item, a sub-item or a question to the plan: a day, a date, a week or a month. */
export function PlanSheet(props: { itemId?: string; subItemId?: string; goalId?: string; questionId?: string }) {
  const { state } = useStore();
  if (props.itemId && !props.subItemId && lineOf(state, props.itemId)) return <LectureSheet lessonId={props.itemId} goalId={props.goalId} />;
  return props.questionId ? <QuestionPlan questionId={props.questionId} goalId={props.goalId} /> : <ItemPlan itemId={props.itemId ?? ''} subItemId={props.subItemId} goalId={props.goalId} />;
}

function QuestionPlan({ questionId, goalId }: { questionId: string; goalId?: string }) {
  const { state, act, today } = useStore();
  const { close } = useUI();
  const p = usePeriod();
  const question = (state.questions ?? []).find((q) => q.id === questionId);
  const moving = goalId ? state.goals.find((g) => g.id === goalId) : undefined;
  const existing = useMemo(() => evaluateGoals(state, today).filter((v) => v.goal.questionId === questionId && v.goal.id !== goalId), [state, today, questionId, goalId]);

  if (!question) {
    return (
      <Modal open onClose={close} title="Question not found">
        <p className="text-sm text-ink-muted">This question may have been deleted.</p>
      </Modal>
    );
  }
  const save = () => {
    const ok = act((s, ctx) => (moving ? moveGoal(s, moving.id, p.target.period, p.target.day, ctx) : addQuestionGoal(s, { questionId, period: p.target.period, day: p.target.day }, ctx)), {
      success: moving ? 'Goal moved' : `Planned: ${question.text}`,
    });
    if (ok) close();
  };
  return (
    <Modal
      open
      onClose={close}
      title={moving ? 'Move goal' : 'Add question to plan'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={p.invalid}>
            {moving ? 'Move' : 'Add to plan'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="rounded-lg border border-line bg-surface-2/50 px-3 py-2.5">
          <p className="text-sm font-medium">{question.text}</p>
          <p className="text-xs text-ink-muted">
            Question{question.concepts.length ? ` · ${question.concepts.length} concept${question.concepts.length === 1 ? '' : 's'} to learn first` : ''}
          </p>
        </div>
        <PeriodPicker p={p} />
        <Hint>Completes when you mark the question answered. Planned for today, it becomes one of today’s Daily Quest objectives.</Hint>
        <AlreadyPlanned views={existing} />
      </div>
    </Modal>
  );
}

function ItemPlan({ itemId, subItemId, goalId }: { itemId: string; subItemId?: string; goalId?: string }) {
  const { state, act, today } = useStore();
  const { close } = useUI();
  const p = usePeriod();
  const item = state.items.find((i) => i.id === itemId);
  const sub = subItemId ? item?.subItems?.find((s) => s.id === subItemId) : undefined;
  const moving = goalId ? state.goals.find((g) => g.id === goalId) : undefined;

  // Planning (not moving) an item with open steps: tick several at once, starting from the one clicked.
  const [picked, setPicked] = useState<string[]>([subItemId ?? WHOLE]);
  const multi = !moving && (item?.subItems ?? []).some((s) => !s.done);

  const existing = useMemo(
    () => evaluateGoals(state, today).filter((v) => !v.goal.questionId && v.goal.itemId === itemId && v.goal.subItemId === subItemId && v.goal.id !== goalId),
    [state, today, itemId, subItemId, goalId],
  );

  if (!item) {
    return (
      <Modal open onClose={close} title="Item not found">
        <p className="text-sm text-ink-muted">This item may have been deleted.</p>
      </Modal>
    );
  }

  const { target } = p;
  const start = periodStart(target.period, target.day);
  const chosen = multi ? picked.filter((id) => !state.goals.some((g) => g.itemId === itemId && (g.subItemId ?? WHOLE) === id && g.period === target.period && g.start === start)) : [];
  const titleOf = (id: string) => (id === WHOLE ? item.title : (item.subItems?.find((s) => s.id === id)?.title ?? ''));

  const save = () => {
    const ok = act(
      (s, ctx) =>
        moving
          ? moveGoal(s, moving.id, target.period, target.day, ctx)
          : multi
            ? addGoals(s, { itemId, subItemIds: chosen.map((id) => id || undefined), period: target.period, day: target.day }, ctx)
            : addGoal(s, { itemId, subItemId, period: target.period, day: target.day }, ctx),
      { success: moving ? 'Goal moved' : multi && chosen.length > 1 ? `Planned ${chosen.length} items` : `Planned: ${multi ? titleOf(chosen[0]) : (sub?.title ?? item.title)}` },
    );
    if (ok) close();
  };

  return (
    <Modal
      open
      onClose={close}
      title={moving ? 'Move goal' : 'Add to plan'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={p.invalid || (multi && chosen.length === 0)}>
            {moving ? 'Move' : multi && chosen.length > 1 ? `Add ${chosen.length} to plan` : 'Add to plan'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {multi ? (
          <div className="rounded-lg border border-line bg-surface-2/50 px-3 py-2.5">
            <p className="mb-2 text-sm font-medium">{item.title}</p>
            <StepChecklist item={item} period={target.period} day={target.day} picked={picked} onChange={setPicked} />
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-surface-2/50 px-3 py-2.5">
            <p className="text-sm font-medium">{sub?.title ?? item.title}</p>
            {sub && <p className="text-xs text-ink-muted">Sub-item of {item.title}</p>}
          </div>
        )}

        <PeriodPicker p={p} />

        <Hint>
          {(multi ? !picked.includes(WHOLE) : sub)
            ? 'Completes when you tick the sub-item.'
            : 'Completes when you log real work on this item in that window — a solve, attempt, revision, rubric step, ticked sub-item or linked session.'}
        </Hint>

        <AlreadyPlanned views={existing} />
      </div>
    </Modal>
  );
}
