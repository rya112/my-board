import {
  apagarMeta,
  apagarMovimento,
  arquivarMeta,
  criarMeta,
  editarMeta,
  type LancamentoDeInvestimento,
  ligarLancamento,
  listarInvestimentosSemMeta,
  listarMetas,
  listarMovimentos,
  type MovimentoMeta,
  type ProgressoMeta,
  registrarMovimento,
} from '@my-board/finance';
import { useEffect, useState } from 'preact/hooks';
import type { Banco } from '../banco/banco.ts';
import { dataBr, dinheiro, nomeDoMes, plural, Retorno, useAcao } from './comum.tsx';

/** Centavos de volta ao que a pessoa digitaria ("1500,5"), para editar. */
const paraCampo = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');

function situacao(m: ProgressoMeta): string {
  const ritmo = m.ritmoMensal > 0 ? `Nos últimos 3 meses, ${dinheiro(m.ritmoMensal)} por mês.` : 'Nada guardado nos últimos 3 meses.';
  switch (m.situacao) {
    case 'atingida':
      return 'Meta atingida! 🎉';
    case 'no-ritmo':
      return `No ritmo: ${dinheiro(m.porMesNecessario ?? 0)} por mês até ${nomeDoMes(m.prazo ?? '')}. ${ritmo}`;
    case 'abaixo':
      return `Para chegar em ${nomeDoMes(m.prazo ?? '')}, ${dinheiro(m.porMesNecessario ?? 0)} por mês (${plural(m.mesesRestantes ?? 0, 'mês', 'meses')}). ${ritmo}`;
    case 'prazo-vencido':
      return `O prazo (${nomeDoMes(m.prazo ?? '')}) passou. Faltam ${dinheiro(m.falta)}.`;
    case 'sem-prazo':
      return `Sem prazo: neste ritmo, chega em ${plural(m.mesesNoRitmo ?? 0, 'mês', 'meses')}. ${ritmo}`;
    case 'sem-historico':
      return 'Sem prazo e sem nada guardado nos últimos 3 meses.';
  }
}

interface Formulario {
  nome: string;
  alvo: string;
  prazo: string;
  guardado: string;
}
const VAZIO: Formulario = { nome: '', alvo: '', prazo: '', guardado: '' };

function CamposDaMeta({ f, mudar, comGuardado }: { f: Formulario; mudar: (campos: Partial<Formulario>) => void; comGuardado: boolean }) {
  return (
    <>
      <label>
        Nome
        <input type="text" value={f.nome} maxLength={60} onInput={(e) => mudar({ nome: e.currentTarget.value })} />
      </label>
      <label>
        Quanto quer juntar (R$)
        <input type="text" inputMode="decimal" value={f.alvo} onInput={(e) => mudar({ alvo: e.currentTarget.value })} />
      </label>
      <label>
        Até quando (opcional)
        <input type="month" value={f.prazo} onInput={(e) => mudar({ prazo: e.currentTarget.value })} />
      </label>
      {comGuardado && (
        <label>
          Já guardado (opcional)
          <input type="text" inputMode="decimal" value={f.guardado} onInput={(e) => mudar({ guardado: e.currentTarget.value })} />
        </label>
      )}
    </>
  );
}

