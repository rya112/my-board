#!/usr/bin/env bash
# Teste de fumaça no emulador:
# 1. instala o APK e abre o app: a tela Hoje carrega (WebView, assets locais e CSP sem
#    permissão de internet) e o banco abre e migra (instalação nova: tela de boas-vindas);
# 2. cria uma tarefa digitando, como uma pessoa faria;
# 3. fecha o app de vez, abre de novo e confere que a tarefa continua lá (gravou no SQLite);
# 4. compartilha texto de outro app, com o app aberto e com o app fechado;
# 5. liga os avisos, espera o check-in sair e toca em "Concluir" com o app fechado;
# 6. cria um backup e confere que o arquivo sai cifrado pela tela de compartilhar;
# 6a. cria uma tarefa recorrente, fecha o app e confere que a regra voltou do banco;
# 6b. liga a IA com uma chave de teste: a chave fica cifrada e a captura chama a API de
#    verdade, que recusa a chave; a captura cai nas regras do aparelho com o aviso;
# 6c. cria um evento num calendário local, liga a agenda (tocando no pedido de permissão do
#    Android) e confere o evento na tela Hoje; a escrita na agenda ainda não foi dada;
# 6d. cria um bloco de rotina e liga a rotina: os eventos aparecem no calendário "Rotina", não
#    duplicam ao reabrir, acompanham a edição e somem ao desligar; o outro calendário não muda;
# 6e. a tela XP abre com o saldo do livro-razão (a migração 2 rodou no SQLite do aparelho);
# 6f. a tela Semana liga a contagem (a migração 3 rodou: a tabela das semanas fechadas existe);
# 6g. a tela Progresso abre (a migração 4 rodou: a lista de resgates lê a coluna nova) e
#     grava uma recompensa na loja;
# 6h. a tela Missões marca uma missão (a migração 5 rodou: a coluna missao_id existe);
# 6i. liga Finanças em Subprojetos (o banco myboard-finance abre e migra no aparelho), importa
#     um extrato fictício pela aba, fecha o app e confere que os lançamentos e o card na tela
#     Hoje continuam lá; abre o resumo do mês, cria uma meta e abre os ajustes; traz a
#     exportação de exemplo do Jatobá e confere que todos os meses batem;
# 7. com um segundo APK (release), instala do zero e confere que a tela Hoje abre e que o
#    app não é depurável.
set -euo pipefail

apk="$1"
apk_release="${2:-}"
pacote=io.github.rya112.myboard
tarefa=TarefaDoEmulador
mkdir -p emulador

# Despeja a tela em emulador/tela.xml; devolve erro se não conseguir.
# Guarda a última mensagem de erro do dump em emulador/dump.txt.
despejar() {
  adb shell rm -f /sdcard/tela.xml >/dev/null 2>&1 || true
  if adb shell uiautomator dump /sdcard/tela.xml > emulador/dump.txt 2>&1 &&
    adb shell cat /sdcard/tela.xml > emulador/tela.xml.novo &&
    grep -q '<hierarchy' emulador/tela.xml.novo; then
    mv emulador/tela.xml.novo emulador/tela.xml
    return 0
  fi
  return 1
}

# Avalia uma expressão na página pelo DevTools do WebView (APK de depuração) e imprime o
# valor; sem expressão, o texto visível. A árvore do uiautomator nem sempre recebe o que o
# JavaScript acrescenta à página.
js() {
  local pid
  pid=$(adb shell pidof "$pacote" | tr -d '\r') || return 1
  [ -n "$pid" ] || return 1
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" >/dev/null || return 1
  node "$(dirname "$0")/texto-webview.mjs" 9222 "$@" 2> emulador/texto-erro.txt
}

# O texto da página em emulador/texto.txt.
ler_texto() {
  js > emulador/texto.txt
}

