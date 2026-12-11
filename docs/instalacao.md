# Instalar e começar a usar

Este guia é para quem nunca instalou um app fora da Play Store. O My Board ainda não está em loja nenhuma: ele vem como um arquivo APK, baixado da página de versões do projeto no GitHub. Leva uns cinco minutos.

Precisa de um celular Android 8 ou mais novo.

## 1. Baixar o APK

1. No celular, abra a página de versões: <https://github.com/rya112/my-board/releases>.
2. Na versão mais nova (a primeira da lista), toque em **Assets** para abrir a lista de arquivos.
3. Toque no arquivo `my-board-X.Y.Z.apk` (o X.Y.Z é o número da versão). O navegador baixa o arquivo.

O navegador pode avisar que "este tipo de arquivo pode ser perigoso". O aviso aparece para qualquer APK. Toque em **Baixar mesmo assim**.

Quer ter certeza de que o arquivo é o publicado, sem alteração? A conferência do checksum e do certificado está em [versões publicadas](release.md#conferir-o-apk). Ela é feita num computador e é opcional, mas recomendada.

## 2. Permitir a instalação

Por segurança, o Android só instala apps de fora da loja com a sua permissão, dada para o app que abre o arquivo (o navegador ou o gerenciador de arquivos).

1. Abra o APK baixado: toque na notificação do download ou procure em **Arquivos › Downloads**.
2. O Android avisa que o app não tem permissão para instalar apps. Toque em **Configurações**.
3. Ligue **Permitir desta fonte** e volte.
4. Toque em **Instalar**.

Os nomes mudam um pouco de uma marca para outra. Em celulares Xiaomi, Redmi e POCO, o caminho é **Configurações › Privacidade › Instalar apps desconhecidos** (ou **Proteção › Fontes desconhecidas**).

O Play Protect, do Google, pode dizer que não conhece o app. Isso acontece com todo app que não está na Play Store. Toque em **Mais detalhes › Instalar mesmo assim**. Depois de instalar, você pode desligar a permissão do passo 3 de novo.

## 3. Primeiro uso

O app abre na tela **Hoje**, vazia. Não há conta para criar nem cadastro.

- **Anotar:** escreva na caixa do topo, como "pagar IPVA sexta", e toque em **Anotar**. O app entende a data e propõe a tarefa (ou uma ideia, em 💡 Ideias); você confirma.
- **Concluir:** toque no círculo da tarefa. Tocar de novo desfaz.
- **Adiar:** o botão ⏭ joga a tarefa para amanhã.

O resto fica no rodapé da tela Hoje. Tudo é opcional e começa desligado ou no padrão:

| Tela | Para quê |
| --- | --- |
| 🔔 Avisos | Resumo da manhã e check-in da noite no celular. Pede a permissão de notificação só quando você liga. |
| 💾 Backup | Guardar uma cópia dos dados. Veja abaixo. |
| ✨ IA | Captura com IA, com a sua chave da Anthropic. Desligada por padrão: é a única coisa que usa a internet. |
| 📅 Agenda | Mostrar os eventos do calendário do celular na tela Hoje. Pede para ler o calendário só quando você liga. |
| 🔁 Rotina | Blocos fixos da semana num calendário "Rotina" só seu. |
| ⭐ XP, 🏁 Semana, 🎯 Missões, 📈 Progresso | A parte de jogo: pontos, semanas cumpridas, missões e recompensas. Tudo configurável. |

Cada tela tem a explicação dela. Os detalhes estão na pasta [docs](.).

## 4. Backup: faça o primeiro hoje

O My Board não tem servidor. Os dados ficam só no celular. Se o celular quebrar, for perdido ou o app for desinstalado, só o backup traz os dados de volta.

1. Em **💾 Backup**, escolha uma senha de pelo menos 8 caracteres e digite duas vezes.
2. O app cria um arquivo `.myboard` e abre a tela de compartilhar do Android. Guarde no Google Drive, mande para o seu e-mail ou passe para o computador.
3. Anote a senha num lugar seguro. **Sem a senha, ninguém abre o backup, nem o próprio app.** Não existe "esqueci a senha".

O app lembra na tela Hoje quando passa uma semana sem backup. Para restaurar, em outro celular ou depois de reinstalar, use **Restaurar** na mesma tela, com o arquivo e a senha. Mais em [backup](backup.md).

## Atualizar

O app não procura versões novas sozinho. O número da versão, no rodapé da tela Hoje, é um link para a página de versões. Quando houver uma nova, baixe o APK e instale por cima do que você tem, como no passo 2. Os dados continuam lá. Mesmo assim, faça um backup antes.

## Desinstalar

Desinstale como qualquer app. **Isso apaga todos os dados do My Board do celular.** Faça um backup antes, se quiser guardar algo.

## Problemas

- **"App não instalado" ao atualizar:** o APK novo foi assinado por outra chave (por exemplo, você tinha um APK de teste). Veja [quem usava o APK de teste](release.md#quem-usava-o-apk-de-teste).
- **Os avisos não chegam ou chegam atrasados:** veja os limites em [avisos](avisos.md). Em Xiaomi, Redmi e POCO, deixe o app sem restrição de bateria.
- **Outra dúvida ou um erro:** abra uma [issue](https://github.com/rya112/my-board/issues) ou escreva para contato@ricardoakatsuka.com.br. Não mande o seu backup nem a sua senha.
