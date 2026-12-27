import type { DayKey, Iso } from './types';

/**
 * The AlgoCamp course plan (plans/algocamp-interview-plan-2027.md): seven cycles of high-level design
 * lessons, one design from a blank page every Friday, and a catch-up week with a mock.
 *
 * Every high-level design section of the course (30–85) is either a lesson here or in `EXTRA_GROUPS`,
 * the ones to take up after the offer. Those are ticked and revised the same way, but never come up next.
 *
 * The plan itself lives here. A lesson gets a card (in the topic below) only once it is ticked, so
 * nothing is marked until you mark it. Everything else you record is in `state.coursePlan`.
 */

export const PLAN_TOPIC_ID = 'hld-course-plan';
export const PLAN_TOPIC_NAME = 'AlgoCamp course plan';
const CARD_PREFIX = 'hld:cp-';

/** Gaps between revisions of a plan card: day 3, 14, 30 and 90. After those it is finished. */
export const PLAN_INTERVALS = [3, 11, 16, 60];
export const PLAN_REVISION_DAYS = [3, 14, 30, 90];

export const isPlanCard = (id: string) => id.startsWith(CARD_PREFIX);

/**
 * How a card is revised. Plan cards have their own gaps and are `gentle`: a poor recall repeats the
 * same revision 3 days later instead of starting over, and there is nothing after the last one.
 */
export interface Ladder {
  intervals: number[];
  gentle: boolean;
}

export const ladderFor = (id: string, intervals: number[]): Ladder => (isPlanCard(id) ? { intervals: PLAN_INTERVALS, gentle: true } : { intervals, gentle: false });

/** One day of new learning: 20 minutes of the lesson, then 30 minutes writing notes on it. */
export const WATCH_MIN = 20;
export const NOTES_MIN = 30;
/** Notes time for a lesson of this many minutes. */
export const notesFor = (minutes: number) => Math.round((minutes * NOTES_MIN) / WATCH_MIN);

export interface PlanLine {
  /** The card's id once it is ticked. */
  id: string;
  title: string;
  /** The course sections it comes from, by their number in the syllabus. */
  sections: number[];
  /** Length of its videos in minutes, from the course list. */
  minutes: number;
  /** The course doesn't show the length of (some of) it, such as live classes: `minutes` is a guess. */
  estimated?: boolean;
  /** How many days of watching it takes when it is all new. A guide, not a deadline. */
  days: number;
  /** Try the design on a blank page before the lesson. */
  tryFirst?: boolean;
  /** A lecture you added yourself. */
  own?: boolean;
  /** Where to watch it. */
  link?: string;
}

export interface FridayDesign {
  id: string;
  title: string;
  note?: string;
  /** Which design it is: some are tried twice. */
  design: string;
  /** A design with no lesson of its own has its own card, revised like a lesson. */
  card?: string;
  seenAt: string;
}

export interface Catchup {
  title: string;
  /** Catch-up topics that are revised like a lesson. */
  card?: string;
}

export interface PlanCycle {
  id: string;
  title: string;
  /** Latest dates, if everything is new. */
  when: string;
  lines: PlanLine[];
  fridays: FridayDesign[];
  /** The catch-up week and its mock. The last cycle has none: the revision month follows it. */
  catchup?: Catchup;
}

type Length = number | { about: number };
const about = (minutes: number): Length => ({ about: minutes });
const lengthOf = (l: Length) => {
  const minutes = typeof l === 'number' ? l : l.about;
  return { minutes, days: Math.ceil(minutes / WATCH_MIN), ...(typeof l !== 'number' && { estimated: true }) };
};
const line = (key: string, title: string, length: Length, sections: number[], tryFirst = false): PlanLine => ({ id: CARD_PREFIX + key, title, sections, ...lengthOf(length), ...(tryFirst && { tryFirst }) });
const friday = (n: number, design: string, title: string, seenAt: string, extra: { note?: string; own?: boolean } = {}): FridayDesign => ({
  id: `f${n}`,
  title,
  design,
  seenAt,
  ...(extra.note && { note: extra.note }),
  ...(extra.own && { card: `${CARD_PREFIX}design-${design}` }),
});