# Espera até o texto da página conter o padrão (até ~60 s).
esperar() {
  for _ in $(seq 1 30); do
    sleep 2
    ler_texto || continue
    if grep -q 'Não foi possível abrir o banco' emulador/texto.txt; then return 1; fi
    if grep -q "$1" emulador/texto.txt; then return 0; fi
  done
  return 1
}

# Toca no centro do primeiro elemento cujo nó contém o texto; despeja a tela de novo até
# achar (até ~20 s), porque a árvore de acessibilidade chega depois do texto da página.
tocar() {
  local alvo="$1" limites
  for _ in $(seq 1 10); do
    if despejar; then
      limites=$(grep -o "<node[^>]*${alvo}[^>]*>" emulador/tela.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]\+' | tr '\n' ' ')
      # shellcheck disable=SC2086
      set -- $limites
      if [ "$#" -eq 4 ]; then
        adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2))
        return 0
      fi
    fi
    sleep 2
  done
  echo "não achei na tela: $alvo"
  return 1
}

abrir() {
  adb shell monkey -p "$pacote" -c android.intent.category.LAUNCHER 1 >/dev/null
}

falhar() {
  echo "$1 Veja os artefatos (tela.xml, hoje.png, logcat.txt)."
  echo "Último dump: $(cat emulador/dump.txt 2>/dev/null)"
  echo "Texto da página: $(cat emulador/texto.txt emulador/texto-erro.txt 2>/dev/null)"
  adb exec-out screencap -p > emulador/hoje.png || true
  adb logcat -d > emulador/logcat.txt || true
  grep -iE 'Capacitor|chromium|Console' emulador/logcat.txt | tail -50 || true
  exit 1
}

confirmar() {
  adb shell input keyevent KEYCODE_ENTER
}

adb install -r "$apk"
adb logcat -c
abrir

esperar 'Anote acima' || falhar "A tela Hoje (instalação nova) não apareceu."
echo "Tela Hoje carregou com o banco do aparelho."

# Captura: o primeiro campo de texto da tela; "Anotar" propõe, "Confirmar" grava.
tocar 'class="android.widget.EditText"' || falhar "Campo de captura não encontrado."
sleep 1
adb shell input text "$tarefa"
sleep 1
tocar 'text="Anotar"' || falhar "Botão Anotar não encontrado."
esperar 'Criar a tarefa' || falhar "A proposta da captura não apareceu."
# O foco vai para "Confirmar" quando a proposta aparece: Enter confirma.
confirmar
esperar 'Tarefa criada.' || falhar "A tarefa não foi criada."
echo "Tarefa criada pela captura."

adb shell am force-stop "$pacote"
sleep 2
abrir
esperar "$tarefa" || falhar "A tarefa sumiu depois de fechar e abrir o app."
echo "A tarefa continua lá depois de fechar e abrir o app."

# Compartilhar texto de outro app (ACTION_SEND): com o app aberto e com o app fechado.
compartilhar() {
  adb shell "am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'ideia: $1' -n $pacote/.MainActivity" >/dev/null
}
compartilhar CompartilhadoQuente
esperar 'Guardar a ideia.*CompartilhadoQuente' || falhar "Compartilhar com o app aberto não abriu a captura."
confirmar
esperar 'Ideia guardada.' || falhar "A ideia compartilhada não foi guardada."
echo "Compartilhar com o app aberto: proposta e ideia guardada."

adb shell am force-stop "$pacote"
sleep 2
compartilhar CompartilhadoFrio
esperar 'Guardar a ideia.*CompartilhadoFrio' || falhar "Compartilhar com o app fechado não abriu a captura."
echo "Compartilhar com o app fechado: proposta aparece."

