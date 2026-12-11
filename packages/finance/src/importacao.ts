import type { BancoDoSubprojeto, ExecutorDoSubprojeto } from '@my-board/core';
import { categorizar } from './categorias.ts';
import { decodificarTexto, detectarLeiaute, ErroCsv, lerCsv } from './csv.ts';
import { marcarSuspeitos } from './duplicados.ts';
import type { Extrato, LancamentoLido, Leitura, Parcela, TipoConta } from './extrato.ts';
import { lerOfx, parcelaDoTexto } from './ofx.ts';

/** Grava extratos lidos no banco, sem duplicar lançamentos já importados. */

export class ErroImportacao extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroImportacao';
  }
}

export interface ResumoDoExtrato {
  readonly importacaoId: number;
  readonly contaId: number;
  readonly conta: string;
  readonly formato: string;
  readonly primeiraData?: string;
  readonly ultimaData?: string;
  readonly total: number;
  readonly novos: number;
  readonly repetidos: number;
  /** Novos que parecem cópia de um já existente com outro texto; ficam para a pessoa decidir. */
  readonly suspeitos: number;
}

export interface ResultadoImportacao {
  readonly arquivo: string;
  /** Quando este mesmo arquivo (mesmo conteúdo) já tinha sido importado (ISO 8601). */
  readonly importadoAntesEm?: string;
  readonly extratos: readonly ResumoDoExtrato[];
  readonly avisos: readonly string[];
}

export const MAX_BYTES_IMPORTACAO = 10 * 1024 * 1024;

/** "2026-10-17" → "2026-10-01". */
export const mesDe = (data: string) => `${data.slice(0, 7)}-01`;

