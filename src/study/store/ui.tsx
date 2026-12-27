import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Domain } from '../domain/types';

/** UI-only state: routing and which global sheet is open. Never persisted. */

export type Route = 'dashboard' | 'plan' | 'dsa' | 'hld' | 'lld' | 'revision' | 'sessions' | 'quests' | 'analytics' | 'settings' | 'personal' | 'time' | 'workout' | 'nutrition' | 'life' | 'productivity' | 'todo' | 'money' | 'calendar' | 'overview' | 'year' | 'goals' | 'travel' | 'fitness' | 'reviews' | 'insights' | 'campaign' | 'course';
const ROUTES: Route[] = ['dashboard', 'plan', 'dsa', 'hld', 'lld', 'revision', 'sessions', 'quests', 'analytics', 'settings', 'personal', 'time', 'workout', 'nutrition', 'life', 'productivity', 'todo', 'money', 'calendar', 'overview', 'year', 'goals', 'travel', 'fitness', 'reviews', 'insights', 'campaign', 'course'];

export type Sheet =
  /** `mode: 'new'` opens straight on a blank item form, pre-set to `topicId`. `date` pre-sets the day it was done. */
  | { type: 'log'; domain?: Domain; itemId?: string; mode?: 'new' | 'existing'; topicId?: string; date?: string }
  | { type: 'item'; itemId: string }
  | { type: 'start-session'; domain?: Domain; itemId?: string }
  | { type: 'finish-session'; manual?: { domain: Domain; itemId?: string; topicId?: string } }
  /** `only`: a session for that one item or answered question (a revision task in the Planner). */
  | { type: 'focus'; domain?: Domain; only?: string }
  | { type: 'boss'; bossId: string }
  | { type: 'topic'; domain: Domain; topicId?: string }
  | { type: 'plan'; itemId: string; subItemId?: string; goalId?: string; questionId?: undefined }
  | { type: 'plan'; questionId: string; goalId?: string; itemId?: undefined; subItemId?: undefined }
  /** Plan a System Design lecture (or pick one first), or move a planned one (`goalId`). */
  | { type: 'lecture'; lessonId?: string; day?: string; week?: boolean; goalId?: string }
  /** Add a lecture of your own to the course, or change one (`id`). */
  | { type: 'my-lecture'; id?: string }
  | { type: 'workout-log'; phaseId: string; workoutId: string }
  /** Quick capture of a to-do from any page. */
  | { type: 'capture' };

interface UI {
  route: Route;
  navigate: (r: Route | string) => void;
  sheet: Sheet | null;
  open: (s: Sheet) => void;
  close: () => void;
}

const UICtx = createContext<UI | null>(null);

function parse(): Route {
  const r = window.location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(r) ? r : 'dashboard';
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>(parse);
  // A plan sheet opened from another sheet (an item card) goes back to that sheet when it closes,
  // so several steps can be planned without reopening the card each time.
  const [{ sheet }, setSheets] = useState<{ sheet: Sheet | null; back: Sheet | null }>({ sheet: null, back: null });
  const open = useCallback((s: Sheet) => setSheets((cur) => ({ sheet: s, back: s.type === 'plan' && cur.sheet && cur.sheet.type !== 'plan' ? cur.sheet : null })), []);
  const close = useCallback(() => setSheets((cur) => ({ sheet: cur.sheet?.type === 'plan' ? cur.back : null, back: null })), []);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const navigate = useCallback((r: string) => {
    window.location.hash = `/${r}`;
  }, []);
  return (
    <UICtx.Provider value={{ route, navigate, sheet, open, close }}>{children}</UICtx.Provider>
  );
}

export function useUI(): UI {
  const u = useContext(UICtx);
  if (!u) throw new Error('useUI must be used inside UIProvider');
  return u;
}
