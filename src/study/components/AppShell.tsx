import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Binary,
  ChartGantt,
  Compass,
  Target,
  CalendarCheck,
  Boxes,
  CalendarRange,
  Clock,
  Crown,
  Dumbbell,
  GraduationCap,
  HeartPulse,
  Home,
  Hourglass,
  LayoutGrid,
  Map as MapIcon,
  ListChecks,
  ListPlus,
  ListTodo,
  MoreHorizontal,
  NotebookPen,
  Pause,
  PieChart,
  Plane,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Square,
  Swords,
  Timer,
  Utensils,
  Wallet,
} from 'lucide-react';
import { useStore } from '../store/AppStore';
import { useUI, type Route } from '../store/ui';
import { cn } from '../lib/cn';
import { Bar, Button } from './ui';
import { sessionElapsedMs, toggleSessionPause } from '../engine/actions';
import { Sigil } from './Sigil';
import { LIFE_HIDDEN, LIFE_ROUTES, MONEY_HIDDEN } from '../lib/features';

/** `daily` is always on top: the pages used every day. Everything else stays in its own section below. */
type Group = 'daily' | 'growth' | 'study' | 'productivity' | 'life' | 'system';
const GROUPS: { id: Group; label: string }[] = [
  { id: 'daily', label: 'Every day' },
  { id: 'growth', label: 'Growth' },
  { id: 'study', label: 'Study' },
  { id: 'productivity', label: 'Plan' },
  { id: 'life', label: 'Life' },
  { id: 'system', label: 'System' },
].filter((g) => !(LIFE_HIDDEN && g.id === 'life')) as { id: Group; label: string }[];

const NAV: { route: Route; label: string; icon: typeof LayoutGrid; group: Group }[] = [
  { route: 'plan', label: 'Week Plan', icon: CalendarRange, group: 'daily' },
  { route: 'hld', label: 'System Design', icon: GraduationCap, group: 'daily' },
  { route: 'dsa', label: 'DSA', icon: Binary, group: 'daily' },
  { route: 'campaign', label: 'Campaign', icon: MapIcon, group: 'daily' },
  { route: 'quests', label: 'Quests', icon: Swords, group: 'daily' },
  { route: 'productivity', label: 'Planner', icon: ListChecks, group: 'daily' },
  { route: 'todo', label: 'To-do', icon: ListTodo, group: 'daily' },
  { route: 'calendar', label: 'Growth Calendar', icon: CalendarCheck, group: 'growth' },
  { route: 'dashboard', label: 'Dashboard', icon: LayoutGrid, group: 'study' },
  { route: 'lld', label: 'Low-Level Design', icon: Boxes, group: 'study' },
  { route: 'revision', label: 'Revision', icon: RotateCcw, group: 'study' },
  { route: 'sessions', label: 'Study Time', icon: Clock, group: 'study' },
  { route: 'analytics', label: 'Analytics', icon: BarChart3, group: 'study' },
  { route: 'overview', label: 'Overview', icon: Compass, group: 'productivity' },
  { route: 'year', label: 'Year', icon: ChartGantt, group: 'productivity' },
  { route: 'goals', label: 'Goals', icon: Target, group: 'productivity' },
  { route: 'travel', label: 'Travel', icon: Plane, group: 'productivity' },
  { route: 'fitness', label: 'Fitness', icon: HeartPulse, group: 'productivity' },
  { route: 'money', label: 'Money', icon: Wallet, group: 'productivity' },
  { route: 'reviews', label: 'Reviews', icon: NotebookPen, group: 'productivity' },
  { route: 'insights', label: 'Insights', icon: PieChart, group: 'productivity' },
  { route: 'life', label: 'Daily Quest', icon: Crown, group: 'life' },
  { route: 'personal', label: 'Personal', icon: Home, group: 'life' },
  { route: 'time', label: 'Time', icon: Hourglass, group: 'life' },
  { route: 'workout', label: 'Workout', icon: Dumbbell, group: 'life' },
  { route: 'nutrition', label: 'Nutrition', icon: Utensils, group: 'life' },
  { route: 'settings', label: 'Settings', icon: Settings2, group: 'system' },
];

// The phone bar has five slots; Week Plan lives in the More menu there.
const BOTTOM_NAV: Route[] = ['quests', 'dsa', 'hld', 'lld', 'revision'];

// Study actions (sessions, logging) belong to the study pages only.
const STUDY_ROUTES = new Set<Route>([...NAV.filter((n) => n.group === 'study').map((n) => n.route), 'plan', 'hld', 'dsa', 'campaign', 'quests']);

