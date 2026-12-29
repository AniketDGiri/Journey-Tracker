import type { PracticeItem } from '../domain/types';
import { askedOf, type CompanyAsk } from '../domain/companies';
import { cn } from '../lib/cn';

/** A company in its own colour: filled when it asked in the last 6 months, outlined when longer ago. */
export function CompanyChip({ ask }: { ask: CompanyAsk }) {
  const { company, frequency, recent } = ask;
  const mix = (pct: number, base: string) => `color-mix(in srgb, ${company.color} ${pct}%, ${base})`;
  return (
    <span
      className="inline-block whitespace-nowrap rounded border px-1.5 py-px text-[10px] font-medium leading-4"
      style={{ color: mix(60, 'rgb(var(--c-ink))'), borderColor: mix(45, 'transparent'), background: recent ? mix(20, 'transparent') : undefined }}
      title={`${company.name}: ${frequency}% as often as its most asked problem${recent ? ', asked in the last 6 months' : ', not in the last 6 months'}`}
    >
      {company.name}
    </span>
  );
}

/** Who asks this problem. `max` limits the names, the rest become "+N"; `first` puts a company up front. */
export function CompanyChips({ item, max = Infinity, first, className }: { item: PracticeItem; max?: number; first?: string; className?: string }) {
  const asked = askedOf(item);
  if (!asked) return null;
  const at = first ? asked.companies.findIndex((c) => c.company.key === first) : -1;
  const list = at > 0 ? [asked.companies[at], ...asked.companies.filter((_, i) => i !== at)] : asked.companies;
  const shown = list.slice(0, max);
  const more = asked.total - shown.length;
  return (
    <span className={cn('flex flex-wrap items-center gap-1', className)}>
      {shown.map((c) => (
        <CompanyChip key={c.company.key} ask={c} />
      ))}
      {more > 0 && (
        <span className="num text-[10px] text-ink-muted" title={list.slice(shown.length).map((c) => c.company.name).join(', ') || undefined}>
          {shown.length ? `+${more}` : `${more} smaller compan${more === 1 ? 'y' : 'ies'}`}
        </span>
      )}
    </span>
  );
}
