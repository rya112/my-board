import { XP_PADRAO } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import { comReagendamento } from '../src/avisos/reagendar.ts';
import { exportarBanco, restaurarBanco } from '../src/banco/backup.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { converterBackup, MIGRACOES, migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { type Dados, dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const HOJE = '2026-12-10';

/** Um relógio que só anda quando o teste manda. */
function relogioDeTeste() {
  let instante = Date.UTC(2026, 11, 10, 12);
  let dia = HOJE;
  return {
    agora: () => new Date(instante),
    dia: () => dia,
    andar(minutos: number) {
      instante += minutos * 60_000;
    },
    mudarDia(novo: string) {
      dia = novo;
    },
  };
}

async function noBanco() {
  const { banco, db } = bancoEmMemoria();
  await migrar(banco);
  const relogio = relogioDeTeste();
  let n = 0;
  const novoId = () => `id-${++n}`;
  const dados = dadosDoRepositorio(
    {
      tarefas: criarRepositorioTarefas(banco, relogio, novoId),
      ideias: criarRepositorioIdeias(banco, relogio, novoId),
      configuracoes: criarRepositorioConfiguracoes(banco, relogio),
      backup: { exportar: () => exportarBanco(banco, relogio.agora()), restaurar: (c) => restaurarBanco(banco, c) },
      xp: { saldo: (dia) => saldoXp(banco, dia) },
      semanas: repositorioSemanas(banco),
    },
    relogio.dia,
  );
  const livro = () =>
    db.prepare('select tarefa_id, ocorrencia, dia, pontos, motivo, regra from xp_lancamentos order by rowid').all() as Record<
      string,
      unknown
    >[];
  return { dados, relogio, db, livro };
}

function emMemoria() {
  const relogio = relogioDeTeste();
  return { dados: dadosEmMemoria(relogio.dia, [], relogio.agora), relogio };
}

async function criarETerminar(dados: Dados, relogio: ReturnType<typeof relogioDeTeste>, titulo: string, minutos = 10) {
  await dados.criar({ titulo, prazo: relogio.dia() });
  const t = (await dados.hoje()).abertas.find((x) => x.titulo === titulo);
  relogio.andar(minutos);
  return { id: t?.id ?? '', xp: await dados.concluir(t?.id ?? '') };
}

// As mesmas regras no banco do aparelho e em memória (navegador).
describe.each([
  ['banco', noBanco],
  ['memória', async () => ({ ...emMemoria(), livro: null })],
] as const)('XP (%s)', (_, montar) => {
  it('concluir rende pelo esforço; desfazer estorna; concluir de novo rende de novo', async () => {
    const { dados, relogio } = await montar();
    const { id, xp } = await criarETerminar(dados, relogio, 'Estudar');
    expect(xp).toEqual({ pontos: 10, bonus: 0, regra: null });
    expect(await dados.saldoXp()).toEqual({ hoje: 10, total: 10 });
    await dados.reabrir(id);
    expect(await dados.saldoXp()).toEqual({ hoje: 0, total: 0 });
    expect((await dados.concluir(id))?.pontos).toBe(10);
    expect(await dados.saldoXp()).toEqual({ hoje: 10, total: 10 });
  });

  it('anti-farm: criada e concluída em menos de 5 minutos não rende', async () => {
    const { dados, relogio } = await montar();
    expect((await criarETerminar(dados, relogio, 'Rápida', 4)).xp).toEqual({ pontos: 0, bonus: 0, regra: 'anti-farm' });
    expect(await dados.saldoXp()).toEqual({ hoje: 0, total: 0 });
  });

  it('bônus da frente em foco e teto diário', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigXp({ ...XP_PADRAO, foco: { etiqueta: 'conteudo', bonus: 50 }, tetoDiario: 30 });
    expect((await criarETerminar(dados, relogio, 'Gravar #Conteúdo')).xp).toEqual({ pontos: 15, bonus: 5, regra: null });
    expect((await criarETerminar(dados, relogio, 'Editar #conteudo')).xp).toEqual({ pontos: 15, bonus: 5, regra: null });
    expect((await criarETerminar(dados, relogio, 'Mais uma')).xp).toEqual({ pontos: 0, bonus: 0, regra: 'teto' });
    // No dia seguinte, o teto recomeça.
    relogio.mudarDia('2026-12-11');
    expect((await criarETerminar(dados, relogio, 'Amanhã')).xp?.pontos).toBe(10);
    expect(await dados.saldoXp()).toEqual({ hoje: 10, total: 40 });
  });

  it('desligado: nada entra no livro', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigXp({ ...XP_PADRAO, ligado: false });
    expect((await criarETerminar(dados, relogio, 'Sem XP')).xp).toBeNull();
    expect(await dados.saldoXp()).toEqual({ hoje: 0, total: 0 });
    await expect(dados.salvarConfigXp({ ...XP_PADRAO, tetoDiario: 0 })).rejects.toThrow('teto');
  });

  it('recorrente: cada ocorrência rende; desfazer hoje não mexe em ontem', async () => {
    const { dados, relogio } = await montar();
    await dados.confirmar({ tipo: 'tarefa', titulo: 'Regar', data: HOJE, hora: null, esforco: 'P', recorrencia: { tipo: 'diaria' } });
    const id = (await dados.hoje()).abertas[0]?.id ?? '';
    relogio.andar(10);
    expect((await dados.concluir(id))?.pontos).toBe(5);
    relogio.mudarDia('2026-12-11');
    relogio.andar(24 * 60);
    expect((await dados.concluir(id))?.pontos).toBe(5);
    await dados.reabrir(id);
    expect(await dados.saldoXp()).toEqual({ hoje: 0, total: 5 });
  });

  it('o XP vai no backup e volta igual', async () => {
    const { dados, relogio } = await montar();
    await criarETerminar(dados, relogio, 'Estudar');
    await dados.salvarConfigXp({ ...XP_PADRAO, pontos: { P: 1, M: 2, G: 3 } });
    const copia = await dados.exportar();
    expect(copia.tabelas.xp_lancamentos).toHaveLength(1);
    const outro = await montar();
    await outro.dados.restaurar(copia);
    expect(await outro.dados.saldoXp()).toEqual({ hoje: 10, total: 10 });
    expect((await outro.dados.configXp()).pontos).toEqual({ P: 1, M: 2, G: 3 });
  });
});