# Avisos (#38). Permissão concedida pelo adb (o pedido do Android é uma janela do sistema) e
# alarme exato liberado, para o check-in sair na hora.
adb shell pm grant "$pacote" android.permission.POST_NOTIFICATIONS
adb shell appops set "$pacote" SCHEDULE_EXACT_ALARM allow
js 'location.hash = "#avisos"' >/dev/null || falhar "Não deu para abrir a tela Avisos."
esperar 'precisa da permissão' || falhar "A tela Avisos não apareceu."
tocar 'text="Ligar avisos"' || falhar "Botão Ligar avisos não encontrado."
esperar 'Avisos ligados' || falhar "Os avisos não ligaram."
agendados=0
for _ in $(seq 1 10); do
  agendados=$(js 'Capacitor.Plugins.LocalNotifications.getPending().then((r) => r.notifications.filter((n) => n.id >= 1000 && n.id < 2000).length)' || echo 0)
  [ "$agendados" -ge 14 ] && break
  sleep 2
done
[ "$agendados" -ge 14 ] || falhar "Só $agendados avisos agendados."
echo "Avisos ligados: $agendados agendados."

# Check-in para daqui a 2 minutos (a tarefa do emulador vence hoje e está aberta).
marcar='(() => {
  const d = new Date(Date.now() + 120000);
  const h = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  const e = document.getElementById("aviso-noite");
  e.value = h;
  e.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector(".config-avisos button[type=submit]").scrollIntoView({ block: "center" });
  return h;
})()'
hora=$(js "$marcar") || falhar "Não deu para mudar o horário do check-in."
tocar 'text="Salvar"' || falhar "Botão Salvar não encontrado."
esperar 'Salvo.' || falhar "O horário do check-in não foi salvo."
echo "Check-in marcado para $hora."
saiu=false
for _ in $(seq 1 120); do
  if grep -q 'Check-in da noite' <<<"$(adb shell dumpsys notification --noredact)"; then
    saiu=true
    break
  fi
  sleep 2
done
$saiu || falhar "O check-in das $hora não saiu."
echo "O check-in saiu."

# Fecha o processo sem "forçar parada" (que apagaria a notificação) e toca no botão.
adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am kill "$pacote"
sleep 2
if [ -z "$(adb shell pidof "$pacote" | tr -d '\r')" ]; then
  echo "App fechado."
else
  echo "O app não fechou; o toque vai para o app aberto."
fi
adb shell cmd statusbar expand-notifications
sleep 2
tocar 'content-desc="Concluir"' || falhar "Botão Concluir da notificação não encontrado."
esperar "Concluída: $tarefa" || falhar "Concluir pela notificação não concluiu a tarefa."
grep -q "Concluída: $tarefa · .*XP" emulador/texto.txt || falhar "A conclusão pela notificação não disse o XP."
echo "Concluir pela notificação: tarefa concluída."

# Backup (#39): cria com senha, a tela de compartilhar do Android abre com o arquivo, e o
# arquivo no cache do app está cifrado (o depurável permite ler pelo run-as).
js 'location.hash = "#backup"' >/dev/null || falhar "Não deu para abrir a tela Backup."
esperar 'Criar backup' || falhar "A tela Backup não apareceu."
senhas='(() => {
  for (const id of ["backup-senha", "backup-senha-repetida"]) {
    const e = document.getElementById(id);
    e.value = "senha do emulador";
    e.dispatchEvent(new Event("input", { bubbles: true }));
  }
  [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Criar backup").scrollIntoView({ block: "center" });
  return "ok";
})()'
js "$senhas" >/dev/null || falhar "Não deu para preencher a senha do backup."
tocar 'text="Criar backup"' || falhar "Botão Criar backup não encontrado."
escolha=false
for _ in $(seq 1 30); do
  if grep -qiE 'mCurrentFocus=.*(Chooser|Resolver)' <<<"$(adb shell dumpsys window)"; then
    escolha=true
    break
  fi
  sleep 1
