import {
  apagarCategoria,
  apagarRegra,
  type Categoria,
  criarCategoria,
  criarRegra,
  type DetalheDaRegra,
  type EntradaDeRegra,
  editarCategoria,
  editarRegra,
  type InfoDaConta,
  listarCategorias,
  listarContas,
  listarDetalhesDasRegras,
  listarUsoDasCategorias,
  renomearConta,
  type UsoDaCategoria,
} from '@my-board/finance';
import { useEffect, useState } from 'preact/hooks';
import type { Banco } from '../banco/banco.ts';
import { GRUPOS, plural, Retorno, SeletorDeCategoria, useAcao } from './comum.tsx';
import { TrazerDoJatoba } from './Jatoba.tsx';

type Acao = ReturnType<typeof useAcao>;

const DIRECOES = { '': 'saída ou entrada', saida: 'só saídas', entrada: 'só entradas' } as const;
const TIPOS_DE_CONTA = { '': 'conta ou cartão', conta: 'só conta', cartao: 'só cartão' } as const;

function SeletorDeTipo({ valor, mudar }: { valor: string; mudar: (t: string) => void }) {
  return (
    <select aria-label="Tipo da categoria" value={valor} onChange={(e) => mudar(e.currentTarget.value)}>
      {GRUPOS.map((g) => (
        <option key={g.tipo} value={g.tipo}>
          {g.nome}
        </option>
      ))}
    </select>
  );
}

// ---------- Categorias ----------

