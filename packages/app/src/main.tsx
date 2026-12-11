import { Capacitor } from '@capacitor/core';
import { diaNoFuso } from '@my-board/core';
import { render } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Agenda } from './Agenda.tsx';
import { App, type DaNotificacao } from './App.tsx';
import { Avisos, type Permissoes } from './Avisos.tsx';
import { agendaDeHoje, agendaDoAparelho, eventosParaAvisos } from './agenda.ts';
import { executarAcao } from './avisos/acoes.ts';
import type { AcaoDeAviso } from './avisos/notificacoes.ts';
import { Backup } from './Backup.tsx';
import type { Compartilhado } from './Captura.tsx';
import { ouvirCompartilhamentos } from './compartilhar.ts';
import { type Dados, dadosDoRepositorio, dadosEmMemoria, tarefasDeExemplo } from './dados.ts';
import { Ia } from './Ia.tsx';
import { Ideias } from './Ideias.tsx';
import { iaDoAparelho } from './ia.ts';
import { Missoes } from './Missoes.tsx';
import { Progresso } from './Progresso.tsx';
import { Rotina } from './Rotina.tsx';
import { type ResultadoRotina, rotinaDeExemplo, rotinaDoAparelho, sincronizarRotina, somarRodadas } from './rotina.ts';
import { Semana } from './Semana.tsx';
import { Subprojetos } from './Subprojetos.tsx';
import { avisoDeDomingo, feriasDoAparelho } from './semana.ts';
import { criarSubprojetos, type Subprojetos as GerenciadorSubprojetos, nomeDoBanco } from './subprojetos.ts';
import { Xp } from './Xp.tsx';
import './estilo.css';

// Carregada só quando aberta: os plugins nativos não pesam na tela Hoje.
const Diagnostico = lazy(() => import('./diagnostico/Diagnostico.tsx').then((m) => ({ default: m.Diagnostico })));
// A aba Finanças (#19) traz a leitura de extratos: só quando aberta.
const Financas = lazy(() => import('./Financas.tsx').then((m) => ({ default: m.Financas })));

/**
 * No navegador, os subprojetos só têm banco no build de desenvolvimento e no de testes
 * (`--mode e2e`): um SQLite na página (banco/navegador.ts). No build normal, a constante é
 * falsa e o sql.js nem entra no pacote.
 */
const SUBPROJETOS_NO_NAVEGADOR = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

/** A IA da captura (#41): no navegador, indisponível. */
const ia = iaDoAparelho();

const fusoDoAparelho = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** O dia de hoje no fuso do próprio aparelho. */
function diaDeHoje(): string {
  return diaNoFuso(new Date(), fusoDoAparelho());
}

/** No navegador, o calendário "Rotina" de exemplo, que a agenda de exemplo também mostra. */
const exemploRotina = rotinaDeExemplo();
/** O calendário do aparelho (#11), só leitura; no navegador, uma agenda de exemplo. */
const calendario = agendaDoAparelho(diaDeHoje, () => exemploRotina.comoAgenda());
/** O calendário "Rotina" (#12), o único em que o app escreve. */
const calendarioRotina = rotinaDoAparelho(exemploRotina);

interface Abertos {
  readonly dados: Dados;
  readonly permissoes: Permissoes | null;
  /** Sincroniza agora (ou espera a que já está rodando) e diz como ficou. */
  readonly sincronizarRotina: () => Promise<ResultadoRotina | null>;
  /** Os subprojetos (#18); sem nenhum disponível, a tela Hoje fica igual. */
  readonly subprojetos: GerenciadorSubprojetos;
}

type Coalescer = typeof import('./avisos/reagendar.ts').coalescer;

/**
 * A rotina no calendário, uma sincronização de cada vez (duas ao mesmo tempo duplicariam os
 * eventos). `depois` roda em seguida: os avisos, que leem a agenda.
 */
function rotinaSincronizada(dados: Dados, coalescer: Coalescer, depois: () => Promise<unknown> = async () => {}) {
  const feitas: ResultadoRotina[] = [];
  const disparar = coalescer(async () => {
    const r = await sincronizarRotina({
      dados,
      calendario: calendarioRotina,
      agenda: calendario,
      hoje: diaDeHoje(),
      agora: new Date(),
      fuso: fusoDoAparelho(),
    });
    if (r.estado === 'falhou') console.error('Não foi possível atualizar a rotina', r.erro);
    feitas.push(r);
    if (feitas.length > 20) feitas.splice(0, feitas.length - 20);
    await depois();
  });
  return {
    disparar,
    // Salvar já disparou uma rodada: soma as que terminaram desde o pedido.
    sincronizar: async () => {
      const antes = feitas.at(-1);
      await disparar();
      const depoisDoPedido = feitas.slice(antes ? feitas.lastIndexOf(antes) + 1 : 0);
      return somarRodadas(depoisDoPedido);
    },
  };
}