done
$escolha || falhar "A tela de compartilhar do backup não abriu."
arquivos=$(adb shell run-as "$pacote" ls cache/backup | tr -d '\r')
grep -qE '^my-board-[0-9]{4}-[0-9]{2}-[0-9]{2}\.myboard$' <<<"$arquivos" || falhar "Arquivo do backup não encontrado no cache: $arquivos"
nome=$(head -1 <<<"$arquivos")
adb shell run-as "$pacote" cat "cache/backup/$nome" > emulador/backup.myboard
grep -q '"formato": "my-board-backup"' emulador/backup.myboard || falhar "O arquivo do backup não tem o cabeçalho esperado."
if grep -q "$tarefa" emulador/backup.myboard; then falhar "O arquivo do backup tem texto em claro."; fi
adb shell input keyevent KEYCODE_BACK
esperar 'Backup criado.' || falhar "O app não confirmou o backup."
echo "Backup: arquivo cifrado entregue à tela de compartilhar."

# Tarefa recorrente (#13): a regra é gravada no SQLite do aparelho e volta depois de fechar.
js 'location.hash = "#hoje"' >/dev/null || falhar "Não deu para voltar para Hoje."
esperar 'Anotar' || falhar "A tela Hoje não voltou."
js "(() => {
  const e = document.getElementById('captura-texto');
  e.value = 'regar plantas todo dia';
  e.dispatchEvent(new Event('input', { bubbles: true }));
  return new Promise((pronto) => setTimeout(() => {
    document.querySelector('form.nova').requestSubmit();
    pronto('ok');
  }, 300));
})()" >/dev/null || falhar "Não deu para anotar a recorrente."
esperar 'Criar a tarefa “Regar plantas” todo dia' || falhar "A captura não entendeu a recorrência."
confirmar
esperar 'todo dia' || falhar "A recorrente não apareceu."
adb shell am force-stop "$pacote"
abrir
esperar 'Regar plantas · 🔁 todo dia' || falhar "A recorrente não voltou depois de fechar o app."
echo "Recorrente: gravada no banco do aparelho e de volta depois de fechar."

# Captura com IA (#41). A chave de teste não vale: a Anthropic responde 401, o que mostra que
# o pedido saiu do lado nativo por HTTPS e voltou, sem gastar nada.
chave_teste="sk-ant-api03-emulador-$(printf 'x%.0s' $(seq 1 40))"
js 'location.hash = "#ia"' >/dev/null || falhar "Não deu para abrir a tela IA."
esperar 'Ligar IA' || falhar "A tela IA não apareceu."
js "(() => {
  const e = document.getElementById('ia-chave');
  e.value = '$chave_teste';
  e.dispatchEvent(new Event('input', { bubbles: true }));
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ligar IA').scrollIntoView({ block: 'center' });
  return 'ok';
})()" >/dev/null || falhar "Não deu para colar a chave de teste."
sleep 1
tocar 'text="Ligar IA"' || falhar "Botão Ligar IA não encontrado."
esperar 'Desligar IA' || falhar "A IA não ligou."
preferencias=$(adb shell run-as "$pacote" cat shared_prefs/ia.xml | tr -d '\r')
grep -q 'name="chave"' <<<"$preferencias" || falhar "A chave da IA não foi guardada."
if grep -q 'emulador' <<<"$preferencias"; then falhar "A chave da IA está em texto puro."; fi
js 'location.hash = "#hoje"' >/dev/null || falhar "Não deu para voltar para Hoje."
esperar 'Anotar' || falhar "A tela Hoje não voltou."
js "(() => {
  const e = document.getElementById('captura-texto');
  e.value = 'pagar IPVA sexta';
  e.dispatchEvent(new Event('input', { bubbles: true }));
  // Depois de a tela atualizar com o texto, como um toque em Anotar.
  return new Promise((pronto) => setTimeout(() => {
    document.querySelector('form.nova').requestSubmit();
    pronto('ok');
  }, 300));
})()" >/dev/null || falhar "Não deu para anotar com a IA."
esperar 'A Anthropic recusou a chave' || falhar "A captura não avisou que a IA recusou a chave."
grep -q 'Criar a tarefa' emulador/texto.txt || esperar 'Criar a tarefa' || falhar "A captura não caiu nas regras do aparelho."
echo "IA: chave cifrada no aparelho; a API respondeu pelo lado nativo e a captura usou as regras locais."

