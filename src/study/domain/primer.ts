import type { DayKey, Iso } from './types';
import { NOTES_MIN, PLAN_CYCLES, PLAN_LINES, WATCH_MIN, type PlanLine } from './coursePlan';

/**
 * The System Design Primer (github.com/donnemartin/system-design-primer) as companion reading to the
 * course: each part sits with the lecture or Friday design it helps, and a lecture's reading is counted
 * in its sessions. It is not a second syllabus: nothing here is a lecture, counts towards a level or is revised
 * on its own. What it repeats, or gets wrong for today's interviews, is said where you read it.
 */

export const PRIMER_URL = 'https://github.com/donnemartin/system-design-primer';
const section = (anchor: string) => `${PRIMER_URL}#${anchor}`;
const solution = (name: string) => `${PRIMER_URL}/blob/master/solutions/system_design/${name}/README.md`;

export interface PrimerRead {
  id: string;
  title: string;
  url: string;
  /** Reading time, from its length. */
  minutes: number;
  /** What to take from it. */
  take: string;
  /** What is outdated, wrong or missing in it. */
  note?: string;
  /** The lecture or catch-up card it goes with. */
  card?: string;
  /** The Friday design it answers: opened once you have scored your own attempt. */
  design?: string;
}

const line = (key: string) => `hld:cp-${key}`;

