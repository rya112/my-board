import type { Proposta } from '@my-board/core';
import type { Bot } from 'grammy';
import type { BotFullInfo, Update } from 'grammy/types';
import { beforeEach, describe, expect, it } from 'vitest';
import { criarBot } from '../src/bot/bot.ts';
import { FalhaIa, type Interpretador } from '../src/captura/interpretador.ts';
import { type RepositorioCapturas, VALIDADE_CAPTURA_MS } from '../src/captura/repositorio.ts';
import { criarServicoCaptura } from '../src/captura/servico.ts';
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
  type Linha = { -readonly [K in keyof TarefaResumo]: TarefaResumo[K] } & { estado: 'aberta' | 'concluida' | 'removida' };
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
    async remover(id) {
      const t = tarefas.get(id);
      if (t?.estado !== 'aberta') return null;
      t.estado = 'removida';
      return t;
    },
  };
  return { repo, tarefas };
}

/** Capturas em memória: a mesma regra do repositório real (dono, estado, validade de 1 h). */
function capturasEmMemoria(tarefas: RepositorioTarefas) {
  const linhas = new Map<string, { chatId: number; texto: string; proposta: Proposta; via: string; estado: string; criadaEm: Date }>();
  const ideias: { texto: string; criadaEm: Date }[] = [];
  let n = 0;
  let relogio = () => AGORA;
  const repo: RepositorioCapturas = {
    async criarPendente({ chatId, texto, proposta, via }) {
      const id = `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;
      linhas.set(id, { chatId, texto, proposta, via, estado: 'pendente', criadaEm: relogio() });
      return { id };
    },
    async contarViaIaDesde(desde) {
      return [...linhas.values()].filter((l) => l.via === 'ia' && l.criadaEm >= desde).length;
    },
    async confirmar(id, chatId, agora) {
      const l = linhas.get(id);
      if (l?.chatId !== chatId || l.estado !== 'pendente') return { status: 'indisponivel' };
      if (agora.getTime() - l.criadaEm.getTime() > VALIDADE_CAPTURA_MS) {
        l.estado = 'expirada';
        return { status: 'expirada' };
      }
      l.estado = 'confirmada';
      if (l.proposta.tipo === 'ideia') {
        ideias.unshift({ texto: l.proposta.titulo, criadaEm: agora });
        return { status: 'criada', destino: 'ideia', proposta: l.proposta };
      }
      await tarefas.criar({ titulo: l.proposta.titulo, prazo: l.proposta.data, origem: 'captura' });
      return { status: 'criada', destino: 'tarefa', proposta: l.proposta };
    },
    async descartar(id, chatId) {
      const l = linhas.get(id);
      if (l?.chatId !== chatId || l.estado !== 'pendente') return null;
      l.estado = 'descartada';
      return { texto: l.texto };
    },
    async ultimasIdeias(limite) {
      return ideias.slice(0, limite);
    },
  };
  return { repo, linhas, ideias, mudarRelogio: (f: () => Date) => (relogio = f) };
}

const IPVA: Proposta = { tipo: 'tarefa', titulo: 'Pagar IPVA', data: '2026-12-11', hora: null, esforco: 'P', recorrencia: null };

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
  let caps: ReturnType<typeof capturasEmMemoria>;
  let agora: Date;
  /** O que o interpretador falso devolve (ou lança) na próxima mensagem. */
  let respostaIa: Proposta | FalhaIa;
  let textosIa: string[];

  beforeEach(() => {
    memoria = repositorioEmMemoria();
    caps = capturasEmMemoria(memoria.repo);
    agora = AGORA;
    caps.mudarRelogio(() => agora);
    respostaIa = IPVA;
    textosIa = [];
    chamadas = [];
    logs = [];
    const interpretador: Interpretador = {
      async interpretar(texto) {
        textosIa.push(texto);
        if (respostaIa instanceof FalhaIa) throw respostaIa;
        return respostaIa;
      },
    };
    bot = criarBot({
      token: '123:teste',
      chatsAutorizados: new Set([MEU_CHAT]),
      tarefas: memoria.repo,
      capturas: caps.repo,
      captura: criarServicoCaptura({
        capturas: caps.repo,
        interpretador,
        fuso: 'America/Sao_Paulo',
        limiteDiario: 3,
        agora: () => agora,
        log: (m) => logs.push(m),
      }),
      fuso: 'America/Sao_Paulo',
      agora: () => agora,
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

  it('botão 🗑 do check-in remove e atualiza a lista da noite', async () => {
    const t = await memoria.repo.criar({ titulo: 'Ler artigo', prazo: '2026-12-08', origem: 'teste' });
    await bot.handleUpdate(clique(MEU_CHAT, `r|n|${t.id}`));
    expect(memoria.tarefas.get(t.id)?.estado).toBe('removida');
    expect(chamadas[0]?.dados.text).toBe('🗑 Ler artigo: removida');
    expect(chamadas[1]?.dados.text).toContain('Check-in da noite');
    expect(chamadas[1]?.dados.text).toContain('Tudo resolvido por hoje');
    expect(chamadas[1]?.dados.reply_markup).toEqual({ inline_keyboard: [] });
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

  describe('captura por texto livre', () => {
    /** Manda o texto e devolve o id da captura tirado do botão "Sim". */
    async function propor(texto: string): Promise<string> {
      await bot.handleUpdate(mensagem(MEU_CHAT, texto));
      const envio = chamadas.findLast((c) => c.metodo === 'sendMessage');
      const id = /c\|s\|([0-9a-f-]+)/.exec(JSON.stringify(envio?.dados.reply_markup))?.[1];
      if (!id) throw new Error('sem botão Sim');
      chamadas = [];
      return id;
    }

    it('propõe com botões e não grava nada antes do Sim', async () => {
      await bot.handleUpdate(mensagem(MEU_CHAT, 'pagar IPVA sexta'));
      expect(textosIa).toEqual(['pagar IPVA sexta']);
      const envio = chamadas.find((c) => c.metodo === 'sendMessage');
      expect(envio?.dados.text).toBe('Criar a tarefa “Pagar IPVA” para sex 11/12?');
      expect(JSON.stringify(envio?.dados.reply_markup)).toMatch(/✅ Sim.*✏️ Editar.*✖️ Não/);
      expect(memoria.tarefas.size).toBe(0);
    });

    it('Sim cria a tarefa e troca a pergunta pela confirmação', async () => {
      const id = await propor('pagar IPVA sexta');
      await bot.handleUpdate(clique(MEU_CHAT, `c|s|${id}`));
      expect([...memoria.tarefas.values()]).toMatchObject([{ titulo: 'Pagar IPVA', prazo: '2026-12-11' }]);
      expect(chamadas.map((c) => c.metodo)).toEqual(['answerCallbackQuery', 'editMessageText']);
      expect(chamadas[1]?.dados.text).toBe('✅ Tarefa criada: “Pagar IPVA” para sex 11/12');
    });

    it('Sim duas vezes cria uma tarefa só', async () => {
      const id = await propor('pagar IPVA sexta');
      await bot.handleUpdate(clique(MEU_CHAT, `c|s|${id}`));
      await bot.handleUpdate(clique(MEU_CHAT, `c|s|${id}`));
      expect(memoria.tarefas.size).toBe(1);
      expect(chamadas.at(-1)?.dados.text).toBe('Essa proposta já foi respondida.');
    });

    it('ideia vai para as ideias e aparece em /ideias', async () => {
      respostaIa = { tipo: 'ideia', titulo: 'Vídeo sobre RAG em Java', data: null, hora: null, esforco: 'M', recorrencia: null };
      const id = await propor('ideia: vídeo sobre RAG em Java');
      await bot.handleUpdate(clique(MEU_CHAT, `c|s|${id}`));
      expect(chamadas[1]?.dados.text).toBe('💡 Ideia guardada: Vídeo sobre RAG em Java');
      expect(memoria.tarefas.size).toBe(0);
      chamadas = [];
      await bot.handleUpdate(mensagem(MEU_CHAT, '/ideias'));
      expect(enviadas()[0]).toContain('💡 Vídeo sobre RAG em Java');
    });

    it('Não descarta sem gravar', async () => {
      const id = await propor('pagar IPVA sexta');
      await bot.handleUpdate(clique(MEU_CHAT, `c|n|${id}`));
      expect(chamadas[1]?.dados.text).toBe('✖️ Descartada. Nada foi gravado.');
      expect(memoria.tarefas.size).toBe(0);
    });

    it('Editar devolve o texto original (escapado) para corrigir', async () => {
      const id = await propor('pagar <IPVA> sexta');
      await bot.handleUpdate(clique(MEU_CHAT, `c|e|${id}`));
      const resposta = chamadas.find((c) => c.metodo === 'sendMessage');
      expect(resposta?.dados.text).toBe('<code>pagar &lt;IPVA&gt; sexta</code>');
      expect(resposta?.dados.reply_markup).toMatchObject({ force_reply: true });
      expect(caps.linhas.get(id)?.estado).toBe('descartada');
    });

    it('depois de 1 hora a proposta expira', async () => {
      const id = await propor('pagar IPVA sexta');
      agora = new Date(AGORA.getTime() + VALIDADE_CAPTURA_MS + 1000);
      await bot.handleUpdate(clique(MEU_CHAT, `c|s|${id}`));
      expect(memoria.tarefas.size).toBe(0);
      expect(chamadas.find((c) => c.metodo === 'editMessageText')?.dados.text).toMatch(/expirada/);
    });

    it('captura de um chat não é confirmada por outro', async () => {
      const id = await propor('pagar IPVA sexta');
      // Com dois chats autorizados (casal, por exemplo), cada um só responde às próprias propostas.
      expect((await caps.repo.confirmar(id, 222, agora)).status).toBe('indisponivel');
    });

    it('falha da IA cai na proposta simples, com aviso, sem logar o texto', async () => {
      respostaIa = new FalhaIa('limite', '429');
      await bot.handleUpdate(mensagem(MEU_CHAT, 'comprar ração'));
      expect(enviadas()[0]).toBe(
        'Criar a tarefa “comprar ração” para hoje?\n\n<i>A API da Anthropic pediu uma pausa (limite de uso); montei a proposta simples.</i>',
      );
      expect(logs).toEqual(['Captura sem IA (limite: 429).']);
    });

    it('acima do limite diário não chama a IA', async () => {
      for (let i = 0; i < 3; i++) await propor(`tarefa ${i}`);
      await bot.handleUpdate(mensagem(MEU_CHAT, 'mais uma'));
      expect(textosIa).toHaveLength(3);
      expect(enviadas()[0]).toContain('Limite diário da IA atingido');
    });

    it('comando desconhecido não vira captura', async () => {
      await bot.handleUpdate(mensagem(MEU_CHAT, '/xyz'));
      expect(enviadas()).toEqual(['Comando desconhecido. /ajuda mostra os comandos.']);
      expect(caps.linhas.size).toBe(0);
    });

    it('texto longo demais é recusado', async () => {
      await bot.handleUpdate(mensagem(MEU_CHAT, 'a'.repeat(1001)));
      expect(enviadas()[0]).toMatch(/longa demais/);
      expect(caps.linhas.size).toBe(0);
    });
  });
});
