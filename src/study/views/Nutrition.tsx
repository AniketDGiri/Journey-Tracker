import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Utensils } from 'lucide-react';
import { MEAL_SLOTS, NUTRITION_PLAN } from '../domain/nutrition';
import { useStore } from '../store/AppStore';
import { addExtra, dayTotals, getDay, history, logMeal, removeExtra, summary, updateExtra } from '../engine/nutrition';
import { addDays, formatDay, shortWeekday } from '../lib/date';
import { useFollowToday } from '../lib/followToday';
import { cn } from '../lib/cn';
import { Bar, Button, Empty, Panel } from '../components/ui';

/**
 * Diet plan: no prescribed meals or recipes. In four blocks (breakfast, lunch, dinner, evening snacks)
 * you write what you ate, its calories and its protein, and the day adds up against your targets.
 */

function Meter({ label, value, target, unit, mode }: { label: string; value: number; target: number; unit: string; mode: 'ceiling' | 'floor' }) {
  const over = mode === 'ceiling' && value > target;
  const met = mode === 'floor' ? value >= target : value <= target;
  const left = target - value;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="st-label">{label}</p>
        <p className="num text-[11px] text-ink-muted">
          {mode === 'ceiling' ? (over ? `${-left} ${unit} over` : `${left} ${unit} left`) : met ? 'Goal hit' : `${left} ${unit} to go`}
        </p>
      </div>
      <p className="num mt-1 text-3xl font-semibold">
        {value}
        <span className="text-sm font-normal text-ink-muted">
          {' '}
          / {target} {unit}
        </span>
      </p>
      <Bar value={value / target} tone={over ? 'ember' : mode === 'floor' && met ? 'jade' : mode === 'floor' ? 'violet' : 'arc'} className="mt-2 h-2" label={`${label} ${value} of ${target}`} />
    </div>
  );
}

const digits = (v: string) => v.replace(/\D/g, '');

/** One saved entry: the three fields stay editable in place and save when you leave them or press Enter. */
function EntryRow({ name, cal, protein, onSave, onRemove, readOnlyName }: { name: string; cal: number; protein: number; onSave: (p: { name?: string; cal?: number; protein?: number }) => void; onRemove: () => void; readOnlyName?: boolean }) {
  const commitOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
  };
  return (
    <li className="flex items-center gap-2 py-1.5">
      {readOnlyName ? (
        <span className="min-w-0 flex-1 truncate px-2 text-sm">{name}</span>
      ) : (
        <input
          key={`n${name}`}
          className="st-input h-9 min-w-0 flex-1 border-transparent bg-transparent hover:border-line focus:border-line"
          defaultValue={name}
          aria-label="What I ate"
          onKeyDown={commitOnEnter}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== name) onSave({ name: v });
            else e.target.value = name;
          }}
        />
      )}
      <label className="flex items-center gap-1">
        <input
          key={`c${cal}`}
          className="st-input num h-9 w-20 border-transparent bg-transparent text-right hover:border-line focus:border-line"
          inputMode="numeric"
          defaultValue={cal}
          aria-label={`${name} calories`}
          onKeyDown={commitOnEnter}
          onChange={(e) => (e.target.value = digits(e.target.value))}
          onBlur={(e) => {
            const n = Number(e.target.value || 0);
            if (n !== cal) onSave({ cal: n });
          }}
        />
        <span className="text-xs text-ink-muted">kcal</span>
      </label>
      <label className="flex items-center gap-1">
        <input
          key={`p${protein}`}
          className="st-input num h-9 w-16 border-transparent bg-transparent text-right hover:border-line focus:border-line"
          inputMode="numeric"
          defaultValue={protein}
          aria-label={`${name} protein grams`}
          onKeyDown={commitOnEnter}
          onChange={(e) => (e.target.value = digits(e.target.value))}
          onBlur={(e) => {
            const n = Number(e.target.value || 0);
            if (n !== protein) onSave({ protein: n });
          }}
        />
        <span className="text-xs text-ink-muted">g</span>
      </label>
      <button className="rounded p-1.5 text-ink-faint hover:text-rose" aria-label={`Remove ${name}`} onClick={onRemove}>
        <Trash2 size={14} />
      </button>
    </li>
  );
}

