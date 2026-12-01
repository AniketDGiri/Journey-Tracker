import { useState, type Dispatch, type SetStateAction } from 'react';
import type { DayKey } from '../domain/types';

/**
 * A picked day that starts on today and, when the date rolls over while the page is open, moves to
 * the new today — but only if it was still on the old one. A day the user browsed to stays put.
 */
export function useFollowToday(today: DayKey): [DayKey, Dispatch<SetStateAction<DayKey>>] {
  const [day, setDay] = useState<DayKey>(today);
  const [base, setBase] = useState<DayKey>(today);
  if (base !== today) {
    setBase(today);
    if (day === base) setDay(today);
  }
  return [day, setDay];
}
