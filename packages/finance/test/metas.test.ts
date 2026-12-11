import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { importarArquivo } from '../src/importacao.ts';
import {
  apagarMeta,
  apagarMovimento,
  arquivarMeta,
  calcularProgresso,
  criarMeta,
  editarMeta,
  lerPrazo,
  lerValor,
  ligarLancamento,
  listarInvestimentosSemMeta,
  listarMetas,
  listarMovimentos,
  registrarMovimento,
} from '../src/metas.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

const HOJE = '2026-11-03';

describe('lerValor e lerPrazo', () => {
  it('aceitam os formatos que as pessoas digitam', () => {
    expect(lerValor('10000')).toBe(1_000_000);
    expect(lerValor('10.000')).toBe(1_000_000);
    expect(lerValor('R$ 10.000,50')).toBe(1_000_050);
    expect(lerValor('2500,5')).toBe(250_050);
    expect(() => lerValor('0')).toThrow(/maior que zero/);
    expect(() => lerValor('dez mil')).toThrow(/Valor inválido/);
    expect(lerPrazo('2027-12')).toBe('2027-12-01');
    expect(lerPrazo('')).toBeUndefined();
    expect(() => lerPrazo('2027-13')).toThrow(/Prazo/);
  });
});

describe('calcularProgresso', () => {
  const viagem = { id: 1, nome: 'Viagem', alvo: 1_000_000, arquivada: false };

  it('com prazo: quanto por mês e se está no ritmo', () => {
    // Faltam R$ 7.000 até dez/2027: 14 meses contando novembro → R$ 500/mês.
    const p = calcularProgresso({ ...viagem, prazo: '2027-12-01' }, 300_000, 3 * 60_000, HOJE);
    expect(p).toMatchObject({
      guardado: 300_000,
      falta: 700_000,
      porcento: 30,
      mesesRestantes: 14,
      porMesNecessario: 50_000,
      ritmoMensal: 60_000,
      situacao: 'no-ritmo',
    });
    expect(calcularProgresso({ ...viagem, prazo: '2027-12-01' }, 300_000, 3 * 20_000, HOJE).situacao).toBe('abaixo');
  });

  it('sem prazo: em quantos meses chega no ritmo atual', () => {
    expect(calcularProgresso(viagem, 400_000, 3 * 100_000, HOJE)).toMatchObject({ situacao: 'sem-prazo', mesesNoRitmo: 6 });
    expect(calcularProgresso(viagem, 400_000, 0, HOJE).situacao).toBe('sem-historico');
  });

  it('atingida, acima do alvo e prazo vencido', () => {
    expect(calcularProgresso(viagem, 1_200_000, 0, HOJE)).toMatchObject({ situacao: 'atingida', falta: 0, porcento: 100 });
    expect(calcularProgresso({ ...viagem, prazo: '2026-10-01' }, 100, 0, HOJE)).toMatchObject({
      situacao: 'prazo-vencido',
      mesesRestantes: 0,
    });
    expect(calcularProgresso({ ...viagem, prazo: '2026-11-01' }, 0, 0, HOJE)).toMatchObject({
      mesesRestantes: 1,
      porMesNecessario: 1_000_000,
    });
  });

  it('retiradas maiores que o guardado não deixam a barra negativa', () => {
    expect(calcularProgresso(viagem, -5000, 0, HOJE).porcento).toBe(0);
  });
});

