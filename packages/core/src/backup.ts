/**
 * Backup criptografado (#39). Formato descrito em docs/backup.md.
 *
 * O arquivo é um JSON com um cabeçalho em claro (formato, versão, parâmetros da chave e da
 * cifra) e os dados cifrados com AES-256-GCM. A chave vem da senha pelo PBKDF2-SHA256. O
 * cabeçalho entra como dado autenticado: mexer nele também faz a abertura falhar.
 *
 * Usa só a Web Crypto (`crypto.subtle`), que existe no WebView do Android e no Node.
 */

export const FORMATO_BACKUP = 'my-board-backup';
export const VERSAO_BACKUP = 1;
/** Recomendação da OWASP (2023) para PBKDF2-HMAC-SHA256. */
export const ITERACOES_PBKDF2 = 600_000;
/** Limites aceitos ao abrir: abaixo é fraco demais; acima, um arquivo travaria o celular. */
export const MIN_ITERACOES = 100_000;
export const MAX_ITERACOES = 10_000_000;
export const MIN_SENHA = 8;

export type ValorBackup = string | number | null;
export type LinhaBackup = Readonly<Record<string, ValorBackup>>;

/** O que vai dentro do arquivo, depois de aberto: as tabelas do banco, linha a linha. */
export interface ConteudoBackup {
  readonly app: 'my-board';
  /** `PRAGMA user_version` do banco que gerou o backup. */
  readonly esquema: number;
  /** Instante ISO 8601 (UTC). */
  readonly exportadoEm: string;
  readonly tabelas: Readonly<Record<string, readonly LinhaBackup[]>>;
  /**
   * Um bloco por subprojeto ligado (#18), cada um com o esquema do próprio banco. Ausente nos
   * backups de antes dos subprojetos e quando nenhum está ligado.
   */
  readonly subprojetos?: Readonly<Record<string, BlocoBackup>>;
}

/** As tabelas de um banco, linha a linha, com a versão dele. */
export interface BlocoBackup {
  readonly esquema: number;
  readonly tabelas: Readonly<Record<string, readonly LinhaBackup[]>>;
}

export type MotivoErroBackup = 'formato' | 'versao' | 'senha';

export class ErroBackup extends Error {
  readonly motivo: MotivoErroBackup;
  constructor(motivo: MotivoErroBackup, mensagem: string) {
    super(mensagem);
    this.motivo = motivo;
  }
}

const NAO_E_BACKUP = 'Este arquivo não é um backup do My Board.';

export function validarSenha(senha: string): string | null {
  if (senha.length < MIN_SENHA) return `A senha precisa de pelo menos ${MIN_SENHA} caracteres.`;
  return null;
}

// ---- base64 ----

function paraBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function deBase64(texto: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof texto !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(texto)) return null;
  try {
    const s = atob(texto);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

// ---- cabeçalho e chave ----

interface Cabecalho {
  readonly formato: typeof FORMATO_BACKUP;
  readonly versao: number;
  readonly kdf: { readonly nome: 'PBKDF2-SHA256'; readonly iteracoes: number; readonly sal: string };
  readonly cifra: { readonly nome: 'AES-256-GCM'; readonly iv: string };
}

/** Sempre na mesma ordem de chaves: é o que entra como dado autenticado. */
function cabecalhoCanonico(c: Cabecalho): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    JSON.stringify({
      formato: c.formato,
      versao: c.versao,
      kdf: { nome: c.kdf.nome, iteracoes: c.kdf.iteracoes, sal: c.kdf.sal },
      cifra: { nome: c.cifra.nome, iv: c.cifra.iv },
    }),
  );
}

async function derivarChave(senha: string, sal: Uint8Array<ArrayBuffer>, iteracoes: number): Promise<CryptoKey> {
  // NFC: a mesma senha digitada em teclados diferentes vira os mesmos bytes.
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// ---- conteúdo ----

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Confere a forma do conteúdo aberto (os valores, quem confere é o banco ao restaurar). */
export function validarConteudo(x: unknown): ConteudoBackup {
  if (!ehObjeto(x) || x.app !== 'my-board' || !Number.isInteger(x.esquema) || typeof x.exportadoEm !== 'string') {
    throw new ErroBackup('formato', NAO_E_BACKUP);
  }
  validarTabelas(x.tabelas);
  if (x.subprojetos !== undefined) {
    if (!ehObjeto(x.subprojetos)) throw new ErroBackup('formato', NAO_E_BACKUP);
    for (const bloco of Object.values(x.subprojetos)) {
      if (!ehObjeto(bloco) || !Number.isInteger(bloco.esquema)) throw new ErroBackup('formato', NAO_E_BACKUP);
      validarTabelas(bloco.tabelas);
    }
  }
  return x as unknown as ConteudoBackup;
}

function validarTabelas(tabelas: unknown): void {
  if (!ehObjeto(tabelas)) throw new ErroBackup('formato', NAO_E_BACKUP);
  for (const linhas of Object.values(tabelas)) {
    if (!Array.isArray(linhas)) throw new ErroBackup('formato', NAO_E_BACKUP);
    for (const linha of linhas) {
      if (!ehObjeto(linha)) throw new ErroBackup('formato', NAO_E_BACKUP);
      for (const v of Object.values(linha)) {
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw new ErroBackup('formato', NAO_E_BACKUP);
      }
    }
  }
}

// ---- cifrar e abrir ----

export interface OpcoesCifrar {
  readonly iteracoes?: number;
}

/** O arquivo de backup, pronto para gravar (texto JSON). */
export async function cifrarBackup(conteudo: ConteudoBackup, senha: string, opcoes: OpcoesCifrar = {}): Promise<string> {
  const erro = validarSenha(senha);
  if (erro) throw new Error(erro);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iteracoes = opcoes.iteracoes ?? ITERACOES_PBKDF2;
  const cabecalho: Cabecalho = {
    formato: FORMATO_BACKUP,
    versao: VERSAO_BACKUP,
    kdf: { nome: 'PBKDF2-SHA256', iteracoes, sal: paraBase64(sal) },
    cifra: { nome: 'AES-256-GCM', iv: paraBase64(iv) },
  };
  const chave = await derivarChave(senha, sal, iteracoes);
  const claro = new TextEncoder().encode(JSON.stringify(conteudo));
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: cabecalhoCanonico(cabecalho) }, chave, claro),
  );
  return `${JSON.stringify({ ...cabecalho, dados: paraBase64(cifrado) }, null, 1)}\n`;
}

