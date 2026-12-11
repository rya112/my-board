import { type ConfigBackup, lembrarBackup, type Proposta, somarDias, type XpDaConclusao } from '@my-board/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AgendaDeHoje } from './agenda.ts';
import { type ResultadoDaAcao, textoConcluida } from './avisos/acoes.ts';
import { Captura, type Compartilhado } from './Captura.tsx';
import {
  type Acoes,
  Aviso,
  BarraConfirmar,
  BarraDesfazer,
  Cabecalho,
  Feitas,
  Secao,
  SecaoAgenda,
  SecaoRecorrentes,
} from './componentes.tsx';
import { DoSubprojetos } from './DoSubprojetos.tsx';
import type { Dados } from './dados.ts';
import { adiarLocal, concluirLocal, editarLocal, removerLocal, separar, vazio } from './estado.ts';
import { type Ia, interpretarCaptura, semIa } from './ia.ts';
import type { Subprojetos } from './subprojetos.ts';
import type { Hoje, Tarefa } from './tipos.ts';

/** Página das versões publicadas: o app não consulta nada, quem abre é o navegador. */
export const PAGINA_VERSOES = 'https://github.com/rya112/my-board/releases';

/** A versão instalada; nas publicadas, o link para ver se há uma mais nova. */
function Versao() {
  if (!/^v\d+\.\d+\.\d+$/.test(__BUILD__)) return <>{__BUILD__}</>;
  return (
    <a href={PAGINA_VERSOES} aria-label={`Versão ${__BUILD__.slice(1)}: ver se há uma mais nova no GitHub`}>
      {__BUILD__}
    </a>
  );
}

/** Quanto tempo a barra "Desfazer" fica na tela. */
export const TEMPO_DESFAZER_MS = 6000;

interface Desfazer {
  readonly texto: string;
  /** Sem ela, a barra só informa. */
  readonly acao?: () => Promise<void>;
}

/** O resultado de um botão tocado numa notificação; `n` muda a cada toque. */
export interface DaNotificacao {
  readonly resultado: ResultadoDaAcao;
  readonly n: number;
}

