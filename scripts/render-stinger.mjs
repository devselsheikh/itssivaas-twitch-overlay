import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { mkdir, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const root = "C:/Users/Shehab/Documents/New project/arabwest-obs";
const frames = path.join(root, "tmp/stinger-frames-v1");
const outputDir = path.join(root, "public/assets/video");
const output = path.join(outputDir, "arabwest-stinger-v1.webm");
const fps = 60;
const duration = 1.35;
const frameCount = Math.round(fps * duration);

await mkdir(frames, { recursive: true });
await mkdir(outputDir, { recursive: true });
try {
  await stat(output);
  throw new Error(`Output already exists: ${output}`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto("http://127.0.0.1:8099/transition.html", { waitUntil: "networkidle" });
await page.evaluate(() => {
  const stinger = document.querySelector(".stinger");
  const logo = document.querySelector(".stinger-logo");
  stinger.classList.add("play");
  stinger.style.animation = "stinger 1.35s cubic-bezier(.77,0,.18,1) both paused";
  logo.style.animation = "logo 1.35s linear both paused";
});

for (let frame = 0; frame < frameCount; frame += 1) {
  const time = frame / fps;
  await page.evaluate((seconds) => {
    document.querySelector(".stinger").style.animationDelay = `-${seconds}s`;
    document.querySelector(".stinger-logo").style.animationDelay = `-${seconds}s`;
  }, time);
  await page.screenshot({
    path: path.join(frames, `frame-${String(frame).padStart(4, "0")}.png`),
    omitBackground: true,
  });
}
await browser.close();

await new Promise((resolve, reject) => {
  const ffmpeg = spawn(ffmpegPath, [
    "-y",
    "-framerate", String(fps),
    "-i", path.join(frames, "frame-%04d.png"),
    "-c:v", "libvpx-vp9",
    "-pix_fmt", "yuva420p",
    "-auto-alt-ref", "0",
    "-b:v", "0",
    "-crf", "18",
    "-an",
    output,
  ], { stdio: "inherit" });
  ffmpeg.once("error", reject);
  ffmpeg.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)));
});

console.log(output);
