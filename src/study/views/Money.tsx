import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy, Pencil, PiggyBank, RefreshCw, Search, Sheet, Trash2, Wallet, X } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { METHODS, rupees, type MoneyEntry, type MoneyKind } from '../domain/money';
import { addEntry, deleteEntry, entriesIn, liveEntries, moneyOf, setBudget, setList, setMoneySheet, totals, updateEntry, yearMonths, type EntryInput } from '../engine/money';
import { isScriptUrl } from '../store/sheetMirror';
import { addMonths, formatDay, monthYear, parseDayKey } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Empty, Field, Panel, Segmented } from '../components/ui';
import { syncMoneyNow, useMoneySync } from '../components/MoneySync';
import { FinancePlan } from '../components/financePlan';

/**
 * Productivity → Money: what comes in and where it goes, month by month and across the year,
 * with budgets per category. Optionally shared with a Google Sheet that your wife writes in too.
 */

type View = 'month' | 'year' | 'plan' | 'setup';

export function Money() {
  const { today } = useStore();
  const [view, setView] = useState<View>('month');
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  const shift = (n: number) => setMonth((view === 'year' || view === 'plan') ? `${Number(month.slice(0, 4)) + n}${month.slice(4)}` : addMonths(first, n).slice(0, 7));
  const isNow = (view === 'year' || view === 'plan') ? month.slice(0, 4) === today.slice(0, 4) : month === today.slice(0, 7);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ MONEY ]</p>
          <h1 className="mt-1 text-2xl font-semibold">{view === 'plan' ? `${month.slice(0, 4)} plan` : view === 'year' ? month.slice(0, 4) : view === 'month' ? monthYear(first) : 'Money setup'}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">{view === 'setup' ? 'Budgets, categories and the shared Google Sheet.' : 'Where your money came from and where it went.'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view !== 'setup' && (
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" onClick={() => shift(-1)} aria-label={(view === 'year' || view === 'plan') ? 'Previous year' : 'Previous month'}>
                <ChevronLeft size={16} />
              </Button>
              <Button size="sm" variant="secondary" disabled={isNow} onClick={() => setMonth(today.slice(0, 7))}>
                {(view === 'year' || view === 'plan') ? 'This year' : 'This month'}
              </Button>
              <Button size="icon" variant="ghost" onClick={() => shift(1)} aria-label={(view === 'year' || view === 'plan') ? 'Next year' : 'Next month'}>
                <ChevronRight size={16} />
              </Button>
            </div>
          )}
          <Segmented
            label="Money view"
            value={view}
            onChange={setView}
            options={[
              { value: 'month', label: 'Month' },
              { value: 'year', label: 'Year' },
              { value: 'plan', label: 'Plan' },
              { value: 'setup', label: 'Setup' },
            ]}
          />
        </div>
      </div>
      <SheetStrip onSetup={() => setView('setup')} />
      {view === 'month' && <MonthView month={month} />}
      {view === 'year' && <YearView year={month.slice(0, 4)} openMonth={(m) => (setMonth(m), setView('month'))} />}
      {view === 'plan' && <FinancePlan year={month.slice(0, 4)} />}
      {view === 'setup' && <Setup />}
    </div>
  );
}

// ── Sync line ──────────────────────────────────────────────────────────

