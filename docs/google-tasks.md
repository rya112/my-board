# Tarefas do Google

Com a conta Google vinculada, as tarefas abertas do Google Tarefas aparecem na tela Hoje e nos [avisos](reminders.md). O app só lê: criar, mudar e concluir continuam no app do Google.

O calendário do Android entrega os eventos da agenda, mas não as tarefas. Por isso elas precisam do vínculo com a conta, e a [agenda](calendar.md) não.

## O que aparece

- As tarefas abertas de todas as listas: atrasadas, de hoje, próximas e sem data. As concluídas ficam de fora.
- Só o dia, sem a hora: a API do Google não informa o horário de uma tarefa.
- O app lê ao abrir, ao voltar para ele e no botão **Atualizar**. Sem internet, mostra a última leitura e diz de quando ela é.

## De onde vem e para onde vai

- **Login:** o do próprio Android (Google Play Services). O app não vê a senha, não tem servidor e não guarda o token; quem guarda e renova é o Android.
- **Permissão:** só `tasks.readonly`. Mesmo com um erro no app, o Google recusa qualquer mudança.
- **Conexão:** direto do celular com `tasks.googleapis.com` e, ao desvincular, com `oauth2.googleapis.com`. Quem fala com a rede é o `GoogleTasksPlugin.java`; o token não chega à parte web do app.
- **No celular:** a última leitura (título e data de cada tarefa) fica na área privada do app.
- **Desvincular** apaga essa cópia e tira o acesso do app na conta Google. Se faltar internet nessa hora, retire o acesso em <https://myaccount.google.com/connections>.

## Configurar o Google Cloud (uma vez)

O Google só libera a leitura para apps cadastrados. O cadastro é gratuito, e nenhum segredo entra no código: o Google reconhece o app pelo nome do pacote e pelo certificado de assinatura.

1. Em <https://console.cloud.google.com>, crie um projeto (ou use um que já exista).
2. Em **APIs e serviços › Biblioteca**, ative a **Google Tasks API**.
3. Em **Google Auth Platform**, preencha o nome do app e o e-mail de contato.
4. Em **Público-alvo** (*Audience*), escolha quem pode vincular:
   - **Pessoal** (*Personal*), se aparecer: só a sua conta, sem verificação e sem prazo. Não dá para trocar depois.
   - **Externo**: publique o app (**Em produção**). Em **Teste**, o acesso vence a cada 7 dias. Sem a verificação do Google, aparece o aviso "app não verificado" e há um limite de 100 pessoas.
5. Em **Acesso a dados**, adicione o escopo `https://www.googleapis.com/auth/tasks.readonly`.
6. Em **Clientes**, crie um cliente do tipo **Android**:
   - nome do pacote: `io.github.rya112.myboard`;
   - impressão digital: o SHA-1 do certificado que assinou o APK (abaixo).

O APK de teste e o publicado têm certificados diferentes. Para usar os dois, crie um cliente Android para cada um, no mesmo projeto.

### Descobrir o SHA-1

- **Pelo CI:** o passo "APK manifest" do job Android (teste) e o "check the APK" do workflow de release imprimem o SHA-1 do certificado.
- **Pelo APK:** `apksigner verify --print-certs my-board-X.Y.Z.apk`.

## Se não funcionar

| Mensagem | O que conferir |
|---|---|
| "O vínculo não foi concluído" | A tela do Google foi fechada, ou o cadastro (pacote e SHA-1) não corresponde ao APK instalado. |
| "O Google não reconheceu este app" | O pacote e o SHA-1 do cliente Android. Uma mudança pode demorar alguns minutos para valer. |
| "Confira se a Google Tasks API está ativada" | O passo 2, no mesmo projeto do cliente Android. |
| "O Google pediu para vincular a conta de novo" | Toque em **Vincular de novo**. Se repetir toda semana, o projeto está em **Teste** (passo 4). |
