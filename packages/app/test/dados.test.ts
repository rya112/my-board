import { describe, expect, it } from 'vitest';
import { dadosEmMemoria, tarefasDeExemplo } from '../src/dados.ts';
import type { Tarefa } from '../src/tipos.ts';

const t = (id: string, prazo: string | null): Tarefa => ({ id, titulo: id, esforco: 'M', prazo });

describe('dadosEmMemoria', () => {
  it('monta o dia: atrasadas primeiro, próximas e sem prazo à parte', async () => {
    const dados = dadosEmMemoria(
      () => '2026-12-09',
      [t('hoje', '2026-12-09'), t('ontem', '2026-12-08'), t('amanha', '2026-12-10'), t('livre', null)],
    );
    const hoje = await dados.hoje();
    expect(hoje.dia).toBe('2026-12-09');
    expect(hoje.abertas.map((x) => x.id)).toEqual(['ontem', 'hoje']);
    expect(hoje.feitas).toEqual([]);
    expect(hoje.semPrazo.map((x) => x.id)).toEqual(['livre']);
    expect(hoje.proximas.map((x) => x.id)).toEqual(['amanha']);
  });

  it('concluir move para feitas e não deixa concluir de novo', async () => {
    const dados = dadosEmMemoria(() => '2026-12-09', [t('a', '2026-12-09')]);
    await dados.concluir('a');
    const hoje = await dados.hoje();
    expect(hoje.abertas).toEqual([]);
    expect(hoje.feitas.map((x) => x.id)).toEqual(['a']);
    await expect(dados.concluir('a')).rejects.toThrow('não está aberta');
  });

  it('adiar sem data vai para amanhã; com data, para a data', async () => {
    let dia = '2026-12-09';
    const dados = dadosEmMemoria(() => dia, [t('a', dia), t('b', dia)]);
    await dados.adiar('a');
    await dados.adiar('b', '2026-12-20');
    expect((await dados.hoje()).abertas).toEqual([]);
    dia = '2026-12-10';
    expect((await dados.hoje()).abertas.map((x) => x.id)).toEqual(['a']);
  });

  it('editar muda título e prazo', async () => {
    const dados = dadosEmMemoria(() => '2026-12-09', [t('a', '2026-12-09')]);
    await dados.editar('a', { titulo: 'Novo', prazo: null });
    const hoje = await dados.hoje();
    expect(hoje.abertas).toEqual([]);
    expect(hoje.semPrazo).toEqual([{ id: 'a', titulo: 'Novo', esforco: 'M', prazo: null }]);
  });

  it('criar, remover e reabrir (desfazer conclusão e remoção)', async () => {
    const dados = dadosEmMemoria(() => '2026-12-09');
    await dados.criar({ titulo: '  Nova  ', prazo: '2026-12-09' });
    const [nova] = (await dados.hoje()).abertas;
    expect(nova?.titulo).toBe('Nova');
    const id = nova?.id ?? '';
    await dados.concluir(id);
    await dados.reabrir(id);
    expect((await dados.hoje()).abertas.map((x) => x.id)).toEqual([id]);
    await dados.remover(id);
    expect((await dados.hoje()).abertas).toEqual([]);
    await dados.reabrir(id);
    await expect(dados.reabrir(id)).rejects.toThrow('já está aberta');
    expect((await dados.hoje()).feitas).toEqual([]);
  });

  it('os exemplos têm atrasada, de hoje, próxima e sem prazo', async () => {
    const hoje = await dadosEmMemoria(() => '2026-12-09', tarefasDeExemplo('2026-12-09')).hoje();
    expect(hoje.abertas[0]?.prazo).toBe('2026-12-08');
    expect(hoje.abertas.length).toBe(3);
    expect(hoje.semPrazo.length).toBe(1);
    expect(hoje.proximas.length).toBe(1);
  });

  it('confirmar proposta e ideias em memória', async () => {
    const dados = dadosEmMemoria(() => '2026-12-09');
    await dados.confirmar({ tipo: 'tarefa', titulo: 'Reunião', data: '2026-12-09', hora: '14:30', esforco: 'M', recorrencia: null });
    await dados.confirmar({ tipo: 'ideia', titulo: 'Livro', data: null, hora: null, esforco: 'M', recorrencia: null });
    expect((await dados.hoje()).abertas.map((t) => t.titulo)).toEqual(['Reunião às 14:30']);
    const [ideia] = await dados.ideias();
    expect(ideia?.texto).toBe('Livro');
    await dados.removerIdeia(ideia?.id ?? '');
    expect(await dados.ideias()).toEqual([]);
    await expect(dados.removerIdeia('x')).rejects.toThrow('não existe');
  });
});