describe('livro-razão no banco', () => {
  it('só aceita inserção; desfazer vira um estorno no dia em que o XP entrou', async () => {
    const { dados, relogio, db, livro } = await noBanco();
    const { id } = await criarETerminar(dados, relogio, 'Estudar');
    relogio.mudarDia('2026-12-11');
    await dados.reabrir(id);
    expect(livro()).toEqual([
      { tarefa_id: id, ocorrencia: null, dia: HOJE, pontos: 10, motivo: 'conclusao', regra: null },
      { tarefa_id: id, ocorrencia: null, dia: HOJE, pontos: -10, motivo: 'estorno', regra: null },
    ]);
    expect(() => db.prepare('delete from xp_lancamentos').run()).toThrow('só aceita inserção');
    expect(() => db.prepare('update xp_lancamentos set pontos = 1000').run()).toThrow('só aceita inserção');
  });

  it('conclusão que rendeu 0 (anti-farm) não gera estorno', async () => {
    const { dados, relogio, livro } = await noBanco();
    const { id } = await criarETerminar(dados, relogio, 'Rápida', 1);
    await dados.reabrir(id);
    expect(livro().map((l) => [l.pontos, l.motivo, l.regra])).toEqual([[0, 'conclusao', 'anti-farm']]);
  });

  it('nada tira pontos por atraso: adiar e deixar vencer não mexe no livro', async () => {
    const { dados, relogio, livro } = await noBanco();
    await dados.criar({ titulo: 'Atrasada', prazo: '2026-12-01' });
    const id = (await dados.hoje()).abertas[0]?.id ?? '';
    await dados.adiar(id);
    relogio.mudarDia('2026-12-20');
    await dados.hoje();
    expect(livro()).toEqual([]);
  });

  it('backup da versão 1 (sem o livro) restaura, com o livro vazio', async () => {
    const { dados, relogio } = await noBanco();
    await criarETerminar(dados, relogio, 'Estudar');
    const atual = await dados.exportar();
    const { xp_lancamentos: _, ...semLivro } = atual.tabelas;
    const versao1 = { ...atual, esquema: 1, tabelas: semLivro };
    const outro = await noBanco();
    await outro.dados.restaurar(versao1);
    expect((await outro.dados.hoje()).feitas.map((t) => t.titulo)).toEqual(['Estudar']);
    expect(await outro.dados.saldoXp()).toEqual({ hoje: 0, total: 0 });
    expect(() => converterBackup({ ...atual, esquema: 0 }, MIGRACOES.length)).toThrow('não sabe converter');
  });
});

describe('quem embrulha os dados', () => {
  it('o reagendamento devolve o XP da conclusão', async () => {
    const { dados, relogio } = emMemoria();
    await dados.criar({ titulo: 'A', prazo: HOJE });
    relogio.andar(10);
    const id = (await dados.hoje()).abertas[0]?.id ?? '';
    const disparar = vi.fn();
    expect((await comReagendamento(dados, disparar).concluir(id))?.pontos).toBe(10);
    expect(disparar).toHaveBeenCalledOnce();
  });
});
