/**
 * Rotina (#12): blocos que se repetem ("Pós, dias úteis às 20:00, 1h") e viram eventos num
 * calendário "Rotina" que o app cria no próprio aparelho. Aqui, puro: validar, ler e escrever
 * o arquivo YAML, calcular as ocorrências e o que mudar no calendário. Quem escreve no
 * calendário é o app (CalendarioPlugin.java).
 */
import { parseDocument, stringify } from 'yaml';
import { type EventoAgenda, eventosDoDia } from './agenda.ts';
import { emFerias, type Ferias } from './avisos.ts';
import { descreverRecorrencia, horaValida, MAX_TITULO, type Recorrencia, recorrenciaValida } from './captura.ts';
import { instanteNoFuso, somarDias } from './datas.ts';
import { lerRecorrencia } from './interpretar.ts';
import { ocorreEm } from './recorrencia.ts';

export interface BlocoRotina {
  readonly id: string;
  readonly titulo: string;
  readonly repete: Recorrencia;
  /** "HH:MM", 24 h. */
  readonly hora: string;
  /** Em minutos. */
  readonly duracao: number;
}

export interface ConfigRotina {
  /** Ligada: os blocos estão no calendário "Rotina" do aparelho. */
  readonly ligada: boolean;
  readonly blocos: readonly BlocoRotina[];
}

export const ROTINA_PADRAO: ConfigRotina = { ligada: false, blocos: [] };

export const MAX_BLOCOS = 40;
export const DURACAO_MIN = 5;
export const DURACAO_MAX = 12 * 60;
/** Quantos dias à frente ficam no calendário. Sem abrir o app, a rotina segue por oito semanas. */
export const DIAS_DA_ROTINA = 56;

/** O motivo, para a tela, de o bloco não valer; `null` se vale. */
export function validarBloco(b: Omit<BlocoRotina, 'id'>): string | null {
  const titulo = b.titulo.trim();
  if (!titulo) return 'Dê um nome ao bloco.';
  if (titulo.length > MAX_TITULO) return `O nome do bloco passa de ${MAX_TITULO} letras.`;
  if (!recorrenciaValida(b.repete)) return `“${titulo}”: a repetição não vale.`;
  if (!horaValida(b.hora)) return `“${titulo}”: a hora precisa ser no formato 20:00.`;
  if (!Number.isInteger(b.duracao) || b.duracao < DURACAO_MIN || b.duracao > DURACAO_MAX) {
    return `“${titulo}”: a duração vai de ${DURACAO_MIN} minutos a ${DURACAO_MAX / 60} horas.`;
  }
  return null;
}

export function validarRotina(blocos: readonly Omit<BlocoRotina, 'id'>[]): string | null {
  if (blocos.length > MAX_BLOCOS) return `A rotina tem mais de ${MAX_BLOCOS} blocos.`;
  for (const b of blocos) {
    const erro = validarBloco(b);
    if (erro) return erro;
  }
  return null;
}

/** Do banco ou de um backup: o que não valer fica de fora, sem derrubar o resto. */
export function lerConfigRotina(valor: unknown): ConfigRotina {
  if (typeof valor !== 'object' || valor === null) return ROTINA_PADRAO;
  const v = valor as Record<string, unknown>;
  const blocos = Array.isArray(v.blocos)
    ? v.blocos.filter((b): b is BlocoRotina => {
        if (typeof b !== 'object' || b === null) return false;
        const x = b as Record<string, unknown>;
        return (
          typeof x.id === 'string' &&
          typeof x.titulo === 'string' &&
          typeof x.hora === 'string' &&
          typeof x.duracao === 'number' &&
          typeof x.repete === 'object' &&
          x.repete !== null &&
          validarBloco(x as unknown as BlocoRotina) === null
        );
      })
    : [];
  return { ligada: v.ligada === true, blocos: blocos.slice(0, MAX_BLOCOS) };
}

/** "1h", "1h30", "45min". */
export function descreverDuracao(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** "1h", "1h30", "1 h 30 min", "90min", "90": em minutos; `null` se não entender. */
export function lerDuracao(texto: string | number): number | null {
  if (typeof texto === 'number') return Number.isInteger(texto) ? texto : null;
  const t = texto.trim().toLowerCase().replace(/\s+/g, '');
  if (/^\d+(?:min|m)?$/.test(t)) return Number.parseInt(t, 10);
  const m = /^(\d+)h(?:(\d{1,2})(?:min|m)?)?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2] ?? 0);
}

