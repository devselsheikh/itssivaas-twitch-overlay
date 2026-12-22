import { readFile, writeFile } from "node:fs/promises";

const EVENTSUB_URL = "wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=30";
export const REQUIRED_TWITCH_SCOPES = [
  "user:read:chat",
  "user:write:chat",
  "moderator:read:followers",
  "channel:read:subscriptions",
  "bits:read",
  "channel:read:redemptions",
];

const eventAlert = (type, title, message, user, amount = 1, extra = {}) => ({
  type,
  data: { title, message, user, amount, source: "twitch", at: Date.now(), ...extra },
});

export function normalizeTwitchEvent(subscriptionType, event = {}) {
  const user = event.user_name || event.user_login || event.from_broadcaster_user_name || "TWITCH VIEWER";
  if (subscriptionType === "channel.chat.message") return {
    type: "chat",
    data: {
      platform: "twitch",
      message: {
        content: event.message?.text || "",
        sender: {
          username: user,
          id: event.chatter_user_id || event.user_id || "",
          user_id: event.chatter_user_id || event.user_id || "",
          identity: { badges: event.badges || [], color: event.color || "" },
          badges: event.badges || [],
        },
      },
    },
  };
  if (subscriptionType === "channel.follow") return eventAlert("follow", "NEW FOLLOWER", `${user} joined the Mammoth herd.`, user);
  if (subscriptionType === "channel.subscribe") return eventAlert("sub", "NEW SUBSCRIBER", `${user} joined the Mammoth unit.`, user, Number(event.tier || 1));
  if (subscriptionType === "channel.subscription.gift") {
    const amount = Number(event.total || 1);
    return eventAlert("gift", "GIFTED SUBS", `${user} gifted ${amount} subscription${amount === 1 ? "" : "s"} to the herd.`, user, amount);
  }
  if (subscriptionType === "channel.cheer") {
    const amount = Number(event.bits || 0);
    return eventAlert("cheer", "BITS RECEIVED", `${user} dropped ${amount} bits.`, user, amount);
  }
  if (subscriptionType === "channel.raid") {
    const amount = Number(event.viewers || 1);
    const raider = event.from_broadcaster_user_name || user;
    return eventAlert("raid", "THE HERD JUST GREW", `${raider} raided with ${amount} viewer${amount === 1 ? "" : "s"}.`, raider, amount);
  }
  if (subscriptionType === "channel.channel_points_custom_reward_redemption.add") return {
    type: "reward",
    data: {
      id: event.id,
      redemptionId: event.id,
      title: event.reward?.title || "CHANNEL POINT REWARD",
      reward: event.reward?.title || "CHANNEL POINT REWARD",
      user,
      input: event.user_input || "",
      cost: Number(event.reward?.cost || 0),
      source: "twitch",
      at: Date.now(),
    },
  };
  return null;
}