export const PLAN_CYCLES: PlanCycle[] = [
  {
    id: 'c1',
    title: 'Foundations',
    when: '28 Dec – 31 Jan',
    lines: [
      line('estimation', 'Estimation and scalability', about(80), [32, 41]),
      line('load-balancers', 'Load balancers', 51, [38]),
      line('url-shortener', 'URL shortener', about(60), [42, 48], true),
      line('rate-limiter', 'Rate limiter', 85, [81], true),
      line('databases-1', 'Databases for scale, part 1 (videos 1–15)', 100, [34]),
    ],
    fridays: [
      friday(1, 'url-shortener', 'URL shortener', 'Google, Amazon, Salesforce', { note: 'Your starting score' }),
      friday(2, 'rate-limiter', 'Rate limiter', 'Apple, Microsoft'),
      friday(3, 'url-shortener', 'URL shortener again', 'Google, Amazon, Salesforce', { note: 'See the improvement' }),
      friday(4, 'key-value-store', 'Key-value store', 'Google, Microsoft'),
    ],
    catchup: { title: 'Caching strategies', card: `${CARD_PREFIX}caching` },
  },
  {
    id: 'c2',
    title: 'Data and bookings',
    when: '1 Feb – 7 Mar',
    lines: [
      line('key-value-store', 'Key-value store', 50, [51], true),
      line('databases-2', 'Databases for scale, part 2 (videos 16–28)', 108, [34]),
      line('transactions', 'Transactions and isolation levels', 157, [35]),
      line('hotel-booking', 'Hotel booking', about(60), [45], true),
    ],
    fridays: [
      friday(5, 'leaderboard', 'Game leaderboard', 'Meta', { own: true }),
      friday(6, 'book-seller', 'Book seller / price comparison', 'Databricks', { own: true }),
      friday(7, 'hotel-booking', 'Hotel booking', 'Google, Amazon, Meta'),
      friday(8, 'ticket-booking', 'Ticket booking', 'Google, Amazon, Meta', { own: true }),
    ],
    catchup: { title: 'Isolation levels and locking' },
  },
  {
    id: 'c3',
    title: 'Messaging and consistency',
    when: '8 Mar – 11 Apr',
    lines: [
      line('kafka', 'Kafka and async systems', 171, [39]),
      line('news-feed', 'News feed', about(60), [49], true),
      line('two-generals', 'Two Generals and Byzantine problems', 20, [40]),
      line('consistency', 'Consistency models', 127, [50, 66]),
    ],
    fridays: [
      friday(9, 'news-feed', 'News feed', 'Rippling, Meta, Google', { note: 'Then the news aggregator version' }),
      friday(10, 'metrics', 'Metrics monitoring', 'LinkedIn, Google', { own: true }),
      friday(11, 'payments', 'Payment system and ledger', 'Stripe', { own: true }),
      friday(12, 'chat', 'Chat', 'Google, Microsoft, Meta'),
    ],
    catchup: { title: 'Timeouts, retries and circuit breakers', card: `${CARD_PREFIX}resilience` },
  },
  {
    id: 'c4',
    title: 'Distributed transactions and streaming',
    when: '12 Apr – 16 May',
    lines: [
      line('chat', 'Chat', about(60), [76], true),
      line('two-phase-commit', 'Distributed transactions and two-phase commit', 80, [63, 64]),
      line('saga-cqrs', 'Saga and CQRS', 94, [65]),
      line('ad-click', 'Ad click platform', about(100), [83], true),
    ],
    fridays: [
      friday(13, 'autocomplete', 'Autocomplete', 'Google, Meta', { own: true }),
      friday(14, 'ad-click', 'Ad click aggregator', 'Meta, Amazon'),
      friday(15, 'food-delivery', 'Food delivery', 'Meta', { own: true }),
      friday(16, 'top-k', 'Top-K', 'Meta, Google, Microsoft'),
    ],
    catchup: { title: 'Sagas and stream processing' },
  },
  {
    id: 'c5',
    title: 'Matching, scheduling and search',
    when: '17 May – 20 Jun',
    lines: [
      line('top-k', 'Top-K / heavy hitters', 66, [62], true),
      line('elasticsearch', 'Elasticsearch', 56, [67]),
      line('uber', 'Uber', about(80), [43], true),
      line('job-scheduler', 'Job scheduler', about(40), [44], true),
      line('consensus', 'Consensus basics', 33, [58]),
      line('leetcode', 'LeetCode (in the Kafka section)', 66, [39], true),
    ],
    fridays: [
      friday(17, 'uber', 'Uber', 'Uber, Google, Meta', { note: 'Then the driver heatmap version' }),
      friday(18, 'job-scheduler', 'Job scheduler', 'PhonePe, Google'),
      friday(19, 'leetcode', 'LeetCode / online judge', 'Meta'),
      friday(20, 'web-crawler', 'Web crawler', 'Atlassian, Walmart, Google, Meta'),
    ],
    catchup: { title: 'Your weakest area so far' },
  },
  {
    id: 'c6',
    title: 'Storage and media',
    when: '21 Jun – 25 Jul',
    lines: [
      line('web-crawler', 'Web crawler', about(60), [71], true),
      line('raft', 'Raft', 61, [59]),
      line('dropbox', 'Dropbox', about(60), [74], true),
      line('video-streaming', 'Video streaming', 84, [75], true),
      line('google-search', 'Google Search', 56, [47], true),
    ],
    fridays: [
      friday(21, 'dropbox', 'Dropbox', 'Google, Meta, Snowflake', { note: 'Then the Google Photos version' }),
      friday(22, 'video-streaming', 'Video streaming', 'Google, Meta'),
      friday(23, 'google-search', 'Google Search', 'Google'),
      friday(24, 'auction', 'Online auction', 'Meta, Adobe'),
    ],
    catchup: { title: 'Anything left in the Parking Lot' },
  },
  {
    id: 'c7',
    title: 'Patterns, notifications and auctions',
    when: '26 Jul – 22 Aug',
    lines: [
      line('design-patterns', 'Design patterns for scalable systems', about(100), [46]),
      line('notifications', 'Notification service', 115, [84], true),
      // The auction was a Friday design with its own card before its lesson joined the plan: same card.
      line('design-auction', 'Online auction', 130, [70], true),
    ],
    fridays: [friday(25, 'notifications', 'Notification service', 'Snowflake, as a webhook system'), friday(26, 'auction', 'Online auction again', 'Meta, Adobe', { note: 'See the improvement' })],
  },
];

