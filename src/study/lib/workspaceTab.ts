import { useCallback, useEffect, useState } from 'react';
import type { Domain } from '../domain/types';
import { useUI } from '../store/ui';

/** The tabs of a domain workspace. System Design is the course page: Course, Milestones, Questions, Revision. */
export type WorkspaceTab = 'questions' | 'tree' | 'items' | 'revision' | 'course' | 'milestones';

// System Design has its own key: tabs remembered from before the course took the page over don't apply.
const key = (d: Domain) => (d === 'hld' ? 'ascend.sd.tab' : `ascend.ws.tab.${d}`);
const EVENT = 'ascend:ws-tab';
const TABS: WorkspaceTab[] = ['questions', 'tree', 'items', 'revision'];
const HLD_TABS: WorkspaceTab[] = ['course', 'milestones', 'questions', 'revision'];

function read(d: Domain): WorkspaceTab | undefined {
  try {
    const t = window.localStorage.getItem(key(d));
    return (d === 'hld' ? HLD_TABS : TABS).includes(t as WorkspaceTab) ? (t as WorkspaceTab) : undefined;
  } catch {
    return undefined;
  }
}

function write(d: Domain, t: WorkspaceTab) {
  try {
    window.localStorage.setItem(key(d), t);
  } catch {
    /* only a convenience */
  }
}

/** The open tab of a domain's workspace: remembered per domain, and switchable from other pages. */
export function useWorkspaceTab(domain: Domain, fallback: WorkspaceTab): [WorkspaceTab, (t: WorkspaceTab) => void] {
  const [tab, setTab] = useState<WorkspaceTab>(() => read(domain) ?? fallback);
  const [shown, setShown] = useState(domain);
  if (shown !== domain) {
    setShown(domain);
    setTab(read(domain) ?? fallback);
  }
  useEffect(() => {
    const on = (e: Event) => {
      const { domain: d, tab: t } = (e as CustomEvent<{ domain: Domain; tab: WorkspaceTab }>).detail;
      if (d === domain) setTab(t);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [domain]);
  const set = useCallback(
    (t: WorkspaceTab) => {
      write(domain, t);
      setTab(t);
    },
    [domain],
  );
  return [tab, set];
}

/** Go to a tab of a domain's page, from anywhere. */
export function useOpenTab() {
  const { navigate, close } = useUI();
  return useCallback(
    (domain: Domain, tab: WorkspaceTab) => {
      write(domain, tab);
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { domain, tab } }));
      close();
      navigate(domain);
    },
    [navigate, close],
  );
}

/** Go to a domain's Questions tab, from anywhere. */
export function useOpenQuestions() {
  const openTab = useOpenTab();
  return useCallback((domain: Domain) => openTab(domain, 'questions'), [openTab]);
}
