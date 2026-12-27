import { useState } from 'react';
import { BookOpen, Check, ChevronDown, ExternalLink } from 'lucide-react';
import { PRIMER_OPTIONAL, PRIMER_READS, PRIMER_SKIP, PRIMER_URL, learnMinutes, readBelongsTo, type PrimerPart, type PrimerRead } from '../domain/primer';
import { primerOf, setRead } from '../engine/primer';
import { fmtMin } from '../engine/studytime';
import { cn } from '../lib/cn';
import { useStore } from '../store/AppStore';
import { Badge, Panel } from './ui';

/** Reading from the System Design Primer, shown with the lecture or design it helps (domain/primer). */

function ReadRow({ r, where }: { r: PrimerRead; where?: boolean }) {
  const { state, act } = useStore();
  const done = !!primerOf(state).read[r.id];
  return (
    <li className="flex items-start gap-2 py-1.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark “${r.title}” as not read` : `Mark “${r.title}” as read`}
        onClick={() => act((s, ctx) => setRead(s, r.id, !done, ctx), { success: done ? 'Taken back' : 'Read' })}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-soft"
      >
        <span className={cn('grid h-5 w-5 place-items-center rounded-md border transition-colors', done ? 'border-jade bg-jade text-black' : 'border-line-strong bg-surface-2 hover:border-violet')}>
          {done && <Check size={13} strokeWidth={3} aria-hidden="true" />}
        </span>
      </button>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-sm">
          <a href={r.url} target="_blank" rel="noreferrer" className={cn('hover:underline', done ? 'text-ink-soft' : 'text-violet-soft')}>
            {r.title} <ExternalLink size={11} className="inline" aria-hidden="true" />
          </a>
          <span className="num text-xs text-ink-muted"> · {r.minutes} min</span>
        </p>
        {where && <p className="text-xs text-ink-muted">{readBelongsTo(r)}</p>}
        {!where && <p className="text-xs text-ink-soft">{r.take}</p>}
        {!where && r.note && (
          <p className="text-xs text-ink-muted">
            <span className="font-medium text-ember-soft">Watch out:</span> {r.note}
          </p>
        )}
      </div>
    </li>
  );
}

/** The readings of one lecture or design. Closed to one line unless `open`. */
export function PrimerReads({ reads, title, open: startOpen = false, counted }: { reads: PrimerRead[]; title: string; open?: boolean; counted?: boolean }) {
  const { state } = useStore();
  const [open, setOpen] = useState(startOpen);
  if (!reads.length) return null;
  const read = primerOf(state).read;
  const n = reads.filter((r) => read[r.id]).length;
  const min = reads.reduce((t, r) => t + r.minutes, 0);
  return (
    <div className="w-full">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-8 items-center gap-1.5 text-left text-xs text-ink-soft hover:text-violet-soft">
        <BookOpen size={13} className="shrink-0" aria-hidden="true" />
        <span>
          {title} · <span className="num">{min}</span> min{counted && ` to read, about ${fmtMin(learnMinutes(min))} with notes and practice`}{n > 0 && (n === reads.length ? ' · read' : ` · ${n} read`)}
        </span>
        <ChevronDown size={13} className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <ul>
          {reads.map((r) => (
            <ReadRow key={r.id} r={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Parts({ title, parts }: { title: string; parts: PrimerPart[] }) {
  return (
    <section>
      <h3 className="st-label mb-1">{title}</h3>
      <ul className="divide-y divide-line/60">
        {parts.map((p) => (
          <li key={p.title} className="py-2">
            <p className="text-sm">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer" className="text-violet-soft hover:underline">
                  {p.title} <ExternalLink size={11} className="inline" aria-hidden="true" />
                </a>
              ) : (
                p.title
              )}
            </p>
            <p className="text-xs text-ink-muted">{p.why}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The whole primer, sorted into what to read, what is optional and what to skip. Closed until opened. */
export function PrimerPanel() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const read = primerOf(state).read;
  const n = PRIMER_READS.filter((r) => read[r.id]).length;
  return (
    <Panel title="System Design Primer">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 w-full items-center gap-2 text-left hover:text-violet-soft">
        <ChevronDown size={15} className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">What to read, and what to skip</span>
          <span className="block text-xs text-ink-muted">Each part comes up with the lecture or design it helps. A lecture’s sessions include time to understand it, take notes and try it yourself.</span>
        </span>
        {n > 0 && <Badge tone="jade">{n} read</Badge>}
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-4 sm:pl-6">
          <section>
            <h3 className="st-label mb-1">Read</h3>
            <ul className="divide-y divide-line/60">
              {PRIMER_READS.map((r) => (
                <ReadRow key={r.id} r={r} where />
              ))}
            </ul>
          </section>
          <Parts title="Optional" parts={PRIMER_OPTIONAL} />
          <Parts title="Skip" parts={PRIMER_SKIP} />
          <a href={PRIMER_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-violet-soft hover:underline">
            Open the primer on GitHub <ExternalLink size={11} aria-hidden="true" />
          </a>
        </div>
      )}
    </Panel>
  );
}
