import { diaCurto } from '@my-board/core';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { criarApi, ErroApi, type Hoje, type MotivoErro, type Tarefa } from './api.ts';
import { adiarLocal, concluirLocal, editarLocal, progresso, separar } from './estado.ts';
import { vibrar, type WebApp, webApp } from './telegram.ts';

const MENSAGENS: Record<MotivoErro | 'fora-do-telegram', string> = {
  'fora-do-telegram': 'Abra o My Board pelo botão do bot no Telegram.',
  'sessao-expirada': 'A sessão expirou. Feche e abra o My Board de novo.',
  'nao-autorizado': 'Este Telegram não tem acesso a este My Board.',
  'tarefa-nao-aberta': 'Essa tarefa mudou em outro lugar. A lista foi atualizada.',
  rede: 'Sem conexão com o My Board. Confira a rede (e o Tailscale, se usar).',
  servidor: 'O My Board teve um problema. Tente de novo em instantes.',
};

export function App() {
  const app = useMemo(() => webApp(), []);
  const api = useMemo(() => (app ? criarApi(app.initData) : null), [app]);
  const [hoje, setHoje] = useState<Hoje | null>(null);
  const [erro, setErro] = useState<MotivoErro | 'fora-do-telegram' | null>(app ? null : 'fora-do-telegram');

  async function carregar() {
    if (!api) return;
    try {
      setHoje(await api.hoje());
      setErro(null);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.motivo : 'servidor');
    }
  }

  useEffect(() => {
    app?.ready();
    app?.expand();
    void carregar();
  }, []);

  /** Aplica a mudança na hora e confirma no servidor; se ele recusar, recarrega. */
  async function agir(local: (h: Hoje) => Hoje, remoto: () => Promise<unknown>, vibracao: 'sucesso' | 'toque') {
    if (!hoje) return;
    setHoje(local(hoje));
    vibrar(app, vibracao);
    try {
      await remoto();
    } catch (e) {
      vibrar(app, 'erro');
      setErro(e instanceof ErroApi ? e.motivo : 'servidor');
      await carregar();
    }
  }

  if (erro && !hoje) return <Aviso texto={MENSAGENS[erro]} />;
  if (!hoje || !api) return <Aviso texto="Carregando…" />;

  const { atrasadas, deHoje } = separar(hoje);
  const acoes = {
    concluir: (t: Tarefa) =>
      agir(
        (h) => concluirLocal(h, t.id),
        () => api.concluir(t.id),
        'sucesso',
      ),
    adiar: (t: Tarefa) =>
      agir(
        (h) => adiarLocal(h, t.id),
        () => api.adiar(t.id),
        'toque',
      ),
    salvar: (t: Tarefa, mudancas: { titulo: string; prazo: string | null }) =>
      agir(
        (h) => editarLocal(h, { ...t, ...mudancas }),
        () => api.editar(t.id, mudancas),
        'toque',
      ),
  };

  return (
    <main>
      <Cabecalho hoje={hoje} />
      {erro && <p class="erro">{MENSAGENS[erro]}</p>}
      {hoje.abertas.length === 0 && hoje.feitas.length === 0 && <p class="vazio">Nada vence hoje. ✨</p>}
      <Secao titulo="Atrasadas" tarefas={atrasadas} dia={hoje.dia} acoes={acoes} />
      <Secao titulo="Hoje" tarefas={deHoje} dia={hoje.dia} acoes={acoes} />
      {hoje.feitas.length > 0 && (
        <section>
          <h2>Feitas</h2>
          <ul>
            {hoje.feitas.map((t) => (
              <li key={t.id} class="tarefa feita">
                <span class="marca" aria-hidden="true">
                  ✓
                </span>
                <span class="titulo">{t.titulo}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {hoje.semPrazo > 0 && <p class="dica">Sem prazo: {hoje.semPrazo}</p>}
      <TelaInicial app={app} />
      {app && (
        // Ajuda a diagnosticar: em qual Telegram e versão da API o Mini App abriu.
        <p class="rodape">
          {app.platform} · WebApp {app.version}
        </p>
      )}
    </main>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <main class="aviso">
      <p>{texto}</p>
    </main>
  );
}

function Cabecalho({ hoje }: { hoje: Hoje }) {
  const { feitas, planejadas, fracao } = progresso(hoje);
  // Anel: o traço visível é a fração do perímetro.
  const raio = 34;
  const perimetro = 2 * Math.PI * raio;
  return (
    <header>
      <svg class="anel" viewBox="0 0 80 80" role="img" aria-label={`${feitas} de ${planejadas} feitas`}>
        <circle class="anel-fundo" cx="40" cy="40" r={raio} />
        <circle
          class="anel-progresso"
          cx="40"
          cy="40"
          r={raio}
          stroke-dasharray={perimetro}
          stroke-dashoffset={perimetro * (1 - fracao)}
          transform="rotate(-90 40 40)"
        />
        <text x="40" y="45" text-anchor="middle">
          {planejadas === 0 ? '—' : `${feitas}/${planejadas}`}
        </text>
      </svg>
      <div>
        <h1>Hoje</h1>
        <p class="dica">{diaCurto(hoje.dia)}</p>
      </div>
    </header>
  );
}

interface Acoes {
  concluir(t: Tarefa): void;
  adiar(t: Tarefa): void;
  salvar(t: Tarefa, mudancas: { titulo: string; prazo: string | null }): void;
}

function Secao({ titulo, tarefas, dia, acoes }: { titulo: string; tarefas: Tarefa[]; dia: string; acoes: Acoes }) {
  if (tarefas.length === 0) return null;
  return (
    <section>
      <h2>{titulo}</h2>
      <ul>
        {tarefas.map((t) => (
          <ItemTarefa key={t.id} tarefa={t} dia={dia} acoes={acoes} />
        ))}
      </ul>
    </section>
  );
}

function ItemTarefa({ tarefa, dia, acoes }: { tarefa: Tarefa; dia: string; acoes: Acoes }) {
  const [editando, setEditando] = useState(false);
  const [titulo, setTitulo] = useState(tarefa.titulo);
  const [prazo, setPrazo] = useState(tarefa.prazo ?? '');

  if (editando) {
    const salvar = (e: Event) => {
      e.preventDefault();
      const limpo = titulo.trim();
      if (!limpo) return;
      setEditando(false);
      acoes.salvar(tarefa, { titulo: limpo, prazo: prazo || null });
    };
    return (
      <li class="tarefa editando">
        <form onSubmit={salvar}>
          <input value={titulo} maxLength={200} aria-label="Título" onInput={(e) => setTitulo(e.currentTarget.value)} />
          <input type="date" value={prazo} aria-label="Prazo" onInput={(e) => setPrazo(e.currentTarget.value)} />
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button type="submit">Salvar</button>
          </div>
        </form>
      </li>
    );
  }

  const atrasada = tarefa.prazo !== null && tarefa.prazo < dia;
  return (
    <li class="tarefa">
      <button type="button" class="marca" aria-label={`Concluir ${tarefa.titulo}`} onClick={() => acoes.concluir(tarefa)} />
      <button
        type="button"
        class="titulo"
        onClick={() => {
          // Parte sempre do valor atual (a lista pode ter sido recarregada).
          setTitulo(tarefa.titulo);
          setPrazo(tarefa.prazo ?? '');
          setEditando(true);
        }}
      >
        {tarefa.titulo}
        {atrasada && tarefa.prazo && <span class="dica"> · {diaCurto(tarefa.prazo)}</span>}
      </button>
      <button type="button" class="adiar" aria-label={`Adiar ${tarefa.titulo} para amanhã`} onClick={() => acoes.adiar(tarefa)}>
        ⏭
      </button>
    </li>
  );
}

/** "Adicionar à tela inicial" (Telegram 8.0+), só se ainda não foi adicionado. */
function TelaInicial({ app }: { app: WebApp | null }) {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    if (!app?.isVersionAtLeast('8.0') || !app.checkHomeScreenStatus) return;
    app.checkHomeScreenStatus((status) => setMostrar(status === 'missed'));
  }, [app]);
  if (!mostrar || !app?.addToHomeScreen) return null;
  return (
    <button
      type="button"
      class="secundario tela-inicial"
      onClick={() => {
        app.addToHomeScreen?.();
        setMostrar(false);
      }}
    >
      📲 Adicionar à tela inicial
    </button>
  );
}
