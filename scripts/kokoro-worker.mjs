import { parentPort } from "node:worker_threads";
import { KokoroTTS } from "kokoro-js";

process.env.OMP_NUM_THREADS ||= "2";
process.env.MKL_NUM_THREADS ||= "2";

const model = KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
  dtype: "q8",
  device: "cpu",
});

model.then(() => parentPort.postMessage({ type: "ready" })).catch((error) => {
  parentPort.postMessage({ type: "model-error", error: error.message });
});

let queue = Promise.resolve();
parentPort.on("message", (job) => {
  queue = queue.then(async () => {
    const tts = await model;
    const audio = await tts.generate(job.text, {
      voice: job.voice || "am_michael",
      speed: Number(job.speed || 0.94),
    });
    await audio.save(job.outputPath);
    parentPort.postMessage({ type: "complete", id: job.id });
  }).catch((error) => {
    parentPort.postMessage({ type: "job-error", id: job.id, error: error.message });
  });
});
