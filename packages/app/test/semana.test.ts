import { type AvisoPlanejado, ID_AVISO_SEMANA, SEMANA_PADRAO } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import { type Agenda, comReagendamento, reagendar } from '../src/avisos/reagendar.ts';
import { exportarBanco, restaurarBanco } from '../src/banco/backup.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { converterBackup, MIGRACOES, migrar } from '../src/banco/migracoes.ts';
import { conclusoesEntre, repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { repositorioXp } from '../src/banco/xp.ts';
import { type Dados, dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { avisoDeDomingo, type FeriasEntre, situacaoDaSemana } from '../src/semana.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

// Semanas: 30/11–06/12, 07/12–13/12, 14/12–20/12 (de segunda a domingo).
const S1 = '2026-11-30';
const S2 = '2026-12-07';
const S3 = '2026-12-14';

function relogioDeTeste(inicio = S1) {
  let dia = inicio;
  let s = 0;
  return {
    // Um segundo a cada leitura: a ordem dos eventos no livro fica clara.
    agora: () => new Date(Date.parse(`${dia}T15:00:00Z`) + 1000 * s++),
    dia: () => dia,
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
  const tarefas = criarRepositorioTarefas(banco, relogio, novoId);
  const dados = dadosDoRepositorio(
    {
      tarefas,
      ideias: criarRepositorioIdeias(banco, relogio, novoId),
      configuracoes: criarRepositorioConfiguracoes(banco, relogio),
      backup: { exportar: () => exportarBanco(banco, relogio.agora()), restaurar: (c) => restaurarBanco(banco, c) },
      xp: repositorioXp(banco, relogio),
      semanas: repositorioSemanas(banco, relogio.agora),
    },
    relogio.dia,
  );
  return { dados, relogio, banco, db, tarefas };
}

function emMemoria() {
  const relogio = relogioDeTeste();
  return { dados: dadosEmMemoria(relogio.dia, [], relogio.agora), relogio };
}

const semFerias: FeriasEntre = async () => () => false;

/** Cria e conclui no dia de hoje do relógio. */
async function concluirHoje(dados: Dados, titulo: string) {
  await dados.criar({ titulo, prazo: null });
  const t = (await dados.hoje()).semPrazo.find((x) => x.titulo === titulo);
  await dados.concluir(t?.id ?? '');
  return t?.id ?? '';
}

const META = { ...SEMANA_PADRAO, ligada: true, metas: [{ etiqueta: 'estudo', vezes: 2, dias: 'todos' as const }] };

describe.each([
  ['banco', noBanco],
  ['memória', async () => emMemoria()],
] as const)('semana cumprida (%s)', (_, montar) => {
  it('ligar marca o começo; a semana fecha quando termina e entra na sequência', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigSemana(META);
    expect((await dados.configSemana()).desde).toBe(S1);

    await concluirHoje(dados, 'Estudar 1h #estudo');
    let s = await situacaoDaSemana(dados, semFerias, relogio.dia());
    expect(s.atual).toMatchObject({ inicio: S1, estado: 'em-andamento' });
    expect(s.sequencia).toBe(0);

    relogio.mudarDia('2026-12-02');
    await concluirHoje(dados, 'Revisar #Estudo');
    s = await situacaoDaSemana(dados, semFerias, relogio.dia());
    expect(s.atual.estado).toBe('cumprida');
    expect(s).toMatchObject({ sequenciaAntes: 0, sequencia: 1 });

    relogio.mudarDia('2026-12-09');
    s = await situacaoDaSemana(dados, semFerias, relogio.dia());
    expect(s.fechadas).toEqual([{ inicio: S1, estado: 'cumprida', metas: [{ etiqueta: 'estudo', vezes: 2, dias: 'todos', feitos: 2 }] }]);
    expect(s.atual).toMatchObject({ inicio: S2, estado: 'em-andamento' });
    expect(s.sequencia).toBe(1);

    // Mudar a meta depois não reescreve a semana fechada.
    await dados.salvarConfigSemana({ ...META, metas: [{ etiqueta: 'estudo', vezes: 5, dias: 'todos' }] });
    relogio.mudarDia('2026-12-15');
    s = await situacaoDaSemana(dados, semFerias, relogio.dia());
    expect(s.fechadas.map((f) => [f.inicio, f.estado])).toEqual([
      [S1, 'cumprida'],
      [S2, 'nao-cumprida'],
    ]);
    expect(s.sequencia).toBe(0);
  });

  it('férias congelam a semana: não quebra a sequência', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigSemana(META);
    await concluirHoje(dados, 'a #estudo');
    relogio.mudarDia('2026-12-01');
    await concluirHoje(dados, 'b #estudo');
    relogio.mudarDia(S3);
    const ferias: FeriasEntre = async () => (d) => d === '2026-12-11';
    const s = await situacaoDaSemana(dados, ferias, relogio.dia());
    expect(s.fechadas.map((f) => f.estado)).toEqual(['cumprida', 'congelada']);
    expect(s.sequencia).toBe(1);
  });

  it('pausa congela; sem ler a agenda, a semana espera para fechar', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigSemana(META);
    relogio.mudarDia(S2);
    const semAgenda: FeriasEntre = async () => null;
    let s = await situacaoDaSemana(dados, semAgenda, relogio.dia());
    expect(s.fechadas).toEqual([]);
    await dados.salvarConfigSemana({ ...(await dados.configSemana()), pausas: [{ de: S2, ate: null }] });
    relogio.mudarDia(S3);
    s = await situacaoDaSemana(dados, semFerias, relogio.dia());
    expect(s.fechadas.map((f) => [f.inicio, f.estado])).toEqual([
      [S1, 'nao-cumprida'],
      [S2, 'congelada'],
    ]);
  });

  it('desfazer a conclusão tira o dia da meta', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigSemana(META);
    const id = await concluirHoje(dados, 'Estudar #estudo');
    expect(await dados.conclusoesEntre(S1, S2)).toEqual([{ dia: S1, titulo: 'Estudar #estudo' }]);
    await dados.reabrir(id);
    expect(await dados.conclusoesEntre(S1, S2)).toEqual([]);
    relogio.mudarDia('2026-12-03');
    await dados.concluir(id);
    expect(await dados.conclusoesEntre(S1, S2)).toEqual([{ dia: '2026-12-03', titulo: 'Estudar #estudo' }]);
  });

  it('backup leva a configuração e as semanas fechadas', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigSemana(META);
    relogio.mudarDia(S2);
    await situacaoDaSemana(dados, semFerias, relogio.dia());
    const copia = await dados.exportar();
    const outro = await montar();
    await outro.dados.restaurar(copia);
    expect(await outro.dados.configSemana()).toEqual(await dados.configSemana());
    expect(await outro.dados.semanasFechadas()).toEqual(await dados.semanasFechadas());
    expect((await outro.dados.semanasFechadas()).map((f) => f.estado)).toEqual(['nao-cumprida']);
  });

  it('aviso de domingo junto com os outros avisos (a primeira semana tem os dias antes de ligar congelados)', async () => {
    const { dados, relogio } = await montar();
    relogio.mudarDia('2026-12-10');
    await dados.salvarAvisos({ ...(await dados.avisos()), ligados: true });
    await dados.salvarConfigSemana(META);
    await concluirHoje(dados, 'Estudar #estudo');
    // Missões (#17): a da peça já marcada; as outras duas entram no aviso.
    await dados.marcarMissao('peca');
    const planos: (readonly AvisoPlanejado[])[] = [];
    const agenda: Agenda = { permissao: async () => 'concedida', agendar: async (p) => void planos.push(p) };
    // 10:00 em São Paulo.
    await reagendar(dados, agenda, new Date('2026-12-10T13:00:00Z'), 'America/Sao_Paulo', async () => [], avisoDeDomingo(dados, semFerias));
    const domingo = planos[0]?.find((a) => a.tipo === 'semana');
    expect(domingo).toMatchObject({
      id: ID_AVISO_SEMANA,
      dia: '2026-12-13',
      hora: '19:00',
      titulo: '🧊 Semana com descanso',
      linhas: [
        'Semana com dias congelados (férias, pausa ou antes de ligar): não quebra a sequência.',
        'Nenhuma semana na sequência ainda.',
        'Falta: #estudo: 1 de 2 dias.',
        'Missões: falta Métricas de domingo registradas · Pós 5/5.',
      ],
    });
  });
});

