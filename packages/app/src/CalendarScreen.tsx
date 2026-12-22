import type { CalendarSettings } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { CalendarInfo, DeviceCalendar } from './calendar.ts';
import type { PermissionStatus } from './permission.ts';
import type { AppStorage } from './storage.ts';

/**
 * Calendar (#11): off by default. Turning it on asks Android for the permission to read the
 * calendar, after saying what it is for. The person chooses which calendars are included.
 */
export function CalendarScreen({ storage, calendar, onChange }: { storage: AppStorage; calendar: DeviceCalendar; onChange(): void }) {
  const [settings, setSettings] = useState<CalendarSettings | null>(null);
  const [permission, setPermission] = useState<PermissionStatus | null>(null);
  const [calendars, setCalendars] = useState<CalendarInfo[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const s = storage.calendarSettings();
    const p = await calendar.permission();
    setSettings(s);
    setPermission(p);
    setCalendars(s.enabled && p === 'granted' ? await calendar.calendars() : null);
  }

  useEffect(() => {
    load().catch(() => setError('Não foi possível abrir a configuração da agenda.'));
  }, [storage, calendar]);

  async function run(action: () => Promise<string | null>) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const text = await action();
      onChange();
      await load();
      setMessage(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  function turnOn() {
    if (!settings) return;
    void run(async () => {
      const p = permission === 'granted' ? permission : await calendar.requestPermission();
      if (p !== 'granted') {
        return 'O Android não deu permissão para ler a agenda. Se ele não perguntar de novo, permita “Agenda” nas configurações do app no Android.';
      }
      storage.saveCalendarSettings({ ...settings, enabled: true });
      return 'Agenda ligada.';
    });
  }

  function setVisible(id: string, visible: boolean) {
    if (!settings) return;
    const hidden = visible ? settings.hidden.filter((x) => x !== id) : [...settings.hidden, id];
    void run(async () => {
      storage.saveCalendarSettings({ ...settings, hidden });
      return null;
    });
  }

  const heading = (
    <>
      <a class="back" href="#today">
        ← Hoje
      </a>
      <h1>Agenda</h1>
    </>
  );

  if (!settings || !permission) {
    return (
      <main>
        {heading}
        <p class={error ? 'error' : 'hint'}>{error ?? 'Carregando…'}</p>
      </main>
    );
  }

  const isOn = settings.enabled && permission === 'granted';
  return (
    <main>
      {heading}
      <p>Com a agenda ligada, os compromissos do calendário do celular aparecem na tela Hoje e no resumo da manhã.</p>

      <section class="card" aria-label="O que o app faz com a agenda">
        <h2>O que o app faz com a agenda</h2>
        <ul class="card-list">
          <li>Só lê os eventos. Não cria, não muda e não apaga nada no seu calendário.</li>
          <li>Os eventos não saem do celular e não são guardados pelo app.</li>
          <li>Para ler, o Android pede a sua permissão (“Agenda”). Você pode tirá-la quando quiser nas configurações do Android.</li>
        </ul>
      </section>

      {isOn ? (
        <div class="card">
          <p class="card-text">
            <strong>Agenda ligada.</strong>
          </p>
          <button
            type="button"
            class="secondary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                storage.saveCalendarSettings({ ...settings, enabled: false });
                return 'Agenda desligada. A permissão do Android continua dada até você tirá-la nas configurações do Android.';
              })
            }
          >
            Desligar agenda
          </button>
        </div>
      ) : (
        <div class="card">
          {settings.enabled && <p class="card-text">A agenda está ligada, mas o Android não deixa mais o app ler o calendário.</p>}
          <button type="button" class="primary" disabled={busy} onClick={turnOn}>
            {settings.enabled ? 'Pedir a permissão de novo' : 'Ligar agenda'}
          </button>
          {settings.enabled && (
            <button
              type="button"
              class="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  storage.saveCalendarSettings({ ...settings, enabled: false });
                  return 'Agenda desligada.';
                })
              }
            >
              Desligar agenda
            </button>
          )}
        </div>
      )}

      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <p class="message" role="status">
        {message}
      </p>

      {isOn && calendars && (
        <fieldset class="settings calendars">
          <legend>
            <h2>Calendários</h2>
          </legend>
          {calendars.length === 0 ? (
            <p class="hint">Nenhum calendário neste celular.</p>
          ) : (
            calendars.map((c) => (
              <label key={c.id} class="calendar">
                <input
                  class="calendar-checkbox"
                  type="checkbox"
                  checked={!settings.hidden.includes(c.id)}
                  disabled={busy}
                  onChange={(e) => setVisible(c.id, e.currentTarget.checked)}
                />
                <span class="calendar-color" style={{ background: c.color }} aria-hidden="true" />
                <span>
                  {c.name || '(sem nome)'}
                  {c.account && c.account !== c.name && <span class="hint"> · {c.account}</span>}
                </span>
              </label>
            ))
          )}
          <p class="hint">Os desmarcados não aparecem no app.</p>
        </fieldset>
      )}
    </main>
  );
}
