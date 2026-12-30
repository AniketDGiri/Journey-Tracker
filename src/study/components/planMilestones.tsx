import { useMemo, useState } from 'react';
import { CalendarClock, Flag } from 'lucide-react';
import type { Milestone } from '../domain/lifePlan';
import { applyMilestonePlan, lateMilestones, milestonePlan, planMilestoneProgress, redateMilestones } from '../engine/planMilestones';
import { cn } from '../lib/cn';
import { formatDay } from '../lib/date';
import { useStore } from '../store/AppStore';
import { Button, Modal } from './ui';

function Dated({ list, old, reached }: { list: Milestone[]; old?: boolean; reached?: (id: string) => boolean }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {list.map((m) => (
        <li key={m.id} className="flex justify-between gap-3">
          <span className={cn('min-w-0 break-words', old && 'text-ink-soft line-through decoration-ink-faint')}>{m.title}</span>
          <span className="num shrink-0 text-xs text-ink-muted">{reached?.(m.id) ? 'Reached' : formatDay(m.due)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Puts the plan's milestones on the interview goal: a look at the list first, then one press. Gone once they are there. */
export function PlanMilestoneSetup({ goalId }: { goalId?: string }) {
  const { state, today, act } = useStore();
  const [open, setOpen] = useState(false);
  const plan = useMemo(() => milestonePlan(state, today), [state, today]);
  if (!plan.goalId || !plan.add.length || (goalId && goalId !== plan.goalId)) return null;
  const titleOf = (id: string) => [...plan.add, ...(state.lifePlan?.milestones ?? [])].find((m) => m.id === id)?.title ?? id;
  const reached = (id: string) => planMilestoneProgress(state, id).done;
  const next = plan.add.find((m) => !reached(m.id));
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet/40 bg-violet/[0.06] p-4">
      <div className="min-w-0 flex-[1_1_240px]">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Flag size={15} className="shrink-0 text-violet-soft" aria-hidden="true" /> {plan.add.length} milestones that follow your weekly plan
        </p>
        <p className="mt-0.5 text-xs text-ink-muted">
          They count your real work and tick themselves.{next && ` Next: ${next.title.replace(' · ', ', ')}, by ${formatDay(next.due)}.`}
        </p>
      </div>
      <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
        See and add
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Milestones for your interview goal"
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                act((s, c) => applyMilestonePlan(s, c.today), { success: `${plan.add.length} milestones added` });
                setOpen(false);
              }}
            >
              {plan.replace.length ? `Remove ${plan.replace.length}, add ${plan.add.length}` : `Add ${plan.add.length} milestones`}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-ink-soft">Dates assume 3 new DSA problems and 4 lecture sessions a week, with a week to spare on most. You can change any of them later.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          {(['sd', 'dsa'] as const).map((t) => (
            <div key={t}>
              <p className="st-label mb-2">{t === 'sd' ? 'System Design' : 'DSA'}</p>
              <Dated reached={reached} list={plan.add.filter((m) => m.id.startsWith(`ms_plan_${t}-`)).map((m) => ({ ...m, title: m.title.slice(m.title.indexOf('· ') + 2) }))} />
            </div>
          ))}
        </div>
        {plan.replace.length > 0 && (
          <div className="mt-5">
            <p className="st-label mb-2">Removed: older milestones not reached yet ({plan.replace.length})</p>
            <Dated list={plan.replace} old />
            <p className="mt-2 text-xs text-ink-muted">These can’t be brought back. Your problems, lectures and progress stay, and so do milestones you already reached.</p>
          </div>
        )}
        {plan.repoint.length > 0 && (
          <ul className="mt-4 flex flex-col gap-1 text-xs text-ink-muted">
            {plan.repoint.map((r) => (
              <li key={r.id}>
                {r.title} will wait for {r.to.map(titleOf).join(', ')}.
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </section>
  );
}

/** A plan milestone's date has passed: offer dates that fit from today. */
export function RedateMilestones({ goalId }: { goalId: string }) {
  const { state, today, act } = useStore();
  const late = useMemo(() => lateMilestones(state, goalId, today), [state, goalId, today]);
  if (!late.length) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-2/50 px-3 py-2.5">
      <p className="min-w-0 flex-[1_1_200px] text-sm text-ink-soft">Some topics take longer. Set new dates that fit from today?</p>
      <Button size="sm" variant="secondary" onClick={() => act((s, c) => redateMilestones(s, goalId, c), { success: `${late.length} date${late.length === 1 ? '' : 's'} moved` })}>
        <CalendarClock size={14} aria-hidden="true" /> Move {late.length} date{late.length === 1 ? '' : 's'}
      </Button>
    </div>
  );
}
