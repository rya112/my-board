import { describe, expect, it } from 'vitest';
import {
  ErroBackup,
  idDaSugestao,
  lerConfigSubprojetos,
  ligarSubprojeto,
  MAX_SUGESTOES_POR_SUBPROJETO,
  MAX_SUGESTOES_VISTAS,
  type ModuloSubprojeto,
  marcarVista,
  PODE_COMPARTILHAR,
  problemasDoModulo,
  SUBPROJETOS_PADRAO,
  sugestoesPendentes,
  type TarefaSugerida,
  validarConteudo,
} from '../src/index.ts';

const modulo = (mudancas: Partial<ModuloSubprojeto> = {}): ModuloSubprojeto => ({
  descricao: { id: 'finance', nome: 'Finanças', resumo: 'Metas e assinaturas.' },
  migracoes: ['create table metas (id text primary key)'],
  tabelasBackup: ['metas'],
  criar: () => ({
    cards: async () => [],
    tarefasSugeridas: async () => [],
    tarefasEmSegundoPlano: [],
    saude: async () => ({ estado: 'ok', mensagem: 'Tudo certo.' }),
  }),
  ...mudancas,
});

const sugestao = (id: string, titulo = `Sugestão ${id}`): TarefaSugerida => ({ id, titulo, esforco: 'M', prazo: null });

describe('configuração dos subprojetos', () => {
  it('começa com tudo desligado', () => {
    expect(lerConfigSubprojetos(undefined)).toEqual(SUBPROJETOS_PADRAO);
    expect(lerConfigSubprojetos('lixo')).toEqual(SUBPROJETOS_PADRAO);
  });

  it('ignora ids desconhecidos e repetidos', () => {
    expect(lerConfigSubprojetos({ ligados: ['trip', 'x', 'trip', 3], vistas: ['a', 2] })).toEqual({ ligados: ['trip'], vistas: ['a'] });
  });

  it('liga e desliga sem repetir', () => {
    const ligado = ligarSubprojeto(ligarSubprojeto(SUBPROJETOS_PADRAO, 'finance', true), 'finance', true);
    expect(ligado.ligados).toEqual(['finance']);
    expect(ligarSubprojeto(ligado, 'finance', false).ligados).toEqual([]);
  });

  it('finanças nunca são compartilhadas; viagens podem ser', () => {
    expect(PODE_COMPARTILHAR).toEqual({ finance: false, trip: true });
  });
});

describe('sugestões', () => {
  it('some a que já foi aceita ou dispensada', () => {
    const config = marcarVista(SUBPROJETOS_PADRAO, idDaSugestao('finance', sugestao('fechar-mes:2026-12')));
    const pendentes = sugestoesPendentes('finance', [sugestao('fechar-mes:2026-12'), sugestao('revisar:2026-12-10')], config);
    expect(pendentes.map((s) => s.id)).toEqual(['revisar:2026-12-10']);
  });

  it('o mesmo id em outro subprojeto é outra sugestão', () => {
    const config = marcarVista(SUBPROJETOS_PADRAO, 'finance:a');
    expect(sugestoesPendentes('trip', [sugestao('a')], config)).toHaveLength(1);
  });

  it('tira repetidas e sem título, e limita por subprojeto', () => {
    const muitas = [sugestao('a'), sugestao('a'), sugestao('b', '   '), ...Array.from({ length: 10 }, (_, i) => sugestao(`n${i}`))];
    const pendentes = sugestoesPendentes('trip', muitas, SUBPROJETOS_PADRAO);
    expect(pendentes).toHaveLength(MAX_SUGESTOES_POR_SUBPROJETO);
    expect(pendentes.map((s) => s.id).slice(0, 2)).toEqual(['a', 'n0']);
  });

  it('lembra só das últimas vistas', () => {
    let config = SUBPROJETOS_PADRAO;
    for (let i = 0; i < MAX_SUGESTOES_VISTAS + 5; i++) config = marcarVista(config, `finance:${i}`);
    expect(config.vistas).toHaveLength(MAX_SUGESTOES_VISTAS);
    expect(config.vistas[0]).toBe('finance:5');
    expect(marcarVista(config, 'finance:5')).toBe(config);
  });
});

describe('módulo de subprojeto', () => {
  it('um módulo correto não tem problemas', () => {
    expect(problemasDoModulo(modulo())).toEqual([]);
  });

  it('aponta id, nome, migrações e tabelas inválidos', () => {
    const ruim = modulo({
      descricao: { id: 'outro' as 'finance', nome: ' ', resumo: 'x' },
      migracoes: [],
      tabelasBackup: ['metas', 'metas', 'drop table x;'],
    });
    expect(problemasDoModulo(ruim)).toEqual([
      'id desconhecido: outro',
      'nome vazio',
      'sem migrações',
      'nome de tabela inválido: drop table x;',
      'tabela repetida no backup',
    ]);
  });

  it('tarefa em segundo plano precisa de pelo menos 15 minutos', () => {
    expect(problemasDoModulo(modulo(), [{ id: 'vigia', descricao: 'Vigia de preços', intervaloMinutos: 5 }])).toEqual([
      'intervalo menor que 15 min: vigia',
    ]);
    expect(problemasDoModulo(modulo(), [{ id: 'vigia', descricao: 'Vigia de preços', intervaloMinutos: 60 }])).toEqual([]);
  });
});

describe('backup com subprojetos', () => {
  const base = { app: 'my-board', esquema: 5, exportadoEm: '2026-12-11T12:00:00.000Z', tabelas: { tarefas: [] } };

  it('aceita blocos de subprojeto', () => {
    const conteudo = { ...base, subprojetos: { finance: { esquema: 1, tabelas: { metas: [{ id: 'm1', valor: 10 }] } } } };
    expect(validarConteudo(conteudo)).toEqual(conteudo);
  });

  it('recusa bloco malformado', () => {
    for (const subprojetos of [[], { finance: { tabelas: {} } }, { finance: { esquema: 1, tabelas: { metas: [{ x: true }] } } }]) {
      expect(() => validarConteudo({ ...base, subprojetos })).toThrow(ErroBackup);
    }
  });
});