/** Mês de vencimento de uma fatura: último dia de compra + 10 dias (bate com os nomes de arquivo do C6). */
export function mesDaFatura(ultimaCompra: string): string {
  const d = new Date(`${ultimaCompra}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 10);
  return mesDe(d.toISOString().slice(0, 10));
}

/** SHA-256 em hexadecimal, pela Web Crypto (existe no WebView e no Node). */
export async function sha256(valor: string | Uint8Array): Promise<string> {
  const bytes = typeof valor === 'string' ? new TextEncoder().encode(valor) : valor;
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', copia));
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizarDescricao(valor: string): string {
  return valor.normalize('NFC').toUpperCase().replace(/\s+/g, ' ').trim();
}

const mesmaParcela = (a: Parcela | undefined, b: Parcela) => a !== undefined && a.atual === b.atual && a.total === b.total;

/**
 * Impressão digital de cada lançamento: data, valor, descrição, cartão e parcela, mais o número
 * da ocorrência no arquivo. Dois cafés iguais no mesmo dia continuam sendo dois, e o mesmo
 * período exportado de novo gera as mesmas impressões e não duplica nada.
 *
 * O FITID do OFX não entra: o C6 gera FITIDs novos a cada exportação. A regra é a mesma do
 * Jatobá, para os lançamentos trazidos de lá continuarem barrando reimportações.
 */
export async function impressoesDigitais(lancamentos: readonly LancamentoLido[]): Promise<string[]> {
  const vistas = new Map<string, number>();
  const bases = lancamentos.map((l) => {
    const base = [
      l.data,
      l.valor,
      normalizarDescricao(l.descricao),
      l.finalCartao ?? '',
      // Parcela que já está no texto (OFX: "LOJA PARC 03/10") não entra de novo.
      l.parcela && !mesmaParcela(parcelaDoTexto(l.descricao), l.parcela) ? `${l.parcela.atual}/${l.parcela.total}` : '',
    ].join('|');
    const ocorrencia = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, ocorrencia);
    return { base, ocorrencia };
  });
  return Promise.all(bases.map(async ({ base, ocorrencia }) => `h:${(await sha256(base)).slice(0, 32)}#${ocorrencia}`));
}

/** Lê o arquivo e descobre o formato: OFX ou um dos CSVs conhecidos. */
export function lerArquivoDeExtrato(bytes: Uint8Array): Leitura & { formato: string; origem: string } {
  if (bytes.byteLength > MAX_BYTES_IMPORTACAO) throw new ErroImportacao('Arquivo grande demais (máximo de 10 MB).');
  const texto = decodificarTexto(bytes);
  if (/<OFX>/i.test(texto)) return { ...lerOfx(bytes), formato: 'ofx', origem: 'ofx' };
  const leiaute = detectarLeiaute(texto);
  if (!leiaute) {
    throw new ErroImportacao(
      texto.trim() === ''
        ? 'O arquivo está vazio.'
        : 'Formato não reconhecido. O app lê OFX e o CSV da fatura do C6; outros bancos chegam aos poucos.',
    );
  }
  try {
    return { ...lerCsv(bytes, leiaute), formato: 'csv', origem: leiaute.id };
  } catch (erro) {
    if (erro instanceof ErroCsv) throw new ErroImportacao(erro.message);
    throw erro;
  }
}

async function chaveDaConta(origem: string, e: Extrato): Promise<{ chaveHash: string; final: string | null; nome: string }> {
  const { banco = '', agencia = '', numero } = e.conta;
  const digitos = numero.replace(/\D/g, '');
  const final = origem === 'ofx' && digitos.length >= 4 ? digitos.slice(-4) : null;
  const rotulo = e.tipo === 'conta' ? 'Conta' : 'Cartão';
  const nome = origem === 'c6-fatura' ? 'Cartão C6' : final ? `${rotulo} final ${final}` : rotulo;
  return { chaveHash: await sha256(`${banco}|${agencia}|${numero}`), final, nome };
}

async function ultimoId(tx: ExecutorDoSubprojeto): Promise<number> {
  const [linha] = await tx.consultar<{ id: number }>('select last_insert_rowid() as id');
  if (!linha) throw new Error('O banco não devolveu o id inserido.');
  return Number(linha.id);
}

/** A conta do extrato, criada na primeira importação. */
async function conta(tx: ExecutorDoSubprojeto, origem: string, e: Extrato): Promise<{ id: number; nome: string }> {
  const { chaveHash, final, nome } = await chaveDaConta(origem, e);
  await tx.executar('insert or ignore into contas (tipo, origem, chave_hash, final, nome, moeda) values (?, ?, ?, ?, ?, ?)', [
    e.tipo,
    origem,
    chaveHash,
    final,
    nome,
    e.moeda,
  ]);
  const [linha] = await tx.consultar<{ id: number; nome: string; tipo: TipoConta }>(
    'select id, nome, tipo from contas where origem = ? and chave_hash = ?',
    [origem, chaveHash],
  );
  if (!linha) throw new Error('A conta não foi gravada.');
  if (linha.tipo !== e.tipo) await tx.executar('update contas set tipo = ? where id = ?', [e.tipo, linha.id]);
  return { id: Number(linha.id), nome: linha.nome };
}

export async function importarArquivo(banco: BancoDoSubprojeto, arquivo: string, bytes: Uint8Array): Promise<ResultadoImportacao> {
  const { extratos, avisos, formato, origem } = lerArquivoDeExtrato(bytes);
  const shaDoArquivo = await sha256(bytes);
  const impressoesPorExtrato = await Promise.all(extratos.map((e) => impressoesDigitais(e.lancamentos)));

  return banco.transacao(async (tx) => {
    const [anterior] = await tx.consultar<{ criada_em: string }>(
      'select criada_em from importacoes where arquivo_sha256 = ? order by criada_em limit 1',
      [shaDoArquivo],
    );
    const resumos: ResumoDoExtrato[] = [];
    const inseridos: number[] = [];

    for (const [n, extrato] of extratos.entries()) {
      const c = await conta(tx, origem, extrato);
      const datas = extrato.lancamentos.map((l) => l.data).sort();
      const [primeiraData] = datas;
      const ultimaData = datas.at(-1);
      await tx.executar(
        `insert into importacoes (conta_id, arquivo, arquivo_sha256, formato, primeira_data, ultima_data, total, novos, repetidos, avisos)
         values (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
        [
          c.id,
          arquivo,
          shaDoArquivo,
          formato,
          primeiraData ?? null,
          ultimaData ?? null,
          extrato.lancamentos.length,
          JSON.stringify(avisos),
        ],
      );
      const importacaoId = await ultimoId(tx);

      const impressoes = impressoesPorExtrato[n] ?? [];
      const mesFatura = extrato.cobranca === 'fatura' && ultimaData ? mesDaFatura(ultimaData) : undefined;
      const novosDeste: number[] = [];
      for (const [i, l] of extrato.lancamentos.entries()) {
        const mudou = await tx.executar(
          `insert or ignore into lancamentos (conta_id, importacao_id, impressao, id_externo, data, mes, valor, descricao, tipo,
             parcela_atual, parcela_total, final_cartao, categoria_do_banco, valor_estrangeiro, moeda_estrangeira, cotacao)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.id,
            importacaoId,
            impressoes[i] ?? '',
            l.idExterno ?? null,
            l.data,
            mesFatura ?? mesDe(l.data),
            l.valor,
            l.descricao,
            l.tipo,
            l.parcela?.atual ?? null,
            l.parcela?.total ?? null,
            l.finalCartao ?? null,
            l.categoriaDoBanco ?? null,
            l.estrangeiro?.valor ?? null,
            l.estrangeiro?.moeda ?? null,
            l.estrangeiro?.cotacao ?? null,
          ],
        );
        if (mudou > 0) novosDeste.push(await ultimoId(tx));
      }
      const novos = novosDeste.length;
      const repetidos = extrato.lancamentos.length - novos;
      // Fatura exportada antes de fechar e de novo depois: o que já existia passa para o mês da fatura mais recente.
      if (mesFatura && repetidos > 0) {
        for (const impressao of impressoes) {
          await tx.executar('update lancamentos set mes = ? where conta_id = ? and impressao = ? and mes < ?', [
            mesFatura,
            c.id,
            impressao,
            mesFatura,
          ]);
        }
      }
      const suspeitos = await marcarSuspeitos(tx, novosDeste, impressoes);
      await tx.executar('update importacoes set novos = ?, repetidos = ? where id = ?', [novos, repetidos, importacaoId]);
      inseridos.push(...novosDeste);

      resumos.push({
        importacaoId,
        contaId: c.id,
        conta: c.nome,
        formato,
        ...(primeiraData ? { primeiraData } : {}),
        ...(ultimaData ? { ultimaData } : {}),
        total: extrato.lancamentos.length,
        novos,
        repetidos,
        suspeitos,
      });
    }

    // Descrição limpa e sugestão de categoria para o que acabou de entrar.
    if (inseridos.length > 0) await categorizar(tx, { soIds: inseridos });
    return { arquivo, ...(anterior ? { importadoAntesEm: anterior.criada_em } : {}), extratos: resumos, avisos };
  });
}