# Agenda (#11). Um calendário local (como o de um app de calendário sem conta) com um evento
# que começa agora, criados pelo provedor do Android com o usuário do adb.
evento=EventoDoEmulador
adb shell "content insert --uri 'content://com.android.calendar/calendars?caller_is_syncadapter=true&account_name=fumaca&account_type=LOCAL' \
  --bind account_name:s:fumaca --bind account_type:s:LOCAL --bind name:s:Fumaca --bind calendar_displayName:s:Fumaca \
  --bind calendar_color:i:-16776961 --bind calendar_access_level:i:700 --bind ownerAccount:s:fumaca \
  --bind visible:i:1 --bind sync_events:i:1" || falhar "Não deu para criar o calendário de teste."
calendario_id=$(adb shell "content query --uri content://com.android.calendar/calendars --projection _id --where \"name='Fumaca'\"" |
  grep -o '_id=[0-9]*' | head -1 | cut -d= -f2)
[ -n "$calendario_id" ] || falhar "O calendário de teste não apareceu no provedor."
inicio=$(( $(adb shell date +%s | tr -d '\r') * 1000 ))
adb shell "content insert --uri content://com.android.calendar/events --bind calendar_id:l:$calendario_id \
  --bind title:s:$evento --bind dtstart:l:$inicio --bind dtend:l:$((inicio + 30 * 60 * 1000)) --bind eventTimezone:s:UTC" ||
  falhar "Não deu para criar o evento de teste."
js 'location.hash = "#hoje"' >/dev/null || falhar "Não deu para voltar para Hoje."
esperar 'Anotar' || falhar "A tela Hoje não voltou."
if grep -q "$evento" emulador/texto.txt; then falhar "A agenda desligada mostrou um evento."; fi
js 'location.hash = "#agenda"' >/dev/null || falhar "Não deu para abrir a tela Agenda."
esperar 'Ligar agenda' || falhar "A tela Agenda não apareceu."
js "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ligar agenda').scrollIntoView({ block: 'center' })" >/dev/null || true
sleep 1
tocar 'text="Ligar agenda"' || falhar "Botão Ligar agenda não encontrado."
# O pedido do Android é uma janela do sistema: toca em "Permitir".
tocar 'resource-id="com.android.permissioncontroller:id/permission_allow_button"' || falhar "O Android não pediu a permissão da agenda."
esperar 'Desligar agenda' || falhar "A agenda não ligou depois da permissão."
grep -q 'Fumaca' emulador/texto.txt || esperar 'Fumaca' || falhar "O calendário de teste não apareceu na lista."
js 'location.hash = "#hoje"' >/dev/null || falhar "Não deu para voltar para Hoje."
esperar "$evento" || falhar "O evento da agenda não apareceu na tela Hoje."
echo "Agenda: permissão pedida ao ligar, calendário listado e evento do dia na tela Hoje."
if grep -q 'android.permission.WRITE_CALENDAR: granted=true' <<<"$(adb shell dumpsys package "$pacote")"; then
  falhar "A escrita na agenda foi dada antes de ligar a rotina."
fi

# Rotina (#12). Um bloco todo dia às 23:59: 56 eventos (55 se já passou das 23:59).
bloco=BlocoDoEmulador
# Quantos eventos com o título existem no provedor do Android.
contar_eventos() {
  adb shell "content query --uri content://com.android.calendar/events --projection _id --where \"title='$1' AND deleted=0\"" |
    grep -c '_id=' || true
}
# Preenche um campo da tela como uma pessoa (o Preact precisa do evento "input").
preencher() {
  js "(() => {
    const e = document.querySelector('$1');
    e.value = '$2';
    e.dispatchEvent(new Event('input', { bubbles: true }));
    return 'ok';
  })()" >/dev/null
}
clicar_botao() {
  grep -q ok <<<"$(js "(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '$1');
    if (!b) return 'nao';
    b.click();
    return 'ok';
  })()")"
}
js 'location.hash = "#rotina"' >/dev/null || falhar "Não deu para abrir a tela Rotina."
esperar 'Nenhum bloco ainda' || falhar "A tela Rotina não apareceu."
clicar_botao 'Novo bloco' || falhar "Botão Novo bloco não encontrado."
esperar 'Quando se repete' || falhar "O formulário do bloco não abriu."
if ! { preencher '#bloco-titulo' "$bloco" && preencher '#bloco-quando' 'todo dia' && preencher '#bloco-hora' '23:59'; }; then
  falhar "Não deu para preencher o bloco."
