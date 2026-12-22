import type { PracticeItem, Topic } from './types';
import { makeItem } from './catalog';
import { EARLIER_TOPIC } from './risingBrain';
import { MIK_PROBLEMS, MIK_TOPICS, MIK_VIDEOS } from './mikData';

/**
 * The DSA tree is rebuilt from the codestorywithMIK DSA playlists. Nothing is removed:
 *
 * - Each DSA playlist becomes a topic, in playlist order, where the DSA topics were.
 * - A card you already have for one of its problems (same LeetCode link, or same title) moves into
 *   that topic and keeps its id, title, progress, notes, revisions, history and timestamps; it
 *   gains the MIK video link. When two cards fit, the one you worked on wins.
 * - Every other playlist problem or concept video becomes a new card.
 * - Cards that aren't in any playlist follow the rest of their old topic: into the playlist topic most
 *   of its cards moved to, after the playlist's own. The old topic goes, and anything pointing at it —
 *   life-plan milestones, activity, sessions, questions — points there instead (`remap`). A topic none
 *   of whose cards are in a playlist stays as it is, and so does "Solved earlier".
 * - Playlists that match a topic the app already relies on keep that topic's id (bosses and
 *   achievements look for dsa-two-pointers, dsa-hashing, dsa-trees, dsa-graphs, dsa-dp).
 * - The Java track is never touched.
 *
 * Re-running it changes nothing: ids are fixed, and a card already carrying the link is left as is.
 */

export const MIK_VIDEO_LABEL = 'MIK video';

/** Playlists that take over an existing topic id instead of getting a new one. */
const REUSED: Record<string, string> = {
  'two-pointers': 'dsa-two-pointers',
  'sliding-window': 'dsa-sliding-window',
  hashing: 'dsa-hashing',
  'binary-search': 'dsa-binary-search',
  recursion: 'dsa-recursion',
  'linked-list': 'dsa-linked-lists',
  stack: 'dsa-stacks-queues',
  heap: 'dsa-heaps',
  'binary-tree': 'dsa-trees',
  greedy: 'dsa-greedy',
  graphs: 'dsa-graphs',
  dp: 'dsa-dp',
};
export const mikTopicId = (key: string) => REUSED[key] ?? `dsa-mik-${key}`;