type Entry = { key: string; name: string; cal: number; protein: number; readOnlyName?: boolean; save: (p: { name?: string; cal?: number; protein?: number }) => void; remove: () => void };

/** One meal block: its own three-box form and the entries written in it. */
function MealBlock({ label, entries, onAdd, disabled }: { label: string; entries: Entry[]; onAdd?: (f: { name: string; cal: number; protein: number }) => boolean; disabled: boolean }) {
  const [food, setFood] = useState({ name: '', cal: '', protein: '' });
  const nameRef = useRef<HTMLInputElement>(null);
  const cal = entries.reduce((s, e) => s + e.cal, 0);
  const protein = entries.reduce((s, e) => s + e.protein, 0);

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!onAdd || !food.name.trim()) return;
    if (onAdd({ name: food.name, cal: Number(food.cal) || 0, protein: Number(food.protein) || 0 })) {
      setFood({ name: '', cal: '', protein: '' });
      nameRef.current?.focus();
    }
  };

  return (
    <section className={cn('rounded-xl border p-4', entries.length ? 'border-arc/40 bg-arc/[0.04]' : 'border-line')} aria-label={label}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        <span className="num text-xs text-ink-muted">{entries.length ? `${cal} kcal · ${protein} g` : ''}</span>
      </div>
      {onAdd && (
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={add}>
          <input ref={nameRef} className="st-input h-9 min-w-[140px] flex-1" placeholder="What I ate" value={food.name} onChange={(e) => setFood({ ...food, name: e.target.value })} aria-label={`${label}: what I ate`} disabled={disabled} autoComplete="off" />
          <input className="st-input num h-9 w-20" inputMode="numeric" placeholder="kcal" value={food.cal} onChange={(e) => setFood({ ...food, cal: digits(e.target.value) })} aria-label={`${label}: calories`} disabled={disabled} />
          <input className="st-input num h-9 w-24" inputMode="numeric" placeholder="Protein g" value={food.protein} onChange={(e) => setFood({ ...food, protein: digits(e.target.value) })} aria-label={`${label}: protein grams`} disabled={disabled} />
          <Button type="submit" size="sm" variant="secondary" className="h-9" disabled={!food.name.trim() || disabled} aria-label={`Add to ${label}`}>
            <Plus size={14} aria-hidden="true" /> Add
          </Button>
        </form>
      )}
      {entries.length > 0 && (
        <ul className="mt-2 flex flex-col divide-y divide-line/60">
          {entries.map((e) => (
            <EntryRow key={e.key} name={e.name} cal={e.cal} protein={e.protein} readOnlyName={e.readOnlyName} onSave={e.save} onRemove={e.remove} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Nutrition() {
  const { state, act, today } = useStore();
  const [date, setDate] = useFollowToday(today);

  const totals = dayTotals(state, date);
  const day = getDay(state, date);
  const hist = useMemo(() => history(state, today, 14), [state, today]);
  const sum = summary(hist);
  const maxCal = Math.max(state.nutrition.calorieBudget * 1.25, ...hist.map((h) => h.cal));
  const { calorieBudget, proteinGoal } = state.nutrition;
  const future = date > today;

  // Meals logged from the old preset plan share the block ids, so they show (and still count) in their block.
  const oldMeal = (id: string): Entry[] => {
    const m = day.meals[id];
    if (!m) return [];
    const name = NUTRITION_PLAN.meals.find((x) => x.id === id)?.name ?? 'Meal';
    return [
      {
        key: `${date}-${id}-${m.cal}-${m.protein}`,
        name,
        cal: m.cal,
        protein: m.protein,
        readOnlyName: true,
        save: (p) => act((s, ctx) => logMeal(s, date, id, { optionId: m.optionId, cal: p.cal ?? m.cal, protein: p.protein ?? m.protein }, ctx), { silent: true }),
        remove: () => act((s, ctx) => logMeal(s, date, id, null, ctx), { silent: true }),
      },
    ];
  };
  const extra = (e: (typeof day.extras)[number]): Entry => ({
    key: e.id,
    name: e.name,
    cal: e.cal,
    protein: e.protein,
    save: (p) => act((s) => updateExtra(s, date, e.id, p), { silent: true }),
    remove: () => act((s) => removeExtra(s, date, e.id), { silent: true }),
  });
  const slotIds = new Set<string>(MEAL_SLOTS.map((s) => s.id));
  const unsorted = [...day.extras.filter((e) => !e.slot || !slotIds.has(e.slot)).map(extra), ...Object.keys(day.meals).filter((id) => !slotIds.has(id)).flatMap(oldMeal)];

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Diet plan"
        action={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => setDate((d) => addDays(d, -1))}>
              <ChevronLeft size={16} />
            </Button>
            <span className="min-w-[110px] text-center text-sm font-medium" aria-live="polite">
              {shortWeekday(date)}, {formatDay(date, today)}
            </span>
            <Button variant="ghost" size="icon" aria-label="Next day" onClick={() => setDate((d) => addDays(d, 1))} disabled={date >= today}>
              <ChevronRight size={16} />
            </Button>
          </div>
        }
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <Meter label="Calories" value={totals.cal} target={calorieBudget} unit="kcal" mode="ceiling" />
          <Meter label="Protein" value={totals.protein} target={proteinGoal} unit="g" mode="floor" />
        </div>

        <div className="mt-5 grid gap-3 border-t border-line pt-4 lg:grid-cols-2">
          {MEAL_SLOTS.map((slot) => (
            <MealBlock
              key={`${slot.id}-${date}`}
              label={slot.label}
              disabled={future}
              entries={[...oldMeal(slot.id), ...day.extras.filter((e) => e.slot === slot.id).map(extra)]}
              onAdd={(f) => !!act((s, ctx) => addExtra(s, date, { ...f, slot: slot.id }, ctx), { silent: true })}
            />
          ))}
          {unsorted.length > 0 && <MealBlock label="Other" disabled={future} entries={unsorted} />}
        </div>
      </Panel>

      <Panel title="Last 14 days">
        <dl className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <dt className="st-label">Days logged</dt>
            <dd className="num mt-1 text-lg font-semibold">{sum.loggedDays}/14</dd>
          </div>
          <div>
            <dt className="st-label">Within budget</dt>
            <dd className="num mt-1 text-lg font-semibold">{sum.withinBudget}</dd>
          </div>
          <div>
            <dt className="st-label">Protein goal hit</dt>
            <dd className="num mt-1 text-lg font-semibold">{sum.proteinHit}</dd>
          </div>
          <div>
            <dt className="st-label">Avg (logged days)</dt>
            <dd className="num mt-1 text-lg font-semibold">{sum.loggedDays ? `${sum.avgCal} kcal · ${sum.avgProtein} g` : '—'}</dd>
          </div>
        </dl>
        {sum.loggedDays ? (
          <figure>
            <figcaption className="st-label mb-2">Calories vs budget ({calorieBudget})</figcaption>
            <div className="relative flex h-28 items-end gap-1.5 border-b border-line" role="img" aria-label={`Daily calories: ${hist.map((h) => (h.logged ? h.cal : 'not logged')).join(', ')}`}>
              <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink-faint" style={{ bottom: `${(calorieBudget / maxCal) * 100}%` }} aria-hidden="true" />
              {hist.map((h) => (
                <button key={h.date} onClick={() => setDate(h.date)} title={`${formatDay(h.date)}: ${h.logged ? `${h.cal} kcal · ${h.protein} g` : 'not logged'}`} className="flex h-full flex-1 flex-col justify-end" aria-label={`Open ${formatDay(h.date)}`}>
                  <span className={cn('w-full rounded-t-[3px]', !h.logged ? 'bg-surface-3' : h.withinBudget ? 'bg-arc' : 'bg-ember', h.date === date && 'ring-1 ring-ink-soft')} style={{ height: h.logged ? `${(h.cal / maxCal) * 100}%` : '3px' }} />
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-muted">Dashed line = budget. Click a bar to open that day.</p>
          </figure>
        ) : (
          <Empty icon={<Utensils size={20} />} title="Nothing logged yet">
            Write what you ate in the blocks above. Calories and protein add up here.
          </Empty>
        )}
      </Panel>
    </div>
  );
}
