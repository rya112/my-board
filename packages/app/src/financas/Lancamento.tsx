import {
  type Categoria,
  type DetalheDoLancamento,
  definirCategoria,
  lerLancamento,
  listarCategorias,
  normalizarTexto,
  type OrigemCategoria,
  reabrirRevisao,
} from '@my-board/finance';
import { useEffect, useState } from 'preact/hooks';
import type { Banco } from '../banco/banco.ts';
import { dataBr, dinheiro, nomeDoMes, Retorno, SeletorDeCategoria, useAcao, Valor } from './comum.tsx';

const ORIGEM: Record<OrigemCategoria, string> = {
  manual: 'escolhida por você',
  regra: 'pela regra',
  banco: 'pela categoria do banco',
  estorno: 'igual à compra estornada',
  ia: 'sugerida pela IA no Jatobá',
};

/** Um lançamento com tudo o que se sabe dele: trocar a categoria ou voltar para a revisão. */
export function Lancamento({ banco, id }: { banco: Banco; id: number }) {
  const [l, setL] = useState<DetalheDoLancamento | null | undefined>(undefined);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [escolha, setEscolha] = useState<number | null>(null);
  const [usarSempre, setUsarSempre] = useState(false);
  const [padrao, setPadrao] = useState('');

  async function carregar() {
    const [detalhe, c] = await Promise.all([lerLancamento(banco, id), listarCategorias(banco)]);
    setL(detalhe ?? null);
    setCategorias(c);
    setEscolha(detalhe?.categoriaId ?? null);
    setPadrao(normalizarTexto(detalhe?.descricaoLimpa ?? detalhe?.descricao ?? ''));
    setUsarSempre(false);
  }
  const acao = useAcao(carregar);

  useEffect(() => {
    void carregar();
  }, [banco, id]);

  const voltar = (
    <button type="button" class="link voltar-lista" onClick={() => history.back()}>
      ← Voltar
    </button>
  );
  if (l === undefined) return <p class="dica">Carregando…</p>;
  if (l === null) {
    return (
      <>
        {voltar}
        <p class="vazio">Lançamento não encontrado.</p>
      </>
    );
  }

  const campos: [string, string][] = [
    ['Data', dataBr(l.data)],
    ['Mês', `${nomeDoMes(l.mes)}${l.porFatura ? ' (vencimento da fatura)' : ''}`],
    ['Conta', l.conta],
    ...(l.finalCartao ? ([['Cartão', `final ${l.finalCartao}`]] as [string, string][]) : []),
    ...(l.parcela ? ([['Parcela', l.parcela]] as [string, string][]) : []),
    ...(l.estrangeiro
      ? ([
          [
            'Valor original',
            `${dinheiro(l.estrangeiro.valor, l.estrangeiro.moeda)}${l.estrangeiro.cotacao ? ` (cotação ${l.estrangeiro.cotacao})` : ''}`,
          ],
        ] as [string, string][])
      : []),
    ...(l.categoriaDoBanco ? ([['Categoria do banco', l.categoriaDoBanco]] as [string, string][]) : []),
    ['Texto no extrato', l.descricao],
    ['Arquivo', `${l.arquivo}, importado em ${dataBr(l.importadoEm)}`],
    ...(l.meta ? ([['Meta', l.meta]] as [string, string][]) : []),
  ];
  const origem = l.origemCategoria ? ORIGEM[l.origemCategoria] : null;

  return (
    <section aria-label="Lançamento">
      {voltar}
      <p class="cabeca-lancamento">
        <strong>{l.descricaoLimpa ?? l.descricao}</strong>
        <Valor centavos={l.valor} moeda={l.moeda} />
      </p>
      {l.duplicadoDe !== null && <p class="aviso-financas">Cópia descartada de outro lançamento: fica fora das listas e das somas.</p>}
      {l.suspeitoDe !== null && (
        <p class="aviso-financas">
          Possível duplicado de outro lançamento. Decida em <a href="#financas/revisar">Revisar</a>.
        </p>
      )}
      <dl class="detalhes">{campos.flatMap(([k, v]) => [<dt key={`${k}-t`}>{k}</dt>, <dd key={`${k}-d`}>{v}</dd>])}</dl>

      <h2>Categoria</h2>
      <p class="dica">
        {l.categoria
          ? `${l.categoria}, ${origem ?? ''}${l.padraoDaRegra ? ` “${l.padraoDaRegra}”` : ''}. ${l.revisado ? 'Revisado.' : 'Ainda não revisado.'}`
          : 'Sem categoria.'}
      </p>
      {l.duplicadoDe === null && (
        <form
          class="formulario-financas"
          onSubmit={(e) => {
            e.preventDefault();
            if (escolha === null) return;
            void acao.agir(async () => {
              const r = await definirCategoria(banco, l.id, escolha, usarSempre ? { padraoDaRegra: padrao } : {});
              return r.regraCriada ? `Salvo, e a regra mudou a sugestão de mais ${r.outrosMudaram}.` : 'Salvo.';
            });
          }}
        >
          <SeletorDeCategoria categorias={categorias} valor={escolha} mudar={setEscolha} rotulo="Categoria do lançamento" />
          <label class="usar-sempre">
            <input type="checkbox" checked={usarSempre} onChange={(e) => setUsarSempre(e.currentTarget.checked)} />
            Usar sempre que a descrição contiver
          </label>
          {usarSempre && <input type="text" aria-label="Texto da regra" value={padrao} onInput={(e) => setPadrao(e.currentTarget.value)} />}
          <div class="botoes">
            {l.revisado && (
              <button
                type="button"
                class="secundario"
                disabled={acao.ocupado}
                onClick={() =>
                  void acao.agir(async () => {
                    await reabrirRevisao(banco, l.id);
                    return 'De volta para a revisão, com a sugestão automática.';
                  })
                }
              >
                Voltar para revisão
              </button>
            )}
            <button type="submit" class="principal" disabled={acao.ocupado || escolha === null}>
              Salvar categoria
            </button>
          </div>
        </form>
      )}
      <Retorno mensagem={acao.mensagem} erro={acao.erro} />
    </section>
  );
}
