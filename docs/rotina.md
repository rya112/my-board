# Rotina

A rotina são blocos que se repetem: "Estudo, nos dias úteis às 21:00, 1h", "Revisão, todo 1º domingo do mês às 18:00". Com a rotina ligada, os blocos viram eventos num calendário **Rotina** que o app cria no próprio celular. Esse calendário aparece no app de calendário e na [agenda](agenda.md) do My Board.

## Editar

Em **🔁 Rotina**, no rodapé da tela Hoje. Cada bloco tem:

| Campo | Como escrever |
|---|---|
| Nome | Até 200 letras |
| Quando se repete | Como na captura: "todo dia", "nos dias úteis" ou "de segunda a sexta", "toda segunda e quarta", "todo sábado", "todo dia 15", "toda 1ª segunda do mês", "todo último domingo do mês". A tela mostra o que entendeu enquanto você digita |
| Hora | 24 h |
| Duração | "1h", "1h30", "45min"; de 5 minutos a 12 horas |

Editar não pede permissão nenhuma: dá para montar a rotina antes de ligar. São até 40 blocos.

## Ligar

Só quando a pessoa toca em **Ligar rotina** o Android pede a permissão "Agenda", de leitura e escrita (`READ_CALENDAR` e `WRITE_CALENDAR`). O Android não tem uma permissão para um calendário só. Quem garante que nada fora do "Rotina" muda é o app:

- O calendário "Rotina" fica numa conta local, que não sincroniza com a nuvem nem com a conta Google.
- O plugin nativo (`CalendarioPlugin.java`) só apaga eventos com o id do calendário "Rotina" no filtro, e só cria eventos nele.
- Para os outros apps, o calendário "Rotina" é só leitura: quem muda a rotina é a tela Rotina.
- O app lê o "Rotina" para saber o que já está lá e não duplicar. A leitura dos outros calendários continua sendo a da [agenda](agenda.md), que tem o seu próprio liga/desliga.

**Desligar rotina** tira o calendário "Rotina" do celular, com todos os eventos dele. Os blocos continuam salvos no app. A permissão continua dada até a pessoa tirá-la nas configurações do Android.

## Como o calendário acompanha

- O app mantém oito semanas de eventos à frente. Ao abrir o app, ao voltar para ele e a cada mudança na rotina, nas férias ou na agenda, ele compara o calendário com a rotina e só cria e apaga o que mudou. Rodar de novo não duplica nada.
- Os eventos que já começaram ficam como estão: mudar a rotina só muda daqui para a frente.
- Quem não abrir o app por oito semanas fica sem os eventos depois disso.

## Férias

A rotina fica suspensa (sem eventos) nos dias:

- das férias marcadas em **🔔 Avisos** ([avisos](avisos.md));
- com um evento chamado "Férias" na agenda do celular, se a [agenda](agenda.md) estiver ligada. O nome é comparado sem olhar maiúsculas, acentos, emoji e pontuação: "Férias", "FÉRIAS!" e "🏖️ Férias" valem; "Férias da Ana" não.

## Arquivo

**Exportar rotina** gera um arquivo YAML para guardar, editar no computador ou levar para outro celular. **Importar** mostra os blocos do arquivo e só troca a rotina depois da confirmação. Se algo estiver errado, a mensagem diz a linha ou o bloco.

```yaml
versao: 1
blocos:
  - titulo: Estudo
    repete: nos dias úteis
    hora: "21:00"
    duracao: 1h
  - titulo: Revisão mensal
    repete: todo 1º domingo do mês
    hora: "18:00"
    duracao: 1h
```

`repete` aceita as mesmas frases do campo "Quando se repete". A hora vai entre aspas porque alguns leitores de YAML entendem `21:00` sem aspas como número. A rotina também vai no [backup](backup.md), junto com o resto da configuração.
