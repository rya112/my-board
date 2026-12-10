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
import './estilo.css';

// Carregada só quando aberta: os plugins nativos não pesam na tela Hoje.
const Diagnostico = lazy(() => import('./diagnostico/Diagnostico.tsx').then((m) => ({ default: m.Diagnostico })));

/** A IA da captura (#41): no navegador, indisponível. */
const ia = iaDoAparelho();

const fusoDoAparelho = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** O dia de hoje no fuso do próprio aparelho. */
function diaDeHoje(): string {
  return diaNoFuso(new Date(), fusoDoAparelho());
}

/** O calendário do aparelho (#11), só leitura; no navegador, uma agenda de exemplo. */
const calendario = agendaDoAparelho(diaDeHoje);

interface Abertos {
  readonly dados: Dados;
  readonly permissoes: Permissoes | null;
}

/**
 * No aparelho, o SQLite, e os avisos reagendados a cada mudança, ao abrir e ao voltar para o
 * app (pega também a virada do dia e a mudança de fuso). No navegador (desenvolvimento),
 * exemplos em memória e nenhum aviso.
 */
async function abrirDados(): Promise<Abertos> {
  if (!Capacitor.isNativePlatform()) {
    return { dados: dadosEmMemoria(diaDeHoje, tarefasDeExemplo(diaDeHoje())), permissoes: null };
  }
  const [
    { abrirBancoDoAparelho },
    { criarRepositorioTarefas },
    { criarRepositorioIdeias },
    { criarRepositorioConfiguracoes },
    { exportarBanco, restaurarBanco },
  ] = await Promise.all([
    import('./banco/capacitor.ts'),
    import('./banco/tarefas.ts'),
    import('./banco/ideias.ts'),
    import('./banco/configuracoes.ts'),
    import('./banco/backup.ts'),
  ]);
  const [aparelho, { coalescer, comReagendamento, reagendar }] = await Promise.all([
    import('./avisos/aparelho.ts'),
    import('./avisos/reagendar.ts'),
  ]);
  const banco = await abrirBancoDoAparelho();
  const relogio = { agora: () => new Date(), dia: diaDeHoje };
  const dados = dadosDoRepositorio(
    {
      tarefas: criarRepositorioTarefas(banco, relogio),
      ideias: criarRepositorioIdeias(banco, relogio),
      configuracoes: criarRepositorioConfiguracoes(banco, relogio),
      backup: { exportar: () => exportarBanco(banco, new Date()), restaurar: (c) => restaurarBanco(banco, c) },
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
      ),
    (e) => console.error('Não foi possível agendar os avisos', e),
  );
  void disparar();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void disparar();
  });
  return {
    dados: comReagendamento(dados, () => void disparar()),
    permissoes: { ver: aparelho.permissaoDosAvisos, pedir: aparelho.pedirPermissaoDosAvisos },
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
  if (rota === '#backup') return <Backup dados={dados} />;
  if (rota === '#ia') return <Ia dados={dados} ia={ia} />;
  return (
    <App
      dados={dados}
      ia={ia}
      compartilhado={compartilhado}
      compartilhadoUsado={() => setCompartilhado(null)}
      notificacao={notificacao}
      {...(agendaDoDia ? { agendaDoDia } : {})}
    />
  );
}

const raiz = document.getElementById('app');
if (raiz) render(<Raiz />, raiz);
