import { describe, expect, it } from 'vitest';
import { dadosBotao, escapar, lerDadosBotao, MAX_BOTOES, MAX_LINHAS_MANHA, marcacao, telaDoDia, telaManha } from '../src/bot/mensagens.ts';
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

  it('check-in da noite: Feito, amanhã e remover; vazio comemora', () => {
    const tela = telaDoDia({ tarefas: [tarefa(1)], semPrazo: 0 }, HOJE, 'n');
    expect(tela.texto).toContain('🌙 Check-in da noite · ter 08/12');
    expect(tela.texto).toContain('Ficou em aberto');
    expect(tela.teclado[0]?.map((b) => b.texto)).toEqual(['✅ Tarefa 1', '⏭ amanhã', '🗑']);
    expect(telaDoDia({ tarefas: [], semPrazo: 0 }, HOJE, 'n').texto).toContain('Tudo resolvido por hoje');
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

  it('remover e o modo da noite', () => {
    const id = tarefa(1).id;
    expect(lerDadosBotao(dadosBotao('r', 'n', id))).toEqual({ acao: 'r', modo: 'n', id });
  });

  it('recusa dados estranhos', () => {
    for (const d of ['', 'x|h|1', 'f|z|1', 'f|h|', 'f|h|1|2', 'c|s|1']) expect(lerDadosBotao(d)).toBeNull();
  });

  it('escapar', () => {
    expect(escapar('a<b>&c')).toBe('a&lt;b&gt;&amp;c');
  });
});

describe('telaManha', () => {
  it('cabe em 10 linhas: até 5 tarefas, o resto aponta para o /hoje; atrasadas contadas', () => {
    const tarefas = [tarefa(0, '2026-12-05'), ...Array.from({ length: 8 }, (_, i) => tarefa(i + 1))];
    const tela = telaManha({ tarefas, semPrazo: 3 }, HOJE);
    const linhas = tela.texto.split('\n');
    expect(linhas[0]).toBe('<b>☀️ Bom dia · ter 08/12</b>');
    expect(linhas[2]).toBe('9 para hoje, 1 atrasada:');
    expect(linhas.filter((l) => l.startsWith('• '))).toHaveLength(MAX_LINHAS_MANHA);
    expect(tela.texto).toContain('+4 no /hoje');
    expect(tela.texto).toContain('Sem prazo: 3');
    expect(linhas.length).toBeLessThanOrEqual(10);
    expect(tela.teclado).toEqual([]);
  });

  it('dia livre', () => {
    expect(telaManha({ tarefas: [], semPrazo: 0 }, HOJE).texto).toBe('<b>☀️ Bom dia · ter 08/12</b>\n\nNada vence hoje. ✨');
  });

  it('botão do Mini App quando há endereço', () => {
    const tela = telaManha({ tarefas: [], semPrazo: 0 }, HOJE, 'https://exemplo.ts.net/app');
    expect(marcacao(tela)).toEqual({
      inline_keyboard: [[{ text: '📋 Abrir o My Board', web_app: { url: 'https://exemplo.ts.net/app' } }]],
    });
  });
});