function fmt(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

export function SessionChip() {
  const { state, act } = useStore();
  const { open } = useUI();
  const s = state.activeSession;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!s?.runningSince) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [s?.runningSince]);
  if (!s) {
    return (
      <Button variant="secondary" size="sm" onClick={() => open({ type: 'start-session' })}>
        <Timer size={14} aria-hidden="true" /> <span className="hidden sm:inline">Start session</span>
      </Button>
    );
  }
  const running = !!s.runningSince;
  return (
    <div className="flex items-center gap-1 rounded-lg border border-violet/40 bg-violet/10 py-0.5 pl-2.5 pr-0.5">
      <span className={cn('h-1.5 w-1.5 rounded-full', running ? 'bg-violet-soft animate-pulseRing' : 'bg-ink-faint')} aria-hidden="true" />
      <span className="num min-w-[44px] text-xs text-violet-soft" aria-live="off">
        {fmt(sessionElapsedMs(s, Date.now()))}
      </span>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => act((st, c) => toggleSessionPause(st, c), { silent: true })} aria-label={running ? 'Pause session' : 'Resume session'}>
        {running ? <Pause size={13} /> : <Play size={13} />}
      </Button>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => open({ type: 'finish-session' })} aria-label="Finish session">
        <Square size={12} />
      </Button>
    </div>
  );
}

function PlayerMini() {
  const { derived, state } = useStore();
  if (!state.settings.gamification) return null;
  const { level } = derived;
  return (
    <div className="rounded-lg border border-line bg-surface-2/60 p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-violet-soft">{level.rank.name}</span>
        <span className="num text-xs text-ink-muted">Lv {level.level}</span>
      </div>
      <Bar value={level.progress} className="mt-2" label="Level progress" />
      <p className="num mt-1.5 text-[11px] text-ink-muted">
        {level.intoLevel} / {level.forNext} XP
      </p>
    </div>
  );
}

