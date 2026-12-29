import type { PracticeItem, Topic } from './types';
import { makeItem } from './catalog';
import { problemSlug, titleSlug } from './companies';
import { A2Z_PROBLEMS, A2Z_SECTIONS, A2Z_SHEET_URL } from './a2zData';

/**
 * Striver's A2Z sheet joins the DSA cards (2026-12-29). A problem you already have is that card: nothing
 * about it changes, and which cards are on the sheet is worked out when shown, never saved. Only problems
 * no card covers are added, once.
 */

const ARTICLES = 'https://takeuforward.org/blogs/data-structure-and-algorithm/';
const PREFIX = 'dsa:a2z-';
const BASICS_TOPIC = 'dsa-a2z-basics';
/** Older than any real change, so an added card never looks newer than one you worked on in another copy (store/sync). */
const ADDED_AT = '2026-01-01T00:00:00.000Z';

export interface A2zEntry {
  /** Place in the sheet, from 0. */
  n: number;
  title: string;
  section: string;
  article?: string;
  video?: string;
}
type Row = (typeof A2Z_PROBLEMS)[number];

const articleUrl = (path: string) => (!path ? undefined : /^https?:/.test(path) ? path : path.startsWith('/') ? `https://takeuforward.org${path}` : ARTICLES + path);
const videoUrl = (id: string) => (id ? `https://www.youtube.com/watch?v=${id}` : undefined);

/** Finds the card for a sheet problem: its own card, the one named in the data, the same LeetCode problem, the same title. */
function finder(items: PracticeItem[], hidden: ReadonlySet<string>) {
  const byId = new Map<string, PracticeItem>();
  const bySlug = new Map<string, PracticeItem>();
  const byTitle = new Map<string, PracticeItem>();
  const add = (i: PracticeItem) => {
    if (i.domain !== 'dsa' || hidden.has(i.topicId)) return;
    byId.set(i.id, i);
    const slug = problemSlug(i);
    if (slug && !bySlug.has(slug)) bySlug.set(slug, i);
    const title = titleSlug(i.title);
    if (!byTitle.has(title)) byTitle.set(title, i);
  };
  items.forEach(add);
  const find = ([id, title, , , , slug, , , card]: Row) =>
    byId.get(PREFIX + id) ?? (card ? byId.get(card) : undefined) ?? (slug ? bySlug.get(slug) ?? byTitle.get(slug) : undefined) ?? byTitle.get(titleSlug(title));
  return { find, add };
}

const javaTopics = (topics: Topic[]) => new Set(topics.filter((t) => t.track).map((t) => t.id));

/** Adds the sheet's missing problems, unless they were added before (so ones you delete stay deleted). */
export function addA2z(topics: Topic[], items: PracticeItem[]): { topics: Topic[]; items: PracticeItem[]; added: number } {
  if (items.some((i) => i.id.startsWith(PREFIX))) return { topics, items, added: 0 };
  const { find, add } = finder(items, javaTopics(topics));
  const have = new Set(topics.map((t) => t.id));
  const fresh: PracticeItem[] = [];
  for (const row of A2Z_PROBLEMS) {
    if (find(row)) continue;
    const [id, title, , topic, difficulty, slug, article, video] = row;
    const card = makeItem(
      {
        id: PREFIX + id,
        domain: 'dsa',
        topicId: have.has(topic) ? topic : BASICS_TOPIC,
        kind: 'problem',
        title,
        difficulty,
        url: slug ? `https://leetcode.com/problems/${slug}/` : articleUrl(article) ?? videoUrl(video) ?? A2Z_SHEET_URL,
        custom: true,
      },
      ADDED_AT,
    );
    fresh.push(card);
    add(card);
  }
  const basics = fresh.filter((i) => i.topicId === BASICS_TOPIC).length;
  if (basics && !have.has(BASICS_TOPIC)) {
    const topic: Topic = { id: BASICS_TOPIC, domain: 'dsa', name: 'Basics · Striver A2Z', tier: 0, prerequisites: [], target: basics, description: 'Warm-up drills from Striver’s A2Z sheet: patterns, basic maths, arrays, hashing and recursion', custom: true };
    const last = topics.reduce((at, t, i) => (t.domain === 'dsa' && !t.track ? i : at), topics.length - 1);
    topics = [...topics.slice(0, last + 1), topic, ...topics.slice(last + 1)];
  }
  return { topics, items: [...items, ...fresh], added: fresh.length };
}

const cache = new WeakMap<PracticeItem[], Map<string, A2zEntry[]>>();

/** Card id → its places in the sheet, in sheet order (the sheet asks some problems more than once). */
export function a2zEntries(items: PracticeItem[], topics: Topic[]): Map<string, A2zEntry[]> {
  const hit = cache.get(items);
  if (hit) return hit;
  const { find } = finder(items, javaTopics(topics));
  const out = new Map<string, A2zEntry[]>();
  A2Z_PROBLEMS.forEach((row, n) => {
    const card = find(row);
    if (!card) return;
    const entry: A2zEntry = { n, title: row[1], section: A2Z_SECTIONS[row[2]], article: articleUrl(row[6]), video: videoUrl(row[7]) };
    out.set(card.id, [...(out.get(card.id) ?? []), entry]);
  });
  cache.set(items, out);
  return out;
}
