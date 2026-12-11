import { descreverRecorrencia, diaCurto, MAX_TITULO, proximaOcorrencia, somarDias } from '@my-board/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AgendaDeHoje } from './agenda.ts';
import { progresso } from './estado.ts';
import type { Hoje, Tarefa } from './tipos.ts';

export function Aviso({ texto }: { texto: string }) {
  return (
    <main class="aviso">
      <p>{texto}</p>
    </main>
  );
}

export function Cabecalho({ hoje }: { hoje: Hoje }) {
  const { feitas, planejadas, fracao } = progresso(hoje);
  // Anel: o traço visível é a fração do perímetro.
  const raio = 34;
  const perimetro = 2 * Math.PI * raio;
  return (
    <header>
      <svg class="anel" viewBox="0 0 80 80" role="img" aria-label={`${feitas} de ${planejadas} feitas hoje`}>
        <circle class="anel-fundo" cx="40" cy="40" r={raio} />
        {/* Com zero feitas, o traço não aparece (a ponta arredondada viraria um ponto). */}
        {fracao > 0 && (
          <circle
            class="anel-progresso"
            cx="40"
            cy="40"
            r={raio}
            stroke-dasharray={perimetro}
            stroke-dashoffset={perimetro * (1 - fracao)}
            transform="rotate(-90 40 40)"
          />
        )}
        <text x="40" y="45" text-anchor="middle">
          {planejadas === 0 ? '—' : `${feitas}/${planejadas}`}
        </text>
      </svg>
      <div>
        <h1>Hoje</h1>
        <p class="dica">{diaCurto(hoje.dia)}</p>
      </div>
      <a class="link-ideias" href="#ideias">
        💡 Ideias
      </a>
    </header>
  );
}

export interface Acoes {
  concluir(t: Tarefa): void;
  adiar(t: Tarefa): void;
  /** Numa recorrente, só o título (sem `prazo`). */
  salvar(t: Tarefa, mudancas: { titulo: string; prazo?: string | null }): void;
  remover(t: Tarefa): void;
}

/** "amanhã", "ter 08/12"… Só para datas diferentes de hoje. */
export function rotuloData(prazo: string, dia: string): string {
  return prazo === somarDias(dia, 1) ? 'amanhã' : diaCurto(prazo);
}

export function Secao({
  titulo,
  tarefas,
  dia,
  acoes,
  recolhida = false,
}: {
  titulo: string;
  tarefas: readonly Tarefa[];
  dia: string;
  acoes: Acoes;
  /** Começa fechada, com a contagem no título (próximas e sem prazo). */
  recolhida?: boolean;
}) {
  if (tarefas.length === 0) return null;
  const lista = (
    <ul>
      {tarefas.map((t) => (
        <ItemTarefa key={t.id} tarefa={t} dia={dia} acoes={acoes} />
      ))}
    </ul>
  );
  if (recolhida) {
    return (
      <details>
        <summary>
          <h2>
            {titulo} ({tarefas.length})
          </h2>
        </summary>
        {lista}
      </details>
    );
  }
  return (
    <section>
      <h2>{titulo}</h2>
      {lista}
    </section>
  );
}

