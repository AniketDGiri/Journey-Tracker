import type { AppState } from '../domain/types';
import { PRIMER_READS, emptyPrimer, type PrimerState } from '../domain/primer';
import { ActionError, type Ctx } from './actions';

export const primerOf = (state: AppState): PrimerState => state.primer ?? emptyPrimer();

/** Marks a reading as read, or takes it back. It gives no XP and no revision: the lecture it goes with does. */
export function setRead(state: AppState, id: string, read: boolean, ctx: Ctx): AppState {
  if (!PRIMER_READS.some((r) => r.id === id)) throw new ActionError('That reading isn’t in the plan.');
  const primer = primerOf(state);
  if (read === !!primer.read[id]) return state;
  const next = { ...primer.read };
  if (read) next[id] = ctx.today;
  else delete next[id];
  return { ...state, primer: { read: next, at: ctx.now } };
}
