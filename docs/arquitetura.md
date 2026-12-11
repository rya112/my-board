# Arquitetura: local-first no Android

Decisão de dezembro de 2026. Substitui o desenho anterior (servidor em casa com Docker, Postgres, Tailscale e bot do Telegram).

## Por quê

- **Privacidade.** Conversas com bots do Telegram não têm criptografia de ponta a ponta: tarefas, ideias e resumos passariam pelos servidores do Telegram. Num app local, nada sai do aparelho por padrão.
- **Facilidade.** Quem não é de TI não deveria ter que manter servidor, rede, certificados e backup de banco. O app se instala como qualquer outro.
- **Menos peças.** Sem servidor não há porta exposta, credencial de banco, imagem Docker nem atualização de sistema para cuidar.

Não existe "modo avançado" com servidor: o código do servidor e do bot sai do repositório.

## Como fica

| Peça | Como |
|---|---|
| App | O frontend em Preact, empacotado com Capacitor para Android |
| Dados | SQLite dentro do app; a lógica de `core` roda no aparelho |
| Lembretes | Notificações agendadas no próprio celular, sem serviço de push ([avisos](avisos.md)) |
| Captura | Regras locais; IA opcional com a chave da própria pessoa ([IA](ia.md)) |
| Agenda | Calendário do aparelho (as contas que o celular já sincroniza), só leitura e sem OAuth ([agenda](agenda.md)) |
| Rotina | Blocos que se repetem, num calendário "Rotina" local que o app cria e é o único em que escreve ([rotina](rotina.md)) |
| Backup | Arquivo criptografado com senha, guardado onde a pessoa quiser ([backup](backup.md)) |
| Subprojetos | Finanças e viagens dentro do app, cada um com o próprio banco, ligados só por quem usa ([subprojetos](subprojetos.md)) |
| Distribuição | APK assinado no GitHub Releases, com checksum e certificado para conferir ([versões](release.md)); F-Droid e Play Store depois |
| Vários aparelhos e família | Depois: sincronização com criptografia de ponta a ponta |

## O que sai do aparelho

| Dado | Para onde | Quando |
|---|---|---|
| Nada | — | Uso padrão |
| Texto de uma captura e a data de hoje | Anthropic (API) | Só com a IA ligada e a chave da pessoa; pela API, os dados não são usados para treino por padrão |
| Arquivo de backup | Onde a pessoa escolher | Só quando ela exporta; vai criptografado |
| Eventos da agenda | Não saem: continuam nas contas do aparelho (Google, Outlook…) | O app só lê o que o celular já tem, não grava e não põe no backup |

O backup automático do Android (que copia dados de apps para o Google Drive sem criptografia de ponta a ponta) fica desligado para o app.

O APK tem a permissão de internet só por causa da captura com IA. Quem acessa a rede é o lado nativo, e só para `api.anthropic.com`, por HTTPS. O WebView, onde roda a interface, não acessa rede nenhuma. Detalhes em [IA](ia.md).

As outras são as da agenda: leitura (`READ_CALENDAR`), pedida só quando a pessoa liga a agenda, e escrita (`WRITE_CALENDAR`), pedida só quando ela liga a rotina. O app escreve só no calendário "Rotina", que ele mesmo cria numa conta local. Detalhes em [agenda](agenda.md) e [rotina](rotina.md).

## Banco do aparelho

SQLite pelo plugin `@capacitor-community/sqlite`, com migrações versionadas em `PRAGMA user_version` (`packages/app/src/banco/migracoes.ts`). O mesmo código roda nos testes sobre o `node:sqlite`.

**Sem SQLCipher por enquanto.** Os dados ficam na área privada do app, que nenhum outro app lê e que o Android criptografa com a chave do aparelho (file-based encryption, obrigatória desde o Android 10). Com o backup na nuvem desligado, a criptografia própria protegeria só contra quem já tem o celular desbloqueado com acesso de root, ao custo de mais uma chave para guardar e recuperar. Volta à mesa se a sincronização (#42) ou um caso concreto pedir.

## Princípios

Lições de agentes pessoais na nuvem, como o Muse da Meta (VM na nuvem do fornecedor, treino ligado por padrão, ações em massa e "sempre permitir" causando incidentes):

1. **Os dados são da pessoa e ficam com ela.** Nada de telemetria, analytics ou SDK de terceiros.
2. **A IA propõe, a pessoa confirma.** Nenhuma ação da IA acontece sem confirmação; não existe "sempre permitir".
3. **Permissão mínima.** Cada permissão do Android é pedida na hora em que é usada, com o motivo; a agenda só lê, e a escrita vem só com a rotina, presa ao calendário dela.
4. **Ações em lote pedem confirmação extra**, com a contagem do que vai mudar, e podem ser desfeitas.
5. **Segredos no cofre do sistema.** A chave da IA fica no Android Keystore, nunca em texto puro.

## Limites conhecidos

- Os lembretes ficam no celular; no computador não há app por enquanto. Os limites dos avisos (fuso, bateria) estão em [avisos](avisos.md).
- iOS fica para depois (a distribuição custa US$ 99/ano).
- Sem sincronização, cada aparelho tem os seus dados; o backup é a forma de levar para um celular novo.
