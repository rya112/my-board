import { useState } from 'preact/hooks';
import { medir, plataforma, type Resultado, testarAlarmeExato, testarBanco, testarNotificacao } from './testes.ts';

const TESTES: readonly { nome: string; rodar: () => Promise<string> }[] = [
  { nome: 'Banco SQLite', rodar: testarBanco },
  { nome: 'Notificação em 1 min (com o app aberto)', rodar: () => testarNotificacao(9001, 1) },
  { nome: 'Notificação em 5 min (feche o app)', rodar: () => testarNotificacao(9002, 5) },
  { nome: 'Alarme exato', rodar: testarAlarmeExato },
];

/** Tela do spike da #34. Mostra o resultado de cada teste para anotar na issue. */
export function Diagnostico() {
  const [resultados, setResultados] = useState<Record<string, Resultado>>({});
  const [rodando, setRodando] = useState<string | null>(null);

  async function rodar(nome: string, teste: () => Promise<string>) {
    setRodando(nome);
    const r = await medir(nome, teste);
    setResultados((atual) => ({ ...atual, [nome]: r }));
    setRodando(null);
  }

  return (
    <main>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Diagnóstico</h1>
      <p class="dica">
        {plataforma()} · {__BUILD__}
      </p>
      <ul>
        {TESTES.map(({ nome, rodar: teste }) => {
          const r = resultados[nome];
          return (
            <li key={nome} class="tarefa diagnostico">
              <button type="button" disabled={rodando !== null} onClick={() => void rodar(nome, teste)}>
                {rodando === nome ? 'Testando…' : 'Testar'}
              </button>
              <div>
                <strong>{nome}</strong>
                {r && (
                  <p class={r.ok ? 'dica' : 'erro'}>
                    {r.ok ? '✅' : '❌'} {r.detalhe}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
