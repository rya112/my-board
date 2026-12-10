import {
  alternarPausa,
  type ConfigSemana,
  type DiasDaMeta,
  descreverMeta,
  descreverSequencia,
  diaCurto,
  MAX_METAS,
  type MetaSemana,
  maxVezes,
  normalizarEtiqueta,
  pausada,
  type SemanaFechada,
  validarConfigSemana,
} from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { Dados } from './dados.ts';
import { type FeriasEntre, type SituacaoSemana, situacaoDaSemana } from './semana.ts';

/** As metas como a pessoa escreve. */
interface LinhaMeta {
  readonly etiqueta: string;
  readonly vezes: string;
  readonly dias: DiasDaMeta;
}

interface Formulario {
  readonly metas: readonly LinhaMeta[];
  /** Vazio: sem aviso de domingo. */
  readonly aviso: string;
}

const preencher = (c: ConfigSemana): Formulario => ({
  metas: c.metas.map((m) => ({ etiqueta: `#${m.etiqueta}`, vezes: String(m.vezes), dias: m.dias })),
  aviso: c.aviso ?? '',
});

/** A configuração do formulário, ou a mensagem do que está errado. */
function ler(f: Formulario, atual: ConfigSemana): ConfigSemana | string {
  const metas: MetaSemana[] = [];
  for (const m of f.metas) {
    const etiqueta = normalizarEtiqueta(m.etiqueta);
    if (!etiqueta) return 'A etiqueta de cada meta é uma palavra só, como #estudo.';
    metas.push({ etiqueta, vezes: /^\d+$/.test(m.vezes.trim()) ? Number(m.vezes.trim()) : Number.NaN, dias: m.dias });
  }
  const config: ConfigSemana = { ...atual, metas, aviso: f.aviso.trim() === '' ? null : f.aviso.trim() };
  return validarConfigSemana(config) ?? config;
}

const hojeLocal = () => new Date().toLocaleDateString('en-CA');

const ESTADO: Record<SemanaFechada['estado'], string> = {
  cumprida: '✅ cumprida',
  'nao-cumprida': '✖️ não cumprida',
  congelada: '🧊 congelada',
};

/**
 * Semana cumprida (#15): metas por frente, sequência de semanas, pausa e o aviso de domingo.
 * Férias e pausa congelam a semana: descanso faz parte do plano.
 */