fi
sleep 1
clicar_botao 'Salvar bloco' || falhar "Botão Salvar bloco não encontrado."
esperar "Bloco criado: $bloco." || falhar "O bloco não foi criado."
js "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ligar rotina').scrollIntoView({ block: 'center' })" >/dev/null || true
sleep 1
tocar 'text="Ligar rotina"' || falhar "Botão Ligar rotina não encontrado."
# Com a leitura já dada, o Android costuma dar a escrita sem perguntar; se perguntar, permite.
sleep 2
if despejar && grep -q 'permission_allow_button' emulador/tela.xml; then
  tocar 'resource-id="com.android.permissioncontroller:id/permission_allow_button"' || true
fi
esperar 'Rotina ligada:' || falhar "A rotina não ligou."
n=$(contar_eventos "$bloco")
[ "$n" -ge 55 ] && [ "$n" -le 56 ] || falhar "Esperava 55 ou 56 eventos da rotina, achei $n."
adb shell am force-stop "$pacote"
abrir
esperar 'Anotar' || falhar "O app não abriu de novo."
sleep 5
[ "$(contar_eventos "$bloco")" -eq "$n" ] || falhar "Reabrir o app duplicou os eventos da rotina ($n → $(contar_eventos "$bloco"))."
js 'location.hash = "#rotina"' >/dev/null || falhar "Não deu para abrir a tela Rotina."
esperar "$bloco" || falhar "O bloco sumiu da tela Rotina."
js "(document.querySelector('[aria-label=\"Editar $bloco\"]').click(), 'ok')" >/dev/null || falhar "Botão de editar não encontrado."
esperar 'Salvar bloco' || falhar "O formulário de edição não abriu."
preencher '#bloco-titulo' "${bloco}2" || falhar "Não deu para mudar o nome."
sleep 1
clicar_botao 'Salvar bloco' || falhar "Botão Salvar bloco não encontrado."
esperar "Bloco salvo: ${bloco}2." || falhar "A edição do bloco não foi salva."
[ "$(contar_eventos "${bloco}2")" -eq "$n" ] && [ "$(contar_eventos "$bloco")" -eq 0 ] ||
  falhar "A edição não trocou os eventos da rotina."
clicar_botao 'Desligar rotina' || falhar "Botão Desligar rotina não encontrado."
esperar 'O calendário Rotina saiu do celular' || falhar "A rotina não desligou."
[ "$(contar_eventos "${bloco}2")" -eq 0 ] || falhar "Os eventos da rotina continuaram depois de desligar."
[ "$(contar_eventos "$evento")" -eq 1 ] || falhar "A rotina mexeu num evento de outro calendário."
echo "Rotina: $n eventos no calendário Rotina, sem duplicar ao reabrir, editados e apagados ao desligar."

# XP (#14): o saldo vem da tabela xp_lancamentos, criada pela migração 2.
js 'location.hash = "#xp"' >/dev/null || falhar "Não deu para abrir a tela XP."
esperar 'XP ligado. Hoje:' || falhar "A tela XP não mostrou o saldo."
echo "XP: $(grep -o 'Hoje: [0-9]* XP · Total: [0-9]* XP' emulador/texto.txt)."

