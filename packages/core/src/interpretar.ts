/**
 * Captura sem IA (#37): regras simples que entendem o essencial de uma anotação curta.
 *
 * - "ideia: vídeo sobre RAG" ou "💡 …" → ideia
 * - "hoje", "amanhã", "depois de amanhã", "sexta", "na próxima segunda" → data
 *   (dia da semana: a próxima ocorrência depois de hoje; "sexta" dita numa sexta é a da semana que vem)
 * - "dia 15", "15/12", "15/12/2027" → data (sem ano, a próxima vez que essa data chegar)
 * - "às 14h", "às 9", "14h30", "9:15" → hora. Sem "às", "Nh" só vira hora a partir de 6h:
 *   "estudar 1h" é duração, não uma da manhã.
 * - "sem prazo" → sem data
 * - "todo dia", "dias úteis", "toda segunda e quarta", "todo dia 5", "todo 1º domingo",
 *   "toda última sexta" → recorrência (#13); a data é a primeira ocorrência, de hoje em diante
 *   (ou a partir da data dita: "toda segunda a partir de 15/12")
 * - sem nada disso: tarefa para hoje
 *
 * O que foi entendido sai do título: "pagar IPVA na sexta" vira "Pagar IPVA", para sexta.
 */
import { DIAS_SEMANA as CODIGOS_DIAS, MAX_TITULO, type OrdemNoMes, type Proposta, type Recorrencia } from './captura.ts';
import { somarDias } from './datas.ts';
import { proximaOcorrencia } from './recorrencia.ts';

/** Começo e fim de palavra, com acentos (o \b do JavaScript não entende "ã"). */
const INICIO = String.raw`(?<![\p{L}\p{N}])`;
const FIM = String.raw`(?![\p{L}\p{N}])`;
const PREPOSICAO = String.raw`(?:(?:a\s+partir\s+(?:de|do|da)|para|pra|até|ate|em|na|no|nesta|neste|nessa|nesse|esta|este|essa|esse|de)\s+)?`;
const PROXIMA = String.raw`(?:(?:próxima|proxima|próximo|proximo)\s+)?`;

const DIAS_SEMANA: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  terça: 2,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sábado: 6,
  sabado: 6,
};