export function Semana({ dados, ferias, hoje = hojeLocal }: { dados: Dados; ferias: FeriasEntre; hoje?: () => string }) {
  const [situacao, setSituacao] = useState<SituacaoSemana | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const s = await situacaoDaSemana(dados, ferias, hoje());
    setSituacao(s);
    setForm(preencher(s.config));
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir a semana.'));
  }, [dados]);

  async function gravar(c: ConfigSemana, texto: string) {
    setErro(null);
    setMensagem(null);
    setOcupado(true);
    try {
      await dados.salvarConfigSemana(c);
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
      <h1>Semana</h1>
    </>
  );

  if (!situacao || !form) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const { config, atual } = situacao;
  const parada = pausada(config);
  const ultimaPausa = config.pausas.at(-1);

  function salvar(e: Event) {
    e.preventDefault();
    if (!form) return;
    const lido = ler(form, config);
    if (typeof lido === 'string') {
      setMensagem(null);
      setErro(lido);
      return;
    }
    void gravar(lido, 'Metas salvas. Valem para a semana atual e as próximas.');
  }

  const mudarMeta = (i: number, mudanca: Partial<LinhaMeta>) =>
    setForm({ ...form, metas: form.metas.map((m, j) => (j === i ? { ...m, ...mudanca } : m)) });

  return (
    <main class="avisos">
      {cabecalho}
      <p>
        A sequência é de semanas, não de dias: descanso faz parte do plano. Uma semana é cumprida quando cada meta tem tarefas da frente (a
        #etiqueta no título) concluídas no número de dias pedido. Férias e pausa congelam a semana: ela não quebra a sequência.
      </p>

      <section class="estado-avisos" aria-label="Situação da semana">
        {config.ligada ? (
          <>
            <p class="estado-avisos-texto">
              <strong>{parada ? 'Semana pausada.' : 'Semana ligada.'}</strong> {descreverSequencia(situacao.sequencia)}
            </p>
            {parada && ultimaPausa && <p class="dica">Em pausa desde {diaCurto(ultimaPausa.de)}: nada conta nem quebra.</p>}
            <p class="estado-avisos-texto">
              Esta semana ({diaCurto(atual.inicio)} a domingo){atual.estado === 'cumprida' ? ': cumprida! 🏁' : ':'}
            </p>
            <ul class="lista-ia">
              {atual.metas.map((m) => (
                <li key={m.etiqueta}>
                  {m.feitos >= m.vezes ? '✅' : '⬜'} {descreverMeta(m)}
                </li>
              ))}
            </ul>
            {atual.congelados > 0 && atual.estado !== 'cumprida' && (
              <p class="dica">
                Esta semana tem dias congelados (férias, pausa ou antes de ligar): se não fechar, fica congelada, sem quebrar a sequência.
              </p>
            )}
          </>
        ) : (
          <p class="estado-avisos-texto">
            <strong>Semana desligada.</strong> Ligue para contar a sequência a partir de hoje.
          </p>
        )}
        <div class="botoes">
          <button
            type="button"
            class={config.ligada ? 'secundario' : 'principal'}
            disabled={ocupado}
            onClick={() =>
              void gravar(
                { ...config, ligada: !config.ligada },
                config.ligada ? 'Semana desligada. As semanas fechadas ficam guardadas.' : 'Semana ligada. A contagem começa hoje.',
              )
            }
          >
            {config.ligada ? 'Desligar' : 'Ligar a semana'}
          </button>
          {config.ligada && (
            <button
              type="button"
              class="secundario"
              disabled={ocupado}
              onClick={() =>
                void gravar(
                  alternarPausa(config, hoje()),
                  parada ? 'Pausa encerrada. Hoje ainda conta como pausa.' : 'Semana pausada a partir de hoje.',
                )
              }
            >
              {parada ? 'Retomar' : 'Pausar'}
            </button>
          )}
        </div>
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
        <h2>Metas</h2>
        <p class="dica">
          Ex.: #estudo em 4 dias úteis e #peca em 1 dia. Conta cada dia com pelo menos uma tarefa da frente concluída (até{' '}
          {maxVezes('uteis')} dias úteis ou {maxVezes('todos')} dias na semana).
        </p>
        {form.metas.map((m, i) => (
          <div class="meta-semana" key={i}>
            <span>
              <label class="rotulo-aviso" for={`meta-etiqueta-${i}`}>
                Etiqueta
              </label>
              <input
                id={`meta-etiqueta-${i}`}
                value={m.etiqueta}
                placeholder="#estudo"
                autoCapitalize="none"
                spellcheck={false}
                onInput={(e) => mudarMeta(i, { etiqueta: e.currentTarget.value })}
              />
            </span>
            <span>
              <label class="rotulo-aviso" for={`meta-vezes-${i}`}>
                Dias
              </label>
              <input
                id={`meta-vezes-${i}`}
                inputMode="numeric"
                value={m.vezes}
                onInput={(e) => mudarMeta(i, { vezes: e.currentTarget.value })}
              />
            </span>
            <span>
              <label class="rotulo-aviso" for={`meta-dias-${i}`}>
                Contam
              </label>
              <select id={`meta-dias-${i}`} value={m.dias} onChange={(e) => mudarMeta(i, { dias: e.currentTarget.value as DiasDaMeta })}>
                <option value="uteis">dias úteis</option>
                <option value="todos">todos os dias</option>
              </select>
            </span>
            <button
              type="button"
              class="acao-bloco"
              aria-label={`Remover a meta ${m.etiqueta || i + 1}`}
              onClick={() => setForm({ ...form, metas: form.metas.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          class="secundario"
          disabled={form.metas.length >= MAX_METAS}
          onClick={() => setForm({ ...form, metas: [...form.metas, { etiqueta: '', vezes: '1', dias: 'todos' }] })}
        >
          Nova meta
        </button>

        <h2>Aviso de domingo</h2>
        <label class="rotulo-aviso" for="semana-aviso">
          Horário (vazio: sem aviso)
        </label>
        <input id="semana-aviso" type="time" value={form.aviso} onInput={(e) => setForm({ ...form, aviso: e.currentTarget.value })} />
        <p class="dica">Sai com os avisos ligados (🔔 Avisos), menos nas férias e na pausa.</p>
        <button type="submit" class="principal" disabled={ocupado}>
          Salvar metas
        </button>
      </form>

      {situacao.fechadas.length > 0 && (
        <section class="config-avisos" aria-label="Semanas anteriores">
          <h2>Semanas anteriores</h2>
          <ul class="lista-ia">
            {[...situacao.fechadas]
              .reverse()
              .slice(0, 12)
              .map((s) => (
                <li key={s.inicio}>
                  {diaCurto(s.inicio)}: {ESTADO[s.estado]}
                </li>
              ))}
          </ul>
        </section>
      )}
    </main>
  );
}
