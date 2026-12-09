import { descreverProposta, MAX_TITULO, type Proposta, propostaSimples, validarProposta } from '@my-board/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Interpretacao } from './ia.ts';

/** Texto que chegou de outro app pelo "Compartilhar". `n` muda a cada envio, mesmo com o mesmo texto. */
export interface Compartilhado {
  readonly texto: string;
  readonly n: number;
}

/** Quanto texto a captura aceita de uma vez (o resto de um compartilhamento grande é cortado). */
export const MAX_TEXTO_CAPTURA = 1000;
const TEMPO_AVISO_MS = 4000;
/** Aviso de que a IA não respondeu: mais tempo, porque explica o motivo. */
const TEMPO_AVISO_IA_MS = 8000;

/** Sem IA: só as regras do aparelho. */
async function interpretarLocal(texto: string, dia: string): Promise<Interpretacao | null> {
  const r = validarProposta(propostaSimples(texto, dia));
  return r.ok ? { proposta: r.proposta, daIa: false, aviso: null } : null;
}

/**
 * Captura: a pessoa escreve do jeito que fala ("pagar IPVA sexta"), o app propõe
 * e nada é gravado sem confirmação.
 */
export function Captura({
  dia,
  confirmar,
  compartilhado,
  compartilhadoUsado,
  interpretar = interpretarLocal,
}: {
  dia: string;
  confirmar(proposta: Proposta): Promise<boolean>;
  compartilhado?: Compartilhado | null;
  /**
   * Avisa que o texto compartilhado já virou proposta: quem guarda o texto o esquece, para
   * ele não voltar (nem ir de novo para a IA) quando a tela Hoje abrir outra vez.
   */
  compartilhadoUsado?: () => void;
  /** Texto → proposta (com a IA, se ligada; src/ia.ts). */
  interpretar?: (texto: string, dia: string) => Promise<Interpretacao | null>;
}) {
  const [texto, setTexto] = useState('');
  const [proposta, setProposta] = useState<Proposta | null>(null);
  const [editando, setEditando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [daIa, setDaIa] = useState(false);
  // Cada pedido ganha um número; a resposta de um pedido antigo (o texto mudou) é ignorada.
  const pedido = useRef(0);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const confirmarBotao = useRef<HTMLButtonElement>(null);

  async function propor(t: string) {
    const limpo = t.slice(0, MAX_TEXTO_CAPTURA).trim();
    if (!limpo) return;
    const n = ++pedido.current;
    setProposta(null);
    setEditando(false);
    setPensando(true);
    let r: Interpretacao | null;
    try {
      r = await interpretar(limpo, dia);
    } catch {
      r = await interpretarLocal(limpo, dia);
    }
    if (n !== pedido.current) return;
    setPensando(false);
    if (!r) return;
    setProposta(r.proposta);
    setDaIa(r.daIa);
    if (r.aviso) avisar(r.aviso, TEMPO_AVISO_IA_MS);
  }

  useEffect(() => {
    if (!compartilhado) return;
    setTexto(compartilhado.texto.slice(0, MAX_TEXTO_CAPTURA));
    void propor(compartilhado.texto);
    compartilhadoUsado?.();
  }, [compartilhado]);

  // A proposta aparece: o foco vai para "Confirmar", que o TalkBack lê junto com a pergunta
  // (aria-describedby); no teclado, Enter de novo confirma.
  useEffect(() => {
    if (proposta && !editando) confirmarBotao.current?.focus();
  }, [proposta, editando]);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  function avisar(mensagem: string, tempo = TEMPO_AVISO_MS) {
    clearTimeout(temporizador.current);
    setAviso(mensagem);
    temporizador.current = setTimeout(() => setAviso(null), tempo);
  }

  async function gravar(p: Proposta) {
    setGravando(true);
    const ok = await confirmar(p);
    setGravando(false);
    if (!ok) return;
    setProposta(null);
    setEditando(false);
    setTexto('');
    avisar(p.tipo === 'ideia' ? 'Ideia guardada.' : 'Tarefa criada.');
  }

  function descartar() {
    setProposta(null);
    setEditando(false);
    setTexto('');
  }

  return (
    <div class="captura">
      <form
        class="nova"
        onSubmit={(e) => {
          e.preventDefault();
          void propor(texto);
        }}
      >
        <label class="oculto" for="captura-texto">
          O que anotar
        </label>
        <div class="nova-linha">
          <input
            id="captura-texto"
            value={texto}
            maxLength={MAX_TEXTO_CAPTURA}
            placeholder="Anote algo: pagar IPVA sexta…"
            enterKeyHint="go"
            autoComplete="off"
            onInput={(e) => {
              setTexto(e.currentTarget.value);
              setProposta(null);
              pedido.current++;
              setPensando(false);
            }}
          />
          <button type="submit" class="principal" disabled={!texto.trim() || pensando}>
            Anotar
          </button>
        </div>
      </form>

      {pensando && <p class="dica">Perguntando à IA…</p>}

      {proposta && !editando && (
        <section class="proposta" aria-label="Confirmar anotação">
          {daIa && <p class="origem-proposta">✨ Proposta da IA. Confira antes de confirmar.</p>}
          <p class="proposta-texto" id="proposta-pergunta">
            {descreverProposta(proposta, dia)}
          </p>
          <div class="botoes">
            <button type="button" class="perigo" onClick={descartar}>
              Descartar
            </button>
            <span class="espaco" />
            <button type="button" class="secundario" onClick={() => setEditando(true)}>
              Editar
            </button>
            <button
              type="button"
              class="principal"
              ref={confirmarBotao}
              aria-describedby="proposta-pergunta"
              disabled={gravando}
              onClick={() => void gravar(proposta)}
            >
              Confirmar
            </button>
          </div>
        </section>
      )}

      {proposta && editando && (
        <EditarProposta proposta={proposta} gravando={gravando} voltar={() => setEditando(false)} confirmar={(p) => void gravar(p)} />
      )}

      <p class="aviso-captura" role="status">
        {aviso}
      </p>
    </div>
  );
}

function EditarProposta({
  proposta,
  gravando,
  voltar,
  confirmar,
}: {
  proposta: Proposta;
  gravando: boolean;
  voltar(): void;
  confirmar(p: Proposta): void;
}) {
  const [tipo, setTipo] = useState<'tarefa' | 'ideia'>(proposta.tipo === 'ideia' ? 'ideia' : 'tarefa');
  const [titulo, setTitulo] = useState(proposta.titulo);
  const [data, setData] = useState(proposta.data ?? '');
  const [hora, setHora] = useState(proposta.hora ?? '');
  const campo = useRef<HTMLInputElement>(null);

  // A pessoa pediu para editar: o foco vai para o título.
  useEffect(() => campo.current?.focus(), []);

  function enviar(e: Event) {
    e.preventDefault();
    const editada: Proposta =
      tipo === 'ideia'
        ? { ...proposta, tipo, titulo, data: null, hora: null, recorrencia: null }
        : { ...proposta, tipo, titulo, data: data || null, hora: hora || null };
    const r = validarProposta(editada);
    if (r.ok) confirmar(r.proposta);
  }

  return (
    <form class="proposta editando" onSubmit={enviar}>
      <fieldset class="tipo">
        <legend class="oculto">Tipo</legend>
        <label>
          <input type="radio" class="radio" name="tipo" checked={tipo === 'tarefa'} onChange={() => setTipo('tarefa')} /> Tarefa
        </label>
        <label>
          <input type="radio" class="radio" name="tipo" checked={tipo === 'ideia'} onChange={() => setTipo('ideia')} /> Ideia
        </label>
      </fieldset>
      <label for="proposta-titulo">{tipo === 'ideia' ? 'Ideia' : 'Título'}</label>
      <input
        id="proposta-titulo"
        ref={campo}
        value={titulo}
        maxLength={MAX_TITULO}
        enterKeyHint="done"
        onInput={(e) => setTitulo(e.currentTarget.value)}
      />
      {tipo === 'tarefa' && (
        <>
          <label for="proposta-data">Prazo</label>
          <div class="prazo">
            <input id="proposta-data" type="date" value={data} onInput={(e) => setData(e.currentTarget.value)} />
            <button type="button" class="secundario" disabled={!data} onClick={() => setData('')}>
              Sem prazo
            </button>
          </div>
          <label for="proposta-hora">Hora (opcional)</label>
          <input id="proposta-hora" type="time" value={hora} onInput={(e) => setHora(e.currentTarget.value)} />
        </>
      )}
      <div class="botoes">
        <button type="button" class="secundario" onClick={voltar}>
          Voltar
        </button>
        <button type="submit" class="principal" disabled={!titulo.trim() || gravando}>
          Confirmar
        </button>
      </div>
    </form>
  );
}