const extra = (key: string, title: string, section: number, length: Length): PlanLine => ({ id: `${CARD_PREFIX}extra-${key}`, title, sections: [section], ...lengthOf(length) });

/** The rest of the course's high-level design sections. Nothing here is needed to start applying. */
export const EXTRA_GROUPS: { title: string; lines: PlanLine[] }[] = [
  {
    title: 'Basics',
    lines: [extra('terminologies', 'System design terminologies', 30, about(120)), extra('dbms', 'DBMS basics', 31, 313), extra('rest-api', 'REST API basics', 33, 111)],
  },
  {
    title: 'More designs',
    lines: [
      extra('google-docs', 'Google Docs', 68, 164),
      extra('stock-exchange', 'Stock exchange: multicast and MMAP', 73, 100),
      extra('stock-broker', 'Stock broker (mock interview)', 82, 52),
      extra('google-meet', 'Google Meet (assignment)', 85, about(60)),
      extra('tinder', 'Tinder (assignment)', 52, about(60)),
      extra('yelp', 'Yelp (assignment)', 53, about(60)),
      extra('db-design', 'DB design practice: Booking.com and Quora/Twitter', 78, 252),
    ],
  },
  {
    title: 'Database internals',
    lines: [extra('cdc', 'Change data capture with Debezium', 77, 74), extra('cassandra', 'Cassandra', 69, 108), extra('lsm-trees', 'LSM trees: build your own database', 54, about(60)), extra('time-series', 'Time-series databases', 72, 84)],
  },
  {
    title: 'Advanced distributed systems',
    lines: [
      extra('lamport-clocks', 'Lamport clocks', 55, about(60)),
      extra('vector-clocks', 'Vector clocks and CRDTs', 56, 137),
      extra('spanner', 'Google Spanner and TrueTime', 57, 43),
      extra('paxos', 'Paxos', 60, 40),
      extra('zippydb', 'ZippyDB', 61, 98),
    ],
  },
  {
    title: 'Cloud and big data',
    lines: [
      extra('aws-1', 'AWS part 1: EC2, IAM, VPC', 36, 228),
      extra('aws-2', 'AWS part 2', 37, 140),
      extra('aws-data', 'DynamoDB, Redshift, Kinesis and Glue', 80, 291),
      extra('big-data', 'Hadoop, HDFS and data lakes', 79, 220),
    ],
  },
];

/** Two mocks a week in the four weeks after the last cycle. */
export const FINAL_MOCKS = Array.from({ length: 8 }, (_, i) => ({ id: `m${i + 1}`, title: `Mock ${i + 7}` }));

