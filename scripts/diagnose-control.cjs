const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (message) => errors.push(`console:${message.type()}:${message.text()}`));
  page.on("pageerror", (error) => errors.push(`pageerror:${error.message}`));
  await page.goto("http://127.0.0.1:8099/control-v2.html?diagnostic=1");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "GIFTED SUBS" }).click();
  await page.waitForTimeout(1200);
  console.log(JSON.stringify({ receipt: await page.locator("#alertReceipt").textContent(), errors }));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
