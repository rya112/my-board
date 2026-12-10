import { descreverMissoes, diaCurto, MAX_MISSOES, type Missao, somarDias, validarMissoes, XP_MAX_POR_TAREFA } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { Dados } from './dados.ts';

/** Uma missão como a pessoa escreve. */
interface LinhaMissao {
  readonly id: string;
  readonly nome: string;
  readonly xp: string;
}

interface Situacao {
  readonly missoes: Missao[];
  readonly semana: string;
  readonly feitas: readonly string[];
  readonly xpLigado: boolean;
}

const preencher = (lista: readonly Missao[]): LinhaMissao[] => lista.map((m) => ({ ...m, xp: String(m.xp) }));

function ler(linhas: readonly LinhaMissao[]): Missao[] | string {
  const lista = linhas.map((l) => ({
    id: l.id,
    nome: l.nome.trim(),
    xp: /^\d+$/.test(l.xp.trim()) ? Number(l.xp.trim()) : Number.NaN,
  }));
  return validarMissoes(lista) ?? lista;
}

const novoId = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `m-${Date.now()}-${Math.random()}`);

/**
 * Missões semanais (#17): metas da frente em foco que você marca à mão, com XP extra e prazo
 * até domingo. O quadro de conteúdo continua fora do app: aqui só se marca a missão.
 */
export function Missoes({ dados }: { dados: Dados }) {
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [linhas, setLinhas] = useState<LinhaMissao[] | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const [missoes, { semana, feitas }, xp] = await Promise.all([dados.missoes(), dados.missoesDaSemana(), dados.configXp()]);
    setSituacao({ missoes, semana, feitas, xpLigado: xp.ligado });
    setLinhas(preencher(missoes));
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir as missões.'));
  }, [dados]);

  async function agir(acao: () => Promise<string>) {
    setErro(null);
    setMensagem(null);
    setOcupado(true);
    try {
      const texto = await acao();
      await carregar();
      setMensagem(texto);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  const cabecalho = (
    <>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Missões</h1>
    </>
  );

  if (!situacao || !linhas) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const { missoes, semana, feitas } = situacao;

  function salvar(e: Event) {
    e.preventDefault();
    if (!linhas) return;
    const lido = ler(linhas);
    if (typeof lido === 'string') {
      setMensagem(null);
      setErro(lido);
      return;
    }
    void agir(async () => {
      await dados.salvarMissoes(lido);
      return 'Missões salvas.';
    });
  }

  const mudar = (i: number, mudanca: Partial<LinhaMissao>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...mudanca } : l)));

  return (
    <main class="avisos">
      {cabecalho}
      <p>
        Missões da semana, ligadas à frente em foco. O quadro de conteúdo continua no Obsidian ou na planilha: aqui você só marca a missão
        quando ela estiver feita. Cada missão vale uma vez por semana, até domingo, e rende XP extra.
      </p>

      <section class="estado-avisos" aria-label="Missões da semana">
        <p class="estado-avisos-texto">
          <strong>
            Semana de {diaCurto(semana)} a {diaCurto(somarDias(semana, 6))}.
          </strong>{' '}
          {descreverMissoes(missoes.filter((m) => feitas.includes(m.id)).length, missoes.length)}
        </p>
        {!situacao.xpLigado && <p class="dica">O XP está desligado: marcar fica registrado, mas não rende XP.</p>}
        {missoes.length > 0 && (
          <ul class="lista-missoes">
            {missoes.map((m) => {
              const feita = feitas.includes(m.id);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    class={`missao${feita ? ' feita' : ''}`}
                    aria-pressed={feita}
                    disabled={ocupado}
                    onClick={() =>
                      void agir(async () => {
                        if (feita) {
                          await dados.desmarcarMissao(m.id);
                          return `Desmarcada: ${m.nome}. O XP extra saiu.`;
                        }
                        const xp = await dados.marcarMissao(m.id);
                        return `Missão cumprida: ${m.nome}${xp > 0 ? ` (+${xp} XP)` : ''}.`;
                      })
                    }
                  >
                    <span aria-hidden="true">{feita ? '✅' : '⬜'}</span> {m.nome}
                    <span class="dica"> · +{m.xp} XP</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {mensagem}
      </p>

      <form class="config-avisos" onSubmit={salvar}>
        <h2>Definir as missões</h2>
        {linhas.map((l, i) => (
          <div class="linha-recompensa" key={l.id}>
            <span>
              <label class="rotulo-aviso" for={`missao-nome-${i}`}>
                Missão
              </label>
              <input
                id={`missao-nome-${i}`}
                value={l.nome}
                maxLength={60}
                placeholder="Peça da semana publicada"
                onInput={(e) => mudar(i, { nome: e.currentTarget.value })}
              />
            </span>
            <span>
              <label class="rotulo-aviso" for={`missao-xp-${i}`}>
                XP extra
              </label>
              <input id={`missao-xp-${i}`} inputMode="numeric" value={l.xp} onInput={(e) => mudar(i, { xp: e.currentTarget.value })} />
            </span>
            <button
              type="button"
              class="secundario"
              aria-label={`Remover a missão ${l.nome || i + 1}`}
              onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <p class="dica">
          Até {MAX_MISSOES} missões, de 0 a {XP_MAX_POR_TAREFA} XP cada. Mudar ou remover uma missão não tira o XP de semanas que já foram
          marcadas.
        </p>
        <div class="botoes">
          <button
            type="button"
            class="secundario"
            disabled={linhas.length >= MAX_MISSOES}
            onClick={() => setLinhas([...linhas, { id: novoId(), nome: '', xp: '50' }])}
          >
            Nova missão
          </button>
          <button type="submit" class="principal" disabled={ocupado}>
            Salvar missões
          </button>
        </div>
      </form>
    </main>
  );
}