describe('metas no banco', () => {
  let banco: BancoDoSubprojeto;
  const primeira = async () => so((await listarMetas(banco, HOJE))[0], 'meta');

  beforeEach(async () => {
    banco = bancoDeTeste().banco;
    // O extrato fictício tem "APLICACAO CDB EXEMPLO" (aporte de R$ 1.500).
    await importarArquivo(banco, 'conta.ofx', amostra('banco-exemplo-corrente.ofx'));
  });

  it('cria a meta com o que já está guardado, e o saldo inicial não conta no ritmo', async () => {
    const id = await criarMeta(banco, { nome: ' Viagem ', alvo: '10000', prazo: '2027-12', guardado: '3.000' }, HOJE);
    expect(await primeira()).toMatchObject({
      id,
      nome: 'Viagem',
      alvo: 1_000_000,
      guardado: 300_000,
      prazo: '2027-12-01',
      ritmoMensal: 0,
      situacao: 'abaixo',
    });
    expect((await listarMovimentos(banco, id))[0]).toMatchObject({ valor: 300_000, inicial: true });
  });

  it('guardar e retirar mudam o progresso e o ritmo; apagar o registro desfaz', async () => {
    const id = await criarMeta(banco, { nome: 'Reserva', alvo: '6000', prazo: '', guardado: '' }, HOJE);
    await registrarMovimento(banco, id, { tipo: 'guardar', valor: '900', data: '2026-10-10', nota: ' CDB ' });
    await registrarMovimento(banco, id, { tipo: 'retirar', valor: '300', data: '2026-11-01', nota: '' });
    expect(await primeira()).toMatchObject({ guardado: 60_000, ritmoMensal: 20_000, situacao: 'sem-prazo', mesesNoRitmo: 27 });

    const movimentos = await listarMovimentos(banco, id);
    expect(movimentos.map((m) => [m.valor, m.nota])).toEqual([
      [-30_000, null],
      [90_000, 'CDB'],
    ]);
    await apagarMovimento(banco, so(movimentos[0], 'movimento').id);
    expect((await primeira()).guardado).toBe(90_000);
  });

  it('guardado há mais de 3 meses conta no total, mas não no ritmo', async () => {
    const id = await criarMeta(banco, { nome: 'Reserva', alvo: '6000', prazo: '', guardado: '' }, HOJE);
    await registrarMovimento(banco, id, { tipo: 'guardar', valor: '900', data: '2026-07-31', nota: '' });
    expect(await primeira()).toMatchObject({ guardado: 90_000, ritmoMensal: 0 });
  });

  it('aporte do extrato: aparece sem meta, liga uma vez só, e conta como guardado', async () => {
    const id = await criarMeta(banco, { nome: 'Viagem', alvo: '10000', prazo: '', guardado: '' }, HOJE);
    const aporte = so((await listarInvestimentosSemMeta(banco))[0], 'aporte');
    expect(aporte).toMatchObject({ valor: -150_000, categoria: 'Aporte em investimento' });

    await ligarLancamento(banco, aporte.id, id);
    expect(await listarInvestimentosSemMeta(banco)).toEqual([]);
    expect((await primeira()).guardado).toBe(150_000);
    await expect(ligarLancamento(banco, aporte.id, id)).rejects.toThrow(/já está ligado/);

    const movimento = so((await listarMovimentos(banco, id))[0], 'movimento');
    expect(movimento).toMatchObject({ lancamentoId: aporte.id, descricao: 'APLICACAO CDB EXEMPLO' });
    await apagarMovimento(banco, movimento.id); // desligar
    expect(await listarInvestimentosSemMeta(banco)).toHaveLength(1);
  });

  it('acha o aporte mesmo com a categoria renomeada (pelo apelido)', async () => {
    await banco.executar(`update categorias set nome = 'Investimentos' where nome = 'Aporte em investimento'`);
    expect((await listarInvestimentosSemMeta(banco)).map((l) => l.categoria)).toEqual(['Investimentos']);
  });

  it('resgate ligado à meta conta como retirada', async () => {
    const id = await criarMeta(banco, { nome: 'Viagem', alvo: '10000', prazo: '', guardado: '2000' }, HOJE);
    await banco.executar(
      `insert into lancamentos (conta_id, importacao_id, impressao, data, mes, valor, descricao, tipo, categoria_id)
       select 1, 1, 'h:resgate', '2026-11-02', '2026-11-01', 50000, 'RESGATE CDB', 'CREDIT', id
       from categorias where nome = 'Resgate de investimento'`,
    );
    const [resgate] = await banco.consultar<{ id: number }>('select last_insert_rowid() as id');
    await ligarLancamento(banco, so(resgate, 'resgate').id, id);
    expect((await primeira()).guardado).toBe(200_000 - 50_000);
  });

  it('edita, arquiva, desarquiva e apaga, sem apagar os lançamentos', async () => {
    const id = await criarMeta(banco, { nome: 'Viagem', alvo: '10000', prazo: '', guardado: '100' }, HOJE);
    await editarMeta(banco, id, { nome: 'Viagem de férias', alvo: '12.000', prazo: '2027-06' });
    expect(await primeira()).toMatchObject({ nome: 'Viagem de férias', alvo: 1_200_000, prazo: '2027-06-01' });

    await arquivarMeta(banco, id, true);
    expect(await listarMetas(banco, HOJE)).toEqual([]);
    expect(await listarMetas(banco, HOJE, { arquivadas: true })).toHaveLength(1);
    await arquivarMeta(banco, id, false);

    await apagarMeta(banco, id);
    expect(await listarMetas(banco, HOJE)).toEqual([]);
    const [mov] = await banco.consultar<{ n: number }>('select count(*) as n from movimentos_meta');
    expect(mov?.n).toBe(0);
    const [lanc] = await banco.consultar<{ n: number }>('select count(*) as n from lancamentos');
    expect(lanc?.n).toBe(7);
  });

  it('recusa entradas inválidas', async () => {
    const id = await criarMeta(banco, { nome: 'Viagem', alvo: '10000', prazo: '', guardado: '' }, HOJE);
    await expect(criarMeta(banco, { nome: 'x', alvo: '10', prazo: '', guardado: '' }, HOJE)).rejects.toThrow(/2 a 60/);
    await expect(registrarMovimento(banco, id, { tipo: 'doar', valor: '10', data: HOJE, nota: '' })).rejects.toThrow(/guardar ou retirar/);
    await expect(registrarMovimento(banco, id, { tipo: 'guardar', valor: '10', data: '03/11/2026', nota: '' })).rejects.toThrow(/Data/);
    await expect(registrarMovimento(banco, 999, { tipo: 'guardar', valor: '10', data: HOJE, nota: '' })).rejects.toThrow(/não encontrada/);
    await expect(ligarLancamento(banco, 1, 999)).rejects.toThrow(/não encontrada/);
    await expect(editarMeta(banco, 999, { nome: 'Outra', alvo: '10', prazo: '' })).rejects.toThrow(/não encontrada/);
  });
});