/**
 * No aparelho, o SQLite, e os avisos reagendados a cada mudança, ao abrir e ao voltar para o
 * app (pega também a virada do dia e a mudança de fuso). No navegador (desenvolvimento),
 * exemplos em memória e nenhum aviso.
 */
async function abrirDados(): Promise<Abertos> {
  if (!Capacitor.isNativePlatform()) {
    const { coalescer, comReagendamento, MUDAM_ROTINA } = await import('./avisos/reagendar.ts');
    const dados = dadosEmMemoria(diaDeHoje, tarefasDeExemplo(diaDeHoje()));
    const rotina = rotinaSincronizada(dados, coalescer);
    const final = comReagendamento(dados, () => void rotina.disparar(), MUDAM_ROTINA);
    // No navegador, configuração em memória; banco dos subprojetos só no build de desenvolvimento e no de testes.
    const memoria = new Map<string, unknown>();
    const subprojetos = criarSubprojetos({
      configuracoes: { ler: async (c) => memoria.get(c), gravar: async (c, v) => void memoria.set(c, v) },
      abrirBanco: SUBPROJETOS_NO_NAVEGADOR
        ? async (_id, migracoes) => (await import('./banco/navegador.ts')).abrirBancoNoNavegador(migracoes)
        : async () => {
            throw new Error('No navegador, os subprojetos não têm banco.');
          },
      confirmar: (p, origem) => final.confirmar(p, origem),
    });
    return { dados: final, permissoes: null, sincronizarRotina: rotina.sincronizar, subprojetos };
  }
  const [
    { abrirBancoDoAparelho },
    { criarRepositorioTarefas },
    { criarRepositorioIdeias },
    { criarRepositorioConfiguracoes },
    { exportarComSubprojetos, restaurarComSubprojetos },
    { repositorioXp },
    { repositorioSemanas },
  ] = await Promise.all([
    import('./banco/capacitor.ts'),
    import('./banco/tarefas.ts'),
    import('./banco/ideias.ts'),
    import('./banco/configuracoes.ts'),
    import('./banco/backup.ts'),
    import('./banco/xp.ts'),
    import('./banco/semanas.ts'),
  ]);
  const [aparelho, { coalescer, comReagendamento, MUDAM_ROTINA, reagendar }] = await Promise.all([
    import('./avisos/aparelho.ts'),
    import('./avisos/reagendar.ts'),
  ]);
  const banco = await abrirBancoDoAparelho();
  const relogio = { agora: () => new Date(), dia: diaDeHoje };
  const configuracoes = criarRepositorioConfiguracoes(banco, relogio);
  // Quem cria a tarefa de uma sugestão é o `dados` final, com o reagendamento dos avisos.
  let final: Dados | null = null;
  const subprojetos = criarSubprojetos({
    configuracoes,
    abrirBanco: (id, migracoes) => abrirBancoDoAparelho(nomeDoBanco(id), migracoes),
    confirmar: (p, origem) => {
      if (!final) throw new Error('O app ainda está abrindo.');
      return final.confirmar(p, origem);
    },
  });
  const dados = dadosDoRepositorio(
    {
      tarefas: criarRepositorioTarefas(banco, relogio),
      ideias: criarRepositorioIdeias(banco, relogio),
      configuracoes,
      // O backup leva um bloco por subprojeto ligado; a restauração, todos os blocos do arquivo.
      backup: {
        exportar: async () => exportarComSubprojetos(banco, new Date(), await subprojetos.paraExportar()),
        restaurar: async (c) => restaurarComSubprojetos(banco, c, await subprojetos.paraRestaurar(Object.keys(c.subprojetos ?? {}))),
      },
      xp: repositorioXp(banco, relogio),
      semanas: repositorioSemanas(banco),
    },
    diaDeHoje,
  );
  const agenda = { permissao: aparelho.permissaoDosAvisos, agendar: aparelho.agendarNoAparelho };
  const disparar = coalescer(
    () =>
      reagendar(
        dados,
        agenda,
        new Date(),
        fusoDoAparelho(),
        eventosParaAvisos(calendario, () => dados.configAgenda()),
        avisoDeDomingo(dados, feriasDoAparelho(dados, calendario, fusoDoAparelho)),
      ),
    (e) => console.error('Não foi possível agendar os avisos', e),
  );
  // A rotina primeiro: os eventos dela entram no resumo da manhã pela agenda.
  const rotina = rotinaSincronizada(dados, coalescer, disparar);
  void rotina.disparar();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void rotina.disparar();
  });
  final = comReagendamento(
    comReagendamento(dados, () => void disparar()),
    () => void rotina.disparar(),
    MUDAM_ROTINA,
  );
  return {
    dados: final,
    permissoes: { ver: aparelho.permissaoDosAvisos, pedir: aparelho.pedirPermissaoDosAvisos },
    sincronizarRotina: rotina.sincronizar,
    subprojetos,
  };
}

