import { type Centavos, paraCentavos } from './dinheiro.ts';
import type { Extrato, LancamentoLido, Leitura, Parcela, TipoConta } from './extrato.ts';

/**
 * Leitor de OFX tolerante: OFX 1.x (SGML, tags de valor sem fechamento) e 2.x (XML), em
 * Windows-1252 ou UTF-8, com extratos de conta e de cartão. Não grava nada.
 */

export class ErroOfx extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroOfx';
  }
}

interface No {
  nome: string;
  valor?: string;
  filhos: No[];
}

/** A declaração `<?xml ... ?>`, achada sem regex para não haver retrocesso quadrático. */
function declaracaoXml(texto: string): string | undefined {
  const inicio = texto.toLowerCase().indexOf('<?xml');
  if (inicio === -1) return undefined;
  const fim = texto.indexOf('>', inicio);
  return fim === -1 ? undefined : texto.slice(inicio, fim);
}

/** Descobre a codificação pelo cabeçalho. Sem pista, tenta UTF-8 e cai para Windows-1252. */
export function decodificarOfx(bytes: Uint8Array): string {
  const cabeca = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  const xml = declaracaoXml(cabeca)?.match(/encoding=["']([^"']+)["']/i)?.[1];
  const charset = cabeca.match(/^CHARSET:\s*(\S+)/im)?.[1];
  const encoding = cabeca.match(/^ENCODING:\s*(\S+)/im)?.[1];

  let rotulo: string | undefined;
  if (xml) rotulo = xml;
  else if (encoding && /utf-?8/i.test(encoding)) rotulo = 'utf-8';
  else if (charset && /^(1252|windows-1252|cp1252)$/i.test(charset)) rotulo = 'windows-1252';
  else if (charset && /^(8859-1|iso-8859-1|latin-?1)$/i.test(charset)) rotulo = 'iso-8859-1';

  if (rotulo) {
    try {
      return new TextDecoder(rotulo).decode(bytes);
    } catch {
      // rótulo desconhecido: segue para a detecção
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function entidades(texto: string): string {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, codigo: string) => String.fromCodePoint(Number(codigo)))
    .replace(/&amp;/g, '&');
}

/** Monta a árvore. Tag com texto é valor; tag sem texto é grupo, fechado pelo seu </TAG> ou pelo do pai. */
function arvore(texto: string): No {
  const inicio = texto.search(/<OFX>/i);
  if (inicio === -1) throw new ErroOfx('O arquivo não parece um OFX (não encontrei a tag <OFX>).');

  const raiz: No = { nome: 'RAIZ', filhos: [] };
  const pilha: No[] = [raiz];
  let ultimaFolha: No | undefined;
  // Os atributos começam por um caractere que não cabe no nome e param no próximo `<`: sem retrocesso quadrático.
  const tag = /<(\/?)([A-Za-z0-9_.]+)(?:[^A-Za-z0-9_.<>][^<>]*)?>([^<]*)/g;

  for (const m of texto.slice(inicio).matchAll(tag)) {
    const fechando = m[1] === '/';
    const nome = (m[2] ?? '').toUpperCase();
    const valor = entidades(m[3] ?? '').trim();
    const atual = pilha[pilha.length - 1] ?? raiz;

    if (fechando) {
      if (ultimaFolha?.nome === nome) {
        ultimaFolha = undefined; // fechamento de valor do OFX 2.x: <CODE>0</CODE>
        continue;
      }
      const i = pilha.map((n) => n.nome).lastIndexOf(nome);
      if (i > 0) pilha.length = i; // fecha este grupo e qualquer grupo esquecido dentro dele
      ultimaFolha = undefined;
      continue;
    }

    if (valor !== '') {
      ultimaFolha = { nome, valor, filhos: [] };
      atual.filhos.push(ultimaFolha);
    } else {
      const grupo: No = { nome, filhos: [] };
      atual.filhos.push(grupo);
      pilha.push(grupo);
      ultimaFolha = undefined;
    }
  }
  return raiz;
}

function todos(no: No, nome: string, saida: No[] = []): No[] {
  for (const filho of no.filhos) {
    if (filho.nome === nome) saida.push(filho);
    todos(filho, nome, saida);
  }
  return saida;
}

function primeiro(no: No | undefined, nome: string): No | undefined {
  return no ? todos(no, nome)[0] : undefined;
}

/** Valor de um filho direto (não procura em grupos aninhados). */
function campo(no: No | undefined, nome: string): string | undefined {
  return no?.filhos.find((c) => c.nome === nome && c.valor !== undefined)?.valor;
}

/** "20261005", "20261005120000", "20261005120000.000[-3:BRT]" → "2026-10-05". */
export function dataOfx(bruto: string | undefined): string | undefined {
  const m = bruto?.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return undefined;
  const [, a = '', me = '', d = ''] = m;
  const data = new Date(Date.UTC(Number(a), Number(me) - 1, Number(d)));
  if (data.getUTCFullYear() !== Number(a) || data.getUTCMonth() !== Number(me) - 1 || data.getUTCDate() !== Number(d)) return undefined;
  return `${a}-${me}-${d}`;
}

/**
 * Parcela escrita no texto, como "LOJA PARC 03/10" ou "PARCELA 3 DE 10". Exige a palavra PARC,
 * para não confundir com datas.
 */
export function parcelaDoTexto(texto: string): Parcela | undefined {
  const m = texto.toUpperCase().match(/\bPARC(?:ELA)?\.?\s*(\d{1,3})\s*(?:\/|DE)\s*(\d{1,3})\b/);
  if (!m) return undefined;
  const atual = Number(m[1]);
  const total = Number(m[2]);
  return atual >= 1 && total >= 2 && atual <= total ? { atual, total } : undefined;
}

function juntarDescricao(nome?: string, memo?: string): string {
  const partes = [nome, memo].map((p) => p?.replace(/\s+/g, ' ').trim()).filter((p): p is string => !!p);
  const [a, b] = partes;
  if (a !== undefined && b !== undefined && (a.includes(b) || b.includes(a))) return a.length >= b.length ? a : b;
  return partes.join(' - ');
}

function lerExtrato(no: No, tipo: TipoConta, avisos: string[]): Extrato {
  const noConta = primeiro(no, tipo === 'conta' ? 'BANKACCTFROM' : 'CCACCTFROM');
  const numero = campo(noConta, 'ACCTID');
  if (!numero) throw new ErroOfx('Extrato sem identificação da conta (ACCTID).');

  const lista = primeiro(no, 'BANKTRANLIST');
  const lancamentos: LancamentoLido[] = [];
  for (const [i, trn] of todos(no, 'STMTTRN').entries()) {
    const data = dataOfx(campo(trn, 'DTPOSTED') ?? campo(trn, 'DTUSER'));
    const valorBruto = campo(trn, 'TRNAMT');
    const fitid = campo(trn, 'FITID');
    const onde = `lançamento ${i + 1}${fitid ? ` (FITID ${fitid})` : ''}`;
    if (!data) {
      avisos.push(`${onde}: sem data válida; ignorado.`);
      continue;
    }
    let valor: Centavos;
    try {
      valor = paraCentavos(valorBruto ?? '');
    } catch {
      avisos.push(`${onde}: valor inválido (${valorBruto ?? 'vazio'}); ignorado.`);
      continue;
    }
    const descricao = juntarDescricao(campo(trn, 'NAME') ?? campo(primeiro(trn, 'PAYEE'), 'NAME'), campo(trn, 'MEMO'));
    const parcela = parcelaDoTexto(descricao);
    lancamentos.push({
      ...(fitid ? { idExterno: fitid } : {}),
      data,
      valor,
      tipo: (campo(trn, 'TRNTYPE') ?? 'OTHER').toUpperCase(),
      descricao,
      ...(parcela ? { parcela } : {}),
    });
  }

  const noSaldo = primeiro(no, 'LEDGERBAL');
  const saldoBruto = campo(noSaldo, 'BALAMT');
  let saldo: Extrato['saldo'];
  if (saldoBruto) {
    try {
      const data = dataOfx(campo(noSaldo, 'DTASOF'));
      saldo = { valor: paraCentavos(saldoBruto), ...(data ? { data } : {}) };
    } catch {
      avisos.push(`saldo inválido (${saldoBruto}); ignorado.`);
    }
  }

  const opcional = (chave: string, v: string | undefined) => (v === undefined ? {} : { [chave]: v });
  return {
    tipo,
    moeda: (campo(no, 'CURDEF') ?? 'BRL').toUpperCase(),
    conta: {
      ...opcional('banco', campo(noConta, 'BANKID')),
      ...opcional('agencia', campo(noConta, 'BRANCHID')),
      numero,
      ...opcional('tipoNoBanco', campo(noConta, 'ACCTTYPE')),
    },
    ...opcional('inicio', dataOfx(campo(lista, 'DTSTART'))),
    ...opcional('fim', dataOfx(campo(lista, 'DTEND'))),
    ...(saldo ? { saldo } : {}),
    lancamentos,
  };
}

export function lerOfx(entrada: Uint8Array | string): Leitura {
  const texto = typeof entrada === 'string' ? entrada : decodificarOfx(entrada);
  const raiz = arvore(texto);
  const avisos: string[] = [];

  const status = primeiro(primeiro(raiz, 'SONRS'), 'STATUS');
  const codigo = campo(status, 'CODE');
  if (codigo && codigo !== '0') {
    const mensagem = campo(status, 'MESSAGE');
    throw new ErroOfx(`O banco gerou o arquivo com erro (código ${codigo}${mensagem ? `: ${mensagem}` : ''}).`);
  }

  const extratos = [
    ...todos(raiz, 'STMTRS').map((n) => lerExtrato(n, 'conta', avisos)),
    ...todos(raiz, 'CCSTMTRS').map((n) => lerExtrato(n, 'cartao', avisos)),
  ];
  if (extratos.length === 0) throw new ErroOfx('O OFX não tem nenhum extrato de conta ou de cartão.');
  return { extratos, avisos };
}
