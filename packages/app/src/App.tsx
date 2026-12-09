import { type Proposta, somarDias } from '@my-board/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Captura, type Compartilhado } from './Captura.tsx';
import { type Acoes, Aviso, BarraDesfazer, Cabecalho, Feitas, Secao } from './componentes.tsx';
import type { Dados } from './dados.ts';
import { adiarLocal, concluirLocal, editarLocal, removerLocal, separar, vazio } from './estado.ts';
import type { Hoje, Tarefa } from './tipos.ts';

/** Quanto tempo a barra "Desfazer" fica na tela. */
export const TEMPO_DESFAZER_MS = 6000;

interface Desfazer {
  readonly texto: string;
  readonly id: string;
}

export function App({ dados, compartilhado }: { dados: Dados; compartilhado?: Compartilhado | null }) {
  const [hoje, setHoje] = useState<Hoje | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [desfazer, setDesfazer] = useState<Desfazer | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function carregar() {
    try {
      setHoje(await dados.hoje());
    } catch {
      setErro('Não foi possível abrir as tarefas.');
    }
  }

  useEffect(() => {
    void carregar();
    return () => clearTimeout(temporizador.current);
  }, [dados]);

  function oferecerDesfazer(texto: string, id: string) {
    clearTimeout(temporizador.current);
    setDesfazer({ texto, id });
    temporizador.current = setTimeout(() => setDesfazer(null), TEMPO_DESFAZER_MS);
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

  async function reabrir(id: string) {
    clearTimeout(temporizador.current);
    setDesfazer(null);
    try {
      await dados.reabrir(id);
    } catch {
      setErro('Não foi possível desfazer.');
    }
    await carregar();
  }

  if (!hoje) return <Aviso texto={erro ?? 'Carregando…'} />;

  const amanha = somarDias(hoje.dia, 1);
  const acoes: Acoes = {
    concluir: async (t: Tarefa) => {
      if (
        await agir(
          (h) => concluirLocal(h, t.id),
          () => dados.concluir(t.id),
        )
      )
        oferecerDesfazer(`Concluída: ${t.titulo}`, t.id);
    },
    adiar: (t: Tarefa) =>
      void agir(
        (h) => adiarLocal(h, t.id, amanha),
        () => dados.adiar(t.id, amanha),
      ),
    salvar: (t: Tarefa, mudancas: { titulo: string; prazo: string | null }) =>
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
        oferecerDesfazer(`Removida: ${t.titulo}`, t.id);
    },
  };

  const { atrasadas, deHoje } = separar(hoje);
  return (
    <main>
      <Cabecalho hoje={hoje} />
      <Captura dia={hoje.dia} confirmar={confirmar} compartilhado={compartilhado} />
      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      {vazio(hoje) ? (
        <p class="vazio">Anote acima o que você precisa fazer. O My Board mostra o que vence hoje e guarda tudo só neste celular.</p>
      ) : (
        hoje.abertas.length === 0 && hoje.feitas.length === 0 && <p class="vazio">Nada vence hoje. ✨</p>
      )}
      <Secao titulo="Atrasadas" tarefas={atrasadas} dia={hoje.dia} acoes={acoes} />
      <Secao titulo="Hoje" tarefas={deHoje} dia={hoje.dia} acoes={acoes} />
      <Feitas tarefas={hoje.feitas} />
      <Secao titulo="Próximas" tarefas={hoje.proximas} dia={hoje.dia} acoes={acoes} recolhida />
      <Secao titulo="Sem prazo" tarefas={hoje.semPrazo} dia={hoje.dia} acoes={acoes} recolhida />
      <p class="rodape">
        <a href="#diagnostico">Diagnóstico</a> · {__BUILD__}
      </p>
      {desfazer && <BarraDesfazer texto={desfazer.texto} desfazer={() => void reabrir(desfazer.id)} />}
    </main>
  );
}
