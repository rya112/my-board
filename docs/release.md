# Versões publicadas

As versões do My Board saem em [GitHub Releases](https://github.com/rya112/my-board/releases), como um APK assinado. Cada versão traz o APK, o arquivo `.sha256` com o checksum e notas que repetem o checksum e a impressão digital do certificado de assinatura. F-Droid e Play Store ficam para depois.

## Instalar

1. Baixe `my-board-X.Y.Z.apk` da versão mais nova.
2. Confira o checksum e, de preferência, o certificado (veja abaixo).
3. Abra o APK no celular. O Android pede para permitir a instalação pelo navegador ou pelo gerenciador de arquivos.

Depois da primeira instalação, o Android só aceita atualizações assinadas pela mesma chave. Um APK adulterado e assinado por outra pessoa é recusado por cima do app instalado.

## Conferir o APK

**Checksum.** Compare o resultado com o SHA-256 das notas da versão e do arquivo `.sha256`:

| Sistema | Comando |
| --- | --- |
| Windows | `certutil -hashfile my-board-X.Y.Z.apk SHA256` |
| macOS | `shasum -a 256 my-board-X.Y.Z.apk` |
| Linux | `sha256sum -c my-board-X.Y.Z.apk.sha256` |

O checksum mostra que o download chegou inteiro e é o arquivo publicado. Ele não prova quem assinou: quem trocasse o APK no GitHub trocaria o checksum junto. Quem prova é o certificado.

**Certificado.** Com o `apksigner` do Android SDK (pasta `build-tools`):

```bash
apksigner verify --print-certs my-board-X.Y.Z.apk
```

A linha `certificate SHA-256 digest` (o começo dela muda com a versão do `apksigner`) precisa ser igual a [`.github/release-certificate.sha256`](../.github/release-certificate.sha256), o mesmo valor que aparece nas notas de todas as versões. Esse valor não muda de uma versão para outra. Se mudar, não instale.

## Saber se há versão nova

O app não procura atualizações sozinho. A única conexão dele é a leitura das tarefas do Google, depois de vinculado (veja [tarefas do Google](google-tasks.md)). No rodapé da tela Hoje, o número da versão é um link para a página de versões, que abre no navegador quando a pessoa toca nele. O app não manda nada nesse toque; o navegador só abre a página do GitHub.

Uma verificação automática, que a pessoa ligaria se quisesse, pode vir depois. Ela seria uma segunda conexão, com o GitHub.

## Quem usava o APK de teste

O APK dos PRs (artefato `my-board-debug-apk` do CI) é assinado com uma chave de depuração fixa, guardada no segredo `MYBOARD_DEBUG_KEYSTORE_B64` (criado por `scripts/create-debug-key.sh`). Por isso o APK de um PR instala por cima do de outro. O APK publicado usa outra chave, e o Android não o instala por cima do de teste. Para trocar:

1. Se o app de teste era o antigo, com tarefas próprias, anote o que ainda quiser delas: a versão nova não as lê, e desinstalar apaga tudo. Se a rotina estava ligada, desligue em **🔁 Rotina** antes, para tirar o calendário "Rotina" do celular.
2. Desinstale o app de teste.
3. Instale o APK publicado, ligue a agenda e vincule o Google de novo. O certificado é outro, e precisa do próprio cliente Android no Google Cloud ([tarefas do Google](google-tasks.md#configurar-o-google-cloud-uma-vez)).

## Para quem publica

### Uma vez: a chave de assinatura

A chave fica fora do repositório. As cópias são duas: uma no gerenciador de senhas e outra como segredo do GitHub. Sem ela não há como publicar atualizações que o Android aceite, e quem já instalou teria de desinstalar.

1. Crie a chave. O script roda o `keytool` num contêiner do JDK, então precisa só do Docker:

   ```bash
   bash scripts/create-signing-key.sh   # padrão: ~/my-board-release.p12
   ```

   O script pede a senha, cria um PKCS12 com RSA 4096 (alias `myboard`, validade de uns 27 anos) e grava a impressão digital do certificado em `.github/release-certificate.sha256`.
2. Guarde o arquivo `.p12` e a senha no gerenciador de senhas.
3. Cadastre os segredos no ambiente `release` do repositório. O script se oferece para fazer isso com o `gh`. Para fazer à mão:

   ```bash
   base64 -w0 ~/my-board-release.p12 | gh secret set MYBOARD_KEYSTORE_B64 --env release
   gh secret set MYBOARD_KEYSTORE_SENHA --env release
   ```

4. Faça commit de `.github/release-certificate.sha256` por um PR.
5. Apague a cópia local do `.p12`, se quiser: a do gerenciador de senhas basta.

O ambiente `release` (Settings → Environments) aceita só tags `v*` e pede a aprovação de quem mantém o projeto antes de cada publicação. Só jobs desse ambiente leem os segredos. PRs e o CI comum não os leem.

### A cada versão

1. Confira que a `main` está verde.
2. Crie e envie a tag no commit da `main`:

   ```bash
   git switch main && git pull
   git tag v0.1.0
   git push origin v0.1.0
   ```

3. Aprove a execução do workflow **release** na aba Actions.

O workflow ([release.yml](../.github/workflows/release.yml)) faz o seguinte:

- confere que a tag é `vX.Y.Z` e aponta para um commit da `main`;
- roda lint, typecheck e testes;
- compila do zero, sem cache;
- assina o APK e confere que o certificado é o de `.github/release-certificate.sha256`;
- confere o manifesto: só as permissões esperadas, sem backup automático, rede só por HTTPS, não depurável;
- publica o APK, o `.sha256` e as notas.

O `versionCode` vem da tag: `X*10000 + Y*100 + Z`, por isso Y e Z vão até 99. O código não é encolhido (R8 desligado), para o APK publicado rodar o mesmo código que o CI testa no emulador.

O CI de cada PR compila o mesmo APK de release, assina com uma chave descartável, confere o manifesto e abre o app no emulador.
