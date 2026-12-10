import {
  type BlocoRotina,
  type ConfigRotina,
  descreverBloco,
  descreverDuracao,
  descreverRecorrencia,
  lerDuracao,
  lerHora,
  lerRecorrencia,
  MAX_BLOCOS,
  rotinaDoYaml,
  rotinaParaYaml,
  validarBloco,
} from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { PermissaoAgenda } from './agenda.ts';
import { enviarArquivo } from './compartilhar.ts';
import type { Dados } from './dados.ts';
import type { CalendarioRotina, ResultadoRotina } from './rotina.ts';

/** O bloco no formulário, como a pessoa escreve. */
interface Rascunho {
  readonly id: string | null;
  readonly titulo: string;
  readonly quando: string;
  readonly hora: string;
  readonly duracao: string;
}

const NOVO: Rascunho = { id: null, titulo: '', quando: '', hora: '', duracao: '1h' };

const novoId = () => `bloco-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** O que a sincronização fez, em uma frase. */
function contar(r: ResultadoRotina | null): string | null {
  if (!r) return null;
  switch (r.estado) {
    case 'desligada':
      return null;
    case 'sem-permissao':
      return 'O Android não deixa mais o app escrever na agenda.';
    case 'falhou':
      return `Não foi possível atualizar o calendário Rotina: ${r.erro}`;
    case 'ok':
      if (r.criados === 0 && r.apagados === 0) return 'O calendário Rotina já estava em dia.';
      return `Calendário Rotina atualizado: ${r.criados} ${r.criados === 1 ? 'evento novo' : 'eventos novos'}, ${r.apagados} ${r.apagados === 1 ? 'removido' : 'removidos'}.`;
  }
}

/**
 * Rotina (#12): blocos que se repetem e viram eventos no calendário "Rotina" do aparelho.
 * Editar não pede permissão nenhuma; ligar pede ao Android a de agenda, depois de dizer para
 * que ela serve.
 */
export function Rotina({
  dados,
  calendario,
  sincronizar,
}: {
  dados: Dados;
  calendario: CalendarioRotina;
  sincronizar: () => Promise<ResultadoRotina | null>;
}) {
  const [config, setConfig] = useState<ConfigRotina | null>(null);
  const [permissao, setPermissao] = useState<PermissaoAgenda | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [importando, setImportando] = useState<BlocoRotina[] | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const [c, p] = await Promise.all([dados.configRotina(), calendario.permissao()]);
    setConfig(c);
    setPermissao(p);
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir a rotina.'));
  }, [dados, calendario]);

  /** Roda, recarrega e mostra o que aconteceu; erros viram a mensagem da tela. */
  async function executar(acao: () => Promise<string | null>): Promise<boolean> {
    setErro(null);
    setMensagem(null);
    setOcupado(true);
    try {
      const texto = await acao();
      await carregar();
      setMensagem(texto);
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return false;
    } finally {
      setOcupado(false);
    }
  }

  /** Grava os blocos e, com a rotina ligada, espera o calendário acompanhar. */
  async function gravarBlocos(blocos: readonly BlocoRotina[], texto: string): Promise<string> {
    if (!config) return texto;
    await dados.salvarConfigRotina({ ...config, blocos });
    if (!config.ligada) return texto;
    const feito = contar(await sincronizar());
    return feito ? `${texto} ${feito}` : texto;
  }

  function ligar() {
    if (!config) return;
    void executar(async () => {
      const p = permissao === 'concedida' ? permissao : await calendario.pedirPermissao();
      if (p !== 'concedida') {
        return 'O Android não deu permissão para usar a agenda. Se ele não perguntar de novo, permita “Agenda” nas configurações do app no Android.';
      }
      await dados.salvarConfigRotina({ ...config, ligada: true });
      const r = await sincronizar();
      return r?.estado === 'ok' ? `Rotina ligada: ${r.eventos} ${r.eventos === 1 ? 'evento' : 'eventos'} no calendário Rotina.` : contar(r);
    });
  }

  function desligar() {
    if (!config) return;
    void executar(async () => {
      if (permissao === 'concedida') await calendario.apagar();
      await dados.salvarConfigRotina({ ...config, ligada: false });
      return 'Rotina desligada. O calendário Rotina saiu do celular; os blocos continuam salvos aqui.';
    });
  }

  function salvarRascunho(e: Event) {
    e.preventDefault();
    if (!config || !rascunho) return;
    const repete = lerRecorrencia(rascunho.quando);
    if (!repete) {
      setErro('Não entendi quando o bloco se repete. Exemplos: “nos dias úteis”, “todo sábado”, “toda 1ª segunda do mês”.');
      return;
    }
    const hora = lerHora(rascunho.hora);
    if (!hora) {
      setErro('Escolha a hora do bloco.');
      return;
    }
    const duracao = lerDuracao(rascunho.duracao);
    if (duracao === null) {
      setErro('Não entendi a duração. Exemplos: “1h”, “1h30”, “45min”.');
      return;
    }
    const bloco: BlocoRotina = { id: rascunho.id ?? novoId(), titulo: rascunho.titulo.trim(), repete, hora, duracao };
    const invalido = validarBloco(bloco);
    if (invalido) {
      setErro(invalido);
      return;
    }
    const blocos = rascunho.id ? config.blocos.map((b) => (b.id === rascunho.id ? bloco : b)) : [...config.blocos, bloco];
    void executar(() => gravarBlocos(blocos, rascunho.id ? `Bloco salvo: ${bloco.titulo}.` : `Bloco criado: ${bloco.titulo}.`)).then(
      (ok) => {
        if (ok) setRascunho(null);
      },
    );
  }

  function remover(b: BlocoRotina) {
    if (!config) return;
    void executar(() =>
      gravarBlocos(
        config.blocos.filter((x) => x.id !== b.id),
        `Bloco removido: ${b.titulo}.`,
      ),
    );
  }

  async function lerArquivo(arquivo: File | undefined) {
    setErro(null);
    setMensagem(null);
    setImportando(null);
    if (!arquivo) return;
    const lido = rotinaDoYaml(await arquivo.text(), novoId);
    if (lido.ok) setImportando(lido.blocos);
    else setErro(lido.erro);
  }

  const cabecalho = (
    <>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Rotina</h1>
    </>
  );

  if (!config || !permissao) {
    return (
      <main class="avisos">
        {cabecalho}
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const ligada = config.ligada && permissao === 'concedida';
  const entendido = rascunho ? lerRecorrencia(rascunho.quando) : null;
  return (
    <main class="avisos">
      {cabecalho}
      <p>
        Blocos que se repetem (“Estudo, nos dias úteis às 21:00, 1h”). Com a rotina ligada, eles viram eventos num calendário “Rotina”, que
        aparece no app de calendário e na agenda do My Board.
      </p>

      <section class="estado-avisos" aria-label="O que o app faz com o calendário">
        <h2>O que o app faz com o calendário</h2>
        <ul class="lista-ia">
          <li>Cria um calendário “Rotina” só neste celular: ele não vai para a nuvem nem para a sua conta Google.</li>
          <li>Escreve só nesse calendário. Os seus outros calendários não mudam.</li>
          <li>
            Para isso, o Android pede a permissão “Agenda” (ler e escrever): ele não tem uma permissão para um calendário só. O app lê o
            “Rotina” para não duplicar eventos.
          </li>
          <li>Nas férias (em 🔔 Avisos) ou num dia com um evento “Férias” na agenda, a rotina fica suspensa.</li>
          <li>Os eventos vão até oito semanas à frente e são refeitos sempre que você abre o app.</li>
        </ul>
      </section>

      {ligada ? (
        <div class="estado-avisos">
          <p class="estado-avisos-texto">
            <strong>Rotina ligada.</strong> Os blocos estão no calendário Rotina.
          </p>
          <button type="button" class="secundario" disabled={ocupado} onClick={desligar}>
            Desligar rotina
          </button>
        </div>
      ) : (
        <div class="estado-avisos">
          {config.ligada && <p class="estado-avisos-texto">A rotina está ligada, mas o Android não deixa mais o app usar a agenda.</p>}
          <button type="button" class="principal" disabled={ocupado || config.blocos.length === 0} onClick={ligar}>
            {config.ligada ? 'Pedir a permissão de novo' : 'Ligar rotina'}
          </button>
          {config.blocos.length === 0 && <p class="dica">Crie um bloco antes de ligar.</p>}
          {config.ligada && (
            <button type="button" class="secundario" disabled={ocupado} onClick={desligar}>
              Desligar rotina
            </button>
          )}
        </div>
      )}

      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {mensagem}
      </p>

      <section aria-label="Blocos da rotina">
        <h2>Blocos</h2>
        {config.blocos.length === 0 ? (
          <p class="dica">Nenhum bloco ainda.</p>
        ) : (
          <ul>
            {config.blocos.map((b) => (
              <li key={b.id} class="tarefa bloco">
                <span class="titulo">
                  {b.titulo}
                  <span class="data"> · {descreverBloco(b)}</span>
                </span>
                <button
                  type="button"
                  class="acao-bloco"
                  disabled={ocupado}
                  aria-label={`Editar ${b.titulo}`}
                  onClick={() => {
                    setErro(null);
                    setRascunho({
                      id: b.id,
                      titulo: b.titulo,
                      quando: descreverRecorrencia(b.repete),
                      hora: b.hora,
                      duracao: descreverDuracao(b.duracao),
                    });
                  }}
                >
                  ✎
                </button>
                <button type="button" class="acao-bloco" disabled={ocupado} aria-label={`Remover ${b.titulo}`} onClick={() => remover(b)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {rascunho ? (
        <form class="config-avisos" onSubmit={salvarRascunho}>
          <h2>{rascunho.id ? 'Editar bloco' : 'Novo bloco'}</h2>
          <label class="rotulo-aviso" for="bloco-titulo">
            Nome
          </label>
          <input
            id="bloco-titulo"
            value={rascunho.titulo}
            placeholder="Estudo"
            onInput={(e) => setRascunho({ ...rascunho, titulo: e.currentTarget.value })}
          />
          <label class="rotulo-aviso" for="bloco-quando">
            Quando se repete
          </label>
          <input
            id="bloco-quando"
            value={rascunho.quando}
            placeholder="nos dias úteis"
            onInput={(e) => setRascunho({ ...rascunho, quando: e.currentTarget.value })}
          />
          <p class="dica" aria-live="polite">
            {rascunho.quando.trim() === ''
              ? 'Ex.: “todo dia”, “nos dias úteis”, “toda segunda e quarta”, “todo dia 15”, “toda 1ª segunda do mês”.'
              : entendido
                ? `Entendi: ${descreverRecorrencia(entendido)}.`
                : 'Ainda não entendi.'}
          </p>
          <div class="campos-bloco">
            <span>
              <label class="rotulo-aviso" for="bloco-hora">
                Hora
              </label>
              <input
                id="bloco-hora"
                type="time"
                value={rascunho.hora}
                onInput={(e) => setRascunho({ ...rascunho, hora: e.currentTarget.value })}
              />
            </span>
            <span>
              <label class="rotulo-aviso" for="bloco-duracao">
                Duração
              </label>
              <input
                id="bloco-duracao"
                value={rascunho.duracao}
                placeholder="1h"
                onInput={(e) => setRascunho({ ...rascunho, duracao: e.currentTarget.value })}
              />
            </span>
          </div>
          <div class="botoes">
            <button type="submit" class="principal" disabled={ocupado}>
              Salvar bloco
            </button>
            <button type="button" class="secundario" disabled={ocupado} onClick={() => setRascunho(null)}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          class="secundario novo-bloco"
          disabled={ocupado || config.blocos.length >= MAX_BLOCOS}
          onClick={() => {
            setErro(null);
            setMensagem(null);
            setRascunho(NOVO);
          }}
        >
          Novo bloco
        </button>
      )}

      <section class="config-avisos arquivo-rotina">
        <h2>Arquivo</h2>
        <p class="dica">
          A rotina como texto (YAML), para guardar, editar no computador ou levar para outro celular. Ela também vai no backup.
        </p>
        <button
          type="button"
          class="secundario"
          disabled={ocupado || config.blocos.length === 0}
          onClick={() =>
            void executar(async () => {
              await enviarArquivo('rotina-my-board.yaml', rotinaParaYaml(config.blocos), 'Rotina do My Board');
              return null;
            })
          }
        >
          Exportar rotina
        </button>
        <label class="rotulo-aviso" for="rotina-arquivo">
          Importar de um arquivo (.yaml)
        </label>
        <input id="rotina-arquivo" type="file" disabled={ocupado} onChange={(e) => void lerArquivo(e.currentTarget.files?.[0])} />
        {importando && (
          <section class="estado-avisos" aria-label="Confirmar importação">
            <p class="estado-avisos-texto">
              O arquivo tem {importando.length} {importando.length === 1 ? 'bloco' : 'blocos'}. Importar troca{' '}
              {config.blocos.length === 0
                ? 'a rotina vazia'
                : config.blocos.length === 1
                  ? 'o bloco de agora'
                  : `os ${config.blocos.length} blocos de agora`}{' '}
              por eles
              {config.ligada ? ', e o calendário Rotina acompanha' : ''}.
            </p>
            <ul class="lista-ia">
              {importando.map((b) => (
                <li key={b.id}>
                  {b.titulo} · {descreverBloco(b)}
                </li>
              ))}
            </ul>
            <div class="botoes">
              <button
                type="button"
                class="principal"
                disabled={ocupado}
                onClick={() => {
                  const blocos = importando;
                  void executar(() =>
                    gravarBlocos(blocos, `Rotina importada: ${blocos.length} ${blocos.length === 1 ? 'bloco' : 'blocos'}.`),
                  ).then((ok) => ok && setImportando(null));
                }}
              >
                Trocar a rotina
              </button>
              <button type="button" class="secundario" disabled={ocupado} onClick={() => setImportando(null)}>
                Cancelar
              </button>
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
