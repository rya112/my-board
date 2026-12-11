/** O que as telas da aba Finanças (#19) dividem: formatos, mensagens e o seletor de categoria. */
import {
  type Categoria,
  ErroCategoria,
  ErroCsv,
  ErroDuplicado,
  ErroImportacao,
  ErroJatoba,
  ErroMeta,
  ErroOfx,
  formatarDinheiro,
  type TipoCategoria,
} from '@my-board/finance';
import { useState } from 'preact/hooks';

export const GRUPOS: readonly { tipo: TipoCategoria; nome: string }[] = [
  { tipo: 'despesa', nome: 'Despesas' },
  { tipo: 'receita', nome: 'Receitas' },
  { tipo: 'movimentacao', nome: 'Movimentações (não contam como gasto)' },
];

export const POR_PAGINA = 50;

export const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const nomeDoMes = (mes: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes.slice(0, 7)}-01T00:00:00Z`));
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
export const dinheiro = (centavos: number, moeda = 'BRL') => formatarDinheiro(centavos, moeda);

/** Mensagem para a tela: as do finance são escritas para a pessoa; o resto vira uma genérica. */
export function mensagemDe(e: unknown, generica: string): string {
  const doFinance = [ErroImportacao, ErroOfx, ErroCsv, ErroCategoria, ErroDuplicado, ErroMeta, ErroJatoba];
  return doFinance.some((c) => e instanceof c) && e instanceof Error ? e.message : generica;
}

export function Valor({ centavos, moeda }: { centavos: number; moeda: string }) {
  return <span class={centavos > 0 ? 'valor entrada' : 'valor'}>{formatarDinheiro(centavos, moeda)}</span>;
}

export function SeletorDeCategoria({
  categorias,
  valor,
  mudar,
  rotulo,
}: {
  categorias: readonly Categoria[];
  valor: number | null;
  mudar: (id: number | null) => void;
  rotulo: string;
}) {
  return (
    <select
      aria-label={rotulo}
      value={valor === null ? '' : String(valor)}
      onChange={(e) => mudar(e.currentTarget.value ? Number(e.currentTarget.value) : null)}
    >
      {valor === null && <option value="">Escolha a categoria</option>}
      {GRUPOS.map((g) => (
        <optgroup key={g.tipo} label={g.nome}>
          {categorias
            .filter((c) => c.tipo === g.tipo)
            .map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.nome}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

/**
 * Uma ação de tela: trava os botões enquanto roda, mostra a mensagem de sucesso ou o erro, e
 * recarrega no fim (deu certo ou não).
 */
export function useAcao(recarregar: () => Promise<void>, generica = 'Não foi possível salvar.') {
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  async function agir(f: () => Promise<string | null>): Promise<boolean> {
    setOcupado(true);
    setErro(null);
    setMensagem(null);
    let deu = false;
    try {
      setMensagem(await f());
      deu = true;
    } catch (e) {
      console.error('Ação de finanças falhou', e);
      setErro(mensagemDe(e, generica));
    }
    setOcupado(false);
    await recarregar();
    return deu;
  }
  return { ocupado, agir, mensagem, erro };
}

/** O resultado de uma ação, no fim da tela. */
export function Retorno({ mensagem, erro }: { mensagem: string | null; erro: string | null }) {
  return (
    <>
      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      {mensagem && (
        <p class="aviso-captura" role="status">
          {mensagem}
        </p>
      )}
    </>
  );
}
