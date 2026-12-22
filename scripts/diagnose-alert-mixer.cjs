const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:8099/alerts.html?mixer-diagnostic=1");
  await page.waitForTimeout(500);
  const results = [];
  for (const type of ["follow", "sub", "gift", "support", "raid"]) {
    await page.evaluate(async (type) => fetch("/api/trigger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, data: { title: type, message: "mixer diagnostic" } }) }), type);
    await page.waitForTimeout(250);
    results.push({ type, state: await page.evaluate(() => document.documentElement.dataset.alertAudio) });
  }
  console.log(JSON.stringify({ results, errors }));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
