const controller = new AbortController();
const response = await fetch("http://127.0.0.1:8099/events", { signal: controller.signal });
if (!response.ok || !response.body) throw new Error(`SSE connection failed: ${response.status}`);
const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";
const received = new Promise(async (resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Timed out waiting for diagnostic event")), 3500);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.includes("event: diagnostic")) {
        clearTimeout(timer);
        resolve(buffer);
        break;
      }
    }
  } catch (error) { reject(error); }
});
await fetch("http://127.0.0.1:8099/api/trigger", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ type: "diagnostic", data: { ok: true } }),
});
console.log((await received).includes('"ok":true') ? "SSE ROUNDTRIP PASS" : "SSE PAYLOAD FAILED");
controller.abort();
