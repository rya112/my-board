/** O que não é tarefa nem compromisso: fica guardado para ver depois. */
export interface Ideia {
  readonly id: string;
  readonly texto: string;
  /** Instante ISO 8601 (UTC). */
  readonly criadaEm: string;
}

export interface RepositorioIdeias {
  criar(texto: string, origem?: string): Promise<Ideia>;
  /** As mais recentes primeiro. */
  listar(): Promise<Ideia[]>;
  /** Apaga de vez (ideia não é livro de eventos). `false` se não existia. */
  remover(id: string): Promise<boolean>;
}
