import {
  contarDadosDoFinance,
  ErroConferencia,
  lerExportacaoDoJatoba,
  MAX_BYTES_JATOBA,
  type MesConferido,
  type ResultadoDoJatoba,
  type TotaisDoMes,
  trazerDoJatoba,
} from '@my-board/finance';
import { useState } from 'preact/hooks';
import type { Banco } from '../banco/banco.ts';
import { dinheiro, mensagemDe, nomeDoMes, plural } from './comum.tsx';

const totais = (t: TotaisDoMes, moeda: string) =>
  `receitas ${dinheiro(t.receitas, moeda)}, despesas ${dinheiro(t.despesas, moeda)}, ${plural(t.lancamentos, 'lançamento', 'lançamentos')}`;

function Conferencia({ meses }: { meses: readonly MesConferido[] }) {
  return (
    <ul class="lista-financas conferencia" aria-label="Conferência dos meses">
      {meses.map((m) => (
        <li key={`${m.mes}|${m.moeda}`} class={m.bate ? 'lancamento' : 'lancamento diferente'}>
          <p class="cabeca">
            <span class="descricao">
              {nomeDoMes(m.mes)}
              {m.moeda === 'BRL' ? '' : ` (${m.moeda})`}
            </span>
            <span>{m.bate ? '✓ bate' : '✗ diferente'}</span>
          </p>
          {m.bate ? (
            <p class="dica">{totais(m.aqui, m.moeda)}</p>
          ) : (
            <>
              <p class="dica">No Jatobá: {totais(m.jatoba, m.moeda)}</p>
              <p class="dica">Aqui: {totais(m.aqui, m.moeda)}</p>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Ajustes → Trazer do Jatobá: troca os dados do finance pelos da exportação e confere mês a mês. */
export function TrazerDoJatoba({ banco, recarregar }: { banco: Banco; recarregar: () => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDoJatoba | null>(null);
  const [erro, setErro] = useState<{ mensagem: string; meses?: readonly MesConferido[] } | null>(null);

  async function trazer(arquivo: File | undefined) {
    if (!arquivo) return;
    setResultado(null);
    setErro(null);
    setOcupado(true);
    try {
      if (arquivo.size > MAX_BYTES_JATOBA) {
        setErro({ mensagem: 'O arquivo passa de 50 MB. Confira se é a exportação do Jatobá.' });
        return;
      }
      const exportacao = lerExportacaoDoJatoba(await arquivo.text());
      const atuais = await contarDadosDoFinance(banco);
      if (atuais.lancamentos > 0 || atuais.metas > 0) {
        const aqui = [plural(atuais.lancamentos, 'lançamento', 'lançamentos'), plural(atuais.metas, 'meta', 'metas')].join(' e ');
        if (!confirm(`Finanças já tem ${aqui}. Trazer do Jatobá troca tudo isso pelos dados do arquivo. Continuar?`)) return;
      }
      setResultado(await trazerDoJatoba(banco, exportacao));
    } catch (e) {
      console.error('Trazer do Jatobá falhou', e);
      setErro({
        mensagem: mensagemDe(e, 'Não foi possível trazer os dados. Nada foi gravado.'),
        ...(e instanceof ErroConferencia ? { meses: e.meses } : {}),
      });
    } finally {
      setOcupado(false);
      await recarregar();
    }
  }

  return (
    <section aria-label="Trazer do Jatobá">
      <h2>Trazer do Jatobá</h2>
      <p class="dica">
        Escolha o arquivo gerado pelo exportar-jatoba.sql no computador do Jatobá. Ele troca tudo o que está em Finanças pelos dados de lá e
        confere os totais de cada mês. Se algum mês não bater, nada é gravado.
      </p>
      <label class={ocupado ? 'secundario arquivo ocupado' : 'secundario arquivo'}>
        {ocupado ? 'Trazendo…' : 'Escolher arquivo do Jatobá'}
        <input
          type="file"
          class="oculto"
          accept=".json,application/json,text/plain,application/octet-stream"
          disabled={ocupado}
          onChange={(e) => {
            const input = e.currentTarget;
            void trazer(input.files?.[0]).then(() => {
              input.value = '';
            });
          }}
        />
      </label>
      {erro && (
        <p class="erro" role="alert">
          {erro.mensagem}
        </p>
      )}
      {erro?.meses && <Conferencia meses={erro.meses} />}
      {resultado && (
        <>
          <p class="aviso-captura" role="status">
            Dados do Jatobá trazidos: {plural(resultado.lancamentos, 'lançamento', 'lançamentos')},{' '}
            {plural(resultado.contas, 'conta', 'contas')}, {plural(resultado.metas, 'meta', 'metas')} e{' '}
            {plural(resultado.regras, 'regra sua', 'regras suas')}. Todos os meses bateram.
          </p>
          <Conferencia meses={resultado.meses} />
        </>
      )}
    </section>
  );
}
