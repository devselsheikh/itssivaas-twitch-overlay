const port = 9333;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const target = await fetch(`http://127.0.0.1:${port}/json/new?http://127.0.0.1:8099/alerts.html`, { method: "PUT" }).then((r) => r.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = nextId++;
  pending.set(id, resolve);
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.result.value;
await wait(1200);
await evaluate(`fetch('/api/trigger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'gift',data:{title:'DIAGNOSTIC GIFT',message:'Browser delivery test'}})})`);
await wait(700);
const result = await evaluate(`JSON.stringify({card:document.querySelector('.alert-card')?.className,audioState:document.documentElement.dataset.alertAudio,players:[...document.querySelectorAll('audio')].map(a=>({src:a.getAttribute('src'),readyState:a.readyState,paused:a.paused,currentTime:a.currentTime,error:a.error?.code||0}))})`);
console.log(result);
await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`);
socket.close();
