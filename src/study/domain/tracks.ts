import type { AppState } from './types';
import { JAVA_TRACK } from './catalog';

/**
 * The Java track inside DSA is hidden unless switched on in Settings. Hiding never deletes:
 * its topics, items and history stay, and come back as they were when it is switched on.
 */
export const javaShown = (state: Pick<AppState, 'settings'>): boolean => !!state.settings.showJava;

/** Topics not shown right now (the Java track's, while it is hidden). */
export function hiddenTopicIds(state: Pick<AppState, 'settings' | 'topics'>): Set<string> {
  return javaShown(state) ? new Set() : new Set(state.topics.filter((t) => t.track === JAVA_TRACK).map((t) => t.id));
}