export const PRIMER_READS: PrimerRead[] = [
  // Foundations
  {
    id: 'approach',
    title: 'How to approach a design question',
    url: section('how-to-approach-a-system-design-interview-question'),
    minutes: 3,
    card: line('estimation'),
    take: 'The four steps: scope, high-level design, core components, scale. Use them in every Friday design.',
    note: 'For a senior role, also pick the deep dives yourself and say how each part fails.',
  },
  {
    id: 'numbers',
    title: 'Powers of two and latency numbers',
    url: section('appendix'),
    minutes: 4,
    card: line('estimation'),
    take: 'Learn the order of magnitude: memory, SSD, same data centre, across the world. And 1 request a second is about 2.5 million a month.',
    note: 'The numbers are old and today’s SSDs and networks are faster. The ratios are what matter.',
  },
  {
    id: 'performance',
    title: 'Performance vs scalability, latency vs throughput',
    url: section('performance-vs-scalability'),
    minutes: 2,
    card: line('estimation'),
    take: 'Slow for one user is a performance problem. Slow only under load is a scalability problem.',
  },
  {
    id: 'scaling-aws',
    title: 'Scaling from one server to millions of users',
    url: solution('scaling_aws'),
    minutes: 13,
    card: line('estimation'),
    take: 'The best page in the primer. Measure, find the bottleneck, fix it, repeat: that is how to scale a design aloud.',
    note: 'It says 400 writes a second may be too much for one SQL server. One can usually take thousands, so don’t shard that early.',
  },
  { id: 'load-balancer', title: 'Load balancer', url: section('load-balancer'), minutes: 4, card: line('load-balancers'), take: 'Layer 4 or layer 7, and why servers behind it must be stateless.' },
  { id: 'reverse-proxy', title: 'Reverse proxy', url: section('reverse-proxy-web-server'), minutes: 2, card: line('load-balancers'), take: 'How it differs from a load balancer, and what else it does: TLS, compression, caching.' },
  { id: 'dns', title: 'DNS', url: section('domain-name-system'), minutes: 2, card: line('load-balancers'), take: 'Weighted, latency and location routing, and how TTL delays a failover. The course only has notes on this.' },
  { id: 'cdn', title: 'CDN', url: section('content-delivery-network'), minutes: 2, card: line('load-balancers'), take: 'Push or pull, and stale content. You need it for video, photo and file designs.' },
  {
    id: 'availability',
    title: 'Availability patterns and the nines',
    url: section('availability-patterns'),
    minutes: 3,
    card: line('load-balancers'),
    take: 'Active-passive or active-active, and how availability multiplies in sequence and in parallel.',
    note: 'Remember 99.9% is about 9 hours down a year, and 99.99% about 53 minutes.',
  },
  {
    id: 'communication',
    title: 'HTTP, TCP and UDP, RPC and REST',
    url: section('communication'),
    minutes: 8,
    card: line('url-shortener'),
    take: 'Which HTTP methods are idempotent, TCP or UDP, and REST outside with RPC inside. Every design needs an API.',
    note: 'It leaves out WebSockets, server-sent events and gRPC streaming. Learn those with Chat.',
  },
  { id: 'snowflake', title: 'Unique IDs at scale: Snowflake', url: 'https://github.com/twitter-archive/snowflake', minutes: 5, card: line('url-shortener'), take: 'Time + machine + sequence in 64 bits. Compare it with a counter, a UUID and a hash for the short link.' },
  { id: 'security', title: 'Security basics', url: section('security'), minutes: 1, card: line('rate-limiter'), take: 'Encrypt in transit and at rest, parameterized queries, least privilege. One sentence on these is enough in most designs.' },
  { id: 'stripe-limits', title: 'Stripe: rate limiters in practice', url: 'https://stripe.com/blog/rate-limiters', minutes: 7, card: line('rate-limiter'), take: 'Four limiters, and when to shed load instead of limiting a user.' },
  {
    id: 'rdbms',
    title: 'Scaling a relational database',
    url: section('relational-database-management-system-rdbms'),
    minutes: 8,
    card: line('databases-1'),
    take: 'Replication, federation, sharding and denormalization, with the disadvantages of each. Learn those lists.',
    note: '“Master-slave” is now leader-follower. MySQL 8 has no query cache, so skip that tip.',
  },
  { id: 'cache', title: 'Caching', url: section('cache'), minutes: 6, card: line('caching'), take: 'Cache-aside, write-through, write-behind and refresh-ahead: when each one loses or serves old data.', note: 'It leaves out stampedes, hot keys and other eviction policies. Add them to your notes.' },
  // Data and bookings
  { id: 'consistent-hashing', title: 'Consistent hashing', url: 'https://www.paperplanes.de/2011/12/9/the-magic-of-consistent-hashing.html', minutes: 10, card: line('key-value-store'), take: 'Why adding a server moves only some of the keys, and what virtual nodes fix. The primer links this but has no section of its own.' },
  { id: 'nosql', title: 'NoSQL, and SQL or NoSQL', url: section('nosql'), minutes: 5, card: line('databases-2'), take: 'The four types with one use for each, and a reason for your choice based on how the data is read.', note: 'Many NoSQL databases now have transactions, so “no ACID” is not a safe argument.' },
  // Messaging and consistency
  { id: 'async', title: 'Queues and back pressure', url: section('asynchronism'), minutes: 3, card: line('kafka'), take: 'Back pressure: limit the queue, answer 503, retry with exponential backoff.', note: 'It has no Kafka, partitions or delivery guarantees. The course covers those.' },
  {
    id: 'cap',
    title: 'CAP and consistency patterns',
    url: section('availability-vs-consistency'),
    minutes: 4,
    card: line('consistency'),
    take: 'Weak, eventual and strong consistency, with an example of each.',
    note: '“Pick two of three” is too simple: the choice between C and A is only during a partition. Without one, it’s latency or consistency (PACELC).',
  },
  { id: 'application-layer', title: 'Microservices and service discovery', url: section('application-layer'), minutes: 2, card: line('design-patterns'), take: 'What service discovery and health checks do, and the cost of splitting services.' },
  // Worked answers, for after your own attempt
  { id: 'sol-pastebin', title: 'Pastebin / Bit.ly', url: solution('pastebin'), minutes: 8, design: 'url-shortener', take: 'Compare your estimates, table and API.', note: 'It checks each new link for a duplicate. Be ready to explain an ID generator that never needs the check.' },
  { id: 'sol-cache', title: 'Key-value cache for search queries', url: solution('query_cache'), minutes: 6, design: 'key-value-store', take: 'The LRU cache in code, and three ways to spread it over machines.', note: 'It’s a cache, not a durable store: replication, quorums and failures are missing.' },
  { id: 'sol-twitter', title: 'Twitter timeline and search', url: solution('twitter'), minutes: 10, design: 'news-feed', take: 'Fan-out when posting, except for accounts with millions of followers. This is the main point of the interview.' },
  { id: 'sol-sales-rank', title: 'Amazon sales rank by category', url: solution('sales_rank'), minutes: 6, design: 'top-k', take: 'The batch version of Top-K, updated every hour.', note: 'Today’s follow-up is real time: add stream processing with windows.' },
  { id: 'sol-crawler', title: 'Web crawler', url: solution('web_crawler'), minutes: 9, design: 'web-crawler', take: 'Priority of links, page signatures to avoid loops, and when to crawl again.', note: 'Its code for duplicate links drops every link seen twice instead of keeping one. Politeness per site is barely covered, and it’s often asked.' },
];

