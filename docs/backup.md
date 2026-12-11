# Backup

O My Board guarda tudo só no celular, então o backup é a forma de não perder os dados e de levá-los para um celular novo. O backup é um arquivo criptografado com uma senha que só a pessoa conhece. O app não guarda a senha, e não existe recuperação: sem a senha, ninguém abre o arquivo.

## Como usar

Em **💾 Backup**, no rodapé da tela Hoje:

- **Fazer backup:** digite a senha duas vezes (pelo menos 8 caracteres). O app cria o arquivo `my-board-AAAA-MM-DD.myboard` e abre a tela de compartilhar do Android, para guardar no Drive, mandar por e-mail ou passar para o computador.
- **Restaurar:** escolha o arquivo e digite a senha. O app abre o backup, mostra quantas tarefas e ideias ele tem e quantas há no app agora, e só troca tudo depois da confirmação.
- **Lembrete:** ligado por padrão. Quando passa uma semana sem backup (ou uma semana desde o primeiro uso, se nunca houve backup), a tela Hoje mostra um aviso com o link. Não usa notificação.

## O que protege

- **Senha errada, arquivo corrompido ou que não é backup:** o app avisa e não muda nada.
- **Backup aberto, mas recusado pelo banco:** por exemplo, um valor fora do formato ou uma conclusão de uma tarefa que não existe. A restauração roda numa transação só e é desfeita inteira.
- **Cabeçalho adulterado:** a abertura falha. Isso vale para as iterações, o sal ou a versão.

## Formato (versão 1)

O arquivo é um JSON em UTF-8:

```json
{
 "formato": "my-board-backup",
 "versao": 1,
 "kdf": { "nome": "PBKDF2-SHA256", "iteracoes": 600000, "sal": "<base64, 16 bytes>" },
 "cifra": { "nome": "AES-256-GCM", "iv": "<base64, 12 bytes>" },
 "dados": "<base64: texto cifrado seguido da etiqueta de 16 bytes>"
}
```

- **Chave:** PBKDF2-HMAC-SHA256 sobre a senha normalizada em NFC (UTF-8), com o sal e as iterações do cabeçalho, gerando 256 bits. As 600 mil iterações seguem a recomendação da OWASP de 2023. Ao abrir, o app aceita de 100 mil a 10 milhões.
- **Cifra:** AES-256-GCM com o IV do cabeçalho. Sal e IV são novos a cada backup.
- **Dado autenticado (AAD):** os bytes UTF-8 de `JSON.stringify({formato, versao, kdf: {nome, iteracoes, sal}, cifra: {nome, iv}})`, exatamente nessa ordem de chaves e sem espaços.
- **Texto claro:** um JSON assim:

```json
{
 "app": "my-board",
 "esquema": 5,
 "exportadoEm": "2026-12-09T12:00:00.000Z",
 "tabelas": {
  "tarefas": [{ "id": "…", "titulo": "…", "prazo": "2026-12-10", "estado": "aberta", "…": "…" }],
  "conclusoes": [],
  "xp_lancamentos": [],
  "semanas": [],
  "ideias": [],
  "configuracoes": []
 }
}
```

Com algum [subprojeto](subprojetos.md) ligado, o JSON ganha também `"subprojetos": { "finance": { "esquema": 1, "tabelas": { … } } }`, um bloco por subprojeto ligado, cada um com o esquema do banco dele. Sem nenhum ligado, a chave não aparece.

`esquema` é o `PRAGMA user_version` do banco que gerou o backup. Cada tabela vem como uma lista de linhas, com os nomes de coluna do banco ([migrações](../packages/app/src/banco/migracoes.ts)) e valores texto, número ou nulo.

Dá para abrir um backup fora do app com qualquer biblioteca que tenha PBKDF2 e AES-GCM: o código de referência é [`packages/core/src/backup.ts`](../packages/core/src/backup.ts), que usa só a Web Crypto.

## Compatibilidade

- **`versao`** é a do envelope (cabeçalho e cifra). Um app mais antigo recusa versão maior, pedindo para atualizar. Um app novo continua abrindo as versões antigas.
- **`esquema`** é a do conteúdo. O app restaura backups do seu esquema e dos anteriores, convertidos passo a passo (`converterBackup`, em [`migracoes.ts`](../packages/app/src/banco/migracoes.ts)). Backup de esquema mais novo é recusado, pedindo para atualizar o app. Cada bloco de subprojeto segue a mesma regra com o esquema do banco dele, e um bloco de subprojeto que o app não tem também faz o backup ser recusado ([subprojetos](subprojetos.md#backup)).

| Esquema | O que mudou | Backup anterior, ao restaurar |
|---|---|---|
| 1 | Tarefas, conclusões, ideias e configurações | — |
| 2 | Livro-razão do XP (`xp_lancamentos`, [XP](xp.md)) | Entra com o livro vazio: conclusões antigas não rendem XP retroativo |
| 3 | Semanas fechadas (`semanas`, [semana cumprida](semana.md)) | Entra sem semanas fechadas: a sequência começa quando a semana for ligada |
| 4 | Resgates da loja (`xp_lancamentos.descricao`, [progresso](progresso.md)) | Entra igual: os lançamentos antigos ficam sem descrição |
| 5 | Missões semanais (`xp_lancamentos.missao_id`, [missões](missoes.md)) | Entra sem missões marcadas |
