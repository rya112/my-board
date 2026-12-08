import type { Bot } from 'grammy';
import type { BotFullInfo, Update } from 'grammy/types';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarBot } from '../src/bot/bot.ts';
import type { RepositorioTarefas, TarefaResumo } from '../src/tarefas/repositorio.ts';

/** Bot de ponta a ponta sem rede: as chamadas à API do Telegram são capturadas aqui. */

const MEU_CHAT = 111;
const ESTRANHO = 999;
// 22:00 de 8/12 em São Paulo (01:00 UTC de 9/12): o "hoje" tem de ser 8/12.
const AGORA = new Date('2026-12-09T01:00:00Z');

const BOT_INFO = {
  id: 1,
  is_bot: true,
  first_name: 'My Board',
  username: 'my_board_teste_bot',
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
} as BotFullInfo;

function repositorioEmMemoria() {
  type Linha = { -readonly [K in keyof TarefaResumo]: TarefaResumo[K] } & { estado: 'aberta' | 'concluida' };
  const tarefas = new Map<string, Linha>();
  let n = 0;
  const repo: RepositorioTarefas = {
    async doDia(dia) {
      const abertas = [...tarefas.values()].filter((t) => t.estado === 'aberta');
      return {
        tarefas: abertas.filter((t) => t.prazo !== null && t.prazo <= dia).sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? '')),
        semPrazo: abertas.filter((t) => t.prazo === null).length,
      };
    },
    async criar({ titulo, prazo }) {
      const t = {
        id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
        titulo,
        esforco: 'M' as const,
        prazo,
        estado: 'aberta' as const,
      };
      tarefas.set(t.id, t);
      return t;
    },
    async concluir(id) {
      const t = tarefas.get(id);
      if (t?.estado !== 'aberta') return null;
      t.estado = 'concluida';
      return t;
    },
    async adiar(id, novoPrazo) {
      const t = tarefas.get(id);
      if (t?.estado !== 'aberta') return null;
      t.prazo = novoPrazo;
      return t;
    },
  };
  return { repo, tarefas };
}

interface Chamada {
  metodo: string;
  dados: Record<string, unknown>;
}

let updateId = 0;
function mensagem(chat: number, texto: string): Update {
  const comando = texto.startsWith('/') ? texto.split(' ')[0] : undefined;
  return {
    update_id: ++updateId,
    message: {
      message_id: updateId,
      date: 0,
      chat: { id: chat, type: 'private', first_name: 'R' },
      from: { id: chat, is_bot: false, first_name: 'R' },
      text: texto,
      ...(comando ? { entities: [{ type: 'bot_command' as const, offset: 0, length: comando.length }] } : {}),
    },
  };
}

function clique(chat: number, dados: string): Update {
  return {
    update_id: ++updateId,
    callback_query: {
      id: `cb${updateId}`,
      from: { id: chat, is_bot: false, first_name: 'R' },
      chat_instance: 'x',
      data: dados,
      message: { message_id: 1, date: 0, chat: { id: chat, type: 'private', first_name: 'R' }, text: 'lista' },
    },
  };
}

