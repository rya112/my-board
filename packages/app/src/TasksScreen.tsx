import { useState } from 'preact/hooks';
import { type GoogleTasks, refreshTasks } from './google.ts';
import type { AppStorage } from './storage.ts';

/** "22/12 às 07:05", in the device's time zone. */
export function formatReadAt(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Links and unlinks Google Tasks. The login is Android's own. */
export function TasksScreen({ storage, google, onChange }: { storage: AppStorage; google: GoogleTasks; onChange(): void }) {
  const [stored, setStored] = useState(() => storage.tasks());
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<string>) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      setMessage(await action());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível falar com o Google.');
    } finally {
      setStored(storage.tasks());
      onChange();
      setBusy(false);
    }
  }

  const link = () =>
    run(async () => {
      await google.connect();
      storage.saveTasks({ readAt: null, tasks: [], ...storage.tasks(), needsReconnect: false });
      const failure = await refreshTasks(storage, google);
      if (failure) throw failure;
      const n = storage.tasks()?.tasks.length ?? 0;
      return `Google vinculado: ${n} ${n === 1 ? 'tarefa aberta' : 'tarefas abertas'}.`;
    });

  const unlink = () =>
    run(async () => {
      storage.clearTasks();
      const { revoked } = await google.disconnect().catch(() => ({ revoked: false }));
      return revoked
        ? 'Google desvinculado. A cópia das tarefas foi apagada deste celular.'
        : 'A cópia das tarefas foi apagada deste celular, mas o Google não confirmou a retirada do acesso. Retire em myaccount.google.com/connections.';
    });

  return (
    <main>
      <a class="back" href="#today">
        ← Hoje
      </a>
      <h1>Tarefas do Google</h1>
      <p>Com o Google vinculado, as tarefas abertas do Google Tarefas aparecem na tela Hoje e nos avisos.</p>

      <section class="card" aria-label="O que o app faz com as tarefas">
        <h2>O que o app faz com as tarefas</h2>
        <ul class="card-list">
          <li>Só lê. Para criar, mudar ou concluir, use o app do Google.</li>
          <li>O login é o do próprio Android: o My Board não vê a sua senha.</li>
          <li>A última leitura fica só neste celular. O app fala direto com o Google, sem servidor no meio.</li>
        </ul>
      </section>

      <div class="card">
        {stored && (
          <p class="card-text">
            <strong>{stored.needsReconnect ? 'O Google pediu para vincular de novo.' : 'Google vinculado.'}</strong>{' '}
            {stored.readAt ? `Última leitura: ${formatReadAt(stored.readAt)}.` : 'Ainda sem leitura.'}
          </p>
        )}
        {(!stored || stored.needsReconnect) && (
          <button type="button" class="primary" disabled={busy} onClick={() => void link()}>
            {stored ? 'Vincular de novo' : 'Vincular Google'}
          </button>
        )}
        {stored && (
          <button type="button" class="secondary" disabled={busy} onClick={() => void unlink()}>
            Desvincular
          </button>
        )}
      </div>

      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <p class="message" role="status">
        {busy ? 'Falando com o Google…' : message}
      </p>
    </main>
  );
}
