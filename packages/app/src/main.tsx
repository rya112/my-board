import { Capacitor } from '@capacitor/core';
import { diaNoFuso } from '@my-board/core';
import { render } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { App } from './App.tsx';
import { type Dados, dadosDoRepositorio, dadosEmMemoria, tarefasDeExemplo } from './dados.ts';
import './estilo.css';

// Carregada só quando aberta: os plugins nativos não pesam na tela Hoje.
const Diagnostico = lazy(() => import('./diagnostico/Diagnostico.tsx').then((m) => ({ default: m.Diagnostico })));

/** O dia de hoje no fuso do próprio aparelho. */
function diaDeHoje(): string {
  return diaNoFuso(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** No aparelho, o SQLite; no navegador (desenvolvimento), exemplos em memória. */
async function abrirDados(): Promise<Dados> {
  if (!Capacitor.isNativePlatform()) return dadosEmMemoria(diaDeHoje, tarefasDeExemplo(diaDeHoje()));
  const [{ abrirBancoDoAparelho }, { criarRepositorioTarefas }] = await Promise.all([
    import('./banco/capacitor.ts'),
    import('./banco/tarefas.ts'),
  ]);
  const banco = await abrirBancoDoAparelho();
  return dadosDoRepositorio(criarRepositorioTarefas(banco, { agora: () => new Date(), dia: diaDeHoje }), diaDeHoje);
}

function Raiz() {
  const [rota, setRota] = useState(location.hash);
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const mudou = () => setRota(location.hash);
    addEventListener('hashchange', mudou);
    abrirDados().then(setDados, (e: unknown) => setErro(e instanceof Error ? e.message : String(e)));
    return () => removeEventListener('hashchange', mudou);
  }, []);

  if (rota === '#diagnostico') {
    return (
      <Suspense fallback={<main class="aviso">Carregando…</main>}>
        <Diagnostico />
      </Suspense>
    );
  }
  if (erro) {
    return (
      <main class="aviso">
        <p>Não foi possível abrir o banco do aparelho: {erro}</p>
      </main>
    );
  }
  if (!dados) return <main class="aviso">Carregando…</main>;
  return <App dados={dados} />;
}

const raiz = document.getElementById('app');
if (raiz) render(<Raiz />, raiz);
