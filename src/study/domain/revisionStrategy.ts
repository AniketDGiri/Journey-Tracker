import type { DayKey, Domain, ItemKind, RecallQuality, ReviewEntry } from './types';
import { addDays } from '../lib/date';

/**
 * The revision strategy: Learn → Recall → Revise → Apply → Retain.
 *
 * DSA and System Design have their own, shorter ladders (domain/retention). The one below is for
 * Low-Level Design: revisions land on day 1, 3, 7, 14, 30, 60 and 90 after learning when every recall is good.
 * The engine stores the gaps between revisions (`settings.intervals`), so the ladder is
 * 1, 2, 4, 7, 16, 30, 30 days. Good recall climbs a step, partial repeats the current gap,
 * poor recall goes back to tomorrow.
 */
export const STRATEGY_INTERVALS = [1, 2, 4, 7, 16, 30, 30];

/** Day after learning on which revision `n` (1-based) falls, when every recall is good. */
export function revisionDay(n: number, intervals: number[]): number {
  let d = 0;
  for (let i = 0; i < n; i++) d += intervals[Math.min(i, intervals.length - 1)] ?? 1;
  return d;
}

export const usesStrategyLadder = (intervals: number[]) => intervals.join() === STRATEGY_INTERVALS.join();

export interface LadderStep {
  label: string;
  goal: string;
  kind: 'Learn' | 'Revision' | 'Application';
  minutes: string;
}

/** Step 0 is learning; step n is the n-th revision. Later revisions reuse the last step. */
export const LADDER_STEPS: LadderStep[] = [
  { label: 'Learn', goal: 'Understand it and write concise notes. Then close the material and recall what you learned.', kind: 'Learn', minutes: '15 min recall' },
  { label: 'First recall', goal: 'Recall it without notes. Find the gaps and correct them.', kind: 'Revision', minutes: '10 min' },
  { label: 'Second recall', goal: 'Explain it in your own words and solve one related question.', kind: 'Revision', minutes: '10 min' },
  { label: 'Third recall', goal: 'Test yourself with practical examples and interview questions.', kind: 'Application', minutes: '10–15 min' },
  { label: 'Fourth recall', goal: 'Reconstruct it from memory. Focus on the weak areas.', kind: 'Revision', minutes: '10 min' },
  { label: 'Fifth recall', goal: 'Apply it to a real-world or system-design problem.', kind: 'Application', minutes: '10–15 min' },
  { label: 'Long-term recall', goal: 'Quick recall and application. If it comes easily, the gap grows.', kind: 'Revision', minutes: '5–10 min' },
  { label: 'Long-term recall', goal: 'Quick recall and application. If it comes easily, the gap grows.', kind: 'Revision', minutes: '5–10 min' },
];

export const ladderStep = (n: number): LadderStep => LADDER_STEPS[Math.min(Math.max(0, n), LADDER_STEPS.length - 1)];

/**
 * How far up the ladder something has climbed, read from its revision history: good recall
 * climbs, partial stays, poor recall goes back to the start (or, on a `gentle` ladder, stays).
 * Also the day each step was reached.
 */
export function ladderProgress(history: ReviewEntry[], gentle = false): { level: number; reachedOn: DayKey[] } {
  let level = 0;
  const reachedOn: DayKey[] = [];
  for (const h of history) {
    if (h.quality === 'success') {
      level += 1;
      reachedOn[level] = h.date;
    } else if (h.quality === 'fail' && !gentle) {
      level = 0;
      reachedOn.length = 1;
    }
  }
  return { level, reachedOn };
}

export interface LadderRow {
  n: number;
  step: LadderStep;
  day: number;
  done: boolean;
  date?: DayKey;
  /** The next one to do. */
  next: boolean;
}

/**
 * The full ladder for one item or question: what's done (with its date), what's next, and the
 * projected dates of the rest if every recall from here is good.
 */
export function ladderRows(input: { learnedOn?: DayKey; history: ReviewEntry[]; nextReviewAt?: DayKey; intervals: number[]; today: DayKey; gentle?: boolean }): LadderRow[] {
  const { level: climbed, reachedOn } = ladderProgress(input.history, input.gentle);
  // Revised often on an older, longer ladder but dated again: the last step is still to do.
  const level = input.gentle && input.nextReviewAt ? Math.min(climbed, input.intervals.length - 1) : climbed;
  const total = Math.max(input.intervals.length, 1) + 1;
  const last = input.history[input.history.length - 1]?.date ?? input.learnedOn ?? input.today;
  const rows: LadderRow[] = [];
  let projected: DayKey | undefined;
  for (let n = 0; n < (input.gentle ? total : Math.max(total, level + 2)); n++) {
    const done = n <= level;
    let date: DayKey | undefined = n === 0 ? input.learnedOn : done ? reachedOn[n] : undefined;
    if (!done) {
      const gap = input.intervals[Math.min(n - 1, input.intervals.length - 1)] ?? 1;
      projected = n === level + 1 ? (input.nextReviewAt ?? addDays(last, gap)) : addDays(projected ?? last, gap);
      date = projected;
    }
    rows.push({ n, step: ladderStep(n), day: n === 0 ? 0 : revisionDay(n, input.intervals), done, date, next: n === level + 1 });
  }
  return rows;
}

