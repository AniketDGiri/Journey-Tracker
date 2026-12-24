import type { AppState, PracticeItem } from '../domain/types';
import { buildCatalog, javaTrack, makeItem } from '../domain/catalog';
import { createEmptyState, v10Tree } from '../domain/defaults';
import { mikCards } from '../domain/mik';
import { sdCards } from '../domain/sdRoadmap';
import { RB_PROBLEMS } from '../domain/risingBrainData';
import { linksOf } from '../domain/risingBrain';

/**
 * Cards are saved as the difference from the app's own copy of them.
 *
 * Everything is one Firestore document, which holds at most 1 MiB. Most cards are starter cards
 * nobody has touched yet (the DSA playlists alone are over a thousand), and saving each in full
 * went over that limit. So a card the app ships (same id) is saved as `{ $: id, …fields that
 * differ }` — for an untouched card usually just its two timestamps — and rebuilt on load. Cards
 * you made yourself, and fields you changed, are saved in full. Nothing is ever left out: a field
 * missing from a card is listed in `$-`, so the round trip gives back exactly the card that was saved.
 *
 * A shipped card's fields must therefore stay as they are for an id that is already out there:
 * change them with a schema migration, never by editing the data files in place.
 */

type Packed = { $: string; '$-'?: string[] } & Record<string, unknown>;

let index: Map<string, PracticeItem> | null = null;

/** The app's own copy of each card it ships, by id: the first source that has the id wins. */
function shipped(): Map<string, PracticeItem> {
  if (index) return index;
  const now = '';
  const sources: PracticeItem[][] = [
    // As a new journey had them up to v10: patterns, RisingBrain and the playlists already merged. First, so a
    // card saved then is always rebuilt from exactly the copy it was saved against (v11 moved some of them).
    v10Tree(new Date(0).toISOString()).items,
    // As a new journey has them now: the System Design roadmap cards.
    createEmptyState(new Date(0)).items,
    sdCards(now),
    // As each source adds them on its own (cards an older journey still has).
    mikCards(now),
    RB_PROBLEMS.map((p) => makeItem({ id: p.id, domain: 'dsa', kind: 'problem', custom: true, topicId: p.topic, title: p.title, difficulty: p.difficulty, url: p.leetcode ?? p.gfg, links: linksOf(p) }, now)),
    javaTrack(now).items,
    buildCatalog(now, ['dsa', 'hld', 'lld']).items,
  ];
  index = new Map();
  for (const list of sources) for (const i of list) if (!index.has(i.id)) index.set(i.id, i);
  return index;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function packItem(item: PracticeItem): PracticeItem | Packed {
  const base = shipped().get(item.id);
  if (!base) return item;
  const out: Packed = { $: item.id };
  const own = item as unknown as Record<string, unknown>;
  const ref = base as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(own)) if (k !== 'id' && v !== undefined && !same(v, ref[k])) out[k] = v;
  const gone = Object.keys(ref).filter((k) => ref[k] !== undefined && own[k] === undefined);
  if (gone.length) out['$-'] = gone;
  return out;
}

/** A saved card back in full. Anything that isn't a packed card passes through untouched. */
export function unpackItem(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || typeof (raw as Packed).$ !== 'string') return raw;
  const { $: id, '$-': gone, ...diff } = raw as Packed;
  const base = shipped().get(id);
  // Saved by a version that shipped this card and this one doesn't: there is no way to rebuild it, so
  // loading stops at validation rather than silently losing it (and then saving without it). Ids are
  // therefore never taken out of the shipped data.
  if (!base) return { id, ...diff };
  const out = { ...structuredClone(base), ...diff, id } as Record<string, unknown>;
  for (const k of gone ?? []) delete out[k];
  return out;
}

/** State as it is saved: cards packed, everything else as is. */
export const packState = (state: AppState) => ({ ...state, items: state.items.map(packItem) });

/** Saved items (packed or not) back in full; anything else is returned as is for validation to judge. */
export const unpackItems = (items: unknown): unknown => (Array.isArray(items) ? items.map(unpackItem) : items);
