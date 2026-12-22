import http from "node:http";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { Worker } from "node:worker_threads";
import { historyToKickletEvent, normalizeKickletEvent } from "./kicklet-events.mjs";
import { createFeatureDirector } from "./feature-director.mjs";
import { heartbeatReply } from "./lib/centrifugo-heartbeat.mjs";
import { createTwitchBridge } from "./twitch-bridge.mjs";

const root = join(process.cwd(), "public");
const port = Number(process.env.PORT || 8099);
const privateDir = join(process.cwd(), "private");
const kickCredentialsPath = join(privateDir, "kick-credentials.json");
const spotifyCredentialsPath = join(privateDir, "spotify-credentials.json");
const twitchConfigPath = join(privateDir, "twitch-config.json");
const rewardStatePath = join(privateDir, "reward-delivery.json");
const shiftScorePath = join(privateDir, "shift-score.json");
const impoundPath = join(privateDir, "impounds.json");
const watchTimePath = join(privateDir, "watch-time.json");
const followerMonitorPath = join(privateDir, "follower-monitor.json");
const streamSettingsPath = join(privateDir, "stream-settings.json");
const featureStatePath = join(privateDir, "experience-features.json");
const ttsPublicDir = join(root, "generated", "tts");
const ttsScriptPath = join(process.cwd(), "scripts", "synthesize-tts.ps1");
const kokoroWorkerPath = new URL("./scripts/kokoro-worker.mjs", import.meta.url);
let savedKick = {};
let savedSpotify = {};
let savedRewardState = {};
let savedShiftScore = {};
let savedImpounds = {};
let savedWatchTime = {};
let savedFollowerMonitor = {};
let savedStreamSettings = {};
try {
  savedKick = JSON.parse(await readFile(kickCredentialsPath, "utf8"));
} catch {}
try {
  savedSpotify = JSON.parse(await readFile(spotifyCredentialsPath, "utf8"));
} catch {}
try {
  savedRewardState = JSON.parse(await readFile(rewardStatePath, "utf8"));
} catch {}
try {
  savedShiftScore = JSON.parse(await readFile(shiftScorePath, "utf8"));
} catch {}
try {
  savedImpounds = JSON.parse(await readFile(impoundPath, "utf8"));
} catch {}
try {
  savedWatchTime = JSON.parse(await readFile(watchTimePath, "utf8"));
} catch {}
try {
  savedFollowerMonitor = JSON.parse(await readFile(followerMonitorPath, "utf8"));
} catch {}
try {
  savedStreamSettings = JSON.parse(await readFile(streamSettingsPath, "utf8"));
} catch {}
const clients = new Set();
const state = {
  followers: 257,
  followerTarget: 300,
  donations: 43,
  donationTarget: 100,
  breakStatus: { visible: false, title: "BRB", message: "GRABBING FOOD", detail: "PATROL RESUMES SHORTLY" },
  heat: { value: 0, max: 100, reason: "PATROL IDLE" },
  shiftScore: {
    alpha: Number(savedShiftScore.alpha || 0),
    bravo: Number(savedShiftScore.bravo || 0),
    doorcheck: Number(savedShiftScore.doorcheck || 0),
    last: savedShiftScore.last || null,
    startedAt: Number(savedShiftScore.startedAt || Date.now()),
    vote: null,
  },
  impounds: { count: Number.isFinite(Number(savedImpounds.count)) ? Number(savedImpounds.count) : 368, lastDelta: 0, updatedAt: Number(savedImpounds.updatedAt || Date.now()) },
  interactions: {
    blackout: false,
    current: null,
    queue: [],
    history: [],
    updatedAt: Date.now(),
  },
  settings: {
    performanceMode: Boolean(savedStreamSettings.performanceMode),
    masterVolume: Math.max(0, Math.min(1, Number(savedStreamSettings.masterVolume ?? 0.85))),
    alertVolume: Math.max(0, Math.min(1, Number(savedStreamSettings.alertVolume ?? 0.82))),
    rewardVolume: Math.max(0, Math.min(1, Number(savedStreamSettings.rewardVolume ?? 0.72))),
    ttsVolume: Math.max(0, Math.min(1, Number(savedStreamSettings.ttsVolume ?? 0.9))),
    spotifyVolume: Math.max(0, Math.min(100, Number(savedStreamSettings.spotifyVolume ?? 65))),
  },
  supporters: {},
  patrolState: { mode: "idle", label: "IDLE PATROL", detail: "DAVIS NIGHT SHIFT", at: Date.now() },
  timeline: [],
};
const kick = {
  connected: false,
  token: String(savedKick.accessToken || ""),
  refreshToken: String(savedKick.refreshToken || ""),
  tokenExpiresAt: Number(savedKick.tokenExpiresAt || 0),
  clientId: String(savedKick.clientId || ""),
  clientSecret: String(savedKick.clientSecret || ""),
  oauthState: "",
  verifier: "",
  seen: new Set(Array.isArray(savedRewardState.delivered) ? savedRewardState.delivered : []),
  pending: new Map(),
  delivered: new Set(Array.isArray(savedRewardState.delivered) ? savedRewardState.delivered : []),
  timer: null,
  primed: false,
  error: "",
  scope: String(savedKick.scope || ""),
};
const kickRedirectUri = "http://127.0.0.1:8099/oauth/callback";
const spotify = {
  connected: false,
  token: String(savedSpotify.accessToken || ""),
  refreshToken: String(savedSpotify.refreshToken || ""),
  tokenExpiresAt: Number(savedSpotify.tokenExpiresAt || 0),
  clientId: String(savedSpotify.clientId || ""),
  clientSecret: String(savedSpotify.clientSecret || ""),
  oauthState: "",
  verifier: "",
  trackId: "",
  currentTrack: null,
  progress: 0,
  timer: null,
  error: "",
  queue: [],
  requestCooldowns: new Map(),
  lastSkipAt: 0,
  scope: String(savedSpotify.scope || ""),
  retryDelay: 5000,
  lastSuccessAt: 0,
  lastAttemptAt: 0,
};
const spotifyRedirectUri = `http://127.0.0.1:${port}/spotify/callback`;
const kickChat = { socket: null, reconnect: null, generation: 0, connected: false, lastMessageAt: 0, lastCommandAt: 0, lastReplyAt: 0, lastPongAt: 0, reconnectDelay: 3000, error: "" };
const kickViewerNames = new Map();
const kickRewardNames = new Map();
const heatTracker = { users: new Map(), maxed: false };
const shiftTracker = {
  requiredVotes: 2,
  voteWindowMs: 20000,
  lockMs: 20000,
  lockedUntil: 0,
  votes: { alpha: new Map(), bravo: new Map(), doorcheck: new Map() },
  unknown: new Map(),
};
const watchTracker = {
  users: new Map(Object.entries(savedWatchTime.users || {})),
  active: new Map(),
  dirty: false,
};
const followerMonitor = {
  count: Number.isFinite(Number(savedFollowerMonitor.count)) ? Number(savedFollowerMonitor.count) : null,
  pendingDelta: 0,
  recentNamed: [],
  pendingTimer: null,
  timer: null,
};
const ttsTracker = { users: new Map(), globalAt: 0 };
const sessionChatters = new Set();
const kicklet = {
  hash: "",
  userId: 0,
  kickId: 0,
  connected: false,
  socket: null,
  ping: null,
  poll: null,
  primed: false,
  seen: new Set(),
  recent: new Map(),
};
const persistKick = async () => {
  await mkdir(privateDir, { recursive: true });
  await writeFile(kickCredentialsPath, JSON.stringify({
    clientId: kick.clientId,
    clientSecret: kick.clientSecret,
    accessToken: kick.token,
    refreshToken: kick.refreshToken,
    tokenExpiresAt: kick.tokenExpiresAt,
    scope: kick.scope,
  }, null, 2), { encoding: "utf8", mode: 0o600 });
};
const persistRewardState = async () => {
  await mkdir(privateDir, { recursive: true });
  const delivered = [...kick.delivered].slice(-500);
  kick.delivered = new Set(delivered);
  await writeFile(rewardStatePath, JSON.stringify({ delivered }, null, 2), { encoding: "utf8", mode: 0o600 });
};
const persistShiftScore = async () => {
  await mkdir(privateDir, { recursive: true });
  await writeFile(shiftScorePath, JSON.stringify(state.shiftScore, null, 2), { encoding: "utf8", mode: 0o600 });
};
const persistImpounds = async () => {
  await mkdir(privateDir, { recursive: true });
  await writeFile(impoundPath, JSON.stringify(state.impounds, null, 2), { encoding: "utf8", mode: 0o600 });
};
const persistWatchTime = async () => {
  if (!watchTracker.dirty) return;
  watchTracker.dirty = false;
  await mkdir(privateDir, { recursive: true });
  await writeFile(watchTimePath, JSON.stringify({ users: Object.fromEntries(watchTracker.users) }, null, 2), { encoding: "utf8", mode: 0o600 });
};
const persistFollowerMonitor = async () => {
  await mkdir(privateDir, { recursive: true });
  await writeFile(followerMonitorPath, JSON.stringify({ count: followerMonitor.count, updatedAt: Date.now() }, null, 2), { encoding: "utf8", mode: 0o600 });
};
const persistStreamSettings = async () => {
  await mkdir(privateDir, { recursive: true });
  await writeFile(streamSettingsPath, JSON.stringify(state.settings, null, 2), { encoding: "utf8", mode: 0o600 });
};
const watchKey = (senderId, username) => String(senderId || username || "").trim().toLowerCase();
const touchWatchTime = (senderId, username) => {
  const key = watchKey(senderId, username);
  if (!key) return null;
  const current = watchTracker.users.get(key) || { username, seconds: 0, updatedAt: Date.now() };
  current.username = username || current.username;
  current.updatedAt = Date.now();
  watchTracker.users.set(key, current);
  watchTracker.active.set(key, Date.now());
  watchTracker.dirty = true;
  return current;
};
const formatWatchTime = (seconds = 0) => {
  const totalMinutes = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${totalMinutes} minute${totalMinutes === 1 ? "" : "s"}`;
  return `${hours} hour${hours === 1 ? "" : "s"}${minutes ? ` ${minutes} minute${minutes === 1 ? "" : "s"}` : ""}`;
};
const base64url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const sanitizeTts = (value) => String(value || "")
  .replace(/https?:\/\/\S+|www\.\S+/gi, " link removed ")
  .replace(/(.)\1{5,}/gi, "$1$1$1")
  .replace(/[<>\[\]{}]/g, " ")
  .replace(/\b(?:n[i1]gg(?:er|a)|f[a@]gg?[o0]t|c[u*]nt)\b/gi, "redacted")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, 800);
let kokoroWorker;
let kokoroJobId = 0;
const kokoroJobs = new Map();
const kokoroState = { ready: false, error: "", engine: "Kokoro 82M q8", voice: "bm_george" };
const startKokoroWorker = () => {
  if (kokoroWorker) return kokoroWorker;
  kokoroWorker = new Worker(kokoroWorkerPath);
  kokoroWorker.on("message", (message) => {
    if (message.type === "ready") {
      kokoroState.ready = true;
      kokoroState.error = "";
      return;
    }
    if (message.type === "model-error") {
      kokoroState.ready = false;
      kokoroState.error = message.error || "Kokoro model failed to load";
      return;
    }
    const pending = kokoroJobs.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    kokoroJobs.delete(message.id);
    if (message.type === "complete") pending.resolve();
    else pending.reject(new Error(message.error || "Kokoro generation failed"));
  });
  kokoroWorker.on("error", (error) => {
    kokoroState.ready = false;
    kokoroState.error = error.message;
    for (const pending of kokoroJobs.values()) pending.reject(error);
    kokoroJobs.clear();
    kokoroWorker = null;
  });
  kokoroWorker.unref();
  return kokoroWorker;
};
const generateKokoroTts = (text, outputPath, mode) => new Promise((resolve, reject) => {
  const id = ++kokoroJobId;
  const profiles = {
    tts: { voice: "bm_george", speed: 1.15 },
    dispatch: { voice: "bm_george", speed: 1.1 },
    megaphone: { voice: "bm_george", speed: 1.08 },
    roast: { voice: "bm_george", speed: 1.13 },
  };
  const profile = profiles[mode] || profiles.tts;
  const timer = setTimeout(() => {
    kokoroJobs.delete(id);
    reject(new Error("Kokoro generation timed out"));
  }, 60000);
  kokoroJobs.set(id, { resolve, reject, timer });
  startKokoroWorker().postMessage({ id, text, outputPath, ...profile });
});
const generateLocalTts = async (text, mode = "tts") => {
  const safeMode = ["tts", "dispatch", "megaphone", "roast"].includes(mode) ? mode : "tts";
  const safeText = sanitizeTts(text);
  if (!safeText) throw new Error("TTS message is empty");
  const hash = createHash("sha256").update(`kokoro-q8-george-v3:${safeMode}:${safeText}`).digest("hex").slice(0, 24);
  const fileName = `${hash}.wav`;
  const outputPath = join(ttsPublicDir, fileName);
  try { await access(outputPath); return `/generated/tts/${fileName}`; } catch {}
  await mkdir(ttsPublicDir, { recursive: true });
  try {
    await generateKokoroTts(safeText, outputPath, safeMode);
    return `/generated/tts/${fileName}`;
  } catch (kokoroError) {
    kokoroState.error = kokoroError.message;
    const fallbackName = `windows-${hash}.wav`;
    const fallbackPath = join(ttsPublicDir, fallbackName);
    try { await access(fallbackPath); return `/generated/tts/${fallbackName}`; } catch {}
    const encoded = Buffer.from(safeText, "utf8").toString("base64");
    await new Promise((resolve, reject) => execFile(
      "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ttsScriptPath, "-TextBase64", encoded, "-OutputPath", fallbackPath, "-Mode", safeMode === "dispatch" ? "tts" : safeMode],
      { windowsHide: true, timeout: 15000 },
      (error) => error ? reject(error) : resolve(),
    ));
    return `/generated/tts/${fallbackName}`;
  }
};
const persistSpotify = async () => {
  await mkdir(privateDir, { recursive: true });
  await writeFile(spotifyCredentialsPath, JSON.stringify({
    clientId: spotify.clientId,
    clientSecret: spotify.clientSecret,
    accessToken: spotify.token,
    refreshToken: spotify.refreshToken,
    tokenExpiresAt: spotify.tokenExpiresAt,
    scope: spotify.scope,
  }, null, 2), { encoding: "utf8", mode: 0o600 });
};

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".ttf": "font/ttf",
  ".webp": "image/webp",
  ".png": "image/png",
};
const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const broadcast = (event, data) => {
  for (const client of clients) send(client, event, data);
};
const supporterKinds = new Set(["follow", "sub", "gift", "raid", "support"]);
const supporterDetail = (type, amount = 0) => {
  if (type === "follow") return "FOLLOWED THE CHANNEL";
  if (type === "sub") return Number(amount) > 1 ? `${amount} MONTH SUBSCRIBER` : "NEW SUBSCRIBER";
  if (type === "gift") return `${Math.max(1, Number(amount) || 1)} GIFTED SUB${Number(amount) === 1 ? "" : "S"}`;
  if (type === "raid") return Number(amount) > 0 ? `RAIDED WITH ${amount}` : "RAIDED THE PATROL";
  return Number(amount) > 0 ? `SUPPORTED WITH $${amount}` : "SUPPORTED THE STREAM";
};
const updateSupporter = (type, data = {}, notify = true) => {
  if (!supporterKinds.has(type)) return false;
  const name = String(data.user || data.username || "").trim();
  if (!name || /^(anonymous|anonymous viewer|viewer)$/i.test(name)) return false;
  const at = Number.isFinite(Number(data.at)) ? Number(data.at) : (Date.parse(data.at) || Date.now());
  const current = state.supporters[type];
  if (current && Number(current.at || 0) >= at && current.name === name && Number(current.amount || 0) === Number(data.amount || 0)) return false;
  state.supporters[type] = { type, name, amount: Number(data.amount || 0), detail: data.detail || supporterDetail(type, data.amount), at };
  if (notify) broadcast("supporters", state.supporters);
  return true;
};
const seedSupporters = (history = {}) => {
  const latest = (rows, predicate = () => true) => [...(rows || [])].filter(predicate).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  const follow = latest(history.follows);
  const sub = latest(history.subscriptions, (row) => Number(row.amount || 1) <= 1);
  const gift = latest(history.subscriptions, (row) => Number(row.amount || 0) > 1);
  const raid = latest(history.hosts);
  let changed = false;
  if (follow) changed = updateSupporter("follow", { user: follow.username, amount: 1, at: follow.createdAt }, false) || changed;
  if (sub) changed = updateSupporter("sub", { user: sub.username, amount: sub.amount || 1, at: sub.createdAt }, false) || changed;
  if (gift) changed = updateSupporter("gift", { user: gift.username, amount: gift.amount, at: gift.createdAt }, false) || changed;
  if (raid) changed = updateSupporter("raid", { user: raid.username, amount: raid.amount, at: raid.createdAt }, false) || changed;
  if (changed) broadcast("supporters", state.supporters);
};
const publishShiftScore = () => {
  broadcast("shift-score", state.shiftScore);
  persistShiftScore().catch(() => {});
};
const publishMilestone = (kind, value, title, copy) => broadcast("milestone", { kind, value, title, copy, at: Date.now() });
const pushTimeline = (kind, title, detail = "") => {
  const item = { id: randomUUID(), kind, title: String(title || kind).toUpperCase(), detail: String(detail || "").toUpperCase(), at: Date.now() };
  state.timeline = [item, ...state.timeline].slice(0, 3);
  broadcast("timeline", state.timeline);
  return item;
};
const setPatrolState = (mode, label = "", detail = "") => {
  const allowed = new Set(["idle", "active", "priority", "community"]);
  const next = allowed.has(mode) ? mode : "idle";
  state.patrolState = { mode: next, label: String(label || next).toUpperCase(), detail: String(detail || "DAVIS NIGHT SHIFT").toUpperCase(), at: Date.now() };
  broadcast("patrol-state", state.patrolState);
};
const maybeShiftMilestone = (kind, value) => {
  if (value > 0 && value % 5 === 0) publishMilestone(kind, value, `${kind.toUpperCase()} STREAK`, `${value} VERIFIED ${kind.toUpperCase()} CALLS THIS SHIFT`);
};
const maybeImpoundMilestone = (value) => {
  if (value > 0 && value % 10 === 0) publishMilestone("impound", value, "TOW YARD RECORD", `${value} IMPOUNDS // $${(value * 5000).toLocaleString("en-US")} GENERATED`);
};
const clearExpiredShiftVotes = (now = Date.now()) => {
  for (const code of ["alpha", "bravo", "doorcheck"]) {
    for (const [user, at] of shiftTracker.votes[code]) {
      if (now - at >= shiftTracker.voteWindowMs) shiftTracker.votes[code].delete(user);
    }
  }
};
const shiftVoteSnapshot = (kind = "") => {
  const code = ["alpha", "bravo", "doorcheck"].includes(kind) ? kind : "";
  const voters = code ? [...shiftTracker.votes[code].keys()] : [];
  return { kind: code || null, votes: voters.length, required: shiftTracker.requiredVotes, voters, lockedUntil: shiftTracker.lockedUntil };
};
const registerShiftCall = (kind, username = "VIEWER", { verified = false } = {}) => {
  const code = String(kind || "").toLowerCase();
  if (!["alpha", "bravo", "doorcheck"].includes(code)) return { ok: false, reason: "UNKNOWN CALL" };
  const user = String(username || "VIEWER").trim() || "VIEWER";
  const now = Date.now();
  if (!verified) {
    if (now < shiftTracker.lockedUntil) {
      return { ok: false, locked: true, reason: "SHIFT TALLY LOCKED", remaining: Math.ceil((shiftTracker.lockedUntil - now) / 1000) };
    }
    clearExpiredShiftVotes(now);
    const userKey = user.toLowerCase();
    if (shiftTracker.votes[code].has(userKey)) {
      return { ok: false, duplicate: true, reason: `${code.toUpperCase()} vote already logged`, ...shiftVoteSnapshot(code) };
    }
    shiftTracker.votes[code].set(userKey, now);
    const vote = shiftVoteSnapshot(code);
    state.shiftScore.vote = vote;
    publishShiftScore();
    if (vote.votes < vote.required) return { ok: true, pending: true, score: state.shiftScore, ...vote };
  }
  const voters = verified ? [user] : [...shiftTracker.votes[code].keys()];
  state.shiftScore[code] += 1;
  shiftTracker.lockedUntil = now + shiftTracker.lockMs;
  shiftTracker.votes.alpha.clear();
  shiftTracker.votes.bravo.clear();
  shiftTracker.votes.doorcheck.clear();
  state.shiftScore.last = { kind: code, username: user, voters, at: now };
  state.shiftScore.vote = { kind: code, votes: voters.length, required: shiftTracker.requiredVotes, voters, verified: true, lockedUntil: shiftTracker.lockedUntil };
  publishShiftScore();
  maybeShiftMilestone(code, state.shiftScore[code]);
  pushTimeline(code, `${code.toUpperCase()} VERIFIED`, `${state.shiftScore[code]} THIS SHIFT`);
  addPatrolHeat(2, `${code.toUpperCase()} CALL`, user);
  broadcast("reward", {
    effect: "tts",
    reward: `${code.toUpperCase()} DROP`,
    user,
    message: shiftVoiceLine(code, state.shiftScore[code], user),
    source: "shift-call",
  });
  return { ok: true, verified: true, voters, score: state.shiftScore };
};
const adjustShiftScore = (kind, delta, username = "CONTROL") => {
  const code = String(kind || "").toLowerCase();
  if (!["alpha", "bravo", "doorcheck"].includes(code)) throw new Error("UNKNOWN CALL");
  const step = Math.sign(Number(delta || 0));
  if (!step) throw new Error("ADJUSTMENT MUST BE +1 OR -1");
  state.shiftScore[code] = Math.max(0, state.shiftScore[code] + step);
  state.shiftScore.last = { kind: code, username, manual: true, delta: step, at: Date.now() };
  state.shiftScore.vote = null;
  publishShiftScore();
  if (step > 0) maybeShiftMilestone(code, state.shiftScore[code]);
  return state.shiftScore;
};
const resetShiftScore = () => {
  state.shiftScore = { alpha: 0, bravo: 0, doorcheck: 0, last: null, startedAt: Date.now(), vote: null };
  shiftTracker.votes.alpha.clear();
  shiftTracker.votes.bravo.clear();
  shiftTracker.votes.doorcheck.clear();
  shiftTracker.lockedUntil = 0;
  publishShiftScore();
};
let lastImpoundVoiceLine = "";
const pickImpoundLine = (lines) => {
  const available = lines.filter((line) => line !== lastImpoundVoiceLine);
  const line = available[Math.floor(Math.random() * available.length)] || lines[0];
  lastImpoundVoiceLine = line;
  return line;
};
const impoundVoiceLine = (count, delta) => {
  const routine = [
    `Impound ${count}. The car was fast. The decision making was not.`,
    `Tow truck inbound. The suspect is being promoted to pedestrian.`,
    `Vehicle secured. That escape plan lasted about as long as the fuel light.`,
    `Impound ${count}. Keys confiscated. Ego left unsecured at the scene.`,
    `Another car for the yard. Davis criminals remain undefeated at losing vehicles.`,
    `Vehicle processed. The owner may now enjoy Los Santos public transportation.`,
    `Impound confirmed. West collected the car before the driver collected a clue.`,
    `Tow unit rolling. The criminal said it was borrowed. The paperwork said absolutely not.`,
    `Impound ${count}. Beautiful car. Tragic choice of driver.`,
    `Vehicle seized. Please stand by while every bad decision is placed on one invoice.`,
    `Another ride removed. The suspect has unlocked the premium walking package.`,
    `Tow yard wins again. Criminal strategy remains under investigation.`,
    `Impound complete. Four wheels entered the scene. Zero good ideas left it.`,
    `Vehicle secured. Dispatch rates that getaway attempt one star out of five.`,
    `Impound ${count}. The driver requested mercy. The tow truck requested the address.`,
    `Car collected. Somewhere, an insurance agent just sighed deeply.`,
    `Five K to the economy. Chris has detected revenue and is approaching rapidly.`,
    `Another five K fine. Chris calls this community development. The driver calls it robbery.`,
    `Vehicle seized. The getaway car has been reassigned to the standing-still department.`,
    `Tow confirmed. The driver is now running a zero-emissions escape plan.`,
    `Impound ${count}. That car had horsepower. The driver brought hamster power.`,
    `Vehicle secured. The suspect selected hard mode and forgot to read the controls.`,
    `Tow yard delivery complete. Bad decisions now available in long-term parking.`,
    `Impound ${count}. Dispatch has upgraded the driver from wanted to walking.`,
    `Car seized. The suspect's new vehicle has two feet and terrible acceleration.`,
    `Tow truck en route. The owner's five-stage grief process has entered bargaining.`,
    `Vehicle processed. The driver asked if this affects the warranty. Yes. Emotionally.`,
    `Another car secured. The tow yard loyalty card is almost full.`,
    `Impound ${count}. The suspect lost the pursuit, the car, and the argument in that order.`,
    `Keys recovered. Dignity remains missing and is not considered evidence.`,
    `Tow unit has the vehicle. The driver has a bus schedule and time to reflect.`,
    `Vehicle impounded. The owner said, do you know who I am? Dispatch said, pedestrian.`,
    `Five thousand dollars collected. Los Santos potholes remain mysteriously unfixed.`,
    `Car secured. The criminal mastermind has requested an Uber under a fake name.`,
    `Impound ${count}. The engine survived. The plan did not.`,
    `Tow complete. Somewhere nearby, a mechanic just lost a very loyal customer.`,
    `Vehicle seized. The suspect's escape rating has been adjusted to needs improvement.`,
    `Another donation to the Davis Department of Consequences. Receipt available on request.`,
    `Impound complete. The driver brought confidence to a paperwork fight.`,
    `Tow truck got the car. West got the report. Nobody got home early.`,
    `Vehicle secured. The owner is now exploring the city at walking speed.`,
    `Impound ${count}. Please observe a moment of silence for that monthly payment.`,
  ];
  const checkpoint = [
    `${count} impounds. The tow yard has asked Davis Police to stop sending overachievers.`,
    `Impound ${count}. Five more cars and one increasingly concerned parking attendant.`,
    `${count} vehicles processed. Chris has begun referring to this as passive income.`,
    `Tow-yard checkpoint reached: ${count}. The city budget just made the cash-register noise.`,
    `${count} impounds. Public transportation stocks are rising sharply.`,
    `Impound ${count}. The tow fleet has requested backup from another tow fleet.`,
    `${count} cars collected. Davis is becoming surprisingly walkable.`,
    `Checkpoint ${count}. Dispatch confirms the economy is five thousand dollars healthier and one driver angrier.`,
  ];
  const milestone = [
    `${count} impounds! The tow yard is now legally considered a car dealership.`,
    `Double-digit checkpoint: ${count}. West has unlocked the impound industrial complex.`,
    `${count} vehicles secured. The tow operator has named a boat after this shift.`,
    `Impound milestone ${count}. Los Santos has fewer cars and exactly the same amount of traffic.`,
    `${count} impounds. Dispatch is checking whether the tow yard offers bulk pricing.`,
    `Milestone ${count}. Chris has arrived with a calculator and deeply suspicious enthusiasm.`,
    `${count} vehicles processed. The walking economy has never been stronger.`,
    `Impound ${count}. The city has promoted West to regional manager of taking people's keys.`,
  ];
  const century = [
    `${count} impounds. This is no longer enforcement. This is inventory management.`,
    `Century checkpoint ${count}. The tow yard has applied for its own postal code.`,
    `${count} vehicles seized. Davis Police would like to thank absolutely terrible driving.`,
    `Impound ${count}. West has completed the Los Santos automotive collection.`,
  ];
  const reversal = [
    `Correction filed. Back to ${count}. The car has beaten the allegations.`,
    `One impound removed. The tow driver is reversing with visible disappointment.`,
    `Dispatch correction. Apparently the vehicle was innocent. The driver is still questionable.`,
    `Count reduced to ${count}. Somebody finally read page two of the report.`,
    `Impound cancelled. The owner has been reunited with both the car and the warning light.`,
    `Vehicle released. Common sense was not included in the return.`,
    `Correction accepted. The tow yard has issued an emotional damages claim.`,
    `One car returned. West is blaming the paperwork and absolutely nobody else.`,
    `Five K has escaped the economy. Chris has opened an internal investigation.`,
    `Impound reversed. The suspect lives to make another questionable traffic decision.`,
    `Vehicle released. The tow truck driver has marked the shift as emotionally unavailable.`,
    `Count corrected to ${count}. The car is free, but the paperwork remains imprisoned.`,
    `Impound cancelled. Dispatch has returned five thousand imaginary dollars to the economy.`,
    `One vehicle removed from the tally. Chris has requested an immediate audit and a moment alone.`,
    `Correction accepted. The owner gets the car back; the tow fee gets trust issues.`,
    `Back to ${count}. Somebody found the missing checkbox before the tow truck found the highway.`,
    `Vehicle released. The suspect has regained transportation and immediately lost our confidence.`,
    `Impound reversed. The bus pass has been ceremonially revoked.`,
  ];
  if (delta < 0) return pickImpoundLine(reversal);
  if (count > 0 && count % 100 === 0) return pickImpoundLine(century);
  if (count > 0 && count % 10 === 0) return pickImpoundLine(milestone);
  if (count > 0 && count % 5 === 0) return pickImpoundLine(checkpoint);
  return pickImpoundLine(routine);
};
const adjustImpounds = (delta) => {
  const step = Math.sign(Number(delta || 0));
  if (!step) throw new Error("IMPOUND ADJUSTMENT MUST BE +1 OR -1");
  state.impounds.count = Math.max(0, state.impounds.count + step);
  state.impounds.lastDelta = step;
  state.impounds.updatedAt = Date.now();
  persistImpounds().catch(() => {});
  broadcast("impounds", state.impounds);
  if (step > 0) maybeImpoundMilestone(state.impounds.count);
  if (step > 0 && state.impounds.count % 5 === 0) pushTimeline("impound", `IMPOUND ${state.impounds.count}`, `$${(state.impounds.count * 5000).toLocaleString("en-US")} GENERATED`);
  broadcast("reward", {
    effect: "tts",
    reward: "IMPOUND UPDATE",
    user: "DPD DISPATCH",
    message: impoundVoiceLine(state.impounds.count, step),
    source: "impound-counter",
  });
  return state.impounds;
};
const addPatrolHeat = (amount, reason = "ACTIVITY", username = "") => {
  const userKey = String(username || "").toLowerCase();
  if (userKey) {
    const last = heatTracker.users.get(userKey) || 0;
    if (Date.now() - last < 8000) return;
    heatTracker.users.set(userKey, Date.now());
  }
  const previous = state.heat.value;
  state.heat.value = Math.min(state.heat.max, Math.max(0, previous + Number(amount || 0)));
  state.heat.reason = String(reason || "ACTIVITY").toUpperCase();
  broadcast("heat", state.heat);
  if (state.heat.value >= 80) setPatrolState("priority", "PRIORITY RESPONSE", state.heat.reason);
  else if (state.heat.value >= 35) setPatrolState("active", "ACTIVE SCENE", state.heat.reason);
  else setPatrolState("idle", "IDLE PATROL", state.heat.reason);
  if (state.heat.value >= state.heat.max && !heatTracker.maxed) {
    heatTracker.maxed = true;
    broadcast("heatmax", { title: "MAXIMUM HEAT", message: "FIVE STAR RESPONSE // CHAT TOOK OVER THE PATROL" });
  }
  if (state.heat.value < 75) heatTracker.maxed = false;
};

