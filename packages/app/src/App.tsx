import { groupTasksByDate, shortDay } from '@my-board/core';
import type { TodayCalendar } from './calendar.ts';
import { CalendarSection, TaskSection } from './components.tsx';
import type { StoredTasks } from './storage.ts';
import { formatReadAt } from './TasksScreen.tsx';

/** Page with the published versions: the app checks nothing, the browser is what opens it. */
export const RELEASES_PAGE = 'https://github.com/rya112/my-board/releases';

/** The installed version; in published ones, the link to see if there is a newer one. */
function Version() {
  if (!/^v\d+\.\d+\.\d+$/.test(__BUILD__)) return <>{__BUILD__}</>;
  return (
    <a href={RELEASES_PAGE} aria-label={`Versão ${__BUILD__.slice(1)}: ver se há uma mais nova no GitHub`}>
      {__BUILD__}
    </a>
  );
}

function TaskSections({ stored, day, error }: { stored: StoredTasks; day: string; error: string | null }) {
  const { overdue, today, upcoming, undated } = groupTasksByDate(stored.tasks, day);
  const { readAt } = stored;
  return (
    <>
      {error && (
        <p class="hint problem">
          {error} {readAt && `Mostrando a leitura de ${formatReadAt(readAt)}. `}
          <a href="#tasks">Ver tarefas</a>
        </p>
      )}
      <TaskSection title="Atrasadas" tasks={overdue} day={day} />
      <TaskSection title="Tarefas de hoje" tasks={today} day={day} />
      {readAt && overdue.length + today.length === 0 && (
        <section>
          <h2>Tarefas de hoje</h2>
          <p class="hint">Nenhuma tarefa vence hoje.</p>
        </section>
      )}
      <TaskSection title="Próximas" tasks={upcoming} day={day} collapsed />
      <TaskSection title="Sem data" tasks={undated} day={day} collapsed />
    </>
  );
}

/** The Today screen: the day's calendar and tasks, read-only. */
export function App({
  day,
  calendar,
  tasks,
  error,
  loading,
  onRefresh,
}: {
  day: string;
  /** `null` before the first read. */
  calendar: TodayCalendar | null;
  /** `null` if Google is not linked. */
  tasks: StoredTasks | null;
  error: string | null;
  loading: boolean;
  onRefresh(): void;
}) {
  const calendarOff = calendar?.status === 'off';
  return (
    <main>
      <header>
        <div>
          <h1>Hoje</h1>
          <p class="hint">{shortDay(day)}</p>
        </div>
        <button type="button" class="secondary refresh" disabled={loading} onClick={onRefresh}>
          {loading ? 'Lendo…' : 'Atualizar'}
        </button>
      </header>
      {(calendarOff || !tasks) && (
        <section class="card" aria-label="Para começar">
          <p class="card-text">O My Board mostra num lugar só os compromissos e as tarefas do dia. Ele só lê, nunca muda nada.</p>
          {calendarOff && (
            <a class="primary" href="#calendar">
              Ligar agenda
            </a>
          )}
          {!tasks && (
            <a class="primary" href="#tasks">
              Vincular tarefas do Google
            </a>
          )}
        </section>
      )}
      <CalendarSection calendar={calendar} />
      {tasks && <TaskSections stored={tasks} day={day} error={error} />}
      <p class="footer">
        <a href="#calendar">📅 Agenda</a> · <a href="#tasks">✅ Tarefas</a> · <a href="#reminders">🔔 Avisos</a> · <Version />
      </p>
    </main>
  );
}