function Raiz() {
  const [rota, setRota] = useState(location.hash);
  const [abertos, setAbertos] = useState<Abertos | null>(null);
  const [notificacao, setNotificacao] = useState<DaNotificacao | null>(null);
  // Botões tocados nas notificações, esperando o banco abrir.
  const fila = useRef<AcaoDeAviso[]>([]);
  const [naFila, setNaFila] = useState(0);
  const dados = abertos?.dados ?? null;
  const agendaDoDia = useMemo(
    () => (dados ? async (dia: string) => agendaDeHoje(calendario, await dados.configAgenda(), dia, fusoDoAparelho()) : undefined),
    [dados],
  );
  const eventos = useMemo(() => (dados ? eventosParaAvisos(calendario, () => dados.configAgenda()) : undefined), [dados]);
  const [erro, setErro] = useState<string | null>(null);
  const [compartilhado, setCompartilhado] = useState<Compartilhado | null>(null);

  useEffect(() => {
    const mudou = () => setRota(location.hash);
    addEventListener('hashchange', mudou);
    abrirDados().then(setAbertos, (e: unknown) => setErro(e instanceof Error ? e.message : String(e)));
    // Texto compartilhado de outro app: abre a tela Hoje com a captura já proposta.
    let n = 0;
    const parar = ouvirCompartilhamentos((texto) => {
      setCompartilhado({ texto, n: ++n });
      if (location.hash !== '' && location.hash !== '#hoje') location.hash = '#hoje';
    });
    // Botão de uma notificação (concluir, adiar): executa quando o banco abrir.
    let pararAvisos: (() => Promise<void>) | null = null;
    if (Capacitor.isNativePlatform()) {
      void import('./avisos/aparelho.ts').then(({ ouvirAcoesDosAvisos }) => {
        pararAvisos = ouvirAcoesDosAvisos((acao) => {
          fila.current.push(acao);
          setNaFila((n) => n + 1);
        });
      });
    }
    return () => {
      removeEventListener('hashchange', mudou);
      void parar.then((f) => f());
      void pararAvisos?.();
    };
  }, []);

  useEffect(() => {
    if (!dados || fila.current.length === 0) return;
    const acoes = fila.current.splice(0);
    void (async () => {
      for (const acao of acoes) {
        try {
          const resultado = await executarAcao(dados, acao);
          setNotificacao((n) => ({ resultado, n: (n?.n ?? 0) + 1 }));
        } catch {
          setNotificacao((n) => ({ resultado: { texto: 'Não foi possível fazer o que a notificação pediu.' }, n: (n?.n ?? 0) + 1 }));
        }
      }
      if (location.hash !== '' && location.hash !== '#hoje') location.hash = '#hoje';
    })();
  }, [dados, naFila]);

  if (rota === '#diagnostico') {
    return (
      <Suspense fallback={<main class="aviso">Carregando…</main>}>
        <Diagnostico />
      </Suspense>
    );
  }
  if (erro) {
    return (
      <main class="aviso">
        <p>Não foi possível abrir o banco do aparelho: {erro}</p>
      </main>
    );
  }
  if (!dados) return <main class="aviso">Carregando…</main>;
  if (rota === '#ideias') return <Ideias dados={dados} />;
  if (rota === '#avisos') return <Avisos dados={dados} permissoes={abertos?.permissoes ?? null} {...(eventos ? { eventos } : {})} />;
  if (rota === '#agenda') return <Agenda dados={dados} agenda={calendario} />;
  if (rota === '#xp') return <Xp dados={dados} />;
  if (rota === '#semana') return <Semana dados={dados} ferias={feriasDoAparelho(dados, calendario, fusoDoAparelho)} />;
  if (rota === '#missoes') return <Missoes dados={dados} />;
  if (rota === '#progresso') return <Progresso dados={dados} ferias={feriasDoAparelho(dados, calendario, fusoDoAparelho)} />;
  if (rota === '#rotina' && abertos) {
    return <Rotina dados={dados} calendario={calendarioRotina} sincronizar={abertos.sincronizarRotina} />;
  }
  if (rota === '#backup') return <Backup dados={dados} />;
  if (rota === '#ia') return <Ia dados={dados} ia={ia} />;
  if (rota === '#subprojetos' && abertos) return <Subprojetos subprojetos={abertos.subprojetos} />;
  if ((rota === '#financas' || rota.startsWith('#financas/')) && abertos) {
    return (
      <Suspense fallback={<main class="aviso">Carregando…</main>}>
        <Financas subprojetos={abertos.subprojetos} rota={rota} dia={diaDeHoje()} />
      </Suspense>
    );
  }
  return (
    <App
      dados={dados}
      ia={ia}
      compartilhado={compartilhado}
      compartilhadoUsado={() => setCompartilhado(null)}
      notificacao={notificacao}
      {...(agendaDoDia ? { agendaDoDia } : {})}
      {...(abertos ? { subprojetos: abertos.subprojetos } : {})}
    />
  );
}

const raiz = document.getElementById('app');
if (raiz) render(<Raiz />, raiz);