const lcUrl = (slug: string) => `https://leetcode.com/problems/${slug}/`;
const ytUrl = (video: string) => `https://www.youtube.com/watch?v=${video}`;
const problemKey = (url?: string) => url?.match(/leetcode\.com\/problems\/([^/?#]+)/)?.[1]?.toLowerCase();
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

interface Entry {
  id: string;
  topicId: string;
  kind: PracticeItem['kind'];
  title: string;
  difficulty?: PracticeItem['difficulty'];
  url: string;
  video: string;
  slug?: string;
}

// In tree order: topic by topic, each in its playlist's order.
const ORDER = new Map(MIK_TOPICS.map((t, n) => [mikTopicId(t.key), n]));
const ENTRIES: Entry[] = [
  ...MIK_PROBLEMS.map(([slug, topic, difficulty, , title, video]) => ({
    id: `dsa:mik-${slug}`,
    topicId: mikTopicId(topic),
    kind: 'problem' as const,
    title,
    difficulty,
    url: lcUrl(slug),
    video: ytUrl(video),
    slug,
  })),
  ...MIK_VIDEOS.map(([video, topic, kind, title]) => ({ id: `dsa:mik-v-${video}`, topicId: mikTopicId(topic), kind, title, url: ytUrl(video), video: ytUrl(video) })),
].sort((a, b) => ORDER.get(a.topicId)! - ORDER.get(b.topicId)!);

const newCard = (e: Entry, now: string) =>
  makeItem({ id: e.id, domain: 'dsa', topicId: e.topicId, kind: e.kind, title: e.title, difficulty: e.difficulty, url: e.url, links: e.slug ? [{ label: MIK_VIDEO_LABEL, url: e.video }] : undefined, custom: true }, now);

/** Every playlist card as it is first added (store/pack compares saved cards with these). */
export const mikCards = (now: string) => ENTRIES.map((e) => newCard(e, now));

/** Did the player do anything with this card? Then it wins over an untouched twin. */
const worked = (i: PracticeItem) => i.status !== 'not-started' || i.review.history.length > 0 || i.timeSpentMin > 0 || !!i.notes?.trim() || (i.subItems ?? []).some((s) => s.done);

function withVideo(i: PracticeItem, video: string): PracticeItem {
  if (i.url === video || (i.links ?? []).some((l) => l.url === video)) return i;
  return { ...i, links: [...(i.links ?? []), { label: MIK_VIDEO_LABEL, url: video }] };
}

export interface MikResult {
  topics: Topic[];
  items: PracticeItem[];
  /** Topic ids that went → the topic now holding (most of) their cards. */
  remap: Record<string, string>;
  added: number;
  moved: number;
  /** Cards outside the playlists, left where they were. */
  leftover: number;
  leftoverUntouched: number;
  /** Old DSA topics still there (none of their cards in a playlist, or "Solved earlier"). */
  keptTopics: number;
}

export function applyMik(topics: Topic[], items: PracticeItem[], now: string): MikResult {
  const javaTopics = new Set(topics.filter((t) => t.track).map((t) => t.id));
  const isMine = (i: PracticeItem) => i.domain === 'dsa' && !javaTopics.has(i.topicId);
  const pool = items.filter(isMine);
  // Worked cards first, so they are the ones found.
  const ranked = [...pool.filter(worked), ...pool.filter((i) => !worked(i))];
  const byId = new Map(pool.map((i) => [i.id, i]));
  const bySlug = new Map<string, PracticeItem[]>();
  const byTitle = new Map<string, PracticeItem[]>();
  const push = (m: Map<string, PracticeItem[]>, k: string, i: PracticeItem) => m.set(k, [...(m.get(k) ?? []), i]);
  for (const i of ranked) {
    for (const k of new Set([i.url, ...(i.links ?? []).map((l) => l.url)].map(problemKey))) if (k) push(bySlug, k, i);
    push(byTitle, norm(i.title), i);
  }

  const claimed = new Set<string>();
  const free = (list?: PracticeItem[]) => list?.find((i) => !claimed.has(i.id));
  const fromPlaylists: PracticeItem[] = [];
  let added = 0;
  let moved = 0;
  for (const e of ENTRIES) {
    const own = byId.get(e.id);
    const mine = (own && !claimed.has(own.id) ? own : undefined) ?? (e.slug ? free(bySlug.get(e.slug)) : undefined) ?? free(byTitle.get(norm(e.title)));
    if (!mine) {
      fromPlaylists.push(newCard(e, now));
      added++;
      continue;
    }
    claimed.add(mine.id);
    // Progress, title and timestamps stay; only where it sits and the video link change.
    if (mine.topicId !== e.topicId) moved++;
    fromPlaylists.push(withVideo(mine.topicId === e.topicId ? mine : { ...mine, topicId: e.topicId }, e.video));
  }

  const mikIds = new Set(MIK_TOPICS.map((t) => mikTopicId(t.key)));

  // Where each old topic's cards went, to point what referred to it at the new home.
  const flows = new Map<string, Map<string, number>>();
  for (const i of fromPlaylists) {
    const was = byId.get(i.id)?.topicId;
    if (!was || was === i.topicId) continue;
    const m = flows.get(was) ?? new Map<string, number>();
    m.set(i.topicId, (m.get(i.topicId) ?? 0) + 1);
    flows.set(was, m);
  }

  const target = new Map<string, string>();
  for (const [was, m] of flows) {
    if (was === EARLIER_TOPIC) continue;
    const best = [...m].sort((a, b) => b[1] - a[1] || ORDER.get(a[0])! - ORDER.get(b[0])!)[0];
    if (best) target.set(was, best[0]);
  }
  // Cards outside the playlists: into the playlist topic their old topic's cards went to, if any.
  const leftovers = pool.filter((i) => !claimed.has(i.id));
  const placed = leftovers.map((i) => {
    const to = mikIds.has(i.topicId) ? undefined : target.get(i.topicId);
    if (!to) return i;
    moved++;
    return { ...i, topicId: to };
  });
  const order = (i: PracticeItem) => ORDER.get(i.topicId) ?? Infinity;
  const nextItems = [...items.filter((i) => !isMine(i)), ...[...fromPlaylists, ...placed].map((i, n) => [i, n] as const).sort((a, b) => order(a[0]) - order(b[0]) || a[1] - b[1]).map(([i]) => i)];
  const count = (id: string) => nextItems.filter((i) => i.topicId === id).length;

  const mikTopics: Topic[] = MIK_TOPICS.map((t) => {
    const id = mikTopicId(t.key);
    const old = topics.find((x) => x.id === id);
    return {
      ...(old ?? { custom: true }),
      id,
      domain: 'dsa',
      name: t.name,
      tier: t.tier,
      prerequisites: t.prerequisites.map(mikTopicId),
      target: count(id),
      description: `From the codestorywithMIK YouTube playlist${t.playlists.length > 1 ? 's' : ''}: ${t.playlists.join(' and ')}`,
    } as Topic;
  });

  // Old DSA topics go only once their cards all moved (pointed at where they went); any other stays,
  // even an empty one you made — except an empty "Solved earlier".
  const isOldDsa = (t: Topic) => t.domain === 'dsa' && !t.track && !mikIds.has(t.id);
  const remap: Record<string, string> = {};
  for (const t of topics.filter(isOldDsa)) {
    const to = target.get(t.id);
    if (to && count(t.id) === 0) remap[t.id] = to;
  }
  const fix = (ids: string[]) => [...new Set(ids.map((p) => remap[p] ?? p))];
  const remaining = topics
    .filter((t) => isOldDsa(t) && !remap[t.id] && (t.id !== EARLIER_TOPIC || count(t.id) > 0))
    .map((t) => (flows.has(t.id) || t.prerequisites.some((p) => remap[p]) ? { ...t, target: count(t.id), prerequisites: fix(t.prerequisites).filter((p) => p !== t.id) } : t));
  // "Solved earlier" stays last among the DSA topics.
  const dsaTopics = [...mikTopics, ...remaining.filter((t) => t.id !== EARLIER_TOPIC), ...remaining.filter((t) => t.id === EARLIER_TOPIC)];

  const wasDsa = (t: Topic) => t.domain === 'dsa' && !t.track;
  const first = topics.findIndex(wasDsa);
  const at = first === -1 ? topics.length : first;
  const rest = topics.filter((t) => !wasDsa(t));
  const before = rest.filter((t) => topics.indexOf(t) < at);
  const after = rest.filter((t) => topics.indexOf(t) >= at);

  return {
    topics: [...before, ...dsaTopics, ...after],
    items: nextItems,
    remap,
    added,
    moved,
    leftover: leftovers.length,
    leftoverUntouched: leftovers.filter((i) => !worked(i)).length,
    keptTopics: remaining.length,
  };
}
