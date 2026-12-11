import { listarMeses, type ResumoDoMes, resumoDoMes, type TotalDaCategoria } from '@my-board/finance';
import { useEffect, useState } from 'preact/hooks';
import type { Banco } from '../banco/banco.ts';
import { dinheiro, nomeDoMes, plural } from './comum.tsx';

/** Diferença para a média dos meses anteriores, quando dá para dizer algo útil. */
function comparacao(t: TotalDaCategoria, moeda: string): string | null {
  if (t.mediaAnterior === undefined) return null;
  if (t.mediaAnterior === 0) return t.total === 0 ? null : 'não teve nos meses anteriores';
  const diferenca = t.total - t.mediaAnterior;
  if (Math.abs(diferenca) < Math.abs(t.mediaAnterior) * 0.1) return `perto da média (${dinheiro(t.mediaAnterior, moeda)})`;
  return `${diferenca > 0 ? 'acima' : 'abaixo'} da média de ${dinheiro(t.mediaAnterior, moeda)}`;
}

function Linhas({
  totais,
  mes,
  moeda,
  movimentacao,
}: {
  totais: readonly TotalDaCategoria[];
  mes: string;
  moeda: string;
  movimentacao?: boolean;
}) {
  return (
    <ul class="lista-financas">
      {totais.map((t) => {
        const nota = movimentacao ? `saiu ${dinheiro(t.saidas, moeda)} · entrou ${dinheiro(t.entradas, moeda)}` : comparacao(t, moeda);
        return (
          <li key={t.categoriaId} class="lancamento">
            <p class="cabeca">
              <a class="descricao" href={`#financas/lancamentos/${mes}/${t.categoriaId}`}>
                {t.nome}
              </a>
              <span class="valor">{dinheiro(movimentacao ? t.saidas + t.entradas : t.total, moeda)}</span>
            </p>
            <p class="dica">
              {plural(t.quantidade, 'lançamento', 'lançamentos')}
              {nota ? ` · ${nota}` : ''}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Resumo de um mês de competência: quanto entrou e saiu, por categoria, e quais contas faltam. */
export function Mes({ banco, mesInicial }: { banco: Banco; mesInicial?: string | undefined }) {
  const [meses, setMeses] = useState<string[] | null>(null);
  const [mes, setMes] = useState(mesInicial ?? '');
  const [resumo, setResumo] = useState<ResumoDoMes | null>(null);

  useEffect(() => {
    void listarMeses(banco).then((m) => {
      setMeses(m);
      if (!mesInicial || !m.includes(mesInicial)) setMes(m[0] ?? '');
    });
  }, [banco]);

  useEffect(() => {
    if (!mes) return;
    void resumoDoMes(banco, mes).then(setResumo);
  }, [banco, mes]);

  if (meses === null) return <p class="dica">Carregando…</p>;
  if (meses.length === 0) return <p class="vazio">Nenhum lançamento ainda. Importe um extrato no Início.</p>;
  if (!resumo) return <p class="dica">Carregando…</p>;
  const { moeda } = resumo;
  const faltando = resumo.cobertura.filter((c) => c.quantidade === 0);
  const { semCategoria } = resumo;

  return (
    <section aria-label="Resumo do mês">
      <div class="filtros">
        <select aria-label="Mês do resumo" value={mes} onChange={(e) => setMes(e.currentTarget.value)}>
          {meses.map((m) => (
            <option key={m} value={m}>
              {nomeDoMes(m)}
            </option>
          ))}
        </select>
      </div>
      <dl class="resumo">
        <dt>Receitas</dt>
        <dd>{dinheiro(resumo.receitas, moeda)}</dd>
        <dt>Despesas</dt>
        <dd>{dinheiro(resumo.despesas, moeda)}</dd>
        <dt>Saldo</dt>
        <dd class={resumo.saldo < 0 ? 'negativo' : ''}>{dinheiro(resumo.saldo, moeda)}</dd>
      </dl>
      <p class="dica">
        No cartão, o mês é o do vencimento da fatura. Estornos descontam da categoria.
        {resumo.mesesAnteriores.length > 0 &&
          ` A média é a de ${plural(resumo.mesesAnteriores.length, 'mês anterior', 'meses anteriores')}.`}
      </p>

      {faltando.length > 0 && (
        <p class="aviso-financas">Sem lançamentos neste mês: {faltando.map((c) => c.nome).join(', ')}. Falta importar o extrato?</p>
      )}

      {resumo.categoriasDeDespesa.length > 0 && (
        <>
          <h2>Despesas</h2>
          <Linhas totais={resumo.categoriasDeDespesa} mes={mes} moeda={moeda} />
        </>
      )}
      {resumo.categoriasDeReceita.length > 0 && (
        <>
          <h2>Receitas</h2>
          <Linhas totais={resumo.categoriasDeReceita} mes={mes} moeda={moeda} />
        </>
      )}
      {(semCategoria.quantasSaidas > 0 || semCategoria.quantasEntradas > 0) && (
        <>
          <h2>Sem categoria</h2>
          <p>
            <a href={`#financas/lancamentos/${mes}/sem`}>
              {semCategoria.quantasSaidas > 0 &&
                `${dinheiro(semCategoria.saidas, moeda)} em ${plural(semCategoria.quantasSaidas, 'saída', 'saídas')}`}
              {semCategoria.quantasSaidas > 0 && semCategoria.quantasEntradas > 0 && ' e '}
              {semCategoria.quantasEntradas > 0 &&
                `${dinheiro(semCategoria.entradas, moeda)} em ${plural(semCategoria.quantasEntradas, 'entrada', 'entradas')}`}
            </a>
          </p>
          <p class="dica">Já entram nas despesas e receitas. Revise para saber onde.</p>
        </>
      )}
      {resumo.movimentacoes.length > 0 && (
        <>
          <h2>Movimentações</h2>
          <p class="dica">Fatura, transferências e investimentos: não contam como gasto nem como receita.</p>
          <Linhas totais={resumo.movimentacoes} mes={mes} moeda={moeda} movimentacao />
        </>
      )}
    </section>
  );
}
