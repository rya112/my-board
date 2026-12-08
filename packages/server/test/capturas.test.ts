import type { Proposta } from '@my-board/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarRepositorioCapturas, type RepositorioCapturas, VALIDADE_CAPTURA_MS } from '../src/captura/repositorio.ts';
import { type BancoDeTeste, criarBancoDeTeste, SEM_BANCO } from './apoio/banco-teste.ts';

const CHAT = 111;

const tarefa = (titulo: string, extra: Partial<Proposta> = {}): Proposta => ({
  tipo: 'tarefa',
  titulo,
  data: '2030-03-01',
  hora: null,
  esforco: 'P',
  recorrencia: null,
  ...extra,
});

describe.skipIf(SEM_BANCO)('repositório de capturas (Postgres)', () => {
  let teste: BancoDeTeste;
  let repo: RepositorioCapturas;

  beforeAll(async () => {
    teste = await criarBancoDeTeste();
    repo = criarRepositorioCapturas(teste.banco);
  });
  afterAll(() => teste?.encerrar());

  const agora = () => new Date();

  async function tarefaPorTitulo(titulo: string) {
    return teste.banco
      .sql`select titulo, prazo::text as prazo, esforco, recorrencia, notas, origem from core.tarefas where titulo = ${titulo}`;
  }

  it('confirmar cria a tarefa com prazo, esforço, recorrência e hora nas notas', async () => {
    const proposta = tarefa('Estudar Spring AI', { esforco: 'G', hora: '07:30', recorrencia: { tipo: 'semanal', dias: ['seg'] } });
    const { id } = await repo.criarPendente({ chatId: CHAT, texto: 'estudar spring ai toda segunda 7h30', proposta, via: 'ia' });
    expect(await tarefaPorTitulo('Estudar Spring AI')).toEqual([]);

    expect(await repo.confirmar(id, CHAT, agora())).toEqual({ status: 'criada', destino: 'tarefa', proposta });
    expect(await tarefaPorTitulo('Estudar Spring AI')).toEqual([
      {
        titulo: 'Estudar Spring AI',
        prazo: '2030-03-01',
        esforco: 'G',
        recorrencia: { tipo: 'semanal', dias: ['seg'] },
        notas: 'Às 07:30',
        origem: 'captura',
      },
    ]);
  });

  it('evento vira tarefa com a hora nas notas', async () => {
    const { id } = await repo.criarPendente({
      chatId: CHAT,
      texto: 'dentista amanhã às 14h',
      proposta: tarefa('Dentista', { tipo: 'evento', hora: '14:00' }),
      via: 'ia',
    });
    await repo.confirmar(id, CHAT, agora());
    expect(await tarefaPorTitulo('Dentista')).toMatchObject([{ notas: 'Evento às 14:00' }]);
  });

  it('ideia vai para core.ideias e aparece em ultimasIdeias', async () => {
    const proposta: Proposta = {
      tipo: 'ideia',
      titulo: 'Vídeo sobre RAG em Java',
      data: null,
      hora: null,
      esforco: 'M',
      recorrencia: null,
    };
    const { id } = await repo.criarPendente({ chatId: CHAT, texto: 'ideia: vídeo sobre RAG em Java', proposta, via: 'ia' });
    expect(await repo.confirmar(id, CHAT, agora())).toMatchObject({ status: 'criada', destino: 'ideia' });
    expect((await repo.ultimasIdeias(5))[0]).toMatchObject({ texto: 'Vídeo sobre RAG em Java' });
    expect(await tarefaPorTitulo('Vídeo sobre RAG em Java')).toEqual([]);
  });

  it('só o chat dono confirma, e uma vez só, mesmo com cliques simultâneos', async () => {
    const { id } = await repo.criarPendente({ chatId: CHAT, texto: 'x', proposta: tarefa('Concorrência'), via: 'simples' });
    expect(await repo.confirmar(id, 222, agora())).toEqual({ status: 'indisponivel' });

    const resultados = await Promise.all([repo.confirmar(id, CHAT, agora()), repo.confirmar(id, CHAT, agora())]);
    expect(resultados.map((r) => r.status).sort()).toEqual(['criada', 'indisponivel']);
    expect(await tarefaPorTitulo('Concorrência')).toHaveLength(1);
  });

  it('expira depois de 1 hora sem criar nada', async () => {
    const { id } = await repo.criarPendente({ chatId: CHAT, texto: 'x', proposta: tarefa('Expirada'), via: 'simples' });
    const depois = new Date(Date.now() + VALIDADE_CAPTURA_MS + 60_000);
    expect(await repo.confirmar(id, CHAT, depois)).toEqual({ status: 'expirada' });
    expect(await repo.confirmar(id, CHAT, depois)).toEqual({ status: 'indisponivel' });
    expect(await tarefaPorTitulo('Expirada')).toEqual([]);
  });

  it('descartar devolve o texto original e fecha a captura', async () => {
    const { id } = await repo.criarPendente({ chatId: CHAT, texto: 'pagar IPVA sexta', proposta: tarefa('Descartada'), via: 'ia' });
    expect(await repo.descartar(id, 222, agora())).toBeNull();
    expect(await repo.descartar(id, CHAT, agora())).toEqual({ texto: 'pagar IPVA sexta' });
    expect(await repo.descartar(id, CHAT, agora())).toBeNull();
    expect(await repo.confirmar(id, CHAT, agora())).toEqual({ status: 'indisponivel' });
  });

  it('id inválido não chega ao banco', async () => {
    expect(await repo.confirmar('nao-e-uuid', CHAT, agora())).toEqual({ status: 'indisponivel' });
    expect(await repo.descartar('nao-e-uuid', CHAT, agora())).toBeNull();
  });

  it('conta só as propostas da IA dentro da janela', async () => {
    const inicio = new Date(Date.now() - 1000);
    const antes = await repo.contarViaIaDesde(inicio);
    await repo.criarPendente({ chatId: CHAT, texto: 'a', proposta: tarefa('a'), via: 'ia' });
    await repo.criarPendente({ chatId: CHAT, texto: 'b', proposta: tarefa('b'), via: 'simples' });
    expect(await repo.contarViaIaDesde(inicio)).toBe(antes + 1);
    expect(await repo.contarViaIaDesde(new Date(Date.now() + 60_000))).toBe(0);
  });
});
