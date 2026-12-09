import { type ConfigIa, chaveIaValida, LIMITE_IA_MAX, MODELO_IA } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { Dados } from './dados.ts';
import type { Ia as IaDoAparelho } from './ia.ts';

/** Onde a pessoa cria a chave e põe um limite de gasto. */
export const CONSOLE_ANTHROPIC = 'https://platform.claude.com/settings/keys';

/**
 * Captura com IA (#41): desligada por padrão. Ligar pede a chave da própria pessoa e mostra
 * antes o que vai para a Anthropic.
 */
export function Ia({ dados, ia }: { dados: Dados; ia: IaDoAparelho }) {
  const [config, setConfig] = useState<ConfigIa | null>(null);
  const [temChave, setTemChave] = useState(false);
  const [pedidos, setPedidos] = useState(0);
  const [chave, setChave] = useState('');
  const [limite, setLimite] = useState('');
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const [c, tem, n] = await Promise.all([dados.configIa(), ia.temChave(), dados.pedidosIaHoje()]);
    setConfig(c);
    setTemChave(tem);
    setPedidos(n);
    setLimite(String(c.limiteDiario));
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir a configuração da IA.'));
  }, [dados, ia]);

  async function executar(acao: () => Promise<void>, texto: string | null) {
    setErro(null);
    setMensagem(null);
    setOcupado(true);
    try {
      await acao();
      await carregar();
      setMensagem(texto);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  function ligar(e: Event) {
    e.preventDefault();
    if (!config) return;
    const limpa = chave.trim();
    if (!temChave && !chaveIaValida(limpa)) {
      setErro('Essa não parece uma chave da API da Anthropic: ela começa com “sk-ant-”. Copie de novo do console da Anthropic.');
      return;
    }
    void executar(async () => {
      if (!temChave) await ia.salvarChave(limpa);
      setChave('');
      await dados.salvarConfigIa({ ...config, ligada: true });
    }, 'IA ligada.');
  }

  function salvarLimite(e: Event) {
    e.preventDefault();
    if (!config) return;
    void executar(() => dados.salvarConfigIa({ ...config, limiteDiario: Number(limite) }), 'Limite salvo.');
  }

  const cabecalho = (
    <>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>IA na captura</h1>
    </>
  );

  if (!ia.disponivel) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class="dica">A IA só funciona no app do celular. Aqui, a captura usa as regras do aparelho.</p>
      </main>
    );
  }
  if (!config) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const ligada = config.ligada && temChave;
  return (
    <main class="avisos">
      {cabecalho}
      <p>
        Com a IA, a captura entende anotações mais soltas (“academia toda segunda e quarta às 7”). Ela só propõe: nada é gravado sem a sua
        confirmação. Sem a IA, ou se ela falhar, a captura usa as regras do aparelho.
      </p>

      <section class="estado-avisos" aria-label="O que vai para a Anthropic">
        <h2>O que sai do celular</h2>
        <ul class="lista-ia">
          <li>
            O texto de cada anotação, e só ele, junto com a data de hoje. Vai para a Anthropic, a empresa do Claude (modelo {MODELO_IA}),
            com a sua chave e por conexão criptografada.
          </li>
          <li>Suas tarefas, ideias e o resto do app não saem do celular.</li>
          <li>Pela API, a Anthropic não usa os dados para treinar modelos, por padrão.</li>
          <li>
            Cada pedido é cobrado na sua conta da Anthropic. Crie a chave num workspace com limite de gasto mensal, no{' '}
            <a href={CONSOLE_ANTHROPIC}>console da Anthropic</a>.
          </li>
        </ul>
      </section>

      {ligada ? (
        <div class="estado-avisos">
          <p class="estado-avisos-texto">
            <strong>IA ligada.</strong> Hoje: {pedidos} de {config.limiteDiario} pedidos.
          </p>
          <button
            type="button"
            class="secundario"
            disabled={ocupado}
            onClick={() => void executar(() => dados.salvarConfigIa({ ...config, ligada: false }), 'IA desligada.')}
          >
            Desligar IA
          </button>
        </div>
      ) : (
        <form class="config-avisos" onSubmit={ligar}>
          {temChave ? (
            <p class="dica">A chave já está guardada neste celular.</p>
          ) : (
            <>
              {config.ligada && (
                <p class="dica">A IA estava ligada, mas a chave não está neste celular (ela não vai no backup). Cole a chave de novo.</p>
              )}
              <label class="rotulo-aviso" for="ia-chave">
                Chave da API da Anthropic
              </label>
              <input
                id="ia-chave"
                type="password"
                value={chave}
                autoComplete="off"
                spellcheck={false}
                placeholder="sk-ant-…"
                onInput={(e) => setChave(e.currentTarget.value)}
              />
              <p class="dica">Fica cifrada no cofre do Android (Keystore). O app não mostra a chave de novo e ela não vai no backup.</p>
            </>
          )}
          <button type="submit" class="principal" disabled={ocupado || (!temChave && !chave.trim())}>
            Ligar IA
          </button>
        </form>
      )}

      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {mensagem}
      </p>

      <form class="config-avisos" onSubmit={salvarLimite}>
        <h2>Limite por dia</h2>
        <label class="rotulo-aviso" for="ia-limite">
          Pedidos à IA por dia
        </label>
        <div class="prazo">
          <input
            id="ia-limite"
            type="number"
            inputMode="numeric"
            min={1}
            max={LIMITE_IA_MAX}
            value={limite}
            onInput={(e) => setLimite(e.currentTarget.value)}
          />
          <button type="submit" class="secundario" disabled={ocupado}>
            Salvar
          </button>
        </div>
        <p class="dica">Depois do limite, a captura usa as regras do aparelho até o dia seguinte.</p>
      </form>

      {temChave && (
        <section class="config-avisos">
          <h2>Chave</h2>
          <button
            type="button"
            class="perigo"
            disabled={ocupado}
            onClick={() =>
              void executar(async () => {
                await ia.apagarChave();
                await dados.salvarConfigIa({ ...config, ligada: false });
              }, 'Chave apagada deste celular.')
            }
          >
            Apagar a chave
          </button>
          <p class="dica">Apaga do cofre do Android e desliga a IA. Para cancelar de vez, revogue a chave no console da Anthropic.</p>
        </section>
      )}
    </main>
  );
}
