import type { DayKey } from './types';
import { SD_PHASES } from './sdRoadmapData';
import { SD_READINESS_ID, sdTopicId } from './sdRoadmap';

/**
 * The Campaign (Study → Campaign): System Design and DSA as a game map of stages, read from the cards
 * you already track. Nothing about progress is saved: a stage is cleared when its cards are learned
 * (System Design: every card of the phase; DSA: a number of problems in its topics), its stars come from
 * how independently you know them, and its XP is granted, topped up or taken back to match (engine/campaign).
 *
 * Each stage can stand behind a milestone of your interview goal (`stageMilestoneId`), so the stages show on
 * Overview, Year and Goals with due dates you can edit there.
 */

export type Track = 'hld' | 'dsa';

export interface StageDef {
  id: string;
  track: Track;
  name: string;
  /** Its place on the map: "Phase 3", "Stage 2", "Side quest", "Final". */
  tag: string;
  /** What it covers, in one line. */
  blurb: string;
  /** Topics whose cards count. */
  topicIds: string[];
  /** DSA: problems to solve (with hints or independently) to clear it. System Design: every card. */
  quota?: number;
  /** The final stage: these cards learned. */
  itemIds?: string[];
  /** The last stage of its track. */
  final?: true;
}

const phaseName = (key: string) => SD_PHASES.find((p) => p.key === key)!.name.replace(/^Phase \d+ · /, '');

export const HLD_STAGES: StageDef[] = [
  ...SD_PHASES.map(
    (p): StageDef => ({
      id: `hld-${p.key}`,
      track: 'hld',
      name: p.key === 'cross' ? 'Cross-cutting topics' : phaseName(p.key),
      tag: p.key === 'cross' ? 'Side quest' : `Phase ${p.key.slice(1)}`,
      blurb: p.done || p.note || '',
      topicIds: [sdTopicId(p.key)],
    }),
  ),
  {
    id: 'hld-ready',
    track: 'hld',
    name: 'Interview ready',
    tag: 'Final',
    blurb: 'Every item of the Final readiness checklist (Phase 12) is true.',
    topicIds: [],
    itemIds: [SD_READINESS_ID],
    final: true,
  },
];

