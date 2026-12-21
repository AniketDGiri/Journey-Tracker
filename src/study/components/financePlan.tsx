import { useMemo, useState, type FormEvent } from 'react';
import { Check, Landmark, Pencil, PiggyBank, Plane, Plus, ShieldCheck, ShoppingBag, Trash2, TrendingUp } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { rupees, type Loan, type Purchase } from '../domain/money';
import { deleteLoan, deletePurchase, loanRepaid, moneyOf, saveLoan, savePurchase, setTargets, targetsOf, yearMonths } from '../engine/money';
import { tripsOf } from '../engine/trips';
import { diffDays, monthYear } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Panel } from './ui';

/**
 * Money → Plan: targets for saving, investing, the emergency fund, loans and big purchases, set
 * against what the Money entries say actually happened. For planning and tracking, not advice.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const num = (s: string) => Number(s.replace(/[₹,\s]/g, '')) || 0;

export function FinancePlan({ year }: { year: string }) {
  const { state, act, today } = useStore();
  const m = moneyOf(state);
  const t = targetsOf(m);
  const months = useMemo(() => yearMonths(m, year), [m, year]);
  const nowIdx = year === today.slice(0, 4) ? Number(today.slice(5, 7)) - 1 : year < today.slice(0, 4) ? 11 : -1;
  const savedYear = months.reduce((n, x) => n + x.t.saved, 0);
  const investedYear = months.reduce((n, x) => n + x.t.invested, 0);
  const pace = t.annualSavings ? (t.annualSavings * (nowIdx + 1)) / 12 : 0;
  const trips = tripsOf(state, today).filter((v) => v.trip.start.startsWith(year) && v.status !== 'cancelled');
  const tripBudget = trips.reduce((n, v) => n + v.trip.budget, 0);
  const tripSpent = trips.reduce((n, v) => n + v.spent, 0);

  return (
    <div className="flex flex-col gap-5">
      <p className="rounded-lg border border-line bg-surface-2/40 px-4 py-2.5 text-xs text-ink-muted">
        Set what you aim for; the numbers come from your Money entries. Money in “Savings &amp; investments” counts as saved, not spent. This is for planning and tracking: it doesn’t recommend investments.
      </p>

      <div className="grid gap-3 sm:grid-cols-4">
        <Tile icon={<PiggyBank size={14} />} label={`Saved in ${year}`} value={rupees(Math.round(savedYear))} sub={t.annualSavings ? `of ${rupees(t.annualSavings)} · pace ${rupees(Math.round(pace))}` : 'Set a yearly target below'} tone={t.annualSavings && savedYear < pace ? 'text-ember-soft' : 'text-jade'} />
        <Tile icon={<TrendingUp size={14} />} label="Invested" value={rupees(Math.round(investedYear))} sub={t.monthlyInvest ? `target ${rupees(t.monthlyInvest * (nowIdx + 1))} so far` : 'Set a monthly target below'} tone="text-arc-soft" />
        <Tile icon={<ShieldCheck size={14} />} label="Emergency fund" value={t.emergencyTarget ? `${Math.round((Math.min(t.emergencyNow, t.emergencyTarget) / t.emergencyTarget) * 100)}%` : '—'} sub={t.emergencyTarget ? `${rupees(t.emergencyNow)} of ${rupees(t.emergencyTarget)}` : 'Set a target below'} tone="text-violet-soft" />
        <Tile icon={<Plane size={14} />} label={`Travel ${year}`} value={tripBudget ? rupees(tripBudget) : '—'} sub={tripBudget ? `${rupees(tripSpent)} spent so far` : 'Trips with a budget show here'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Saved each month vs target" className="lg:col-span-7">
          <MonthChart values={months.map((x) => x.t.saved)} target={t.monthlySavings} nowIdx={nowIdx} color="#10b981" label="saved" />
        </Panel>
        <Panel title="Saved so far vs the year’s target" className="lg:col-span-5">
          <Cumulative values={months.map((x) => x.t.saved)} target={t.annualSavings} nowIdx={nowIdx} />
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Invested each month vs target" className="lg:col-span-7">
          <MonthChart values={months.map((x) => x.t.invested)} target={t.monthlyInvest} nowIdx={nowIdx} color="#3b82f6" label="invested" />
        </Panel>
        <Panel title="Targets" className="lg:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            <Amount label="Save in the year" value={t.annualSavings} onCommit={(n) => act((s) => setTargets(s, { annualSavings: n }), { success: 'Target saved' })} />
            <Amount label="Save each month" value={t.monthlySavings} onCommit={(n) => act((s) => setTargets(s, { monthlySavings: n }), { success: 'Target saved' })} />
            <Amount label="Invest each month" value={t.monthlyInvest} onCommit={(n) => act((s) => setTargets(s, { monthlyInvest: n }), { success: 'Target saved' })} />
            <span />
            <Amount label="Emergency fund target" value={t.emergencyTarget} onCommit={(n) => act((s) => setTargets(s, { emergencyTarget: n }), { success: 'Target saved' })} />
            <Amount label="Emergency fund now" value={t.emergencyNow} onCommit={(n) => act((s) => setTargets(s, { emergencyNow: n }), { success: 'Updated' })} />
          </div>
          {t.emergencyTarget > 0 && <Bar className="mt-4" value={t.emergencyNow / t.emergencyTarget} tone="violet" label={`Emergency fund ${rupees(t.emergencyNow)} of ${rupees(t.emergencyTarget)}`} />}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Loans loans={t.loans} />
        <Purchases purchases={t.purchases} />
      </div>
    </div>
  );
}

function Tile({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="st-panel p-3.5">
      <p className="st-label flex items-center gap-1.5">
        <span aria-hidden="true">{icon}</span> {label}
      </p>
      <p className={cn('num mt-1.5 text-xl font-semibold', tone)}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-[11px] text-ink-muted" title={sub}>{sub}</p>}
    </div>
  );
}

function MonthChart({ values, target, nowIdx, color, label }: { values: number[]; target: number; nowIdx: number; color: string; label: string }) {
  const w = 600;
  const h = 170;
  const max = Math.max(target, 1, ...values.map((v) => Math.abs(v)));
  const bw = w / 12;
  const zero = values.some((v) => v < 0) ? h * 0.75 : h;
  const scale = zero / max;
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h + 14}`} className="w-full" role="img" aria-label={`Money ${label} per month${target ? ` against a target of ${rupees(target)}` : ''}`}>
        {target > 0 && (
          <>
            <line x1={0} x2={w} y1={zero - target * scale} y2={zero - target * scale} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth={1} />
            <text x={2} y={zero - target * scale - 4} fontSize="11" fill="#f59e0b">
              target {rupees(target)}
            </text>
          </>
        )}
        <line x1={0} x2={w} y1={zero} y2={zero} stroke="currentColor" className="text-line" strokeWidth={1} />
        {values.map((v, i) => {
          const bh = Math.abs(v) * scale;
          return (
            <g key={i}>
              <title>{`${MONTHS[i]}: ${rupees(Math.round(v))} ${label}`}</title>
              <rect x={i * bw + bw * 0.2} y={v >= 0 ? zero - bh : zero} width={bw * 0.6} height={Math.max(bh, v ? 1.5 : 0)} rx={2} fill={v < 0 ? '#f43f5e' : color} opacity={i > nowIdx ? 0.25 : target && v < target ? 0.55 : 0.9} />
              <text x={i * bw + bw / 2} y={h + 12} textAnchor="middle" fontSize="11" fill="currentColor" className={i === nowIdx ? 'text-violet-soft' : 'text-ink-faint'}>
                {MONTHS[i]}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-[11px] text-ink-muted">Faded bars are below target. Red is a month where more went out than came in.</p>
    </div>
  );
}

function Cumulative({ values, target, nowIdx }: { values: number[]; target: number; nowIdx: number }) {
  const w = 300;
  const h = 130;
  const cum: number[] = [];
  values.forEach((v, i) => cum.push((cum[i - 1] ?? 0) + v));
  const shown = cum.slice(0, nowIdx + 1);
  const max = Math.max(target, 1, ...shown);
  const min = Math.min(0, ...shown);
  const x = (i: number) => (i / 11) * w;
  const y = (v: number) => h - ((v - min) / (max - min)) * h;
  return (
    <div>
      <svg viewBox={`-4 -4 ${w + 8} ${h + 22}`} className="w-full" role="img" aria-label={`Cumulative savings ${shown.length ? rupees(Math.round(shown[shown.length - 1])) : '₹0'}${target ? ` against a year target of ${rupees(target)}` : ''}`}>
        {target > 0 && <line x1={0} y1={y(0)} x2={w} y2={y(target)} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth={1.2} />}
        {shown.length > 0 && <polyline fill="none" stroke="#10b981" strokeWidth={2.2} points={shown.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />}
        {shown.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill="#10b981">
            <title>{`End of ${MONTHS[i]}: ${rupees(Math.round(v))}`}</title>
          </circle>
        ))}
        <text x={0} y={h + 15} fontSize="9" fill="currentColor" className="text-ink-faint">
          Jan
        </text>
        <text x={w} y={h + 15} fontSize="9" textAnchor="end" fill="currentColor" className="text-ink-faint">
          Dec
        </text>
      </svg>
      <p className="text-[11px] text-ink-muted">{target ? 'Green: saved so far. Dashed: the steady pace to reach the year’s target.' : 'Set a yearly savings target to see the pace line.'}</p>
    </div>
  );
}

function Amount({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [v, setV] = useState(value ? String(value) : '');
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setV(value ? String(value) : '');
  }
  return (
    <label className="flex flex-col gap-1 text-xs text-ink-soft">
      {label}
      <span className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-faint">₹</span>
        <input
          className="st-input num h-9 w-full pl-6"
          inputMode="numeric"
          value={v}
          placeholder="—"
          onChange={(e) => setV(e.target.value)}
          onBlur={() => num(v) !== value && onCommit(num(v))}
          onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
        />
      </span>
    </label>
  );
}

function Loans({ loans }: { loans: Loan[] }) {
  const { state, act } = useStore();
  const m = moneyOf(state);
  const [form, setForm] = useState<{ id?: string; name: string; total: string; paidBefore: string; emi: string } | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (act((s) => saveLoan(s, { id: form.id, name: form.name, total: num(form.total), paidBefore: num(form.paidBefore), emi: num(form.emi) }), { success: form.id ? 'Loan saved' : 'Loan added' })) setForm(null);
  };
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Landmark size={13} aria-hidden="true" /> Loans
        </span>
      }
      action={
        !form && (
          <Button size="sm" variant="ghost" onClick={() => setForm({ name: '', total: '', paidBefore: '', emi: '' })}>
            <Plus size={14} aria-hidden="true" /> Add
          </Button>
        )
      }
    >
      {loans.length === 0 && !form && <p className="text-sm text-ink-muted">No loans added. EMIs you log under “EMI &amp; loans” with the loan’s name in the note count as repayments.</p>}
      <ul className="flex flex-col gap-3">
        {loans.map((l) => {
          const paid = loanRepaid(m, l);
          const left = l.total - paid;
          const months = l.emi ? Math.ceil(left / l.emi) : null;
          return (
            <li key={l.id}>
              <div className="flex items-baseline gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{l.name}</span>
                <span className="num shrink-0 text-ink-soft">
                  {rupees(paid)} / {rupees(l.total)}
                </span>
                <button type="button" onClick={() => setForm({ id: l.id, name: l.name, total: String(l.total), paidBefore: String(l.paidBefore), emi: String(l.emi) })} aria-label={`Edit ${l.name}`} className="text-ink-faint hover:text-ink">
                  <Pencil size={12} />
                </button>
                <button type="button" onClick={() => window.confirm(`Remove the loan “${l.name}”?`) && act((s) => deleteLoan(s, l.id), { success: 'Loan removed' })} aria-label={`Remove ${l.name}`} className="text-ink-faint hover:text-rose">
                  <Trash2 size={12} />
                </button>
              </div>
              <Bar className="mt-1.5" value={paid / l.total} tone="jade" label={`${l.name}: ${Math.round((paid / l.total) * 100)}% repaid`} />
              <p className="mt-1 text-[11px] text-ink-muted">
                {left > 0 ? `${rupees(left)} left${months ? ` · about ${months} EMI${months === 1 ? '' : 's'} of ${rupees(l.emi)}` : ''}` : 'Repaid 🎉'}
              </p>
            </li>
          );
        })}
      </ul>
      {form && (
        <form onSubmit={submit} className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-violet/40 p-2.5">
          <input className="st-input col-span-2 h-9" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name, e.g. Car loan" aria-label="Loan name" autoFocus />
          <input className="st-input num h-9" inputMode="numeric" value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} placeholder="Total to repay ₹" aria-label="Total to repay" />
          <input className="st-input num h-9" inputMode="numeric" value={form.paidBefore} onChange={(e) => setForm({ ...form, paidBefore: e.target.value })} placeholder="Already repaid ₹" aria-label="Already repaid" />
          <input className="st-input num h-9" inputMode="numeric" value={form.emi} onChange={(e) => setForm({ ...form, emi: e.target.value })} placeholder="EMI ₹ a month" aria-label="Monthly EMI" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={!form.name.trim() || !num(form.total)}>
              Save
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

function Purchases({ purchases }: { purchases: Purchase[] }) {
  const { act, today } = useStore();
  const [form, setForm] = useState<{ id?: string; name: string; amount: string; month: string; saved: string } | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const prev = purchases.find((p) => p.id === form.id);
    if (act((s) => savePurchase(s, { id: form.id, name: form.name, amount: num(form.amount), month: form.month, saved: num(form.saved), doneAt: prev?.doneAt }), { success: form.id ? 'Saved' : 'Purchase planned' })) setForm(null);
  };
  const sorted = [...purchases].sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || a.month.localeCompare(b.month));
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <ShoppingBag size={13} aria-hidden="true" /> Planned big purchases
        </span>
      }
      action={
        !form && (
          <Button size="sm" variant="ghost" onClick={() => setForm({ name: '', amount: '', month: today.slice(0, 7), saved: '' })}>
            <Plus size={14} aria-hidden="true" /> Add
          </Button>
        )
      }
    >
      {purchases.length === 0 && !form && <p className="text-sm text-ink-muted">A phone, a laptop, furniture: plan it with a month, and see how much to set aside each month.</p>}
      <ul className="flex flex-col gap-3">
        {sorted.map((p) => {
          const monthsLeft = Math.max(1, Math.round(diffDays(today, `${p.month}-01`) / 30.4) + 1);
          const need = Math.max(0, p.amount - p.saved);
          return (
            <li key={p.id} className={cn(p.doneAt && 'opacity-60')}>
              <div className="flex items-baseline gap-2 text-sm">
                <span className={cn('min-w-0 flex-1 truncate font-medium', p.doneAt && 'line-through')}>{p.name}</span>
                <span className="text-[11px] text-ink-muted">{monthYear(`${p.month}-01`)}</span>
                <span className="num shrink-0 text-ink-soft">{rupees(p.amount)}</span>
                <button
                  type="button"
                  onClick={() => act((s) => savePurchase(s, { ...p, doneAt: p.doneAt ? undefined : today }), { success: p.doneAt ? 'Back on the list' : 'Bought' })}
                  aria-label={p.doneAt ? `${p.name}: not bought` : `${p.name}: bought`}
                  title={p.doneAt ? 'Not bought yet' : 'Bought'}
                  className={cn(p.doneAt ? 'text-jade' : 'text-ink-faint hover:text-jade')}
                >
                  <Check size={13} />
                </button>
                <button type="button" onClick={() => setForm({ id: p.id, name: p.name, amount: String(p.amount), month: p.month, saved: String(p.saved) })} aria-label={`Edit ${p.name}`} className="text-ink-faint hover:text-ink">
                  <Pencil size={12} />
                </button>
                <button type="button" onClick={() => window.confirm(`Remove “${p.name}”?`) && act((s) => deletePurchase(s, p.id), { success: 'Removed' })} aria-label={`Remove ${p.name}`} className="text-ink-faint hover:text-rose">
                  <Trash2 size={12} />
                </button>
              </div>
              {!p.doneAt && (
                <>
                  <Bar className="mt-1.5" value={p.saved / p.amount} tone="arc" label={`${p.name}: ${rupees(p.saved)} set aside`} />
                  <p className="mt-1 text-[11px] text-ink-muted">{need ? `${rupees(p.saved)} set aside · ${rupees(Math.ceil(need / monthsLeft))} a month to be ready` : 'Fully set aside'}</p>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {form && (
        <form onSubmit={submit} className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-violet/40 p-2.5">
          <input className="st-input col-span-2 h-9" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="What, e.g. New laptop" aria-label="Purchase" autoFocus />
          <input className="st-input num h-9" inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Price ₹" aria-label="Price" />
          <input type="month" className="st-input num h-9" value={form.month} onChange={(e) => e.target.value && setForm({ ...form, month: e.target.value })} aria-label="Planned month" />
          <input className="st-input num h-9" inputMode="numeric" value={form.saved} onChange={(e) => setForm({ ...form, saved: e.target.value })} placeholder="Set aside so far ₹" aria-label="Set aside so far" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={!form.name.trim() || !num(form.amount)}>
              Save
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
