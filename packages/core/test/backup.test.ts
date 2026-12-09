import { describe, expect, it } from 'vitest';
import {
  abrirBackup,
  BACKUP_PADRAO,
  type ConteudoBackup,
  cifrarBackup,
  ErroBackup,
  lembrarBackup,
  lerConfigBackup,
  MIN_ITERACOES,
  resumirBackup,
  validarSenha,
} from '../src/index.ts';

// O mínimo aceito, para o teste não demorar; o app usa ITERACOES_PBKDF2.
const rapido = { iteracoes: MIN_ITERACOES };
const SENHA = 'correto cavalo bateria';

const conteudo: ConteudoBackup = {
  app: 'my-board',
  esquema: 1,
  exportadoEm: '2026-12-09T12:00:00.000Z',
  tabelas: {
    tarefas: [
      { id: 'a', titulo: 'Pagar IPVA — ação', prazo: '2026-12-10', estado: 'aberta', notas: null },
      { id: 'b', titulo: 'Feita', prazo: null, estado: 'concluida', notas: null },
    ],
    ideias: [{ id: 'i', texto: 'Vídeo sobre RAG 💡', criada_em: '2026-12-09T12:00:00.000Z' }],
    configuracoes: [{ chave: 'avisos', valor: '{"ligados":true}', atualizada_em: 'x' }],
  },
};

async function motivo(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'abriu';
  } catch (e) {
    return e instanceof ErroBackup ? e.motivo : `outro: ${String(e)}`;
  }
}

interface Arquivo {
  versao: number;
  kdf: { nome: string; iteracoes: number };
  cifra: { iv: string };
  dados: string;
}

/** Troca um campo do arquivo (JSON) e devolve o texto. */
function mexer(texto: string, f: (a: Arquivo) => void): string {
  const a = JSON.parse(texto);
  f(a);
  return JSON.stringify(a);
}