const parseJson = (value) => {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return typeof parsed === "string" ? JSON.parse(parsed) : parsed;
  } catch { return {}; }
};
const emitKickletAlert = (event, payload = {}) => {
  const alert = normalizeKickletEvent(event, payload);
  if (!alert) return;
  const amount = Number(payload.amount || payload.months || payload.viewers || payload.count || 0);
  const username = String(payload.username || payload.gifter?.username || payload.user?.username || "anonymous").toLowerCase();
  const signature = `${alert.type}:${username}:${amount}`;
  const last = kicklet.recent.get(signature) || 0;
  if (Date.now() - last < 30000) return;
  kicklet.recent.set(signature, Date.now());
  if (alert.type === "follow") {
    // The public follower count and Kicklet's named event arrive independently.
    // Reconcile them here so one real follow can never become two alerts.
    if (followerMonitor.pendingDelta > 0) followerMonitor.pendingDelta -= 1;
    else followerMonitor.recentNamed.push(Date.now());
  }
  broadcast(alert.type, { title: alert.title, message: alert.message, user: alert.user, amount: alert.amount, at: alert.at });
  pushTimeline(alert.type, alert.title, alert.user || alert.message);
  setPatrolState("community", "COMMUNITY EVENT", alert.title);
  updateSupporter(alert.type, alert);
  addPatrolHeat({ follow: 5, sub: 15, gift: 20, support: 15, raid: 25 }[alert.type] || 4, alert.title, username);
};
const pollKickFollowerCount = async () => {
  try {
    const response = await fetch("https://kick.com/api/v2/channels/arabwest", {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!response.ok) throw new Error(`Kick followers ${response.status}`);
    const count = Number((await response.json()).followers_count);
    if (!Number.isFinite(count)) return;
    if (followerMonitor.count === null) {
      followerMonitor.count = count;
      state.followers = count;
      persistFollowerMonitor().catch(() => {});
      return;
    }
    const increase = count - followerMonitor.count;
    followerMonitor.count = count;
    state.followers = count;
    persistFollowerMonitor().catch(() => {});
    if (increase <= 0) return;
    const namedCutoff = Date.now() - 30000;
    followerMonitor.recentNamed = followerMonitor.recentNamed.filter((at) => at >= namedCutoff);
    const alreadyAnnounced = Math.min(increase, followerMonitor.recentNamed.length);
    if (alreadyAnnounced) followerMonitor.recentNamed.splice(0, alreadyAnnounced);
    followerMonitor.pendingDelta += increase - alreadyAnnounced;
    if (!followerMonitor.pendingDelta) return;
    clearTimeout(followerMonitor.pendingTimer);
    followerMonitor.pendingTimer = setTimeout(() => {
      const remaining = Math.max(0, followerMonitor.pendingDelta);
      followerMonitor.pendingDelta = 0;
      if (!remaining) return;
      const plural = remaining > 1;
      const alert = {
        title: plural ? `${remaining} NEW FACES IN DAVIS` : "NEW FACE IN DAVIS",
        message: plural ? `${remaining} viewers just rolled into the night shift.` : "A new viewer just rolled into the night shift.",
        user: "New follower",
        amount: remaining,
        at: Date.now(),
        source: "kick-count-fallback",
      };
      broadcast("follow", alert);
      addPatrolHeat(5 * remaining, alert.title, "kick-follow-count");
    }, 5500);
  } catch {}
};
const pollKickletActivity = async () => {
  try {
    const response = await fetch(`https://kicklet.app/api/stats/${kicklet.kickId}/last-events`, {
      headers: { Authorization: `overlayHash ${kicklet.hash}`, Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Kicklet activity ${response.status}`);
    const history = await response.json();
    seedSupporters(history);
    const fresh = [];
    for (const bucket of ["follows", "subscriptions", "hosts"]) {
      for (const row of history[bucket] || []) {
        const key = `${bucket}:${row.username}:${row.createdAt}:${row.amount}`;
        if (!kicklet.seen.has(key)) fresh.push([bucket, row]);
        kicklet.seen.add(key);
      }
    }
    if (kicklet.primed) {
      fresh.sort((a, b) => String(a[1].createdAt).localeCompare(String(b[1].createdAt)));
      for (const [bucket, row] of fresh) {
        const mapped = historyToKickletEvent(bucket, row);
        if (mapped) emitKickletAlert(...mapped);
      }
    }
    kicklet.primed = true;
  } catch {}
};
const connectKickletEvents = () => {
  const eventNames = ["kick/follow-add", "kick/subscription", "kick/stream-host", "kick/gift-subscription"];
  const socket = new WebSocket("wss://kicklet.app/api/ws");
  kicklet.socket = socket;
  socket.addEventListener("open", () => {
    kicklet.connected = true;
    socket.send(JSON.stringify({ action: "auth", overlayHash: kicklet.hash }));
    socket.send(JSON.stringify({ action: "subscribe", events: eventNames.map((event) => `user/${kicklet.userId}/${event}`) }));
    clearInterval(kicklet.ping);
    kicklet.ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ action: "ping" })), 30000);
  });
  socket.addEventListener("message", ({ data }) => {
    const frame = parseJson(data);
    const prefix = `user/${kicklet.userId}/`;
    const event = String(frame.name || "").startsWith(prefix) ? String(frame.name).slice(prefix.length) : "";
    if (eventNames.includes(event)) emitKickletAlert(event, parseJson(frame.message));
  });
  socket.addEventListener("close", () => {
    kicklet.connected = false;
    clearInterval(kicklet.ping);
    setTimeout(connectKickletEvents, 3000);
  });
  socket.addEventListener("error", () => socket.close());
};
const startKickletEvents = () => {
  connectKickletEvents();
  pollKickletActivity();
  kicklet.poll = setInterval(pollKickletActivity, 5000);
};

const collectRedemptions = (value, rows = []) => {
  if (!value || typeof value !== "object") return rows;
  if (!Array.isArray(value) && value.id && (value.reward || value.reward_id) && (value.user || value.redeemer || value.user_id)) rows.push(value);
  for (const child of Object.values(value)) {
    if (child && typeof child === "object") collectRedemptions(child, rows);
  }
  return rows;
};
const extractRewardRedemptions = (payload) => {
  const groups = Array.isArray(payload?.data) ? payload.data : [];
  return groups.flatMap((group) => {
    const reward = group?.reward || {};
    const redemptions = Array.isArray(group?.redemptions) ? group.redemptions : [];
    return redemptions.map((redemption) => ({
      ...redemption,
      reward,
      user: redemption.redeemer || redemption.user || {},
    }));
  });
};
const pollKickRewards = async () => {
  if (!kick.token) return;
  try {
    if (kick.refreshToken && Date.now() > kick.tokenExpiresAt - 60000) await refreshKickToken();
    const response = await fetch("https://api.kick.com/public/v1/channels/rewards/redemptions?status=pending", {
      headers: { Authorization: `Bearer ${kick.token}`, Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Kick API ${response.status}`);
    const payload = await response.json();
    const parsed = extractRewardRedemptions(payload);
    const fallback = collectRedemptions(payload);
    const rows = [...new Map([...parsed, ...fallback].map((row) => [String(row.id), row])).values()];
    for (const row of rows) {
      const id = String(row.id);
      if (kick.seen.has(id)) continue;
      kick.seen.add(id);
      const reward = row.reward || {};
      const user = row.user || row.redeemer || {};
      const rewardTitle = reward.title || reward.name || row.reward_title || "CHANNEL REWARD";
      const redeemerId = String(user.user_id || user.id || row.user_id || row.redeemer_id || "");
      const delivery = {
        redemptionId: id,
        reward: rewardTitle,
        effect: /\btts\b|text.?to.?speech/i.test(rewardTitle) ? "tts" : undefined,
        user: user.username || user.name || user.display_name || row.username || kickRewardNames.get(id) || kickViewerNames.get(redeemerId) || "VIEWER",
        message: row.user_input || row.message || row.input || "",
      };
      kick.pending.set(id, delivery);
      broadcast("reward", delivery);
      addPatrolHeat(8, reward.title || reward.name || "CHANNEL REWARD", delivery.user);
    }
    kick.primed = true;
    kick.connected = true;
    kick.error = "";
  } catch (error) {
    kick.connected = false;
    kick.error = error.message;
  }
};
const applyKickToken = (payload) => {
  kick.token = String(payload.access_token || "");
  kick.refreshToken = String(payload.refresh_token || kick.refreshToken || "");
  kick.tokenExpiresAt = Date.now() + Number(payload.expires_in || 7200) * 1000;
  kick.scope = String(payload.scope || kick.scope || "");
  if (!kick.token) throw new Error("Kick did not return an access token");
  persistKick().catch(() => {});
};
const requestKickToken = async (params) => {
  const response = await fetch("https://id.kick.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(params),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || payload.error_description || payload.error || `Kick OAuth ${response.status}`);
  applyKickToken(payload);
};
const refreshKickToken = () => requestKickToken({
  grant_type: "refresh_token",
  client_id: kick.clientId,
  client_secret: kick.clientSecret,
  refresh_token: kick.refreshToken,
});
const startKickPolling = () => {
  if (kick.timer) clearInterval(kick.timer);
  kick.primed = false;
  pollKickRewards();
  kick.timer = setInterval(pollKickRewards, 4000);
};

const applySpotifyToken = (payload) => {
  spotify.token = String(payload.access_token || "");
  spotify.refreshToken = String(payload.refresh_token || spotify.refreshToken || "");
  spotify.tokenExpiresAt = Date.now() + Number(payload.expires_in || 3600) * 1000;
  spotify.scope = String(payload.scope || spotify.scope || "");
  if (!spotify.token) throw new Error("Spotify did not return an access token");
  persistSpotify().catch(() => {});
};
const requestSpotifyToken = async (params) => {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${spotify.clientId}:${spotify.clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(params),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error_description || payload.error || `Spotify OAuth ${response.status}`);
  applySpotifyToken(payload);
};
const refreshSpotifyToken = () => requestSpotifyToken({
  grant_type: "refresh_token",
  refresh_token: spotify.refreshToken,
});
const spotifyFetch = async (path, options = {}) => {
  if (!spotify.token) throw new Error("Spotify is not authorized");
  if (spotify.refreshToken && Date.now() > spotify.tokenExpiresAt - 60000) await refreshSpotifyToken();
  const response = await fetch(`https://api.spotify.com/v1${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${spotify.token}`, Accept: "application/json", ...(options.headers || {}) },
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.error?.message || payload?.error_description || `Spotify API ${response.status}`;
    throw new Error(message);
  }
  return payload;
};
const publicSongQueue = () => spotify.queue.map(({ id, title, artist, cover, url, requester }) => ({ id, title, artist, cover, url, requester }));
const publishSongQueue = (notice = "") => broadcast("songqueue", { queue: publicSongQueue(), notice });
const parseSpotifyTrackId = (query) => {
  const match = String(query).match(/(?:open\.spotify\.com\/track\/|spotify:track:)([A-Za-z0-9]{22})/i);
  return match?.[1] || "";
};
const normalizeSongText = (value) => String(value || "")
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const songTextScore = (left, right) => {
  const a = normalizeSongText(left);
  const b = normalizeSongText(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.replace(/\s/g, "") === b.replace(/\s/g, "")) return .98;
  if (a.includes(b) || b.includes(a)) return .88;
  const aTokens = new Set(a.split(" "));
  const bTokens = new Set(b.split(" "));
  const shared = [...aTokens].filter((token) => bTokens.has(token)).length;
  const tokenScore = shared / Math.max(aTokens.size, bTokens.size);
  const bigrams = (text) => Array.from({ length: Math.max(0, text.length - 1) }, (_, index) => text.slice(index, index + 2));
  const aPairs = bigrams(a.replace(/\s/g, ""));
  const bPairs = bigrams(b.replace(/\s/g, ""));
  const remaining = [...bPairs];
  let pairMatches = 0;
  for (const pair of aPairs) {
    const index = remaining.indexOf(pair);
    if (index >= 0) { pairMatches += 1; remaining.splice(index, 1); }
  }
  const dice = aPairs.length + bPairs.length ? (2 * pairMatches) / (aPairs.length + bPairs.length) : 0;
  return Math.max(tokenScore * .92, dice * .86);
};
const parseSongSearch = (query) => {
  const raw = String(query || "").trim();
  const byMatch = raw.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) return { raw, title: byMatch[1].trim(), artist: byMatch[2].trim() };
  const dashMatch = raw.match(/^(.+?)\s+(?:-|–|—|\|)\s+(.+)$/);
  return dashMatch ? { raw, title: dashMatch[1].trim(), artist: dashMatch[2].trim() } : { raw, title: raw, artist: "" };
};
const resolveSpotifyTrack = async (query) => {
  const id = parseSpotifyTrackId(query);
  let track;
  if (id) {
    track = await spotifyFetch(`/tracks/${encodeURIComponent(id)}`);
  } else {
    const parsed = parseSongSearch(query);
    const searches = parsed.artist
      ? [`track:${parsed.title} artist:${parsed.artist}`, `${parsed.title} ${parsed.artist}`, parsed.title, `artist:${parsed.artist}`]
      : [parsed.raw, `track:${parsed.raw}`, `artist:${parsed.raw}`];
    const results = await Promise.all(searches.map(async (search) => {
      const payload = await spotifyFetch(`/search?${new URLSearchParams({ q: search.slice(0, 160), type: "track", limit: "5" })}`);
      return payload?.tracks?.items || [];
    }));
    const candidates = [...new Map(results.flat().filter(Boolean).map((item) => [item.id, item])).values()];
    track = candidates.map((candidate, index) => {
      const artists = (candidate.artists || []).map((artist) => artist.name).join(" ");
      const artistMatch = songTextScore(parsed.artist, artists);
      const titleMatch = songTextScore(parsed.raw, candidate.name);
      const unstructuredArtistMatch = songTextScore(parsed.raw, artists);
      const combinedMatch = songTextScore(parsed.raw, `${candidate.name} ${artists}`);
      const directBase = parsed.artist
        ? songTextScore(parsed.title, candidate.name) * .48 + artistMatch * .52
        : Math.max(titleMatch, unstructuredArtistMatch * .98, combinedMatch * .94);
      const direct = parsed.artist && artistMatch < .55 ? directBase * .55 : directBase;
      const swapped = parsed.artist
        ? (songTextScore(parsed.artist, candidate.name) * .48 + songTextScore(parsed.title, artists) * .52) * .72
        : 0;
      return { candidate, score: Math.max(direct, swapped) + Math.max(0, .03 - index * .001) };
    }).sort((a, b) => b.score - a.score)[0]?.candidate;
  }
  if (!track?.uri || !track?.id) throw new Error("No matching Spotify track found");
  return {
    id: String(track.id), uri: String(track.uri), title: String(track.name || "Unknown track"),
    artist: (track.artists || []).map((artist) => artist.name).filter(Boolean).join(", ") || "Unknown artist",
    cover: track.album?.images?.[0]?.url || "", url: track.external_urls?.spotify || "",
    durationMs: Number(track.duration_ms || 0), explicit: Boolean(track.explicit),
  };
};
const requestSpotifySong = async (query, requester) => {
  const cleanQuery = String(query || "").trim();
  if (cleanQuery.length < 2) throw new Error("Use !songrequest followed by a song or Spotify link");
  if (spotify.queue.length >= 10) throw new Error("The request queue is full");
  const userKey = String(requester || "viewer").toLowerCase();
  const lastRequest = spotify.requestCooldowns.get(userKey) || 0;
  if (Date.now() - lastRequest < 60000) throw new Error("One request per viewer every 60 seconds");
  const track = await resolveSpotifyTrack(cleanQuery);
  if (track.durationMs > 10 * 60 * 1000) throw new Error("Tracks must be under 10 minutes");
  if (spotify.queue.some((item) => item.id === track.id) || spotify.trackId === track.id) throw new Error("That track is already playing or queued");
  await spotifyFetch(`/me/player/queue?${new URLSearchParams({ uri: track.uri })}`, { method: "POST" });
  spotify.requestCooldowns.set(userKey, Date.now());
  spotify.queue.push({ ...track, requester: String(requester || "VIEWER") });
  publishSongQueue(`${requester} requested ${track.title}`);
  return track;
};
const skipSpotifySong = async () => {
  if (Date.now() - spotify.lastSkipAt < 10000) throw new Error("Skip is cooling down");
  await spotifyFetch("/me/player/next", { method: "POST" });
  spotify.lastSkipAt = Date.now();
  publishSongQueue("ITSSIVAAS skipped the current track");
};
const resumeSpotify = async () => spotifyFetch("/me/player/play", { method: "PUT" });
const pauseSpotify = async () => spotifyFetch("/me/player/pause", { method: "PUT" });
const sendKickChat = async (content) => {
  if (!kick.token) throw new Error("Kick bot is not authorized");
  if (kick.refreshToken && Date.now() > kick.tokenExpiresAt - 60000) await refreshKickToken();
  const response = await fetch("https://api.kick.com/public/v1/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${kick.token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ type: "bot", content: String(content || "").slice(0, 500) }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.message || payload?.error || `Kick chat ${response.status}`);
  kickChat.lastReplyAt = Date.now();
  kickChat.error = "";
};
let platformReply = null;
let twitchStatus = { configured: false, connected: false, channel: "itssivaas", error: "Twitch is not configured yet" };
const botReply = (content) => Promise.resolve().then(() => platformReply ? platformReply(content) : sendKickChat(content)).catch((error) => {
  kick.error = error.message;
  kickChat.error = error.message;
});
const featureDirector = await createFeatureDirector({
  persistPath: featureStatePath,
  broadcast,
  getCoreState: () => state,
  getHealth: () => ({
    twitch: { configured: twitchStatus.configured, connected: twitchStatus.connected, subscriptions: twitchStatus.subscriptions || [], error: twitchStatus.error },
    spotify: { connected: spotify.connected, lastSuccessAt: spotify.lastSuccessAt, error: spotify.error },
    tts: { ready: Boolean(kokoroState.ready), engine: kokoroState.engine, error: kokoroState.error },
    delivery: { pendingRewards: 0, eventClients: clients.size, lastChatAt: twitchStatus.lastEventAt || 0, lastReplyAt: 0 },
  }),
});
function shiftVoiceLine(kind, count, username) {
  const viewer = sanitizeTts(username) || "chat";
  const alpha = [
    `Alpha drop. Clean work spotted by ${viewer}. Units, mark the board.`,
    `Damn, big scene. Alpha drop number ${count}. Units needed now.`,
    `Alpha confirmed. West did actual police work. Dispatch is checking the bodycam twice.`,
    `Another alpha. Somebody notify Internal Affairs that West is behaving professionally.`,
    `Alpha level ${count}. Davis is under control. For the next thirty seconds, probably.`,
    `Major alpha drop. ${count} clean calls this shift. West might actually earn that badge tonight.`,
  ];
  const bravo = [
    `Bravo drop. Oh look, an officer down. What an idiot.`,
    `Bravo number ${count}. Dispatch says that looked better in West's head.`,
    `Another bravo. Somebody unplug the bodycam before the report gets written.`,
    `Bravo confirmed. West has turned one bad decision into a full tactical operation.`,
    `Bravo level ${count}. Davis is requesting backup, a supervisor, and a believable excuse.`,
    `Critical bravo drop. ${count} disasters this shift. Even the suspects are filing a complaint.`,
  ];
  const doorcheck = [
    `Door check confirmed. Boom! Well, he was not paying attention.`,
    `Door check number ${count}. Surprise! Face, meet door.`,
    `West opened the door and introduced it to somebody's forehead.`,
    `Boom! Another civilian defeated by basic architecture.`,
    `Door check level ${count}. Dispatch confirms the door hit harder than West did.`,
    `${count} door checks this shift. At this point, Davis needs helmets indoors.`,
    `Door check confirmed by ${viewer}. Knock knock. Who is there? A concussion.`,
    `Boom! The door opened a new case and somebody's face closed it.`,
  ];
  const lines = kind === "alpha" ? alpha : kind === "doorcheck" ? doorcheck : bravo;
  const tier = Math.min(lines.length - 1, Math.floor(Math.max(0, count - 1) / 2));
  return lines[tier];
}
const chatCommand = async (payload = {}) => {
  const message = payload.message || payload;
  const sender = message.sender || payload.sender || {};
  const username = String(sender.username || "").trim();
  const senderId = String(sender.user_id || sender.id || "").trim();
  const content = String(message.content || payload.content || "").replace(/<[^>]*>/g, "").trim();
  if (!username) return;
  if (senderId) kickViewerNames.set(senderId, username);
  const watchRecord = touchWatchTime(senderId, username);
  addPatrolHeat(1, "COMMS ACTIVITY", username);
  if (!content.startsWith("!")) return;
  kickChat.lastCommandAt = Date.now();
  const voteRequest = content.match(/^!vote\s+(.+)$/i);
  if (voteRequest) {
    try {
      const result = await featureDirector.vote({ username, choice: voteRequest[1] });
      return botReply(result.changed ? `DISPATCH VOTE // @${username} logged: ${result.selected}.` : `DISPATCH VOTE // @${username}, that vote is already logged.`);
    } catch (error) { return botReply(`DISPATCH VOTE // @${username} ${error.message}.`); }
  }
  if (/^!poll\s*$/i.test(content)) {
    const poll = featureDirector.pollPublic();
    if (!poll?.active) return botReply("DISPATCH POLL // No active case vote.");
    return botReply(`DISPATCH POLL // ${poll.question} // ${poll.options.map(o => `${o.id}) ${o.label} [${o.votes}]`).join(" | ")} // Use !vote number.`);
  }
  if (/^!(?:rep|rank)\s*$/i.test(content)) {
    const rep = featureDirector.profile(username);
    return botReply(`PATROL REP // @${username}: ${rep.points} credits across ${rep.actions} dispatch actions.`);
  }
  if (/^!leaderboard\s*$/i.test(content)) {
    const board = featureDirector.leaderboard().slice(0, 5).map((p, i) => `${i + 1}) ${p.username} ${p.points}`).join(" | ");
    return botReply(`PATROL BOARD // ${board || "No patrol credits logged yet."}`);
  }
  const shiftCall = content.match(/^!(alpha|bravo|doorcheck)\s*$/i);
  if (shiftCall) {
    const kind = shiftCall[1].toLowerCase();
    const result = registerShiftCall(kind, username);
    if (!result.ok) {
      if (result.duplicate) return botReply(`DPD VERIFY // @${username} already voted ${kind.toUpperCase()} (${result.votes}/${result.required}). Another chatter must confirm.`);
      return botReply(`DPD VERIFY // @${username} ${result.reason}; retry in ${result.remaining}s.`);
    }
    if (result.pending) return botReply(`DPD VERIFY // @${username} logged ${kind.toUpperCase()} (${result.votes}/${result.required}). One more chatter must confirm within 20 seconds.`);
    for (const voter of result.voters) featureDirector.addReputation(voter, kind === "alpha" ? 5 : kind === "doorcheck" ? 2 : 3, `${kind} verification`).catch(() => {});
    const quip = shiftVoiceLine(kind, result.score[kind], username);
    return botReply(`DPD VERIFIED // ${kind.toUpperCase()} confirmed by ${result.voters.join(" + ")}. ${quip} TALLY: A ${result.score.alpha} // B ${result.score.bravo} // DOORS ${result.score.doorcheck}. 20-second lock active.`);
  }
  if (/^!points\s*$/i.test(content)) {
    return botReply(`@${username} open the Channel Points tray under chat to see your live Kick balance. Kick keeps individual balances private from bots.`);
  }
  if (/^!watch\s*$/i.test(content)) {
    return botReply(`WATCH TIME // @${username} has watched ITSSIVAAS for ${formatWatchTime(watchRecord?.seconds)} since local tracking began.`);
  }
  if (/^!tts\s*$/i.test(content)) {
    return botReply(`@${username} redeem TTS for 100 Channel Points and enter your message there.`);
  }
  const ttsRequest = content.match(/^!tts\s+(.+)$/i);
  if (ttsRequest) {
    return botReply(`@${username} free chat-command TTS is locked. Redeem TTS for 100 Channel Points so Kick verifies and deducts the cost.`);
  }
  if (/^!songrequest\s*$/i.test(content)) {
    return botReply(`DPD RADIO // @${username} add a song or artist after !songrequest.`);
  }
  const request = content.match(/^!songrequest(?:\s+)(.+)$/i);
  if (request) {
    try {
      const track = await requestSpotifySong(request[1], username);
      addPatrolHeat(3, "SONG REQUEST", username);
      botReply(`@${username} queued “${track.title}” by ${track.artist}.`);
    } catch (error) {
      publishSongQueue(`${username}: ${error.message}`);
      botReply(`@${username} ${error.message}.`);
    }
    return;
  }
  if (/^!(?:songqueue|queue)\b/i.test(content)) {
    const upcoming = spotify.queue.slice(0, 3).map((track, index) => `${index + 1}) ${track.title} — ${track.artist}`).join(" | ");
    botReply(upcoming || "the request queue is empty.");
    return;
  }
  if (/^!songhelp\b/i.test(content)) {
    botReply("use !songrequest title - artist | !queue shows upcoming tracks | playback controls are moderator-only.");
    return;
  }
  if (/^!(?:commands|help)\b/i.test(content)) {
    botReply("COMMANDS // !watch | !points | !alpha | !bravo | !doorcheck | !poll | !vote | !rep | !leaderboard | !tts | !songrequest song - artist | !queue");
    return;
  }
  if (/^!song(?:play|pause)\b/i.test(content)) {
    const badges = JSON.stringify(sender.identity?.badges || sender.badges || []).toLowerCase();
    const allowed = username.toLowerCase() === "itssivaas" || /moderator|broadcaster|staff/.test(badges);
    if (!allowed) return botReply(`@${username} playback controls are moderator-only.`);
    const pause = /^!songpause\b/i.test(content);
    try {
      await (pause ? pauseSpotify() : resumeSpotify());
      botReply(`@${username} ${pause ? "paused" : "resumed"} Spotify playback.`);
    } catch (error) { botReply(`${pause ? "pause" : "play"} failed: ${error.message}.`); }
    return;
  }
  if (/^!songskip\b/i.test(content)) {
    const badges = JSON.stringify(sender.identity?.badges || sender.badges || []).toLowerCase();
    const allowed = username.toLowerCase() === "itssivaas" || /moderator|broadcaster|staff/.test(badges);
    if (!allowed) {
      publishSongQueue(`${username}: !songskip is moderator-only`);
      return botReply(`@${username} !songskip is moderator-only.`);
    }
    try { await skipSpotifySong(); botReply(`@${username} skipped the current track.`); }
    catch (error) { publishSongQueue(`Skip failed: ${error.message}`); botReply(`skip failed: ${error.message}.`); }
    return;
  }
  const attempted = content.match(/^!([a-z0-9_-]+)/i)?.[1]?.toLowerCase();
  if (attempted && /^(?:song|son|alpha|alpa|bravo|brvo|door|dor|tts|watch|queue|commands|help)/.test(attempted)) {
    const lastUnknown = shiftTracker.unknown.get(username.toLowerCase()) || 0;
    if (Date.now() - lastUnknown > 30000) {
      shiftTracker.unknown.set(username.toLowerCase(), Date.now());
      botReply(`DPD DISPATCH // @${username} command “!${attempted}” not recognized. Use !commands.`);
    }
  }
};

const handleTwitchChat = async (payload, reply) => {
  platformReply = reply;
  try { await chatCommand(payload); }
  finally { platformReply = null; }
};
const handleTwitchEvent = ({ type, data }) => {
  if (type === "chat") return broadcast("chat", data);
  if (["follow", "sub", "gift", "raid", "cheer"].includes(type)) {
    const displayType = type === "cheer" ? "support" : type;
    updateSupporter(displayType, data);
    pushTimeline(displayType, data.title || displayType, data.user || data.message || "");
    broadcast(displayType, data);
    addPatrolHeat(type === "raid" ? 15 : type === "gift" ? 10 : 5, data.title || displayType, data.user || "TWITCH");
    return;
  }
  broadcast(type, data);
};
const kickRealtimeHeaders = {
  Accept: "application/json",
  "Content-Type": "application/json",
  Origin: "https://kick.com",
  Referer: "https://kick.com/",
};
const scheduleKickChatReconnect = (generation) => {
  if (generation !== kickChat.generation) return;
  clearTimeout(kickChat.reconnect);
  const delay = kickChat.reconnectDelay;
  kickChat.reconnectDelay = Math.min(30000, Math.round(kickChat.reconnectDelay * 1.65));
  kickChat.reconnect = setTimeout(connectKickChatCommands, delay);
};
const connectKickChatCommands = async () => {
  const generation = ++kickChat.generation;
  clearTimeout(kickChat.reconnect);
  if (kickChat.socket) try { kickChat.socket.close(); } catch {}
  kickChat.socket = null;
  kickChat.connected = false;
  try {
    const clientId = randomUUID();
    const descriptorResponse = await fetch("https://web.kick.com/api/v1/realtime/channels/15306668/chat/connection", {
      method: "POST",
      headers: kickRealtimeHeaders,
      body: JSON.stringify({
        client: { id: clientId, type: "web" },
        capabilities: { accepted_providers: [{ provider: "centrifugo" }] },
      }),
    });
    const descriptor = await descriptorResponse.json().catch(() => ({}));
    const connection = descriptor?.data?.connections?.find((entry) => entry.provider === "centrifugo");
    if (!descriptorResponse.ok || !connection?.credentials?.url) throw new Error(`Kick realtime discovery ${descriptorResponse.status}`);
    const authResponse = await fetch("https://web.kick.com/api/v1/realtime/auth/connection", {
      method: "POST",
      headers: kickRealtimeHeaders,
      body: JSON.stringify({ client_id: clientId }),
    });
    const auth = await authResponse.json().catch(() => ({}));
    if (!authResponse.ok || !auth?.data?.token) throw new Error(`Kick realtime authorization ${authResponse.status}`);
    if (generation !== kickChat.generation) return;
    const socket = new WebSocket(connection.credentials.url);
    kickChat.socket = socket;
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ id: 1, connect: { token: auth.data.token, name: "arabwest-local", version: "1.0" } }));
    });
    socket.addEventListener("message", ({ data }) => {
      for (const packet of String(data || "").trim().split("\n").filter(Boolean)) {
        const frame = parseJson(packet);
        const heartbeat = heartbeatReply(frame);
        if (heartbeat) {
          socket.send(heartbeat);
          kickChat.lastPongAt = Date.now();
          continue;
        }
        if (frame.ping) {
          socket.send(JSON.stringify({ pong: {} }));
          kickChat.lastPongAt = Date.now();
          continue;
        }
        if (frame.connect) {
          socket.send(JSON.stringify({ id: 2, subscribe: { channel: "chatrooms.15095628.v2" } }));
          continue;
        }
        if (frame.subscribe) {
          kickChat.connected = true;
          kickChat.reconnectDelay = 3000;
          kickChat.lastPongAt = Date.now();
          kickChat.error = "";
          continue;
        }
        const publication = frame.push?.pub?.data;
        const envelope = parseJson(publication) || {};
        if (/ChatMessageEvent/i.test(envelope.event || "")) {
          const chatPayload = parseJson(envelope.data) || {};
          kickChat.lastMessageAt = Date.now();
          broadcast("chat", chatPayload);
          const chatter = String(chatPayload.sender?.username || chatPayload.sender?.slug || chatPayload.username || "").trim();
          const chatterKey = chatter.toLowerCase();
          if (chatterKey && !sessionChatters.has(chatterKey)) {
            sessionChatters.add(chatterKey);
            broadcast("first-chatter", { username: chatter, title: "NEW UNIT ON COMMS", at: Date.now() });
          }
          chatCommand(chatPayload).catch((error) => { kickChat.error = `Command failed: ${error.message}`; });
        }
      }
    });
    socket.addEventListener("close", ({ code, reason }) => {
      if (generation !== kickChat.generation) return;
      kickChat.socket = null;
      kickChat.connected = false;
      kickChat.error = `Chat stream reconnecting (${code}${reason ? `: ${reason}` : ""})`;
      scheduleKickChatReconnect(generation);
    });
    socket.addEventListener("error", () => {
      if (generation !== kickChat.generation) return;
      kickChat.connected = false;
      kickChat.error = "Chat command stream error";
    });
  } catch (error) {
    if (generation !== kickChat.generation) return;
    kickChat.connected = false;
    kickChat.error = error.message;
    scheduleKickChatReconnect(generation);
  }
};
const pollSpotify = async () => {
  if (!spotify.token) return;
  spotify.lastAttemptAt = Date.now();
  let succeeded = false;
  try {
    if (spotify.refreshToken && Date.now() > spotify.tokenExpiresAt - 60000) await refreshSpotifyToken();
    let response = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
      headers: { Authorization: `Bearer ${spotify.token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 && spotify.refreshToken) {
      await refreshSpotifyToken();
      response = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
        headers: { Authorization: `Bearer ${spotify.token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
    }
    if (response.status === 204) {
      spotify.connected = true;
      spotify.lastSuccessAt = Date.now();
      spotify.retryDelay = 5000;
      spotify.error = "";
      succeeded = true;
      return;
    }
    if (!response.ok) throw new Error(`Spotify API ${response.status}`);
    const payload = await response.json();
    const item = payload.item;
    if (!item || !payload.is_playing) {
      spotify.connected = true;
      spotify.error = "";
      return;
    }
    const id = String(item.id || item.uri || item.name || "");
    const progress = Number(payload.progress_ms || 0);
    const looped = id === spotify.trackId && progress + 3000 < spotify.progress;
    if (id && (id !== spotify.trackId || looped)) {
      spotify.trackId = id;
      const queuedIndex = spotify.queue.findIndex((track) => track.id === id);
      if (queuedIndex >= 0) {
        spotify.queue.splice(0, queuedIndex + 1);
        publishSongQueue();
      }
      const album = item.album || item.show || {};
      spotify.currentTrack = {
        id,
        title: item.name || "Unknown track",
        artist: (item.artists || album.artists || []).map((artist) => artist.name).filter(Boolean).join(", ") || album.publisher || "Spotify",
        cover: album.images?.[0]?.url || item.images?.[0]?.url || "",
        url: item.external_urls?.spotify || album.external_urls?.spotify || "https://open.spotify.com",
      };
      broadcast("spotify", spotify.currentTrack);
    }
    spotify.progress = progress;
    spotify.connected = true;
    spotify.lastSuccessAt = Date.now();
    spotify.retryDelay = 5000;
    spotify.error = "";
    succeeded = true;
  } catch (error) {
    spotify.connected = false;
    spotify.error = error?.name === "TimeoutError" ? "Spotify request timed out; retrying" : `${error.message}; retrying`;
  } finally {
    clearTimeout(spotify.timer);
    spotify.timer = setTimeout(pollSpotify, succeeded ? 5000 : spotify.retryDelay);
    if (!succeeded) spotify.retryDelay = Math.min(60000, Math.round(spotify.retryDelay * 1.7));
  }
};
const startSpotifyPolling = () => {
  if (spotify.timer) clearTimeout(spotify.timer);
  spotify.retryDelay = 5000;
  pollSpotify();
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    clients.add(res);
    send(res, "state", state);
    send(res, "brb", state.breakStatus);
    send(res, "heat", state.heat);
    send(res, "songqueue", { queue: publicSongQueue(), notice: "" });
    if (spotify.currentTrack) send(res, "spotify", spotify.currentTrack);
    send(res, "shift-score", state.shiftScore);
    send(res, "impounds", state.impounds);
    send(res, "interaction-status", state.interactions);
    send(res, "supporters", state.supporters);
    send(res, "settings", state.settings);
    send(res, "patrol-state", state.patrolState);
    send(res, "timeline", state.timeline);
    send(res, "feature-state", featureDirector.snapshot());
    send(res, "stream-health", featureDirector.health());
    for (const reward of kick.pending.values()) send(res, "reward", reward);
    req.on("close", () => clients.delete(res));
    return;
  }

  if (url.pathname === "/api/shift-score" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(state.shiftScore));
    return;
  }

  if (url.pathname === "/api/features" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(featureDirector.snapshot()));
    return;
  }
  if (url.pathname === "/api/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(featureDirector.health()));
    return;
  }
  if (url.pathname === "/api/twitch/status" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(twitchStatus));
    return;
  }
  const featureRoutes = new Map([
    ["/api/polls", async p => p.action === "close" ? featureDirector.closePoll({ outcome: p.outcome }) : p.action === "cancel" ? featureDirector.cancelPoll() : featureDirector.createPoll(p)],
    ["/api/scenes", p => featureDirector.setScene(p)],
    ["/api/captions", p => featureDirector.showCaption(p)],
    ["/api/location", p => featureDirector.showLocation(p)],
    ["/api/replay-markers", p => featureDirector.addMarker(p)],
    ["/api/end-watch", () => featureDirector.generateReport()],
    ["/api/reputation", p => Promise.resolve(p.username ? featureDirector.profile(p.username) : featureDirector.leaderboard())],
  ]);
  if (req.method === "POST" && featureRoutes.has(url.pathname)) {
    let body = ""; req.on("data", chunk => body += chunk);
    req.on("end", async () => {
      try {
        const result = await featureRoutes.get(url.pathname)(JSON.parse(body || "{}"));
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(result ?? { ok: true }));
      } catch (error) { res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message })); }
    });
    return;
  }

  if (url.pathname === "/api/tts" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 4096) req.destroy();
    });
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        const url = await generateLocalTts(payload.text, payload.mode);
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ url }));
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  if (url.pathname === "/api/tts/status" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(kokoroState));
    return;
  }

  if (url.pathname === "/api/shift-score" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        if (payload.action === "reset") resetShiftScore();
        else if (payload.action === "adjust") adjustShiftScore(payload.kind, payload.delta, payload.username || "CONTROL");
        else {
          const result = registerShiftCall(payload.kind, payload.username || "CONTROL", { verified: true });
          if (!result.ok) throw new Error(result.reason);
        }
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(state.shiftScore));
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  if (url.pathname === "/api/impounds" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        const result = adjustImpounds(payload.delta);
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(result));
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  if (url.pathname === "/api/reward/ack" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        const id = String(payload.redemptionId || "").trim();
        if (payload.consumer !== "obs") throw new Error("Only the OBS gameplay source may acknowledge live rewards");
        if (!id || !kick.pending.has(id)) throw new Error("Unknown redemption");
        kick.pending.delete(id);
        kick.delivered.add(id);
        persistRewardState().catch(() => {});
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end("Invalid reward acknowledgement");
      }
    });
    return;
  }

  if (url.pathname === "/api/trigger" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        if (payload.type === "state") Object.assign(state, payload.data);
        if (payload.type === "brb") state.breakStatus = { ...state.breakStatus, ...payload.data };
        if (payload.type === "interaction-status") {
          state.interactions = { ...state.interactions, ...payload.data, blackout: state.interactions.blackout, updatedAt: Date.now() };
        }
        if (payload.type === "interaction-control" && payload.data?.action === "blackout") {
          state.interactions.blackout = Boolean(payload.data.enabled);
          state.interactions.updatedAt = Date.now();
        }
        if (payload.type === "reward-identity") {
          const id = String(payload.data?.id || "").trim();
          const userId = String(payload.data?.userId || "").trim();
          const username = String(payload.data?.username || "").trim();
          if (username && username.toUpperCase() !== "VIEWER") {
            if (id) kickRewardNames.set(id, username);
            if (userId) kickViewerNames.set(userId, username);
          }
          res.writeHead(204).end();
          return;
        }
        // Older gameplay sources relayed Kick rewards back to the server. Ignore
        // those relays so one redemption can only be delivered by the native poller.
        if (payload.type === "reward" && payload.data?.realtimeId) {
          res.writeHead(204).end();
          return;
        }
        if (supporterKinds.has(payload.type) && !payload.data?.test) {
          updateSupporter(payload.type, {
            user: payload.data?.user || payload.data?.username,
            amount: payload.data?.amount,
            detail: payload.data?.detail,
            at: payload.data?.at || Date.now(),
          });
        }
        if (["follow", "sub", "gift", "support", "raid", "reward"].includes(payload.type)) addPatrolHeat({ follow: 5, sub: 15, gift: 20, support: 15, raid: 25, reward: 8 }[payload.type], payload.data?.title || payload.type);
        if (["follow", "sub", "gift", "support", "raid"].includes(payload.type)) {
          pushTimeline(payload.type, payload.data?.title || payload.type, payload.data?.user || payload.data?.message || "");
          setPatrolState("community", "COMMUNITY EVENT", payload.data?.title || payload.type);
        }
        if (payload.type === "chapter") {
          const title = String(payload.data?.title || "ON PATROL");
          const detail = String(payload.data?.detail || "DAVIS NIGHT SHIFT");
          pushTimeline("chapter", title, detail);
          setPatrolState(payload.data?.mode || "active", title, detail);
        }
        broadcast(payload.type || "alert", payload.data || {});
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end("Invalid JSON");
      }
    });
    return;
  }

  if (url.pathname === "/api/heat" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        if (Number.isFinite(Number(payload.value))) {
          state.heat.value = Math.max(0, Math.min(100, Number(payload.value)));
          state.heat.reason = String(payload.reason || "CONTROL UPDATE").toUpperCase();
          broadcast("heat", state.heat);
          if (state.heat.value === 100) broadcast("heatmax", { title: "MAXIMUM HEAT", message: "FIVE STAR RESPONSE // CONTROL TEST" });
        } else addPatrolHeat(Number(payload.amount || 0), payload.reason || "CONTROL UPDATE");
        res.writeHead(204).end();
      } catch { res.writeHead(400).end("Invalid heat update"); }
    });
    return;
  }

  if (url.pathname === "/api/kick/connect" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        kick.token = String(payload.token || "").trim();
        if (!kick.token) throw new Error("Missing token");
        startKickPolling();
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end("Invalid token");
      }
    });
    return;
  }

  if (url.pathname === "/api/kick/oauth/start" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        kick.clientId = String(payload.clientId || kick.clientId || "").trim();
        kick.clientSecret = String(payload.clientSecret || kick.clientSecret || "").trim();
        if (!kick.clientId || !kick.clientSecret) throw new Error("Client ID and secret are required");
        kick.oauthState = base64url(randomBytes(24));
        kick.verifier = base64url(randomBytes(48));
        const challenge = base64url(createHash("sha256").update(kick.verifier).digest());
        const authorize = new URL("https://id.kick.com/oauth/authorize");
        authorize.search = new URLSearchParams({
          response_type: "code",
          client_id: kick.clientId,
          redirect_uri: kickRedirectUri,
          scope: "user:read channel:rewards:read chat:write",
          state: kick.oauthState,
          code_challenge: challenge,
          code_challenge_method: "S256",
        });
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ url: authorize.toString() }));
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  if (url.pathname === "/oauth/callback") {
    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");
    const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
    try {
      if (oauthError) throw new Error(oauthError);
      if (!code || !returnedState || returnedState !== kick.oauthState) throw new Error("Invalid OAuth callback state");
      await requestKickToken({
        grant_type: "authorization_code",
        client_id: kick.clientId,
        client_secret: kick.clientSecret,
        code,
        redirect_uri: kickRedirectUri,
        code_verifier: kick.verifier,
      });
      kick.oauthState = "";
      kick.verifier = "";
      kick.error = "";
      startKickPolling();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(`<!doctype html><meta charset="utf-8"><title>Kick Connected</title><style>body{margin:0;display:grid;place-items:center;height:100vh;background:#080808;color:#eee9e0;font:16px monospace}main{padding:44px;border-left:6px solid #53d769;background:#101010}h1{color:#53d769}</style><main><h1>KICK REWARDS CONNECTED</h1><p>Returning to ARABWEST Live Control…</p></main><script>setTimeout(()=>location.href='/control-v2.html?kick=connected',1400)</script>`);
    } catch (error) {
      kick.connected = false;
      kick.error = error.message;
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(`<!doctype html><meta charset="utf-8"><title>Kick Connection Failed</title><style>body{margin:40px;background:#080808;color:#eee9e0;font:16px monospace}h1{color:#e72b43}</style><h1>KICK CONNECTION FAILED</h1><p>${String(error.message).replace(/[<>&]/g, "")}</p><a style="color:#c6a260" href="/control-v2.html">Return to control</a>`);
    }
    return;
  }

  if (url.pathname === "/api/kick/status") {
    const chatWritable = kick.scope.split(/\s+/).includes("chat:write");
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({
      connected: kick.connected && kicklet.connected,
      rewardsConnected: kick.connected,
      alertsConnected: kicklet.connected,
      commandListenerConnected: kickChat.connected,
      chatWritable,
      lastMessageAt: kickChat.lastMessageAt,
      lastPongAt: kickChat.lastPongAt,
      reconnectDelay: kickChat.reconnectDelay,
      lastCommandAt: kickChat.lastCommandAt,
      lastReplyAt: kickChat.lastReplyAt,
      pendingRewards: kick.pending.size,
      error: kickChat.error || kick.error,
      authorized: Boolean(kick.token),
    }));
    return;
  }

  if (url.pathname === "/api/spotify/oauth/start" && req.method === "POST") {
    try {
      if (!spotify.clientId || !spotify.clientSecret) throw new Error("Spotify credentials are not configured");
      spotify.oauthState = base64url(randomBytes(24));
      spotify.verifier = base64url(randomBytes(48));
      const challenge = base64url(createHash("sha256").update(spotify.verifier).digest());
      const authorize = new URL("https://accounts.spotify.com/authorize");
      authorize.search = new URLSearchParams({
        response_type: "code",
        client_id: spotify.clientId,
        redirect_uri: spotifyRedirectUri,
        scope: "user-read-currently-playing user-read-playback-state user-modify-playback-state",
        state: spotify.oauthState,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ url: authorize.toString() }));
    } catch (error) {
      res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  if (url.pathname === "/spotify/callback") {
    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");
    const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
    try {
      if (oauthError) throw new Error(oauthError);
      if (!code || !returnedState || returnedState !== spotify.oauthState) throw new Error("Invalid Spotify OAuth callback state");
      await requestSpotifyToken({
        grant_type: "authorization_code",
        code,
        redirect_uri: spotifyRedirectUri,
        code_verifier: spotify.verifier,
      });
      spotify.oauthState = "";
      spotify.verifier = "";
      spotify.error = "";
      startSpotifyPolling();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(`<!doctype html><meta charset="utf-8"><title>Spotify Connected</title><style>body{margin:0;display:grid;place-items:center;height:100vh;background:#080808;color:#eee9e0;font:16px monospace}main{padding:44px;border-left:6px solid #1ed760;background:#101010}h1{color:#1ed760}</style><main><h1>SPOTIFY PLAYER + QUEUE CONNECTED</h1><p>Returning to ARABWEST Live Control…</p></main><script>setTimeout(()=>location.href='/control-v2.html?spotify=connected',1400)</script>`);
    } catch (error) {
      spotify.connected = false;
      spotify.error = error.message;
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(`<!doctype html><meta charset="utf-8"><title>Spotify Connection Failed</title><style>body{margin:40px;background:#080808;color:#eee9e0;font:16px monospace}h1{color:#e72b43}</style><h1>SPOTIFY CONNECTION FAILED</h1><p>${String(error.message).replace(/[<>&]/g, "")}</p><a style="color:#c6a260" href="/control-v2.html">Return to control</a>`);
    }
    return;
  }

  if (url.pathname === "/api/spotify/status") {
    const playbackControl = spotify.scope.split(/\s+/).includes("user-modify-playback-state");
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ connected: spotify.connected, error: spotify.error, authorized: Boolean(spotify.refreshToken), playbackControl, configured: Boolean(spotify.clientId && spotify.clientSecret), retryDelay: spotify.retryDelay, lastSuccessAt: spotify.lastSuccessAt, lastAttemptAt: spotify.lastAttemptAt, volume: state.settings.spotifyVolume, queue: publicSongQueue() }));
    return;
  }

  if (url.pathname === "/api/settings" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(state.settings));
    return;
  }

  if (url.pathname === "/api/settings" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        const unit = (value, fallback) => Number.isFinite(Number(value)) ? Math.max(0, Math.min(1, Number(value))) : fallback;
        state.settings = {
          ...state.settings,
          performanceMode: payload.performanceMode == null ? state.settings.performanceMode : Boolean(payload.performanceMode),
          masterVolume: unit(payload.masterVolume, state.settings.masterVolume),
          alertVolume: unit(payload.alertVolume, state.settings.alertVolume),
          rewardVolume: unit(payload.rewardVolume, state.settings.rewardVolume),
          ttsVolume: unit(payload.ttsVolume, state.settings.ttsVolume),
          spotifyVolume: Number.isFinite(Number(payload.spotifyVolume)) ? Math.max(0, Math.min(100, Math.round(Number(payload.spotifyVolume)))) : state.settings.spotifyVolume,
        };
        await persistStreamSettings();
        broadcast("settings", state.settings);
        if (payload.spotifyVolume != null && spotify.token) {
          spotifyFetch(`/me/player/volume?${new URLSearchParams({ volume_percent: String(state.settings.spotifyVolume) })}`, { method: "PUT" }).catch(() => {});
        }
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(state.settings));
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  if (url.pathname === "/api/spotify/request" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        const track = await requestSpotifySong(payload.query, payload.requester || "ITSSIVAAS");
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ track, queue: publicSongQueue() }));
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  if (url.pathname === "/api/spotify/skip" && req.method === "POST") {
    try {
      await skipSpotifySong();
      res.writeHead(204).end();
    } catch (error) {
      res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  if (url.pathname === "/api/spotify/playback" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        await (payload.action === "pause" ? pauseSpotify() : resumeSpotify());
        res.writeHead(204).end();
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }


  const requested = url.pathname === "/" ? "control-v2.html" : url.pathname.slice(1);
  const file = normalize(join(root, requested));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    let content = await readFile(file);
    const contentType = types[extname(file)] || "application/octet-stream";
    if (extname(file) === ".html") {
      content = Buffer.from(content.toString("utf8")
    .replace("</head>", "<link rel=\"stylesheet\" href=\"itssivaas-brand.css?v=mammoth-4\"></head>")
        .replaceAll("assets/street/arabwest-alert-character-v1.webp", "assets/brand/mammoth-character-v1.png")
        .replaceAll("ARABWEST", "ITSSIVAAS")
        .replaceAll("Arabwest", "ITSSIVAAS")
        .replaceAll("KEVIN WEST", "ITSSIVAAS")
        .replaceAll("DAVIS POLICE DEPARTMENT", "THE MAMMOTH")
        .replaceAll("DAVIS NIGHTS", "MAMMOTH NIGHTS")
        .replaceAll("DAVIS DISTRICT", "MAMMOTH TERRITORY")
        .replaceAll("WEST SIDE LIVE", "MAMMOTH TERRITORY")
        .replaceAll("USE CODE <b>WEST</b>", "THE <b>MAMMOTH</b>")
        .replaceAll("PMA CHECKOUT", "PMA-RP // COMMUNITY"));
    }
    const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    if (range) {
      const suffixLength = !range[1] && range[2] ? Number(range[2]) : 0;
      const start = suffixLength ? Math.max(content.length - suffixLength, 0) : Number(range[1] || 0);
      const end = suffixLength ? content.length - 1 : range[2] ? Math.min(Number(range[2]), content.length - 1) : content.length - 1;
      const invalidSuffix = !range[1] && (!range[2] || suffixLength <= 0);
      if (invalidSuffix || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= content.length) {
        res.writeHead(416, { "Content-Range": `bytes */${content.length}` }).end();
        return;
      }
      const headers = {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${content.length}`,
        "Content-Length": end - start + 1,
      };
      res.writeHead(206, headers);
      res.end(req.method === "HEAD" ? undefined : content.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store", "Accept-Ranges": "bytes", "Content-Length": content.length });
    res.end(req.method === "HEAD" ? undefined : content);
  } catch {
    res.writeHead(404).end("Not found");
  }
});

const recoverKickApi = async () => {
  if (!kick.refreshToken || !kick.clientId || !kick.clientSecret) return;
  try {
    await refreshKickToken();
    startKickPolling();
  } catch (error) {
    kick.error = error.message;
    setTimeout(recoverKickApi, 15000).unref();
  }
};
const recoverSpotifyApi = async () => {
  if (!spotify.refreshToken || !spotify.clientId || !spotify.clientSecret) return;
  spotify.lastAttemptAt = Date.now();
  try {
    await refreshSpotifyToken();
    startSpotifyPolling();
  } catch (error) {
    spotify.error = error.message;
    spotify.retryDelay = Math.min(60000, Math.max(5000, Math.round(spotify.retryDelay * 1.7)));
    setTimeout(recoverSpotifyApi, spotify.retryDelay).unref();
  }
};
recoverSpotifyApi();
await createTwitchBridge({
  configPath: twitchConfigPath,
  onChat: handleTwitchChat,
  onEvent: handleTwitchEvent,
  onStatus: (next) => { twitchStatus = next; },
});
setTimeout(startKokoroWorker, 20000).unref();
setInterval(() => {
  const now = Date.now();
  for (const [key, lastSeen] of watchTracker.active) {
    if (now - lastSeen > 10 * 60 * 1000) {
      watchTracker.active.delete(key);
      continue;
    }
    const record = watchTracker.users.get(key);
    if (!record) continue;
    record.seconds = Math.max(0, Number(record.seconds) || 0) + 60;
    record.updatedAt = now;
    watchTracker.dirty = true;
  }
  persistWatchTime().catch(() => { watchTracker.dirty = true; });
}, 60000);
setInterval(() => {
  if (state.heat.value > 0) addPatrolHeat(-1, "PATROL COOLING");
}, 20000);
server.listen(port, "127.0.0.1", () => console.log(`ITSSIVAAS Twitch Overlay: http://127.0.0.1:${port}`));
