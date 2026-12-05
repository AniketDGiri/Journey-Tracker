import { useState } from 'react';
import type { DayKey } from '../../domain/types';
import type { TodoArea } from '../../domain/todos';
import { useStore } from '../../store/AppStore';
import { useUI } from '../../store/ui';
import { addTodo } from '../../engine/todos';
import { addDays, formatDay, shortWeekday } from '../../lib/date';
import { Button, Modal } from '../ui';

/**
 * Quick capture (T, or the + To-do button on any page): write a to-do down in seconds, without
 * leaving what you are doing. Ad-hoc is on by default when it is for today.
 */
export function CaptureSheet() {
  const { act, today } = useStore();
  const { close } = useUI();
  const [title, setTitle] = useState('');
  const [area, setArea] = useState<TodoArea>('work');
  const [when, setWhen] = useState<DayKey | ''>(today);
  const [adhoc, setAdhoc] = useState(true);
  const [more, setMore] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const save = (keepOpen: boolean) => {
    const ok = act((s, c) => addTodo(s, { title, area, date: when || undefined, adhoc: adhoc && !!when }, c), {
      success: when ? `Added to ${formatDay(when, today).toLowerCase()}’s plan` : 'Added to your to-do list',
    });
    if (!ok) return;
    setTitle('');
    if (!keepOpen) close();
  };
  return (
    <Modal
      open
      onClose={close}
      title="Quick capture"
      footer={
        <>
          <Button variant="ghost" onClick={() => save(true)} disabled={!title.trim()}>
            Add another
          </Button>
          <Button variant="primary" onClick={() => save(false)} disabled={!title.trim()}>
            Add
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        <input autoFocus className="st-input h-10" placeholder="What came up?" aria-label="To-do" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Personal or Work" className="flex rounded-lg border border-line-strong p-0.5 text-xs">
            {(['work', 'personal'] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={area === a}
                onClick={() => setArea(a)}
                className={area === a ? 'rounded-md bg-surface-3 px-3 py-1.5 text-ink' : 'px-3 py-1.5 text-ink-muted hover:text-ink'}
              >
                {a === 'work' ? 'Work' : 'Personal'}
              </button>
            ))}
          </div>
          {more ? (
            <input type="date" min={today} aria-label="Date" className="st-input num h-9 w-[150px] px-2 text-xs" value={when} onChange={(e) => setWhen(e.target.value)} />
          ) : (
            <select
              aria-label="When"
              className="st-input h-9 w-[140px] px-2 text-xs"
              value={when}
              onChange={(e) => {
                if (e.target.value === 'pick') setMore(true);
                else {
                  setWhen(e.target.value);
                  if (e.target.value !== today) setAdhoc(false);
                }
              }}
            >
              <option value="">No date</option>
              {days.map((d) => (
                <option key={d} value={d}>
                  {d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : `${shortWeekday(d)} ${formatDay(d)}`}
                </option>
              ))}
              <option value="pick">Pick a date…</option>
            </select>
          )}
          <label className="flex items-center gap-1.5 text-xs text-ink-soft" title="It came up unplanned (an interruption)">
            <input type="checkbox" className="h-3.5 w-3.5 accent-violet" checked={adhoc && !!when} disabled={!when} onChange={(e) => setAdhoc(e.target.checked)} />
            Ad-hoc (came up today)
          </label>
        </div>
        <p className="text-[11px] text-ink-muted">Press T on any page to open this. Enter adds it.</p>
      </form>
    </Modal>
  );
}
