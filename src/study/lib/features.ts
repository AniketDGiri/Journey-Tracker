/**
 * Parts of the app that are switched off for now. Their data is kept and keeps syncing;
 * only the pages, menu entries and pop-ups are hidden. Flip a flag to bring a part back.
 */

/** The Life section: Daily Quest, Personal, Time, Workout and Nutrition. Hidden since 2026-12-22. */
export const LIFE_HIDDEN = true;

/** The routes of the Life section. */
export const LIFE_ROUTES = ['life', 'personal', 'time', 'workout', 'nutrition'] as const;
