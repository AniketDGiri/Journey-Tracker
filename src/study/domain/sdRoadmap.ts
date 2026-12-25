import type { Difficulty, Goal, PracticeItem, QuestionReview, Topic } from './types';
import type { Question, QuestionTopic } from './questions';
import type { Milestone } from './lifePlan';
import type { TodoState } from './todos';
import type { ProductivityState } from './productivity';
import { makeItem } from './catalog';
import { SD_ASKS, SD_ITEMS, SD_LESSONS, SD_PHASES, type SdItem } from './sdRoadmapData';

/**
 * System Design follows the player's own roadmap ("Complete System Design Learning Roadmap — Senior / MAANG
 * Interviews", generated into sdRoadmapData). Schema v11.
 *
 * - The 12 phases and the cross-cutting topics are the System Design topics, in roadmap order, where the old
 *   ones were. Each sub-section (1.1 …), each Phase 11 problem and the final readiness checklist is a card whose
 *   checklist concepts are its steps. Lessons 1–17 are links on the card they teach.
 * - A card you worked on (any progress, revision, note, time, activity, Week Plan goal or question) is never
 *   removed and keeps its id, title, progress, steps, history and timestamps. It moves into the phase it belongs
 *   to, next to the roadmap card on the same subject (`PLACE` / `RULES`). Where it is the same thing as a roadmap
 *   card (a design problem, "Consistency Models"), it takes that card's place and gains the steps and links it
 *   lacks, instead of a duplicate being added.
 * - Starter cards nobody touched go, whether the roadmap covers them (`covered`) or not (the user chose to drop
 *   those too, 2026-12-24). Your own cards always stay.
 * - Old topics left empty go, and everything pointing at them points at the phase their cards went to (`remap`).
 *   Milestones are re-pointed too (`milestones`): a list of removed cards becomes the roadmap cards that
 *   replaced them, and a milestone on an old design topic becomes one on those same designs.
 * - The lessons' practice questions join System Design → Questions, once, under two question topics; each
 *   phase's practice exercises and interview questions (schema v12) join under a question topic per phase.
 *
 * Running it again changes nothing.
 */

export const sdTopicId = (phase: string) => `hld-${phase}`;
export const sdItemId = (key: string) => `hld:sd-${key.replace('.', '-')}`;
export const SD_READINESS_ID = sdItemId('readiness');
export const SD_ROADMAP_URL = 'https://grizzly-satin-3d9.notion.site/Complete-System-Design-Learning-Roadmap-Senior-MAANG-Interviews-3f73a456da2681f7b8b4e0e3ae6d2bb9';

const lessonLabel = (n: number, step: string) => `Lesson ${n} · ${step}`;
const LESSONS_OF = new Map<string, { label: string; url: string }[]>();
for (const [n, key, step, url] of SD_LESSONS) LESSONS_OF.set(key, [...(LESSONS_OF.get(key) ?? []), { label: lessonLabel(n, step), url }]);

const stepsOf = (e: SdItem) => e[5].map((title, n) => ({ id: `sd${n + 1}`, title, done: false }));

function newCard(e: SdItem, now: string): PracticeItem {
  const [key, phase, kind, title, group] = e;
  const links = LESSONS_OF.get(key);
  return makeItem({ id: sdItemId(key), domain: 'hld', topicId: sdTopicId(phase), kind, title, ...(links ? { links } : {}), tags: group ? [group] : [], subItems: stepsOf(e), custom: true }, now);
}

/** Every roadmap card as it is first added (store/pack compares saved cards with these). */
export const sdCards = (now: string) => SD_ITEMS.map((e) => newCard(e, now));

const BY_KEY = new Map(SD_ITEMS.map((e) => [e[0], e]));
const PHASE_OF = new Map(SD_ITEMS.map((e) => [e[0], e[1]]));

/**
 * Where a card goes: next to (or, `merge`, in place of) roadmap card `key`. `covered`: the roadmap teaches it.
 * `stand`: for an untouched card the roadmap doesn't cover, the roadmap card a milestone listing it points at instead.
 */
interface Place {
  key: string;
  covered: boolean;
  merge?: boolean;
  stand?: string;
}

const ac = (key: string, covered = true, merge = false): Place => ({ key, covered, merge });
const design = (n: number, covered = true, stand?: number): Place => ({ key: `design-${n}`, covered, merge: covered, ...(stand ? { stand: `design-${stand}` } : {}) });

