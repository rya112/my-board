#!/usr/bin/env bash
# Teste de fumaça no emulador:
# 1. instala o APK e abre o app: a tela Hoje carrega (WebView, assets locais e CSP sem
#    permissão de internet) e o banco abre e migra (instalação nova: tela de boas-vindas);
# 2. cria uma tarefa digitando, como uma pessoa faria;
# 3. fecha o app de vez, abre de novo e confere que a tarefa continua lá (gravou no SQLite).
set -euo pipefail

apk="$1"
pacote=io.github.rya112.myboard
tarefa=TarefaDoEmulador
mkdir -p emulador

# Despeja a tela em emulador/tela.xml; devolve erro se não conseguir.
# Guarda a última mensagem de erro do dump em emulador/dump.txt.
despejar() {
  adb shell rm -f /sdcard/tela.xml >/dev/null 2>&1 || true
  if adb shell uiautomator dump /sdcard/tela.xml > emulador/dump.txt 2>&1     && adb shell cat /sdcard/tela.xml > emulador/tela.xml.novo     && grep -q '<hierarchy' emulador/tela.xml.novo; then
    mv emulador/tela.xml.novo emulador/tela.xml
    return 0
  fi
  return 1
}

# Lê o texto da página pelo DevTools do WebView (APK de depuração) em emulador/texto.txt.
# A árvore do uiautomator nem sempre recebe o que o JavaScript acrescenta à página.
ler_texto() {
  local pid
  pid=$(adb shell pidof "$pacote" | tr -d '') || return 1
  [ -n "$pid" ] || return 1
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" >/dev/null || return 1
  node "$(dirname "$0")/texto-webview.mjs" 9222 > emulador/texto.txt 2> emulador/texto-erro.txt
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
if grep -qi 'android.permission.INTERNET: granted=true' <<<"$(adb shell dumpsys package "$pacote")"; then
  echo "o app tem INTERNET"
  exit 1
fi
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

adb exec-out screencap -p > emulador/hoje.png || true
adb logcat -d > emulador/logcat.txt || true
