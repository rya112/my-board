import { DEFAULT_REMINDER_SETTINGS, type PlannedReminder, type ReminderSettings, shortDay } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { PermissionStatus } from './permission.ts';
import type { AppStorage } from './storage.ts';

/** Android's notification permission; absent in the browser. */
export interface NotificationPermission {
  check(): Promise<PermissionStatus>;
  request(): Promise<PermissionStatus>;
}

const HOW_TO_ALLOW = 'Para ligar, abra Configurações › Apps › My Board › Notificações, permita, e toque em “Ligar avisos” de novo.';

const REMINDER_NAME: Record<PlannedReminder['kind'], string> = {
  morning: 'Resumo da manhã',
  evening: 'Check-in da noite',
};

function describeReminder(r: PlannedReminder, today: string): string {
  const day = r.day === today ? 'hoje' : shortDay(r.day);
  return `${REMINDER_NAME[r.kind]}, ${day} às ${r.time}`;
}

/** Times of the morning summary and the evening check-in, vacation, and Android's permission. */
export function RemindersScreen({
  storage,
  notificationPermission,
  today,
  getPlan,
  onChange,
}: {
  storage: AppStorage;
  notificationPermission: NotificationPermission | null;
  today: string;
  /** The next reminders with the stored settings. */
  getPlan(): Promise<readonly PlannedReminder[]>;
  onChange(): void;
}) {
  const [saved, setSaved] = useState<ReminderSettings | null>(null);
  const [permission, setPermission] = useState<PermissionStatus | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form (empty text = off).
  const [morning, setMorning] = useState('');
  const [evening, setEvening] = useState('');
  const [vacationFrom, setVacationFrom] = useState('');
  const [vacationTo, setVacationTo] = useState('');

  function fillForm(s: ReminderSettings) {
    setSaved(s);
    setMorning(s.morning ?? '');
    setEvening(s.evening ?? '');
    setVacationFrom(s.vacation?.from ?? '');
    setVacationTo(s.vacation?.to ?? '');
  }

  async function refreshNext() {
    const [r] = await getPlan();
    setNext(r ? describeReminder(r, today) : null);
  }

  useEffect(() => {
    void (async () => {
      try {
        fillForm(storage.reminderSettings());
        if (notificationPermission) setPermission(await notificationPermission.check());
        await refreshNext();
      } catch {
        setError('Não foi possível abrir a configuração dos avisos.');
      }
    })();
  }, [storage]);

  /** `text`: what the status line says afterwards (turning on and off already change the card). */
  async function save(s: ReminderSettings, text: string | null): Promise<void> {
    setError(null);
    try {
      storage.saveReminderSettings(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return;
    }
    onChange();
    fillForm(s);
    setMessage(text);
    await refreshNext().catch(() => setNext(null));
  }

  async function turnOn() {
    if (!saved) return;
    setMessage(null);
    if (notificationPermission) {
      let p = await notificationPermission.check();
      if (p !== 'granted') p = await notificationPermission.request();
      setPermission(p);
      if (p !== 'granted') {
        setError(`O Android não deixou o My Board mostrar notificações. ${HOW_TO_ALLOW}`);
        return;
      }
    }
    await save({ ...saved, enabled: true }, null);
  }

  function readForm(): ReminderSettings | null {
    if (!saved) return null;
    if (Boolean(vacationFrom) !== Boolean(vacationTo)) {
      setError('Preencha o começo e o fim das férias, ou deixe os dois em branco.');
      return null;
    }
    return {
      ...saved,
      morning: morning || null,
      evening: evening || null,
      vacation: vacationFrom && vacationTo ? { from: vacationFrom, to: vacationTo } : null,
    };
  }

  if (!saved) {
    return (
      <main>
        <a class="back" href="#today">
          ← Hoje
        </a>
        <h1>Avisos</h1>
        <p class={error ? 'error' : 'hint'}>{error ?? 'Carregando…'}</p>
      </main>
    );
  }

  const lacksPermission = saved.enabled && notificationPermission !== null && permission !== null && permission !== 'granted';

  return (
    <main>
      <a class="back" href="#today">
        ← Hoje
      </a>
      <h1>Avisos</h1>
      <p>
        De manhã, o My Board avisa os compromissos e as tarefas do dia. À noite, o que ficou em aberto. O texto vale para a última vez que o
        app leu a agenda e as tarefas: abra o app para atualizar.
      </p>

      {saved.enabled ? (
        <div class="card">
          <p class="card-text">
            <strong>Avisos ligados.</strong>{' '}
            {next ? `Próximo: ${next}.` : 'Nenhum aviso nos próximos dias: ligue a agenda ou vincule as tarefas do Google.'}
          </p>
          <button type="button" class="secondary" onClick={() => void save({ ...saved, enabled: false }, null)}>
            Desligar avisos
          </button>
        </div>
      ) : (
        <div class="card">
          <p class="card-text">
            Para avisar, o My Board precisa da permissão de mostrar notificações. O Android pergunta quando você ligar os avisos.
          </p>
          <button type="button" class="primary" onClick={() => void turnOn()}>
            Ligar avisos
          </button>
        </div>
      )}

      {lacksPermission && (
        <p class="error" role="alert">
          Os avisos estão ligados, mas o Android não deixa o My Board mostrar notificações. {HOW_TO_ALLOW}
        </p>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <p class="message" role="status">
        {message}
      </p>

      <form
        class="settings"
        onSubmit={(e) => {
          e.preventDefault();
          const s = readForm();
          if (s) void save(s, 'Salvo.');
        }}
      >
        <h2>Horários</h2>
        <label class="field-label" for="morning-time">
          Resumo da manhã
        </label>
        <div class="time-field">
          <input id="morning-time" type="time" value={morning} onInput={(e) => setMorning(e.currentTarget.value)} />
          <button type="button" class="secondary" disabled={!morning} onClick={() => setMorning('')}>
            Não mandar
          </button>
        </div>
        <label class="field-label" for="evening-time">
          Check-in da noite
        </label>
        <div class="time-field">
          <input id="evening-time" type="time" value={evening} onInput={(e) => setEvening(e.currentTarget.value)} />
          <button type="button" class="secondary" disabled={!evening} onClick={() => setEvening('')}>
            Não mandar
          </button>
        </div>
        <p class="hint">
          Padrão: {DEFAULT_REMINDER_SETTINGS.morning} e {DEFAULT_REMINDER_SETTINGS.evening}. O check-in só sai se ficou algo em aberto.
        </p>

        <h2>Férias</h2>
        <p class="hint">Nesse período nenhum aviso sai.</p>
        <label class="field-label" for="vacation-from">
          De
        </label>
        <input id="vacation-from" type="date" value={vacationFrom} onInput={(e) => setVacationFrom(e.currentTarget.value)} />
        <label class="field-label" for="vacation-to">
          Até
        </label>
        <input id="vacation-to" type="date" value={vacationTo} onInput={(e) => setVacationTo(e.currentTarget.value)} />
        <button
          type="button"
          class="secondary"
          disabled={!vacationFrom && !vacationTo}
          onClick={() => {
            setVacationFrom('');
            setVacationTo('');
          }}
        >
          Sem férias
        </button>

        <button type="submit" class="primary">
          Salvar
        </button>
      </form>

      <details class="battery-help">
        <summary>Os avisos não chegam?</summary>
        <p>
          Alguns celulares fecham apps em segundo plano para poupar bateria, e o aviso não sai. Em Configurações › Apps › My Board ›
          Bateria, escolha <strong>Sem restrições</strong>. Na Xiaomi e na POCO, ligue também o <strong>Início automático</strong>. Na
          Samsung, tire o My Board dos apps em suspensão.
        </p>
        <p>Sem o alarme exato, o Android pode atrasar o aviso em alguns minutos. Isso é normal.</p>
        <p>Se você mudar de fuso horário, os avisos se ajustam na próxima vez que abrir o app.</p>
      </details>
    </main>
  );
}
