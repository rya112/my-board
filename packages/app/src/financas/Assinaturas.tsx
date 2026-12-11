import {
  type Assinatura,
  desfazerIgnorarAssinatura,
  ignorarAssinatura,
  type ListaDeAssinaturas,
  listarAssinaturas,
} from '@my-board/finance';
import { useEffect, useState } from 'preact/hooks';
import type { Banco } from '../banco/banco.ts';
import { dataBr, dinheiro, plural, Retorno, useAcao } from './comum.tsx';

function Item({ a, ocupado, ignorar }: { a: Assinatura; ocupado: boolean; ignorar: () => void }) {
  return (
    <li class="cartao-financas">
      <p class="cabeca">
        <span class="descricao">{a.nome}</span>
        <span class="valor">{dinheiro(a.ultimoValor)}</span>
      </p>
      <p class="dica">
        {[a.conta, a.categoria, plural(a.cobrancas, 'cobrança', 'cobranças'), `desde ${dataBr(a.primeiraData)}`]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {a.valorAnterior !== undefined && (
        <p class="aviso-financas">
          Reajuste: era {dinheiro(a.valorAnterior)}, passou a {dinheiro(a.ultimoValor)}.
        </p>
      )}
      <p class="dica">
        {a.ativa
          ? a.atrasada
            ? `A cobrança de ${dataBr(a.proximaData)} ainda não apareceu.`
            : `Próxima cobrança por volta de ${dataBr(a.proximaData)}.`
          : `Última cobrança em ${dataBr(a.ultimaData)}.`}
      </p>
      <div class="botoes">
        <button type="button" class="secundario" disabled={ocupado} onClick={ignorar}>
          Não é assinatura
        </button>
      </div>
    </li>
  );
}

/**
 * Assinaturas achadas nos lançamentos: mesmo estabelecimento, valor parecido, uma vez por mês.
 * Nada é cadastrado; "Não é assinatura" tira da lista.
 */
export function Assinaturas({ banco, dia }: { banco: Banco; dia: string }) {
  const [lista, setLista] = useState<ListaDeAssinaturas | null>(null);
  const carregar = async () => setLista(await listarAssinaturas(banco, dia));
  const acao = useAcao(carregar);

  useEffect(() => {
    void carregar();
  }, [banco, dia]);

  if (!lista) return <p class="dica">Carregando…</p>;
  const ignorar = (a: Assinatura) =>
    void acao.agir(async () => {
      await ignorarAssinatura(banco, a.chave, a.nome);
      return `“${a.nome}” saiu da lista.`;
    });

  return (
    <section aria-label="Assinaturas">
      {lista.ativas.length === 0 && lista.paradas.length === 0 ? (
        <p class="vazio">Nenhuma assinatura encontrada. Elas aparecem depois de duas cobranças mensais parecidas no mesmo lugar.</p>
      ) : (
        <>
          <p>
            {plural(lista.ativas.length, 'assinatura ativa', 'assinaturas ativas')}: <strong>{dinheiro(lista.totalMensal)} por mês</strong>.
          </p>
          <p class="dica">Achadas sozinhas nos lançamentos: mesmo lugar, valor parecido, uma vez por mês. Parcelas ficam de fora.</p>
          <ul class="lista-financas">
            {lista.ativas.map((a) => (
              <Item key={`${a.conta ?? ''}:${a.chave}`} a={a} ocupado={acao.ocupado} ignorar={() => ignorar(a)} />
            ))}
          </ul>
        </>
      )}
      {lista.paradas.length > 0 && (
        <>
          <h2>Pararam de cobrar</h2>
          <ul class="lista-financas">
            {lista.paradas.map((a) => (
              <Item key={`${a.conta ?? ''}:${a.chave}`} a={a} ocupado={acao.ocupado} ignorar={() => ignorar(a)} />
            ))}
          </ul>
        </>
      )}
      {lista.ignoradas.length > 0 && (
        <details class="arquivadas">
          <summary>{plural(lista.ignoradas.length, 'marcada como “não é assinatura”', 'marcadas como “não é assinatura”')}</summary>
          <ul class="lista-financas">
            {lista.ignoradas.map((i) => (
              <li key={i.chave} class="lancamento">
                <p class="cabeca">
                  <span class="descricao">{i.nome}</span>
                  <button
                    type="button"
                    class="link"
                    disabled={acao.ocupado}
                    onClick={() =>
                      void acao.agir(async () => {
                        await desfazerIgnorarAssinatura(banco, i.chave);
                        return `“${i.nome}” voltou para a lista.`;
                      })
                    }
                  >
                    Desfazer
                  </button>
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Retorno mensagem={acao.mensagem} erro={acao.erro} />
    </section>
  );
}
