import { useEffect, useMemo, type ReactNode } from 'react';
import { CheckCircle2, LogOut, Moon, Sparkles, Sun, TriangleAlert, X } from 'lucide-react';
import { AppStoreProvider, useStore } from './store/AppStore';
import { UIProvider, useUI } from './store/ui';
import { FirestoreAdapter } from './store/firestore';
import { LegacyDaysProvider } from './store/legacy';
import { AppShell } from './components/AppShell';
import { Button } from './components/ui';
import { Sigil } from './components/Sigil';
import { GrowthCalendarPage } from './components/habitCalendar';
import { Dashboard } from './views/Dashboard';
import { Workspace } from './views/Workspace';
import { Revision } from './views/Revision';
import { StudyTime } from './views/StudyTime';
import { Quests } from './views/Quests';
import { Campaign } from './views/Campaign';
import { SystemDesign } from './views/SystemDesign';
import { useOpenTab } from './lib/workspaceTab';
import { WeekPlan } from './views/WeekPlan';
import { Analytics } from './views/Analytics';
import { Settings } from './views/Settings';
import { LogSheet } from './components/sheets/LogSheet';
import { ItemSheet } from './components/sheets/ItemSheet';
import { FinishSessionSheet, StartSessionSheet } from './components/sheets/SessionSheets';
import { FocusSheet } from './components/sheets/FocusSheet';
import { CaptureSheet } from './components/sheets/CaptureSheet';
import { BossSheet } from './components/sheets/BossSheet';
import { TopicSheet } from './components/sheets/TopicSheet';
import { PlanSheet } from './components/sheets/PlanSheet';
import { LectureSheet, MyLectureSheet } from './components/lectures';
import { WorkoutLogSheet } from './components/sheets/WorkoutLogSheet';
import { Workout } from './views/Workout';
import { Nutrition } from './views/Nutrition';
import { Personal } from './views/Personal';
import { LifeSystem } from './views/LifeSystem';
import { Productivity } from './views/Productivity';
import { ProdWatcher } from './components/productivity';
import { TodoPage } from './components/todos';
import { LifeStrip, LifeWatcher } from './components/life';
import { LIFE_HIDDEN, LIFE_ROUTES, MONEY_HIDDEN } from './lib/features';
import { Money } from './views/Money';
import { Overview } from './views/Overview';
import { Year } from './views/Year';
import { Goals } from './views/Goals';
import { Travel } from './views/Travel';
import { FitnessPage } from './views/FitnessOS';
import { Reviews } from './views/Reviews';
import { Insights } from './views/Insights';
import { MoneySheetWatcher } from './components/MoneySync';
import { SheetMirrorWatcher } from './components/SheetMirror';
import { cn } from './lib/cn';
import type { User } from 'firebase/auth';
// The Personal and Time workspaces are the original JS app, unchanged.
import { useAppStore as useLegacyStore } from '../store/AppStore';
import TimeTracker from '../components/Personal/TimeTracker';
import ExportImport from '../components/common/ExportImport';
import { Card as LegacyCard } from '../components/common/ui';
import { useLocalStorage } from '../hooks/useLocalStorage';
import './study.css';

// Types for the untyped JS boundary.
const useAppStore = useLegacyStore as unknown as () => { user: User; signOut: () => void; legacyWonDays?: string[] };
const Card = LegacyCard as unknown as (p: { title: string; subtitle?: string; className?: string; children: ReactNode }) => ReactNode;

function Sheets() {
  const { sheet } = useUI();
  if (!sheet) return null;
  switch (sheet.type) {
    case 'log':
      return <LogSheet key={`${sheet.domain}-${sheet.itemId}-${sheet.mode}-${sheet.topicId}`} domain={sheet.domain} itemId={sheet.itemId} mode={sheet.mode} topicId={sheet.topicId} date={sheet.date} />;
    case 'item':
      return <ItemSheet key={sheet.itemId} itemId={sheet.itemId} />;
    case 'start-session':
      return <StartSessionSheet domain={sheet.domain} itemId={sheet.itemId} />;
    case 'finish-session':
      return <FinishSessionSheet manual={sheet.manual} />;
    case 'focus':
      return <FocusSheet domain={sheet.domain} only={sheet.only} />;
    case 'boss':
      return <BossSheet bossId={sheet.bossId} />;
    case 'topic':
      return <TopicSheet domain={sheet.domain} topicId={sheet.topicId} />;
    case 'plan':
      return <PlanSheet key={`${sheet.questionId ?? sheet.itemId}-${sheet.subItemId}-${sheet.goalId}`} itemId={sheet.itemId} subItemId={sheet.subItemId} goalId={sheet.goalId} questionId={sheet.questionId} />;
    case 'my-lecture':
      return <MyLectureSheet key={sheet.id} id={sheet.id} />;
    case 'lecture':
      return <LectureSheet key={`${sheet.lessonId}-${sheet.goalId}-${sheet.day}`} lessonId={sheet.lessonId} day={sheet.day} week={sheet.week} goalId={sheet.goalId} />;
    case 'capture':
      return <CaptureSheet />;
    case 'workout-log':
      return <WorkoutLogSheet key={sheet.workoutId} phaseId={sheet.phaseId} workoutId={sheet.workoutId} />;
  }
}

