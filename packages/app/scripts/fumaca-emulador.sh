#!/usr/bin/env bash
# Teste de fumaça no emulador: instala o APK, abre o app e confere que a tela Hoje
# carregou (WebView, assets locais e CSP funcionando sem permissão de internet) e que o
# banco SQLite abriu e migrou (instalação nova: a lista vem vazia, sem erro de banco).
set -euo pipefail

apk="$1"
pacote=io.github.rya112.myboard
mkdir -p emulador

adb install -r "$apk"
adb shell dumpsys package "$pacote" | grep -i 'android.permission.INTERNET' && { echo "o app tem INTERNET"; exit 1; } || true
adb logcat -c
adb shell monkey -p "$pacote" -c android.intent.category.LAUNCHER 1

ok=0
for _ in $(seq 1 30); do
  sleep 2
  adb shell uiautomator dump /sdcard/tela.xml >/dev/null 2>&1 || continue
  adb shell cat /sdcard/tela.xml > emulador/tela.xml
  if grep -q 'Não foi possível abrir o banco' emulador/tela.xml; then break; fi
  if grep -q 'Nada vence hoje' emulador/tela.xml && grep -q 'Hoje' emulador/tela.xml; then ok=1; break; fi
done

adb exec-out screencap -p > emulador/hoje.png || true
adb logcat -d > emulador/logcat.txt || true

if [ "$ok" != 1 ]; then
  echo "A tela Hoje não apareceu. Veja os artefatos (tela.xml, hoje.png, logcat.txt)."
  grep -iE 'Capacitor|chromium|Console' emulador/logcat.txt | tail -50 || true
  exit 1
fi
echo "Tela Hoje carregou no emulador, com o banco do aparelho."