/** "8:00" → "08:00"; `null` se não for hora. */
export function lerHora(texto: string | number): string | null {
  const t = typeof texto === 'number' ? `${texto}:00` : texto.trim().replace(/h$/i, ':00');
  const m = /^(\d{1,2})(?::|h)(\d{2})$/.exec(t);
  if (!m) return null;
  const hora = `${m[1]?.padStart(2, '0')}:${m[2]}`;
  return horaValida(hora) ? hora : null;
}

/** "nos dias úteis às 20:00, 1h". */
export function descreverBloco(b: BlocoRotina): string {
  return `${descreverRecorrencia(b.repete)} às ${b.hora}, ${descreverDuracao(b.duracao)}`;
}

// --- Arquivo YAML ---

const CABECALHO_YAML = ` Rotina do My Board. Edite e importe de volta na tela Rotina.
 repete: "todo dia", "nos dias úteis", "toda segunda e quarta", "todo sábado",
         "todo dia 15", "toda 1ª segunda do mês", "todo último domingo do mês"
 hora: 24 h, entre aspas ("20:00"). duracao: "1h", "1h30" ou "45min".`;

const VERSAO_YAML = 1;

export function rotinaParaYaml(blocos: readonly BlocoRotina[]): string {
  const doc = {
    versao: VERSAO_YAML,
    blocos: blocos.map((b) => ({
      titulo: b.titulo,
      repete: descreverRecorrencia(b.repete),
      hora: b.hora,
      duracao: descreverDuracao(b.duracao),
    })),
  };
  const corpo = stringify(doc, { defaultStringType: 'PLAIN', lineWidth: 0 })
    // Hora sempre entre aspas: em YAML 1.1, 20:00 sem aspas vira número em alguns leitores.
    .replace(/^(\s*hora: )(\d{2}:\d{2})$/gm, '$1"$2"');
  return `${CABECALHO_YAML.split('\n')
    .map((l) => `#${l}`)
    .join('\n')}\n${corpo}`;
}

export type LeituraYaml = { readonly ok: true; readonly blocos: BlocoRotina[] } | { readonly ok: false; readonly erro: string };

const CAMPOS_BLOCO = new Set(['titulo', 'repete', 'hora', 'duracao']);

/** Lê o arquivo; o erro diz a linha ou o bloco, para a pessoa achar o que arrumar. */
export function rotinaDoYaml(texto: string, novoId: () => string): LeituraYaml {
  const doc = parseDocument(texto, { uniqueKeys: true });
  const [primeiro] = doc.errors;
  if (primeiro) {
    const linha = primeiro.linePos?.[0].line;
    return { ok: false, erro: `O arquivo não é um YAML válido${linha ? ` (linha ${linha})` : ''}.` };
  }
  const raiz = doc.toJS() as unknown;
  if (typeof raiz !== 'object' || raiz === null || Array.isArray(raiz)) return { ok: false, erro: 'O arquivo não tem a lista “blocos”.' };
  const r = raiz as Record<string, unknown>;
  if (r.versao !== undefined && r.versao !== VERSAO_YAML) {
    return { ok: false, erro: 'Este arquivo é de uma versão mais nova do My Board. Atualize o app.' };
  }
  if (!Array.isArray(r.blocos)) return { ok: false, erro: 'O arquivo não tem a lista “blocos”.' };
  if (r.blocos.length > MAX_BLOCOS) return { ok: false, erro: `A rotina tem mais de ${MAX_BLOCOS} blocos.` };
  const blocos: BlocoRotina[] = [];
  for (const [i, item] of r.blocos.entries()) {
    const n = `Bloco ${i + 1}`;
    if (typeof item !== 'object' || item === null || Array.isArray(item))
      return { ok: false, erro: `${n}: esperava titulo, repete, hora e duracao.` };
    const b = item as Record<string, unknown>;
    const estranho = Object.keys(b).find((k) => !CAMPOS_BLOCO.has(k));
    if (estranho) return { ok: false, erro: `${n}: campo desconhecido “${estranho}”.` };
    const titulo = typeof b.titulo === 'string' || typeof b.titulo === 'number' ? String(b.titulo).trim() : '';
    if (!titulo) return { ok: false, erro: `${n}: falta o titulo.` };
    const repete = typeof b.repete === 'string' ? lerRecorrencia(b.repete) : null;
    if (!repete) return { ok: false, erro: `“${titulo}”: não entendi o repete (ex.: “nos dias úteis”, “todo sábado”).` };
    const hora = typeof b.hora === 'string' || typeof b.hora === 'number' ? lerHora(b.hora) : null;
    if (!hora) return { ok: false, erro: `“${titulo}”: a hora precisa ser como "20:00".` };
    const duracao = typeof b.duracao === 'string' || typeof b.duracao === 'number' ? lerDuracao(b.duracao) : null;
    if (duracao === null) return { ok: false, erro: `“${titulo}”: não entendi a duracao (ex.: “1h”, “1h30”, “45min”).` };
    const bloco = { id: novoId(), titulo, repete, hora, duracao };
    const erro = validarBloco(bloco);
    if (erro) return { ok: false, erro };
    blocos.push(bloco);
  }
  return { ok: true, blocos };
}

// --- Calendário ---

/** Um evento do calendário "Rotina". */
export interface OcorrenciaRotina {
  readonly titulo: string;
  /** Instantes em milissegundos. */
  readonly inicio: number;
  readonly fim: number;
}

/** Já gravado no calendário, com o id do Android. */
export interface EventoRotina extends OcorrenciaRotina {
  readonly id: string;
}

/** O título "Férias" (sem olhar maiúsculas, acentos, emoji e pontuação): suspende a rotina. */
export function ehFerias(titulo: string): boolean {
  return (
    titulo
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^\p{L}]/gu, '')
      .toLowerCase() === 'ferias'
  );
}

/** Os dias sem rotina: as férias dos avisos (#38) e os eventos "Férias" da agenda (#11). */
export function suspensaoDaRotina(ferias: Ferias | null, eventos: readonly EventoAgenda[], fuso: string): (dia: string) => boolean {
  const deFerias = eventos.filter((e) => ehFerias(e.titulo));
  return (dia) => emFerias(dia, ferias) || (deFerias.length > 0 && eventosDoDia(deFerias, dia, fuso).length > 0);
}

/** As ocorrências de `hoje` a `hoje + dias - 1`, fora os dias suspensos, pela hora. */
export function planejarRotina({
  blocos,
  hoje,
  fuso,
  dias = DIAS_DA_ROTINA,
  suspenso = () => false,
}: {
  blocos: readonly BlocoRotina[];
  hoje: string;
  fuso: string;
  dias?: number;
  suspenso?: (dia: string) => boolean;
}): OcorrenciaRotina[] {
  const plano: OcorrenciaRotina[] = [];
  for (let i = 0; i < dias; i++) {
    const dia = somarDias(hoje, i);
    if (suspenso(dia)) continue;
    for (const b of blocos) {
      if (!ocorreEm(b.repete, hoje, dia)) continue;
      const inicio = instanteNoFuso(dia, b.hora, fuso);
      plano.push({ titulo: b.titulo.trim(), inicio, fim: inicio + b.duracao * 60_000 });
    }
  }
  return plano.sort((a, b) => a.inicio - b.inicio || a.titulo.localeCompare(b.titulo));
}

const chave = (o: OcorrenciaRotina) => `${o.inicio}|${o.fim}|${o.titulo}`;

/**
 * O que mudar no calendário para ele ficar igual ao plano: o que já está certo fica; o resto
 * sai ou entra. Repetidos (o mesmo evento duas vezes) saem, então nada duplica.
 */
export function diferencaRotina(
  existentes: readonly EventoRotina[],
  plano: readonly OcorrenciaRotina[],
): { apagar: string[]; inserir: OcorrenciaRotina[] } {
  const faltam = new Map<string, OcorrenciaRotina[]>();
  for (const o of plano) faltam.set(chave(o), [...(faltam.get(chave(o)) ?? []), o]);
  const apagar: string[] = [];
  for (const e of existentes) {
    const iguais = faltam.get(chave(e));
    if (iguais && iguais.length > 0) iguais.pop();
    else apagar.push(e.id);
  }
  return { apagar, inserir: [...faltam.values()].flat().sort((a, b) => a.inicio - b.inicio) };
}