# Semana cumprida (#15): a situação lê a tabela semanas, criada pela migração 3.
js 'location.hash = "#semana"' >/dev/null || falhar "Não deu para abrir a tela Semana."
esperar 'Semana desligada.' || falhar "A tela Semana não abriu."
clicar_botao 'Ligar a semana' || falhar "Botão Ligar a semana não encontrado."
esperar 'A contagem começa hoje.' || falhar "A semana não ligou."
echo "Semana: ligada, $(grep -o '#estudo: [0-9]* de [0-9]* dias úteis' emulador/texto.txt)."

# Progresso (#16): os resgates leem xp_lancamentos.descricao, criada pela migração 4.
js 'location.hash = "#progresso"' >/dev/null || falhar "Não deu para abrir a tela Progresso."
esperar 'Nenhum resgate ainda.' || falhar "A tela Progresso não abriu."
clicar_botao 'Nova recompensa' || falhar "Botão Nova recompensa não encontrado."
sleep 1
preencher '#recompensa-nome-0' 'Um livro' || falhar "Não deu para preencher a recompensa."
sleep 1
clicar_botao 'Salvar loja' || falhar "Botão Salvar loja não encontrado."
esperar 'Loja salva.' || falhar "A loja não foi salva."
echo "Progresso: $(grep -o 'Nível [0-9]* · [0-9]* XP ganhos' emulador/texto.txt), loja com uma recompensa."

# Missões (#17): marcar grava em xp_lancamentos.missao_id, criada pela migração 5.
js 'location.hash = "#missoes"' >/dev/null || falhar "Não deu para abrir a tela Missões."
esperar '0 de 3 missões da semana.' || falhar "A tela Missões não abriu."
js "([...document.querySelectorAll('.missao')].find((b) => b.textContent.includes('Pós 5/5')).click(), 'ok')" >/dev/null ||
  falhar "Missão Pós 5/5 não encontrada."
esperar 'Missão cumprida: Pós 5/5' || falhar "A missão não foi marcada."
echo "Missões: $(grep -o '[0-9]* de [0-9]* missões da semana' emulador/texto.txt)."

