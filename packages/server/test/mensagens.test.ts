import { describe, expect, it } from 'vitest';
import { dadosBotao, escapar, lerDadosBotao, MAX_BOTOES, telaDoDia } from '../src/bot/mensagens.ts';
import type { TarefaResumo } from '../src/tarefas/repositorio.ts';

const HOJE = '2026-12-08';
const tarefa = (n: number, prazo: string | null = HOJE): TarefaResumo => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  titulo: `Tarefa ${n}`,
  esforco: 'M',
  prazo,
});

describe('telaDoDia', () => {
  it('dia vazio, com a contagem das sem prazo', () => {
    const tela = telaDoDia({ tarefas: [], semPrazo: 2 }, HOJE, 'h');
    expect(tela.texto).toContain('Hoje · ter 08/12');
    expect(tela.texto).toContain('Nada pendente');
    expect(tela.texto).toContain('Sem prazo: 2');
    expect(tela.teclado).toEqual([]);
  });

  it('separa atrasadas (com a data) das de hoje', () => {
    const tela = telaDoDia({ tarefas: [tarefa(1, '2026-12-04'), tarefa(2)], semPrazo: 0 }, HOJE, 'h');
    expect(tela.texto).toMatch(/Atrasadas<\/b>\n• Tarefa 1 <i>\(sex 04\/12\)<\/i>\n\n📌 <b>Hoje<\/b>\n• Tarefa 2$/);
  });

  it('botões conforme o modo', () => {
    const dia = { tarefas: [tarefa(1)], semPrazo: 0 };
    expect(telaDoDia(dia, HOJE, 'h').teclado[0]?.map((b) => b.texto)).toEqual(['✅ Tarefa 1', '⏭ amanhã']);
    expect(telaDoDia(dia, HOJE, 'f').teclado[0]?.map((b) => b.texto)).toEqual(['✅ Tarefa 1']);
    expect(telaDoDia(dia, HOJE, 'a').teclado[0]?.map((b) => b.texto)).toEqual(['⏭ Tarefa 1']);
  });

  it(`limita a ${MAX_BOTOES} linhas de botões`, () => {
    const tarefas = Array.from({ length: MAX_BOTOES + 3 }, (_, i) => tarefa(i));
    const tela = telaDoDia({ tarefas, semPrazo: 0 }, HOJE, 'h');
    expect(tela.teclado).toHaveLength(MAX_BOTOES);
    expect(tela.texto).toContain('+3 sem botão');
  });

  it('escapa HTML dos títulos', () => {
    const tela = telaDoDia({ tarefas: [{ ...tarefa(1), titulo: '<b>x</b> & y' }], semPrazo: 0 }, HOJE, 'h');
    expect(tela.texto).toContain('&lt;b&gt;x&lt;/b&gt; &amp; y');
  });
});

describe('dados dos botões', () => {
  it('ida e volta, dentro do limite de 64 bytes do Telegram', () => {
    const id = tarefa(1).id;
    const dados = dadosBotao('f', 'h', id);
    expect(Buffer.byteLength(dados)).toBeLessThanOrEqual(64);
    expect(lerDadosBotao(dados)).toEqual({ acao: 'f', modo: 'h', id });
  });

  it('recusa dados estranhos', () => {
    for (const d of ['', 'x|h|1', 'f|z|1', 'f|h|', 'f|h|1|2']) expect(lerDadosBotao(d)).toBeNull();
  });

  it('escapar', () => {
    expect(escapar('a<b>&c')).toBe('a&lt;b&gt;&amp;c');
  });
});