function SheetStrip({ onSetup }: { onSetup: () => void }) {
  const { state } = useStore();
  const m = moneyOf(state);
  const st = useMoneySync();
  const pending = m.entries.filter((e) => e.dirty).length;
  if (!m.sheet) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-2/50 px-4 py-2.5 text-sm text-ink-soft">
        <Sheet size={15} className="text-ink-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">Share this with your wife: connect a Google Sheet you both write in, and her entries show here too.</span>
        <Button size="sm" variant="secondary" onClick={onSetup}>
          Set up the sheet
        </Button>
      </div>
    );
  }
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2 text-xs', st.phase === 'error' ? 'border-rose/40 bg-rose/[0.06] text-rose' : 'border-line bg-surface-2/40 text-ink-muted')} role="status">
      <Sheet size={14} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {state.mode !== 'real'
          ? 'Sheet sync is paused while sample data is loaded.'
          : st.phase === 'error'
            ? `Google Sheet: ${st.error}`
            : st.phase === 'syncing'
              ? 'Syncing with the Google Sheet…'
              : st.lastOk
                ? `In sync with the Google Sheet · ${new Date(st.lastOk).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${pending ? ` · ${pending} waiting to send` : ''}`
                : 'Connecting to the Google Sheet…'}
      </span>
      <Button size="sm" variant="ghost" onClick={syncMoneyNow} disabled={st.phase === 'syncing' || state.mode !== 'real'}>
        <RefreshCw size={13} aria-hidden="true" className={st.phase === 'syncing' ? 'animate-spin' : undefined} /> Sync now
      </Button>
    </div>
  );
}


// ── Month ──────────────────────────────────────────────────────────────

const blankInput = (date: string, m: ReturnType<typeof moneyOf>): EntryInput => ({ date, kind: 'expense', amount: 0, category: m.categories[0] ?? 'Other', who: m.people[0] ?? '', note: '', method: 'UPI' });

