const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error" && !message.text().includes("favicon.ico")) errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:8099/gameplay.html?diagnostic=${Date.now()}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);

  const rec0 = await page.locator("[data-rec-time]").textContent();
  await page.waitForTimeout(1100);
  const rec1 = await page.locator("[data-rec-time]").textContent();
  assert.notEqual(rec0, rec1, "bodycam recording clock did not advance");

  const trigger = (type, data) => page.evaluate(({ type, data }) => fetch("/api/trigger", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, data }),
  }).then(response => response.status), { type, data });

  await trigger("chat", { message: { content: "Diagnostic chat online", sender: { username: "SYSTEM_CHECK", identity: { badges: [{ type: "subscriber", text: "III" }], color: "#dcb675" } } } });
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".radio-message:last-child .radio-meta b").textContent(), "SYSTEM_CHECK", "chat did not render");
  assert.equal(await page.locator(".radio-message:last-child").getAttribute("data-rank"), "sub", "chat hierarchy did not render");

  await trigger("gift", { eventId: `diag-gift-${Date.now()}`, title: "DIAGNOSTIC GIFT", message: "Alert replay", sound: "gift", test: true });
  await page.locator(".alert-card.show").waitFor({ state: "visible", timeout: 12000 });
  assert.equal(await page.locator("#alert-title").textContent(), "DIAGNOSTIC GIFT", "gift alert did not render");

  await trigger("spotify", { id: `diag-track-${Date.now()}`, title: "MIDNIGHT PATROL", artist: "DIAGNOSTIC UNIT", cover: "", url: "https://open.spotify.com" });
  await page.locator(".now-playing.show").waitFor({ state: "visible", timeout: 12000 });
  assert.equal(await page.locator("#now-title").textContent(), "MIDNIGHT PATROL", "Spotify card did not render");

  await trigger("reward", { reward: "Kevin Voice TTS", user: "DIAGNOSTIC", effect: "tts", message: "Systems are online.", test: true });
  await page.waitForResponse(response => response.url().includes("/api/tts") && response.status() === 200, { timeout: 15000 });
  assert.equal(await page.locator("#reward-title").textContent(), "KEVIN VOICE TTS", "TTS redeem did not render");
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);

  console.log(JSON.stringify({ pass: true, clock: [rec0, rec1], chat: true, gift: true, spotify: true, tts: true }));
  await browser.close();
})().catch(error => { console.error(error.stack || error); process.exit(1); });