export async function createTwitchBridge({ configPath, onChat, onEvent, onStatus = () => {}, fetchImpl = fetch, WebSocketImpl = WebSocket }) {
  let config = {};
  try { config = JSON.parse(await readFile(configPath, "utf8")); } catch {}
  const channel = String(config.channel || "itssivaas").toLowerCase().replace(/^#/, "");
  let accessToken = String(config.accessToken || "").replace(/^oauth:/i, "");
  let socket;
  let reconnectTimer;
  let reconnectDelay = 2500;
  let connected = false;
  let sessionId = "";
  let botUserId = "";
  let broadcasterUserId = "";
  let botUsername = String(config.botUsername || channel).toLowerCase();
  let subscriptions = [];
  let lastEventAt = 0;
  let error = accessToken ? "Starting Twitch EventSub" : "Twitch is not configured; run npm run setup:twitch";

  const status = () => ({
    configured: Boolean(config.clientId && accessToken),
    connected,
    transport: "eventsub-websocket",
    channel,
    botUsername,
    botUserId,
    broadcasterUserId,
    subscriptions,
    lastEventAt,
    requiredScopes: REQUIRED_TWITCH_SCOPES,
    grantedScopes: config.scope || [],
    error,
  });
  const publishStatus = () => onStatus(status());
  const authHeaders = () => ({ Authorization: `Bearer ${accessToken}`, "Client-Id": config.clientId, "Content-Type": "application/json" });
  const twitchFetch = async (url, options = {}) => {
    const response = await fetchImpl(url, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `Twitch API ${response.status}`);
    return data;
  };
  const refreshAccessToken = async () => {
    if (!config.refreshToken || !config.clientId || !config.clientSecret) throw new Error("Twitch token expired; run npm run setup:twitch again");
    const response = await fetchImpl("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: config.refreshToken, client_id: config.clientId, client_secret: config.clientSecret }),
    });
    const next = await response.json().catch(() => ({}));
    if (!response.ok || !next.access_token) throw new Error(next.message || "Twitch token refresh failed");
    accessToken = next.access_token;
    config.accessToken = accessToken;
    config.refreshToken = next.refresh_token || config.refreshToken;
    config.scope = next.scope || config.scope || [];
    await writeFile(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
  };
  const validateAndResolveUsers = async () => {
    let validationResponse = await fetchImpl("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: `OAuth ${accessToken}` } });
    if (validationResponse.status === 401) {
      await refreshAccessToken();
      validationResponse = await fetchImpl("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: `OAuth ${accessToken}` } });
    }
    const validation = await validationResponse.json().catch(() => ({}));
    if (!validationResponse.ok || !validation.user_id) throw new Error(validation.message || "Twitch token validation failed");
    botUserId = validation.user_id;
    botUsername = validation.login || botUsername;
    config.scope = validation.scopes || config.scope || [];
    const missing = REQUIRED_TWITCH_SCOPES.filter((scope) => !config.scope.includes(scope));
    if (missing.length) throw new Error(`Twitch authorization is outdated. Run npm run setup:twitch again. Missing: ${missing.join(", ")}`);
    const users = await twitchFetch(`https://api.twitch.tv/helix/users?login=${encodeURIComponent(channel)}`);
    broadcasterUserId = users.data?.[0]?.id || "";
    if (!broadcasterUserId) throw new Error(`Twitch channel not found: ${channel}`);
  };
  const createSubscription = async (type, version, condition) => {
    await twitchFetch("https://api.twitch.tv/helix/eventsub/subscriptions", {
      method: "POST",
      body: JSON.stringify({ type, version, condition, transport: { method: "websocket", session_id: sessionId } }),
    });
    subscriptions.push(type);
    publishStatus();
  };
  const subscribe = async () => {
    subscriptions = [];
    const channelCondition = { broadcaster_user_id: broadcasterUserId };
    const requested = [
      ["channel.chat.message", "1", { ...channelCondition, user_id: botUserId }],
      ["channel.follow", "2", { ...channelCondition, moderator_user_id: botUserId }],
      ["channel.subscribe", "1", channelCondition],
      ["channel.subscription.gift", "1", channelCondition],
      ["channel.cheer", "1", channelCondition],
      ["channel.raid", "1", { to_broadcaster_user_id: broadcasterUserId }],
      ["channel.channel_points_custom_reward_redemption.add", "1", channelCondition],
    ];
    for (const [type, version, condition] of requested) {
      try { await createSubscription(type, version, condition); }
      catch (reason) { error = `${type}: ${reason.message}`; publishStatus(); }
    }
    if (!subscriptions.includes("channel.chat.message")) throw new Error(error || "Twitch chat subscription failed");
    error = subscriptions.length === requested.length ? "" : `Connected with ${subscriptions.length}/${requested.length} Twitch event subscriptions`;
    connected = true;
    reconnectDelay = 2500;
    publishStatus();
  };
  const send = async (message) => {
    if (!connected || !broadcasterUserId || !botUserId) throw new Error("Twitch EventSub is not connected");
    await twitchFetch("https://api.twitch.tv/helix/chat/messages", {
      method: "POST",
      body: JSON.stringify({ broadcaster_id: broadcasterUserId, sender_id: botUserId, message: String(message || "").replace(/[\r\n]+/g, " ").slice(0, 450) }),
    });
  };
  const scheduleReconnect = () => {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => connect(), reconnectDelay);
    reconnectDelay = Math.min(30000, Math.round(reconnectDelay * 1.6));
  };
  const handleNotification = async (frame) => {
    const subscriptionType = frame.metadata?.subscription_type || frame.payload?.subscription?.type;
    const normalized = normalizeTwitchEvent(subscriptionType, frame.payload?.event || {});
    if (!normalized) return;
    lastEventAt = Date.now();
    onEvent(normalized);
    if (normalized.type === "chat") await onChat(normalized.data, send);
    publishStatus();
  };
  const connect = async (url = EVENTSUB_URL, migrating = false) => {
    clearTimeout(reconnectTimer);
    connected = false;
    publishStatus();
    try {
      if (!config.clientId || !accessToken) return;
      if (!broadcasterUserId) await validateAndResolveUsers();
      const nextSocket = new WebSocketImpl(url);
      nextSocket.addEventListener("open", () => { error = "Waiting for Twitch EventSub welcome"; publishStatus(); });
      nextSocket.addEventListener("message", ({ data }) => {
        let frame;
        try { frame = JSON.parse(String(data)); } catch { return; }
        const kind = frame.metadata?.message_type;
        if (kind === "session_welcome") {
          socket = nextSocket;
          sessionId = frame.payload?.session?.id || "";
          if (migrating) { connected = true; error = ""; reconnectDelay = 2500; publishStatus(); }
          else subscribe().catch((reason) => { error = reason.message; connected = false; publishStatus(); nextSocket.close(); });
        } else if (kind === "session_reconnect") {
          const reconnectUrl = frame.payload?.session?.reconnect_url;
          if (reconnectUrl) connect(reconnectUrl, true).catch(() => scheduleReconnect());
        } else if (kind === "notification") handleNotification(frame).catch((reason) => { error = reason.message; publishStatus(); });
        else if (kind === "revocation") { error = `Twitch revoked ${frame.payload?.subscription?.type || "an event"}: ${frame.payload?.subscription?.status || "unknown"}`; publishStatus(); }
      });
      nextSocket.addEventListener("close", () => {
        if (socket === nextSocket) socket = null;
        if (!migrating || !socket) { connected = false; error = error || "Twitch EventSub reconnecting"; publishStatus(); scheduleReconnect(); }
      });
      nextSocket.addEventListener("error", () => { error = "Twitch EventSub WebSocket error"; publishStatus(); });
    } catch (reason) {
      error = reason.message;
      connected = false;
      publishStatus();
      scheduleReconnect();
    }
  };

  connect();
  return { send, status, reconnect: () => connect() };
}
