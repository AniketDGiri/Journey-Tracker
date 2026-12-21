import type { DayKey, Iso } from './types';

/**
 * Money (Productivity → Money): what the household earns and spends, by month and year.
 * Entries can be shared with a Google Sheet that others (a spouse) write in too; the sheet is
 * then the shared ledger and the app keeps a copy of it (see engine/money and MoneySheet.gs).
 */

export type MoneyKind = 'expense' | 'income';

export interface MoneyEntry {
  id: string;
  date: DayKey;
  kind: MoneyKind;
  /** Always positive; `kind` says which way it went. */
  amount: number;
  category: string;
  /** Who spent or earned it ('' = not said). */
  who: string;
  note: string;
  /** Cash, UPI, card… ('' = not said). */
  method: string;
  updatedAt: Iso;
  /** Changed here and not yet written to the sheet. */
  dirty?: true;
  /** Deleted here; kept until the sheet has dropped it too. */
  deleted?: true;
}

export interface MoneySheet {
  url: string;
  secret: string;
}

export interface MoneyState {
  entries: MoneyEntry[];
  /** Expense categories, in the order shown. */
  categories: string[];
  /** Income categories. */
  incomeCategories: string[];
  /** Who can be picked for an entry. */
  people: string[];
  /** Monthly budget per expense category (missing = no budget). */
  budgets: Record<string, number>;
  /** The shared Google Sheet, once connected. */
  sheet?: MoneySheet;
}

export const DEFAULT_CATEGORIES = [
  'Rent & housing',
  'Groceries',
  'Food & dining',
  'Transport & fuel',
  'Bills & utilities',
  'Shopping',
  'Health & fitness',
  'Entertainment',
  'Subscriptions',
  'Travel & trips',
  'EMI & loans',
  'Family & gifts',
  'Education',
  'Savings & investments',
  'Other',
];
export const DEFAULT_INCOME = ['Salary', 'Bonus', 'Interest & returns', 'Other income'];
export const DEFAULT_PEOPLE = ['Me', 'Wife'];
export const METHODS = ['UPI', 'Card', 'Cash', 'Bank transfer', 'Auto-debit'];

export const emptyMoney = (): MoneyState => ({ entries: [], categories: [...DEFAULT_CATEGORIES], incomeCategories: [...DEFAULT_INCOME], people: [...DEFAULT_PEOPLE], budgets: {} });

/** "₹12,345" (whole rupees; paise only when there are any). */
export const rupees = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