/** Uma meta aberta: guardar/retirar, histórico, editar, arquivar e apagar. */
function Detalhe({ banco, meta, dia, acao }: { banco: Banco; meta: ProgressoMeta; dia: string; acao: ReturnType<typeof useAcao> }) {
  const [movimentos, setMovimentos] = useState<MovimentoMeta[]>([]);
  const [mov, setMov] = useState({ tipo: 'guardar', valor: '', data: dia, nota: '' });
  const [editando, setEditando] = useState<Formulario | null>(null);

  useEffect(() => {
    void listarMovimentos(banco, meta.id).then(setMovimentos);
  }, [banco, meta.id, meta.guardado]);

  return (
    <div class="detalhe-meta">
      <form
        class="formulario-financas"
        onSubmit={(e) => {
          e.preventDefault();
          void acao
            .agir(async () => {
              await registrarMovimento(banco, meta.id, mov);
              return mov.tipo === 'guardar' ? 'Guardado.' : 'Retirada registrada.';
            })
            .then((deu) => deu && setMov((a) => ({ ...a, valor: '', nota: '' })));
        }}
      >
        <div class="linha-revisao">
          <select
            aria-label="Guardar ou retirar"
            value={mov.tipo}
            onChange={({ currentTarget: { value: v } }) => setMov((a) => ({ ...a, tipo: v }))}
          >
            <option value="guardar">Guardei</option>
            <option value="retirar">Retirei</option>
          </select>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Valor"
            placeholder="Valor"
            value={mov.valor}
            onInput={({ currentTarget: { value: v } }) => setMov((a) => ({ ...a, valor: v }))}
          />
        </div>
        <div class="linha-revisao">
          <input
            type="date"
            aria-label="Data"
            value={mov.data}
            onInput={({ currentTarget: { value: v } }) => setMov((a) => ({ ...a, data: v }))}
          />
          <input
            type="text"
            aria-label="Nota"
            placeholder="Nota (opcional)"
            maxLength={120}
            value={mov.nota}
            onInput={({ currentTarget: { value: v } }) => setMov((a) => ({ ...a, nota: v }))}
          />
        </div>
        <button type="submit" class="principal" disabled={acao.ocupado}>
          Registrar
        </button>
      </form>

      {movimentos.length > 0 && (
        <ul class="lista-financas">
          {movimentos.map((v) => (
            <li key={v.id} class="lancamento">
              <p class="cabeca">
                <span class="descricao">
                  {v.descricao ?? v.nota ?? (v.inicial ? 'Já guardado ao criar' : v.valor > 0 ? 'Guardado' : 'Retirado')}
                </span>
                <span class={v.valor > 0 ? 'valor entrada' : 'valor'}>{dinheiro(v.valor)}</span>
              </p>
              <p class="dica">
                {dataBr(v.data)}
                {v.lancamentoId !== null && ' · do extrato'}{' '}
                <button
                  type="button"
                  class="link"
                  disabled={acao.ocupado}
                  onClick={() =>
                    void acao.agir(async () => {
                      await apagarMovimento(banco, v.id);
                      return v.lancamentoId !== null ? 'Desligado da meta. O lançamento continua no extrato.' : 'Registro apagado.';
                    })
                  }
                >
                  {v.lancamentoId !== null ? 'desligar' : 'apagar'}
                </button>
              </p>
            </li>
          ))}
        </ul>
      )}

      {editando ? (
        <form
          class="formulario-financas"
          onSubmit={(e) => {
            e.preventDefault();
            void acao
              .agir(async () => {
                await editarMeta(banco, meta.id, editando);
                return 'Meta salva.';
              })
              .then((deu) => deu && setEditando(null));
          }}
        >
          <CamposDaMeta f={editando} mudar={(c) => setEditando((a) => a && { ...a, ...c })} comGuardado={false} />
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setEditando(null)}>
              Cancelar
            </button>
            <button type="submit" class="principal" disabled={acao.ocupado}>
              Salvar
            </button>
          </div>
        </form>
      ) : (
        <div class="botoes">
          <button
            type="button"
            class="secundario"
            onClick={() => setEditando({ nome: meta.nome, alvo: paraCampo(meta.alvo), prazo: meta.prazo?.slice(0, 7) ?? '', guardado: '' })}
          >
            Editar
          </button>
          <button
            type="button"
            class="secundario"
            disabled={acao.ocupado}
            onClick={() =>
              void acao.agir(async () => {
                await arquivarMeta(banco, meta.id, !meta.arquivada);
                return meta.arquivada ? 'Meta de volta.' : 'Meta arquivada.';
              })
            }
          >
            {meta.arquivada ? 'Desarquivar' : 'Arquivar'}
          </button>
          <button
            type="button"
            class="secundario perigo"
            disabled={acao.ocupado}
            onClick={() => {
              if (!confirm(`Apagar a meta “${meta.nome}” e o histórico dela? Os lançamentos do extrato continuam.`)) return;
              void acao.agir(async () => {
                await apagarMeta(banco, meta.id);
                return 'Meta apagada.';
              });
            }}
          >
            Apagar
          </button>
        </div>
      )}
    </div>
  );
}

function CartaoDaMeta({ banco, meta, dia, acao }: { banco: Banco; meta: ProgressoMeta; dia: string; acao: ReturnType<typeof useAcao> }) {
  const [aberta, setAberta] = useState(false);
  return (
    <li class="cartao-financas">
      <p class="cabeca">
        <button type="button" class="link descricao" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
          {meta.nome}
        </button>
        <span class="valor">
          {dinheiro(meta.guardado)} de {dinheiro(meta.alvo)}
        </span>
      </p>
      <progress class="barra-nivel" max={100} value={meta.porcento} aria-label={`${meta.nome}: ${meta.porcento}%`} />
      <p class="dica">
        {meta.porcento}% · {situacao(meta)}
      </p>
      {aberta && <Detalhe banco={banco} meta={meta} dia={dia} acao={acao} />}
    </li>
  );
}

