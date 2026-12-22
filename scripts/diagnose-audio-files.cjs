const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage();
  const failures = [];
  page.on("requestfailed", (request) => failures.push({ url: request.url(), error: request.failure()?.errorText }));
  await page.goto("http://127.0.0.1:8099/alerts.html?audio-file-diagnostic=1");
  const result = await page.evaluate(async () => {
    const files = ["alert-follow.mp3", "alert-support.mp3", "alert-gift.mp3", "alert-sub.mp3", "alert-raid.mp3"];
    const rows = [];
    for (const file of files) {
      const audio = new Audio(`/assets/audio/${file}?diagnostic=${Date.now()}`);
      audio.preload = "auto";
      document.body.appendChild(audio);
      await new Promise((resolve) => {
        const done = () => resolve();
        audio.addEventListener("canplay", done, { once: true });
        audio.addEventListener("error", done, { once: true });
        setTimeout(done, 4000);
        audio.load();
      });
      let play = "not-run";
      try { await audio.play(); play = "resolved"; } catch (error) { play = `${error.name}:${error.message}`; }
      rows.push({ file, readyState: audio.readyState, networkState: audio.networkState, duration: audio.duration, error: audio.error?.code || 0, play, currentTime: audio.currentTime });
      audio.pause();
      audio.remove();
    }
    return rows;
  });
  console.log(JSON.stringify({ result, failures }, null, 2));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
