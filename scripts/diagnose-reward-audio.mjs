const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 6000);
const response = await fetch("http://127.0.0.1:8099/events", { signal: controller.signal });
const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";
let rewardSeen = false;
let audioSeen = false;

await fetch("http://127.0.0.1:8099/api/trigger", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ type: "reward", data: { effect: "cash", reward: "CASH RAIN", user: "PIPELINE TEST" } }),
});

try {
  while (!audioSeen) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";
    for (const frame of frames) {
      if (frame.includes("event: reward\n")) rewardSeen = true;
      if (frame.includes("event: reward-audio-ack\n") && frame.includes('"audioStarted":true')) audioSeen = true;
    }
  }
} catch {}

clearTimeout(timeout);
reader.cancel().catch(() => {});
if (!rewardSeen || !audioSeen) {
  console.error(JSON.stringify({ rewardBroadcast: rewardSeen, nativeAudioAcknowledged: audioSeen }));
  process.exit(1);
}
console.log(JSON.stringify({ rewardBroadcast: true, nativeAudioAcknowledged: true }));
