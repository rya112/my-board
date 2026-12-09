import { diaCurto, diaNoFuso } from '@my-board/core';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type Dados, dadosEmMemoria, tarefasDeExemplo } from './dados.ts';
import { adiarLocal, concluirLocal, editarLocal, progresso, separar } from './estado.ts';
import type { Hoje, Tarefa } from './tipos.ts';

/** O dia de hoje no fuso do próprio aparelho. */
function diaDeHoje(): string {
  return diaNoFuso(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export function App({ dados: recebidos }: { dados?: Dados }) {
  const dados = useMemo(() => recebidos ?? dadosEmMemoria(diaDeHoje, tarefasDeExemplo(diaDeHoje())), [recebidos]);
  const [hoje, setHoje] = useState<Hoje | null>(null);
  const [erro, setErro] = useState(false);

  async function carregar() {
    try {
      setHoje(await dados.hoje());
      setErro(false);
    } catch {
      setErro(true);
    }
  }

  useEffect(() => {
    void carregar();
  }, [dados]);

  /** Aplica a mudança na tela na hora e grava; se a gravação falhar, recarrega. */
  async function agir(local: (h: Hoje) => Hoje, gravar: () => Promise<unknown>) {
    if (!hoje) return;
    setHoje(local(hoje));
    try {
      await gravar();
    } catch {
      setErro(true);
      await carregar();
    }
  }

  if (!hoje) return <Aviso texto={erro ? 'Não foi possível abrir as tarefas.' : 'Carregando…'} />;

  const { atrasadas, deHoje } = separar(hoje);
  const acoes = {
    concluir: (t: Tarefa) =>
      agir(
        (h) => concluirLocal(h, t.id),
        () => dados.concluir(t.id),
      ),
    adiar: (t: Tarefa) =>
      agir(
        (h) => adiarLocal(h, t.id),
        () => dados.adiar(t.id),
      ),
    salvar: (t: Tarefa, mudancas: { titulo: string; prazo: string | null }) =>
      agir(
        (h) => editarLocal(h, { ...t, ...mudancas }),
        () => dados.editar(t.id, mudancas),
      ),
  };

  return (
    <main>
      <Cabecalho hoje={hoje} />
      {erro && <p class="erro">Não foi possível gravar a última mudança. A lista foi recarregada.</p>}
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
      <p class="rodape">
        <a href="#diagnostico">Diagnóstico</a>
      </p>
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