/** Metas: quanto juntar, até quando, e o que já foi guardado (à mão ou pelos aportes do extrato). */
export function Metas({ banco, dia }: { banco: Banco; dia: string }) {
  const [metas, setMetas] = useState<ProgressoMeta[] | null>(null);
  const [arquivadas, setArquivadas] = useState<ProgressoMeta[]>([]);
  const [investimentos, setInvestimentos] = useState<LancamentoDeInvestimento[]>([]);
  const [nova, setNova] = useState<Formulario | null>(null);
  const [ligarEm, setLigarEm] = useState<Record<number, number>>({});

  async function carregar() {
    const [m, a, i] = await Promise.all([
      listarMetas(banco, dia),
      listarMetas(banco, dia, { arquivadas: true }),
      listarInvestimentosSemMeta(banco),
    ]);
    setMetas(m);
    setArquivadas(a);
    setInvestimentos(i);
  }
  const acao = useAcao(carregar);

  useEffect(() => {
    void carregar();
  }, [banco, dia]);

  if (metas === null) return <p class="dica">Carregando…</p>;
  return (
    <section aria-label="Metas">
      {metas.length === 0 && !nova && <p class="vazio">Nenhuma meta ainda. Uma reserva, uma viagem, uma troca de carro…</p>}
      {metas.length > 0 && (
        <ul class="lista-financas">
          {metas.map((m) => (
            <CartaoDaMeta key={m.id} banco={banco} meta={m} dia={dia} acao={acao} />
          ))}
        </ul>
      )}

      {nova ? (
        <form
          class="formulario-financas cartao-financas"
          aria-label="Nova meta"
          onSubmit={(e) => {
            e.preventDefault();
            void acao
              .agir(async () => {
                await criarMeta(banco, nova, dia);
                return `Meta “${nova.nome.trim()}” criada.`;
              })
              .then((deu) => deu && setNova(null));
          }}
        >
          <CamposDaMeta f={nova} mudar={(c) => setNova((a) => a && { ...a, ...c })} comGuardado />
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setNova(null)}>
              Cancelar
            </button>
            <button type="submit" class="principal" disabled={acao.ocupado}>
              Criar meta
            </button>
          </div>
        </form>
      ) : (
        <div class="botoes">
          <button type="button" class="principal" onClick={() => setNova(VAZIO)}>
            Nova meta
          </button>
        </div>
      )}

      {investimentos.length > 0 && metas.length > 0 && (
        <>
          <h2>Aportes e resgates sem meta</h2>
          <p class="dica">Ligue um aporte do extrato a uma meta e ele conta como guardado; um resgate conta como retirado.</p>
          <ul class="lista-financas">
            {investimentos.map((l) => (
              <li key={l.id} class="cartao-financas">
                <p class="cabeca">
                  <span class="descricao">{l.descricao}</span>
                  <span class={l.valor > 0 ? 'valor entrada' : 'valor'}>{dinheiro(l.valor)}</span>
                </p>
                <p class="dica">
                  {dataBr(l.data)} · {l.conta} · {l.categoria}
                </p>
                <div class="linha-revisao">
                  <select
                    aria-label={`Meta para ${l.descricao}`}
                    value={String(ligarEm[l.id] ?? metas[0]?.id ?? '')}
                    onChange={({ currentTarget: { value: v } }) => setLigarEm((a) => ({ ...a, [l.id]: Number(v) }))}
                  >
                    {metas.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    class="secundario"
                    disabled={acao.ocupado}
                    onClick={() =>
                      void acao.agir(async () => {
                        const metaId = ligarEm[l.id] ?? metas[0]?.id;
                        if (metaId === undefined) return null;
                        await ligarLancamento(banco, l.id, metaId);
                        return `Ligado a “${metas.find((m) => m.id === metaId)?.nome ?? ''}”.`;
                      })
                    }
                  >
                    Ligar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {arquivadas.length > 0 && (
        <details class="arquivadas">
          <summary>{plural(arquivadas.length, 'meta arquivada', 'metas arquivadas')}</summary>
          <ul class="lista-financas">
            {arquivadas.map((m) => (
              <CartaoDaMeta key={m.id} banco={banco} meta={m} dia={dia} acao={acao} />
            ))}
          </ul>
        </details>
      )}
      <Retorno mensagem={acao.mensagem} erro={acao.erro} />
    </section>
  );
}
