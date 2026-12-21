import type { AppState, DayKey } from '../domain/types';
import { emptyMoney, emptyTargets, isLoanCategory, isSavingCategory, isTravelCategory, type Loan, type MoneyEntry, type MoneyKind, type MoneySheet, type MoneyState, type MoneyTargets, type Purchase } from '../domain/money';
import { isDayKey } from '../lib/date';
import { uid } from '../lib/id';
import { ActionError, type Ctx } from './actions';

/**
 * Money: entries, budgets and their totals by month and year. With a Google Sheet connected,
 * every change is marked `dirty` until the sheet has it; the sheet's rows (yours and anyone
 * else's who writes in it) then come back as the entries (see applySheetSync).
 */

export const moneyOf = (state: AppState): MoneyState => state.money ?? emptyMoney();

function withMoney(state: AppState, fn: (m: MoneyState) => MoneyState): AppState {
  return { ...state, money: fn(moneyOf(state)) };
}

/** Entries shown: not deleted. */
export const liveEntries = (m: MoneyState) => m.entries.filter((e) => !e.deleted);

export interface EntryInput {
  date: DayKey;
  kind: MoneyKind;
  amount: number;
  category: string;
  who: string;
  note: string;
  method: string;
}

function clean(input: EntryInput): EntryInput {
  if (!isDayKey(input.date)) throw new ActionError('Pick a date.');
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) throw new ActionError('Enter an amount above zero.');
  if (amount > 1e9) throw new ActionError('That amount looks too large.');
  const category = input.category.trim().slice(0, 60);
  if (!category) throw new ActionError('Pick a category.');
  return { date: input.date, kind: input.kind === 'income' ? 'income' : 'expense', amount, category, who: input.who.trim().slice(0, 40), note: input.note.trim().slice(0, 200), method: input.method.trim().slice(0, 40) };
}

/** Marked for the sheet only when one is connected (otherwise there is nothing to send). */
const mark = (m: MoneyState) => (m.sheet ? { dirty: true as const } : {});

export function addEntry(state: AppState, input: EntryInput, ctx: Ctx): { state: AppState; id: string } {
  const e: MoneyEntry = { id: uid('m'), ...clean(input), updatedAt: ctx.now };
  return { state: withMoney(state, (m) => ({ ...m, entries: [...m.entries, { ...e, ...mark(m) }] })), id: e.id };
}

export function updateEntry(state: AppState, id: string, input: EntryInput, ctx: Ctx): AppState {
  const m = moneyOf(state);
  if (!liveEntries(m).some((e) => e.id === id)) throw new ActionError('That entry no longer exists.');
  const c = clean(input);
  return withMoney(state, (mm) => ({ ...mm, entries: mm.entries.map((e) => (e.id === id ? { id, ...c, updatedAt: ctx.now, ...mark(mm) } : e)) }));
}

export function deleteEntry(state: AppState, id: string, ctx: Ctx): AppState {
  const m = moneyOf(state);
  if (!liveEntries(m).some((e) => e.id === id)) return state;
  // With a sheet, the row must go there too: keep a marker until it has.
  if (m.sheet) return withMoney(state, (mm) => ({ ...mm, entries: mm.entries.map((e) => (e.id === id ? { ...e, deleted: true, dirty: true, updatedAt: ctx.now } : e)) }));
  return withMoney(state, (mm) => ({ ...mm, entries: mm.entries.filter((e) => e.id !== id) }));
}

export function setBudget(state: AppState, category: string, amount: number | null): AppState {
  if (amount !== null && !(Number.isFinite(amount) && amount >= 0 && amount <= 1e9)) throw new ActionError('Enter a budget of zero or more.');
  return withMoney(state, (m) => {
    const budgets = { ...m.budgets };
    if (amount === null || amount === 0) delete budgets[category];
    else budgets[category] = Math.round(amount);
    return { ...m, budgets };
  });
}

/** Replaces a list (expense categories, income categories or people) from comma/line separated text. */
export function setList(state: AppState, field: 'categories' | 'incomeCategories' | 'people', text: string): AppState {
  const seen = new Set<string>();
  const list = text
    .split(/[\n,]/)
    .map((s) => s.trim().slice(0, 60))
    .filter((s) => s && !seen.has(s.toLowerCase()) && !!seen.add(s.toLowerCase()));
  if (!list.length && field !== 'people') throw new ActionError('Keep at least one category.');
  return withMoney(state, (m) => ({ ...m, [field]: list }));
}