export const PLAN_LINES: PlanLine[] = PLAN_CYCLES.flatMap((c) => c.lines);
export const EXTRA_LINES: PlanLine[] = EXTRA_GROUPS.flatMap((g) => g.lines);
export const PLAN_FRIDAYS: FridayDesign[] = PLAN_CYCLES.flatMap((c) => c.fridays);

/** Every plan card's title: lessons, designs without a lesson, and the catch-up topics that are revised. */
export const PLAN_CARD_TITLES = new Map<string, string>([
  ...[...PLAN_LINES, ...EXTRA_LINES].map((l) => [l.id, l.title] as [string, string]),
  ...PLAN_FRIDAYS.flatMap((f) => (f.card ? [[f.card, `${f.title} (design)`] as [string, string]] : [])),
  ...PLAN_CYCLES.flatMap((c) => (c.catchup?.card ? [[c.catchup.card, c.catchup.title] as [string, string]] : [])),
]);

export const ALL_LINES: PlanLine[] = [...PLAN_LINES, ...EXTRA_LINES];

/** Names a score is saved under: a Friday, a cycle's mock, or one of the final mocks. */
export const isFridayId = (id: string) => PLAN_FRIDAYS.some((f) => f.id === id);
export const mockTitle = (id: string): string | undefined => {
  const i = PLAN_CYCLES.findIndex((c) => c.id === id && !!c.catchup);
  return i >= 0 ? `Mock ${i + 1}` : FINAL_MOCKS.find((m) => m.id === id)?.title;
};

export interface PlanScore {
  date: DayKey;
  /** 1–5, the lowest of scoping, working design, depth and communication. */
  score: number;
  /** The activity record it wrote, taken back with it. */
  event?: string;
}

/** One stretch of watching a lesson or writing notes on it. */
export interface StudyLog {
  date: DayKey;
  kind: 'watch' | 'notes';
  min: number;
  /** The activity record it wrote, taken back with it. */
  event?: string;
}

/**
 * Time spent on each lesson, for its progress bar. Its own field beside `coursePlan`, so a copy of
 * the app from before it can't strip it.
 */
export interface CourseLogState {
  progress: Record<string, StudyLog[]>;
  /** Real lengths you set for lessons whose length the course doesn't show. */
  lengths: Record<string, number>;
  at: Iso;
}

export const emptyCourseLog = (at: Iso = ''): CourseLogState => ({ progress: {}, lengths: {}, at });
export const MAX_LESSON_MIN = 1200;

/** What you record on the plan beside its cards. */
export interface CoursePlanState {
  /** Friday designs, by Friday id. */
  scores: Record<string, PlanScore>;
  /** Mocks, by cycle id or final mock id. */
  mocks: Record<string, PlanScore>;
  /** Lessons set aside for the catch-up week, and the day they were. */
  later: Record<string, DayKey>;
  /** Catch-up topics without a card that are done, by cycle id. */
  catchups: Record<string, DayKey>;
  at: Iso;
}

/** A lecture you added to the course yourself. */
export interface MyLecture {
  id: string;
  title: string;
  minutes: number;
  /** You didn't know the length, so `minutes` is a guess. */
  estimated?: boolean;
  link?: string;
  addedOn: DayKey;
}

/**
 * The lectures you added, with the time logged on them. Its own field: a copy of the app from
 * before it doesn't know their ids and would drop that time from `courseLog`.
 */
export interface MyLecturesState {
  list: MyLecture[];
  progress: Record<string, StudyLog[]>;
  at: Iso;
}

const MY_PREFIX = `${CARD_PREFIX}my-`;
export const myLectureId = (key: string) => MY_PREFIX + key;
export const isMyLecture = (id: string) => id.startsWith(MY_PREFIX);
/** What a lecture is taken to last when you don't give its length. */
export const DEFAULT_LECTURE_MIN = 60;
export const emptyMyLectures = (at: Iso = ''): MyLecturesState => ({ list: [], progress: {}, at });
export const myLine = (m: MyLecture): PlanLine => ({ id: m.id, title: m.title, sections: [], minutes: m.minutes, days: Math.ceil(m.minutes / WATCH_MIN), own: true, ...(m.estimated && { estimated: true }), ...(m.link && { link: m.link }) });

export const emptyCoursePlan = (at: Iso = ''): CoursePlanState => ({ scores: {}, mocks: {}, later: {}, catchups: {}, at });
