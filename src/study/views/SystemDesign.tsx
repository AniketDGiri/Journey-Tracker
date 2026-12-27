import { useMemo, useState } from 'react';
import { ArrowRight, Award, BookOpenCheck, Crown, ExternalLink, Mic, PencilRuler } from 'lucide-react';
import type { DayKey } from '../domain/types';
import { PLAN_CYCLES, PLAN_FRIDAYS } from '../domain/coursePlan';
import { SD_ROADMAP_URL } from '../domain/sdRoadmap';
import { hiddenTopicIds } from '../domain/tracks';
import { ACHIEVEMENTS, evaluateAchievements } from '../engine/achievements';
import { stageXp, trackView, type StageView } from '../engine/campaign';
import { chapterDone, courseStats } from '../engine/courseStats';
import { questionQueues, questionsOf } from '../engine/questions';
import { dueBucket } from '../engine/revision';
import { fmtMin } from '../engine/studytime';
import { formatDay, startOfMonth } from '../lib/date';
import { cn } from '../lib/cn';
import { useWorkspaceTab } from '../lib/workspaceTab';
import { useStore } from '../store/AppStore';
import { Badge, Bar, Button, Panel, Ring, Segmented } from '../components/ui';
import { QuestionsTab } from '../components/questions';
import { CampaignMap, MilestoneSetup } from './Campaign';
import { CoursePlan } from './CoursePlan';
import { RevisionList } from './Workspace';

/**
 * Study → System Design: one page. The course is the plan (Course), what you have reached is in Milestones, your
 * questions and revisions sit beside it, and the Notion roadmap is only a link, to check for anything left.
 */

/** Your level now and the way to the next one, on every tab. */
function LevelStrip({ onOpen }: { onOpen: () => void }) {
  const { state, today } = useStore();
  const t = trackView(state, 'hld', today);
  const levels = t.stages.filter((s) => s.def.level);
  const reached = levels.filter((s) => s.state === 'cleared');
  const now = reached[reached.length - 1];
  const next = t.next;
  const have = next ? (next.def.level ? next.reached : next.learned) : 1;
  const need = next ? (next.def.level?.lectures ?? next.need) : 1;
  const left = Math.max(0, need - have);
  const unit = next?.def.mocks ? `mock${left === 1 ? '' : 's'} at ${next.def.mocks.min} or more` : `lecture${left === 1 ? '' : 's'}`;
  return (
    <section aria-label="Your level" className="st-panel relative overflow-hidden p-4 sm:p-5">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_220px_at_0%_0%,rgba(59,130,246,0.14),transparent)]" aria-hidden="true" />
      <div className="relative flex flex-wrap items-center gap-x-5 gap-y-3">
        <Ring value={have / need} size={64} stroke={5} tone="arc" label={next ? `${have} of ${need} to ${next.def.name}` : 'Every level reached'}>
          <span className="num text-lg font-semibold">{reached.length}</span>
        </Ring>
        <div className="min-w-0 flex-[1_1_220px]">
          <p className="st-label">Your level</p>
          <h2 className="text-xl font-semibold leading-tight">{now?.def.name ?? 'Getting started'}</h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            {next ? (
              <>
                <span className="num font-semibold text-ink">{left}</span> more {unit} to {next.def.name}
                {state.settings.gamification && <span className="text-violet-soft"> · +{stageXp(next.def, next.def.level ? 1 : 3)} XP</span>}
              </>
            ) : (
              'Every level reached. You’re ready.'
            )}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onOpen}>
          Milestones <ArrowRight size={13} aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}