/** Connects (or, with null, disconnects) the shared sheet. Connecting sends every entry there. */
export function setMoneySheet(state: AppState, sheet: MoneySheet | null): AppState {
  return withMoney(state, (m) => {
    if (!sheet) {
      // Without a sheet there is nothing to wait for: drop pending deletions, clear marks.
      const entries = m.entries.filter((e) => !e.deleted).map(({ dirty: _d, ...e }) => e);
      const { sheet: _s, ...rest } = m;
      return { ...rest, entries };
    }
    return { ...m, sheet, entries: m.entries.map((e) => ({ ...e, dirty: true as const })) };
  });
}

// ── The shared sheet ─────────────────────────────────────────────────────

/** An entry as the sheet sends and receives it. */
export interface SheetRow {
  id: string;
  date: DayKey;
  kind: MoneyKind;
  amount: number;
  category: string;
  who: string;
  note: string;
  method: string;
  updatedAt: string;
  deleted?: boolean;
}

/** What to send: every change not yet in the sheet. */
export const pendingRows = (m: MoneyState): SheetRow[] =>
  m.entries.filter((e) => e.dirty).map(({ dirty: _d, deleted, ...e }) => ({ ...e, ...(deleted ? { deleted: true } : {}) }));

/**
 * The sheet's reply to a sync: its rows are now the entries. `sent` is what this sync sent
 * (id → updatedAt): an entry changed here again while the sync was on its way stays as it is
 * (still marked), so the next sync sends it.
 */
export function applySheetSync(state: AppState, rows: SheetRow[], sent: Map<string, string>): AppState {
  const m = moneyOf(state);
  const keep = m.entries.filter((e) => e.dirty && sent.get(e.id) !== e.updatedAt);
  const kept = new Set(keep.map((e) => e.id));
  const fromSheet: MoneyEntry[] = rows
    .filter((r) => r && typeof r.id === 'string' && !kept.has(r.id) && isDayKey(r.date) && Number.isFinite(r.amount) && r.amount > 0)
    .map((r) => ({
      id: r.id,
      date: r.date,
      kind: r.kind === 'income' ? 'income' : 'expense',
      amount: Math.round(r.amount * 100) / 100,
      category: String(r.category ?? '').trim() || 'Other',
      who: String(r.who ?? '').trim(),
      note: String(r.note ?? '').trim(),
      method: String(r.method ?? '').trim(),
      updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : new Date(0).toISOString(),
    }));
  const entries = [...fromSheet, ...keep];
  // Nothing changed: keep the same state, so no save and no re-render.
  const same =
    entries.length === m.entries.length &&
    entries.every((e) => {
      const o = m.entries.find((x) => x.id === e.id);
      return !!o && o.date === e.date && o.kind === e.kind && o.amount === e.amount && o.category === e.category && o.who === e.who && o.note === e.note && o.method === e.method && !!o.dirty === !!e.dirty && !!o.deleted === !!e.deleted;
    });
  return same ? state : withMoney(state, (mm) => ({ ...mm, entries }));
}

// ── Totals ───────────────────────────────────────────────────────────────

export const monthKey = (day: DayKey) => day.slice(0, 7);

export interface PeriodTotals {
  income: number;
  /** Money gone: expenses other than savings and investments. */
  spent: number;
  /** Put into savings or investments (an expense entry in such a category): kept, not spent. */
  invested: number;
  /** income − spent (what was invested is part of it). */
  saved: number;
  byCategory: Map<string, number>;
  byPerson: Map<string, number>;
  count: number;
}

export function totals(entries: MoneyEntry[]): PeriodTotals {
  const byCategory = new Map<string, number>();
  const byPerson = new Map<string, number>();
  let income = 0;
  let spent = 0;
  let invested = 0;
  for (const e of entries) {
    if (e.kind === 'income') {
      income += e.amount;
      continue;
    }
    if (isSavingCategory(e.category)) {
      invested += e.amount;
      continue;
    }
    spent += e.amount;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
    const who = e.who || 'Not said';
    byPerson.set(who, (byPerson.get(who) ?? 0) + e.amount);
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { income: r(income), spent: r(spent), invested: r(invested), saved: r(income - spent), byCategory, byPerson, count: entries.length };
}

/** Entries of a month ("2026-12"), newest first. */
export const entriesIn = (m: MoneyState, month: string) =>
  liveEntries(m)
    .filter((e) => monthKey(e.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));

/** Twelve months of a year ("2026") with their totals. */
export function yearMonths(m: MoneyState, year: string): { month: string; t: PeriodTotals }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    return { month, t: totals(entriesIn(m, month)) };
  });
}