export const RECALL_LABEL: Record<RecallQuality, string> = { success: 'Good', partial: 'Partial', fail: 'Poor' };
/** In a sentence: “revised 12 days ago, remembered”. */
export const RECALL_WORD: Record<RecallQuality, string> = { success: 'remembered', partial: 'partly remembered', fail: 'mostly forgotten' };
export const RECALL_HINT: Record<RecallQuality, string> = {
  success: 'Recalled and applied it: the gap grows',
  partial: 'Some gaps: repeat the same gap',
  fail: 'Relearn the missing part, test again tomorrow',
};

/** The four steps of one revision. */
export const SESSION_STEPS = [
  { key: 'dump', title: 'Brain dump', minutes: 3, hint: 'Notes closed. Write down everything you remember. Don’t worry about what’s missing.' },
  { key: 'gaps', title: 'Find the gaps', minutes: 2, hint: 'Now open your notes and compare. What did you remember, half-remember, or forget?' },
  { key: 'explain', title: 'Explain without notes', minutes: 3, hint: 'Teach it to another engineer, out loud. If you can’t explain it, you haven’t got it yet.' },
  { key: 'apply', title: 'Apply it', minutes: 4, hint: 'Where would you use it, what problem does it solve, and what are the trade-offs?' },
] as const;

export type SessionStepKey = (typeof SESSION_STEPS)[number]['key'];

/** What to ask yourself in the Explain and Apply steps: DSA, LLD and HLD are revised differently. */
export function revisionPrompts(domain: Domain, kind?: ItemKind | 'question'): { explain: string[]; apply: string[] } {
  if (kind === 'question') {
    return {
      explain: ['Answer the question out loud, as you would in an interview.', 'Which concepts does the answer rest on?'],
      apply: ['Where does this come up in a real system or problem?', 'What follow-up question would an interviewer ask next?'],
    };
  }
  if (domain === 'dsa') {
    return {
      explain: ['When do you use this pattern, and how do you recognise it?', 'Can you write the template from memory?'],
      apply: ['Re-solve the problem without looking at the solution.', 'What is the time and space complexity, and why?', 'Can you solve a new problem with the same pattern?'],
    };
  }
  if (domain === 'lld') {
    return {
      explain: ['Recreate the class diagram from memory.', 'Which design decisions and SOLID principles matter here?'],
      apply: ['Where would you use this design, and what would you change for a new requirement?', 'What are the trade-offs of the alternatives?'],
    };
  }
  return {
    explain: ['Draw the architecture from memory.', 'Explain why each piece exists.'],
    apply: ['Walk through the API, data store choice, caching, scaling and failure handling.', 'What are the trade-offs, and when would you choose differently?'],
  };
}

/** Five rules that matter more than the exact schedule. */
export const REVISION_RULES = [
  'Never start revision by reading notes. Start by recalling what you know.',
  'Don’t memorise whole notes. Remember concepts, reasoning, patterns and trade-offs.',
  'Don’t let curiosity derail the session: more than 5 minutes of exploring goes to the Parking Lot.',
  'Something is done when you can recall and apply it on your own, not when you understood it once.',
  'Don’t revise everything equally. Spend more time on what you keep forgetting.',
];

/** The week. Nothing here is enforced; your Week Plan stays in charge. */
export const WEEKLY_CYCLE: [string, string][] = [
  ['Mon', 'Revise, then a new DSA concept with an easy problem, and the lecture'],
  ['Tue–Wed', 'Revise, then one new DSA problem, and the lecture'],
  ['Thu', 'Solve the day’s DSA revisions again in full, and the lecture'],
  ['Fri', 'DSA revisions with a timer, and one System Design interview question from a blank page. No lecture'],
  ['Weekend', 'Free'],
];

/** A day: 90 minutes for each subject, revision first. */
export const DAY_SPLIT: [string, number, string][] = [
  ['DSA revision', 30, 'One or two problems, 15 minutes each.'],
  ['New DSA problem', 60, 'On Thursday and Friday, solve older ones again instead.'],
  ['System Design revision', 20, 'One lecture with its questions.'],
  ['Lecture and notes', 50, '20 minutes watching, 30 minutes of notes, adding questions as you go. On Friday, design a system instead: 40 minutes on a blank page, 10 to score it.'],
  ['Dig deeper', 20, 'Answer those questions, or revise one you missed. On Friday, compare your design with a good answer and list your gaps.'],
];