describe('backup criptografado', () => {
  it('ida e volta: abre igual ao que entrou, com acentos e emoji', async () => {
    const arquivo = await cifrarBackup(conteudo, SENHA, rapido);
    expect(await abrirBackup(arquivo, SENHA)).toEqual(conteudo);
  });

  it('o arquivo não traz nada em claro, e cada backup sai diferente (sal e IV novos)', async () => {
    const a = await cifrarBackup(conteudo, SENHA, rapido);
    const b = await cifrarBackup(conteudo, SENHA, rapido);
    expect(a).not.toContain('IPVA');
    expect(a).not.toContain('avisos');
    expect(a).not.toBe(b);
    const cab = JSON.parse(a);
    expect(cab).toMatchObject({
      formato: 'my-board-backup',
      versao: 1,
      kdf: { nome: 'PBKDF2-SHA256', iteracoes: MIN_ITERACOES },
      cifra: { nome: 'AES-256-GCM' },
    });
    expect(Object.keys(cab)).toEqual(['formato', 'versao', 'kdf', 'cifra', 'dados']);
  });

  it('o padrão usa 600 mil iterações', async () => {
    const arquivo = await cifrarBackup(conteudo, SENHA);
    expect(JSON.parse(arquivo).kdf.iteracoes).toBe(600_000);
  });

  it('senha errada: motivo "senha"', async () => {
    const arquivo = await cifrarBackup(conteudo, SENHA, rapido);
    expect(await motivo(abrirBackup(arquivo, 'outra senha qualquer'))).toBe('senha');
  });

  it('a senha é normalizada (é composto ou decomposto dá no mesmo)', async () => {
    const arquivo = await cifrarBackup(conteudo, 'senha com é composto', rapido);
    expect(await abrirBackup(arquivo, 'senha com é composto')).toEqual(conteudo);
  });

  it('dados cifrados corrompidos ou cabeçalho adulterado: não abre', async () => {
    const arquivo = await cifrarBackup(conteudo, SENHA, rapido);
    // Troca um caractere no meio dos dados cifrados.
    const dadosTrocados = mexer(arquivo, (a) => {
      const d: string = a.dados;
      a.dados = `${d.slice(0, 10)}${d[10] === 'A' ? 'B' : 'A'}${d.slice(11)}`;
    });
    expect(await motivo(abrirBackup(dadosTrocados, SENHA))).toBe('senha');
    // Trocar as iterações no cabeçalho muda a chave e o dado autenticado.
    const iteracoes = mexer(arquivo, (a) => {
      a.kdf.iteracoes = MIN_ITERACOES + 1;
    });
    expect(await motivo(abrirBackup(iteracoes, SENHA))).toBe('senha');
    const truncado = arquivo.slice(0, arquivo.length / 2);
    expect(await motivo(abrirBackup(truncado, SENHA))).toBe('formato');
  });

  it('não é backup, ou parâmetros fora do aceito: motivo "formato"', async () => {
    const arquivo = await cifrarBackup(conteudo, SENHA, rapido);
    expect(await motivo(abrirBackup('olá', SENHA))).toBe('formato');
    expect(await motivo(abrirBackup('{"formato":"outro"}', SENHA))).toBe('formato');
    expect(
      await motivo(
        abrirBackup(
          mexer(arquivo, (a) => {
            a.kdf.iteracoes = 1000;
          }),
          SENHA,
        ),
      ),
    ).toBe('formato');
    expect(
      await motivo(
        abrirBackup(
          mexer(arquivo, (a) => {
            a.kdf.iteracoes = 1e9;
          }),
          SENHA,
        ),
      ),
    ).toBe('formato');
    expect(
      await motivo(
        abrirBackup(
          mexer(arquivo, (a) => {
            a.cifra.iv = 'AAAA';
          }),
          SENHA,
        ),
      ),
    ).toBe('formato');
    expect(
      await motivo(
        abrirBackup(
          mexer(arquivo, (a) => {
            a.kdf.nome = 'MD5';
          }),
          SENHA,
        ),
      ),
    ).toBe('formato');
    expect(
      await motivo(
        abrirBackup(
          mexer(arquivo, (a) => {
            a.dados = '***';
          }),
          SENHA,
        ),
      ),
    ).toBe('formato');
  });

  it('feito por um app mais novo: motivo "versao"', async () => {
    const arquivo = await cifrarBackup(conteudo, SENHA, rapido);
    expect(
      await motivo(
        abrirBackup(
          mexer(arquivo, (a) => {
            a.versao = 2;
          }),
          SENHA,
        ),
      ),
    ).toBe('versao');
  });

  it('senha curta é recusada já ao cifrar', async () => {
    expect(validarSenha('1234567')).toMatch(/8 caracteres/);
    expect(validarSenha('12345678')).toBeNull();
    await expect(cifrarBackup(conteudo, 'curta', rapido)).rejects.toThrow(/8 caracteres/);
  });

  it('resumo para a confirmação: tarefas abertas e ideias', () => {
    expect(resumirBackup(conteudo)).toEqual({ tarefas: 1, ideias: 1, exportadoEm: '2026-12-09T12:00:00.000Z' });
  });
});

describe('lembrete de backup', () => {
  it('lê o que estiver gravado com padrões seguros', () => {
    expect(lerConfigBackup(undefined)).toEqual(BACKUP_PADRAO);
    expect(lerConfigBackup({ lembrete: false, ultimo: '2026-12-01', desde: 'ontem' })).toEqual({
      lembrete: false,
      ultimo: '2026-12-01',
      desde: null,
    });
  });

  it('lembra a partir de 7 dias do último backup (ou do primeiro uso)', () => {
    const c = { lembrete: true, ultimo: '2026-12-02', desde: '2026-11-01' };
    expect(lembrarBackup(c, '2026-12-08', true)).toBeNull();
    expect(lembrarBackup(c, '2026-12-09', true)).toBe(7);
    expect(lembrarBackup({ ...c, ultimo: null }, '2026-12-09', true)).toBe(38);
    expect(lembrarBackup({ ...c, ultimo: null, desde: null }, '2026-12-09', true)).toBeNull();
  });

  it('não lembra com o lembrete desligado nem sem dados', () => {
    const c = { lembrete: true, ultimo: '2026-11-01', desde: null };
    expect(lembrarBackup({ ...c, lembrete: false }, '2026-12-09', true)).toBeNull();
    expect(lembrarBackup(c, '2026-12-09', false)).toBeNull();
  });
});
