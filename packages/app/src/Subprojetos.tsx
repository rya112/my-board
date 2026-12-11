import { type IdSubprojeto, PODE_COMPARTILHAR } from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import type { EstadoDoSubprojeto, Subprojetos as Gerenciador } from './subprojetos.ts';

const SAUDE: Record<'ok' | 'atencao' | 'erro', string> = { ok: '✅', atencao: '⚠️', erro: '❌' };

/** A aba de cada subprojeto, quando ligado. */
const ROTAS: Readonly<Partial<Record<IdSubprojeto, string>>> = { finance: '#financas' };

/** Ligar e desligar os subprojetos (#18). Os dois desligados é o padrão, e o app funciona igual. */
export function Subprojetos({ subprojetos }: { subprojetos: Gerenciador }) {
  const [estados, setEstados] = useState<EstadoDoSubprojeto[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    try {
      setEstados(await subprojetos.estados());
    } catch {
      setErro('Não foi possível ler os subprojetos.');
    }
  }

  useEffect(() => {
    void carregar();
  }, [subprojetos]);

  async function ligar(e: EstadoDoSubprojeto) {
    setOcupado(true);
    setErro(null);
    try {
      await subprojetos.ligar(e.descricao.id, !e.ligado);
      setMensagem(
        e.ligado
          ? `${e.descricao.nome} desligado. Os dados dele continuam no celular, mas saem da tela Hoje e do backup.`
          : `${e.descricao.nome} ligado.`,
      );
    } catch {
      setMensagem(null);
      setErro('Não foi possível salvar.');
    }
    setOcupado(false);
    await carregar();
  }

  return (
    <main class="avisos">
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Subprojetos</h1>
      <p>
        Partes maiores do My Board, cada uma com os próprios dados, guardados à parte no celular. Ligue só as que você usa: desligadas, elas
        não aparecem na tela Hoje nem entram no backup.
      </p>
      {estados === null ? (
        <p class={erro ? 'erro' : 'dica'}>{erro ?? 'Carregando…'}</p>
      ) : estados.length === 0 ? (
        <p class="dica">Nenhum subprojeto nesta versão. Finanças (ex-Jatobá) e viagens (ex-Partiu) chegam nas próximas.</p>
      ) : (
        estados.map((e) => (
          <section key={e.descricao.id} class="estado-avisos" aria-label={e.descricao.nome}>
            <p class="estado-avisos-texto">
              <strong>
                {e.descricao.nome} {e.ligado ? 'ligado' : 'desligado'}.
              </strong>{' '}
              {e.descricao.resumo}
            </p>
            {e.saude && (
              <p class="dica">
                {SAUDE[e.saude.estado]} {e.saude.mensagem}
              </p>
            )}
            {!PODE_COMPARTILHAR[e.descricao.id] && <p class="dica">Nunca é compartilhado com ninguém.</p>}
            <div class="acoes-subprojeto">
              {e.ligado && ROTAS[e.descricao.id] && (
                <a class="principal" href={ROTAS[e.descricao.id]}>
                  Abrir {e.descricao.nome}
                </a>
              )}
              <button type="button" class={e.ligado ? 'secundario' : ''} disabled={ocupado} onClick={() => void ligar(e)}>
                {e.ligado ? `Desligar ${e.descricao.nome}` : `Ligar ${e.descricao.nome}`}
              </button>
            </div>
          </section>
        ))
      )}
      {estados !== null && erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      {mensagem && (
        <p class="aviso-captura" role="status">
          {mensagem}
        </p>
      )}
    </main>
  );
}