function LinhaDaCategoria({ banco, c, todas, acao }: { banco: Banco; c: UsoDaCategoria; todas: readonly Categoria[]; acao: Acao }) {
  const [modo, setModo] = useState<'ver' | 'editar' | 'apagar'>('ver');
  const [nome, setNome] = useState(c.nome);
  const [tipo, setTipo] = useState<string>(c.tipo);
  const [destino, setDestino] = useState<number | null>(null);
  const outras = todas.filter((x) => x.id !== c.id);

  return (
    <li class="lancamento">
      <p class="cabeca">
        <span class="descricao">{c.nome}</span>
        {modo === 'ver' && (
          <span>
            <button type="button" class="link" onClick={() => setModo('editar')}>
              editar
            </button>{' '}
            <button type="button" class="link perigo" onClick={() => setModo('apagar')}>
              apagar
            </button>
          </span>
        )}
      </p>
      <p class="dica">
        {plural(c.lancamentos, 'lançamento', 'lançamentos')} · {plural(c.regras, 'regra', 'regras')}
      </p>
      {modo === 'editar' && (
        <form
          class="formulario-financas"
          onSubmit={(e) => {
            e.preventDefault();
            void acao
              .agir(async () => {
                await editarCategoria(banco, c.id, { nome, tipo });
                return 'Categoria salva. O nome antigo continua valendo para a categoria do banco.';
              })
              .then((deu) => deu && setModo('ver'));
          }}
        >
          <input type="text" aria-label={`Nome de ${c.nome}`} maxLength={40} value={nome} onInput={(e) => setNome(e.currentTarget.value)} />
          <SeletorDeTipo valor={tipo} mudar={setTipo} />
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setModo('ver')}>
              Cancelar
            </button>
            <button type="submit" class="principal" disabled={acao.ocupado}>
              Salvar
            </button>
          </div>
        </form>
      )}
      {modo === 'apagar' && (
        <div class="formulario-financas">
          <p class="dica">
            Para onde vão os {plural(c.lancamentos, 'lançamento', 'lançamentos')} e as regras? Sem escolher, os lançamentos voltam para a
            revisão, sem categoria, e as regras dela são apagadas.
          </p>
          <SeletorDeCategoria categorias={outras} valor={destino} mudar={setDestino} rotulo={`Mover os lançamentos de ${c.nome} para`} />
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setModo('ver')}>
              Cancelar
            </button>
            <button
              type="button"
              class="principal"
              disabled={acao.ocupado}
              onClick={() =>
                void acao.agir(async () => {
                  const n = await apagarCategoria(banco, c.id, destino === null ? {} : { moverPara: destino });
                  const para = outras.find((x) => x.id === destino)?.nome;
                  return para
                    ? `“${c.nome}” apagada: ${plural(n, 'lançamento foi', 'lançamentos foram')} para “${para}”.`
                    : `“${c.nome}” apagada: ${plural(n, 'lançamento voltou', 'lançamentos voltaram')} para a revisão.`;
                })
              }
            >
              Apagar “{c.nome}”
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function Categorias({
  banco,
  uso,
  todas,
  acao,
}: {
  banco: Banco;
  uso: readonly UsoDaCategoria[];
  todas: readonly Categoria[];
  acao: Acao;
}) {
  const [nova, setNova] = useState<{ nome: string; tipo: string } | null>(null);
  return (
    <section aria-label="Categorias">
      <h2>Categorias</h2>
      {GRUPOS.map((g) => (
        <details key={g.tipo} class="grupo-ajustes">
          <summary>
            {g.nome} ({uso.filter((c) => c.tipo === g.tipo).length})
          </summary>
          <ul class="lista-financas">
            {uso
              .filter((c) => c.tipo === g.tipo)
              .map((c) => (
                <LinhaDaCategoria key={c.id} banco={banco} c={c} todas={todas} acao={acao} />
              ))}
          </ul>
        </details>
      ))}
      {nova ? (
        <form
          class="formulario-financas"
          aria-label="Nova categoria"
          onSubmit={(e) => {
            e.preventDefault();
            void acao
              .agir(async () => {
                await criarCategoria(banco, nova);
                return `Categoria “${nova.nome.trim()}” criada.`;
              })
              .then((deu) => deu && setNova(null));
          }}
        >
          <input
            type="text"
            aria-label="Nome da nova categoria"
            placeholder="Nome"
            maxLength={40}
            value={nova.nome}
            onInput={({ currentTarget: { value: v } }) => setNova((a) => a && { ...a, nome: v })}
          />
          <SeletorDeTipo valor={nova.tipo} mudar={(tipo) => setNova((a) => a && { ...a, tipo })} />
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setNova(null)}>
              Cancelar
            </button>
            <button type="submit" class="principal" disabled={acao.ocupado}>
              Criar categoria
            </button>
          </div>
        </form>
      ) : (
        <div class="botoes">
          <button type="button" class="secundario" onClick={() => setNova({ nome: '', tipo: 'despesa' })}>
            Nova categoria
          </button>
        </div>
      )}
    </section>
  );
}

// ---------- Regras ----------

function FormularioDeRegra({
  inicial,
  categorias,
  salvar,
  cancelar,
  ocupado,
  rotulo,
}: {
  inicial: EntradaDeRegra;
  categorias: readonly Categoria[];
  salvar: (r: EntradaDeRegra) => void;
  cancelar: () => void;
  ocupado: boolean;
  rotulo: string;
}) {
  const [r, setR] = useState<EntradaDeRegra>(inicial);
  return (
    <form
      class="formulario-financas"
      aria-label={rotulo}
      onSubmit={(e) => {
        e.preventDefault();
        salvar(r);
      }}
    >
      <label>
        Se a descrição contém
        <input
          type="text"
          maxLength={80}
          value={r.padrao}
          onInput={({ currentTarget: { value: v } }) => setR((a) => ({ ...a, padrao: v }))}
        />
      </label>
      <div class="linha-revisao">
        <select aria-label="Direção" value={r.direcao} onChange={({ currentTarget: { value: v } }) => setR((a) => ({ ...a, direcao: v }))}>
          {Object.entries(DIRECOES).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <select
          aria-label="Tipo de conta"
          value={r.tipoConta}
          onChange={({ currentTarget: { value: v } }) => setR((a) => ({ ...a, tipoConta: v }))}
        >
          {Object.entries(TIPOS_DE_CONTA).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <SeletorDeCategoria
        categorias={categorias}
        valor={r.categoriaId || null}
        mudar={(id) => setR((a) => ({ ...a, categoriaId: id ?? 0 }))}
        rotulo="Categoria da regra"
      />
      <div class="botoes">
        <button type="button" class="secundario" onClick={cancelar}>
          Cancelar
        </button>
        <button type="submit" class="principal" disabled={ocupado || !r.categoriaId}>
          Salvar regra
        </button>
      </div>
    </form>
  );
}

const efeito = (n: number) => (n > 0 ? ` ${plural(n, 'lançamento mudou', 'lançamentos mudaram')} de sugestão.` : '');

function Regras({
  banco,
  regras,
  categorias,
  acao,
}: {
  banco: Banco;
  regras: readonly DetalheDaRegra[];
  categorias: readonly Categoria[];
  acao: Acao;
}) {
  const [editando, setEditando] = useState<number | 'nova' | null>(null);
  return (
    <section aria-label="Regras">
      <h2>Regras</h2>
      <p class="dica">
        “Se a descrição contém…, use a categoria”. As suas vêm primeiro e vencem as do sistema. Nunca mudam o que você já escolheu ou
        revisou.
      </p>
      {editando === 'nova' ? (
        <FormularioDeRegra
          inicial={{ padrao: '', direcao: '', tipoConta: '', categoriaId: 0 }}
          categorias={categorias}
          ocupado={acao.ocupado}
          rotulo="Nova regra"
          cancelar={() => setEditando(null)}
          salvar={(r) =>
            void acao.agir(async () => `Regra criada.${efeito(await criarRegra(banco, r))}`).then((deu) => deu && setEditando(null))
          }
        />
      ) : (
        <div class="botoes">
          <button type="button" class="secundario" onClick={() => setEditando('nova')}>
            Nova regra
          </button>
        </div>
      )}
      <ul class="lista-financas">
        {regras.map((r) =>
          editando === r.id ? (
            <li key={r.id} class="lancamento">
              <FormularioDeRegra
                inicial={{ padrao: r.padrao, direcao: r.direcao ?? '', tipoConta: r.tipoConta ?? '', categoriaId: r.categoriaId }}
                categorias={categorias}
                ocupado={acao.ocupado}
                rotulo={`Editar a regra ${r.padrao}`}
                cancelar={() => setEditando(null)}
                salvar={(nova) =>
                  void acao
                    .agir(async () => `Regra salva.${efeito(await editarRegra(banco, r.id, nova))}`)
                    .then((deu) => deu && setEditando(null))
                }
              />
            </li>
          ) : (
            <li key={r.id} class="lancamento">
              <p class="cabeca">
                <span class="descricao">
                  “{r.padrao}” → {r.categoria}
                </span>
                <span>
                  <button type="button" class="link" onClick={() => setEditando(r.id)}>
                    editar
                  </button>{' '}
                  <button
                    type="button"
                    class="link perigo"
                    disabled={acao.ocupado}
                    onClick={() => {
                      if (!confirm(`Apagar a regra “${r.padrao}”?`)) return;
                      void acao.agir(async () => `Regra apagada.${efeito(await apagarRegra(banco, r.id))}`);
                    }}
                  >
                    apagar
                  </button>
                </span>
              </p>
              <p class="dica">
                {r.origem === 'sistema' ? 'do sistema' : 'sua'} · {DIRECOES[r.direcao ?? '']} · {TIPOS_DE_CONTA[r.tipoConta ?? '']} ·{' '}
                {plural(r.casos, 'lançamento', 'lançamentos')}
              </p>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

// ---------- Contas ----------

function Contas({ banco, contas, acao }: { banco: Banco; contas: readonly InfoDaConta[]; acao: Acao }) {
  const [nomes, setNomes] = useState<Record<number, string>>({});
  if (contas.length === 0) return null;
  return (
    <section aria-label="Contas">
      <h2>Contas e cartões</h2>
      <ul class="lista-financas">
        {contas.map((c) => (
          <li key={c.id} class="lancamento">
            <form
              class="linha-revisao"
              onSubmit={(e) => {
                e.preventDefault();
                const nome = nomes[c.id] ?? c.nome;
                void acao.agir(async () => {
                  await renomearConta(banco, c.id, nome);
                  return 'Nome salvo.';
                });
              }}
            >
              <input
                type="text"
                aria-label={`Nome de ${c.nome}`}
                maxLength={40}
                value={nomes[c.id] ?? c.nome}
                onInput={({ currentTarget: { value: v } }) => setNomes((a) => ({ ...a, [c.id]: v }))}
              />
              <button type="submit" class="secundario" disabled={acao.ocupado || (nomes[c.id] ?? c.nome) === c.nome}>
                Salvar
              </button>
            </form>
            <p class="dica">
              {c.tipo === 'cartao' ? 'Cartão' : 'Conta'}
              {c.final ? ` final ${c.final}` : ''} · {c.moeda} · {plural(c.lancamentos, 'lançamento', 'lançamentos')}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ajustes do finance: categorias, regras e nomes das contas. */
export function Ajustes({ banco }: { banco: Banco }) {
  const [dados, setDados] = useState<{
    uso: UsoDaCategoria[];
    categorias: Categoria[];
    regras: DetalheDaRegra[];
    contas: InfoDaConta[];
  } | null>(null);

  async function carregar() {
    const [uso, categorias, regras, contas] = await Promise.all([
      listarUsoDasCategorias(banco),
      listarCategorias(banco),
      listarDetalhesDasRegras(banco),
      listarContas(banco),
    ]);
    setDados({ uso, categorias, regras, contas });
  }
  const acao = useAcao(carregar);

  useEffect(() => {
    void carregar();
  }, [banco]);

  if (!dados) return <p class="dica">Carregando…</p>;
  return (
    <>
      <Retorno mensagem={acao.mensagem} erro={acao.erro} />
      <Categorias banco={banco} uso={dados.uso} todas={dados.categorias} acao={acao} />
      <Regras banco={banco} regras={dados.regras} categorias={dados.categorias} acao={acao} />
      <Contas banco={banco} contas={dados.contas} acao={acao} />
      <TrazerDoJatoba banco={banco} recarregar={carregar} />
    </>
  );
}