/** The AlgoCamp starter cards (domain/algocamp), by id. Designs not in the problem bank go at its end. */
const PLACE: Record<string, Place> = {
  'hld:ac-system-design-terminologies': ac('1.2'),
  'hld:ac-scalability-availability': ac('1.3'),
  'hld:ac-rest-api-basics': ac('1.4'),
  'hld:ac-design-patterns-for-scalable-systems': ac('6.2'),
  'hld:ac-networking-for-system-design-optional': ac('1.4'),
  'hld:ac-fastapi-crash-course-optional': ac('5.1', false),
  'hld:ac-important-numbers-for-estimation': ac('1.6'),
  'hld:ac-dbms-basics': ac('2.1'),
  'hld:ac-databases-for-scale': ac('2.6'),
  'hld:ac-transactions-isolation-levels': ac('2.4'),
  'hld:ac-lsm-trees-build-your-own-database': ac('2.2'),
  'hld:ac-cassandra-deep-dive': ac('2.5'),
  'hld:ac-time-series-databases-influxdb': ac('2.5'),
  'hld:ac-change-data-capture-debezium': ac('4.4'),
  'hld:ac-db-design-practice-booking-com-quora-twitter': ac('2.1'),
  'hld:ac-redis-features-optional': ac('5.2'),
  'hld:ac-load-balancers-with-nginx': ac('1.3'),
  'hld:ac-async-communication-kafka': ac('4.1'),
  'hld:ac-distributed-systems-two-generals-byzantine': ac('3.1'),
  'hld:ac-consistency-models-cap-pacelc-pie': ac('3.2'),
  'hld:ac-revising-consistency-models': ac('3.2'),
  'hld:ac-url-shortener': design(1),
  'hld:ac-rate-limiter': design(2),
  'hld:ac-notification-service': design(3),
  'hld:ac-distributed-key-value-store': design(33),
  'hld:ac-chat-system': design(4),
  'hld:ac-news-feed': design(5),
  'hld:ac-hotel-reservation-system': design(24),
  'hld:ac-web-crawler': design(14),
  'hld:ac-google-search': design(33, false, 12),
  'hld:ac-dropbox-google-drive': design(10),
  'hld:ac-online-auction-system': design(33, false, 22),
  'hld:ac-tinder-assignment': design(33, false, 17),
  'hld:ac-yelp-assignment': design(33, false, 9),
  'hld:ac-video-streaming-platform': design(6),
  'hld:ac-ride-sharing': design(9),
  'hld:ac-distributed-job-scheduler': design(7),
  'hld:ac-collaborative-docs-google-docs': design(25),
  'hld:ac-stock-exchange-multicast-mmap': design(33, false, 23),
  'hld:ac-stock-broker-zerodha-mock-interview': design(33, false, 11),
  'hld:ac-ad-click-platform': design(33, false, 16),
  'hld:ac-google-meet-assignment': design(33, false, 6),
  'hld:ac-aws-part-1-ec2-iam-vpc': ac('9.1', false),
  'hld:ac-aws-part-2': ac('9.1', false),
  'hld:ac-dynamodb-redshift-kinesis-glue': ac('9.5', false),
  'hld:ac-infra-scripts-optional': ac('9.1', false),
  'hld:ac-lamport-clocks': ac('10.3'),
  'hld:ac-vector-clocks-crdts': ac('10.3'),
  'hld:ac-google-spanner-truetime': ac('10.2', false),
  'hld:ac-consensus-basics': ac('10.1'),
  'hld:ac-raft': ac('10.1'),
  'hld:ac-paxos': ac('10.1'),
  'hld:ac-zippydb-case-study': ac('10.4', false),
  'hld:ac-distributed-transactions': ac('3.5'),
  'hld:ac-two-phase-commit-2pc': ac('3.5'),
  'hld:ac-saga-cqrs': ac('3.5'),
  'hld:ac-hadoop-hdfs-data-lakes': ac('6.5'),
  'hld:ac-elasticsearch-internals': ac('5.4'),
  'hld:ac-heavy-hitters-count-min-sketch': ac('10.5'),
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Your own cards, by what their title is about (first match wins). */
const RULES: [RegExp, Place][] = [
  [/^consistency models?$/, { key: '3.2', covered: false, merge: true }],
  [/key value store/, { key: 'design-33', covered: false, merge: true }],
  [/news feed/, { key: 'design-5', covered: false, merge: true }],
  [/optimistic|pessimistic/, { key: '2.4', covered: false }],
  [/kafka/, { key: '4.2', covered: false }],
  [/monolith|microservice/, { key: '6.1', covered: false }],
  [/server sent|websocket|webhook/, { key: '1.4', covered: false }],
  [/elastic ?search/, { key: '5.4', covered: false }],
  [/cassandra/, { key: '2.5', covered: false }],
  [/\blsm\b/, { key: '2.2', covered: false }],
  [/leetcode/, { key: 'design-28', covered: false }],
];

/** Old System Design topics → the phase their leftover cards (and anything pointing at them) go to. */
const OLD_TOPICS: Record<string, string> = {
  'hld-foundations': 'p1',
  'hld-framework': 'p1',
  'hld-databases': 'p2',
  'hld-caching': 'p5',
  'hld-load-balancing': 'p1',
  'hld-messaging': 'p4',
  'hld-consistency': 'p3',
  'hld-designs-1': 'p11',
  'hld-designs-2': 'p11',
  'hld-designs-3': 'p11',
  'hld-cloud': 'p9',
  'hld-distributed': 'p10',
  'hld-dist-txn': 'p3',
  'hld-bigdata': 'p5',
};
const DESIGN_TOPICS = new Set(['hld-designs-1', 'hld-designs-2', 'hld-designs-3']);

/** Did the player do anything with this card? */
const worked = (i: PracticeItem) =>
  i.status !== 'not-started' || i.review.history.length > 0 || !!i.review.nextReviewAt || i.timeSpentMin > 0 || !!i.notes?.trim() || (i.subItems ?? []).some((s) => s.done);

function placeOf(i: PracticeItem): Place | undefined {
  const own = PLACE[i.id];
  if (own) return own;
  const t = norm(i.title);
  return RULES.find(([re]) => re.test(t))?.[1];
}

/** The roadmap card's steps and lesson links a card standing in its place doesn't have yet. */
function withRoadmap(i: PracticeItem, e: SdItem): PracticeItem {
  const have = new Set((i.subItems ?? []).map((s) => norm(s.title)));
  const ids = new Set((i.subItems ?? []).map((s) => s.id));
  const steps = stepsOf(e).filter((s) => !have.has(norm(s.title)) && !ids.has(s.id));
  const haveUrls = new Set([i.url, ...(i.links ?? []).map((l) => l.url)]);
  const links = (LESSONS_OF.get(e[0]) ?? []).filter((l) => !haveUrls.has(l.url));
  if (!steps.length && !links.length) return i;
  return {
    ...i,
    ...(steps.length ? { subItems: [...(i.subItems ?? []), ...steps] } : {}),
    ...(links.length ? { links: [...(i.links ?? []), ...links] } : {}),
  };
}

export interface MilestoneChange {
  id: string;
  title: string;
  before: Milestone['link'];
  after: Milestone['link'];
}

export interface SdResult {
  topics: Topic[];
  items: PracticeItem[];
  /** Old topic ids that went → the phase their cards went to. */
  remap: Record<string, string>;
  milestones: Milestone[] | undefined;
  milestoneChanges: MilestoneChange[];
  added: number;
  /** Your cards and kept starter cards that changed topic, with where they went. */
  moved: { id: string; title: string; from: string; to: string; merged?: string }[];
  /** Untouched starter cards taken out, with the card that covers them (or stands in for them). */
  removed: { id: string; title: string; by: string }[];
  /** Of those, the ones the roadmap doesn't cover, with the card milestones listing them now point at. */
  uncovered: { id: string; title: string; by: string }[];
}

/**
 * `inUse`: ids of cards something else refers to (activity, sessions, Week Plan goals, question concepts): those
 * count as worked and are never removed.
 */
export function applySdRoadmap(topics: Topic[], items: PracticeItem[], milestones: Milestone[] | undefined, inUse: Set<string>, now: string): SdResult {
  const sdTopicIds = new Set(SD_PHASES.map((p) => sdTopicId(p.key)));
  const sdIds = new Set(SD_ITEMS.map((e) => sdItemId(e[0])));
  const isHld = (i: PracticeItem) => i.domain === 'hld';
  const pool = items.filter(isHld);
  const topicName = new Map(topics.map((t) => [t.id, t.name]));
  const keep = (i: PracticeItem) => worked(i) || inUse.has(i.id);

  // Roadmap slots taken by a card of yours (same thing): key → that card. Worked cards claim first, in order.
  const claimed = new Map<string, PracticeItem>();
  for (const i of pool) {
    if (sdIds.has(i.id)) continue;
    const p = placeOf(i);
    if (p?.merge && keep(i) && !claimed.has(p.key) && !items.some((x) => x.id === sdItemId(p.key))) claimed.set(p.key, i);
  }
  const mergedInto = new Map([...claimed].map(([key, i]) => [i.id, key]));

  // Cards that stay beside a roadmap card, by key; cards without a place, by phase (they go at its end).
  const beside = new Map<string, PracticeItem[]>();
  const atEnd = new Map<string, PracticeItem[]>();
  const untouchedRest: PracticeItem[] = [];
  const removed: SdResult['removed'] = [];
  const uncovered: SdResult['uncovered'] = [];
  const replacedBy = new Map<string, string>();
  for (const i of pool) {
    if (sdIds.has(i.id) || mergedInto.has(i.id)) continue;
    const p = placeOf(i);
    if (p && PLACE[i.id] && !keep(i)) {
      const key = p.covered ? p.key : (p.stand ?? p.key);
      const by = claimed.get(key)?.id ?? sdItemId(key);
      removed.push({ id: i.id, title: i.title, by });
      if (!p.covered) uncovered.push({ id: i.id, title: i.title, by });
      replacedBy.set(i.id, by);
      continue;
    }
    if (p) {
      beside.set(p.key, [...(beside.get(p.key) ?? []), i]);
      continue;
    }
    const phase = OLD_TOPICS[i.topicId];
    if (phase) atEnd.set(phase, [...(atEnd.get(phase) ?? []), i]);
    else untouchedRest.push(i); // a topic of your own, none of whose cards fit a phase: left as it is
  }

  // The new System Design cards, in roadmap order.
  const existing = new Map(items.map((i) => [i.id, i]));
  const moved: SdResult['moved'] = [];
  const at = (i: PracticeItem, topicId: string, merged?: string) => {
    if (i.topicId === topicId) return i;
    moved.push({ id: i.id, title: i.title, from: topicName.get(i.topicId) ?? i.topicId, to: topicId, ...(merged ? { merged } : {}) });
    return { ...i, topicId };
  };
  let added = 0;
  const tree: PracticeItem[] = [];
  for (const phase of SD_PHASES) {
    const topicId = sdTopicId(phase.key);
    for (const e of SD_ITEMS.filter((x) => x[1] === phase.key)) {
      const mine = claimed.get(e[0]);
      if (mine) tree.push(withRoadmap(at(mine, topicId, sdItemId(e[0])), e));
      else {
        const have = existing.get(sdItemId(e[0]));
        if (!have) added++;
        tree.push(have ?? newCard(e, now));
      }
      for (const i of beside.get(e[0]) ?? []) tree.push(at(i, topicId));
    }
    for (const i of atEnd.get(phase.key) ?? []) tree.push(at(i, topicId));
  }

  // Where each old topic's cards went, to point what referred to it at their new home.
  const flows = new Map<string, Map<string, number>>();
  for (const m of moved) {
    const was = existing.get(m.id)!.topicId;
    const f = flows.get(was) ?? new Map<string, number>();
    f.set(m.to, (f.get(m.to) ?? 0) + 1);
    flows.set(was, f);
  }
  const count = (id: string) => [...tree, ...untouchedRest].filter((i) => i.topicId === id).length;
  const remap: Record<string, string> = {};
  for (const t of topics.filter((t) => t.domain === 'hld' && !sdTopicIds.has(t.id))) {
    if (count(t.id)) continue;
    const best = [...(flows.get(t.id) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
    const to = best ?? (OLD_TOPICS[t.id] ? sdTopicId(OLD_TOPICS[t.id]) : undefined);
    if (to) remap[t.id] = to;
  }

  const phaseTopics: Topic[] = SD_PHASES.map((p) => {
    const id = sdTopicId(p.key);
    const old = topics.find((x) => x.id === id);
    const parts = [p.priority && `Priority ${p.priority}`, p.prereqText && `Prerequisites: ${p.prereqText}`, p.note, p.done && `Done when: ${p.done}`].filter(Boolean);
    return {
      ...(old ?? { custom: true }),
      id,
      domain: 'hld',
      name: p.name,
      tier: p.tier,
      prerequisites: p.prerequisites.map(sdTopicId),
      target: tree.filter((i) => i.topicId === id).length,
      description: parts.join(' · '),
    } as Topic;
  });
  const fix = (ids: string[]) => [...new Set(ids.map((x) => remap[x] ?? x))];
  const rest = topics
    .filter((t) => t.domain === 'hld' && !sdTopicIds.has(t.id) && !remap[t.id])
    .map((t) => (t.prerequisites.some((x) => remap[x]) ? { ...t, prerequisites: fix(t.prerequisites).filter((x) => x !== t.id) } : t));
  const first = topics.findIndex((t) => t.domain === 'hld');
  const cut = first === -1 ? topics.length : first;
  const others = topics.filter((t) => t.domain !== 'hld');
  const nextTopics = [...others.filter((t) => topics.indexOf(t) < cut), ...phaseTopics, ...rest, ...others.filter((t) => topics.indexOf(t) >= cut)];

  // System Design cards take the place of the old ones; everything else stays where it was.
  const firstHld = items.findIndex(isHld);
  const hldAt = firstHld === -1 ? items.length : firstHld;
  const nonHld = items.filter((i) => !isHld(i));
  const before = nonHld.filter((i) => items.indexOf(i) < hldAt);
  const after = nonHld.filter((i) => items.indexOf(i) >= hldAt);
  const nextItems = [...before, ...tree, ...untouchedRest, ...after];

  // Milestones: removed cards → the roadmap card that replaced them; old design topics → those designs.
  const finalId = (id: string) => replacedBy.get(id) ?? id;
  const oldTopicOf = new Map(pool.map((i) => [i.id, i.topicId]));
  const milestoneChanges: MilestoneChange[] = [];
  const nextMilestones = milestones?.map((m) => {
    const link = m.link;
    let next = link;
    if (link?.kind === 'items') {
      const ids = [...new Set(link.itemIds.map(finalId))];
      if (ids.join() !== link.itemIds.join()) next = { kind: 'items', itemIds: ids };
    } else if (link?.kind === 'topic' && remap[link.topicId]) {
      const designs = DESIGN_TOPICS.has(link.topicId) || remap[link.topicId] === sdTopicId('p11');
      const ids = [...new Set(pool.filter((i) => oldTopicOf.get(i.id) === link.topicId).map((i) => finalId(i.id)))];
      next = designs && ids.length ? { kind: 'items', itemIds: ids } : { kind: 'topic', topicId: remap[link.topicId] };
    }
    if (next === link) return m;
    milestoneChanges.push({ id: m.id, title: m.title, before: link, after: next });
    return { ...m, link: next };
  });

  return { topics: nextTopics, items: nextItems, remap, milestones: nextMilestones, milestoneChanges, added, moved, removed, uncovered };
}

/**
 * The cards from the old System Design tree that v11 kept because you had worked on them (or something referred to
 * them), but that aren't part of the roadmap. You chose to delete them outright, progress and all (2026-12-24).
 */
export const OLD_SD_CARDS = [
  'hld:ac-system-design-terminologies',
  'hld:ac-scalability-availability',
  'item_05265d1132c6', // Server Sent Events
  'item_c01e295e10d5', // WebHooks & WebSockets Introduction
  'hld:ac-rest-api-basics',
  'hld:ac-lsm-trees-build-your-own-database',
  'item_09c6298a722f', // Pessimistic Locking Vs Optimistic Locking
  'item_308c3171cd83', // Cassandra Deep Dive
  'hld:ac-consistency-models-cap-pacelc-pie',
  'hld:ac-revising-consistency-models',
  'item_a561b7a72696', // Kafka Broker
  'item_3a191d021ae2', // Elastic Search Internals
  'item_d89fd3ceac60', // Monolithic Vs Microservice Architecture
  'hld:ac-design-patterns-for-scalable-systems',
  'item_46a9db037990', // Design LeetCode
];

export interface DropInput {
  topics: Topic[];
  items: PracticeItem[];
  goals: Goal[];
  questions: Question[] | undefined;
  milestones: Milestone[] | undefined;
  todos: TodoState | undefined;
}

/**
 * Deletes the old cards: Week Plan goals on them go, questions lose them as a concept, milestones drop them (a
 * milestone left with no cards loses its link), planner tasks stop standing for their revision, and each phase's
 * target shrinks by the cards it lost. Activity and study sessions stay as history. Running it again changes nothing.
 */
export function dropOldSdCards(s: DropInput, ids: readonly string[] = OLD_SD_CARDS): DropInput & { removed: number } {
  const gone = new Set(ids.filter((id) => s.items.some((i) => i.id === id)));
  if (!gone.size) return { ...s, removed: 0 };
  const lost = new Map<string, number>();
  for (const i of s.items) if (gone.has(i.id)) lost.set(i.topicId, (lost.get(i.topicId) ?? 0) + 1);
  const topics = s.topics.map((t) => (lost.has(t.id) && t.target !== undefined ? { ...t, target: Math.max(0, t.target - lost.get(t.id)!) } : t));
  const questions = s.questions?.map((q) => (q.concepts.some((c) => c.itemId && gone.has(c.itemId)) ? { ...q, concepts: q.concepts.filter((c) => !c.itemId || !gone.has(c.itemId)) } : q));
  const milestones = s.milestones?.map((m) => {
    if (m.link?.kind !== 'items' || !m.link.itemIds.some((id) => gone.has(id))) return m;
    const itemIds = m.link.itemIds.filter((id) => !gone.has(id));
    if (itemIds.length) return { ...m, link: { kind: 'items' as const, itemIds } };
    const { link: _link, ...rest } = m;
    return rest as Milestone;
  });
  let todos = s.todos;
  if (todos && Object.values(todos.meta).some((m) => m.revision && !m.revision.question && gone.has(m.revision.id))) {
    const meta = Object.fromEntries(
      Object.entries(todos.meta).map(([k, m]) => {
        if (!m.revision || m.revision.question || !gone.has(m.revision.id)) return [k, m];
        const { revision: _revision, ...rest } = m;
        return [k, rest];
      }),
    );
    todos = { ...todos, meta };
  }
  return {
    topics,
    items: s.items.filter((i) => !gone.has(i.id)),
    goals: s.goals.filter((g) => !gone.has(g.itemId)),
    questions,
    milestones,
    todos,
    removed: gone.size,
  };
}

/**
 * The cards v11 put in a roadmap card's place because you had worked on them, by the roadmap card they stand for.
 * You chose to start System Design from scratch (2026-12-25): each becomes that roadmap card, blank.
 */
export const MERGED_SD_CARDS: Record<string, string> = {
  item_3111a1d83165: '3.2', // Consistency Models
  item_69fc955f13ef: 'design-5', // Design Live News Feed System
  'hld:ac-distributed-key-value-store': 'design-33', // Distributed Key-Value Store
};

/** Your own System Design questions (not the roadmap's). */
export const isOwnSdQuestion = (q: Question) => q.domain === 'hld' && !q.id.startsWith('q_sd_');

export interface FreshInput {
  items: PracticeItem[];
  goals: Goal[];
  questions: Question[] | undefined;
  questionReviews: Record<string, QuestionReview> | undefined;
  milestones: Milestone[] | undefined;
  todos: TodoState | undefined;
  productivity: ProductivityState | undefined;
}

/**
 * System Design from scratch. The three cards standing in a roadmap card's place become that roadmap card, blank
 * (no status, steps, revisions or notes); what pointed at them points at the roadmap card. Your own System Design
 * questions stay in Questions but unanswered, without revision history. Week Plan goals and planner revision tasks
 * for any of these go (a revision task already ticked done stays, as history). Activity, XP and study sessions
 * stay. Running it again changes nothing.
 */
export function startSdFresh(s: FreshInput, now: string): FreshInput & { replaced: number; questionsReset: number; tasksRemoved: number } {
  const merged = new Map(Object.entries(MERGED_SD_CARDS).filter(([id]) => s.items.some((i) => i.id === id)));
  const own = (s.questions ?? []).filter(isOwnSdQuestion);
  const reset = new Set(own.filter((q) => q.answeredAt || s.questionReviews?.[q.id]).map((q) => q.id));
  const ownIds = new Set(own.map((q) => q.id));
  const goneRev = (r: { id: string; question?: boolean } | undefined) => !!r && (r.question ? ownIds.has(r.id) : merged.has(r.id));
  const goneGoal = (g: Goal) => merged.has(g.itemId) || (!!g.questionId && ownIds.has(g.questionId));
  const meta = s.todos?.meta ?? {};
  const revTasks = new Set(Object.entries(meta).filter(([, m]) => goneRev(m.revision)).map(([id]) => id));
  if (!merged.size && !reset.size && !s.goals.some(goneGoal) && !revTasks.size) return { ...s, replaced: 0, questionsReset: 0, tasksRemoved: 0 };

  const to = (id: string) => (merged.has(id) ? sdItemId(merged.get(id)!) : id);
  const have = new Set(s.items.map((i) => i.id));
  const items = s.items.flatMap((i) => {
    const key = merged.get(i.id);
    if (!key) return [i];
    return have.has(sdItemId(key)) ? [] : [newCard(BY_KEY.get(key)!, now)];
  });
  const questions = s.questions?.map((q) => {
    let next = q;
    if (q.concepts.some((c) => c.itemId && merged.has(c.itemId))) next = { ...next, concepts: q.concepts.map((c) => (c.itemId && merged.has(c.itemId) ? { ...c, itemId: to(c.itemId) } : c)) };
    if (reset.has(q.id)) {
      const { answeredAt: _a, ...rest } = next;
      next = { ...rest, updatedAt: now };
    }
    return next;
  });
  const questionReviews = s.questionReviews && Object.fromEntries(Object.entries(s.questionReviews).filter(([id]) => !ownIds.has(id)));
  const milestones = s.milestones?.map((m) => (m.link?.kind === 'items' && m.link.itemIds.some((id) => merged.has(id)) ? { ...m, link: { kind: 'items' as const, itemIds: [...new Set(m.link.itemIds.map(to))] } } : m));
  // Open revision tasks go from the planner; ticked ones stay as what you did, no longer standing for a revision.
  let tasksRemoved = 0;
  const done = new Set<string>();
  const days = Object.fromEntries(
    Object.entries(s.productivity?.days ?? {}).map(([day, d]) => {
      if (!d.tasks.some((t) => revTasks.has(t.id))) return [day, d];
      const tasks = d.tasks.filter((t) => {
        if (!revTasks.has(t.id)) return true;
        if (t.done) {
          done.add(t.id);
          return true;
        }
        tasksRemoved++;
        return false;
      });
      return [day, { ...d, tasks }];
    }),
  );
  const todos = s.todos && {
    ...s.todos,
    meta: Object.fromEntries(
      Object.entries(meta).flatMap(([id, m]) => {
        if (!revTasks.has(id)) return [[id, m]];
        if (!done.has(id)) return [];
        const { revision: _r, ...rest } = m;
        return [[id, rest]];
      }),
    ),
  };
  return {
    items,
    goals: s.goals.filter((g) => !goneGoal(g)),
    questions,
    questionReviews,
    milestones,
    todos,
    productivity: s.productivity && { ...s.productivity, days },
    replaced: merged.size,
    questionsReset: reset.size,
    tasksRemoved,
  };
}

/** Where a roadmap card key sits (for reports). */
export const sdPhaseOf = (key: string) => PHASE_OF.get(key);
export const sdTitleOf = (key: string) => BY_KEY.get(key)?.[3];

// ---------------------------------------------------------------------------------------------------------
// The lessons' practice questions (System Design → Questions), from each lesson page's "Practice questions",
// "Interview practice" or "Interview checkpoints". [lesson, text, difficulty]
// ---------------------------------------------------------------------------------------------------------

type LessonQuestion = [lesson: number, text: string, difficulty: Difficulty];

// prettier-ignore
const LESSON_QUESTIONS: LessonQuestion[] = [
  [1, 'Design a notification platform for scheduled messages to millions of users. What are its five most important functional requirements?', 'medium'],
  [1, 'What questions would you ask before accepting “all notifications must be delivered exactly at 9 AM”?', 'medium'],
  [1, 'How should requirements differ between a marketing notification and a payment confirmation?', 'medium'],
  [1, 'Which failure paths would you clarify before designing a messaging system?', 'medium'],
  [1, 'Explain why priority alone does not guarantee immediate processing.', 'medium'],
  [3, 'Our system receives 10K messages/sec but processes 7K/sec. What happens to the backlog after five minutes?', 'medium'],
  [3, 'Kafka is unavailable. How can the submission API remain available without acknowledging a notification that has not been durably accepted?', 'hard'],
  [3, 'Why might a system need stronger consistency for unsubscribe preferences than for analytics?', 'medium'],
  [3, 'How would you meet a 99.99% availability target without duplicating every component unnecessarily?', 'hard'],
  [3, 'The CTO wants to reduce costs by 40%, but the system must retain its latency, durability and security guarantees. How would you approach the decision?', 'hard'],
  [4, 'Classify each as a requirement, constraint or assumption: “payment alerts within 500 ms,” “Kafka is mandatory,” and “budget is capped at ₹3 lakh/month.”', 'medium'],
  [4, 'If a provider outage is excluded, what responsibilities might our system still retain?', 'medium'],
  [4, 'If only 98.5% of messages meet a 500 ms delivery target, what evidence and alternatives would you evaluate before recommending a change?', 'hard'],
  [5, 'Identify personas, actors, and access patterns for a marketing campaign, payment notifications, and customer history.', 'medium'],
  [5, 'A 10-million-message campaign shares a Kafka topic and consumer group with payment messages. Payment processing must start within 500 ms. What would you change and why?', 'medium'],
  [5, 'After separating topics, the SMS provider slows from 100 ms to 2 seconds. Why can payment latency still increase? What metrics would you check first, and what mitigations would you consider?', 'hard'],
  [6, '300 workers are proposed to increase to 3,000 while SMS provider latency is 1.5 sec, but the provider allows only 500 requests/sec. Would you approve? Explain the impact on lag, workers and the provider.', 'hard'],
  [7, 'A system starts with zero backlog. Incoming traffic is 12,000 messages/sec and consumers process 9,000 messages/sec for 2 minutes; then incoming traffic drops to zero while processing stays at 9,000/sec. How many messages are queued after 2 minutes, how long does the backlog take to drain, and does the system meet a 3-minute delivery deadline from the start of the burst?', 'medium'],
  [8, 'How would you protect critical notifications that must arrive within 10 seconds while allowing marketing notifications to arrive within 30 minutes, without simply doubling all infrastructure?', 'hard'],
  [9, 'A payment notification platform must: never silently lose an accepted payment event; deliver 99% of notifications within 2 seconds; minimize infrastructure cost; load the dashboard within 500 ms; and may delay marketing notifications by up to 30 minutes during peaks. Classify each as hard, negotiable, or unclear without more context, and explain the business impact behind your decision.', 'medium'],
  [10, 'You have only 45 minutes. Would you prioritize capacity for 10 million notifications/day, zero loss during Kafka outages, critical-message priority, or 99.99% API availability? Explain the business impact you would clarify before choosing.', 'medium'],
  [11, 'Traffic is 2,000 RPS and average latency rises from 100 ms to 500 ms. What concurrency is needed to sustain the same throughput?', 'medium'],
  [11, 'CPU stays low while latency increases. What would you inspect, and why is a thread dump alone insufficient?', 'medium'],
  [11, 'An SMS provider is limited to 1,000 RPS while the system receives 2,000 RPS. How do rate limiting, backpressure, durable queues, and circuit breakers differ?', 'medium'],
  [11, 'An existing backlog contains 300,000 notifications. New incoming traffic is 500 RPS and provider capacity is 1,000 RPS. How long does the backlog take to drain if all new requests also use the provider and there are no failures?', 'medium'],
  [11, 'When would you choose blocking I/O, virtual threads, or non-blocking asynchronous I/O?', 'hard'],
  [12, 'Yesterday: average 100 ms, p99 300 ms. Today: average 105 ms, p99 3,000 ms. Traffic remains 1,000 RPS; p50 and p95 barely move. What can you conclude, and how would you investigate before choosing a fix?', 'medium'],
  [12, 'Five Java instances: four have p99 around 120–140 ms, instance E has 4,500 ms, CPU and memory are normal. Decide the immediate mitigation and your next three investigation steps.', 'hard'],
  [14, 'A notification service completes 3,000 requests/second at 200 ms average latency. What is the average concurrency, and what is it if latency doubles to 400 ms at the same throughput?', 'easy'],
  [14, 'Throughput stays at 3,000 requests/second, average latency rises from 200 ms to 400 ms, concurrency from 600 to 1,200, and CPU remains at 40%. Would you add Java threads, investigate downstream dependencies and pool waits, add instances, or add CPU and memory? Explain why.', 'medium'],
  [15, 'At 3,000 requests/second, how many operations are in flight at 200 ms latency and at 1 s? Does switching to non-blocking I/O change that number?', 'easy'],
  [15, 'Does non-blocking asynchronous I/O increase downstream throughput? What does it change, and what doesn’t it?', 'medium'],
  [15, 'A producer sends 3,000 requests/sec to a provider that completes 2,000/sec. What happens, and what should the queue, rate control and backpressure do?', 'medium'],
  [15, 'After a blocking HTTP client is replaced with a non-blocking one, the JVM runs out of memory. What would you investigate?', 'hard'],
  [16, 'Kafka consumer slowdown: incoming stays 2,000/s, processing falls from 2,000 to 600/s, CPU 35% → 38%, heap 45% → 48%, DB operation latency 20 → 450 ms, and lag rises. Which bottleneck do you investigate first, and what would you check before concluding it is disk I/O?', 'medium'],
  [16, 'DB CPU 25%, disk 30%, HikariCP active 20/20 with 80 pending, connection acquisition p95 400 ms. Would you approve increasing the pool from 20 to 100? What would you check first?', 'medium'],
  [16, 'Why can connection holding time be 500 ms when SQL p95 is 15 ms, in a @Transactional method that updates a status, calls a payment provider (~450 ms), then marks the message completed? How would you fix it without breaking correctness?', 'hard'],
  [16, 'A consumer charges a payment, then records success in PostgreSQL. The provider charges successfully, PostgreSQL crashes before recording it, and Kafka retries. How do you keep DB transactions short and still prevent duplicate charges?', 'hard'],
  [17, 'Pool size 100, connection holding time rises from 100 ms to 200 ms, incoming work is 900/sec and CPU is 35%. What happens to the pool and to throughput?', 'medium'],
  [17, 'Should that pool immediately increase from 100 to 200 connections? What would you check first?', 'medium'],
  [17, 'CPU 40%, DB pool 100% occupied, acquisition p99 1.5 s, query p99 800 ms, API p99 up from 200 ms to 2 s; the database can’t be upgraded or redesigned right now. Choose an immediate mitigation, explain the trade-off, and say how you would verify recovery is real rather than just moving the queue elsewhere.', 'hard'],
];

const LESSON_ITEM = new Map(SD_LESSONS.map(([n, key, step]) => [n, { key, step }]));

/** Which questions: the lessons' (schema v11), the phases' practice exercises and interview questions (v12), or both. */
export type SdQuestionSet = 'lessons' | 'phases' | 'all';

interface Group {
  id: string;
  name: string;
  has: (q: Question) => boolean;
}

const phaseNumber = (key: string) => key.slice(1);
const GROUPS: Group[] = [
  ...['1.1', '1.2'].map((key) => ({ id: `qt_sd_${key.replace('.', '_')}`, name: sdTitleOf(key)!, has: (q: Question) => q.concepts[0]?.itemId === sdItemId(key) })),
  ...SD_PHASES.filter((p) => SD_ASKS.some((a) => a[0] === p.key)).map((p) => {
    const both = SD_ASKS.some((a) => a[0] === p.key && a[1] === 'interview');
    return {
      id: `qt_sd_${p.key}`,
      name: `Phase ${phaseNumber(p.key)} · ${both ? 'Practice and interview questions' : 'Practice exercises'}`,
      has: (q: Question) => q.id.startsWith(`q_sd_${p.key}_`),
    };
  }),
];

function lessonQuestions(today: string, now: string): Question[] {
  return LESSON_QUESTIONS.map(([n, text, difficulty], k) => {
    const { key, step } = LESSON_ITEM.get(n)!;
    return {
      id: `q_sd_l${String(n).padStart(2, '0')}_${k + 1}`,
      domain: 'hld',
      topicId: sdTopicId('p1'),
      text,
      difficulty,
      priority: 'normal',
      source: `Roadmap · Lesson ${n}`,
      concepts: [{ id: `c_sd_l${n}`, name: step, itemId: sdItemId(key) }],
      createdAt: today,
      updatedAt: now,
    } satisfies Question;
  });
}

/** Each phase's practice exercises (ids q_sd_<phase>_pN) and typical interview questions (q_sd_<phase>_iN). */
function phaseQuestions(today: string, now: string): Question[] {
  const seen = new Map<string, number>();
  return SD_ASKS.map(([phase, kind, text]) => {
    const tag = `${phase}_${kind === 'practice' ? 'p' : 'i'}`;
    const n = (seen.get(tag) ?? 0) + 1;
    seen.set(tag, n);
    return {
      id: `q_sd_${tag}${n}`,
      domain: 'hld',
      topicId: sdTopicId(phase),
      text,
      difficulty: 'medium',
      priority: 'normal',
      source: `Roadmap · Phase ${phaseNumber(phase)} ${kind === 'practice' ? 'practice exercise' : 'interview question'}`,
      concepts: [],
      createdAt: today,
      updatedAt: now,
    } satisfies Question;
  });
}

/** The roadmap's questions, as they are first added. */
export function sdQuestions(today: string, now: string, which: SdQuestionSet = 'all'): Question[] {
  return [...(which === 'phases' ? [] : lessonQuestions(today, now)), ...(which === 'lessons' ? [] : phaseQuestions(today, now))];
}

/**
 * Adds the roadmap questions you don't have yet (same id, or the same text) under their question topics: the
 * lessons' under "1.1 Requirements and problem definition" and "1.2 Performance fundamentals", each phase's under
 * "Phase N · Practice exercises" (or "… Practice and interview questions"). Nothing else changes.
 */
export function addSdQuestions(
  questions: Question[] | undefined,
  groups: QuestionTopic[] | undefined,
  today: string,
  now: string,
  which: SdQuestionSet = 'all',
): { questions: Question[] | undefined; questionTopics: QuestionTopic[] | undefined; added: number } {
  const have = new Set((questions ?? []).map((q) => q.id));
  const texts = new Set((questions ?? []).map((q) => norm(q.text)));
  const fresh = sdQuestions(today, now, which).filter((q) => !have.has(q.id) && !texts.has(norm(q.text)));
  if (!fresh.length) return { questions, questionTopics: groups, added: 0 };
  let topics = [...(groups ?? [])];
  for (const g of GROUPS) {
    const ids = fresh.filter(g.has).map((q) => q.id);
    if (!ids.length) continue;
    const at = topics.findIndex((t) => t.id === g.id);
    if (at === -1) topics = [...topics, { id: g.id, domain: 'hld', name: g.name, ids, createdAt: now }];
    else topics = topics.map((t, n) => (n === at ? { ...t, ids: [...t.ids, ...ids.filter((id) => !t.ids.includes(id))] } : t));
  }
  // Questions are kept newest first: these are added today, the first of them reading as the oldest.
  return { questions: [...[...fresh].reverse(), ...(questions ?? [])], questionTopics: topics, added: fresh.length };
}
