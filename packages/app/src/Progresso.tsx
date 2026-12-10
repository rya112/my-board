import {
  type CelulaDoMapa,
  diaCurto,
  type EstadoNoMapa,
  estagioDaArvore,
  inicioDaSemana,
  inicioDoMapa,
  MAX_RECOMPENSAS,
  mapaDasSemanas,
  mapaDosDias,
  motivoParaNaoResgatar,
  nivelDoXp,
  type Recompensa,
  type Resgate,
  somarDias,
  validarRecompensas,
} from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { ResumoXp } from './banco/xp.ts';
import type { Dados } from './dados.ts';
import { type FeriasEntre, situacaoDaSemana } from './semana.ts';

const hojeLocal = () => new Date().toLocaleDateString('en-CA');

interface Painel {
  readonly hoje: string;
  readonly xp: ResumoXp;
  readonly dias: CelulaDoMapa[][];
  readonly semanas: ReturnType<typeof mapaDasSemanas>;
  readonly cumpridas: number;
  readonly recompensas: Recompensa[];
  readonly resgates: Resgate[];
}

/** Uma recompensa como a pessoa escreve. */
interface LinhaRecompensa {
  readonly id: string;
  readonly nome: string;
  readonly custo: string;
}

const preencher = (lista: readonly Recompensa[]): LinhaRecompensa[] => lista.map((r) => ({ ...r, custo: String(r.custo) }));

function ler(linhas: readonly LinhaRecompensa[]): Recompensa[] | string {
  const lista = linhas.map((l) => ({
    id: l.id,
    nome: l.nome.trim(),
    custo: /^\d+$/.test(l.custo.trim()) ? Number(l.custo.trim()) : Number.NaN,
  }));
  return validarRecompensas(lista) ?? lista;
}

const novoId = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `r-${Date.now()}-${Math.random()}`);

const NOME_DO_ESTADO: Record<EstadoNoMapa, string> = {
  cumprida: 'cumprida',
  'nao-cumprida': 'não cumprida',
  congelada: 'congelada',
  'em-andamento': 'em andamento',
  'sem-registro': 'sem registro',
};

const DIAS_DA_SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

