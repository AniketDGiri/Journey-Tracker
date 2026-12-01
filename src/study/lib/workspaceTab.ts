import { useCallback, useEffect, useState } from 'react';
import type { Domain } from '../domain/types';
import { useUI } from '../store/ui';

/** The tabs of a domain workspace (Skill tree, Items, Revision queue, Questions). */
export type WorkspaceTab = 'questions' | 'tree' | 'items' | 'revision';

const key = (d: Domain) => `ascend.ws.tab.${d}`;
const EVENT = 'ascend:ws-tab';
const TABS: WorkspaceTab[] = ['questions', 'tree', 'items', 'revision'];

function read(d: Domain): WorkspaceTab | undefined {
  try {
    const t = window.localStorage.getItem(key(d));
    return TABS.includes(t as WorkspaceTab) ? (t as WorkspaceTab) : undefined;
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

/** Go to a domain's Questions tab, from anywhere. */
export function useOpenQuestions() {
  const { navigate, close } = useUI();
  return useCallback(
    (domain: Domain) => {
      write(domain, 'questions');
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { domain, tab: 'questions' } }));
      close();
      navigate(domain);
    },
    [navigate, close],
  );
}