export function App({
  dados,
  ia = semIa,
  compartilhado,
  compartilhadoUsado,
  notificacao,
  agendaDoDia,
  subprojetos,
}: {
  dados: Dados;
  /** A IA da captura (#41); sem ela, só as regras do aparelho. */
  ia?: Ia;
  compartilhado?: Compartilhado | null;
  compartilhadoUsado?: () => void;
  notificacao?: DaNotificacao | null;
  /** A agenda do aparelho (#11) num dia; sem ela, a tela não mostra eventos. */
  agendaDoDia?: (dia: string) => Promise<AgendaDeHoje>;
  /** Os subprojetos (#18): cards e sugestões dos ligados. */
  subprojetos?: Subprojetos;
}) {
  const [hoje, setHoje] = useState<Hoje | null>(null);
  const [backup, setBackup] = useState<ConfigBackup | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [desfazer, setDesfazer] = useState<Desfazer | null>(null);
  // Ação em lote pedida pela notificação, esperando o "sim" da pessoa.
  const [lote, setLote] = useState<ResultadoDaAcao | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [agenda, setAgenda] = useState<AgendaDeHoje | null>(null);
  const dia = hoje?.dia;

  // A agenda muda fora do app: lê de novo ao voltar para ele.
  useEffect(() => {
    if (!dia || !agendaDoDia) return;
    let vivo = true;
    const ler = () =>
      agendaDoDia(dia).then(
        (a) => vivo && setAgenda(a),
        () => vivo && setAgenda({ estado: 'falhou' }),
      );
    void ler();
    const voltou = () => {
      if (document.visibilityState === 'visible') void ler();
    };
    document.addEventListener('visibilitychange', voltou);
    return () => {
      vivo = false;
      document.removeEventListener('visibilitychange', voltou);
    };
  }, [dia, agendaDoDia]);

  async function carregar() {
    try {
      setHoje(await dados.hoje());
    } catch {
      setErro('Não foi possível abrir as tarefas.');
    }
  }

  useEffect(() => {
    void carregar();
    dados.configBackup().then(setBackup, () => setBackup(null));
    return () => clearTimeout(temporizador.current);
  }, [dados]);

  function oferecerDesfazer(texto: string, acao?: () => Promise<void>) {
    clearTimeout(temporizador.current);
    setDesfazer({ texto, ...(acao ? { acao } : {}) });
    temporizador.current = setTimeout(() => setDesfazer(null), TEMPO_DESFAZER_MS);
  }

  // Um botão da notificação já mexeu no banco: recarrega e mostra o que fez.
  useEffect(() => {
    if (!notificacao) return;
    void carregar();
    if (notificacao.resultado.confirmar) {
      clearTimeout(temporizador.current);
      setDesfazer(null);
      setLote(notificacao.resultado);
    } else {
      setLote(null);
      oferecerDesfazer(notificacao.resultado.texto, notificacao.resultado.desfazer);
    }
  }, [notificacao?.n]);

  async function executarLote(executar: () => Promise<ResultadoDaAcao>) {
    setLote(null);
    try {
      const r = await executar();
      oferecerDesfazer(r.texto, r.desfazer);
    } catch {
      setErro('Não foi possível adiar as tarefas.');
    }
    await carregar();
  }

  /** Aplica a mudança na tela na hora e grava; se a gravação falhar, recarrega. */
  async function agir(local: (h: Hoje) => Hoje, gravar: () => Promise<unknown>): Promise<boolean> {
    if (!hoje) return false;
    setHoje(local(hoje));
    setErro(null);
    try {
      await gravar();
      return true;
    } catch {
      setErro('Não foi possível gravar a última mudança. A lista foi recarregada.');
      await carregar();
      return false;
    }
  }

  async function confirmar(proposta: Proposta): Promise<boolean> {
    try {
      await dados.confirmar(proposta);
      setErro(null);
      await carregar();
      return true;
    } catch {
      setErro(proposta.tipo === 'ideia' ? 'Não foi possível guardar a ideia.' : 'Não foi possível criar a tarefa.');
      return false;
    }
  }

  async function desfazerAgora(acao: () => Promise<void>) {
    clearTimeout(temporizador.current);
    setDesfazer(null);
    try {
      await acao();
    } catch {
      setErro('Não foi possível desfazer.');
    }
    await carregar();
  }

  if (!hoje) return <Aviso texto={erro ?? 'Carregando…'} />;

  const amanha = somarDias(hoje.dia, 1);
  const acoes: Acoes = {
    concluir: async (t: Tarefa) => {
      const feita: { xp: XpDaConclusao | null } = { xp: null };
      if (
        await agir(
          (h) => concluirLocal(h, t.id),
          async () => {
            feita.xp = await dados.concluir(t.id);
          },
        )
      )
        oferecerDesfazer(textoConcluida(t.titulo, feita.xp), () => dados.reabrir(t.id));
    },
    adiar: (t: Tarefa) =>
      void agir(
        (h) => adiarLocal(h, t.id, amanha),
        () => dados.adiar(t.id, amanha),
      ),
    salvar: (t: Tarefa, mudancas: { titulo: string; prazo?: string | null }) =>
      void agir(
        (h) => editarLocal(h, { ...t, ...mudancas }),
        () => dados.editar(t.id, mudancas),
      ),
    remover: async (t: Tarefa) => {
      if (
        await agir(
          (h) => removerLocal(h, t.id),
          () => dados.remover(t.id),
        )
      )
        oferecerDesfazer(t.recorrencia ? `Parou de repetir: ${t.titulo}` : `Removida: ${t.titulo}`, () => dados.reabrir(t.id));
    },
  };

  const { atrasadas, deHoje } = separar(hoje);
  const acaoDesfazer = desfazer?.acao;
  const temDados = !vazio(hoje) || hoje.feitas.length > 0;
  const semBackup = backup ? lembrarBackup(backup, hoje.dia, temDados) : null;
  const confirmarLote = lote?.confirmar;
  return (
    <main>
      <Cabecalho hoje={hoje} />
      <Captura
        dia={hoje.dia}
        confirmar={confirmar}
        compartilhado={compartilhado}
        {...(compartilhadoUsado ? { compartilhadoUsado } : {})}
        interpretar={(texto, dia) => interpretarCaptura(texto, dia, ia, dados)}
      />
      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      {semBackup !== null && (
        <p class="lembrete-backup">
          {backup?.ultimo ? `Faz ${semBackup} dias do último backup.` : 'Você ainda não fez backup.'} <a href="#backup">Fazer backup</a>
        </p>
      )}
      {vazio(hoje) ? (
        <p class="vazio">Anote acima o que você precisa fazer. O My Board mostra o que vence hoje e guarda tudo só neste celular.</p>
      ) : (
        hoje.abertas.length === 0 && hoje.feitas.length === 0 && <p class="vazio">Nada vence hoje. ✨</p>
      )}
      <SecaoAgenda agenda={agenda} />
      {subprojetos && (
        <DoSubprojetos
          subprojetos={subprojetos}
          dia={hoje.dia}
          criada={(texto) => {
            oferecerDesfazer(texto);
            void carregar();
          }}
        />
      )}
      <Secao titulo="Atrasadas" tarefas={atrasadas} dia={hoje.dia} acoes={acoes} />
      <Secao titulo="Hoje" tarefas={deHoje} dia={hoje.dia} acoes={acoes} />
      <Feitas tarefas={hoje.feitas} />
      <Secao titulo="Próximas" tarefas={hoje.proximas} dia={hoje.dia} acoes={acoes} recolhida />
      <Secao titulo="Sem prazo" tarefas={hoje.semPrazo} dia={hoje.dia} acoes={acoes} recolhida />
      <SecaoRecorrentes tarefas={hoje.recorrentes} dia={hoje.dia} parar={(t) => void acoes.remover(t)} />
      <p class="rodape">
        <a href="#avisos">🔔 Avisos</a> · <a href="#backup">💾 Backup</a> · <a href="#ia">✨ IA</a> · <a href="#agenda">📅 Agenda</a> ·{' '}
        <a href="#rotina">🔁 Rotina</a> · <a href="#xp">⭐ XP</a> · <a href="#semana">🏁 Semana</a> · <a href="#missoes">🎯 Missões</a> ·{' '}
        <a href="#progresso">📈 Progresso</a> ·{' '}
        {subprojetos && subprojetos.disponiveis.length > 0 && (
          <>
            <a href="#subprojetos">🧩 Subprojetos</a> ·{' '}
          </>
        )}
        <a href="#diagnostico">Diagnóstico</a> · <Versao />
      </p>
      {lote && confirmarLote ? (
        <BarraConfirmar
          texto={lote.texto}
          botao={confirmarLote.botao}
          confirmar={() => void executarLote(() => confirmarLote.executar())}
          cancelar={() => setLote(null)}
        />
      ) : (
        desfazer && <BarraDesfazer texto={desfazer.texto} {...(acaoDesfazer ? { desfazer: () => void desfazerAgora(acaoDesfazer) } : {})} />
      )}
    </main>
  );
}
