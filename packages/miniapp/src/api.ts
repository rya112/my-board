/** Cliente da API do My Board. Toda chamada leva o initData, que o servidor valida. */

export interface Tarefa {
  readonly id: string;
  readonly titulo: string;
  readonly esforco: 'P' | 'M' | 'G';
  readonly prazo: string | null;
}

export interface Hoje {
  readonly dia: string;
  /** Abertas com prazo até hoje, atrasadas primeiro. */
  readonly abertas: readonly Tarefa[];
  /** Concluídas hoje. */
  readonly feitas: readonly Tarefa[];
  readonly semPrazo: number;
}

export type MotivoErro = 'sessao-expirada' | 'nao-autorizado' | 'tarefa-nao-aberta' | 'rede' | 'servidor';

export class ErroApi extends Error {
  readonly motivo: MotivoErro;
  constructor(motivo: MotivoErro) {
    super(motivo);
    this.motivo = motivo;
  }
}

export function criarApi(initData: string, base = '/api') {
  async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    let resposta: Response;
    try {
      resposta = await fetch(`${base}${caminho}`, {
        method: metodo,
        headers: { authorization: `tma ${initData}`, ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}) },
        ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
      });
    } catch {
      throw new ErroApi('rede');
    }
    if (resposta.ok) return (await resposta.json()) as T;
    const { erro } = (await resposta.json().catch(() => ({}))) as { erro?: string };
    if (erro === 'sessao-expirada' || erro === 'nao-autorizado' || erro === 'tarefa-nao-aberta') throw new ErroApi(erro);
    throw new ErroApi('servidor');
  }

  return {
    hoje: () => chamar<Hoje>('GET', '/hoje'),
    concluir: (id: string) => chamar<{ tarefa: Tarefa }>('POST', `/tarefas/${encodeURIComponent(id)}/concluir`),
    adiar: (id: string) => chamar<{ tarefa: Tarefa }>('POST', `/tarefas/${encodeURIComponent(id)}/adiar`, {}),
    editar: (id: string, mudancas: { titulo?: string; prazo?: string | null }) =>
      chamar<{ tarefa: Tarefa }>('PATCH', `/tarefas/${encodeURIComponent(id)}`, mudancas),
  };
}

export type Api = ReturnType<typeof criarApi>;
