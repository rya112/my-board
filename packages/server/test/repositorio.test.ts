import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarRepositorioTarefas, type RepositorioTarefas } from '../src/tarefas/repositorio.ts';
import { type BancoDeTeste, criarBancoDeTeste, SEM_BANCO } from './apoio/banco-teste.ts';

describe.skipIf(SEM_BANCO)('repositório de tarefas (Postgres)', () => {
  let teste: BancoDeTeste;
  let repo: RepositorioTarefas;

  beforeAll(async () => {
    teste = await criarBancoDeTeste();
    repo = criarRepositorioTarefas(teste.banco);
  });
  afterAll(() => teste?.encerrar());

  // Conclusões só aceitam inserção, então cada teste trabalha com tarefas novas e confere só as suas.
  let sufixo = 0;
  beforeEach(() => {
    sufixo++;
  });
  const titulo = (t: string) => `${t} #${sufixo}`;

  it('doDia traz abertas com prazo até o dia, atrasadas primeiro, e conta as sem prazo', async () => {
    const antes = await repo.doDia('2030-01-10');
    await repo.criar({ titulo: titulo('hoje'), prazo: '2030-01-10', origem: 'teste' });
    await repo.criar({ titulo: titulo('atrasada'), prazo: '2030-01-08', origem: 'teste' });
    await repo.criar({ titulo: titulo('amanhã'), prazo: '2030-01-11', origem: 'teste' });
    await repo.criar({ titulo: titulo('sem prazo'), prazo: null, origem: 'teste' });

    const dia = await repo.doDia('2030-01-10');
    const minhas = dia.tarefas.filter((t) => t.titulo.endsWith(`#${sufixo}`)).map((t) => t.titulo);
    expect(minhas).toEqual([titulo('atrasada'), titulo('hoje')]);
    expect(dia.semPrazo).toBe(antes.semPrazo + 1);
  });

  it('concluir registra o evento uma única vez', async () => {
    const t = await repo.criar({ titulo: titulo('pagar'), prazo: '2030-02-01', origem: 'teste' });
    expect(await repo.concluir(t.id)).toMatchObject({ id: t.id });
    expect(await repo.concluir(t.id)).toBeNull();

    const eventos = await teste.banco.sql`select tipo, data_ocorrencia::text as dia from core.conclusoes where tarefa_id = ${t.id}`;
    expect(eventos).toEqual([{ tipo: 'concluida', dia: '2030-02-01' }]);
    expect((await repo.doDia('2030-02-01')).tarefas.some((x) => x.id === t.id)).toBe(false);
  });

  it('adiar muda o prazo só de tarefa aberta', async () => {
    const t = await repo.criar({ titulo: titulo('ligar'), prazo: '2030-03-01', origem: 'teste' });
    expect(await repo.adiar(t.id, '2030-03-02')).toMatchObject({ prazo: '2030-03-02' });
    await repo.concluir(t.id);
    expect(await repo.adiar(t.id, '2030-03-05')).toBeNull();
  });

  it('remover tira a tarefa das listas, sem apagar a linha nem registrar conclusão', async () => {
    const t = await repo.criar({ titulo: titulo('remover'), prazo: '2030-04-01', origem: 'teste' });
    expect(await repo.remover(t.id)).toMatchObject({ id: t.id });
    expect(await repo.remover(t.id)).toBeNull();
    expect(await repo.concluir(t.id)).toBeNull();
    expect((await repo.doDia('2030-04-01')).tarefas.some((x) => x.id === t.id)).toBe(false);

    const [linha] = await teste.banco.sql`select estado from core.tarefas where id = ${t.id}`;
    expect(linha).toEqual({ estado: 'removida' });
    expect(await teste.banco.sql`select 1 from core.conclusoes where tarefa_id = ${t.id}`).toHaveLength(0);
  });

  it('id inválido não chega ao banco', async () => {
    expect(await repo.concluir('nao-e-uuid')).toBeNull();
    expect(await repo.adiar('nao-e-uuid', '2030-01-01')).toBeNull();
    expect(await repo.remover('nao-e-uuid')).toBeNull();
  });
});