// ── Finance plan ─────────────────────────────────────────────────────────

export const targetsOf = (m: MoneyState): MoneyTargets => m.targets ?? emptyTargets();

const amount = (n: number, what: string) => {
  if (!Number.isFinite(n) || n < 0 || n > 1e10) throw new ActionError(`Enter ${what} as an amount of zero or more.`);
  return Math.round(n);
};

export function setTargets(state: AppState, patch: Partial<Pick<MoneyTargets, 'annualSavings' | 'monthlySavings' | 'monthlyInvest' | 'emergencyTarget' | 'emergencyNow'>>): AppState {
  const clean: Partial<MoneyTargets> = {};
  for (const [k, v] of Object.entries(patch)) (clean as Record<string, number>)[k] = amount(v as number, 'the target');
  return withMoney(state, (m) => ({ ...m, targets: { ...targetsOf(m), ...clean } }));
}

export function saveLoan(state: AppState, input: Omit<Loan, 'id'> & { id?: string }): AppState {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new ActionError('Name the loan.');
  const loan: Loan = { id: input.id ?? uid('loan'), name, total: amount(input.total, 'the total'), paidBefore: amount(input.paidBefore, 'what is already repaid'), emi: amount(input.emi, 'the EMI') };
  if (!loan.total) throw new ActionError('Enter the total to repay.');
  return withMoney(state, (m) => {
    const t = targetsOf(m);
    const loans = input.id ? t.loans.map((l) => (l.id === input.id ? loan : l)) : [...t.loans, loan];
    return { ...m, targets: { ...t, loans } };
  });
}

export function deleteLoan(state: AppState, id: string): AppState {
  return withMoney(state, (m) => ({ ...m, targets: { ...targetsOf(m), loans: targetsOf(m).loans.filter((l) => l.id !== id) } }));
}

export function savePurchase(state: AppState, input: Omit<Purchase, 'id'> & { id?: string }): AppState {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new ActionError('Name the purchase.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) throw new ActionError('Pick the month you plan to buy it.');
  const p: Purchase = { id: input.id ?? uid('buy'), name, amount: amount(input.amount, 'the price'), month: input.month, saved: amount(input.saved, 'what is set aside'), ...(input.doneAt ? { doneAt: input.doneAt } : {}) };
  if (!p.amount) throw new ActionError('Enter what it costs.');
  return withMoney(state, (m) => {
    const t = targetsOf(m);
    const purchases = input.id ? t.purchases.map((x) => (x.id === input.id ? p : x)) : [...t.purchases, p];
    return { ...m, targets: { ...t, purchases } };
  });
}

export function deletePurchase(state: AppState, id: string): AppState {
  return withMoney(state, (m) => ({ ...m, targets: { ...targetsOf(m), purchases: targetsOf(m).purchases.filter((x) => x.id !== id) } }));
}

/** Repaid so far: what was paid before, plus EMI/loan expenses whose note names the loan. */
export function loanRepaid(m: MoneyState, loan: Loan): number {
  const name = loan.name.toLowerCase();
  const paid = liveEntries(m)
    .filter((e) => e.kind === 'expense' && isLoanCategory(e.category) && e.note.toLowerCase().includes(name))
    .reduce((n, e) => n + e.amount, 0);
  return Math.min(loan.total, loan.paidBefore + paid);
}

/** Saved / invested between two days (inclusive), for goals measured by money. */
export function savedBetween(m: MoneyState, from: DayKey, to: DayKey): { saved: number; invested: number } {
  const t = totals(liveEntries(m).filter((e) => e.date >= from && e.date <= to));
  return { saved: t.saved, invested: t.invested };
}

/** Travel spending (Travel & trips entries) between two days. */
export const travelSpent = (m: MoneyState, from: DayKey, to: DayKey) =>
  liveEntries(m)
    .filter((e) => e.kind === 'expense' && isTravelCategory(e.category) && e.date >= from && e.date <= to)
    .reduce((n, e) => n + e.amount, 0);