function MonthView({ month }: { month: string }) {
  const { state, act, today } = useStore();
  const m = moneyOf(state);
  const list = useMemo(() => entriesIn(m, month), [m, month]);
  const t = useMemo(() => totals(list), [list]);
  const prev = useMemo(() => totals(entriesIn(m, addMonths(`${month}-01`, -1).slice(0, 7))), [m, month]);
  const [who, setWho] = useState('all');
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string>();
  const defaultDay = month === today.slice(0, 7) ? today : `${month}-01`;
  const [draft, setDraft] = useState<EntryInput & { amountText: string }>(() => ({ ...blankInput(defaultDay, m), amountText: '' }));
  // Moving to another month moves the form's default date with it (unless you're editing).
  const [formMonth, setFormMonth] = useState(month);
  if (formMonth !== month && !editing) {
    setFormMonth(month);
    setDraft((d) => ({ ...d, date: defaultDay }));
  }

  const cats = draft.kind === 'income' ? m.incomeCategories : m.categories;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input: EntryInput = { ...draft, amount: Number(draft.amountText.replace(/[₹,\s]/g, '')) };
    if (editing) {
      if (act((s, c) => updateEntry(s, editing, input, c), { success: 'Entry updated' })) cancel();
    } else if (act((s, c) => addEntry(s, input, c).state, { success: `${input.kind === 'income' ? 'Income' : 'Expense'} added · ${rupees(input.amount || 0)}` })) {
      setDraft((d) => ({ ...d, amount: 0, amountText: '', note: '' }));
    }
  };
  const edit = (x: MoneyEntry) => {
    setEditing(x.id);
    setDraft({ date: x.date, kind: x.kind, amount: x.amount, amountText: String(x.amount), category: x.category, who: x.who, note: x.note, method: x.method });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const cancel = () => {
    setEditing(undefined);
    setDraft({ ...blankInput(defaultDay, m), amountText: '' });
  };
  const remove = (x: MoneyEntry) => {
    if (!window.confirm(`Delete this ${x.kind}?\n\n${rupees(x.amount)} · ${x.category}${x.note ? ` · ${x.note}` : ''}${m.sheet ? '\n\nIt is removed from the Google Sheet too.' : ''}`)) return;
    act((s, c) => deleteEntry(s, x.id, c), { success: 'Entry deleted' });
  };

  const shown = list.filter((x) => (who === 'all' || (x.who || '') === who) && (cat === 'all' || x.category === cat) && (!q.trim() || `${x.note} ${x.category} ${x.who} ${x.method}`.toLowerCase().includes(q.trim().toLowerCase())));
  const budgetTotal = Object.values(m.budgets).reduce((n, b) => n + b, 0);
  const catRows = [...new Set([...m.categories.filter((c) => m.budgets[c]), ...t.byCategory.keys()])]
    .map((c) => ({ c, spent: t.byCategory.get(c) ?? 0, budget: m.budgets[c] }))
    .sort((a, b) => b.spent - a.spent || (b.budget ?? 0) - (a.budget ?? 0));
  const people = [...new Set([...m.people, ...list.map((x) => x.who).filter(Boolean)])];
  const delta = (now: number, then: number) => (then ? Math.round(((now - then) / then) * 100) : null);
  const spentDelta = delta(t.spent, prev.spent);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Income" value={rupees(t.income)} tone="jade" icon={<ArrowDownRight size={15} />} />
        <Stat
          label="Spent"
          value={rupees(t.spent)}
          tone="ember"
          icon={<ArrowUpRight size={15} />}
          sub={spentDelta === null ? (budgetTotal ? `Budget ${rupees(budgetTotal)}` : undefined) : `${spentDelta > 0 ? '+' : ''}${spentDelta}% vs last month${budgetTotal ? ` · budget ${rupees(budgetTotal)}` : ''}`}
        />
        <Stat label="Saved" value={rupees(t.saved)} tone={t.saved < 0 ? 'rose' : 'arc'} icon={<PiggyBank size={15} />} sub={`${t.income ? `${Math.round((t.saved / t.income) * 100)}% of income` : 'Add your income to see the rate'}${t.invested ? ` · ${rupees(t.invested)} of it invested` : ''}`} />
      </div>

      <form onSubmit={submit} className={cn('st-panel flex flex-col gap-3 p-4 sm:p-5', editing && 'border-violet/50')} aria-label={editing ? 'Edit entry' : 'Add an entry'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="st-label">{editing ? 'Edit entry' : 'Add an entry'}</p>
          <Segmented
            size="sm"
            label="Entry type"
            value={draft.kind}
            onChange={(k: MoneyKind) => setDraft((d) => ({ ...d, kind: k, category: (k === 'income' ? m.incomeCategories : m.categories)[0] ?? 'Other' }))}
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
            ]}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[140px_1fr_1fr_150px_1fr_1fr]">
          <Field label="Amount (₹)" htmlFor="m-amount">
            <input id="m-amount" className="st-input num w-full" inputMode="decimal" value={draft.amountText} onChange={(e) => setDraft({ ...draft, amountText: e.target.value })} placeholder="0" autoComplete="off" />
          </Field>
          <Field label="Category" htmlFor="m-cat">
            <select id="m-cat" className="st-input w-full" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
              {[...new Set([...cats, draft.category])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Note" htmlFor="m-note">
            <input id="m-note" className="st-input w-full" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={draft.kind === 'income' ? 'e.g. December salary' : 'e.g. Weekly vegetables'} />
          </Field>
          <Field label="Date" htmlFor="m-date">
            <input id="m-date" type="date" className="st-input num w-full" value={draft.date} onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })} />
          </Field>
          <Field label="Who" htmlFor="m-who">
            <select id="m-who" className="st-input w-full" value={draft.who} onChange={(e) => setDraft({ ...draft, who: e.target.value })}>
              <option value="">Not said</option>
              {[...new Set([...m.people, draft.who].filter(Boolean))].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Paid with" htmlFor="m-method">
            <select id="m-method" className="st-input w-full" value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value })}>
              <option value="">Not said</option>
              {[...new Set([...METHODS, draft.method].filter(Boolean))].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {editing && (
            <Button variant="ghost" size="sm" onClick={cancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" variant="primary" size="sm" disabled={!(Number(draft.amountText.replace(/[₹,\s]/g, '')) > 0)}>
            {editing ? 'Save changes' : draft.kind === 'income' ? 'Add income' : 'Add expense'}
          </Button>
        </div>
      </form>

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel title="Where it went" className="lg:col-span-7">
          {catRows.length === 0 ? (
            <Empty icon={<Wallet size={20} />} title="Nothing spent this month yet">
              Add expenses above. Set monthly budgets in Setup to see how each category is doing.
            </Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              {catRows.map(({ c, spent, budget }) => {
                const over = !!budget && spent > budget;
                return (
                  <li key={c}>
                    <button type="button" onClick={() => setCat(cat === c ? 'all' : c)} className={cn('w-full rounded-md text-left', cat === c && 'ring-1 ring-violet/60')} title="Show only this category's entries">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate">{c}</span>
                        <span className={cn('num shrink-0', over ? 'text-rose' : 'text-ink-soft')}>
                          {rupees(spent)}
                          {budget ? <span className="text-ink-muted"> / {rupees(budget)}</span> : <span className="text-ink-faint"> · {t.spent ? Math.round((spent / t.spent) * 100) : 0}%</span>}
                        </span>
                      </div>
                      <Bar className="mt-1.5" value={budget ? spent / budget : t.spent ? spent / t.spent : 0} tone={over ? 'ember' : budget && spent / budget > 0.85 ? 'ember' : 'arc'} label={`${c}: ${rupees(spent)}${budget ? ` of ${rupees(budget)}` : ''}`} />
                      {over && <p className="mt-1 text-[11px] text-rose">Over budget by {rupees(spent - budget)}</p>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel title="Who spent it" className="lg:col-span-5">
          {t.byPerson.size === 0 ? (
            <p className="text-sm text-ink-muted">Pick who spent it on each entry to see the split.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {[...t.byPerson.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([p, n]) => (
                  <li key={p}>
                    <button type="button" onClick={() => {
                        const key = p === 'Not said' ? '' : p;
                        setWho(who === key ? 'all' : key);
                      }} className="w-full text-left">
                      <div className="flex items-baseline justify-between text-sm">
                        <span>{p}</span>
                        <span className="num text-ink-soft">
                          {rupees(n)} <span className="text-ink-faint">· {Math.round((n / t.spent) * 100)}%</span>
                        </span>
                      </div>
                      <Bar className="mt-1.5" value={n / t.spent} tone="violet" label={`${p}: ${rupees(n)}`} />
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={`Entries · ${list.length}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-[1_1_200px]">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
            <input className="st-input w-full pl-8" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search entries" />
          </div>
          <select className="st-input sm:w-44" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
            <option value="all">All categories</option>
            {[...new Set([...m.categories, ...m.incomeCategories, ...list.map((x) => x.category)])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select className="st-input sm:w-36" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by person">
            <option value="all">Everyone</option>
            {people.map((p) => (
              <option key={p}>{p}</option>
            ))}
            <option value="">Not said</option>
          </select>
          {(cat !== 'all' || who !== 'all' || q) && (
            <Button size="sm" variant="ghost" onClick={() => (setCat('all'), setWho('all'), setQ(''))}>
              <X size={13} aria-hidden="true" /> Clear
            </Button>
          )}
        </div>
        {shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-muted">{list.length ? 'No entries match.' : 'No entries this month yet.'}</p>
        ) : (
          <ul className="flex flex-col">
            {shown.map((x) => (
              <li key={x.id} className="flex items-center gap-3 border-t border-line/70 py-2.5 first:border-t-0">
                <span className="num w-14 shrink-0 text-xs text-ink-muted">{formatDay(x.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{x.note || x.category}</span>
                  <span className="block truncate text-[11px] text-ink-muted">
                    {[x.note ? x.category : '', x.who, x.method].filter(Boolean).join(' · ') || ' '}
                    {x.dirty && m.sheet && <span className="text-ember-soft"> · not in the sheet yet</span>}
                  </span>
                </span>
                <span className={cn('num shrink-0 text-sm font-semibold', x.kind === 'income' ? 'text-jade' : 'text-ink')}>
                  {x.kind === 'income' ? '+' : '−'}
                  {rupees(x.amount)}
                </span>
                <span className="flex shrink-0">
                  <button type="button" onClick={() => edit(x)} aria-label={`Edit ${x.note || x.category}`} className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink">
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => remove(x)} aria-label={`Delete ${x.note || x.category}`} className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-rose/10 hover:text-rose">
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Stat({ label, value, sub, tone, icon, text }: { label: string; value: string; sub?: string; tone: 'jade' | 'ember' | 'arc' | 'rose'; icon: ReactNode; text?: boolean }) {
  const color = { jade: 'text-jade', ember: 'text-ember-soft', arc: 'text-arc-soft', rose: 'text-rose' }[tone];
  return (
    <div className="st-panel p-4">
      <p className="st-label flex items-center gap-1.5">
        <span className={color} aria-hidden="true">
          {icon}
        </span>
        {label}
      </p>
      <p className={cn('mt-2 font-semibold', text ? 'truncate text-lg leading-8' : 'num text-2xl', color)} title={text ? value : undefined}>
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}

// ── Year ───────────────────────────────────────────────────────────────

function YearView({ year, openMonth }: { year: string; openMonth: (m: string) => void }) {
  const { state, today } = useStore();
  const m = moneyOf(state);
  const months = useMemo(() => yearMonths(m, year), [m, year]);
  const all = totals(liveEntries(m).filter((e) => e.date.startsWith(year)));
  const cats = [...new Set([...m.categories, ...all.byCategory.keys()])].filter((c) => all.byCategory.get(c));
  const label = (mm: string) => parseDayKey(`${mm}-01`).toLocaleDateString(undefined, { month: 'short' });
  const withData = months.filter((x) => x.t.count > 0).length;
  const maxSpent = Math.max(1, ...months.map((x) => x.t.spent));

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Income" value={rupees(all.income)} tone="jade" icon={<ArrowDownRight size={15} />} />
        <Stat label="Spent" value={rupees(all.spent)} tone="ember" icon={<ArrowUpRight size={15} />} sub={withData ? `${rupees(Math.round(all.spent / withData))} a month on average` : undefined} />
        <Stat label="Saved" value={rupees(all.saved)} tone={all.saved < 0 ? 'rose' : 'arc'} icon={<PiggyBank size={15} />} sub={all.income ? `${Math.round((all.saved / all.income) * 100)}% of income${all.invested ? ` · ${rupees(all.invested)} invested` : ''}` : undefined} />
        <Stat text label="Biggest category" value={cats.length ? [...all.byCategory.entries()].sort((a, b) => b[1] - a[1])[0][0] : '—'} tone="arc" icon={<Wallet size={15} />} sub={cats.length ? rupees([...all.byCategory.values()].sort((a, b) => b - a)[0]) : undefined} />
      </div>

      <Panel title="Month by month">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="py-2 pr-3 font-medium">Month</th>
                <th className="py-2 pr-3 text-right font-medium">Income</th>
                <th className="py-2 pr-3 text-right font-medium">Spent</th>
                <th className="w-[30%] py-2 pr-3 font-medium">
                  <span className="sr-only">Spent, as a bar</span>
                </th>
                <th className="py-2 pr-3 text-right font-medium">Invested</th>
                <th className="py-2 text-right font-medium">Saved</th>
              </tr>
            </thead>
            <tbody>
              {months.map(({ month: mm, t }) => (
                <tr key={mm} className={cn('border-t border-line/70', mm === today.slice(0, 7) && 'bg-violet/[0.05]')}>
                  <td className="py-2 pr-3">
                    <button type="button" className="hover:text-violet-soft hover:underline" onClick={() => openMonth(mm)}>
                      {label(mm)}
                    </button>
                  </td>
                  <td className="num py-2 pr-3 text-right text-jade">{t.income ? rupees(t.income) : '—'}</td>
                  <td className="num py-2 pr-3 text-right">{t.spent ? rupees(t.spent) : '—'}</td>
                  <td className="py-2 pr-3">{t.spent > 0 && <Bar value={t.spent / maxSpent} tone="ember" label={`${label(mm)} spent ${rupees(t.spent)}`} />}</td>
                  <td className="num py-2 pr-3 text-right text-ink-soft">{t.invested ? rupees(t.invested) : '—'}</td>
                  <td className={cn('num py-2 text-right', t.saved < 0 ? 'text-rose' : 'text-arc-soft')}>{t.count ? rupees(t.saved) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Categories by month">
        {cats.length === 0 ? (
          <p className="text-sm text-ink-muted">No expenses in {year} yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-xs">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
                  <th className="sticky left-0 bg-surface py-2 pr-3 font-medium">Category</th>
                  {months.map(({ month: mm }) => (
                    <th key={mm} className="py-2 pr-2 text-right font-medium">
                      {label(mm)}
                    </th>
                  ))}
                  <th className="py-2 text-right font-medium">Year</th>
                </tr>
              </thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c} className="border-t border-line/70">
                    <td className="sticky left-0 max-w-[160px] truncate bg-surface py-2 pr-3 text-sm">{c}</td>
                    {months.map(({ month: mm, t }) => {
                      const n = t.byCategory.get(c) ?? 0;
                      const over = !!m.budgets[c] && n > m.budgets[c];
                      return (
                        <td key={mm} className={cn('num py-2 pr-2 text-right', !n ? 'text-ink-faint' : over ? 'text-rose' : 'text-ink-soft')}>
                          {n ? Math.round(n).toLocaleString('en-IN') : '·'}
                        </td>
                      );
                    })}
                    <td className="num py-2 text-right font-semibold">{Math.round(all.byCategory.get(c) ?? 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-ink-muted">Amounts in ₹. Red: over that month's budget.</p>
          </div>
        )}
      </Panel>
    </div>
  );
}

// ── Setup ──────────────────────────────────────────────────────────────

function Setup() {
  const { state, act } = useStore();
  const m = moneyOf(state);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <SheetPanel />
      <Panel title="Monthly budgets">
        <p className="mb-3 text-sm text-ink-muted">How much you plan to spend in a month, per category. Leave empty for no budget.</p>
        <ul className="flex flex-col gap-2">
          {m.categories.map((c) => (
            <li key={c} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-sm">{c}</span>
              <BudgetInput key={`${c}-${m.budgets[c] ?? ''}`} value={m.budgets[c]} onCommit={(n) => act((s) => setBudget(s, c, n), { silent: true })} label={`Monthly budget for ${c}`} />
            </li>
          ))}
        </ul>
        <p className="num mt-3 border-t border-line pt-3 text-right text-sm">Total {rupees(Object.values(m.budgets).reduce((n, b) => n + b, 0))} a month</p>
      </Panel>
      <ListPanel title="Expense categories" field="categories" values={m.categories} hint="One per line. Renaming one doesn't change past entries." />
      <ListPanel title="Income categories" field="incomeCategories" values={m.incomeCategories} hint="One per line." />
      <ListPanel title="People" field="people" values={m.people} hint="Who can be picked on an entry, one per line (for example your names)." />
    </div>
  );
}

function BudgetInput({ value, onCommit, label }: { value?: number; onCommit: (n: number | null) => void; label: string }) {
  const [text, setText] = useState(value ? String(value) : '');
  const commit = () => {
    const n = Number(text.replace(/[₹,\s]/g, ''));
    if (!text.trim()) return value && onCommit(null);
    if (Number.isFinite(n) && n !== value) onCommit(n);
  };
  return (
    <span className="relative">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-faint">₹</span>
      <input className="st-input num h-9 w-32 pl-6 text-right" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} aria-label={label} placeholder="—" />
    </span>
  );
}

function ListPanel({ title, field, values, hint }: { title: string; field: 'categories' | 'incomeCategories' | 'people'; values: string[]; hint: string }) {
  const { act } = useStore();
  const [text, setText] = useState(values.join('\n'));
  const changed = text.split('\n').map((s) => s.trim()).filter(Boolean).join('\n') !== values.join('\n');
  return (
    <Panel title={title}>
      <textarea className="st-input min-h-[160px] w-full resize-y py-2 leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} aria-label={title} />
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-ink-muted">{hint}</p>
        <Button size="sm" variant="secondary" disabled={!changed} onClick={() => act((s) => setList(s, field, text), { success: `${title} saved` })}>
          Save
        </Button>
      </div>
    </Panel>
  );
}

const newSecret = () => {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/[+/=]/g, '').slice(0, 24);
};

function SheetPanel() {
  const { state, act } = useStore();
  const m = moneyOf(state);
  const st = useMoneySync();
  const [url, setUrl] = useState(m.sheet?.url ?? '');
  const [secret, setSecret] = useState(m.sheet?.secret ?? newSecret);
  const [copied, setCopied] = useState(false);
  const ok = isScriptUrl(url);
  const changed = !m.sheet || m.sheet.url !== url.trim() || m.sheet.secret !== secret;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the field is selectable */
    }
  };
  return (
    <Panel title="Shared Google Sheet" className="lg:row-span-2">
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-ink-soft">
          A Google Sheet you and your wife both write in. What you add here goes into the sheet within seconds; what she adds in the sheet shows here within a minute. The
          sheet also has a <strong>Monthly</strong> tab that adds everything up by category.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5 text-ink-soft">
          <li>Create a new Google Sheet (sheets.new), for example “Home money”.</li>
          <li>
            <strong>Extensions → Apps Script</strong>: delete what is there, paste in <code>google-sheets/MoneySheet.gs</code> from this project (steps in <code>google-sheets/MONEY.md</code>), and save.
          </li>
          <li>
            In the script, on the line <code>const SECRET = 'PASTE-YOUR-SECRET-KEY-HERE';</code> near the top, put the secret key below between the quotes, and save.
          </li>
          <li>
            <strong>Deploy → New deployment → Web app</strong>. Execute as: <strong>Me</strong>. Who has access: <strong>Anyone</strong>. Deploy, and allow access when Google asks. After any later change to the script, deploy again with <strong>Manage deployments → Edit → Version: New version</strong>; saving alone doesn't update the web app.
          </li>
          <li>Paste the Web app URL (it ends in /exec) below and press Connect.</li>
          <li>
            Share the sheet with your wife (<strong>Share</strong>, as Editor). She adds rows on the <strong>Expenses</strong> tab: date, type, amount, category, who, note.
          </li>
        </ol>
        <Field label="Web app URL" htmlFor="money-url" hint={url && !ok ? 'It should look like https://script.google.com/macros/s/…/exec' : undefined}>
          <input id="money-url" className="st-input w-full" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" spellCheck={false} />
        </Field>
        <Field label="Secret key" htmlFor="money-secret">
          <div className="flex gap-2">
            <input id="money-secret" className="st-input num w-full" value={secret} onChange={(e) => setSecret(e.target.value.trim())} spellCheck={false} />
            <Button variant="secondary" size="icon" onClick={copy} aria-label="Copy secret key" title="Copy">
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </Button>
          </div>
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          {changed ? (
            <Button variant="primary" disabled={!ok || secret.length < 8} onClick={() => act((s) => setMoneySheet(s, { url: url.trim(), secret }), { success: 'Google Sheet connected — sending your entries' }) && window.setTimeout(syncMoneyNow, 300)}>
              <Sheet size={14} aria-hidden="true" /> Connect
            </Button>
          ) : (
            <Button variant="secondary" onClick={syncMoneyNow} disabled={st.phase === 'syncing' || state.mode !== 'real'}>
              <RefreshCw size={14} aria-hidden="true" className={st.phase === 'syncing' ? 'animate-spin' : undefined} /> Sync now
            </Button>
          )}
          {m.sheet && (
            <Button variant="ghost" onClick={() => window.confirm('Stop syncing with the Google Sheet? The sheet and the entries here both stay as they are.') && act((s) => setMoneySheet(s, null), { success: 'Google Sheet disconnected' })}>
              Disconnect
            </Button>
          )}
        </div>
        <p className="text-xs text-ink-muted">“Anyone” only means the link works without a Google sign-in, so the app can reach it. Without the secret key the script accepts and returns nothing.</p>
        {m.sheet && st.phase === 'error' && (
          <p className="text-sm text-rose" role="status">
            {st.error}
          </p>
        )}
      </div>
    </Panel>
  );
}

