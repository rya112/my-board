// Prints the visible text of the WebView page (document.body.innerText), or the value of
// another expression (promises are awaited), through the DevTools protocol. Only works on the
// debug APK (debuggable WebView) with the port already forwarded:
//   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
//   node webview-text.mjs 9222 ['expression']
// The smoke test uses this instead of uiautomator's accessibility tree, which does not always
// get what JavaScript adds to the page.

const port = Number(process.argv[2] ?? 9222);
const expression = process.argv[3] ?? 'document.body.innerText';
const timeout = setTimeout(() => {
  console.error('timed out');
  process.exit(1);
}, 5000);

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find((t) => t.type === 'page');
if (!page) {
  console.error('no page in the WebView');
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
ws.onopen = () => {
  ws.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true, awaitPromise: true },
    }),
  );
};
ws.onmessage = (event) => {
  const response = JSON.parse(event.data);
  if (response.id !== 1) return;
  const value = response.result?.result?.value;
  if (response.result?.exceptionDetails || value === undefined) {
    console.error('unexpected response', JSON.stringify(response).slice(0, 300));
    process.exit(1);
  }
  process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value));
  clearTimeout(timeout);
  ws.close();
  process.exit(0);
};
ws.onerror = () => {
  console.error('WebSocket failure');
  process.exit(1);
};
