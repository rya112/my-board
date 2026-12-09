import { diaCurto, diaNoFuso, type Ideia } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { Dados } from './dados.ts';

const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Lista de ideias guardadas pela captura, das mais recentes para as mais antigas. */
export function Ideias({ dados }: { dados: Dados }) {
  const [ideias, setIdeias] = useState<Ideia[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    try {
      setIdeias(await dados.ideias());
    } catch {
      setErro('Não foi possível abrir as ideias.');
    }
  }

  useEffect(() => {
    void carregar();
  }, [dados]);

  async function apagar(ideia: Ideia) {
    // Apagar é de vez: pede confirmação.
    if (!confirm(`Apagar a ideia “${ideia.texto}”?`)) return;
    try {
      await dados.removerIdeia(ideia.id);
    } catch {
      setErro('Não foi possível apagar a ideia.');
    }
    await carregar();
  }

  return (
    <main>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Ideias</h1>
      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      {ideias === null && !erro && <p class="dica">Carregando…</p>}
      {ideias?.length === 0 && <p class="vazio">Nenhuma ideia ainda. Na tela Hoje, comece a anotação com “ideia:” ou 💡.</p>}
      {ideias && ideias.length > 0 && (
        <ul>
          {ideias.map((i) => (
            <li key={i.id} class="tarefa ideia">
              <span class="titulo">
                {i.texto}
                <span class="data"> · {diaCurto(diaNoFuso(new Date(i.criadaEm), fuso()))}</span>
              </span>
              <button type="button" class="adiar" aria-label={`Apagar a ideia ${i.texto}`} onClick={() => void apagar(i)}>
                🗑
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
