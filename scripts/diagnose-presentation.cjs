const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:8099/gameplay.html?presentation=${Date.now()}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);

  await page.evaluate(() => {
    window.__alertShows = 0;
    const card = document.querySelector(".alert-card");
    new MutationObserver(() => {
      if (card.classList.contains("show")) window.__alertShows += 1;
    }).observe(card, { attributes: true, attributeFilter: ["class"] });
  });
  const eventId = `presentation-dedup-${Date.now()}`;
  const payload = { type: "gift", data: { eventId, title: "ONE ALERT ONLY", message: "Duplicate suppression check", sound: "gift", test: true } };
  await page.evaluate(payload => Promise.all([0, 1, 2].map(() => fetch("/api/trigger", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }))), payload);
  await page.locator(".alert-card.show").waitFor({ state: "visible", timeout: 12000 });
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.__alertShows), 1, "duplicate event rendered more than once");
  assert.equal(await page.locator("#alert-title").textContent(), "ONE ALERT ONLY");
  const alertBox = await page.locator(".alert-card.show").boundingBox();
  assert.ok(alertBox, "alert has no rendered bounds");
  const alertCenterX = alertBox.x + alertBox.width / 2;
  const alertCenterY = alertBox.y + alertBox.height / 2;
  assert.ok(Math.abs(alertCenterX - 960) <= 4, `alert is not horizontally centered: ${alertCenterX}`);
  assert.ok(Math.abs(alertCenterY - 540) <= 40, `alert is not vertically centered: ${alertCenterY}`);
  assert.equal(await page.locator(".dispatch-takeover").evaluate(node => getComputedStyle(node).display), "none", "secondary alert takeover is visible");

  await page.evaluate(() => fetch("/api/trigger", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "chat", data: { message: { content: "Readable radio transcript check", sender: { username: "VISUAL_CHECK", identity: { badges: [{ type: "moderator" }], color: "#59e1e6" } } } } }),
  }));
  await page.locator(".radio-message:last-child").waitFor({ state: "visible" });
  const chatFont = parseFloat(await page.locator(".radio-message:last-child > span").evaluate(node => getComputedStyle(node).fontSize));
  assert.ok(chatFont >= 20, `chat font too small: ${chatFont}px`);
  assert.equal(await page.locator(".shift-stat svg").count(), 4, "semantic stat icons missing");
  const layerOrder = await page.evaluate(() => {
    const z = selector => Number(getComputedStyle(document.querySelector(selector)).zIndex || 0);
    return { vignette: z(".aw-ambient"), webcam: z(".facecam"), stats: z(".shift-score"), chat: z(".game-chat") };
  });
  assert.ok(layerOrder.vignette < layerOrder.webcam, "vignette covers webcam");
  assert.ok(layerOrder.vignette < layerOrder.stats, "vignette covers statistics");
  assert.ok(layerOrder.vignette < layerOrder.chat, "vignette covers chat");
  assert.deepEqual(errors, []);

  const code = await context.newPage();
  await code.goto(`http://127.0.0.1:8099/creator-code-west.html?preview=1&presentation=${Date.now()}`, { waitUntil: "domcontentloaded" });
  await code.locator("body.play .lockup").waitFor({ state: "visible" });
  await code.waitForTimeout(12500);
  await code.locator("body.leaving").waitFor({ state: "attached", timeout: 2000 }).catch(() => {});
  await code.waitForTimeout(6000);
  assert.equal(await code.locator("body.play .lockup").count(), 1, "Code West rotation did not return");

  console.log(JSON.stringify({ pass: true, duplicateAlerts: 0, alertCentered: true, chatFont, statIcons: 4, codeRotation: true }));
  await browser.close();
})().catch(error => { console.error(error.stack || error); process.exit(1); });