describe('semana no banco', () => {
  it('recorrentes: cada ocorrência concluída conta; desfeita não; removida depois continua contando', async () => {
    const { dados, relogio, tarefas, banco } = await noBanco();
    const t = await tarefas.criar({ titulo: 'Estudar #estudo', prazo: S1, recorrencia: { tipo: 'diaria' } });
    await dados.concluir(t.id);
    relogio.mudarDia('2026-12-01');
    await dados.concluir(t.id);
    relogio.mudarDia('2026-12-02');
    await dados.concluir(t.id);
    await dados.reabrir(t.id);
    await dados.remover(t.id);
    expect(await conclusoesEntre(banco, S1, '2026-12-06')).toEqual([
      { dia: S1, titulo: 'Estudar #estudo' },
      { dia: '2026-12-01', titulo: 'Estudar #estudo' },
    ]);
  });

  it('semanas só aceita inserção', async () => {
    const { dados, relogio, db } = await noBanco();
    await dados.salvarConfigSemana(META);
    relogio.mudarDia(S2);
    await situacaoDaSemana(dados, semFerias, relogio.dia());
    expect(() => db.exec(`update semanas set estado = 'cumprida'`)).toThrow(/só aceita inserção/);
    expect(() => db.exec('delete from semanas')).toThrow(/só aceita inserção/);
  });

  it('backup do esquema 2 restaura, sem semanas fechadas', async () => {
    const { dados } = await noBanco();
    const atual = await dados.exportar();
    const { semanas: _, ...tabelas } = atual.tabelas;
    const v2 = { ...atual, esquema: 2, tabelas };
    expect(converterBackup(v2, MIGRACOES.length).tabelas.semanas).toEqual([]);
    await dados.restaurar(v2);
    expect(await dados.semanasFechadas()).toEqual([]);
  });

  it('salvar as metas reagenda os avisos', async () => {
    const disparar = vi.fn();
    const dados = comReagendamento(
      dadosEmMemoria(() => S1),
      disparar,
    );
    await dados.salvarConfigSemana(META);
    expect(disparar).toHaveBeenCalledTimes(1);
  });
});
