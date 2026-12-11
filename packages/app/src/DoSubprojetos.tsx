import { useEffect, useState } from 'preact/hooks';
import { rotuloData } from './componentes.tsx';
import type { DoHoje, Subprojetos, SugestaoDeSubprojeto } from './subprojetos.ts';

/**
 * O que os subprojetos ligados mostram na tela Hoje (#18): os cards e as tarefas sugeridas.
 * Uma sugestão só vira tarefa no toque em "Criar tarefa"; sem subprojeto ligado, nada aparece.
 */
export function DoSubprojetos({
  subprojetos,
  dia,
  criada,
}: {
  subprojetos: Subprojetos;
  dia: string;
  /** Uma sugestão virou tarefa: a tela recarrega a lista. */
  criada: (texto: string) => void;
}) {
  const [doHoje, setDoHoje] = useState<DoHoje | null>(null);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    try {
      setDoHoje(await subprojetos.doHoje(dia));
    } catch {
      setDoHoje(null);
    }
  }

  useEffect(() => {
    if (subprojetos.disponiveis.length === 0) return;
    void carregar();
  }, [subprojetos, dia]);

  async function agir(s: SugestaoDeSubprojeto, criar: boolean) {
    setOcupada(s.id);
    setErro(null);
    try {
      if (criar) {
        await subprojetos.aceitar(s);
        criada(`Tarefa criada: ${s.sugestao.titulo}`);
      } else {
        await subprojetos.dispensar(s);
      }
    } catch {
      setErro(criar ? 'Não foi possível criar a tarefa.' : 'Não foi possível dispensar a sugestão.');
    }
    setOcupada(null);
    await carregar();
  }

  if (!doHoje) return null;
  const { cards, sugestoes, falhas } = doHoje;
  if (cards.length === 0 && sugestoes.length === 0 && falhas.length === 0) return null;
  return (
    <>
      {cards.length > 0 && (
        <section aria-label="Dos subprojetos" class="cards-subprojetos">
          {cards.map(({ subprojeto, card }) => (
            <article key={`${subprojeto.id}:${card.id}`} class="card-subprojeto">
              <h2>
                {card.rota ? <a href={card.rota}>{card.titulo}</a> : card.titulo}
                <span class="dica"> · {subprojeto.nome}</span>
              </h2>
              {card.linhas.map((l) => (
                <p key={l}>{l}</p>
              ))}
            </article>
          ))}
        </section>
      )}
      {sugestoes.length > 0 && (
        <section aria-label="Sugestões dos subprojetos">
          <h2>Sugestões</h2>
          <ul>
            {sugestoes.map((s) => (
              <li key={s.id} class="tarefa sugestao">
                <span class="titulo">
                  {s.sugestao.titulo}
                  <span class="data de-onde">
                    {s.subprojeto.nome}
                    {s.sugestao.prazo ? ` · ${rotuloData(s.sugestao.prazo, dia)}` : ''}
                  </span>
                </span>
                <span class="botoes-sugestao">
                  <button
                    type="button"
                    class="principal"
                    disabled={ocupada !== null}
                    aria-label={`Criar a tarefa ${s.sugestao.titulo}`}
                    onClick={() => void agir(s, true)}
                  >
                    Criar tarefa
                  </button>
                  <button
                    type="button"
                    class="secundario"
                    disabled={ocupada !== null}
                    aria-label={`Dispensar a sugestão ${s.sugestao.titulo}`}
                    onClick={() => void agir(s, false)}
                  >
                    Dispensar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      {falhas.length > 0 && (
        <p class="dica">
          Não foi possível ler {falhas.map((f) => f.nome).join(' e ')} agora. <a href="#subprojetos">Ver subprojetos</a>
        </p>
      )}
    </>
  );
}
