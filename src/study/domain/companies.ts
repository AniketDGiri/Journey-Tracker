import type { PracticeItem } from './types';
import { ASKED, COMPANIES } from './companyData';

/**
 * How often companies ask a problem, read from LeetCode's company tags (companyData). It is looked up
 * by the card's LeetCode link (or its title, for cards without one) and never saved, so every card has
 * it, including ones added later.
 *
 * The score adds up, over all companies, how often each asks the problem compared with that company's
 * own most asked one, counted twice when it was asked in the last 6 months.
 */
export interface Company {
  key: string;
  name: string;
  color: string;
}
export interface CompanyAsk {
  company: Company;
  /** 0–100, against the company's most asked problem. */
  frequency: number;
  /** Asked in the last 6 months. */
  recent: boolean;
}
export interface Asked {
  /** Companies that asked it, including ones not listed by name. */
  total: number;
  recent: number;
  score: number;
  /** Companies shown by name: the big six first, then the rest, each asking it most first. */
  companies: CompanyAsk[];
}

export const COMPANY_LIST: Company[] = COMPANIES.map(([key, name, color]) => ({ key, name, color }));

/** Company filter: '' = any, BIG_TECH = the big six together, else a company's key. */
export const BIG_TECH = 'big-tech';
const BIG_TECH_KEYS = new Set(['google', 'amazon', 'meta', 'microsoft', 'apple', 'netflix']);

type Card = Pick<PracticeItem, 'id' | 'title' | 'url' | 'links' | 'domain'>;

const weight = (a: CompanyAsk) => a.frequency * (a.recent ? 2 : 1);
const cache = new Map<string, Asked>();

const linkSlug = (url?: string) => url?.match(/leetcode\.com\/problems\/([^/?#]+)/i)?.[1]?.toLowerCase();
/** "Insert Delete GetRandom O(1)" → insert-delete-getrandom-o1, the way LeetCode names its pages. */
const titleSlug = (title: string) =>
  title
    .toLowerCase()
    .replace(/^\s*\d+\s*[.)]\s*/, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');

/** The card's LeetCode problem. A link settles it; the title only counts for cards that have none. */
function slugOf(item: Card): string | undefined {
  if (item.domain !== 'dsa') return undefined;
  const linked = linkSlug(item.url) ?? item.links?.map((l) => linkSlug(l.url)).find(Boolean);
  if (linked) return linked;
  return item.id.match(/^dsa:mik-(?!v-)(.+)$/)?.[1] ?? titleSlug(item.title);
}

export function askedOf(item: Card): Asked | undefined {
  const slug = slugOf(item);
  if (!slug || !Object.prototype.hasOwnProperty.call(ASKED, slug)) return undefined;
  const hit = cache.get(slug);
  if (hit) return hit;
  const [total, recent, score, named] = ASKED[slug].split('|');
  const companies = (named ? named.split(',') : []).map((c): CompanyAsk => {
    const [at, f] = c.split(':');
    return { company: COMPANY_LIST[Number(at)], frequency: parseInt(f, 10), recent: f.endsWith('+') };
  });
  companies.sort((a, b) => Number(BIG_TECH_KEYS.has(b.company.key)) - Number(BIG_TECH_KEYS.has(a.company.key)) || weight(b) - weight(a));
  const asked: Asked = { total: Number(total), recent: Number(recent), score: Number(score) / 10, companies };
  cache.set(slug, asked);
  return asked;
}

const inFilter = (a: CompanyAsk, filter: string) => (filter === BIG_TECH ? BIG_TECH_KEYS.has(a.company.key) : a.company.key === filter);

/** How much the chosen companies ask it (all of them when the filter is ''); 0 = no record of it. */
export function askedScore(item: Card, filter = ''): number {
  const asked = askedOf(item);
  if (!asked) return 0;
  if (!filter) return asked.score;
  return asked.companies.reduce((n, a) => n + (inFilter(a, filter) ? weight(a) : 0), 0);
}