/** DSA by subject: the codestorywithMIK playlists and RisingBrain patterns grouped into 13 regions. */
export const DSA_STAGES: StageDef[] = [
  { id: 'dsa-1', track: 'dsa', tag: 'Stage 1', name: 'Arrays & Strings', blurb: '1-D and 2-D arrays, string manipulation.', topicIds: ['dsa-mik-arrays', 'dsa-mik-strings'], quota: 40 },
  { id: 'dsa-2', track: 'dsa', tag: 'Stage 2', name: 'Two Pointers & Sliding Window', blurb: 'Pointers that move together, windows that grow and shrink.', topicIds: ['dsa-two-pointers', 'dsa-sliding-window', 'dsa-rb-strings-sliding-window-string'], quota: 30 },
  { id: 'dsa-3', track: 'dsa', tag: 'Stage 3', name: 'Hashing & Prefix sums', blurb: 'Maps, sets, prefix sums, difference arrays, line sweep.', topicIds: ['dsa-hashing', 'dsa-rb-hashmap-prefix-sum-with-map', 'dsa-mik-difference-array', 'dsa-mik-line-sweep'], quota: 20 },
  { id: 'dsa-4', track: 'dsa', tag: 'Stage 4', name: 'Sorting & Binary Search', blurb: 'Sorting tricks and binary search on index and on answer.', topicIds: ['dsa-mik-sorting', 'dsa-binary-search'], quota: 25 },
  { id: 'dsa-5', track: 'dsa', tag: 'Stage 5', name: 'Maths & Bits', blurb: 'Number theory, combinatorics, bit manipulation, bitmasks.', topicIds: ['dsa-mik-bits', 'dsa-mik-maths', 'dsa-mik-maths-concepts', 'dsa-rb-bit-manipulation-subsets-bitmask'], quota: 15 },
  { id: 'dsa-6', track: 'dsa', tag: 'Stage 6', name: 'Recursion & Backtracking', blurb: 'Recursion trees, choices and pruning.', topicIds: ['dsa-mik-recursion-concepts', 'dsa-recursion', 'dsa-mik-backtracking'], quota: 25 },
  { id: 'dsa-7', track: 'dsa', tag: 'Stage 7', name: 'Linked List', blurb: 'Pointer surgery: reverse, merge, reorder, cycles.', topicIds: ['dsa-linked-lists', 'dsa-rb-double-linked-list-merge-sort-reorder'], quota: 20 },
  { id: 'dsa-8', track: 'dsa', tag: 'Stage 8', name: 'Stack & Queue', blurb: 'Stacks, queues, monotonic stacks and queues.', topicIds: ['dsa-stacks-queues', 'dsa-mik-queue', 'dsa-mik-monotonic', 'dsa-rb-stack-recursive-stack'], quota: 20 },
  { id: 'dsa-9', track: 'dsa', tag: 'Stage 9', name: 'Trees & BST', blurb: 'Binary trees, BSTs, N-ary trees.', topicIds: ['dsa-trees', 'dsa-mik-bst', 'dsa-mik-nary-tree', 'dsa-rb-binary-tree-bst'], quota: 35 },
  { id: 'dsa-10', track: 'dsa', tag: 'Stage 10', name: 'Heaps & Greedy', blurb: 'Priority queues, top-K, greedy choices.', topicIds: ['dsa-heaps', 'dsa-mik-top-k', 'dsa-rb-heap-implementation-of-heap', 'dsa-rb-heap-huffman-pattern', 'dsa-greedy'], quota: 30 },
  { id: 'dsa-11', track: 'dsa', tag: 'Stage 11', name: 'Graphs', blurb: 'BFS, DFS, shortest paths, union-find, topological sort.', topicIds: ['dsa-mik-graph-concepts', 'dsa-graphs', 'dsa-rb-graph-bellman-ford'], quota: 35 },
  { id: 'dsa-12', track: 'dsa', tag: 'Stage 12', name: 'Dynamic Programming', blurb: 'States, transitions, DP on sequences, grids, trees.', topicIds: ['dsa-mik-dp-concepts', 'dsa-dp', 'dsa-rb-dynamic-programming-dp-on-trees-dags'], quota: 40 },
  {
    id: 'dsa-13',
    track: 'dsa',
    tag: 'Stage 13',
    name: 'Advanced',
    blurb: 'Trie, KMP, segment tree, binary lifting, meet in the middle, designing data structures.',
    topicIds: ['dsa-mik-trie', 'dsa-mik-kmp', 'dsa-mik-segment-tree', 'dsa-mik-binary-lifting', 'dsa-mik-meet-in-the-middle', 'dsa-mik-design'],
    quota: 15,
    final: true,
  },
];

export const STAGES: Record<Track, StageDef[]> = { hld: HLD_STAGES, dsa: DSA_STAGES };
export const TRACK_LABEL: Record<Track, string> = { hld: 'System Design', dsa: 'DSA' };

/** XP for clearing a stage, for each star past the first, and for a track's final stage. */
export const STAGE_XP = 150;
export const STAR_XP = 50;
export const FINAL_XP = 500;

/** The milestone a stage stands behind, under the interview goal. */
export const stageMilestoneId = (stageId: string) => `ms_camp_${stageId}`;
export const stageOfMilestone = (milestoneId: string) => (milestoneId.startsWith('ms_camp_') ? milestoneId.slice('ms_camp_'.length) : undefined);

/** The interview goal the stage milestones belong to, and the day it is due. */
export const CAMPAIGN_GOAL_TITLE = /system design.*dsa|dsa.*system design/i;
export const CAMPAIGN_END: DayKey = '2027-12-31';
