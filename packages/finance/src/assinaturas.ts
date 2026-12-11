import type { ExecutorDoSubprojeto } from '@my-board/core';
import { limparDescricao, normalizarTexto } from './regras.ts';

/**
 * Assinaturas: gastos que se repetem por volta de uma vez por mês, no mesmo estabelecimento,
 * com valor parecido. Detectadas a partir dos lançamentos; nada precisa ser cadastrado.
 * Parcelas, estornos, movimentações e cópias de duplicados ficam de fora.
 */

export interface Cobranca {
  readonly data: string;
  /** Quanto saiu (positivo). */
  readonly valor: number;
  readonly descricao: string;
  readonly categoria: string | null;
  /** Conta de origem: a detecção é por conta (a mesma assinatura pode mudar de cartão). */
  readonly conta?: string;
}

export interface Assinatura {
  /** Chave do estabelecimento (descrição sem números nem pontuação). */
  readonly chave: string;
  readonly nome: string;
  readonly categoria: string | null;
  readonly conta?: string;
  readonly ultimoValor: number;
  /** Valor anterior, quando o último foi diferente (reajuste). */
  readonly valorAnterior?: number;
  readonly primeiraData: string;
  readonly ultimaData: string;
  readonly proximaData: string;
  readonly cobrancas: number;
  /** Cobrou nos últimos 45 dias até o último dia importado da conta. */
  readonly ativa: boolean;
  /** A próxima cobrança prevista já passou do último dia importado e não apareceu. */
  readonly atrasada: boolean;
}

const MIN_COBRANCAS = 2;
const TOLERANCIA_VALOR = 0.2;
const INTERVALO = { min: 25, max: 35 };
const DIAS_ATIVA = 45;
/** Parcela escrita no texto ("PARC 03/10"), para lançamentos gravados antes de o OFX reconhecer parcelas. */
const PARCELA_NO_TEXTO = /(?:^|[^\p{L}\p{N}_])PARC(?:ELA)?\.?\s*\d/iu;

/** "NETFLIX.COM 0123*45 SAO PAULO" → "NETFLIX COM SAO PAULO": sem números, pontuação e espaços repetidos. */
export function chaveDoEstabelecimento(descricao: string): string {
  // Tira as palavras com algum número (código, data, cidade com CEP), sem regex que retroceda.
  return normalizarTexto(limparDescricao(descricao))
    .split(/\s+/)
    .filter((palavra) => !/\d/.test(palavra))
    .join(' ')
    .replace(/[^A-Z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DIA = 24 * 60 * 60_000;
const emMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

function mediana(valores: readonly number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2) return ordenados[meio] ?? 0;
  return ((ordenados[meio - 1] ?? 0) + (ordenados[meio] ?? 0)) / 2;
}

/** Mesmo dia do mês seguinte (ou o último dia, se o mês for mais curto). */
export function mesmoDiaNoMesSeguinte(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number) as [number, number, number];
  const ultimoDia = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(d, ultimoDia))).toISOString().slice(0, 10);
}