export interface LinhaLancamento {
  readonly id: number;
  readonly data: string;
  readonly valor: number;
  readonly moeda: string;
  readonly descricao: string;
  readonly descricaoLimpa: string | null;
  readonly categoria: string | null;
  readonly revisado: boolean;
  /** Mês de competência (AAAA-MM-01). No cartão, o mês de vencimento da fatura. */
  readonly mes: string;
  readonly tipoConta: TipoConta;
  /** O mês veio da fatura, não da data. */
  readonly porFatura: boolean;
  readonly conta: string;
  readonly parcela: string | null;
  readonly finalCartao: string | null;
}

/** Filtros da lista: mês de competência (AAAA-MM-01) e categoria (id ou 'sem'). */
export interface FiltroLancamentos {
  readonly mes?: string;
  readonly categoria?: number | 'sem';
}

function filtro(f: FiltroLancamentos): { sql: string; params: (string | number)[] } {
  const partes: string[] = [];
  const params: (string | number)[] = [];
  if (f.mes) {
    partes.push('and l.mes = ?');
    params.push(f.mes);
  }
  if (f.categoria === 'sem') partes.push('and l.categoria_id is null');
  else if (typeof f.categoria === 'number') {
    partes.push('and l.categoria_id = ?');
    params.push(f.categoria);
  }
  return { sql: partes.join(' '), params };
}

export async function listarLancamentos(
  banco: ExecutorDoSubprojeto,
  { limite = 200, deslocamento = 0, filtro: f = {} }: { limite?: number; deslocamento?: number; filtro?: FiltroLancamentos } = {},
): Promise<LinhaLancamento[]> {
  const w = filtro(f);
  const linhas = await banco.consultar<{
    id: number;
    data: string;
    valor: number;
    moeda: string;
    descricao: string;
    conta: string;
    parcela_atual: number | null;
    parcela_total: number | null;
    final_cartao: string | null;
    descricao_limpa: string | null;
    categoria: string | null;
    revisado: number;
    mes: string;
    tipo: TipoConta;
    origem: string;
  }>(
    `select l.id, l.data, l.valor, c.moeda, l.descricao, c.nome as conta, l.parcela_atual, l.parcela_total, l.final_cartao,
            l.descricao_limpa, cat.nome as categoria, l.revisado, l.mes, c.tipo, c.origem
     from lancamentos l join contas c on c.id = l.conta_id
     left join categorias cat on cat.id = l.categoria_id
     where l.duplicado_de is null ${w.sql}
     order by l.data desc, l.id desc
     limit ? offset ?`,
    [...w.params, limite, deslocamento],
  );
  return linhas.map((r) => ({
    id: Number(r.id),
    data: r.data,
    valor: Number(r.valor),
    moeda: r.moeda,
    descricao: r.descricao,
    descricaoLimpa: r.descricao_limpa,
    categoria: r.categoria,
    revisado: r.revisado === 1,
    mes: r.mes,
    tipoConta: r.tipo,
    porFatura: r.origem === 'c6-fatura',
    conta: r.conta,
    parcela: r.parcela_atual ? `${r.parcela_atual}/${r.parcela_total}` : null,
    finalCartao: r.final_cartao,
  }));
}

export async function contarLancamentos(banco: ExecutorDoSubprojeto, f: FiltroLancamentos = {}): Promise<number> {
  const w = filtro(f);
  const [linha] = await banco.consultar<{ n: number }>(
    `select count(*) as n from lancamentos l where l.duplicado_de is null ${w.sql}`,
    w.params,
  );
  return Number(linha?.n ?? 0);
}
