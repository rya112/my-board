import { render } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { App } from './App.tsx';
import './estilo.css';

// Carregada só quando aberta: os plugins nativos não pesam na tela Hoje.
const Diagnostico = lazy(() => import('./diagnostico/Diagnostico.tsx').then((m) => ({ default: m.Diagnostico })));

function Raiz() {
  const [rota, setRota] = useState(location.hash);
  useEffect(() => {
    const mudou = () => setRota(location.hash);
    addEventListener('hashchange', mudou);
    return () => removeEventListener('hashchange', mudou);
  }, []);
  if (rota === '#diagnostico') {
    return (
      <Suspense fallback={<main class="aviso">Carregando…</main>}>
        <Diagnostico />
      </Suspense>
    );
  }
  return <App />;
}

const raiz = document.getElementById('app');
if (raiz) render(<Raiz />, raiz);