export interface PrimerPart {
  title: string;
  why: string;
  url?: string;
}

/** Only with time to spare. */
export const PRIMER_OPTIONAL: PrimerPart[] = [
  { title: 'Social network data structures', why: 'Good practice for a graph over many servers. Not in your companies’ reported questions.', url: solution('social_graph') },
  { title: 'Mint.com', why: 'Read only the queue and the monthly totals. Its table stores a hash of the bank password, which could never be used to sign in to the bank.', url: solution('mint') },
  { title: 'Amazon’s Dynamo paper', why: 'For a deep dive on the key-value store. Read the parts on partitioning, replication and versions.', url: 'https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf' },
  { title: 'Talk: Twitter timelines at scale', why: 'The real story behind the news feed answer.', url: 'https://www.infoq.com/presentations/Twitter-Timeline-Scalability/' },
  { title: 'Company architectures and engineering blogs', why: 'In the revision month, read one or two posts from each company you apply to.', url: section('company-architectures') },
  { title: 'Object-oriented exercises: parking lot and LRU cache', why: 'For when you start low-level design. They’re short Python examples without thread safety.', url: section('object-oriented-design-interview-questions-with-solutions') },
];

/** Safe to leave out. */
export const PRIMER_SKIP: PrimerPart[] = [
  { title: 'The flash cards', why: 'They repeat the sections above. Your day 3, 14, 30 and 90 revisions do the same job.' },
  { title: 'The Harvard video and the four scalability articles', why: 'The course covers all of it.' },
  { title: 'SQL tuning details', why: 'CHAR or VARCHAR and similar tips are for old MySQL. Indexes are in the course.' },
  { title: 'The long list of extra questions', why: 'The ones your companies ask are already Friday designs. A garbage collector or a card game is rarely asked.' },
  { title: 'Papers on MapReduce, Bigtable, GFS, Chubby and the rest', why: 'Good history, but far too long for what an interview asks.' },
  { title: 'Call center, deck of cards, hash map and chat classes', why: 'Low-level design is set aside, and these are the least asked.' },
];

export const readsForCard = (card: string): PrimerRead[] => PRIMER_READS.filter((r) => r.card === card);

// ── How long a lecture really takes ──────────────────────────────────────

/** 20 minutes at the desk cover about 15 of video: you pause and go back to understand it. */
const VIDEO_A_SESSION = 15;
/** Text read in 10 minutes fills a session: twice that to understand it, then notes and trying it yourself. */
const READING_A_SESSION = 10;

/** Reading time of the primer parts that go with a lecture. */
export const readingMinutes = (card: string): number => readsForCard(card).reduce((n, r) => n + r.minutes, 0);
/** Time to learn a text of this reading time, not just read it. */
export const learnMinutes = (reading: number): number => Math.round((reading / READING_A_SESSION) * (WATCH_MIN + NOTES_MIN));
/** Whole sessions a lecture takes when it is new, for this much video. */
export const sessionsFor = (card: string, video: number): number => Math.max(1, Math.ceil(video / VIDEO_A_SESSION + readingMinutes(card) / READING_A_SESSION - 1e-9));

export const readsForDesign = (design: string): PrimerRead[] => PRIMER_READS.filter((r) => r.design === design);

/** Where a reading belongs, in words. */
export function readBelongsTo(r: PrimerRead): string {
  if (r.design) return `After your ${PLAN_CYCLES.flatMap((c) => c.fridays).find((f) => f.design === r.design)?.title ?? 'Friday'} design`;
  const l: PlanLine | undefined = PLAN_LINES.find((x) => x.id === r.card);
  return `With ${l?.title ?? PLAN_CYCLES.find((c) => c.catchup?.card === r.card)?.catchup?.title ?? 'the course'}`;
}

/** What you have read, by reading id. Its own field, so a copy of the app from before it can't strip it. */
export interface PrimerState {
  read: Record<string, DayKey>;
  at: Iso;
}

export const emptyPrimer = (at: Iso = ''): PrimerState => ({ read: {}, at });
