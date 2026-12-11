import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { listarParaRevisar } from '../src/categorias.ts';
import { contarSuspeitos, ErroDuplicado, listarSuspeitos, resolverSuspeito } from '../src/duplicados.ts';
import { contarLancamentos, importarArquivo, listarLancamentos } from '../src/importacao.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

const original = Buffer.from(amostra('banco-exemplo-corrente.ofx')).toString('latin1');
const bytes = (texto: string) => new Uint8Array(Buffer.from(texto, 'latin1'));

/** Nova exportação do C6: FITIDs novos e, num lançamento, o texto trocado. */
function reexportar(trocarTexto = true): string {
  const texto = original.replace(/<FITID>CC/g, '<FITID>NOVO');
  return trocarTexto ? texto.replace('PIX RECEBIDO TITULAR EXEMPLO', 'TRANSFERENCIA RECEBIDA ORIGEM EXEMPLO') : texto;
}

describe('possíveis duplicados', () => {
  let banco: BancoDoSubprojeto;
  const idsNaRevisao = async () => (await listarParaRevisar(banco, { limite: 100 })).linhas.map((l) => l.id);

  beforeEach(async () => {
    banco = bancoDeTeste().banco;
    await importarArquivo(banco, 'outubro.ofx', bytes(original));
  });

  it('texto trocado numa nova exportação vira suspeito, e não um lançamento a mais escondido', async () => {
    const r = await importarArquivo(banco, 'outubro-de-novo.ofx', bytes(reexportar()));
    expect(r.extratos[0]).toMatchObject({ novos: 1, repetidos: 6, suspeitos: 1 });

    const par = so((await listarSuspeitos(banco))[0]);
    expect(par).toMatchObject({ valor: 20000, arquivo: 'outubro-de-novo.ofx', original: { arquivo: 'outubro.ofx' } });
    expect(par.descricao).toContain('ORIGEM EXEMPLO');
    expect(par.original.descricao).toContain('TITULAR EXEMPLO');
    expect(await contarSuspeitos(banco)).toBe(1);
    // Enquanto não há decisão, o suspeito fica fora da revisão de categorias.
    expect(await idsNaRevisao()).not.toContain(par.id);
  });

  it('"é o mesmo": sai das listas e contagens, e não volta ao importar de novo', async () => {
    await importarArquivo(banco, 'outubro-de-novo.ofx', bytes(reexportar()));
    const par = so((await listarSuspeitos(banco))[0]);
    await resolverSuspeito(banco, par.id, 'duplicado');

    expect(await contarLancamentos(banco)).toBe(7);
    expect((await listarLancamentos(banco)).map((l) => l.id)).not.toContain(par.id);
    expect(await listarSuspeitos(banco)).toEqual([]);
    expect(await idsNaRevisao()).not.toContain(par.id);

    const terceira = await importarArquivo(banco, 'outubro-terceira-vez.ofx', bytes(reexportar()));
    expect(terceira.extratos[0]).toMatchObject({ novos: 0, repetidos: 7, suspeitos: 0 });
    expect(await contarLancamentos(banco)).toBe(7);
  });

  it('"são diferentes": os dois ficam', async () => {
    await importarArquivo(banco, 'outubro-de-novo.ofx', bytes(reexportar()));
    const par = so((await listarSuspeitos(banco))[0]);
    await resolverSuspeito(banco, par.id, 'distinto');
    expect(await listarSuspeitos(banco)).toEqual([]);
    expect(await contarLancamentos(banco)).toBe(8);
    expect(await idsNaRevisao()).toContain(par.id);
  });

  it('se o arquivo traz os dois textos, são dois lançamentos de verdade: sem suspeita', async () => {
    const osDois = reexportar(false).replace(
      '</BANKTRANLIST>',
      '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261020[-3:BRT]<TRNAMT>200.00<FITID>EXTRA<MEMO>OUTRA ENTRADA EXEMPLO</STMTTRN>\r\n</BANKTRANLIST>',
    );
    const r = await importarArquivo(banco, 'com-os-dois.ofx', bytes(osDois));
    expect(r.extratos[0]).toMatchObject({ novos: 1, suspeitos: 0 });
  });

  it('valor diferente não é suspeito', async () => {
    const r = await importarArquivo(banco, 'outubro-de-novo.ofx', bytes(reexportar().replace('<TRNAMT>200.00', '<TRNAMT>200.01')));
    expect(r.extratos[0]).toMatchObject({ novos: 1, suspeitos: 0 });
  });

  it('decidir algo que não é suspeito dá erro claro', async () => {
    const [qualquer] = await listarLancamentos(banco, { limite: 1 });
    await expect(resolverSuspeito(banco, so(qualquer).id, 'duplicado')).rejects.toThrow(ErroDuplicado);
  });
});
