import { type ConfigXp, normalizarEtiqueta, validarConfigXp } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { Dados } from './dados.ts';

/** O formulário, como a pessoa escreve: campo vazio desliga a regra. */
interface Formulario {
  readonly p: string;
  readonly m: string;
  readonly g: string;
  readonly etiqueta: string;
  readonly bonus: string;
  readonly teto: string;
  readonly antiFarm: string;
}

function preencher(c: ConfigXp): Formulario {
  return {
    p: String(c.pontos.P),
    m: String(c.pontos.M),
    g: String(c.pontos.G),
    etiqueta: c.foco ? `#${c.foco.etiqueta}` : '',
    bonus: c.foco ? String(c.foco.bonus) : '50',
    teto: c.tetoDiario === null ? '' : String(c.tetoDiario),
    antiFarm: c.antiFarmMinutos === null ? '' : String(c.antiFarmMinutos),
  };
}

const numero = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : Number.NaN);
const opcional = (t: string) => (t.trim() === '' ? null : numero(t));

/** A configuração do formulário, ou a mensagem do que está errado. */
function ler(f: Formulario, ligado: boolean): ConfigXp | string {
  let foco: ConfigXp['foco'] = null;
  if (f.etiqueta.trim() !== '') {
    const etiqueta = normalizarEtiqueta(f.etiqueta);
    if (!etiqueta) return 'A etiqueta da frente em foco é uma palavra só, como #conteudo.';
    foco = { etiqueta, bonus: numero(f.bonus) };
  }
  const config: ConfigXp = {
    ligado,
    pontos: { P: numero(f.p), M: numero(f.m), G: numero(f.g) },
    foco,
    tetoDiario: opcional(f.teto),
    antiFarmMinutos: opcional(f.antiFarm),
  };
  return validarConfigXp(config) ?? config;
}

/**
 * Motor de XP (#14): quanto vale cada conclusão. Cada regra pode ser desligada, e nenhuma
 * tira pontos por atraso.
 */
export function Xp({ dados }: { dados: Dados }) {
  const [config, setConfig] = useState<ConfigXp | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [saldo, setSaldo] = useState<{ hoje: number; total: number } | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const [c, s] = await Promise.all([dados.configXp(), dados.saldoXp()]);
    setConfig(c);
    setForm(preencher(c));
    setSaldo(s);
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir a configuração do XP.'));
  }, [dados]);

  async function gravar(c: ConfigXp, texto: string) {
    setErro(null);
    setMensagem(null);
    setOcupado(true);
    try {
      await dados.salvarConfigXp(c);
      await carregar();
      setMensagem(texto);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  function salvar(e: Event) {
    e.preventDefault();
    if (!config || !form) return;
    const lido = ler(form, config.ligado);
    if (typeof lido === 'string') {
      setMensagem(null);
      setErro(lido);
      return;
    }
    void gravar(lido, 'Regras salvas. Valem para as próximas conclusões.');
  }

  const cabecalho = (
    <>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>XP</h1>
    </>
  );

  if (!config || !form || !saldo) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const campo = (id: keyof Formulario, rotulo: string, extra: Record<string, unknown> = {}) => (
    <span>
      <label class="rotulo-aviso" for={`xp-${id}`}>
        {rotulo}
      </label>
      <input
        id={`xp-${id}`}
        inputMode="numeric"
        value={form[id]}
        onInput={(e) => setForm({ ...form, [id]: e.currentTarget.value })}
        {...extra}
      />
    </span>
  );

  return (
    <main class="avisos">
      {cabecalho}
      <p>
        Cada tarefa concluída rende XP pelo esforço. Desfazer a conclusão tira o XP que ela rendeu. Atrasar nunca tira pontos: o XP só conta
        o que você fez.
      </p>

      <div class="estado-avisos">
        <p class="estado-avisos-texto">
          {config.ligado ? (
            <>
              <strong>XP ligado.</strong> Hoje: {saldo.hoje} XP · Total: {saldo.total} XP
            </>
          ) : (
            <strong>XP desligado.</strong>
          )}
        </p>
        <button
          type="button"
          class={config.ligado ? 'secundario' : 'principal'}
          disabled={ocupado}
          onClick={() =>
            void gravar(
              { ...config, ligado: !config.ligado },
              config.ligado ? 'XP desligado. O que você já ganhou fica guardado.' : 'XP ligado.',
            )
          }
        >
          {config.ligado ? 'Desligar XP' : 'Ligar XP'}
        </button>
      </div>

      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {mensagem}
      </p>

      <form class="config-avisos" onSubmit={salvar}>
        <h2>XP por esforço</h2>
        <div class="campos-xp">
          {campo('p', 'Pequeno (P)')}
          {campo('m', 'Médio (M)')}
          {campo('g', 'Grande (G)')}
        </div>

        <h2>Frente em foco</h2>
        <p class="dica">Tarefas com a etiqueta no título (“editar roteiro #conteudo”) rendem um bônus. Deixe vazio para não ter bônus.</p>
        <div class="campos-bloco">
          <span>
            <label class="rotulo-aviso" for="xp-etiqueta">
              Etiqueta
            </label>
            <input
              id="xp-etiqueta"
              value={form.etiqueta}
              placeholder="#conteudo"
              autoCapitalize="none"
              spellcheck={false}
              onInput={(e) => setForm({ ...form, etiqueta: e.currentTarget.value })}
            />
          </span>
          {campo('bonus', 'Bônus (%)')}
        </div>

        <h2>Limites</h2>
        <div class="campos-bloco">
          {campo('teto', 'Teto por dia (XP)', { placeholder: 'sem teto' })}
          {campo('antiFarm', 'Mínimo entre criar e concluir (min)', { placeholder: 'sem mínimo' })}
        </div>
        <p class="dica">
          O teto corta o XP do dia quando chega ao limite. O mínimo evita XP de tarefa criada e concluída na hora. Deixe vazio para
          desligar.
        </p>
        <button type="submit" class="principal" disabled={ocupado}>
          Salvar regras
        </button>
      </form>
    </main>
  );
}
