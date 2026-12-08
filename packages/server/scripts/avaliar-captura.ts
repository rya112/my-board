/**
 * Avaliação manual da captura com IA: manda exemplos reais à API e compara com o esperado.
 * Chamadas pagas (frações de centavo cada); não roda no CI. Uso:
 *
 *   ANTHROPIC_API_KEY=sk-ant-... npm run avaliar:captura -w @my-board/server
 *
 * MYBOARD_IA_MODELO troca o modelo, para comparar.
 */
import type { Proposta } from '@my-board/core';
import { criarInterpretadorClaude, FalhaIa, MODELO_PADRAO } from '../src/captura/interpretador.ts';

// Terça-feira, 8/12/2026: as datas esperadas partem daqui.
const CONTEXTO = { hoje: '2026-12-08', diaDaSemana: 'terça-feira', fuso: 'America/Sao_Paulo' };

type Esperado = Partial<Omit<Proposta, 'titulo'>> & { titulo?: RegExp };

const CASOS: [string, Esperado][] = [
  ['pagar IPVA sexta', { tipo: 'tarefa', titulo: /ipva/i, data: '2026-12-11', esforco: 'P', recorrencia: null }],
  ['dentista amanhã às 14h', { tipo: 'evento', titulo: /dentista/i, data: '2026-12-09', hora: '14:00' }],
  ['ideia: vídeo sobre RAG em Java', { tipo: 'ideia', titulo: /RAG/, data: null }],
  ['estudar spring ai toda segunda', { tipo: 'tarefa', data: '2026-12-14', recorrencia: { tipo: 'semanal', dias: ['seg'] } }],
  ['ligar pro contador dia 15', { tipo: 'tarefa', titulo: /contador/i, data: '2026-12-15', esforco: 'P' }],
  ['comprar ração do cachorro', { tipo: 'tarefa', titulo: /ração/i, data: null, hora: null }],
  ['revisar o roteiro do conteúdo 3 até sábado', { tipo: 'tarefa', data: '2026-12-12' }],
  ['pagar aluguel todo dia 5', { tipo: 'tarefa', data: '2027-01-05', recorrencia: { tipo: 'mensal', dia: 5 } }],
  ['reunião com a Ana quinta 10h', { tipo: 'evento', data: '2026-12-10', hora: '10:00' }],
  ['academia de segunda a sexta 7h', { recorrencia: { tipo: 'dias_uteis' }, hora: '07:00' }],
];

function diferencas(obtida: Proposta, esperado: Esperado): string[] {
  const erros: string[] = [];
  for (const [campo, valor] of Object.entries(esperado)) {
    const atual = obtida[campo as keyof Proposta];
    const ok = valor instanceof RegExp ? valor.test(String(atual)) : JSON.stringify(atual) === JSON.stringify(valor);
    if (!ok) erros.push(`${campo}: esperado ${valor instanceof RegExp ? valor : JSON.stringify(valor)}, veio ${JSON.stringify(atual)}`);
  }
  return erros;
}

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('Defina ANTHROPIC_API_KEY.');
  process.exit(1);
}
const modelo = process.env.MYBOARD_IA_MODELO || MODELO_PADRAO;
const ia = criarInterpretadorClaude({ apiKey, modelo });

let acertos = 0;
for (const [texto, esperado] of CASOS) {
  try {
    const proposta = await ia.interpretar(texto, CONTEXTO);
    const erros = diferencas(proposta, esperado);
    if (erros.length === 0) acertos++;
    console.log(`${erros.length === 0 ? '✓' : '✗'} ${texto}\n    ${JSON.stringify(proposta)}`);
    for (const e of erros) console.log(`    ↳ ${e}`);
  } catch (erro) {
    console.log(`✗ ${texto}\n    ${erro instanceof FalhaIa ? `falha: ${erro.motivo} (${erro.message})` : String(erro)}`);
  }
}
console.log(`\n${modelo}: ${acertos}/${CASOS.length} certos`);
process.exit(acertos === CASOS.length ? 0 : 1);
