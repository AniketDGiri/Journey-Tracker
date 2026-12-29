import type { PracticeItem } from './types';
import { ASKED, COMPANIES } from './companyData';

/**
 * How often companies ask a problem, read from LeetCode's company tags (companyData). It is looked up
 * by the card's LeetCode link (or its title, for cards without one) and never saved, so every card has
 * it, including ones added later.
 *
 * Problems are ranked by how many companies ask them. The score only settles ties: it adds up how often
 * each company asks the problem compared with its own most asked one, twice when in the last 6 months.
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
export const titleSlug = (title: string) =>
  title
    .toLowerCase()
    .replace(/^\s*\d+\s*[.)]\s*/, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');

/** The card's LeetCode problem. A link settles it; the title only counts for cards that have none. */
export function problemSlug(item: Card): string | undefined {
  if (item.domain !== 'dsa') return undefined;
  const linked = linkSlug(item.url) ?? item.links?.map((l) => linkSlug(l.url)).find(Boolean);
  if (linked) return linked;
  return item.id.match(/^dsa:mik-(?!v-)(.+)$/)?.[1] ?? titleSlug(item.title);
}

export function askedOf(item: Card): Asked | undefined {
  const slug = problemSlug(item);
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

/** How many of the big six ask it. */
export const bigTechCount = (asked: Asked) => asked.companies.filter((a) => BIG_TECH_KEYS.has(a.company.key)).length;

/**
 * Sort value, bigger = asked more; 0 = no record of it (by the chosen companies). It follows the
 * numbers shown on the row, so the order can be read off the list:
 * - any company: how many companies ask it, then how many did recently, then the score;
 * - FAANG + Microsoft: how many of the six ask it, then the same;
 * - one company: how often that company asks it, then the same.
 */
export function askedScore(item: Card, filter = ''): number {
  const asked = askedOf(item);
  if (!asked) return 0;
  const overall = asked.total * 1000 + asked.recent + asked.score / 1000;
  if (!filter) return overall;
  const first = filter === BIG_TECH ? bigTechCount(asked) : asked.companies.find((a) => a.company.key === filter)?.frequency ?? 0;
  return first && first * 1_000_000 + overall;
}
