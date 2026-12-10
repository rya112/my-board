import type { ConfigAgenda } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { Agenda as AgendaDoAparelho, Calendario, PermissaoAgenda } from './agenda.ts';
import type { Dados } from './dados.ts';

/**
 * Agenda (#11): desligada por padrão. Ligar pede ao Android a permissão de ler o calendário,
 * depois de dizer para que ela serve. A pessoa escolhe quais calendários entram.
 */
export function Agenda({ dados, agenda }: { dados: Dados; agenda: AgendaDoAparelho }) {
  const [config, setConfig] = useState<ConfigAgenda | null>(null);
  const [permissao, setPermissao] = useState<PermissaoAgenda | null>(null);
  const [calendarios, setCalendarios] = useState<Calendario[] | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const [c, p] = await Promise.all([dados.configAgenda(), agenda.permissao()]);
    setConfig(c);
    setPermissao(p);
    setCalendarios(c.ligada && p === 'concedida' ? await agenda.calendarios() : null);
  }

  useEffect(() => {
    carregar().catch(() => setErro('Não foi possível abrir a configuração da agenda.'));
  }, [dados, agenda]);

  async function executar(acao: () => Promise<string | null>) {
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

  function ligar() {
    if (!config) return;
    void executar(async () => {
      const p = permissao === 'concedida' ? permissao : await agenda.pedirPermissao();
      if (p !== 'concedida') {
        return 'O Android não deu permissão para ler a agenda. Se ele não perguntar de novo, permita “Agenda” nas configurações do app no Android.';
      }
      await dados.salvarConfigAgenda({ ...config, ligada: true });
      return 'Agenda ligada.';
    });
  }

  function mostrar(id: string, sim: boolean) {
    if (!config) return;
    const ocultos = sim ? config.ocultos.filter((x) => x !== id) : [...config.ocultos, id];
    void executar(async () => {
      await dados.salvarConfigAgenda({ ...config, ocultos });
      return null;
    });
  }

  const cabecalho = (
    <>
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Agenda</h1>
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
  return (
    <main class="avisos">
      {cabecalho}
      <p>
        Com a agenda ligada, os compromissos do calendário do celular aparecem na tela Hoje e no resumo da manhã, junto com as tarefas. O
        app funciona normalmente sem ela.
      </p>

      <section class="estado-avisos" aria-label="O que o app faz com a agenda">
        <h2>O que o app faz com a agenda</h2>
        <ul class="lista-ia">
          <li>Só lê os eventos. Não cria, não muda e não apaga nada no seu calendário.</li>
          <li>Os eventos não saem do celular e não são guardados pelo app, nem no backup.</li>
          <li>Para ler, o Android pede a sua permissão (“Agenda”). Você pode tirá-la quando quiser nas configurações do Android.</li>
        </ul>
      </section>

      {ligada ? (
        <div class="estado-avisos">
          <p class="estado-avisos-texto">
            <strong>Agenda ligada.</strong>
          </p>
          <button
            type="button"
            class="secundario"
            disabled={ocupado}
            onClick={() =>
              void executar(async () => {
                await dados.salvarConfigAgenda({ ...config, ligada: false });
                return 'Agenda desligada. A permissão do Android continua dada até você tirá-la nas configurações do Android.';
              })
            }
          >
            Desligar agenda
          </button>
        </div>
      ) : (
        <div class="estado-avisos">
          {config.ligada && <p class="estado-avisos-texto">A agenda está ligada, mas o Android não deixa mais o app ler o calendário.</p>}
          <button type="button" class="principal" disabled={ocupado} onClick={ligar}>
            {config.ligada ? 'Pedir a permissão de novo' : 'Ligar agenda'}
          </button>
          {config.ligada && (
            <button
              type="button"
              class="secundario"
              disabled={ocupado}
              onClick={() =>
                void executar(async () => {
                  await dados.salvarConfigAgenda({ ...config, ligada: false });
                  return 'Agenda desligada.';
                })
              }
            >
              Desligar agenda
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

      {ligada && calendarios && (
        <fieldset class="config-avisos calendarios">
          <legend>
            <h2>Calendários</h2>
          </legend>
          {calendarios.length === 0 ? (
            <p class="dica">Nenhum calendário neste celular.</p>
          ) : (
            calendarios.map((c) => (
              <label key={c.id} class="calendario">
                <input
                  class="marca-calendario"
                  type="checkbox"
                  checked={!config.ocultos.includes(c.id)}
                  disabled={ocupado}
                  onChange={(e) => mostrar(c.id, e.currentTarget.checked)}
                />
                <span class="cor-calendario" style={{ background: c.cor }} aria-hidden="true" />
                <span>
                  {c.nome || '(sem nome)'}
                  {c.conta && c.conta !== c.nome && <span class="dica"> · {c.conta}</span>}
                </span>
              </label>
            ))
          )}
          <p class="dica">Os desmarcados não aparecem no app.</p>
        </fieldset>
      )}
    </main>
  );
}
