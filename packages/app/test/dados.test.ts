import { describe, expect, it } from 'vitest';
import { dadosEmMemoria, tarefasDeExemplo } from '../src/dados.ts';
import type { Tarefa } from '../src/tipos.ts';

const t = (id: string, prazo: string | null): Tarefa => ({ id, titulo: id, esforco: 'M', prazo });

describe('dadosEmMemoria', () => {
  it('monta o dia: atrasadas primeiro, futuras de fora, sem prazo contadas', async () => {
    const dados = dadosEmMemoria(
      () => '2026-12-09',
      [t('hoje', '2026-12-09'), t('ontem', '2026-12-08'), t('amanha', '2026-12-10'), t('livre', null)],
    );
    const hoje = await dados.hoje();
    expect(hoje.dia).toBe('2026-12-09');
    expect(hoje.abertas.map((x) => x.id)).toEqual(['ontem', 'hoje']);
    expect(hoje.feitas).toEqual([]);
    expect(hoje.semPrazo).toBe(1);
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
    expect(hoje.semPrazo).toBe(1);
  });

  it('os exemplos têm atrasada, de hoje e sem prazo', async () => {
    const hoje = await dadosEmMemoria(() => '2026-12-09', tarefasDeExemplo('2026-12-09')).hoje();
    expect(hoje.abertas[0]?.prazo).toBe('2026-12-08');
    expect(hoje.abertas.length).toBe(3);
    expect(hoje.semPrazo).toBe(1);
  });
});