function Toasts() {
  const { toasts, dismiss } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-3 z-[60] flex w-[min(360px,calc(100%-24px))] flex-col gap-2 lg:bottom-5 lg:right-5" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex items-start gap-3 rounded-xl border bg-surface/95 px-4 py-3 shadow-2xl backdrop-blur animate-rise',
            t.tone === 'error' ? 'border-rose/40' : t.tone === 'level' ? 'border-violet/60 shadow-glow' : 'border-line-strong',
          )}
        >
          {t.tone === 'error' ? <TriangleAlert size={16} className="mt-0.5 text-rose" aria-hidden="true" /> : t.tone === 'level' ? <Sparkles size={16} className="mt-0.5 text-violet-soft" aria-hidden="true" /> : <CheckCircle2 size={16} className="mt-0.5 text-arc-soft" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className={cn('text-sm font-medium', t.title.startsWith('+') && 'num text-violet-soft')}>{t.title}</p>
            {t.detail && <p className="mt-0.5 truncate text-xs text-ink-muted">{t.detail}</p>}
          </div>
          <button className="text-ink-faint hover:text-ink" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

function Onboarding() {
  const { startSample, startFresh } = useStore();
  const { navigate } = useUI();
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="w-full max-w-lg text-center animate-rise">
        <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl border border-violet/40 bg-violet/10 shadow-glow">
          <Sigil size={34} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Become the engineer you’re preparing to be.</h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-ink-soft">
          Ascend tracks DSA, system design and low-level design with spaced revision and a quiet progression layer. XP only comes from real outcomes.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button variant="primary" onClick={startFresh}>
            Start my journey
          </Button>
          <Button variant="secondary" onClick={startSample}>
            Explore with sample data
          </Button>
        </div>
        <p className="mt-4 text-[11px] text-ink-muted">
          Sample data is clearly labelled and can be replaced with a fresh start anytime.{' '}
          <button className="underline underline-offset-4 hover:text-ink" onClick={() => navigate('personal')}>
            Go to Personal instead
          </button>
        </p>
      </div>
    </div>
  );
}

function TimeWorkspace() {
  return (
    <Card
      title="Time"
      subtitle="Log what you did in each slot of the day and mark it urgent and/or important. The day is scored as an Eisenhower matrix as you go."
      className="card-wide"
    >
      <TimeTracker />
    </Card>
  );
}

/** Life pages carry the Life System strip: level, rank, streak and today's Daily Quest. */
function WithLife({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <LifeStrip />
      {children}
    </div>
  );
}

/** Sends a hidden page's address on to another page (so the header and menu follow too). */
function GoTo({ route }: { route: Parameters<ReturnType<typeof useUI>['navigate']>[0] }) {
  const { navigate } = useUI();
  useEffect(() => navigate(route), [navigate, route]);
  return null;
}

/** The course had its own page once: its address opens System Design on the Course tab. */
function ToCourse() {
  const openTab = useOpenTab();
  useEffect(() => openTab('hld', 'course'), [openTab]);
  return null;
}

function Routes() {
  const { route } = useUI();
  const { state } = useStore();
  // The Life section is switched off for now (lib/features): its pages show the dashboard.
  if (LIFE_HIDDEN && (LIFE_ROUTES as readonly string[]).includes(route)) return state.onboarded ? <Dashboard /> : <Onboarding />;
  // Personal and Time never depend on the study onboarding.
  if (route === 'personal') return <WithLife><Personal /></WithLife>;
  if (route === 'life') return <LifeSystem />;
  if (route === 'time') return <div className="legacy"><TimeWorkspace /></div>;
  // Training and nutrition are independent of study onboarding too.
  if (route === 'workout') return LIFE_HIDDEN ? <Workout /> : <WithLife><Workout /></WithLife>;
  if (route === 'nutrition') return <WithLife><Nutrition /></WithLife>;
  // Planning the day, week and month doesn't depend on study onboarding either.
  if (route === 'productivity') return <Productivity />;
  if (route === 'todo') return <TodoPage />;
  if (route === 'money') return MONEY_HIDDEN ? <GoTo route="overview" /> : <Money />;
  // The life plan doesn't depend on study onboarding either.
  if (route === 'overview') return <Overview />;
  if (route === 'year') return <Year />;
  if (route === 'goals') return <Goals />;
  if (route === 'travel') return <Travel />;
  if (route === 'fitness') return <FitnessPage />;
  if (route === 'reviews') return <Reviews />;
  if (route === 'insights') return <Insights />;
  if (route === 'calendar') return <GrowthCalendarPage />;
  if (!state.onboarded) return <Onboarding />;
  switch (route) {
    case 'hld':
      return <SystemDesign />;
    case 'dsa':
    case 'lld':
      return <Workspace key={route} domain={route} />;
    case 'revision':
      return <Revision />;
    case 'sessions':
      return <StudyTime />;
    case 'plan':
      return <WeekPlan />;
    case 'course':
      return <ToCourse />;
    case 'campaign':
      return <Campaign />;
    case 'quests':
      return <Quests />;
    case 'analytics':
      return <Analytics />;
    case 'settings':
      return <Settings />;
    default:
      return <Dashboard />;
  }
}