describe('bot', () => {
  let bot: Bot;
  let chamadas: Chamada[];
  let logs: string[];
  let memoria: ReturnType<typeof repositorioEmMemoria>;

  beforeEach(() => {
    memoria = repositorioEmMemoria();
    chamadas = [];
    logs = [];
    bot = criarBot({
      token: '123:teste',
      chatsAutorizados: new Set([MEU_CHAT]),
      tarefas: memoria.repo,
      fuso: 'America/Sao_Paulo',
      agora: () => AGORA,
      log: (m) => logs.push(m),
      botInfo: BOT_INFO,
    });
    bot.api.config.use(async (_anterior, metodo, dados) => {
      chamadas.push({ metodo, dados: dados as Record<string, unknown> });
      return { ok: true, result: true } as never;
    });
  });

  const enviadas = () => chamadas.filter((c) => c.metodo === 'sendMessage').map((c) => String(c.dados.text));

  it('ignora chat fora da lista, sem responder, e registra o id', async () => {
    await bot.handleUpdate(mensagem(ESTRANHO, '/hoje'));
    await bot.handleUpdate(clique(ESTRANHO, 'f|h|00000000-0000-4000-8000-000000000001'));
    expect(chamadas).toEqual([]);
    expect(logs).toEqual([
      'Mensagem de um chat não autorizado (id 999), ignorada.',
      'Mensagem de um chat não autorizado (id 999), ignorada.',
    ]);
  });

  it('/nova cria para hoje no fuso de São Paulo', async () => {
    await bot.handleUpdate(mensagem(MEU_CHAT, '/nova Pagar IPVA'));
    expect([...memoria.tarefas.values()]).toMatchObject([{ titulo: 'Pagar IPVA', prazo: '2026-12-08' }]);
    expect(enviadas()).toEqual(['Criada para hoje: Pagar IPVA']);
  });

  it('/nova sem título explica o uso', async () => {
    await bot.handleUpdate(mensagem(MEU_CHAT, '/nova'));
    expect(enviadas()[0]).toMatch(/\/nova Pagar IPVA/);
    expect(memoria.tarefas.size).toBe(0);
  });

  it('/hoje lista com botões de concluir e adiar', async () => {
    await memoria.repo.criar({ titulo: 'Estudar Spring AI', prazo: '2026-12-08', origem: 'teste' });
    await bot.handleUpdate(mensagem(MEU_CHAT, '/hoje'));
    const envio = chamadas.find((c) => c.metodo === 'sendMessage');
    expect(envio?.dados.text).toContain('Hoje · ter 08/12');
    expect(envio?.dados.text).toContain('• Estudar Spring AI');
    expect(JSON.stringify(envio?.dados.reply_markup)).toContain('✅ Estudar Spring AI');
  });

  it('botão ✅ conclui e atualiza a mensagem', async () => {
    const t = await memoria.repo.criar({ titulo: 'Gravar vídeo', prazo: '2026-12-08', origem: 'teste' });
    await bot.handleUpdate(clique(MEU_CHAT, `f|h|${t.id}`));
    expect(memoria.tarefas.get(t.id)?.estado).toBe('concluida');
    expect(chamadas.map((c) => c.metodo)).toEqual(['answerCallbackQuery', 'editMessageText']);
    expect(chamadas[0]?.dados.text).toBe('✅ Gravar vídeo');
    expect(chamadas[1]?.dados.text).toContain('Nada pendente');
  });

  it('botão ⏭ adia para amanhã', async () => {
    const t = await memoria.repo.criar({ titulo: 'Ligar no banco', prazo: '2026-12-08', origem: 'teste' });
    await bot.handleUpdate(clique(MEU_CHAT, `a|a|${t.id}`));
    expect(memoria.tarefas.get(t.id)?.prazo).toBe('2026-12-09');
    expect(chamadas[0]?.dados.text).toBe('⏭ Ligar no banco: amanhã');
  });

  it('clicar duas vezes avisa que a tarefa já não está aberta', async () => {
    const t = await memoria.repo.criar({ titulo: 'X', prazo: '2026-12-08', origem: 'teste' });
    await bot.handleUpdate(clique(MEU_CHAT, `f|h|${t.id}`));
    await bot.handleUpdate(clique(MEU_CHAT, `f|h|${t.id}`));
    expect(chamadas.filter((c) => c.metodo === 'answerCallbackQuery').map((c) => c.dados.text)).toEqual([
      '✅ X',
      'Essa tarefa já não está aberta.',
    ]);
  });

  it('texto livre orienta a usar /nova', async () => {
    await bot.handleUpdate(mensagem(MEU_CHAT, 'comprar pão'));
    expect(enviadas()[0]).toMatch(/\/nova/);
    expect(memoria.tarefas.size).toBe(0);
  });
});