/**
 * Abre um arquivo de backup. Erros com motivo: "formato" (não é backup, ou está estragado
 * fora da parte cifrada), "versao" (feito por um app mais novo) ou "senha" (senha errada ou
 * dados cifrados corrompidos: o AES-GCM não distingue os dois).
 */
export async function abrirBackup(texto: string, senha: string): Promise<ConteudoBackup> {
  let arquivo: unknown;
  try {
    arquivo = JSON.parse(texto);
  } catch {
    throw new ErroBackup('formato', NAO_E_BACKUP);
  }
  if (!ehObjeto(arquivo) || arquivo.formato !== FORMATO_BACKUP) throw new ErroBackup('formato', NAO_E_BACKUP);
  if (!Number.isInteger(arquivo.versao) || (arquivo.versao as number) < 1) throw new ErroBackup('formato', NAO_E_BACKUP);
  if ((arquivo.versao as number) > VERSAO_BACKUP) {
    throw new ErroBackup('versao', 'Este backup foi feito por uma versão mais nova do My Board. Atualize o app para abrir.');
  }
  const { kdf, cifra } = arquivo;
  if (!ehObjeto(kdf) || !ehObjeto(cifra) || kdf.nome !== 'PBKDF2-SHA256' || cifra.nome !== 'AES-256-GCM') {
    throw new ErroBackup('formato', NAO_E_BACKUP);
  }
  const iteracoes = kdf.iteracoes;
  const sal = deBase64(kdf.sal);
  const iv = deBase64(cifra.iv);
  const dados = deBase64(arquivo.dados);
  if (
    typeof iteracoes !== 'number' ||
    !Number.isInteger(iteracoes) ||
    iteracoes < MIN_ITERACOES ||
    iteracoes > MAX_ITERACOES ||
    !sal ||
    sal.length < 16 ||
    !iv ||
    iv.length !== 12 ||
    !dados ||
    dados.length < 16
  ) {
    throw new ErroBackup('formato', NAO_E_BACKUP);
  }
  const cabecalho: Cabecalho = {
    formato: FORMATO_BACKUP,
    versao: arquivo.versao as number,
    kdf: { nome: 'PBKDF2-SHA256', iteracoes, sal: kdf.sal as string },
    cifra: { nome: 'AES-256-GCM', iv: cifra.iv as string },
  };
  const chave = await derivarChave(senha, sal, iteracoes);
  let claro: ArrayBuffer;
  try {
    claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: cabecalhoCanonico(cabecalho) }, chave, dados);
  } catch {
    throw new ErroBackup('senha', 'Senha errada ou arquivo corrompido.');
  }
  let conteudo: unknown;
  try {
    conteudo = JSON.parse(new TextDecoder().decode(claro));
  } catch {
    throw new ErroBackup('formato', NAO_E_BACKUP);
  }
  return validarConteudo(conteudo);
}

/** Para a confirmação antes de restaurar. */
export function resumirBackup(c: ConteudoBackup): { tarefas: number; ideias: number; exportadoEm: string } {
  const tarefas = (c.tabelas.tarefas ?? []).filter((t) => t.estado === 'aberta').length;
  return { tarefas, ideias: (c.tabelas.ideias ?? []).length, exportadoEm: c.exportadoEm };
}

// ---- lembrete ----

/** Depois de quantos dias sem backup o app lembra. */
export const INTERVALO_LEMBRETE_BACKUP = 7;

export interface ConfigBackup {
  readonly lembrete: boolean;
  /** Dia ('AAAA-MM-DD') do último backup gerado. */
  readonly ultimo: string | null;
  /** Dia em que o app começou a contar (o primeiro uso), para o primeiro lembrete. */
  readonly desde: string | null;
}

export const BACKUP_PADRAO: ConfigBackup = { lembrete: true, ultimo: null, desde: null };

const dia = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);

export function lerConfigBackup(valor: unknown): ConfigBackup {
  const v = ehObjeto(valor) ? valor : {};
  return { lembrete: v.lembrete !== false, ultimo: dia(v.ultimo), desde: dia(v.desde) };
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

/**
 * Há quantos dias está sem backup, se já passou da hora de lembrar; senão `null`.
 * Sem nenhum backup, conta desde o primeiro uso. Sem dados no app, não há o que guardar.
 */
export function lembrarBackup(config: ConfigBackup, hoje: string, temDados: boolean): number | null {
  if (!config.lembrete || !temDados) return null;
  const referencia = config.ultimo ?? config.desde;
  if (!referencia) return null;
  const dias = diasEntre(referencia, hoje);
  return dias >= INTERVALO_LEMBRETE_BACKUP ? dias : null;
}