export function Feitas({ tarefas }: { tarefas: readonly Tarefa[] }) {
  if (tarefas.length === 0) return null;
  return (
    <section>
      <h2>Feitas</h2>
      <ul>
        {tarefas.map((t) => (
          <li key={t.id} class="tarefa feita">
            <span class="marca" aria-hidden="true">
              ✓
            </span>
            <span class="titulo">
              <span class="oculto">Feita: </span>
              {t.titulo}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ItemTarefa({ tarefa, dia, acoes }: { tarefa: Tarefa; dia: string; acoes: Acoes }) {
  const [editando, setEditando] = useState(false);

  if (editando) return <EditarTarefa tarefa={tarefa} acoes={acoes} fechar={() => setEditando(false)} />;

  const data = tarefa.prazo !== null && tarefa.prazo !== dia ? rotuloData(tarefa.prazo, dia) : null;
  const atrasada = tarefa.prazo !== null && tarefa.prazo < dia;
  const repete = tarefa.recorrencia ? descreverRecorrencia(tarefa.recorrencia) : null;
  // Adiar para amanhã só faz sentido para o que vence até hoje. Recorrente não se adia:
  // a ocorrência de hoje que ficar sem fazer não acumula.
  const podeAdiar = tarefa.prazo !== null && tarefa.prazo <= dia && !repete;
  return (
    <li class="tarefa">
      <button type="button" class="marca" aria-label={`Concluir ${tarefa.titulo}`} onClick={() => acoes.concluir(tarefa)} />
      <button
        type="button"
        class="titulo"
        aria-label={`${tarefa.titulo}${data ? `, ${atrasada ? 'venceu' : 'vence'} ${data}` : ''}${repete ? `, repete ${repete}` : ''}. Editar`}
        onClick={() => setEditando(true)}
      >
        {tarefa.titulo}
        {data && <span class={atrasada ? 'data atrasada' : 'data'}> · {data}</span>}
        {repete && <span class="data"> · 🔁 {repete}</span>}
      </button>
      {podeAdiar && (
        <button type="button" class="adiar" aria-label={`Adiar ${tarefa.titulo} para amanhã`} onClick={() => acoes.adiar(tarefa)}>
          ⏭
        </button>
      )}
    </li>
  );
}

function EditarTarefa({ tarefa, acoes, fechar }: { tarefa: Tarefa; acoes: Acoes; fechar(): void }) {
  const [titulo, setTitulo] = useState(tarefa.titulo);
  const [prazo, setPrazo] = useState(tarefa.prazo ?? '');
  const id = `editar-${tarefa.id}`;
  const campo = useRef<HTMLInputElement>(null);

  // O foco vai para o título porque a pessoa acabou de tocar na tarefa para editar.
  useEffect(() => campo.current?.focus(), []);

  function salvar(e: Event) {
    e.preventDefault();
    const limpo = titulo.trim();
    if (!limpo) return;
    fechar();
    acoes.salvar(tarefa, tarefa.recorrencia ? { titulo: limpo } : { titulo: limpo, prazo: prazo || null });
  }

  return (
    <li class="tarefa editando">
      <form onSubmit={salvar}>
        <label for={`${id}-titulo`}>Título</label>
        <input
          id={`${id}-titulo`}
          value={titulo}
          ref={campo}
          maxLength={MAX_TITULO}
          enterKeyHint="done"
          onInput={(e) => setTitulo(e.currentTarget.value)}
        />
        {tarefa.recorrencia ? (
          <p class="dica">🔁 Repete {descreverRecorrencia(tarefa.recorrencia)}. “Remover” para de repetir.</p>
        ) : (
          <>
            <label for={`${id}-prazo`}>Prazo</label>
            <div class="prazo">
              <input id={`${id}-prazo`} type="date" value={prazo} onInput={(e) => setPrazo(e.currentTarget.value)} />
              <button type="button" class="secundario" disabled={!prazo} onClick={() => setPrazo('')}>
                Sem prazo
              </button>
            </div>
          </>
        )}
        <div class="botoes">
          <button
            type="button"
            class="perigo"
            onClick={() => {
              fechar();
              acoes.remover(tarefa);
            }}
          >
            Remover
          </button>
          <span class="espaco" />
          <button type="button" class="secundario" onClick={fechar}>
            Cancelar
          </button>
          <button type="submit" class="principal" disabled={!titulo.trim()}>
            Salvar
          </button>
        </div>
      </form>
    </li>
  );
}

/**
 * As recorrentes (#13), recolhidas: como repetem, a próxima ocorrência e o botão para parar.
 * Concluir e editar a de hoje ficam na lista do dia.
 */
export function SecaoRecorrentes({ tarefas, dia, parar }: { tarefas: readonly Tarefa[]; dia: string; parar(t: Tarefa): void }) {
  if (tarefas.length === 0) return null;
  return (
    <details>
      <summary>
        <h2>Recorrentes ({tarefas.length})</h2>
      </summary>
      <ul>
        {tarefas.map((t) => {
          const repete = t.recorrencia ? descreverRecorrencia(t.recorrencia) : '';
          const proxima = t.recorrencia && t.prazo ? proximaOcorrencia(t.recorrencia, t.prazo, somarDias(dia, 1)) : null;
          return (
            <li key={t.id} class="tarefa recorrente">
              <span class="titulo">
                {t.titulo}
                <span class="data">
                  {' '}
                  · 🔁 {repete}
                  {proxima ? ` · próxima ${rotuloData(proxima, dia)}` : ''}
                </span>
              </span>
              <button type="button" class="secundario" aria-label={`Parar de repetir ${t.titulo}`} onClick={() => parar(t)}>
                Parar
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** Pergunta no pé da tela antes de uma ação em lote; fica até a pessoa responder. */
export function BarraConfirmar({
  texto,
  botao,
  confirmar,
  cancelar,
}: {
  texto: string;
  botao: string;
  confirmar(): void;
  cancelar(): void;
}) {
  return (
    <section class="desfazer confirmar-lote" aria-label="Confirmar">
      <span>{texto}</span>
      <div class="botoes">
        <button type="button" onClick={cancelar}>
          Agora não
        </button>
        <button type="button" class="principal" onClick={confirmar}>
          {botao}
        </button>
      </div>
    </section>
  );
}

/** Barra de aviso no pé da tela; com `desfazer`, ganha o botão. */
export function BarraDesfazer({ texto, desfazer }: { texto: string; desfazer?: () => void }) {
  return (
    <div class="desfazer" role="status">
      <span>{texto}</span>
      {desfazer && (
        <button type="button" onClick={desfazer}>
          Desfazer
        </button>
      )}
    </div>
  );
}

/** Os compromissos do calendário do aparelho (#11) no dia: só leitura, sem botões. */
export function SecaoAgenda({ agenda }: { agenda: AgendaDeHoje | null }) {
  if (agenda === null || agenda.estado === 'desligada') return null;
  if (agenda.estado !== 'ok') {
    return (
      <p class="dica agenda-problema">
        {agenda.estado === 'sem-permissao'
          ? 'A agenda está ligada, mas o Android não deixa mais o app ler o calendário.'
          : 'Não foi possível ler a agenda agora.'}{' '}
        <a href="#agenda">Ver agenda</a>
      </p>
    );
  }
  if (agenda.eventos.length === 0) return null;
  return (
    <section aria-label="Agenda de hoje">
      <h2>Agenda</h2>
      <ul>
        {agenda.eventos.map((e) => (
          <li key={e.id} class="tarefa evento">
            <span class="hora-evento">{e.diaInteiro ? 'Dia todo' : (e.hora ?? (e.ate ? `até ${e.ate}` : 'O dia todo'))}</span>
            <span class="titulo">
              {e.titulo}
              {!e.diaInteiro && e.hora && e.ate && <span class="data"> até {e.ate}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