function Chapters() {
  const { state } = useStore();
  return (
    <Panel title="Chapters">
      <p className="mb-3 text-sm text-ink-muted">What you have learned. Finish all the lectures of a chapter to complete it.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {PLAN_CYCLES.map((c) => {
          const [done, all] = chapterDone(state, c.id);
          const complete = done === all;
          return (
            <li key={c.id} className={cn('rounded-lg border px-3 py-2.5', complete ? 'border-jade/50 bg-jade/[0.07]' : 'border-line')}>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  {complete && <BookOpenCheck size={14} className="shrink-0 text-jade" aria-hidden="true" />}
                  <span className="min-w-0">{c.title}</span>
                </span>
                <span className="num shrink-0 text-xs text-ink-muted">
                  {done}/{all}
                </span>
              </div>
              <Bar value={done / all} tone={complete ? 'jade' : 'arc'} label={`${c.title} lectures`} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Badges() {
  const { state, today, derived } = useStore();
  const list = useMemo(() => {
    const defs = new Map(ACHIEVEMENTS.filter((a) => a.group === 'System Design' && !a.id.startsWith('sd-chapter-')).map((a) => [a.id, a]));
    return evaluateAchievements({ state, today, streak: derived.streak })
      .filter((a) => defs.has(a.id))
      .map((a) => ({ ...a, def: defs.get(a.id)! }))
      .sort((a, b) => Number(b.earned) - Number(a.earned) || b.current / b.target - a.current / a.target);
  }, [state, today, derived.streak]);
  return (
    <Panel title={`Badges · ${list.filter((a) => a.earned).length} earned`}>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((a) => (
          <li key={a.id} className={cn('flex items-center gap-3 rounded-lg border px-3 py-2.5', a.earned ? 'border-arc-soft/40 bg-arc/[0.06]' : 'border-line')}>
            <Award size={18} className={cn('shrink-0', a.earned ? 'text-arc-soft' : 'text-ink-faint')} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm', a.earned ? 'font-medium' : 'text-ink-soft')}>{a.def.name}</p>
              <p className="text-xs text-ink-muted">{a.def.description}</p>
              {!a.earned && a.target > 1 && <Bar value={a.current / a.target} tone="muted" className="mt-1.5" label={`${a.def.name} progress`} />}
            </div>
            {a.earned ? (
              <Badge tone="arc">{formatDay(state.achievements[a.id] ?? today, today)}</Badge>
            ) : (
              a.target > 1 && (
                <span className="num text-xs text-ink-muted">
                  {a.current}/{a.target}
                </span>
              )
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** What was reached, newest first, with this month's totals. */
function Achieved({ stages }: { stages: StageView[] }) {
  const { state, today } = useStore();
  const c = courseStats(state);
  const month = startOfMonth(today);
  const since = (d: DayKey) => d >= month;
  const events = useMemo(() => {
    const scores = state.coursePlan?.scores ?? {};
    return [
      ...c.lectures.map((l) => ({ on: l.on, key: l.line.id, icon: BookOpenCheck, text: `Finished ${l.line.title}`, tone: 'text-jade' })),
      ...PLAN_FRIDAYS.flatMap((f) => (scores[f.id] ? [{ on: scores[f.id].date, key: f.id, icon: PencilRuler, text: `Designed ${f.title}, scored ${scores[f.id].score} of 5`, tone: 'text-arc-soft' }] : [])),
      ...c.mocks.map((m) => ({ on: m.date, key: m.title, icon: Mic, text: `${m.title}, scored ${m.score} of 5`, tone: 'text-violet-soft' })),
      ...stages.flatMap((s) => (s.clearedOn ? [{ on: s.clearedOn, key: s.def.id, icon: Crown, text: `Reached ${s.def.name}`, tone: 'text-ember-soft' }] : [])),
    ]
      .sort((a, b) => b.on.localeCompare(a.on))
      .slice(0, 12);
  }, [state.coursePlan, c, stages]);
  const lectures = c.lectures.filter((l) => since(l.on)).length;
  const days = [...c.days].filter(since).length;
  return (
    <Panel title="What you’ve achieved">
      <p className="mb-3 text-sm text-ink-soft">
        This month: <span className="num font-semibold text-ink">{lectures}</span> lecture{lectures === 1 ? '' : 's'} finished, <span className="num font-semibold text-ink">{days}</span> study day{days === 1 ? '' : 's'}. In all:{' '}
        <span className="num font-semibold text-ink">{fmtMin(c.minutes.watch)}</span> watched and <span className="num font-semibold text-ink">{fmtMin(c.minutes.notes)}</span> of notes.
      </p>
      {events.length ? (
        <ol className="flex flex-col divide-y divide-line/60">
          {events.map((e) => (
            <li key={e.key} className="flex items-center gap-3 py-2 text-sm">
              <e.icon size={15} className={cn('shrink-0', e.tone)} aria-hidden="true" />
              <span className="min-w-0 flex-1">{e.text}</span>
              <span className="shrink-0 text-xs text-ink-muted">{formatDay(e.on, today)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-ink-muted">Your finished lectures, designs, mocks and levels are listed here.</p>
      )}
    </Panel>
  );
}

function Milestones() {
  const { state, today } = useStore();
  const t = useMemo(() => trackView(state, 'hld', today), [state, today]);
  return (
    <div className="flex flex-col gap-4">
      <MilestoneSetup />
      <Panel title="Levels">
        <CampaignMap t={t} today={today} />
      </Panel>
      <Chapters />
      <Badges />
      <Achieved stages={t.stages} />
    </div>
  );
}

export function SystemDesign() {
  const { state, today } = useStore();
  const [tab, setTab] = useWorkspaceTab('hld', 'course');
  /** The lecture a new question came up in. */
  const [asking, setAsking] = useState<string>();
  const topics = useMemo(() => {
    const hidden = hiddenTopicIds(state);
    return state.topics.filter((t) => t.domain === 'hld' && !hidden.has(t.id));
  }, [state]);
  const qq = questionQueues(state, today, 'hld');
  const due = state.items.filter((i) => i.domain === 'hld' && ['overdue', 'today'].includes(dueBucket(i, today))).length + qq.overdue.length + qq.today.length;
  const openQuestions = questionsOf(state, 'hld').filter((x) => !x.answeredAt).length;
  const go = (t: typeof tab) => {
    setAsking(undefined);
    setTab(t);
  };
  return (
    <div className="flex flex-col gap-4">
      {tab !== 'milestones' && <LevelStrip onOpen={() => go('milestones')} />}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="-mx-1 max-w-full overflow-x-auto px-1">
        <Segmented
          label="System Design"
          value={tab}
          onChange={go}
          options={[
            { value: 'course', label: 'Course' },
            { value: 'milestones', label: 'Milestones' },
            { value: 'questions', label: `Questions${openQuestions ? ` · ${openQuestions}` : ''}` },
            { value: 'revision', label: `Revision${due ? ` · ${due}` : ''}` },
          ]}
        />
        </div>
        <a className="inline-flex min-h-8 items-center gap-1.5 text-sm text-violet-soft hover:underline" href={SD_ROADMAP_URL} target="_blank" rel="noreferrer">
          Notion roadmap <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
      {tab === 'course' && (
        <CoursePlan
          onAsk={(lecture) => {
            setAsking(`Lecture: ${lecture}`);
            setTab('questions');
          }}
        />
      )}
      {tab === 'milestones' && <Milestones />}
      {tab === 'questions' && <QuestionsTab key={asking} domain="hld" topics={topics} compose={asking} />}
      {tab === 'revision' && <RevisionList domain="hld" />}
    </div>
  );
}
