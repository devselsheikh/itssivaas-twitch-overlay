import http from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import readline from "node:readline/promises";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const channel = (await rl.question("Twitch channel [itssivaas]: ")).trim() || "itssivaas";
const botUsername = (await rl.question("Bot Twitch username (can be the channel account): ")).trim() || channel;
const clientId = (await rl.question("Twitch application Client ID: ")).trim();
const clientSecret = (await rl.question("Twitch application Client Secret: ")).trim();
if (!clientId || !clientSecret) throw new Error("Client ID and Client Secret are required");
const redirectUri = "http://localhost:8098/twitch/callback";
const state = randomBytes(24).toString("hex");
const verifier = randomBytes(48).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const scopes = [
  "user:read:chat",
  "user:write:chat",
  "moderator:read:followers",
  "channel:read:subscriptions",
  "bits:read",
  "channel:read:redemptions",
].join(" ");
const authorize = new URL("https://id.twitch.tv/oauth2/authorize");
authorize.search = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: scopes, state, code_challenge: challenge, code_challenge_method: "S256", force_verify: "true" });
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, redirectUri);
  if (url.pathname !== "/twitch/callback") return res.writeHead(404).end();
  try {
    if (url.searchParams.get("state") !== state) throw new Error("OAuth state mismatch");
    const response = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code: url.searchParams.get("code") || "", grant_type: "authorization_code", redirect_uri: redirectUri, code_verifier: verifier }) });
    const token = await response.json();
    if (!response.ok || !token.access_token) throw new Error(token.message || "Twitch token exchange failed");
    const privateDir = join(process.cwd(), "private");
    await mkdir(privateDir, { recursive: true });
    await writeFile(join(privateDir, "twitch-config.json"), JSON.stringify({ channel, botUsername, clientId, clientSecret, accessToken: token.access_token, refreshToken: token.refresh_token || "", scope: token.scope || scopes.split(" ") }, null, 2), { mode: 0o600 });
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<h1>Twitch connected</h1><p>Close this tab and return to the terminal.</p>");
    console.log("\nTwitch connected. Configuration saved to private/twitch-config.json");
    setTimeout(() => { server.close(); rl.close(); }, 500);
  } catch (error) { res.writeHead(400, { "Content-Type": "text/plain" }).end(error.message); }
});
server.listen(8098, "127.0.0.1", () => console.log(`\nOpen this URL in a browser and authorize ${botUsername}:\n\n${authorize}\n`));
