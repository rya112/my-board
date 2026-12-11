import type { BancoDoSubprojeto, CardDoHoje, ModuloSubprojeto, Saude, Subprojeto, TarefaSugerida } from '@my-board/core';
import { listarParaRevisar } from './categorias.ts';
import { formatarDinheiro } from './dinheiro.ts';
import { contarSuspeitos } from './duplicados.ts';
import { listarMeses, resumoDoMes, somarMeses } from './mes.ts';
import { listarMetas } from './metas.ts';
import { MIGRACOES } from './migracoes.ts';

/** A rota da aba no app. */
export const ROTA_FINANCE = '#financas';

/**
 * As tabelas do backup, na ordem de inserção: quem tem chave estrangeira vem depois. Os
 * lançamentos apontam uns para os outros (duplicado, suspeito, estorno); o app restaura com as
 * chaves estrangeiras conferidas só no fim da transação.
 */
export const TABELAS_FINANCE = [
  'contas',
  'importacoes',
  'categorias',
  'regras',
  'lancamentos',
  'metas',
  'movimentos_meta',
  'assinaturas_ignoradas',
] as const;

/** A partir deste dia do mês, sugere fechar o mês anterior. */
const DIA_DE_FECHAR = 3;
/** Até este dia, o prazo da tarefa "Fechar o mês". */
const PRAZO_DE_FECHAR = 10;
/** Sem importar há mais que isso, a saúde pede atenção. */
const DIAS_SEM_IMPORTAR = 45;

const nomeDoMes = (mes: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${mes.slice(0, 7)}-01T00:00:00Z`));
const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

async function ultimaImportacao(banco: BancoDoSubprojeto): Promise<{ id: number; dia: string } | undefined> {
  const [linha] = await banco.consultar<{ id: number; criada_em: string }>(
    'select id, criada_em from importacoes order by id desc limit 1',
  );
  return linha ? { id: Number(linha.id), dia: linha.criada_em.slice(0, 10) } : undefined;
}

export function criarFinance(banco: BancoDoSubprojeto): Subprojeto {
  return {
    async cards(hoje) {
      const cards: CardDoHoje[] = [];
      const [revisao, suspeitos] = await Promise.all([listarParaRevisar(banco, { limite: 1 }), contarSuspeitos(banco)]);
      if (revisao.total > 0 || suspeitos > 0) {
        const linhas = [];
        if (revisao.total > 0) {
          linhas.push(
            `${plural(revisao.total, 'lançamento', 'lançamentos')} esperando categoria, ${revisao.comSugestao.toLocaleString('pt-BR')} com sugestão.`,
          );
        }
        if (suspeitos > 0) linhas.push(`${plural(suspeitos, 'possível duplicado', 'possíveis duplicados')} para conferir.`);
        cards.push({ id: 'revisar', titulo: 'Para revisar', linhas, rota: `${ROTA_FINANCE}/revisar` });
      }

      const [mes] = await listarMeses(banco);
      if (mes) {
        const r = await resumoDoMes(banco, mes);
        cards.push({
          id: 'mes',
          titulo: `Finanças de ${nomeDoMes(mes)}`,
          linhas: [
            `Despesas: ${formatarDinheiro(r.despesas, r.moeda)}`,
            `Receitas: ${formatarDinheiro(r.receitas, r.moeda)}`,
            `Saldo: ${formatarDinheiro(r.saldo, r.moeda)}`,
          ],
          rota: ROTA_FINANCE,
        });
      }

      const metas = (await listarMetas(banco, hoje)).filter((m) => m.situacao !== 'atingida').slice(0, 2);
      if (metas.length > 0) {
        cards.push({
          id: 'metas',
          titulo: 'Metas',
          linhas: metas.map((m) =>
            m.porMesNecessario !== undefined
              ? `${m.nome}: ${m.porcento}% · ${formatarDinheiro(m.porMesNecessario)} por mês`
              : `${m.nome}: ${m.porcento}% · faltam ${formatarDinheiro(m.falta)}`,
          ),
          rota: ROTA_FINANCE,
        });
      }
      return cards;
    },

    async tarefasSugeridas(hoje) {
      const sugestoes: TarefaSugerida[] = [];
      const ultima = await ultimaImportacao(banco);
      // Uma por importação: depois de criar ou dispensar, só volta com um extrato novo.
      const { total } = await listarParaRevisar(banco, { limite: 1 });
      if (ultima && total > 0) {
        sugestoes.push({
          id: `revisar:${ultima.id}`,
          titulo: `Revisar ${plural(total, 'lançamento', 'lançamentos')}`,
          esforco: 'P',
          prazo: null,
        });
      }
      const diaDoMes = Number(hoje.slice(8, 10));
      if (diaDoMes >= DIA_DE_FECHAR) {
        const anterior = somarMeses(hoje, -1);
        sugestoes.push({
          id: `fechar-mes:${anterior.slice(0, 7)}`,
          titulo: `Fechar ${nomeDoMes(anterior)}: importar os extratos e revisar`,
          esforco: 'M',
          // Vista depois do dia 10, não nasce atrasada: fica sem prazo.
          prazo: diaDoMes <= PRAZO_DE_FECHAR ? `${hoje.slice(0, 7)}-${String(PRAZO_DE_FECHAR).padStart(2, '0')}` : null,
        });
      }
      return sugestoes;
    },

    tarefasEmSegundoPlano: [],

    async saude(): Promise<Saude> {
      const ultima = await ultimaImportacao(banco);
      if (!ultima) return { estado: 'atencao', mensagem: 'Nenhum extrato importado ainda.' };
      const dias = Math.round((Date.now() - Date.parse(`${ultima.dia}T00:00:00Z`)) / 86_400_000);
      return {
        estado: dias > DIAS_SEM_IMPORTAR ? 'atencao' : 'ok',
        mensagem: `Último extrato importado em ${diaMes(ultima.dia)}/${ultima.dia.slice(0, 4)}.`,
      };
    },
  };
}

export const MODULO_FINANCE: ModuloSubprojeto = {
  descricao: {
    id: 'finance',
    nome: 'Finanças',
    resumo: 'Extratos do banco, categorias, metas e assinaturas (ex-Jatobá). Nada sai do celular.',
  },
  migracoes: MIGRACOES,
  tabelasBackup: TABELAS_FINANCE,
  criar: criarFinance,
};
