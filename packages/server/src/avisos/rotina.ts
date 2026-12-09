import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dataValida, horaValida } from '@my-board/core';
import { parse } from 'yaml';
import { z } from 'zod';

/** config/rotina.yaml na raiz do repositório (no contêiner, /app/config/rotina.yaml). */
export const CAMINHO_ROTINA_PADRAO = fileURLToPath(new URL('../../../../config/rotina.yaml', import.meta.url));

export interface Ferias {
  readonly de: string;
  readonly ate: string;
}

export interface ConfigAvisos {
  /** "HH:MM" ou `null` (desligado). */
  readonly resumoManha: string | null;
  readonly checkinNoite: string | null;
  readonly ferias: readonly Ferias[];
}

export const AVISOS_PADRAO: ConfigAvisos = { resumoManha: '07:00', checkinNoite: '21:30', ferias: [] };

const Hora = z.string().refine(horaValida, 'use "HH:MM" (24 h), entre aspas');
const Aviso = z.union([Hora, z.literal(false)], { error: 'use "HH:MM" (24 h), entre aspas, ou false para desligar' });
const Dia = z.string().refine(dataValida, 'use AAAA-MM-DD');

// Só o que os avisos usam é validado aqui; blocos e gamificação têm as próprias issues (#12, #14).
const Rotina = z.looseObject({
  avisos: z
    .strictObject({
      resumo_manha: Aviso.default(AVISOS_PADRAO.resumoManha ?? false),
      checkin_noite: Aviso.default(AVISOS_PADRAO.checkinNoite ?? false),
    })
    .default({ resumo_manha: AVISOS_PADRAO.resumoManha ?? false, checkin_noite: AVISOS_PADRAO.checkinNoite ?? false }),
  ferias: z
    .array(z.strictObject({ de: Dia, ate: Dia }).refine((f) => f.de <= f.ate, '"de" depois de "ate"'))
    .nullable()
    .default([]),
});

/** Interpreta o texto do rotina.yaml. Lança erro com a lista do que está errado. */
export function interpretarRotina(texto: string): ConfigAvisos {
  let bruto: unknown;
  try {
    bruto = parse(texto) ?? {};
  } catch (erro) {
    throw new Error(`rotina.yaml não é um YAML válido: ${erro instanceof Error ? erro.message : erro}`);
  }
  // Mensagens do zod em português só aqui, sem mudar a configuração global.
  const r = Rotina.safeParse(bruto, { error: z.locales.pt().localeError });
  if (!r.success) throw new Error(`rotina.yaml inválido:\n${z.prettifyError(r.error)}`);
  return {
    resumoManha: r.data.avisos.resumo_manha || null,
    checkinNoite: r.data.avisos.checkin_noite || null,
    ferias: r.data.ferias ?? [],
  };
}

/** Lê o arquivo; sem arquivo, valem os padrões (07:00 e 21:30, sem férias). */
export async function lerRotina(caminho: string): Promise<{ avisos: ConfigAvisos; doArquivo: boolean }> {
  let texto: string;
  try {
    texto = await readFile(caminho, 'utf8');
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return { avisos: AVISOS_PADRAO, doArquivo: false };
    throw erro;
  }
  return { avisos: interpretarRotina(texto), doArquivo: true };
}

export function emFerias(dia: string, ferias: readonly Ferias[]): boolean {
  return ferias.some((f) => f.de <= dia && dia <= f.ate);
}
