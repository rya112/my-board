# Captura com IA

A captura entende anotações curtas com regras do próprio aparelho: "pagar IPVA sexta", "dentista dia 15 às 9". Com a IA ligada, ela entende anotações mais soltas, como "academia toda segunda e quarta às 7" ou "lembrar de ligar pra Ana depois do almoço amanhã". A IA é o Claude, da Anthropic, chamado com a chave da própria pessoa.

A IA vem **desligada**. Ela só propõe: a proposta aparece com "✨ Proposta da IA" e nada é gravado sem a confirmação.

## Como ligar

1. Crie uma chave da API no [console da Anthropic](https://platform.claude.com/settings/keys). Vale criar a chave num workspace com limite de gasto mensal.
2. No app, toque em **✨ IA** no rodapé da tela Hoje. A tela explica o que vai para a Anthropic antes de pedir a chave.
3. Cole a chave e toque em **Ligar IA**.

Na mesma tela dá para desligar a IA, mudar o limite de pedidos por dia (padrão 30) e apagar a chave do celular. Para cancelar de vez, revogue a chave no console da Anthropic.

## O que sai do celular

| O quê | Para onde |
| --- | --- |
| O texto da anotação e a data de hoje | API da Anthropic, por HTTPS, com a chave da pessoa |
| Tarefas, ideias, configurações | Nada: continuam só no celular |

Pela API, a Anthropic não usa os dados para treinar modelos, por padrão. Cada pedido é cobrado na conta da pessoa na Anthropic.

## Quando a IA não responde

A captura usa as regras do aparelho e avisa o motivo:

- a IA está ligada, mas a chave não está neste celular;
- chegou ao limite de pedidos do dia (zera na virada do dia);
- a Anthropic recusou a chave, a conta está sem crédito ou chegou ao limite de gasto do mês;
- sem conexão, ou a IA está indisponível;
- a IA não quis interpretar a anotação, ou respondeu algo fora do formato.

A resposta da IA passa pelas mesmas conferências de uma proposta editada à mão: datas que existem, hora válida e título não vazio. Uma resposta que não passa vira "a IA respondeu algo que o app não entendeu".

## Como funciona

- **A chave** fica no `IaPlugin.java`, cifrada com AES-GCM por uma chave do Android Keystore, que não sai do aparelho. O texto cifrado fica nas preferências do app e não vai no backup do app nem no backup do Android, nem na transferência entre celulares. Depois de restaurar um backup num celular novo, a tela IA pede a chave de novo.
- **A chamada** também é feita pelo plugin, para um endereço fixo (`https://api.anthropic.com/v1/messages`). O lado web monta o pedido e lê a resposta (`packages/core/src/ia.ts`), mas nunca vê a chave. O WebView continua sem acesso à rede: a CSP do `index.html` só permite `connect-src 'self'`.
- **A rede:** o APK passa a ter a permissão INTERNET, só para isso. A configuração de rede (`res/xml/network_security_config.xml`) proíbe tráfego sem criptografia e só confia nas autoridades certificadoras do sistema.
- **O pedido:** modelo `claude-haiku-5-5` com saída estruturada (`output_config.format` com JSON Schema), sem raciocínio estendido e com esforço baixo. As instruções dizem que dia é hoje e seguem as mesmas regras da captura local, como "sexta" ser a próxima sexta e tarefa sem data vencer hoje.
- **O limite diário** conta o pedido antes de ele sair, então vale mesmo quando a resposta não chega.

O CI liga a IA no emulador com uma chave de teste inválida. Assim ele confere que a chave fica cifrada, que o pedido sai pelo plugin e volta com 401, e que a captura cai nas regras do aparelho com o aviso.