/** Detecção pura, para testar sem banco. `cobrancas` em qualquer ordem. */
export function detectarAssinaturas(
  cobrancas: readonly Cobranca[],
  hoje: string,
  /** Último dia importado de cada conta. "Parou" e "atrasada" contam a partir dele, não de hoje. */
  ultimoImportado: Readonly<Record<string, string>> = {},
): Assinatura[] {
  const referencia = (conta?: string) => {
    const visto = conta ? ultimoImportado[conta] : undefined;
    return visto && visto < hoje ? visto : hoje;
  };
  const grupos = new Map<string, { chave: string; lista: Cobranca[] }>();
  for (const c of cobrancas) {
    const chave = chaveDoEstabelecimento(c.descricao);
    if (chave.length < 3) continue;
    const grupo = JSON.stringify([c.conta ?? '', chave]);
    const item = grupos.get(grupo) ?? { chave, lista: [] };
    item.lista.push(c);
    grupos.set(grupo, item);
  }

  const achadas: Assinatura[] = [];
  for (const { chave, lista } of grupos.values()) {
    if (lista.length < MIN_COBRANCAS) continue;
    lista.sort((a, b) => a.data.localeCompare(b.data));

    // Frequente demais (várias vezes no mesmo mês) não é assinatura.
    const meses = new Set(lista.map((c) => c.data.slice(0, 7)));
    if (lista.length > meses.size * 1.3) continue;

    // Valores parecidos: a maior parte perto da mediana.
    const meio = mediana(lista.map((c) => c.valor));
    const regulares = lista.filter((c) => Math.abs(c.valor - meio) <= meio * TOLERANCIA_VALOR);
    if (regulares.length < MIN_COBRANCAS || regulares.length < lista.length * 0.75) continue;

    // Por volta de uma vez por mês.
    const intervalos: number[] = [];
    for (let i = 1; i < regulares.length; i++) {
      const atual = regulares[i];
      const antes = regulares[i - 1];
      if (atual && antes) intervalos.push((emMs(atual.data) - emMs(antes.data)) / DIA);
    }
    const intervalo = mediana(intervalos);
    if (intervalo < INTERVALO.min || intervalo > INTERVALO.max) continue;

    const ultima = regulares.at(-1);
    const penultima = regulares.at(-2);
    const primeira = regulares[0];
    if (!ultima || !penultima || !primeira) continue;
    const proximaData = mesmoDiaNoMesSeguinte(ultima.data);
    const reajuste = Math.abs(ultima.valor - penultima.valor) > penultima.valor * 0.01;
    achadas.push({
      chave,
      nome: limparDescricao(ultima.descricao),
      categoria: ultima.categoria,
      ...(ultima.conta !== undefined ? { conta: ultima.conta } : {}),
      ultimoValor: ultima.valor,
      ...(reajuste ? { valorAnterior: penultima.valor } : {}),
      primeiraData: primeira.data,
      ultimaData: ultima.data,
      proximaData,
      cobrancas: regulares.length,
      ativa: (emMs(referencia(ultima.conta)) - emMs(ultima.data)) / DIA <= DIAS_ATIVA,
      atrasada: proximaData < referencia(ultima.conta),
    });
  }
  return achadas.sort(
    (a, b) => Number(b.ativa) - Number(a.ativa) || b.ultimoValor - a.ultimoValor || a.nome.localeCompare(b.nome, 'pt-BR'),
  );
}

export interface ListaDeAssinaturas {
  readonly ativas: Assinatura[];
  readonly paradas: Assinatura[];
  readonly ignoradas: { chave: string; nome: string }[];
  /** Soma do último valor das ativas. */
  readonly totalMensal: number;
}

export async function listarAssinaturas(banco: ExecutorDoSubprojeto, hoje: string, moeda = 'BRL'): Promise<ListaDeAssinaturas> {
  const linhas = await banco.consultar<{ data: string; valor: number; descricao: string; categoria: string | null; conta: string }>(
    `select l.data, -l.valor as valor, l.descricao, cat.nome as categoria, c.nome as conta
     from lancamentos l
     join contas c on c.id = l.conta_id
     left join categorias cat on cat.id = l.categoria_id
     where l.valor < 0 and l.duplicado_de is null and l.parcela_total is null
       and c.moeda = ?
       and coalesce(cat.tipo, '') <> 'movimentacao'
       and l.data >= date(?, '-400 days')`,
    [moeda, hoje],
  );
  const ignoradas = await banco.consultar<{ chave: string; nome: string }>('select chave, nome from assinaturas_ignoradas order by nome');
  const pular = new Set(ignoradas.map((i) => i.chave));
  const vistos = await banco.consultar<{ conta: string; ultimo: string }>(
    `select c.nome as conta, max(l.data) as ultimo
     from lancamentos l join contas c on c.id = l.conta_id
     where l.duplicado_de is null group by c.nome`,
  );
  const todas = detectarAssinaturas(
    linhas
      .filter((r) => !PARCELA_NO_TEXTO.test(r.descricao))
      .map((r) => ({ data: r.data, valor: Number(r.valor), descricao: r.descricao, categoria: r.categoria, conta: r.conta })),
    hoje,
    Object.fromEntries(vistos.map((v) => [v.conta, v.ultimo])),
  ).filter((s) => !pular.has(s.chave));
  const ativas = todas.filter((s) => s.ativa);
  return {
    ativas,
    paradas: todas.filter((s) => !s.ativa),
    ignoradas,
    totalMensal: ativas.reduce((soma, s) => soma + s.ultimoValor, 0),
  };
}

/** "Não é assinatura": some da lista (e pode voltar com `desfazerIgnorarAssinatura`). */
export async function ignorarAssinatura(banco: ExecutorDoSubprojeto, chave: string, nome: string): Promise<void> {
  const limpa = chave.trim();
  if (limpa.length < 3 || limpa.length > 120) throw new Error('Chave de assinatura inválida.');
  await banco.executar('insert or ignore into assinaturas_ignoradas (chave, nome) values (?, ?)', [
    limpa,
    nome.trim().slice(0, 120) || limpa,
  ]);
}

export async function desfazerIgnorarAssinatura(banco: ExecutorDoSubprojeto, chave: string): Promise<void> {
  await banco.executar('delete from assinaturas_ignoradas where chave = ?', [chave]);
}
