import {
  abrirBackup,
  type ConfigBackup,
  type ConteudoBackup,
  cifrarBackup,
  diaCurto,
  diaNoFuso,
  ErroBackup,
  MIN_SENHA,
  resumirBackup,
  validarSenha,
} from '@my-board/core';
import { useEffect, useState } from 'preact/hooks';
import { enviarArquivo } from './compartilhar.ts';
import type { Dados } from './dados.ts';

/** Um backup tem só texto; bem acima disso, não é um backup do My Board. */
const MAX_ARQUIVO = 20 * 1024 * 1024;

const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const hojeNoAparelho = () => diaNoFuso(new Date(), fuso());

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

interface Aberto {
  readonly conteudo: ConteudoBackup;
  readonly descricao: string;
}

/** Fazer e restaurar o backup criptografado, e o lembrete semanal. */
export function Backup({ dados }: { dados: Dados }) {
  const [config, setConfig] = useState<ConfigBackup | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const [senha, setSenha] = useState('');
  const [repetida, setRepetida] = useState('');

  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senhaArquivo, setSenhaArquivo] = useState('');
  const [aberto, setAberto] = useState<Aberto | null>(null);

  useEffect(() => {
    dados.configBackup().then(setConfig, () => setErro('Não foi possível abrir a configuração do backup.'));
  }, [dados]);

  async function ocupar(texto: string, fazer: () => Promise<void>) {
    setErro(null);
    setMensagem(null);
    setOcupado(texto);
    try {
      await fazer();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  function criar() {
    const invalida = validarSenha(senha);
    if (invalida) return setErro(invalida);
    if (senha !== repetida) return setErro('As duas senhas não são iguais.');
    void ocupar('Criptografando…', async () => {
      const texto = await cifrarBackup(await dados.exportar(), senha);
      const hoje = hojeNoAparelho();
      await enviarArquivo(`my-board-${hoje}.myboard`, texto, 'Guardar o backup');
      const novo = { ...(config ?? (await dados.configBackup())), ultimo: hoje };
      await dados.salvarConfigBackup(novo);
      setConfig(novo);
      setSenha('');
      setRepetida('');
      setMensagem(
        'Backup criado. Escolha onde guardar: Drive, e-mail ou o computador. Guarde também a senha: sem ela, ninguém abre o arquivo.',
      );
    });
  }

  function abrir() {
    if (!arquivo) return setErro('Escolha o arquivo do backup.');
    if (arquivo.size > MAX_ARQUIVO) return setErro('Este arquivo não é um backup do My Board.');
    void ocupar('Abrindo o backup…', async () => {
      let conteudo: ConteudoBackup;
      try {
        conteudo = await abrirBackup(await arquivo.text(), senhaArquivo);
      } catch (e) {
        // Os motivos de ErroBackup já vêm com a mensagem para a tela.
        throw e instanceof ErroBackup ? e : new Error('Não foi possível ler o arquivo.');
      }
      const backup = resumirBackup(conteudo);
      const [hoje, ideias] = await Promise.all([dados.hoje(), dados.ideias()]);
      const abertas = hoje.abertas.length + hoje.proximas.length + hoje.semPrazo.length;
      const quando = diaCurto(diaNoFuso(new Date(backup.exportadoEm), fuso()));
      setAberto({
        conteudo,
        descricao:
          `O backup de ${quando} tem ${plural(backup.tarefas, 'tarefa aberta', 'tarefas abertas')} e ` +
          `${plural(backup.ideias, 'ideia', 'ideias')}. Restaurar apaga o que está no app agora ` +
          `(${plural(abertas, 'tarefa aberta', 'tarefas abertas')} e ${plural(ideias.length, 'ideia', 'ideias')}) ` +
          'e põe o backup no lugar.',
      });
    });
  }

  function restaurar(a: Aberto) {
    void ocupar('Restaurando…', async () => {
      await dados.restaurar(a.conteudo);
      setAberto(null);
      setArquivo(null);
      setSenhaArquivo('');
      setConfig(await dados.configBackup());
      setMensagem('Backup restaurado.');
    });
  }

  async function lembrete(ligado: boolean) {
    if (!config) return;
    const novo = { ...config, lembrete: ligado };
    try {
      await dados.salvarConfigBackup(novo);
      setConfig(novo);
    } catch {
      setErro('Não foi possível salvar o lembrete.');
    }
  }

  return (
    <main class="backup">
      <a class="voltar" href="#hoje">
        ← Hoje
      </a>
      <h1>Backup</h1>
      <p>
        Tudo do My Board fica só neste celular. O backup é um arquivo com todas as tarefas, ideias e configurações, criptografado com uma
        senha sua. Guarde o arquivo fora do celular (Drive, e-mail, computador) e a senha no seu gerenciador de senhas: sem ela, ninguém
        abre o backup, nem você.
      </p>
      {config && (
        <p class="dica">{config.ultimo ? `Último backup: ${diaCurto(config.ultimo)}.` : 'Nenhum backup feito neste celular ainda.'}</p>
      )}

      {erro && (
        <p class="erro" role="alert">
          {erro}
        </p>
      )}
      <p class="aviso-captura" role="status">
        {ocupado ?? mensagem}
      </p>

      <form
        class="config-avisos"
        onSubmit={(e) => {
          e.preventDefault();
          criar();
        }}
      >
        <h2>Fazer backup</h2>
        <label class="rotulo-aviso" for="backup-senha">
          Senha (pelo menos {MIN_SENHA} caracteres)
        </label>
        <input
          id="backup-senha"
          type="password"
          autoComplete="new-password"
          value={senha}
          onInput={(e) => setSenha(e.currentTarget.value)}
        />
        <label class="rotulo-aviso" for="backup-senha-repetida">
          A mesma senha de novo
        </label>
        <input
          id="backup-senha-repetida"
          type="password"
          autoComplete="new-password"
          value={repetida}
          onInput={(e) => setRepetida(e.currentTarget.value)}
        />
        <button type="submit" class="principal" disabled={ocupado !== null}>
          Criar backup
        </button>
      </form>

      <form
        class="config-avisos"
        onSubmit={(e) => {
          e.preventDefault();
          abrir();
        }}
      >
        <h2>Restaurar</h2>
        <label class="rotulo-aviso" for="backup-arquivo">
          Arquivo do backup (.myboard)
        </label>
        <input
          id="backup-arquivo"
          type="file"
          onChange={(e) => {
            setArquivo(e.currentTarget.files?.[0] ?? null);
            setAberto(null);
          }}
        />
        <label class="rotulo-aviso" for="backup-senha-arquivo">
          Senha do backup
        </label>
        <input
          id="backup-senha-arquivo"
          type="password"
          autoComplete="current-password"
          value={senhaArquivo}
          onInput={(e) => {
            setSenhaArquivo(e.currentTarget.value);
            setAberto(null);
          }}
        />
        {!aberto && (
          <button type="submit" class="secundario" disabled={ocupado !== null}>
            Abrir backup
          </button>
        )}
      </form>

      {aberto && (
        <section class="proposta" aria-label="Confirmar restauração">
          <p class="proposta-texto">{aberto.descricao}</p>
          <div class="botoes">
            <button type="button" class="secundario" onClick={() => setAberto(null)}>
              Cancelar
            </button>
            <span class="espaco" />
            <button type="button" class="perigo" disabled={ocupado !== null} onClick={() => restaurar(aberto)}>
              Restaurar
            </button>
          </div>
        </section>
      )}

      {config && (
        <>
          <h2>Lembrete</h2>
          <label class="opcao">
            <input type="checkbox" class="radio" checked={config.lembrete} onChange={(e) => void lembrete(e.currentTarget.checked)} />
            Lembrar na tela Hoje quando fizer uma semana sem backup
          </label>
        </>
      )}
    </main>
  );
}
