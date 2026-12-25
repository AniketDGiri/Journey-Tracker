/**
 * Parts of the app that are switched off for now. Their data is kept and keeps syncing;
 * only the pages, menu entries and pop-ups are hidden. Flip a flag to bring a part back.
 */

/** The Life section: Daily Quest, Personal, Time, Workout and Nutrition. Hidden since 2026-12-22. */
export const LIFE_HIDDEN = true;

/**
 * The Life section's routes that stay hidden. Workout is not among them: the Fitness page (Plan)
 * logs workouts through it (agreed 2026-12-22), though it has no menu entry of its own.
 */
export const LIFE_ROUTES = ['life', 'personal', 'time', 'nutrition'] as const;

/**
 * The Money page (entries, budgets, savings plan, shared sheet). Hidden since 2026-12-25 at the
 * player's request: no menu entry, no Overview card, and #/money opens Overview. Money data is
 * kept and still syncs, so other pages that read it (Insights, Reviews, Travel) are unchanged.
 */
export const MONEY_HIDDEN = true;
