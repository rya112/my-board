import {
  aprovarSugestoes,
  type Categoria,
  contarLancamentos,
  contarSuspeitos,
  definirCategoria,
  ErroCategoria,
  ErroCsv,
  ErroDuplicado,
  ErroImportacao,
  ErroOfx,
  formatarDinheiro,
  importarArquivo,
  type LinhaLancamento,
  type LinhaRevisao,
  listarCategorias,
  listarLancamentos,
  listarMeses,
  listarParaRevisar,
  listarSuspeitos,
  MAX_BYTES_IMPORTACAO,
  normalizarTexto,
  type ParSuspeito,
  type ResultadoImportacao,
  type ResumoDoMes,
  resolverSuspeito,
  resumoDoMes,
  type TipoCategoria,
} from '@my-board/finance';
import { useEffect, useState } from 'preact/hooks';
import type { Banco } from './banco/banco.ts';
import type { Subprojetos } from './subprojetos.ts';

/**
 * A aba Finanças (#19): importar extratos, revisar categorias e ver os lançamentos. Os dados
 * ficam no banco do finance, só no celular. Rotas: #financas, #financas/revisar,
 * #financas/lancamentos.
 */

const VISTAS = [
  { id: '', nome: 'Início' },
  { id: 'revisar', nome: 'Revisar' },
  { id: 'lancamentos', nome: 'Lançamentos' },
] as const;
type Vista = (typeof VISTAS)[number]['id'];

const GRUPOS: readonly { tipo: TipoCategoria; nome: string }[] = [
  { tipo: 'despesa', nome: 'Despesas' },
  { tipo: 'receita', nome: 'Receitas' },
  { tipo: 'movimentacao', nome: 'Movimentações (não contam como gasto)' },
];

const POR_PAGINA = 50;

export const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const nomeDoMes = (mes: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes.slice(0, 7)}-01T00:00:00Z`));
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** Mensagem para a tela: as do finance são escritas para a pessoa; o resto vira uma genérica. */
function mensagemDe(e: unknown, generica: string): string {
  const doFinance = [ErroImportacao, ErroOfx, ErroCsv, ErroCategoria, ErroDuplicado];
  return doFinance.some((c) => e instanceof c) && e instanceof Error ? e.message : generica;
}

function Valor({ centavos, moeda }: { centavos: number; moeda: string }) {
  return <span class={centavos > 0 ? 'valor entrada' : 'valor'}>{formatarDinheiro(centavos, moeda)}</span>;
}

export function Financas({ subprojetos, rota, dia }: { subprojetos: Subprojetos; rota: string; dia: string }) {
  const [banco, setBanco] = useState<Banco | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'desligado' | 'erro' | 'pronto'>('carregando');
  const vista: Vista = VISTAS.find((v) => v.id !== '' && rota === `#financas/${v.id}`)?.id ?? '';

  useEffect(() => {
    void (async () => {
      try {
        if (!(await subprojetos.config()).ligados.includes('finance')) {
          setEstado('desligado');
          return;
        }
        setBanco(await subprojetos.banco('finance'));
        setEstado('pronto');
      } catch (e) {
        console.error('Não foi possível abrir o finance', e);
        setEstado('erro');
      }
    })();
  }, [subprojetos]);

  return (
    <main class="financas">
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Finanças</h1>
      {estado === 'carregando' && <p class="dica">Carregando…</p>}
      {estado === 'erro' && (
        <p class="erro" role="alert">
          Não foi possível abrir os dados de finanças.
        </p>
      )}
      {estado === 'desligado' && (
        <p>
          Finanças está desligado. Ligue em <a href="#subprojetos">🧩 Subprojetos</a> para importar extratos.
        </p>
      )}
      {estado === 'pronto' && banco && (
        <>
          <nav class="abas" aria-label="Partes de Finanças">
            {VISTAS.map((v) => (
              <a key={v.id} href={v.id ? `#financas/${v.id}` : '#financas'} {...(v.id === vista ? { 'aria-current': 'page' } : {})}>
                {v.nome}
              </a>
            ))}
          </nav>
          {vista === '' && <Inicio banco={banco} dia={dia} />}
          {vista === 'revisar' && <Revisar banco={banco} />}
          {vista === 'lancamentos' && <Lancamentos banco={banco} />}
        </>
      )}
    </main>
  );
}