export function AppShell({ children, actions, menuExtras }: { children: ReactNode; actions?: ReactNode; menuExtras?: ReactNode }) {
  const { route, navigate, open } = useUI();
  const { state, saveError, retrySave, derived } = useStore();
  const [more, setMore] = useState(false);
  const due = derived.queues.overdue.length + derived.queues.today.length;

  // Lightweight shortcuts: N = log progress, R = revision focus, T = quick to-do.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input,textarea,select,[contenteditable],dialog')) return;
      if (e.key === 'n') {
        e.preventDefault();
        open({ type: 'log' });
      } else if (e.key === 'r') {
        e.preventDefault();
        open({ type: 'focus' });
      } else if (e.key === 't') {
        e.preventDefault();
        open({ type: 'capture' });
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open]);

  // Without gamification the Quests page is just the planner.
  const navItems = NAV.filter((n) => !(LIFE_HIDDEN && n.group === 'life') && !(MONEY_HIDDEN && n.route === 'money')).map((n) => (n.route === 'quests' && !state.settings.gamification ? { ...n, label: 'Planner' } : n));

  const section = (g: (typeof GROUPS)[number]) => (
    <div key={g.id} className="flex flex-col gap-0.5">
      <p className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">{g.label}</p>
      {navItems
        .filter((n) => n.group === g.id)
        .map(({ route: r, label, icon: Icon }) => (
          <a
            key={r}
            href={`#/${r}`}
            aria-current={route === r ? 'page' : undefined}
            className={cn(
              'group relative flex h-9 shrink-0 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors [@media(max-height:860px)]:h-8',
              route === r ? 'bg-surface-2 text-ink' : 'text-ink-muted hover:bg-surface hover:text-ink',
            )}
          >
            {route === r && <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-violet-soft shadow-glow" aria-hidden="true" />}
            <Icon size={16} aria-hidden="true" className={route === r ? 'text-violet-soft' : ''} />
            <span className="flex-1">{label}</span>
            {r === 'revision' && due > 0 && <span className="num rounded bg-ember/15 px-1.5 text-[11px] text-ember-soft">{due}</span>}
          </a>
        ))}
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface-2 focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* Sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 overflow-hidden border-r border-line bg-void/60 px-4 py-5 backdrop-blur lg:flex [@media(max-height:640px)]:overflow-y-auto [@media(max-height:860px)]:gap-4 [@media(max-height:860px)]:py-4">
        <a href="#/dashboard" className="flex shrink-0 items-center gap-2.5 px-2" aria-label="Ascend home">
          <Sigil size={24} />
          <span className="text-sm font-semibold tracking-[0.32em] text-ink">ASCEND</span>
        </a>
        <nav aria-label="Primary" className="flex min-h-0 flex-1 flex-col gap-4 [@media(max-height:640px)]:flex-none [@media(max-height:860px)]:gap-2.5">
          {section(GROUPS[0])}
          {/* Only the other sections scroll, so the everyday pages never leave the screen (a very short window scrolls as a whole). */}
          <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain border-t border-line px-4 pt-4 [@media(max-height:640px)]:overflow-visible [@media(max-height:860px)]:gap-2.5 [@media(max-height:860px)]:pt-2.5">
            {GROUPS.slice(1).map(section)}
          </div>
        </nav>
        <div className="mt-auto flex shrink-0 flex-col gap-3">
          <PlayerMini />
          <p className="px-1 text-[11px] text-ink-faint [@media(max-height:760px)]:hidden">
            <kbd className="rounded border border-line px-1">N</kbd> log · <kbd className="rounded border border-line px-1">R</kbd> revise · <kbd className="rounded border border-line px-1">T</kbd> to-do
          </p>
        </div>
      </aside>

      {/* Notched phones in landscape: keep content clear of the cut-outs at the sides. */}
      <div className="flex min-w-0 flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:pb-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-void/80 px-3 backdrop-blur sm:px-6">
          <a href="#/dashboard" className="flex shrink-0 items-center gap-2 lg:hidden" aria-label="Ascend home">
            <Sigil size={22} />
          </a>
          <h1 className="min-w-0 truncate text-sm font-medium text-ink-soft">{navItems.find((n) => n.route === route)?.label ?? NAV.find((n) => n.route === route && !(LIFE_HIDDEN && (LIFE_ROUTES as readonly string[]).includes(route)))?.label ?? 'Dashboard'}</h1>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Study Time is for logging time after the fact, so it offers no timer of its own. */}
            {((STUDY_ROUTES.has(route) && route !== 'sessions') || state.activeSession) && <SessionChip />}
            {STUDY_ROUTES.has(route) && (
              <Button variant="primary" size="sm" onClick={() => open({ type: 'log' })} aria-keyshortcuts="n">
                <Plus size={14} aria-hidden="true" /> Log
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => open({ type: 'capture' })} aria-keyshortcuts="t" title="Quick to-do (T)" aria-label="Quick to-do">
              <ListPlus size={15} aria-hidden="true" />
              <span className="hidden sm:inline">To-do</span>
            </Button>
            {actions}
            <div className="relative lg:hidden">
              <Button variant="ghost" size="icon" aria-label="More pages" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                <MoreHorizontal size={18} />
              </Button>
              {more && (
                <div className="absolute right-0 top-11 z-30 max-h-[calc(100vh-4.5rem)] w-52 overflow-y-auto overscroll-contain rounded-xl border border-line-strong bg-surface p-1.5 shadow-2xl [max-height:calc(100dvh-4.5rem)]" onClick={() => setMore(false)}>
                  {GROUPS.map((g) => {
                    const list = navItems.filter((n) => n.group === g.id && !BOTTOM_NAV.includes(n.route));
                    return list.length ? (
                      <div key={g.id} className="mb-1">
                        <p className="px-3 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">{g.label}</p>
                        {list.map(({ route: r, label, icon: Icon }) => (
                          <a key={r} href={`#/${r}`} className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-ink-soft hover:bg-surface-2 hover:text-ink">
                            <Icon size={16} aria-hidden="true" /> {label}
                          </a>
                        ))}
                      </div>
                    ) : null;
                  })}
                  {menuExtras}
                </div>
              )}
            </div>
          </div>
        </header>

        {state.mode === 'sample' && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-arc/25 bg-arc/[0.07] px-4 py-2.5 text-xs text-arc-soft sm:px-6" role="status">
            <span>
              <strong className="font-semibold">Sample data.</strong> You are exploring a demo journey — none of this is your progress.
            </span>
            <button className="font-medium text-ink underline decoration-arc/60 underline-offset-4 hover:decoration-arc" onClick={() => navigate('settings')}>
              Start my real journey →
            </button>
          </div>
        )}
        {saveError && (
          <div className="flex flex-wrap items-center gap-3 border-b border-rose/30 bg-rose/10 px-4 py-2.5 text-xs text-rose sm:px-6" role="alert">
            <span>Not saved: {saveError} Your changes are kept in this tab.</span>
            <button className="font-medium underline underline-offset-4" onClick={retrySave}>
              Retry
            </button>
            <button className="font-medium underline underline-offset-4" onClick={() => navigate('settings')}>
              Export backup
            </button>
          </div>
        )}

        <main id="main" className="mx-auto w-full min-w-0 max-w-[1280px] flex-1 px-4 py-5 sm:px-6 sm:py-7">
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-void/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.filter((n) => BOTTOM_NAV.includes(n.route)).map(({ route: r, label, icon: Icon }) => (
          <a
            key={r}
            href={`#/${r}`}
            aria-current={route === r ? 'page' : undefined}
            className={cn('relative flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[10px] [@media(max-height:480px)]:h-12', route === r ? 'text-violet-soft' : 'text-ink-muted')}
          >
            <Icon size={18} aria-hidden="true" />
            {label.split(' ')[0] === 'Low-Level' ? 'LLD' : label === 'System Design' ? 'HLD' : label === 'Dashboard' ? 'Home' : label}
            {r === 'revision' && due > 0 && <span className="num absolute right-[22%] top-2 rounded bg-ember/20 px-1 text-[10px] text-ember-soft">{due}</span>}
          </a>
        ))}
      </nav>
    </div>
  );
}
