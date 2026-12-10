import type { Proposta } from '@my-board/core';
import { describe, expect, it } from 'vitest';
import { executarAcao } from '../src/avisos/acoes.ts';
import { exportarBanco, restaurarBanco } from '../src/banco/backup.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { type Dados, dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const QUARTA = '2026-12-09';
const academia: Proposta = {
  tipo: 'tarefa',
  titulo: 'Academia',
  data: QUARTA,
  hora: null,
  esforco: 'M',
  recorrencia: { tipo: 'semanal', dias: ['seg', 'qua'] },
};

/** Os dados sobre o SQLite, com um relógio que a gente avança. */
function noBanco(relogio: { dia: string }): () => Promise<Dados> {
  return async () => {
    const { banco } = bancoEmMemoria();
    await migrar(banco);
    let n = 0;
    let s = 0;
    const r = { agora: () => new Date(Date.UTC(2026, 11, 9, 12, 0, s++)), dia: () => relogio.dia };
    const novoId = () => `id-${++n}`;
    return dadosDoRepositorio(
      {
        tarefas: criarRepositorioTarefas(banco, r, novoId),
        ideias: criarRepositorioIdeias(banco, r, novoId),
        configuracoes: criarRepositorioConfiguracoes(banco, r),
        backup: { exportar: () => exportarBanco(banco, r.agora()), restaurar: (c) => restaurarBanco(banco, c) },
        xp: { saldo: (dia: string) => saldoXp(banco, dia) },
        semanas: repositorioSemanas(banco),
      },
      () => relogio.dia,
    );
  };
}

function emMemoria(relogio: { dia: string }): () => Promise<Dados> {
  return async () => dadosEmMemoria(() => relogio.dia);
}

for (const [nome, criar] of [
  ['banco', noBanco],
  ['memória', emMemoria],
] as const) {
  describe(`tarefas recorrentes (${nome})`, () => {
    it('aparece só nos dias dela; a de ontem não acumula; concluir uma não muda as próximas', async () => {
      const relogio = { dia: QUARTA };
      const dados = await criar(relogio)();
      await dados.confirmar(academia);

      let hoje = await dados.hoje();
      expect(hoje.abertas).toMatchObject([{ titulo: 'Academia', prazo: QUARTA, recorrencia: academia.recorrencia }]);
      expect(hoje.recorrentes).toMatchObject([{ titulo: 'Academia', prazo: QUARTA }]);
      expect(hoje.proximas).toEqual([]);
      const id = hoje.abertas[0]?.id ?? '';

      await dados.concluir(id);
      hoje = await dados.hoje();
      expect(hoje.abertas).toEqual([]);
      expect(hoje.feitas).toMatchObject([{ id, prazo: QUARTA }]);
      expect(hoje.recorrentes).toHaveLength(1);
      await expect(dados.concluir(id)).rejects.toThrow();

      // Quinta: não é dia. Segunda: é, mesmo com a de quarta concluída.
      relogio.dia = '2026-12-10';
      hoje = await dados.hoje();
      expect(hoje.abertas).toEqual([]);
      expect(hoje.feitas).toEqual([]);
      relogio.dia = '2026-12-14';
      expect((await dados.hoje()).abertas).toMatchObject([{ id, prazo: '2026-12-14' }]);

      // Segunda sem fazer; na quarta seguinte só aparece a de quarta (a de segunda ficou perdida).
      relogio.dia = '2026-12-16';
      expect((await dados.hoje()).abertas).toMatchObject([{ id, prazo: '2026-12-16' }]);
    });

    it('desfazer a conclusão de hoje volta a ocorrência; remover para de repetir e desfazer retoma', async () => {
      const relogio = { dia: QUARTA };
      const dados = await criar(relogio)();
      await dados.confirmar(academia);
      const id = (await dados.hoje()).abertas[0]?.id ?? '';

      await dados.concluir(id);
      await dados.reabrir(id);
      let hoje = await dados.hoje();
      expect(hoje.abertas).toMatchObject([{ id }]);
      expect(hoje.feitas).toEqual([]);
      await expect(dados.reabrir(id)).rejects.toThrow();

      await dados.remover(id);
      hoje = await dados.hoje();
      expect(hoje.abertas).toEqual([]);
      expect(hoje.recorrentes).toEqual([]);
      await dados.reabrir(id);
      expect((await dados.hoje()).recorrentes).toHaveLength(1);
    });

    it('não se adia; editar muda o título; sem dia de início é recusado', async () => {
      const relogio = { dia: QUARTA };
      const dados = await criar(relogio)();
      await dados.confirmar(academia);
      const id = (await dados.hoje()).abertas[0]?.id ?? '';
      await expect(dados.adiar(id, '2026-12-10')).rejects.toThrow();
      await dados.editar(id, { titulo: 'Musculação' });
      expect((await dados.hoje()).abertas).toMatchObject([{ titulo: 'Musculação', prazo: QUARTA }]);
      await expect(dados.editar(id, { prazo: null })).rejects.toThrow();
    });

    it('notificação: concluir funciona; adiar explica; "adiar todas" deixa as recorrentes de fora', async () => {
      const relogio = { dia: QUARTA };
      const dados = await criar(relogio)();
      await dados.confirmar(academia);
      await dados.criar({ titulo: 'Pagar luz', prazo: QUARTA });
      const hoje = await dados.hoje();
      const rec = hoje.abertas.find((t) => t.recorrencia);
      const luz = hoje.abertas.find((t) => !t.recorrencia);

      const adiar = await executarAcao(dados, { tipo: 'adiar', tarefaId: rec?.id ?? '' });
      expect(adiar.texto).toMatch(/não se adia/);
      expect(adiar.desfazer).toBeUndefined();

      const todas = await executarAcao(dados, { tipo: 'adiar-todas' });
      expect(todas.texto).toBe('Adiar “Pagar luz” para amanhã?');
      await todas.confirmar?.executar();
      const depois = await dados.hoje();
      expect(depois.abertas.map((t) => t.id)).toEqual([rec?.id]);
      expect(depois.proximas.map((t) => t.id)).toEqual([luz?.id]);

      const concluir = await executarAcao(dados, { tipo: 'concluir', tarefaId: rec?.id ?? '' });
      expect(concluir.texto).toBe('Concluída: Academia · sem XP: concluída logo depois de criada');
      expect((await dados.hoje()).feitas).toMatchObject([{ id: rec?.id }]);
    });
  });
}

describe('recorrentes no backup', () => {
  it('a regra e as ocorrências concluídas voltam na restauração', async () => {
    const relogio = { dia: QUARTA };
    const origem = await noBanco(relogio)();
    await origem.confirmar(academia);
    const id = (await origem.hoje()).abertas[0]?.id ?? '';
    await origem.concluir(id);
    const conteudo = await origem.exportar();

    for (const destino of [await noBanco(relogio)(), dadosEmMemoria(() => relogio.dia)]) {
      await destino.restaurar(conteudo);
      const hoje = await destino.hoje();
      expect(hoje.recorrentes).toMatchObject([{ id, recorrencia: academia.recorrencia }]);
      expect(hoje.feitas).toMatchObject([{ id }]);
      expect(hoje.abertas).toEqual([]);
    }
  });
});