// ---------- Início: importar e o que está pendente ----------

interface Pendencias {
  readonly revisar: number;
  readonly suspeitos: number;
  readonly resumo: ResumoDoMes | null;
}

function Inicio({ banco, dia }: { banco: Banco; dia: string }) {
  const [pendencias, setPendencias] = useState<Pendencias | null>(null);
  const [resultados, setResultados] = useState<{ arquivo: string; resultado?: ResultadoImportacao; erro?: string }[]>([]);
  const [importando, setImportando] = useState(false);

  async function carregar() {
    const [revisao, suspeitos, meses] = await Promise.all([
      listarParaRevisar(banco, { limite: 1 }),
      contarSuspeitos(banco),
      listarMeses(banco),
    ]);
    const [ultimo] = meses;
    setPendencias({ revisar: revisao.total, suspeitos, resumo: ultimo ? await resumoDoMes(banco, ultimo) : null });
  }

  useEffect(() => {
    void carregar();
  }, [banco, dia]);

  async function importar(arquivos: FileList | null) {
    if (!arquivos || arquivos.length === 0) return;
    setImportando(true);
    const feitos: typeof resultados = [];
    for (const arquivo of Array.from(arquivos)) {
      try {
        if (arquivo.size > MAX_BYTES_IMPORTACAO) throw new ErroImportacao('O arquivo passa de 10 MB. Um extrato costuma ter bem menos.');
        const bytes = new Uint8Array(await arquivo.arrayBuffer());
        feitos.push({ arquivo: arquivo.name, resultado: await importarArquivo(banco, arquivo.name, bytes) });
      } catch (e) {
        console.error('Importação falhou', e);
        feitos.push({ arquivo: arquivo.name, erro: mensagemDe(e, 'Não foi possível importar este arquivo.') });
      }
    }
    setResultados(feitos);
    setImportando(false);
    await carregar();
  }

  return (
    <>
      <section aria-label="Importar extrato" class="importar">
        <h2>Importar extrato</h2>
        <p class="dica">
          OFX da conta ou do cartão, ou o CSV da fatura do C6, baixados do app do banco. Importar o mesmo período de novo não duplica nada.
        </p>
        <label class={importando ? 'principal arquivo ocupado' : 'principal arquivo'}>
          {importando ? 'Importando…' : 'Escolher arquivos'}
          <input
            type="file"
            class="oculto"
            accept=".ofx,.OFX,.csv,.CSV,application/x-ofx,text/csv,text/plain,application/octet-stream"
            multiple
            disabled={importando}
            onChange={(e) => {
              const input = e.currentTarget;
              void importar(input.files).then(() => {
                input.value = '';
              });
            }}
          />
        </label>
        {resultados.length > 0 && (
          <ul class="resultados" role="status">
            {resultados.map((r) => (
              <li key={r.arquivo}>
                <strong>{r.arquivo}</strong>
                {r.erro && <p class="erro">{r.erro}</p>}
                {r.resultado?.importadoAntesEm && (
                  <p class="dica">Este mesmo arquivo já tinha sido importado em {dataBr(r.resultado.importadoAntesEm)}.</p>
                )}
                {r.resultado?.extratos.map((x) => (
                  <p key={x.importacaoId}>
                    {x.conta}: {plural(x.novos, 'novo', 'novos')}, {plural(x.repetidos, 'já existia', 'já existiam')}
                    {x.primeiraData && x.ultimaData ? ` (${dataBr(x.primeiraData)} a ${dataBr(x.ultimaData)})` : ''}.
                    {x.suspeitos > 0 && ` ${plural(x.suspeitos, 'possível duplicado', 'possíveis duplicados')} para conferir.`}
                  </p>
                ))}
                {r.resultado?.avisos.map((a) => (
                  <p key={a} class="dica">
                    {a}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      {pendencias && (pendencias.revisar > 0 || pendencias.suspeitos > 0) && (
        <section aria-label="Pendências">
          <h2>Para revisar</h2>
          {pendencias.revisar > 0 && (
            <p>
              <a href="#financas/revisar">
                {plural(pendencias.revisar, 'lançamento esperando categoria', 'lançamentos esperando categoria')}
              </a>
            </p>
          )}
          {pendencias.suspeitos > 0 && (
            <p>
              <a href="#financas/revisar">{plural(pendencias.suspeitos, 'possível duplicado', 'possíveis duplicados')} para conferir</a>
            </p>
          )}
        </section>
      )}

      {pendencias?.resumo && (
        <section aria-label="Resumo do mês">
          <h2>{nomeDoMes(pendencias.resumo.mes)}</h2>
          <dl class="resumo">
            <dt>Despesas</dt>
            <dd>{formatarDinheiro(pendencias.resumo.despesas, pendencias.resumo.moeda)}</dd>
            <dt>Receitas</dt>
            <dd>{formatarDinheiro(pendencias.resumo.receitas, pendencias.resumo.moeda)}</dd>
            <dt>Saldo</dt>
            <dd>{formatarDinheiro(pendencias.resumo.saldo, pendencias.resumo.moeda)}</dd>
          </dl>
          <p class="dica">No cartão, o mês é o do vencimento da fatura.</p>
        </section>
      )}
      {pendencias && !pendencias.resumo && <p class="vazio">Nenhum lançamento ainda. Comece importando um extrato.</p>}
    </>
  );
}

// ---------- Revisar: duplicados e categorias ----------

function SeletorDeCategoria({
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

function notaDaSugestao(l: LinhaRevisao, categorias: readonly Categoria[]): string {
  if (l.categoriaId === null) return 'Sem sugestão.';
  const nome = categorias.find((c) => c.id === l.categoriaId)?.nome ?? '';
  switch (l.origemCategoria) {
    case 'regra':
      return `Sugerido: ${nome}, pela regra “${l.padraoDaRegra ?? ''}”.`;
    case 'estorno':
      return `Sugerido: ${nome}, igual à compra estornada${l.dataDaCompraEstornada ? ` de ${dataBr(l.dataDaCompraEstornada)}` : ''}.`;
    case 'ia':
      return `Sugerido pelo Jatobá (IA): ${nome}. Confira.`;
    default:
      return `Sugerido: ${nome}, pela categoria do banco (${l.categoriaDoBanco ?? ''}).`;
  }
}

interface Escolha {
  readonly categoriaId: number | null;
  readonly usarSempre: boolean;
  readonly padrao: string;
}

function Revisar({ banco }: { banco: Banco }) {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [suspeitos, setSuspeitos] = useState<ParSuspeito[]>([]);
  const [revisao, setRevisao] = useState<{ linhas: LinhaRevisao[]; total: number; comSugestao: number } | null>(null);
  const [escolhas, setEscolhas] = useState<Map<number, Escolha>>(new Map());
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    const [c, s, r] = await Promise.all([
      listarCategorias(banco),
      listarSuspeitos(banco),
      listarParaRevisar(banco, { limite: POR_PAGINA }),
    ]);
    setCategorias(c);
    setSuspeitos(s);
    setRevisao(r);
    setEscolhas(
      new Map(r.linhas.map((l) => [l.id, { categoriaId: l.categoriaId, usarSempre: false, padrao: normalizarTexto(l.descricaoLimpa) }])),
    );
  }

  useEffect(() => {
    void carregar();
  }, [banco]);

  const escolhaDe = (l: LinhaRevisao): Escolha => escolhas.get(l.id) ?? { categoriaId: l.categoriaId, usarSempre: false, padrao: '' };
  const mudar = (id: number, parte: Partial<Escolha>) =>
    setEscolhas((atual) => {
      const nova = new Map(atual);
      const antes = atual.get(id);
      if (antes) nova.set(id, { ...antes, ...parte });
      return nova;
    });

  /** Sugestão aceita como veio: só marca revisado (a origem continua). Mudou ou virou regra: escolha à mão. */
  async function gravar(l: LinhaRevisao, e: Escolha): Promise<number> {
    if (e.categoriaId === null) return 0;
    if (e.categoriaId === l.categoriaId && !e.usarSempre) {
      await aprovarSugestoes(banco, [l.id]);
      return 0;
    }
    const r = await definirCategoria(banco, l.id, e.categoriaId, e.usarSempre ? { padraoDaRegra: e.padrao } : {});
    return r.outrosMudaram;
  }

  async function agir(f: () => Promise<string>) {
    setOcupado(true);
    setErro(null);
    setMensagem(null);
    try {
      setMensagem(await f());
    } catch (e) {
      console.error('Revisão falhou', e);
      setErro(mensagemDe(e, 'Não foi possível salvar.'));
    }
    setOcupado(false);
    await carregar();
  }

  const salvarUm = (l: LinhaRevisao) =>
    agir(async () => {
      const outros = await gravar(l, escolhaDe(l));
      return outros > 0 ? `Salvo. A regra mudou a sugestão de mais ${plural(outros, 'lançamento', 'lançamentos')}.` : 'Salvo.';
    });

  const salvarTodos = () =>
    agir(async () => {
      let n = 0;
      for (const l of revisao?.linhas ?? []) {
        if (escolhaDe(l).categoriaId === null) continue;
        await gravar(l, escolhaDe(l));
        n++;
      }
      return `${plural(n, 'lançamento salvo', 'lançamentos salvos')}.`;
    });

  const decidir = (s: ParSuspeito, decisao: 'duplicado' | 'distinto') =>
    agir(async () => {
      await resolverSuspeito(banco, s.id, decisao);
      return decisao === 'duplicado' ? 'Cópia descartada.' : 'Os dois ficam.';
    });

  if (!revisao) return <p class="dica">Carregando…</p>;
  const prontos = revisao.linhas.filter((l) => escolhaDe(l).categoriaId !== null).length;

  return (
    <>
      {suspeitos.length > 0 && (
        <section aria-label="Possíveis duplicados">
          <h2>Possíveis duplicados</h2>
          <p class="dica">
            Mesma conta, data e valor, com texto diferente. Às vezes o banco muda o texto entre uma exportação e outra. Confira no app do
            banco se houve um lançamento ou dois.
          </p>
          <ul class="lista-financas">
            {suspeitos.map((s) => (
              <li key={s.id} class="cartao-financas">
                <p class="cabeca">
                  <span>
                    {dataBr(s.data)} · {s.conta}
                  </span>
                  <Valor centavos={s.valor} moeda={s.moeda} />
                </p>
                <p class="dica">
                  Já existia (de {s.original.arquivo}){s.original.categoria ? ` · ${s.original.categoria}` : ''}: {s.original.descricao}
                </p>
                <p class="dica">
                  Chegou agora (de {s.arquivo}): {s.descricao}
                </p>
                <div class="botoes">
                  <button type="button" class="principal" disabled={ocupado} onClick={() => void decidir(s, 'duplicado')}>
                    É o mesmo: descartar o novo
                  </button>
                  <button type="button" class="secundario" disabled={ocupado} onClick={() => void decidir(s, 'distinto')}>
                    São dois: manter
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Categorias para revisar">
        <h2>Categorias</h2>
        {revisao.total === 0 ? (
          <p class="vazio">Tudo revisado. Quando importar novos extratos, os lançamentos aparecem aqui.</p>
        ) : (
          <>
            <p>
              {plural(revisao.total, 'lançamento para revisar', 'lançamentos para revisar')}, {revisao.comSugestao.toLocaleString('pt-BR')}{' '}
              com sugestão. Os sem sugestão aparecem primeiro.
            </p>
            <p class="dica">
              Confira a categoria e salve. “Usar sempre” cria uma regra, que vale para os parecidos, inclusive os próximos.
            </p>
            <div class="botoes">
              <button type="button" class="principal" disabled={ocupado || prontos === 0} onClick={() => void salvarTodos()}>
                Salvar os {prontos.toLocaleString('pt-BR')} com categoria
              </button>
            </div>
            <ul class="lista-financas">
              {revisao.linhas.map((l) => {
                const e = escolhaDe(l);
                return (
                  <li key={l.id} class={l.categoriaId === null ? 'cartao-financas sem-sugestao' : 'cartao-financas'}>
                    <p class="cabeca">
                      <span class="descricao">
                        {l.descricaoLimpa}
                        {l.parcela && <span class="etiqueta">parcela {l.parcela}</span>}
                      </span>
                      <Valor centavos={l.valor} moeda={l.moeda} />
                    </p>
                    <p class="dica">
                      {dataBr(l.data)} · {l.conta}
                      {normalizarTexto(l.descricaoLimpa) !== normalizarTexto(l.descricao) ? ` · original: ${l.descricao}` : ''}
                    </p>
                    <p class="dica">{notaDaSugestao(l, categorias)}</p>
                    <div class="linha-revisao">
                      <SeletorDeCategoria
                        categorias={categorias}
                        valor={e.categoriaId}
                        rotulo={`Categoria de ${l.descricaoLimpa}`}
                        mudar={(id) => mudar(l.id, { categoriaId: id })}
                      />
                      <button
                        type="button"
                        class="secundario"
                        disabled={ocupado || e.categoriaId === null}
                        onClick={() => void salvarUm(l)}
                      >
                        Salvar
                      </button>
                    </div>
                    <label class="usar-sempre">
                      <input
                        type="checkbox"
                        checked={e.usarSempre}
                        onChange={(ev) => mudar(l.id, { usarSempre: ev.currentTarget.checked })}
                      />
                      Usar sempre que a descrição contiver
                    </label>
                    {e.usarSempre && (
                      <input
                        type="text"
                        aria-label={`Texto da regra para ${l.descricaoLimpa}`}
                        value={e.padrao}
                        onInput={(ev) => mudar(l.id, { padrao: ev.currentTarget.value })}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            {revisao.linhas.length < revisao.total && (
              <p class="dica">
                Mostrando {revisao.linhas.length} de {revisao.total.toLocaleString('pt-BR')}. Salve estes para ver os próximos.
              </p>
            )}
          </>
        )}
      </section>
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

// ---------- Lançamentos ----------

function Lancamentos({ banco }: { banco: Banco }) {
  const [meses, setMeses] = useState<string[] | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [mes, setMes] = useState('');
  const [categoria, setCategoria] = useState('');
  const [linhas, setLinhas] = useState<LinhaLancamento[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    void (async () => {
      const [m, c] = await Promise.all([listarMeses(banco), listarCategorias(banco)]);
      setMeses(m);
      setCategorias(c);
      setMes(m[0] ?? '');
    })();
  }, [banco]);

  const filtro = () => ({
    ...(mes ? { mes } : {}),
    ...(categoria === 'sem' ? { categoria: 'sem' as const } : categoria ? { categoria: Number(categoria) } : {}),
  });

  useEffect(() => {
    if (meses === null) return;
    void (async () => {
      const f = filtro();
      const [l, t] = await Promise.all([listarLancamentos(banco, { limite: POR_PAGINA, filtro: f }), contarLancamentos(banco, f)]);
      setLinhas(l);
      setTotal(t);
    })();
  }, [banco, meses, mes, categoria]);

  async function mais() {
    const proximas = await listarLancamentos(banco, { limite: POR_PAGINA, deslocamento: linhas.length, filtro: filtro() });
    setLinhas([...linhas, ...proximas]);
  }

  if (meses === null) return <p class="dica">Carregando…</p>;
  if (meses.length === 0) return <p class="vazio">Nenhum lançamento ainda. Importe um extrato no Início.</p>;
  return (
    <section aria-label="Lançamentos">
      <div class="filtros">
        <select aria-label="Mês" value={mes} onChange={(e) => setMes(e.currentTarget.value)}>
          <option value="">Todos os meses</option>
          {meses.map((m) => (
            <option key={m} value={m}>
              {nomeDoMes(m)}
            </option>
          ))}
        </select>
        <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.currentTarget.value)}>
          <option value="">Todas as categorias</option>
          <option value="sem">Sem categoria</option>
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
      </div>
      <p class="dica">
        {plural(total, 'lançamento', 'lançamentos')}. {mes ? 'No cartão, o mês é o do vencimento da fatura.' : ''}
      </p>
      <ul class="lista-financas">
        {linhas.map((l) => (
          <li key={l.id} class="lancamento">
            <p class="cabeca">
              <span class="descricao">
                {l.descricaoLimpa ?? l.descricao}
                {l.parcela && <span class="etiqueta">parcela {l.parcela}</span>}
              </span>
              <Valor centavos={l.valor} moeda={l.moeda} />
            </p>
            <p class="dica">
              {dataBr(l.data)} · {l.conta} · {l.categoria ?? 'sem categoria'}
              {l.categoria && !l.revisado ? ' (sugestão)' : ''}
            </p>
          </li>
        ))}
      </ul>
      {linhas.length < total && (
        <div class="botoes">
          <button type="button" class="secundario" onClick={() => void mais()}>
            Mostrar mais
          </button>
        </div>
      )}
    </section>
  );
}
