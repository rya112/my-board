import { addDays, shortDay, type Task } from '@my-board/core';
import type { TodayCalendar } from './calendar.ts';

/** "ontem", "amanhã", "ter 08/12"… Only for dates other than today. */
export function dateLabel(due: string, day: string): string {
  if (due === addDays(day, -1)) return 'ontem';
  return due === addDays(day, 1) ? 'amanhã' : shortDay(due);
}

export function TaskSection({
  title,
  tasks,
  day,
  collapsed = false,
}: {
  title: string;
  tasks: readonly Task[];
  day: string;
  /** Starts closed, with the count in the title (upcoming and undated). */
  collapsed?: boolean;
}) {
  if (tasks.length === 0) return null;
  const list = (
    <ul>
      {tasks.map((t) => (
        <li key={t.id} class="row">
          <span class="title">
            {t.title}
            {t.due !== null && t.due !== day && <span class={t.due < day ? 'date overdue' : 'date'}> · {dateLabel(t.due, day)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
  if (!collapsed) {
    return (
      <section>
        <h2>{title}</h2>
        {list}
      </section>
    );
  }
  return (
    <details>
      <summary>
        <h2>
          {title} ({tasks.length})
        </h2>
      </summary>
      {list}
    </details>
  );
}

/** The day's appointments from the device's calendar. */
export function CalendarSection({ calendar }: { calendar: TodayCalendar | null }) {
  if (calendar === null || calendar.status === 'off') return null;
  if (calendar.status !== 'ok') {
    return (
      <p class="hint problem">
        {calendar.status === 'no-permission'
          ? 'A agenda está ligada, mas o Android não deixa mais o app ler o calendário.'
          : 'Não foi possível ler a agenda agora.'}{' '}
        <a href="#calendar">Ver agenda</a>
      </p>
    );
  }
  return (
    <section aria-label="Agenda de hoje">
      <h2>Agenda</h2>
      {calendar.events.length === 0 ? (
        <p class="hint">Nenhum compromisso hoje.</p>
      ) : (
        <ul>
          {calendar.events.map((e) => (
            <li key={e.id} class="row">
              <span class="event-time">{e.allDay ? 'Dia todo' : (e.startTime ?? (e.endTime ? `até ${e.endTime}` : 'O dia todo'))}</span>
              <span class="title">
                {e.title}
                {!e.allDay && e.startTime && e.endTime && <span class="date"> até {e.endTime}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
