// Imprime o texto visível da página do WebView (document.body.innerText) pelo protocolo do
// DevTools. Só funciona no APK de depuração (WebView depurável) com a porta já encaminhada:
//   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
//   node texto-webview.mjs 9222
// O teste de fumaça usa isto em vez da árvore de acessibilidade do uiautomator, que nem
// sempre recebe o que o JavaScript acrescenta à página.

const porta = Number(process.argv[2] ?? 9222);
const prazo = setTimeout(() => {
  console.error('tempo esgotado');
  process.exit(1);
}, 5000);

const alvos = await (await fetch(`http://127.0.0.1:${porta}/json`)).json();
const pagina = alvos.find((a) => a.type === 'page');
if (!pagina) {
  console.error('nenhuma página no WebView');
  process.exit(1);
}

const ws = new WebSocket(pagina.webSocketDebuggerUrl);
ws.onopen = () => {
  ws.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression: 'document.body.innerText', returnByValue: true },
    }),
  );
};
ws.onmessage = (evento) => {
  const resposta = JSON.parse(evento.data);
  if (resposta.id !== 1) return;
  const valor = resposta.result?.result?.value;
  if (typeof valor !== 'string') {
    console.error('resposta inesperada', JSON.stringify(resposta).slice(0, 300));
    process.exit(1);
  }
  process.stdout.write(valor);
  clearTimeout(prazo);
  ws.close();
  process.exit(0);
};
ws.onerror = () => {
  console.error('falha no WebSocket');
  process.exit(1);
};
