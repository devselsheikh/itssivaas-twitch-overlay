import { readFile, writeFile } from "node:fs/promises";

const parseTags = (raw = "") => Object.fromEntries(raw.split(";").map((part) => {
  const [key, ...value] = part.split("=");
  return [key, value.join("=").replace(/\\s/g, " ").replace(/\\:/g, ";")];
}));

export async function createTwitchBridge({ configPath, onChat, onEvent, onStatus = () => {} }) {
  let config = {};
  try { config = JSON.parse(await readFile(configPath, "utf8")); } catch {}
  const channel = String(config.channel || "itssivaas").toLowerCase().replace(/^#/, "");
  const username = String(config.botUsername || channel).toLowerCase();
  let token = String(config.accessToken || "").replace(/^oauth:/i, "");
  let socket;
  let reconnect;
  let connected = false;
  let error = token ? "" : "Twitch is not configured yet";
  const status = () => ({ configured: Boolean(username && token), connected, channel, botUsername: username, error });
  const publishStatus = () => onStatus(status());
  const send = (message) => {
    if (!connected || socket?.readyState !== WebSocket.OPEN) throw new Error("Twitch chat is not connected");
    socket.send(`PRIVMSG #${channel} :${String(message || "").replace(/[\r\n]+/g, " ").slice(0, 450)}`);
  };
  const alert = (type, title, message, user, amount = 1) => onEvent({ type, data: { title, message, user, amount, source: "twitch", at: Date.now() } });
  const handleLine = async (line) => {
    if (line.startsWith("PING")) return socket?.send("PONG :tmi.twitch.tv");
    const tagMatch = line.match(/^@([^ ]+) /);
    const tags = tagMatch ? parseTags(tagMatch[1]) : {};
    const privmsg = line.match(/^(?:@[^ ]+ )?:([^!]+)![^ ]+ PRIVMSG #[^ ]+ :([\s\S]*)$/);
    if (privmsg) {
      const [, fallbackName, content] = privmsg;
      const name = tags["display-name"] || fallbackName;
      const badges = tags.badges || "";
      const payload = { platform: "twitch", message: { content, sender: { username: name, id: tags["user-id"] || "", user_id: tags["user-id"] || "", badges } }, tags };
      onEvent({ type: "chat", data: payload });
      if (Number(tags.bits || 0) > 0) alert("cheer", "BITS ON PATROL", `${name} dropped ${tags.bits} bits.`, name, Number(tags.bits));
      if (tags["custom-reward-id"]) onEvent({ type: "reward", data: { id: tags.id, title: "CHANNEL POINT REWARD", user: name, input: content, source: "twitch", at: Date.now() } });
      await onChat(payload, send);
      return;
    }
    if (!/ USERNOTICE #/.test(line)) return;
    const name = tags["display-name"] || tags.login || "TWITCH VIEWER";
    const kind = tags["msg-id"] || "notice";
    if (kind === "sub" || kind === "resub") alert("sub", kind === "resub" ? "BACK ON SHIFT" : "NEW UNIT CHECKED IN", `${name} subscribed${tags["msg-param-cumulative-months"] ? ` for ${tags["msg-param-cumulative-months"]} months` : ""}.`, name);
    else if (kind === "subgift" || kind === "anonsubgift") alert("gift", "GIFTED BACKUP", `${name} gifted a subscription to ${tags["msg-param-recipient-display-name"] || "the community"}.`, name);
    else if (kind === "raid") alert("raid", "BACKUP JUST ARRIVED", `${name} raided with ${tags["msg-param-viewerCount"] || "a squad of"} viewers.`, name, Number(tags["msg-param-viewerCount"] || 1));
  };
  const refreshToken = async () => {
    if (!config.refreshToken || !config.clientId || !config.clientSecret) return false;
    const response = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: config.refreshToken, client_id: config.clientId, client_secret: config.clientSecret }) });
    const next = await response.json();
    if (!response.ok || !next.access_token) return false;
    token = next.access_token;
    config.accessToken = token;
    config.refreshToken = next.refresh_token || config.refreshToken;
    await writeFile(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
    return true;
  };
  const connect = () => {
    clearTimeout(reconnect);
    if (!token || !username || typeof WebSocket === "undefined") return publishStatus();
    socket = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
    socket.addEventListener("open", () => {
      socket.send("CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership");
      socket.send(`PASS oauth:${token}`);
      socket.send(`NICK ${username}`);
      socket.send(`JOIN #${channel}`);
    });
    socket.addEventListener("message", ({ data }) => String(data).split("\r\n").filter(Boolean).forEach((line) => {
      if (/ 001 /.test(line)) { connected = true; error = ""; publishStatus(); }
      if (/Login authentication failed|Improperly formatted auth/.test(line)) {
        error = "Refreshing Twitch authentication";
        publishStatus();
        refreshToken().then((ok) => ok ? (socket?.close(), setTimeout(connect, 500)) : (error = "Twitch authentication failed; run npm run setup:twitch again", publishStatus()));
      }
      handleLine(line).catch((reason) => { error = reason.message; publishStatus(); });
    }));
    socket.addEventListener("close", () => { connected = false; publishStatus(); reconnect = setTimeout(connect, 5000); });
    socket.addEventListener("error", () => { error = "Twitch chat connection error"; publishStatus(); });
  };
  connect();
  return { send, status, reconnect: connect };
}