function diaDaSemana(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

function data(ano: number, mes: number, dia: number): string | null {
  const texto = `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.toISOString().slice(0, 10) === texto ? texto : null;
}

interface Regra {
  readonly padrao: RegExp;
  /** A data entendida, ou `undefined` se o trecho não vale (ex.: 31/02). `null` = sem prazo. */
  readonly data: (m: RegExpExecArray, hoje: string) => string | null | undefined;
}

const regra = (corpo: string, fn: Regra['data']): Regra => ({ padrao: new RegExp(`${INICIO}${corpo}${FIM}`, 'iu'), data: fn });

/** Na ordem: a primeira que casar decide a data. */
const REGRAS_DATA: readonly Regra[] = [
  regra('sem prazo', () => null),
  regra(`${PREPOSICAO}depois de amanh[ãa]`, (_, hoje) => somarDias(hoje, 2)),
  regra(`${PREPOSICAO}amanh[ãa]`, (_, hoje) => somarDias(hoje, 1)),
  regra(`${PREPOSICAO}hoje`, (_, hoje) => hoje),
  regra(`${PREPOSICAO}${PROXIMA}(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?`, (m, hoje) => {
    const alvo = DIAS_SEMANA[(m[1] ?? '').toLowerCase()] ?? 0;
    const faltam = (alvo - diaDaSemana(hoje) + 7) % 7 || 7;
    return somarDias(hoje, faltam);
  }),
  regra(String.raw`${PREPOSICAO}(\d{1,2})/(\d{1,2})(?:/(\d{4}))?`, (m, hoje) => {
    const ano = Number(hoje.slice(0, 4));
    const d = Number(m[1]);
    const me = Number(m[2]);
    if (m[3]) return data(Number(m[3]), me, d) ?? undefined;
    const esteAno = data(ano, me, d);
    // Data que não existe neste ano (31/02, 29/02 fora de bissexto): não é data.
    if (!esteAno) return undefined;
    return esteAno >= hoje ? esteAno : (data(ano + 1, me, d) ?? undefined);
  }),
  regra(String.raw`${PREPOSICAO}(?:(?:o|no)\s+)?dia (\d{1,2})`, (m, hoje) => {
    const [ano, mes, dia] = hoje.split('-').map(Number) as [number, number, number];
    const d = Number(m[1]);
    if (d >= dia) {
      const nesteMes = data(ano, mes, d);
      if (nesteMes) return nesteMes;
    }
    // Já passou (ou o mês não tem esse dia): o próximo mês que tiver.
    for (let i = 1; i <= 12; i++) {
      const total = mes - 1 + i;
      const proximo = data(ano + Math.floor(total / 12), (total % 12) + 1, d);
      if (proximo) return proximo;
    }
    return undefined;
  }),
];

const NOME_DIA = String.raw`(?:domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)s?(?:-feiras?)?`;
const DIA_PLURAL = String.raw`(?:domingos|segundas|ter[çc]as|quartas|quintas|sextas|s[áa]bados)(?:-feiras)?`;

/** "segunda-feiras" → 'seg'. */
function codigoDoDia(nome: string): (typeof CODIGOS_DIAS)[number] | null {
  const raiz = nome
    .toLowerCase()
    .replace(/-feiras?$/u, '')
    .replace(/s$/u, '');
  const n = DIAS_SEMANA[raiz];
  return n === undefined ? null : (CODIGOS_DIAS[n] ?? null);
}

const ORDINAIS: Record<string, OrdemNoMes> = {
  primeiro: 1,
  primeira: 1,
  segundo: 2,
  segunda: 2,
  terceiro: 3,
  terceira: 3,
  quarto: 4,
  quarta: 4,
  último: -1,
  última: -1,
  ultimo: -1,
  ultima: -1,
};

function ordinal(texto: string): OrdemNoMes | null {
  const t = texto.toLowerCase();
  if (/^[1-4]/.test(t)) return Number(t.charAt(0)) as OrdemNoMes;
  return ORDINAIS[t] ?? null;
}

interface RegraRecorrencia {
  readonly padrao: RegExp;
  readonly recorrencia: (m: RegExpExecArray) => Recorrencia | null;
}

const recorrente = (corpo: string, fn: RegraRecorrencia['recorrencia']): RegraRecorrencia => ({
  padrao: new RegExp(`${INICIO}${corpo}${FIM}`, 'iu'),
  recorrencia: fn,
});

/** Na ordem: a primeira que casar decide a recorrência. */
const REGRAS_RECORRENCIA: readonly RegraRecorrencia[] = [
  recorrente(String.raw`(?:(?:tod[oa]s?\s+(?:os\s+)?|nos\s+)?dias?\s+[úu]te(?:is|l)|de\s+segunda\s+a\s+sexta(?:-feira)?)`, () => ({
    tipo: 'dias_uteis',
  })),
  recorrente(String.raw`(?:todo\s+dia(?!\s+\d)|todos\s+os\s+dias|diariamente)`, () => ({ tipo: 'diaria' })),
  recorrente(
    String.raw`tod[oa]\s+(primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|[úu]ltim[oa]|[1-4](?:º|ª|o|a)?)\s+(${NOME_DIA})(?:\s+do\s+m[êe]s)?`,
    (m) => {
      const ordem = ordinal(m[1] ?? '');
      const dia = codigoDoDia(m[2] ?? '');
      return ordem && dia ? { tipo: 'mensal_semana', ordem, dia } : null;
    },
  ),
  recorrente(String.raw`(?:todo\s+m[êe]s\s+(?:no\s+)?dia|todo\s+dia)\s+(\d{1,2})(?:\s+(?:de\s+cada|do)\s+m[êe]s)?`, (m) => {
    const dia = Number(m[1]);
    return dia >= 1 && dia <= 31 ? { tipo: 'mensal', dia } : null;
  }),
  recorrente(String.raw`tod[oa]s?\s+(?:as\s+|os\s+)?${NOME_DIA}(?:\s*(?:,|e)\s*(?:a\s+|o\s+)?${NOME_DIA})*`, (m) => {
    const dias = [...m[0].matchAll(new RegExp(NOME_DIA, 'giu'))].map((d) => codigoDoDia(d[0]));
    const unicos = CODIGOS_DIAS.filter((c) => dias.includes(c));
    return unicos.length > 0 ? { tipo: 'semanal', dias: unicos } : null;
  }),
  // "às segundas e quartas", "aos sábados": só no plural, para não pegar "na segunda".
  recorrente(String.raw`(?:[àa]s|aos|nas|nos)\s+${DIA_PLURAL}(?:\s*(?:,|e)\s*(?:[àa]s\s+|aos\s+)?${DIA_PLURAL})*`, (m) => {
    const dias = [...m[0].matchAll(new RegExp(NOME_DIA, 'giu'))].map((d) => codigoDoDia(d[0]));
    const unicos = CODIGOS_DIAS.filter((c) => dias.includes(c));
    return unicos.length > 0 ? { tipo: 'semanal', dias: unicos } : null;
  }),
];

/** "às 9", "às 14h", "as 9:30": com "às", qualquer hora. */
const HORA_COM_AS = new RegExp(String.raw`${INICIO}(?:às|as|a partir das)\s+(\d{1,2})(?::(\d{2})|h(\d{2})?)?${FIM}`, 'iu');
/** "14:30", "14h", "14h30": sem "às". */
const HORA_SOLTA = new RegExp(String.raw`${INICIO}(\d{1,2})(?::(\d{2})|h(\d{2})?)${FIM}`, 'iu');
/** Abaixo disto, "Nh" sem "às" e sem minutos é duração ("estudar 1h"). */
const MENOR_HORA_SOLTA = 6;
/** "ideia: …", "ideia - …" ou "💡 …". Sem os dois-pontos, "ideia de presente…" seria ambíguo. */
const REGRA_IDEIA = /^(?:ideia\s*[:\-–]\s*|💡\s*)/iu;

const limpar = (texto: string) => texto.replace(/\s+/g, ' ').trim();

/** Tira o trecho [inicio, fim) do texto. */
function semTrecho(texto: string, m: RegExpExecArray): string {
  return `${texto.slice(0, m.index)} ${texto.slice(m.index + m[0].length)}`;
}

/** Pontuação que sobra nas pontas depois de tirar a data ("lavar o carro:", ", pagar"). */
const SOBRAS_INICIO = new Set([' ', ',', ';', ':', '.', '-', '–']);
/** No fim, o ponto fica ("Ligar para o Dr."). */
const SOBRAS_FIM = new Set([' ', ',', ';', ':', '-', '–']);

/**
 * Tira sobras nas pontas (pontuação, um "e" solto no fim) e põe a primeira letra em maiúscula.
 * Com laços em vez de regex: `[…]+$` numa regex pode levar tempo quadrático em texto longo (ReDoS).
 */
function arrumarTitulo(texto: string): string {
  let t = limpar(texto);
  let inicio = 0;
  let fim = t.length;
  while (inicio < fim && SOBRAS_INICIO.has(t.charAt(inicio))) inicio++;
  while (fim > inicio && SOBRAS_FIM.has(t.charAt(fim - 1))) fim--;
  t = t.slice(inicio, fim);
  if (t.toLowerCase().endsWith(' e')) t = t.slice(0, -2).trimEnd();
  return t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);
}

function hora(h: number, m: number): string | null {
  return h <= 23 && m <= 59 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null;
}

/** Anotação → proposta, sem IA. `hoje` no fuso do aparelho. */
export function propostaSimples(texto: string, hoje: string): Proposta {
  const original = limpar(texto);

  const ideia = REGRA_IDEIA.exec(original);
  if (ideia) {
    const titulo = arrumarTitulo(original.slice(ideia[0].length)) || original;
    return { tipo: 'ideia', titulo: titulo.slice(0, MAX_TITULO), data: null, hora: null, esforco: 'M', recorrencia: null };
  }

  let resto = original;
  let horaEntendida: string | null = null;
  const comAs = HORA_COM_AS.exec(resto);
  const solta = comAs ? null : HORA_SOLTA.exec(resto);
  const duracao = solta !== null && solta[2] === undefined && solta[3] === undefined && Number(solta[1]) < MENOR_HORA_SOLTA;
  const h = comAs ?? (duracao ? null : solta);
  if (h) {
    horaEntendida = hora(Number(h[1]), Number(h[2] ?? h[3] ?? 0));
    if (horaEntendida) resto = semTrecho(resto, h);
  }

  let recorrencia: Recorrencia | null = null;
  for (const regra of REGRAS_RECORRENCIA) {
    const m = regra.padrao.exec(resto);
    if (!m) continue;
    const r = regra.recorrencia(m);
    if (!r) continue;
    recorrencia = r;
    resto = semTrecho(resto, m);
    break;
  }

  let dataEntendida: string | null = hoje;
  for (const { padrao, data: calcular } of REGRAS_DATA) {
    const m = padrao.exec(resto);
    if (!m) continue;
    const d = calcular(m, hoje);
    if (d === undefined) continue;
    dataEntendida = d;
    resto = semTrecho(resto, m);
    break;
  }

  if (recorrencia) {
    // A primeira ocorrência: de hoje (ou da data dita) em diante. "Sem prazo" não vale aqui.
    const desde = dataEntendida ?? hoje;
    dataEntendida = proximaOcorrencia(recorrencia, desde, desde) ?? desde;
  }

  // Se sobrou nada ("amanhã às 10h"), o título é o texto todo.
  const titulo = arrumarTitulo(resto) || arrumarTitulo(original);
  return { tipo: 'tarefa', titulo: titulo.slice(0, MAX_TITULO), data: dataEntendida, hora: horaEntendida, esforco: 'M', recorrencia };
}

/**
 * Só a regra de repetição, para quem já sabe o resto (a rotina, #12): "de segunda a sexta",
 * "todo sábado", "toda 1ª segunda do mês". `null` se o texto não for só isso.
 */
export function lerRecorrencia(texto: string): Recorrencia | null {
  const limpo = limpar(texto);
  for (const regra of REGRAS_RECORRENCIA) {
    const m = regra.padrao.exec(limpo);
    if (!m) continue;
    const r = regra.recorrencia(m);
    if (r && arrumarTitulo(semTrecho(limpo, m)) === '') return r;
  }
  return null;
}