/** A árvore das semanas cumpridas: desenho próprio, um estágio por faixa de semanas. */
function Arvore({ estagio }: { estagio: number }) {
  const folha = (x: number, y: number, giro: number) => (
    <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="9" ry="4.5" transform={`rotate(${giro} ${x} ${y})`} class="arvore-folha" />
  );
  return (
    <svg class="arvore" viewBox="0 0 120 120" role="img" aria-hidden="true">
      <rect x="10" y="104" width="100" height="10" rx="5" class="arvore-chao" />
      {estagio === 0 && <ellipse cx="60" cy="102" rx="7" ry="5" class="arvore-semente" />}
      {estagio === 1 && (
        <>
          <path d="M60 104 V86" class="arvore-caule" />
          {folha(52, 86, -30)}
          {folha(68, 84, 30)}
        </>
      )}
      {estagio === 2 && (
        <>
          <path d="M60 104 V64" class="arvore-caule" />
          {folha(51, 90, -25)}
          {folha(69, 82, 25)}
          {folha(51, 74, -30)}
          {folha(69, 68, 30)}
          {folha(60, 60, 90)}
        </>
      )}
      {estagio >= 3 && (
        <>
          <path d={estagio === 3 ? 'M60 104 V58' : 'M60 104 V54 M60 76 L44 60 M60 70 L76 56'} class="arvore-tronco" />
          {estagio === 3 ? (
            <circle cx="60" cy="48" r="22" class="arvore-copa" />
          ) : (
            <>
              <circle cx="42" cy="50" r="22" class="arvore-copa" />
              <circle cx="78" cy="48" r="22" class="arvore-copa" />
              <circle cx="60" cy="32" r="26" class="arvore-copa" />
            </>
          )}
          {estagio === 5 &&
            [
              [40, 48],
              [56, 24],
              [74, 38],
              [84, 56],
              [62, 52],
              [30, 58],
            ].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" class="arvore-fruto" />)}
        </>
      )}
    </svg>
  );
}

/**
 * Progresso (#16): nível e XP da semana, mapas de calor dos dias e das semanas, a árvore das
 * semanas cumpridas e a loja de recompensas. Resgatar gasta saldo, mas nunca tira nível.
 */
export function Progresso({ dados, ferias, hoje = hojeLocal }: { dados: Dados; ferias: FeriasEntre; hoje?: () => string }) {
  const [painel, setPainel] = useState<Painel | null>(null);
  const [linhas, setLinhas] = useState<LinhaRecompensa[] | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const dia = hoje();
    const inicio = inicioDaSemana(dia);
    const [xp, conclusoes, semana, recompensas, resgates] = await Promise.all([
      dados.resumoXp(inicio, somarDias(inicio, 6)),
      dados.conclusoesEntre(inicioDoMapa(dia), dia),
      situacaoDaSemana(dados, ferias, dia),
      dados.recompensas(),
      dados.resgates(),
    ]);
    const atual = semana.config.ligada ? semana.atual.estado : 'sem-registro';
    const cumpridas = semana.fechadas.filter((s) => s.estado === 'cumprida').length + (atual === 'cumprida' ? 1 : 0);
    setPainel({
      hoje: dia,
      xp,
      dias: mapaDosDias(
        conclusoes.map((c) => c.dia),
        dia,
      ),
      semanas: mapaDasSemanas(semana.fechadas, { inicio, estado: atual }),
      cumpridas,
      recompensas,
      resgates,
    });
    setLinhas(preencher(recompensas));
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir o progresso.'));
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
      setConfirmando(null);
    }
  }

  const cabecalho = (
    <>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Progresso</h1>
    </>
  );

  if (!painel || !linhas) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const nivel = nivelDoXp(painel.xp.ganho);
  const arvore = estagioDaArvore(painel.cumpridas);

  function salvarLoja(e: Event) {
    e.preventDefault();
    if (!linhas) return;
    const lido = ler(linhas);
    if (typeof lido === 'string') {
      setMensagem(null);
      setErro(lido);
      return;
    }
    void agir(async () => {
      await dados.salvarRecompensas(lido);
      return 'Loja salva.';
    });
  }

  const mudar = (i: number, mudanca: Partial<LinhaRecompensa>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...mudanca } : l)));

  return (
    <main class="avisos progresso">
      {cabecalho}

      <section class="estado-avisos" aria-label="Nível">
        <p class="estado-avisos-texto">
          <strong>Nível {nivel.nivel}</strong> · {painel.xp.ganho} XP ganhos
        </p>
        <progress class="barra-nivel" max={nivel.doNivel} value={nivel.noNivel} aria-label={`Progresso no nível ${nivel.nivel}`} />
        <p class="dica">
          {nivel.noNivel} de {nivel.doNivel} XP para o nível {nivel.nivel + 1}.
        </p>
        <p class="estado-avisos-texto">
          Esta semana: <strong>{painel.xp.periodo} XP</strong> · Saldo para a loja: <strong>{painel.xp.saldo} XP</strong>
        </p>
      </section>

      <h2>Semanas cumpridas</h2>
      <div class="arvore-bloco">
        <Arvore estagio={arvore.estagio} />
        <p>
          {painel.cumpridas === 0
            ? 'Nenhuma semana cumprida ainda: '
            : `${painel.cumpridas} ${painel.cumpridas === 1 ? 'semana cumprida' : 'semanas cumpridas'}: `}
          <strong>{arvore.nome}</strong>.
          {arvore.faltam !== null && <> {arvore.faltam === 1 ? 'Falta 1 semana' : `Faltam ${arvore.faltam} semanas`} para crescer.</>}{' '}
          Semana não cumprida não corta a árvore.
        </p>
      </div>
      <ul class="mapa-semanas" aria-label="Últimas semanas">
        {painel.semanas.map((s) => (
          <li
            key={s.inicio}
            class={`celula semana-${s.estado}`}
            title={`${diaCurto(s.inicio)}: ${NOME_DO_ESTADO[s.estado]}`}
            aria-label={`Semana de ${diaCurto(s.inicio)}: ${NOME_DO_ESTADO[s.estado]}`}
          />
        ))}
      </ul>
      <p class="dica legenda">
        <span class="celula semana-cumprida" /> cumprida <span class="celula semana-congelada" /> congelada{' '}
        <span class="celula semana-nao-cumprida" /> não cumprida <span class="celula semana-em-andamento" /> esta semana
      </p>

      <h2>Dias</h2>
      <p class="dica">Tarefas concluídas por dia, nas últimas 12 semanas.</p>
      <div class="mapa-dias">
        <div class="mapa-rotulos" aria-hidden="true">
          {DIAS_DA_SEMANA.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        {painel.dias.map((semana) => (
          <ul key={semana[0]?.dia} class="mapa-coluna" aria-label={`Semana de ${diaCurto(semana[0]?.dia ?? '')}`}>
            {semana.map((c) => (
              <li
                key={c.dia}
                class={`celula ${c.futuro ? 'dia-futuro' : `calor-${c.intensidade}`}${c.dia === painel.hoje ? ' dia-hoje' : ''}`}
                title={`${diaCurto(c.dia)}: ${c.quantidade}`}
                aria-label={c.futuro ? `${diaCurto(c.dia)}: ainda não chegou` : `${diaCurto(c.dia)}: ${c.quantidade} concluídas`}
              />
            ))}
          </ul>
        ))}
      </div>
      <p class="dica legenda">
        menos <span class="celula calor-0" />
        <span class="celula calor-1" />
        <span class="celula calor-2" />
        <span class="celula calor-3" />
        <span class="celula calor-4" /> mais
      </p>

      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {mensagem}
      </p>

      <h2>Loja de recompensas</h2>
      <p class="dica">Resgatar gasta o saldo, mas não tira nível. O saldo nunca fica negativo.</p>
      {painel.recompensas.length === 0 ? (
        <p class="dica">Nenhuma recompensa ainda. Crie a primeira abaixo (ex.: um livro por 1000 XP).</p>
      ) : (
        <ul class="lista-loja">
          {painel.recompensas.map((r) => {
            const falta = motivoParaNaoResgatar(painel.xp.saldo, r.custo);
            return (
              <li key={r.id}>
                <span>
                  <strong>{r.nome}</strong> · {r.custo} XP{falta && <span class="dica"> · {falta}</span>}
                </span>
                {confirmando === r.id ? (
                  <span class="botoes">
                    <button
                      type="button"
                      class="principal"
                      disabled={ocupado}
                      onClick={() =>
                        void agir(async () => {
                          const feito = await dados.resgatar(r.id);
                          return `Resgatado: ${feito.nome} (−${feito.custo} XP). Aproveite!`;
                        })
                      }
                    >
                      Confirmar
                    </button>
                    <button type="button" class="secundario" disabled={ocupado} onClick={() => setConfirmando(null)}>
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    class="secundario"
                    disabled={ocupado || falta !== null}
                    aria-label={`Resgatar ${r.nome}`}
                    onClick={() => setConfirmando(r.id)}
                  >
                    Resgatar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form class="config-avisos" onSubmit={salvarLoja}>
        <h2>Editar a loja</h2>
        {linhas.map((l, i) => (
          <div class="linha-recompensa" key={l.id}>
            <span>
              <label class="rotulo-aviso" for={`recompensa-nome-${i}`}>
                Recompensa
              </label>
              <input
                id={`recompensa-nome-${i}`}
                value={l.nome}
                maxLength={60}
                placeholder="Um livro"
                onInput={(e) => mudar(i, { nome: e.currentTarget.value })}
              />
            </span>
            <span>
              <label class="rotulo-aviso" for={`recompensa-custo-${i}`}>
                XP
              </label>
              <input
                id={`recompensa-custo-${i}`}
                inputMode="numeric"
                value={l.custo}
                onInput={(e) => mudar(i, { custo: e.currentTarget.value })}
              />
            </span>
            <button
              type="button"
              class="secundario"
              aria-label={`Remover a recompensa ${l.nome || i + 1}`}
              onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <p class="dica">Até {MAX_RECOMPENSAS} recompensas. Mudar o nome ou o custo não muda os resgates já feitos.</p>
        <div class="botoes">
          <button
            type="button"
            class="secundario"
            disabled={linhas.length >= MAX_RECOMPENSAS}
            onClick={() => setLinhas([...linhas, { id: novoId(), nome: '', custo: '1000' }])}
          >
            Nova recompensa
          </button>
          <button type="submit" class="principal" disabled={ocupado}>
            Salvar loja
          </button>
        </div>
      </form>

      <h2>Resgates</h2>
      {painel.resgates.length === 0 ? (
        <p class="dica">Nenhum resgate ainda.</p>
      ) : (
        <ul class="lista-ia">
          {painel.resgates.map((r) => (
            <li key={r.id}>
              {diaCurto(r.dia)} · {r.nome} · −{r.custo} XP
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