# Finanças (#19): o banco do subprojeto é outro arquivo (myboard-finance), com as migrações dele.
clicar_texto() {
  js "(() => {
    const b = [...document.querySelectorAll('button, a')].find((x) => x.textContent.trim() === '$1');
    if (!b) return 'não achei';
    b.click();
    return 'ok';
  })()"
}
js 'location.hash = "#subprojetos"' >/dev/null || falhar "Não deu para abrir a tela Subprojetos."
esperar 'Finanças desligado.' || falhar "A tela Subprojetos não mostrou Finanças."
[ "$(clicar_texto 'Ligar Finanças')" = ok ] || falhar "Botão Ligar Finanças não encontrado."
esperar 'Nenhum extrato importado ainda.' || falhar "Finanças não abriu o banco dele no aparelho."
[ "$(clicar_texto 'Abrir Finanças')" = ok ] || falhar "Link Abrir Finanças não encontrado."
esperar 'Escolher arquivos' || falhar "A aba Finanças não abriu."
# O seletor de arquivos do Android é outra tela: o arquivo entra pelo mesmo evento que ele dispararia.
extrato="$(dirname "$0")/../../finance/test/fixtures/banco-exemplo-corrente.ofx"
b64=$(base64 -w0 "$extrato")
js "(() => {
  const bytes = Uint8Array.from(atob('$b64'), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'conta-exemplo.ofx'));
  const input = document.querySelector('input[type=file]');
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ok';
})()" >/dev/null || falhar "Não deu para entregar o extrato à aba."
esperar 'Conta final 0000: 7 novos' || falhar "O extrato não foi importado no aparelho."
adb shell am force-stop "$pacote"
abrir
esperar 'Anotar' || falhar "O app não abriu de novo."
esperar 'Finanças de outubro' || falhar "O card de Finanças não apareceu na tela Hoje depois de reabrir."
js 'location.hash = "#financas/lancamentos"' >/dev/null || falhar "Não deu para abrir os lançamentos."
esperar '7 lançamentos' || falhar "Os lançamentos não voltaram do banco do finance."
adb shell run-as "$pacote" ls databases | grep -q 'myboard-finance' || falhar "O arquivo do banco do finance não está no aparelho."
# As outras telas da aba leem o mesmo banco: resumo do mês, metas (cria uma) e ajustes.
js 'location.hash = "#financas/mes/2026-10-01"' >/dev/null || falhar "Não deu para abrir o resumo do mês."
esperar 'Saldo' || falhar "O resumo do mês não abriu."
js 'location.hash = "#financas/metas"' >/dev/null || falhar "Não deu para abrir as metas."
esperar 'Nenhuma meta ainda' || falhar "A tela de metas não abriu."
[ "$(clicar_texto 'Nova meta')" = ok ] || falhar "Botão Nova meta não encontrado."
js "(() => {
  const campos = document.querySelectorAll('form[aria-label=\"Nova meta\"] input[type=text]');
  const por = (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
  por(campos[0], 'Reserva');
  por(campos[1], '1000');
  return new Promise((pronto) => setTimeout(() => {
    document.querySelector('form[aria-label=\"Nova meta\"]').requestSubmit();
    pronto('ok');
  }, 300));
})()" >/dev/null || falhar "Não deu para criar a meta."
esperar 'Meta “Reserva” criada.' || falhar "A meta não foi criada no aparelho."
js 'location.hash = "#financas/ajustes"' >/dev/null || falhar "Não deu para abrir os ajustes."
esperar 'Nova regra' || falhar "A tela de ajustes não abriu."
# Trazer do Jatobá: a exportação de exemplo troca os dados (o confirm nativo travaria o teste) e os
# totais de cada mês, refeitos no SQLite do aparelho, têm de bater com os do Jatobá.
jatoba="$(dirname "$0")/../../finance/test/fixtures/jatoba-exportacao.json"
b64=$(base64 -w0 "$jatoba")
js "(() => {
  window.confirm = () => true;
  const bytes = Uint8Array.from(atob('$b64'), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'jatoba-para-my-board.json'));
  const input = document.querySelector('section[aria-label=\"Trazer do Jatobá\"] input[type=file]');
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ok';
})()" >/dev/null || falhar "Não deu para entregar a exportação do Jatobá."
esperar 'Todos os meses bateram' || falhar "Os dados do Jatobá não foram trazidos ou algum mês não bateu."
js 'location.hash = "#financas/mes/2026-10-01"' >/dev/null || falhar "Não deu para abrir o resumo de outubro."
esperar '9.059,90' || falhar "O resumo de outubro não mostra as receitas que vieram do Jatobá."
js 'location.hash = "#hoje"' >/dev/null || falhar "Não deu para voltar para a tela Hoje."
esperar 'Diagnóstico' || falhar "A tela Hoje não voltou."
echo "Finanças: ligado, extrato importado no banco próprio e de volta depois de fechar; mês, metas e ajustes abrem; dados do Jatobá trazidos com os meses conferidos."

if [ -n "$apk_release" ]; then
  # Outra assinatura: o Android só aceita por cima depois de desinstalar.
  adb uninstall "$pacote" >/dev/null
  adb install "$apk_release"
  if adb shell run-as "$pacote" true 2>/dev/null; then falhar "O APK de release está depurável."; fi
  adb logcat -c
  abrir
  # Sem DevTools no release: lê a tela pela árvore de acessibilidade.
  abriu=false
  for _ in $(seq 1 30); do
    if despejar && grep -q 'Anote acima' emulador/tela.xml; then abriu=true; break; fi
    sleep 2
  done
  $abriu || falhar "A tela Hoje do APK de release não apareceu."
  echo "APK de release: abre a tela Hoje e não é depurável."
fi

adb exec-out screencap -p > emulador/hoje.png || true
adb logcat -d > emulador/logcat.txt || true
