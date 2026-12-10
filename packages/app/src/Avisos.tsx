import { AVISOS_PADRAO, type AvisoPlanejado, type ConfigAvisos, diaCurto, horaNoFuso, planejarAvisos } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { EventosAPartirDe } from './agenda.ts';
import type { Permissao } from './avisos/aparelho.ts';
import type { Dados } from './dados.ts';

/** Permissão de notificação do Android; ausente no navegador. */
export interface Permissoes {
  ver(): Promise<Permissao>;
  pedir(): Promise<Permissao>;
}

const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const COMO_PERMITIR = 'Para ligar, abra Configurações › Apps › My Board › Notificações, permita, e toque em “Ligar avisos” de novo.';

const NOME_DO_AVISO: Record<AvisoPlanejado['tipo'], string> = {
  manha: 'Resumo da manhã',
  noite: 'Check-in da noite',
  semana: 'Fechamento da semana',
};

function descrever(a: AvisoPlanejado, hoje: string): string {
  const quando = a.dia === hoje ? 'hoje' : diaCurto(a.dia);
  return `${NOME_DO_AVISO[a.tipo]}, ${quando} às ${a.hora}`;
}

/** Horários do resumo da manhã e do check-in da noite, férias e a permissão do Android. */
export function Avisos({
  dados,
  permissoes,
  eventos = async () => [],
}: {
  dados: Dados;
  permissoes: Permissoes | null;
  /** A agenda do aparelho (#11), que entra no resumo da manhã. */
  eventos?: EventosAPartirDe;
}) {
  const [salvo, setSalvo] = useState<ConfigAvisos | null>(null);
  const [permissao, setPermissao] = useState<Permissao | null>(null);
  const [proximo, setProximo] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Formulário (texto vazio = desligado).
  const [manha, setManha] = useState('');
  const [noite, setNoite] = useState('');
  const [feriasDe, setFeriasDe] = useState('');
  const [feriasAte, setFeriasAte] = useState('');

  function preencher(c: ConfigAvisos) {
    setSalvo(c);
    setManha(c.manha ?? '');
    setNoite(c.noite ?? '');
    setFeriasDe(c.ferias?.de ?? '');
    setFeriasAte(c.ferias?.ate ?? '');
  }

  async function atualizarProximo(c: ConfigAvisos) {
    const hoje = await dados.hoje();
    const doCalendario = await eventos(hoje.dia);
    const [a] = planejarAvisos({
      config: c,
      hoje: hoje.dia,
      agora: horaNoFuso(new Date(), fuso()),
      tarefas: [...hoje.abertas, ...hoje.proximas, ...hoje.semPrazo],
      recorrentes: hoje.recorrentes,
      eventos: doCalendario,
      fuso: fuso(),
    });
    setProximo(a ? descrever(a, hoje.dia) : null);
  }

  useEffect(() => {
    void (async () => {
      try {
        const c = await dados.avisos();
        preencher(c);
        if (permissoes) setPermissao(await permissoes.ver());
        await atualizarProximo(c);
      } catch {
        setErro('Não foi possível abrir a configuração dos avisos.');
      }
    })();
  }, [dados]);

  /** `texto`: o que a linha de status diz depois (ligar e desligar já mudam o cartão). */
  async function gravar(c: ConfigAvisos, texto: string | null): Promise<boolean> {
    setErro(null);
    try {
      await dados.salvarAvisos(c);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return false;
    }
    preencher(c);
    setMensagem(texto);
    await atualizarProximo(c).catch(() => setProximo(null));
    return true;
  }

  async function ligar() {
    if (!salvo) return;
    setMensagem(null);
    if (permissoes) {
      let p = await permissoes.ver();
      if (p !== 'concedida') p = await permissoes.pedir();
      setPermissao(p);
      if (p !== 'concedida') {
        setErro(`O Android não deixou o My Board mostrar notificações. ${COMO_PERMITIR}`);
        return;
      }
    }
    await gravar({ ...salvo, ligados: true }, null);
  }

  function formulario(): ConfigAvisos | null {
    if (!salvo) return null;
    if (Boolean(feriasDe) !== Boolean(feriasAte)) {
      setErro('Preencha o começo e o fim das férias, ou deixe os dois em branco.');
      return null;
    }
    return {
      ...salvo,
      manha: manha || null,
      noite: noite || null,
      ferias: feriasDe && feriasAte ? { de: feriasDe, ate: feriasAte } : null,
    };
  }

  if (!salvo) {
    return (
      <main>
        <a class="voltar" href="#hoje">
          ← Hoje
        </a>
        <h1>Avisos</h1>
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      </main>
    );
  }

  const semPermissao = salvo.ligados && permissoes !== null && permissao !== null && permissao !== 'concedida';

  return (
    <main class="avisos">
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Avisos</h1>
      <p>
        De manhã, o My Board avisa o que vence no dia. À noite, o que ficou em aberto, com botões para concluir ou passar para amanhã. Os
        avisos são agendados neste celular e nada sai dele.
      </p>

      {salvo.ligados ? (
        <div class="estado-avisos">
          <p class="estado-avisos-texto">
            <strong>Avisos ligados.</strong> {proximo ? `Próximo: ${proximo}.` : 'Nenhum aviso nos próximos dias.'}
          </p>
          <button type="button" class="secundario" onClick={() => void gravar({ ...salvo, ligados: false }, null)}>
            Desligar avisos
          </button>
        </div>
      ) : (
        <div class="estado-avisos">
          <p class="estado-avisos-texto">
            Para avisar, o My Board precisa da permissão de mostrar notificações. O Android pergunta quando você ligar os avisos.
          </p>
          <button type="button" class="principal" onClick={() => void ligar()}>
            Ligar avisos
          </button>
        </div>
      )}

      {semPermissao && (
        <p class="erro" role="alert">
          Os avisos estão ligados, mas o Android não deixa o My Board mostrar notificações. {COMO_PERMITIR}
        </p>
      )}
      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {mensagem}
      </p>

      <form
        class="config-avisos"
        onSubmit={(e) => {
          e.preventDefault();
          const c = formulario();
          if (c) void gravar(c, 'Salvo.');
        }}
      >
        <h2>Horários</h2>
        <label class="rotulo-aviso" for="aviso-manha">
          Resumo da manhã
        </label>
        <div class="prazo">
          <input id="aviso-manha" type="time" value={manha} onInput={(e) => setManha(e.currentTarget.value)} />
          <button type="button" class="secundario" disabled={!manha} onClick={() => setManha('')}>
            Não mandar
          </button>
        </div>
        <label class="rotulo-aviso" for="aviso-noite">
          Check-in da noite
        </label>
        <div class="prazo">
          <input id="aviso-noite" type="time" value={noite} onInput={(e) => setNoite(e.currentTarget.value)} />
          <button type="button" class="secundario" disabled={!noite} onClick={() => setNoite('')}>
            Não mandar
          </button>
        </div>
        <p class="dica">
          Padrão: {AVISOS_PADRAO.manha} e {AVISOS_PADRAO.noite}. O check-in só sai se ficou algo em aberto.
        </p>

        <h2>Férias</h2>
        <p class="dica">Nesse período nenhum aviso sai.</p>
        <label class="rotulo-aviso" for="ferias-de">
          De
        </label>
        <input id="ferias-de" type="date" value={feriasDe} onInput={(e) => setFeriasDe(e.currentTarget.value)} />
        <label class="rotulo-aviso" for="ferias-ate">
          Até
        </label>
        <input id="ferias-ate" type="date" value={feriasAte} onInput={(e) => setFeriasAte(e.currentTarget.value)} />
        <button
          type="button"
          class="secundario"
          disabled={!feriasDe && !feriasAte}
          onClick={() => {
            setFeriasDe('');
            setFeriasAte('');
          }}
        >
          Sem férias
        </button>

        <button type="submit" class="principal">
          Salvar
        </button>
      </form>

      <details class="bateria">
        <summary>Os avisos não chegam?</summary>
        <p>
          Alguns celulares fecham apps em segundo plano para poupar bateria, e o aviso não sai. Em Configurações › Apps › My Board ›
          Bateria, escolha <strong>Sem restrições</strong>. Na Xiaomi e na POCO, ligue também o <strong>Início automático</strong>. Na
          Samsung, tire o My Board dos apps em suspensão.
        </p>
        <p>Sem o alarme exato, o Android pode atrasar o aviso em alguns minutos. Isso é normal.</p>
        <p>Se você mudar de fuso horário, os avisos se ajustam na próxima vez que abrir o app.</p>
      </details>
    </main>
  );
}