function HeaderActions({ theme, setTheme }: { theme: string; setTheme: (t: string) => void }) {
  const { user, signOut } = useAppStore();
  const { route } = useUI();
  return (
    <div className="flex items-center gap-1">
      {/* The header backup covers Personal and Time; study data has its own in Settings → Data. */}
      {(route === 'personal' || route === 'time') && <ExportImport />}
      {/* On phones the theme and sign-out live in the More menu (MenuActions), so the page title has room. */}
      <Button variant="ghost" size="icon" className="hidden sm:inline-flex" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}>
        {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
      </Button>
      {user && (
        <>
          {user.photoURL && <img src={user.photoURL} alt={user.displayName ?? 'User'} title={user.displayName ?? user.email ?? undefined} className="hidden h-7 w-7 rounded-full border border-line-strong object-cover sm:block" />}
          <Button variant="ghost" size="icon" className="hidden sm:inline-flex" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={16} />
          </Button>
        </>
      )}
    </div>
  );
}

/** Phone-only items at the bottom of the header's More menu. */
function MenuActions({ theme, setTheme }: { theme: string; setTheme: (t: string) => void }) {
  const { user, signOut } = useAppStore();
  const item = 'flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink-soft hover:bg-surface-2 hover:text-ink';
  return (
    <div className="mt-1 border-t border-line pt-1 sm:hidden">
      <button className={item} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
        {theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />} {theme === 'light' ? 'Dark theme' : 'Light theme'}
      </button>
      {user && (
        <button className={item} onClick={signOut}>
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      )}
    </div>
  );
}

function Root({ theme, setTheme }: { theme: string; setTheme: (t: string) => void }) {
  const { status, loadError } = useStore();
  if (status === 'loading') {
    return (
      <div className="grid min-h-screen place-items-center" role="status" aria-label="Loading">
        <div className="animate-pulseRing">
          <Sigil size={36} />
        </div>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="st-panel max-w-md p-6 text-center">
          <TriangleAlert className="mx-auto text-rose" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-semibold">Your study data couldn’t be loaded</h1>
          <p className="mt-2 text-sm text-ink-muted">{loadError}</p>
          <p className="mt-2 text-xs text-ink-muted">Nothing has been overwritten. Check your connection and try again.</p>
          <Button variant="primary" className="mt-5" onClick={() => location.reload()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <AppShell actions={<HeaderActions theme={theme} setTheme={setTheme} />} menuExtras={<MenuActions theme={theme} setTheme={setTheme} />}>
        <Routes />
      </AppShell>
      <Sheets />
      <Toasts />
      {!LIFE_HIDDEN && <LifeWatcher />}
      <ProdWatcher />
      <SheetMirrorWatcher />
      <MoneySheetWatcher />
    </>
  );
}

/** The signed-in app: Ascend study tracker plus the Personal and Time workspaces. */
export default function StudyApp() {
  const { user, legacyWonDays } = useAppStore();
  const [theme, setTheme] = useLocalStorage('ascend.theme', 'dark');
  const adapter = useMemo(() => new FirestoreAdapter(user.uid), [user.uid]);
  const legacyDays = useMemo(() => new Set(legacyWonDays ?? []), [legacyWonDays]);
  return (
    <div className="app min-h-screen bg-void font-sans text-ink antialiased" data-theme={theme}>
      <AppStoreProvider key={user.uid} adapter={adapter}>
        <UIProvider>
          <LegacyDaysProvider days={legacyDays}>
            <Root theme={theme} setTheme={setTheme} />
          </LegacyDaysProvider>
        </UIProvider>
      </AppStoreProvider>
    </div>
  );
}
