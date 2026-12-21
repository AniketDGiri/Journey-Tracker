import { useState, type FormEvent } from 'react';
import { AlertTriangle, CalendarDays, Check, ChevronDown, MapPin, Pencil, Plane, Plus, Trash2, Users, X } from 'lucide-react';
import { useStore } from '../store/AppStore';
import { TRIP_TASK_KINDS, type Trip, type TripTask, type TripTaskKind } from '../domain/lifePlan';
import { rupees } from '../domain/money';
import { TRIP_STATUS, addItinerary, addTrip, addTripTask, deleteItinerary, deleteTrip, deleteTripTask, setTripCancelled, setTripTaskDone, tripsOf, updateTrip, updateTripTask, type TripInput, type TripView } from '../engine/trips';
import { addDays, daysBetween, formatDay, monthYear, parseDayKey } from '../lib/date';
import { cn } from '../lib/cn';
import { Bar, Button, Empty, Field, Modal, Panel } from '../components/ui';

/** Plan → Travel: each trip as a project, planned well before it starts. */

const longDay = (d: string) => parseDayKey(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Travel() {
  const { state, today } = useStore();
  const trips = tripsOf(state, today);
  const upcoming = trips.filter((v) => v.status !== 'done' && v.status !== 'cancelled');
  const past = trips.filter((v) => v.status === 'done' || v.status === 'cancelled').reverse();
  const [selected, setSelected] = useState<string | undefined>(() => upcoming[0]?.trip.id);
  const [editing, setEditing] = useState<{ trip?: Trip } | null>(null);
  const [showPast, setShowPast] = useState(false);
  const sel = trips.find((v) => v.trip.id === selected);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-xs tracking-[0.18em] text-arc-soft">[ TRAVEL ]</p>
          <h1 className="mt-1 text-2xl font-semibold">Trips</h1>
          <p className="mt-0.5 text-sm text-ink-muted">Each trip is a small project: decide early, book on time, know what it costs.</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => setEditing({})}>
          <Plus size={14} aria-hidden="true" /> New trip
        </Button>
      </div>

      {trips.length === 0 ? (
        <Panel>
          <Empty icon={<Plane size={22} />} title="No trips planned yet">
            Add the trips you want this year, even if they’re months away. Each gets a preparation timeline counted back from the day you leave, so bookings happen early instead of at the last minute.
            <div className="mt-3">
              <Button size="sm" variant="primary" onClick={() => setEditing({})}>
                <Plus size={14} aria-hidden="true" /> Plan a trip
              </Button>
            </div>
          </Empty>
        </Panel>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-3 lg:col-span-4">
            {upcoming.length === 0 && <p className="st-panel p-4 text-sm text-ink-muted">No upcoming trips. Plan the next one!</p>}
            {upcoming.map((v) => (
              <TripCard key={v.trip.id} v={v} active={selected === v.trip.id} onOpen={() => setSelected(v.trip.id)} />
            ))}
            {past.length > 0 && (
              <div>
                <button type="button" onClick={() => setShowPast(!showPast)} className="flex items-center gap-1.5 px-1 text-xs text-ink-muted hover:text-ink">
                  <ChevronDown size={13} className={cn('transition-transform', !showPast && '-rotate-90')} aria-hidden="true" /> Past and cancelled ({past.length})
                </button>
                {showPast && (
                  <div className="mt-2 flex flex-col gap-3">
                    {past.map((v) => (
                      <TripCard key={v.trip.id} v={v} active={selected === v.trip.id} onOpen={() => setSelected(v.trip.id)} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="lg:col-span-8">
            {sel ? <TripDetail v={sel} onEdit={() => setEditing({ trip: sel.trip })} onDeleted={() => setSelected(undefined)} /> : <Panel title="Trip"><p className="text-sm text-ink-muted">Pick a trip to see its preparation timeline, budget and itinerary.</p></Panel>}
          </div>
        </div>
      )}

      <TripEditor open={!!editing} trip={editing?.trip} onClose={() => setEditing(null)} onSaved={(id) => setSelected(id)} />
    </div>
  );
}

function StatusPill({ v }: { v: TripView }) {
  const s = TRIP_STATUS[v.status];
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface-2 px-2 text-[11px] font-medium', s.text)}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.hex }} aria-hidden="true" />
      {s.label}
    </span>
  );
}

function TripCard({ v, active, onOpen }: { v: TripView; active: boolean; onOpen: () => void }) {
  const { trip } = v;
  const total = trip.tasks.length;
  return (
    <button type="button" onClick={onOpen} className={cn('st-panel flex flex-col gap-2 p-3.5 text-left transition-colors', active ? 'ring-1 ring-violet/60' : 'hover:border-violet/40')}>
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate font-medium', v.status === 'cancelled' && 'text-ink-muted line-through')}>{trip.name}</span>
          <span className="flex items-center gap-1 truncate text-xs text-ink-muted">
            {trip.destination && (
              <>
                <MapPin size={11} aria-hidden="true" /> {trip.destination} ·{' '}
              </>
            )}
            {formatDay(trip.start)} – {formatDay(trip.end)}
          </span>
        </span>
        <StatusPill v={v} />
      </span>
      {total > 0 && (
        <span className="flex items-center gap-2">
          <Bar value={v.tasksDone / total} tone={v.behind ? 'ember' : 'jade'} label={`${v.tasksDone} of ${total} preparation tasks done`} />
          <span className="num shrink-0 text-[11px] text-ink-muted">
            {v.tasksDone}/{total}
          </span>
        </span>
      )}
      <span className="flex flex-wrap gap-x-3 text-[11px] text-ink-muted">
        {v.daysToGo > 0 && <span>In {v.daysToGo} days</span>}
        {trip.budget > 0 && (
          <span>
            {rupees(v.spent)} of {rupees(trip.budget)}
          </span>
        )}
        {v.behind && <span className="text-ember-soft">{v.overdue.length} overdue</span>}
      </span>
    </button>
  );
}

function TripDetail({ v, onEdit, onDeleted }: { v: TripView; onEdit: () => void; onDeleted: () => void }) {
  const { act, today } = useStore();
  const { trip } = v;
  const total = trip.tasks.length;
  const over = trip.budget > 0 && v.spent > trip.budget;
  // Grouped by month, like a preparation timeline.
  const byMonth = new Map<string, TripTask[]>();
  for (const t of [...trip.tasks].sort((a, b) => a.due.localeCompare(b.due))) byMonth.set(t.due.slice(0, 7), [...(byMonth.get(t.due.slice(0, 7)) ?? []), t]);
  const travelMonth = trip.start.slice(0, 7);
  if (!byMonth.has(travelMonth)) byMonth.set(travelMonth, []);
  const months = [...byMonth.keys()].sort();
  const lateStart = v.status !== 'done' && v.status !== 'cancelled' && v.tasksDone === 0 && v.daysToGo <= 90 && v.daysToGo > 0;

  return (
    <div className="flex flex-col gap-5">
      <section className="st-panel flex flex-col gap-4 p-4 sm:p-5" aria-label={trip.name}>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className={cn('text-lg font-semibold', trip.cancelled && 'text-ink-muted line-through')}>{trip.name}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
              {trip.destination && (
                <span className="flex items-center gap-1">
                  <MapPin size={13} aria-hidden="true" /> {trip.destination}
                </span>
              )}
              <span className="flex items-center gap-1">
                <CalendarDays size={13} aria-hidden="true" /> {longDay(trip.start)} – {longDay(trip.end)}
              </span>
              <span className="flex items-center gap-1">
                <Users size={13} aria-hidden="true" /> {trip.travellers}
              </span>
            </p>
          </div>
          <StatusPill v={v} />
          <Button size="sm" variant="secondary" onClick={onEdit}>
            Edit
          </Button>
        </div>

        {lateStart && (
          <p className="flex items-start gap-2 rounded-lg border border-ember/40 bg-ember/[0.07] px-3 py-2 text-sm text-ember-soft">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {v.daysToGo} days to go and nothing is done yet. Book travel and stays this week.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Figure label="Preparation" value={total ? `${v.tasksDone} / ${total}` : '—'} sub={v.behind ? `${v.overdue.length} overdue` : v.next ? `Next: ${v.next.title}` : total ? 'All done' : 'Add tasks below'} tone={v.behind ? 'text-ember-soft' : 'text-jade'} />
          <Figure label="Budget" value={trip.budget ? rupees(trip.budget) : 'Not set'} sub={trip.budget && trip.travellers > 1 ? `${rupees(Math.round(trip.budget / trip.travellers))} per person` : undefined} />
          <Figure label="Spent so far" value={rupees(v.spent)} sub={trip.budget ? (over ? `${rupees(v.spent - trip.budget)} over` : `${rupees(trip.budget - v.spent)} left`) : 'Bookings + travel spending in Money'} tone={over ? 'text-rose' : undefined} />
        </div>
        {trip.budget > 0 && <Bar value={v.spent / trip.budget} tone={over ? 'ember' : 'arc'} label={`${rupees(v.spent)} of ${rupees(trip.budget)} spent`} />}
        {v.startedDaysBefore !== undefined && <p className="text-xs text-ink-muted">Preparation started {v.startedDaysBefore} days before departure.</p>}
        {trip.notes && <p className="whitespace-pre-line text-sm text-ink-soft">{trip.notes}</p>}
      </section>

      <Panel title="Preparation timeline">
        <ol className="flex flex-col">
          {months.map((m) => (
            <li key={m} className="grid grid-cols-[88px_1fr] gap-3 border-t border-line/60 py-2.5 first:border-t-0">
              <span className={cn('pt-0.5 text-xs font-medium', m === travelMonth ? 'text-violet-soft' : 'text-ink-soft')}>
                {monthYear(`${m}-01`)}
                {m === travelMonth && <span className="block text-[10px] font-normal text-violet-soft">Travel ✈</span>}
              </span>
              <ul className="flex flex-col gap-1.5">
                {(byMonth.get(m) ?? []).map((t) => (
                  <TaskRow key={t.id} trip={trip} t={t} />
                ))}
                {(byMonth.get(m) ?? []).length === 0 && <li className="text-xs text-ink-faint">{m === travelMonth ? `Travel ${formatDay(trip.start)} – ${formatDay(trip.end)}` : 'Nothing planned'}</li>}
              </ul>
            </li>
          ))}
        </ol>
        <AddTask trip={trip} />
      </Panel>

      <Itinerary trip={trip} />

      <div className="flex flex-wrap gap-2">
        {v.status !== 'done' && (
          <Button size="sm" variant="ghost" onClick={() => act((s, c) => setTripCancelled(s, trip.id, !trip.cancelled, c), { success: trip.cancelled ? 'Trip restored' : 'Trip cancelled' })}>
            {trip.cancelled ? 'Restore trip' : 'Cancel trip'}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-rose hover:bg-rose/10"
          onClick={() => {
            if (!window.confirm(`Delete “${trip.name}” with its ${trip.tasks.length} tasks and itinerary? This can’t be undone.`)) return;
            if (act((s) => deleteTrip(s, trip.id), { success: 'Trip deleted' })) onDeleted();
          }}
        >
          <Trash2 size={14} aria-hidden="true" /> Delete trip
        </Button>
      </div>
      <p className="text-[11px] text-ink-faint">Today: {formatDay(today)}. Spent so far adds the cost of done bookings and any “Travel &amp; trips” expenses in Money dated during the trip.</p>
    </div>
  );
}

function Figure({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2/40 p-3">
      <p className="st-label">{label}</p>
      <p className={cn('num mt-1 text-lg font-semibold', tone)}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-[11px] text-ink-muted" title={sub}>{sub}</p>}
    </div>
  );
}

function TaskRow({ trip, t }: { trip: Trip; t: TripTask }) {
  const { act, today } = useStore();
  const [editing, setEditing] = useState(false);
  if (editing) return <TaskForm trip={trip} t={t} onDone={() => setEditing(false)} />;
  const late = !t.doneAt && t.due < today;
  return (
    <li className="group flex items-start gap-2 text-sm">
      <button
        type="button"
        role="checkbox"
        aria-checked={!!t.doneAt}
        aria-label={t.doneAt ? `${t.title}: not done` : `${t.title}: done`}
        onClick={() => act((s, c) => setTripTaskDone(s, trip.id, t.id, !t.doneAt, c), { silent: true })}
        className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-[1.5px]', t.doneAt ? 'border-jade bg-jade/80 text-white' : late ? 'border-rose/70' : 'border-line-strong hover:border-violet-soft')}
      >
        {t.doneAt && <Check size={12} strokeWidth={3} />}
      </button>
      <span className="min-w-0 flex-1">
        <span className={cn('block', t.doneAt && 'text-ink-muted line-through')}>{t.title}</span>
        <span className="flex flex-wrap gap-x-2 text-[11px] text-ink-muted">
          <span className={cn(late && 'text-rose')}>{t.doneAt ? `Done ${formatDay(t.doneAt, today).toLowerCase()}` : `By ${formatDay(t.due, today).toLowerCase()}${late ? ' · overdue' : ''}`}</span>
          <span>{TRIP_TASK_KINDS.find((k) => k.id === t.kind)?.label}</span>
          {t.cost ? <span>{rupees(t.cost)}</span> : null}
          {t.ref && <span className="truncate">Ref {t.ref}</span>}
        </span>
      </span>
      <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${t.title}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink">
        <Pencil size={13} aria-hidden="true" />
      </button>
      <button type="button" onClick={() => act((s, c) => deleteTripTask(s, trip.id, t.id, c), { success: 'Task removed' })} aria-label={`Delete ${t.title}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-rose/10 hover:text-rose">
        <Trash2 size={13} aria-hidden="true" />
      </button>
    </li>
  );
}

function AddTask({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="mt-3">
      <TaskForm trip={trip} onDone={() => setOpen(false)} keepOpen />
    </div>
  ) : (
    <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen(true)}>
      <Plus size={14} aria-hidden="true" /> Add a task or booking
    </Button>
  );
}

function TaskForm({ trip, t, onDone, keepOpen }: { trip: Trip; t?: TripTask; onDone: () => void; keepOpen?: boolean }) {
  const { act, today } = useStore();
  const [f, setF] = useState({ title: t?.title ?? '', due: t?.due ?? (today < trip.start ? today : trip.start), kind: (t?.kind ?? 'booking') as TripTaskKind, cost: t?.cost ? String(t.cost) : '', ref: t?.ref ?? '' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { title: f.title, due: f.due, kind: f.kind, cost: f.cost.trim() ? Number(f.cost.replace(/[₹,\s]/g, '')) : undefined, ref: f.ref };
    const ok = act((s, c) => (t ? updateTripTask(s, trip.id, t.id, input, c) : addTripTask(s, trip.id, input, c)), { success: t ? 'Saved' : 'Added to the timeline' });
    if (!ok) return;
    if (keepOpen) setF({ ...f, title: '', cost: '', ref: '' });
    else onDone();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg border border-violet/40 bg-violet/[0.04] p-2.5">
      <div className="flex flex-wrap gap-2">
        <input className="st-input h-9 min-w-0 flex-[1_1_220px]" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Book hotel in Kyoto" aria-label="Task" autoFocus />
        <input type="date" className="st-input num h-9 w-40" value={f.due} onChange={(e) => e.target.value && setF({ ...f, due: e.target.value })} aria-label="Due" />
        <select className="st-input h-9 w-32" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as TripTaskKind })} aria-label="Kind">
          {TRIP_TASK_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className="st-input num h-9 w-36" inputMode="numeric" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="Cost ₹ (optional)" aria-label="Cost" />
        <input className="st-input h-9 min-w-0 flex-1" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="Booking ref, PNR or link (optional)" aria-label="Reference" />
        <Button size="sm" variant="ghost" onClick={onDone}>
          {keepOpen ? 'Done' : 'Cancel'}
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={!f.title.trim()}>
          {t ? 'Save' : 'Add'}
        </Button>
      </div>
    </form>
  );
}

function Itinerary({ trip }: { trip: Trip }) {
  const { act } = useStore();
  const days = daysBetween(trip.start, trip.end).slice(0, 60);
  const [day, setDay] = useState(trip.start);
  const [text, setText] = useState('');
  return (
    <Panel title="Itinerary">
      <ol className="flex flex-col">
        {days.map((d, i) => {
          const items = trip.itinerary.filter((x) => x.day === d);
          return (
            <li key={d} className="grid grid-cols-[88px_1fr] gap-3 border-t border-line/60 py-2 first:border-t-0">
              <span className="text-xs text-ink-soft">
                Day {i + 1}
                <span className="block text-[11px] text-ink-muted">{formatDay(d)}</span>
              </span>
              <ul className="flex flex-col gap-1 text-sm">
                {items.length === 0 && <li className="text-xs text-ink-faint">—</li>}
                {items.map((x) => (
                  <li key={x.id} className="group flex items-start gap-2">
                    <span className="min-w-0 flex-1">{x.text}</span>
                    <button type="button" onClick={() => act((s, c) => deleteItinerary(s, trip.id, x.id, c), { silent: true })} aria-label={`Remove ${x.text}`} className="text-ink-faint opacity-0 hover:text-rose group-hover:opacity-100 focus:opacity-100">
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <form
        className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (act((s, c) => addItinerary(s, trip.id, day, text, c), { silent: true })) setText('');
        }}
      >
        <select className="st-input h-9 w-40" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day">
          {days.map((d, i) => (
            <option key={d} value={d}>
              Day {i + 1} · {formatDay(d)}
            </option>
          ))}
        </select>
        <input className="st-input h-9 min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Fushimi Inari early morning, Nishiki market lunch" aria-label="Plan for the day" />
        <Button size="sm" variant="secondary" type="submit" disabled={!text.trim()}>
          <Plus size={14} aria-hidden="true" /> Add
        </Button>
      </form>
    </Panel>
  );
}

function TripEditor({ open, trip, onClose, onSaved }: { open: boolean; trip?: Trip; onClose: () => void; onSaved: (id: string) => void }) {
  const { act, today } = useStore();
  const blank = (): TripInput & { budgetText: string; timeline: boolean } => ({ name: '', destination: '', start: addDays(today, 120), end: addDays(today, 126), travellers: 2, budget: 0, budgetText: '', notes: '', timeline: true });
  const fromTrip = (t: Trip) => ({ name: t.name, destination: t.destination, start: t.start, end: t.end, travellers: t.travellers, budget: t.budget, budgetText: t.budget ? String(t.budget) : '', notes: t.notes, timeline: false });
  const [f, setF] = useState(() => (trip ? fromTrip(trip) : blank()));
  const [key, setKey] = useState(trip?.id ?? 'new');
  if ((trip?.id ?? 'new') !== key) {
    setKey(trip?.id ?? 'new');
    setF(trip ? fromTrip(trip) : blank());
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input: TripInput = { name: f.name, destination: f.destination, start: f.start, end: f.end, travellers: f.travellers, budget: f.budgetText.trim() ? Number(f.budgetText.replace(/[₹,\s]/g, '')) : 0, notes: f.notes };
    let id = trip?.id ?? '';
    const ok = act(
      (s, c) => {
        if (trip) return updateTrip(s, trip.id, input, c);
        const r = addTrip(s, input, c, f.timeline);
        id = r.id;
        return r.state;
      },
      { success: trip ? 'Trip saved' : `Trip added · ${f.name.trim()}` },
    );
    if (ok) {
      onClose();
      if (!trip) setF(blank());
      onSaved(id);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={trip ? 'Edit trip' : 'New trip'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="trip-form" disabled={!f.name.trim()}>
            {trip ? 'Save' : 'Add trip'}
          </Button>
        </>
      }
    >
      <form id="trip-form" onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Trip" htmlFor="t-name">
            <input id="t-name" className="st-input w-full" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Japan in November" />
          </Field>
          <Field label="Destination" htmlFor="t-dest">
            <input id="t-dest" className="st-input w-full" value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} placeholder="Undecided is fine" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Leave" htmlFor="t-start">
            <input id="t-start" type="date" className="st-input num w-full" value={f.start} onChange={(e) => e.target.value && setF({ ...f, start: e.target.value, end: f.end < e.target.value ? e.target.value : f.end })} />
          </Field>
          <Field label="Back" htmlFor="t-end">
            <input id="t-end" type="date" className="st-input num w-full" value={f.end} min={f.start} onChange={(e) => e.target.value && setF({ ...f, end: e.target.value })} />
          </Field>
          <Field label="Travellers" htmlFor="t-trav">
            <input id="t-trav" type="number" min={1} className="st-input num w-full" value={f.travellers} onChange={(e) => setF({ ...f, travellers: Number(e.target.value) || 1 })} />
          </Field>
          <Field label="Budget ₹" htmlFor="t-budget">
            <input id="t-budget" className="st-input num w-full" inputMode="numeric" value={f.budgetText} onChange={(e) => setF({ ...f, budgetText: e.target.value })} placeholder="Total" />
          </Field>
        </div>
        <Field label="Notes" htmlFor="t-notes">
          <textarea id="t-notes" className="st-input min-h-[64px] w-full resize-y py-2" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Who’s coming, must-sees, constraints" />
        </Field>
        {!trip && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={f.timeline} onChange={(e) => setF({ ...f, timeline: e.target.checked })} />
            <span>
              Add a preparation timeline
              <span className="block text-xs text-ink-muted">Research 4 months before, book travel and stays 2 months before, documents and itinerary a month before, pack 2 days before. Edit any of it.</span>
            </span>
          </label>
        )}
      </form>
    </Modal>
  );
}
