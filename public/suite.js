const $ = (s) => document.querySelector(s);
let sourceActive = window.ArabWestLifecycle?.active ?? !document.hidden;
window.addEventListener("arabwest:source-active", (event) => {
  sourceActive = Boolean(event.detail?.active);
});
// One SSE connection per page. Multiple permanent streams exhaust Chromium's
// six-connection origin limit and block MP3/image requests in OBS Browser.
const liveEvents = new EventSource("/events");
let streamSettings = { performanceMode: false, masterVolume: .85, alertVolume: .82, rewardVolume: .72, ttsVolume: .9, spotifyVolume: 65 };
const streamVolume = (channel) => Math.max(0, Math.min(1, Number(streamSettings.masterVolume ?? 1) * Number(streamSettings[channel] ?? 1)));
const applyStreamSettings = (next = {}) => {
  streamSettings = { ...streamSettings, ...next };
  document.body.classList.toggle("performance-mode", Boolean(streamSettings.performanceMode));
  document.body.dataset.performance = streamSettings.performanceMode ? "on" : "off";
};
liveEvents.addEventListener("settings", (event) => applyStreamSettings(JSON.parse(event.data || "{}")));

const broadcastDirector = (() => {
  let active = null;
  let order = 0;
  const queue = [];
  const paint = () => {
    document.body.dataset.broadcastState = active?.kind || "quiet";
    document.body.dataset.broadcastPriority = String(active?.priority || 0);
  };
  const release = (token) => {
    if (active?.token !== token) return;
    active = null;
    paint();
    queueMicrotask(drain);
  };
  const claim = (kind, priority = 50) => {
    if (active) return null;
    const token = `${kind}:${Date.now()}:${order++}`;
    active = { kind, priority, token };
    paint();
    return () => release(token);
  };
  const drain = () => {
    if (active || !queue.length || !sourceActive) return;
    queue.sort((a, b) => b.priority - a.priority || a.order - b.order);
    const item = queue.shift();
    const done = claim(item.kind, item.priority);
    if (!done) { queue.unshift(item); return; }
    Promise.resolve().then(item.task).catch(() => {}).finally(() => { done(); item.resolve(); });
  };
  const enqueue = (kind, priority, task) => new Promise((resolve) => {
    queue.push({ kind, priority, task, resolve, order: order++ });
    drain();
  });
  paint();
  window.addEventListener("arabwest:source-active", drain);
  return { enqueue, claim, busy: () => Boolean(active), current: () => active, drain };
})();
window.BroadcastDirector = broadcastDirector;
let patrolState = { mode: "idle", label: "IDLE PATROL", detail: "DAVIS NIGHT SHIFT" };
let recentCallActive = false;
liveEvents.addEventListener("patrol-state", (event) => {
  patrolState = { ...patrolState, ...JSON.parse(event.data || "{}") };
  document.body.dataset.patrolState = patrolState.mode || "idle";
  const label = $("#patrol-state-label");
  if (label && !recentCallActive) label.textContent = `${String(patrolState.label || "IDLE PATROL").toUpperCase()} // LIVE CAMERA`;
});
if ($("#patrol-state-label")) {
  let clearRecentCall;
  liveEvents.addEventListener("timeline", (event) => {
    const items = JSON.parse(event.data || "[]");
    const latest = Array.isArray(items) ? items[0] : null;
    if (!latest || Date.now() - Number(latest.at || 0) > 2500) return;
    const label = $("#patrol-state-label");
    recentCallActive = true;
    label.textContent = `${String(latest.title || "SHIFT EVENT").toUpperCase()} // ${String(latest.detail || "DISPATCH VERIFIED").toUpperCase()}`;
    document.body.classList.add("recent-call-live");
    clearTimeout(clearRecentCall);
    clearRecentCall = setTimeout(() => {
      recentCallActive = false;
      document.body.classList.remove("recent-call-live");
      label.textContent = `${String(patrolState.label || "IDLE PATROL").toUpperCase()} // LIVE CAMERA`;
    }, 5200);
  });
}
if ($(".first-chatter-card")) {
  const card = $(".first-chatter-card");
  liveEvents.addEventListener("first-chatter", (event) => {
    const data = JSON.parse(event.data || "{}");
    broadcastDirector.enqueue("first-chatter", 32, async () => {
      $("#first-chatter-name").textContent = String(data.username || "VIEWER").toUpperCase();
      card.classList.add("show");
      card.setAttribute("aria-hidden", "false");
      await new Promise((resolve) => setTimeout(resolve, 3600));
      card.classList.remove("show");
      card.setAttribute("aria-hidden", "true");
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
  });
}
if ($(".chapter-card")) {
  const card = $(".chapter-card");
  liveEvents.addEventListener("chapter", (event) => {
    const data = JSON.parse(event.data || "{}");
    broadcastDirector.enqueue("chapter", 84, async () => {
      $("#chapter-title").textContent = String(data.title || "ON PATROL").toUpperCase();
      $("#chapter-detail").textContent = String(data.detail || "DAVIS NIGHT SHIFT").toUpperCase();
      $("#chapter-kicker").textContent = String(data.kicker || "ARABWEST // CHAPTER").toUpperCase();
      card.classList.add("show");
      card.setAttribute("aria-hidden", "false");
      await new Promise((resolve) => setTimeout(resolve, 4600));
      card.classList.remove("show");
      card.setAttribute("aria-hidden", "true");
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
  });
}
const supportRotation = $(".support-rotation");
if (supportRotation) {
  const labels = {
    follow: ["FOLLOWER", "UNIT JOINED", "LATEST CHANNEL FOLLOW"],
    gift: ["GIFT SUPPORT", "SUB TRANSFER", "LATEST COMMUNITY SUPPORT"],
    sub: ["SUBSCRIBER", "ACTIVE DUTY", "LATEST CHANNEL SUBSCRIPTION"],
    raid: ["RAID PARTY", "UNITS INBOUND", "LATEST INCOMING RAID"],
    support: ["STREAM SUPPORT", "DIRECT BACKUP", "LATEST STREAM CONTRIBUTION"],
  };
  let supporters = [];
  let supporterTimes = {};
  let supporterReady = false;
  let supporterIndex = -1;
  let supporterTimer = 0;
  const relativeSupportTime = (at) => {
    const seconds = Math.max(0, Math.floor((Date.now() - Number(at || Date.now())) / 1000));
    if (seconds < 60) return "JUST NOW";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}M AGO`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}H AGO`;
    return `${Math.floor(seconds / 86400)}D AGO`;
  };
  const paintSupporter = (immediate = false) => {
    if (!supporters.length) return;
    supporterIndex = (supporterIndex + 1) % supporters.length;
    const item = supporters[supporterIndex];
    const update = () => {
      $("#support-kind").textContent = labels[item.type]?.[0] || "SUPPORTER";
      $("#support-code").textContent = labels[item.type]?.[1] || "COMMUNITY LOG";
      $("#support-kicker").textContent = labels[item.type]?.[2] || "LATEST VERIFIED ACTIVITY";
      const supportName = $("#support-name");
      const displayName = String(item.name || "COMMUNITY").trim();
      supportName.textContent = displayName;
      supportName.dataset.length = displayName.length > 24 ? "very-long" : displayName.length > 16 ? "long" : "standard";
      $("#support-detail").textContent = item.detail;
      $("#support-time").textContent = relativeSupportTime(item.at);
      supportRotation.dataset.type = item.type;
      supportRotation.classList.remove("is-changing");
    };
    if (immediate) update();
    else { supportRotation.classList.add("is-changing"); setTimeout(update, 300); }
  };
  const scheduleSupporters = () => {
    clearTimeout(supporterTimer);
    if (!sourceActive || supporters.length < 2) return;
    supporterTimer = setTimeout(() => { paintSupporter(); scheduleSupporters(); }, 8000);
  };
  liveEvents.addEventListener("supporters", (event) => {
    const data = JSON.parse(event.data || "{}");
    const order = ["follow", "gift", "sub", "raid", "support"];
    const changedType = order.find((type) => data[type] && Number(data[type].at || 0) !== Number(supporterTimes[type] || 0));
    supporterTimes = Object.fromEntries(order.filter((type) => data[type]).map((type) => [type, data[type].at]));
    supporters = order.map((type) => data[type]).filter(Boolean);
    const changedIndex = supporters.findIndex((item) => item.type === changedType);
    supporterIndex = changedIndex >= 0 ? changedIndex - 1 : -1;
    paintSupporter(!supporterReady);
    supporterReady = true;
    scheduleSupporters();
  });
  window.addEventListener("arabwest:source-active", () => scheduleSupporters());
}
const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Cairo",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});
const estFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});
const clock = () => {
  const now = new Date();
  document.querySelectorAll("[data-clock],[data-cairo]").forEach((el) => (el.textContent = fmt.format(now)));
  document.querySelectorAll("[data-est]").forEach((el) => (el.textContent = estFmt.format(now)));
  const cairoDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  document.querySelectorAll("[data-body-date]").forEach((el) => (el.textContent = cairoDate));
};
let recordingClock;
if ($("[data-rec-time]")) {
  const started = Date.now();
  recordingClock = () => {
    const elapsed = Math.floor((Date.now() - started) / 1000);
    const h = String(Math.floor(elapsed / 3600)).padStart(2, "0");
    const m = String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0");
    const s = String(elapsed % 60).padStart(2, "0");
    document.querySelectorAll("[data-rec-time]").forEach((el) => (el.textContent = `${h}:${m}:${s}`));
  };
}
const updateTelemetry = () => {
  clock();
  recordingClock?.();
};
updateTelemetry();
setInterval(updateTelemetry, 1000);
if ($(".axon-event")) {
  const bar = $(".bodycam-bar");
  const panel = $(".axon-event");
  let clearAxonEvent;
  const safe = (value, fallback) => {
    const text = String(value ?? "").replace(/\bundefined\b/gi, "").trim();
    return text || fallback;
  };
  const signalMap = {
    alert: ["DISPATCH UPDATE", "COMMUNITY SIGNAL"],
    follow: ["SIGNAL ACQUIRED", "NEW FOLLOWER"],
    sub: ["BACKUP CONFIRMED", "NEW SUBSCRIBER"],
    gift: ["ADDITIONAL UNITS", "GIFTED SUBS RECEIVED"],
    support: ["EVIDENCE RECEIVED", "STREAM SUPPORT"],
    raid: ["CODE 3 // INBOUND", "RAID DETECTED"],
    reward: ["CHANNEL OVERRIDE", "REWARD REDEEMED"],
  };
  const showAxonEvent = (type, data = {}) => {
    const [headline, fallback] = signalMap[type] || signalMap.alert;
    const subject = type === "reward"
      ? safe(data.reward || data.title, fallback)
      : safe(data.message || data.user || data.username || data.name, fallback);
    panel.dataset.signal = type;
    $("#axon-event-code").textContent = `${type === "raid" ? "PRIORITY" : "AXON EVENT"} // ${fallback}`;
    $("#axon-event-title").textContent = headline;
    $("#axon-event-detail").textContent = subject.toUpperCase();
    panel.classList.add("show");
    panel.setAttribute("aria-hidden", "false");
    bar.classList.add("event-live");
    clearTimeout(clearAxonEvent);
    clearAxonEvent = setTimeout(() => {
      panel.classList.remove("show");
      panel.setAttribute("aria-hidden", "true");
      bar.classList.remove("event-live");
    }, 4200);
  };
  // Full gameplay alerts already carry these events. Keeping the telemetry
  // readout stable avoids duplicate copy and duplicate animation work.
}
if ($(".patrol-heat")) {
  const meter = $(".patrol-heat");
  const takeover = $(".heat-takeover");
  let settleMeter;
  let clearTakeover;
  let pendingHeatStage;
  let displayedLevel = 0;
  const heatStages = {
    1: ["DAVIS DISPATCH // SIGNAL DETECTED", "CHAT WARMING UP", "RADIO TRAFFIC INCREASING", 2200],
    2: ["DAVIS DISPATCH // UNIT ADVISED", "RADIO TRAFFIC", "MULTIPLE SIGNALS DETECTED", 2800],
    3: ["DAVIS DISPATCH // ACTIVE RESPONSE", "ACTIVE PURSUIT", "CHAT IS PICKING UP SPEED", 3500],
    4: ["DAVIS DISPATCH // PRIORITY RESPONSE", "HIGH ALERT", "BACKUP UNITS REQUESTED", 4400],
    5: ["DAVIS DISPATCH // MAXIMUM RESPONSE", "MAXIMUM HEAT", "CHAT TOOK OVER THE PATROL", 7600],
  };
  const showHeatStage = (level) => {
    clearTimeout(pendingHeatStage);
    pendingHeatStage = setTimeout(() => {
      const duration = (heatStages[level] || heatStages[1])[3];
      broadcastDirector.enqueue("heat", level === 5 ? 76 : 38, async () => {
        playHeatStage(level);
        await new Promise((resolve) => setTimeout(resolve, duration));
      });
    }, 420);
  };
  const playHeatStage = (level) => {
    const [label, title, copy, duration] = heatStages[level] || heatStages[1];
    takeover.dataset.level = String(level);
    $("#heat-event-label").textContent = label;
    $("#heat-event-title").textContent = title;
    $("#heat-event-stars").textContent = "★".repeat(level);
    $("#heat-event-copy").textContent = copy;
    takeover.style.setProperty("--heat-duration", `${duration}ms`);
    takeover.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    takeover.classList.remove("show");
    requestAnimationFrame(() => takeover.classList.add("show"));
    takeover.setAttribute("aria-hidden", "false");
    clearTimeout(clearTakeover);
    clearTakeover = setTimeout(() => {
      takeover.classList.remove("show");
      takeover.setAttribute("aria-hidden", "true");
    }, duration);
  };
  const renderHeat = (data = {}) => {
    const value = Math.max(0, Math.min(100, Number(data.value || 0)));
    const level = Math.ceil(value / 20);
    meter.dataset.level = String(level);
    $("#heat-fill").style.transform = `scaleX(${value / 100})`;
    $("#heat-reason").textContent = String(data.reason || "PATROL ACTIVE").toUpperCase();
    const cooling = String(data.reason || "").toUpperCase() === "PATROL COOLING";
    // Level one is communicated by the compact meter only. A routine follow
    // should not create a second full-screen presentation after its alert.
    if (!cooling && level > Math.max(1, displayedLevel) && level < 5) showHeatStage(level);
    displayedLevel = level;
    if (cooling) return;
    meter.getAnimations().forEach((animation) => animation.cancel());
    meter.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.025)" }, { transform: "scale(1)" }],
      { duration: 280, easing: "cubic-bezier(.23,1,.32,1)" },
    );
    clearTimeout(settleMeter);
    settleMeter = setTimeout(() => meter.classList.remove("bump"), 280);
  };
  liveEvents.addEventListener("heat", (event) => renderHeat(JSON.parse(event.data)));
  liveEvents.addEventListener("heatmax", () => {
    displayedLevel = 5;
    showHeatStage(5);
  });
}
if ($(".shift-score")) {
  const panel = $(".shift-score");
  let clearSignal;
  const renderShiftScore = (data = {}) => {
    const alpha = Math.max(0, Number(data.alpha || 0));
    const bravo = Math.max(0, Number(data.bravo || 0));
    const doorcheck = Math.max(0, Number(data.doorcheck || 0));
    $("#shift-alpha").textContent = String(alpha);
    $("#shift-bravo").textContent = String(bravo);
    $("#doorcheck-count").textContent = String(doorcheck);
    const last = data.last;
    const vote = data.vote;
    if (!last?.kind) return;
    panel.dataset.signal = String(last.kind);
    panel.classList.remove("signal");
    requestAnimationFrame(() => panel.classList.add("signal"));
    clearTimeout(clearSignal);
    clearSignal = setTimeout(() => panel.classList.remove("signal"), 1200);
  };
  liveEvents.addEventListener("shift-score", (event) => renderShiftScore(JSON.parse(event.data)));
}
if ($("#impound-count")) {
  const counter = $("#impound-count");
  const panel = $(".shift-score");
  let impoundSettle;
  const renderImpounds = (data = {}) => {
    const count = Math.max(0, Number(data.count || 0));
    counter.textContent = String(count);
    const economy = $("#impound-economy");
    if (economy) economy.textContent = `$${(count * 5000).toLocaleString("en-US")}`;
    panel.dataset.signal = "impound";
    panel.classList.remove("signal");
    requestAnimationFrame(() => panel.classList.add("signal"));
    clearTimeout(impoundSettle);
    impoundSettle = setTimeout(() => panel.classList.remove("signal"), 900);
  };
  liveEvents.addEventListener("impounds", (event) => renderImpounds(JSON.parse(event.data)));
}
// Gameplay owns stream alerts. The retired standalone alerts page must never
// compete for the same event or produce a misleading acknowledgement.
if (document.body.classList.contains("gameplay-view") && $(".alert-card")) {
  const alertQueue = [];
  const recentAlerts = new Map();
  const recentAlertIds = new Map();
  let alertRunning = false;
  const acknowledgeAlertAudio = (alertType, audioStarted, audioState) => fetch("/api/trigger", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "alert-ack", data: { alertType, audioStarted, audioState, at: Date.now() } }),
  }).catch(() => {});
  const playAlertAudio = async (type) => {
    window.ArabwestSoundscape?.play(type, streamVolume("alertVolume"));
    const audio = $(`#alert-audio-${type}`);
    if (!audio) {
      acknowledgeAlertAudio(type, false, "audio-element-missing");
      return;
    }
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = streamVolume("alertVolume");
      await audio.play();
      acknowledgeAlertAudio(type, true, "gameplay-browser-source");
      return audio;
    } catch (error) {
      acknowledgeAlertAudio(type, false, error?.name || "playback-rejected");
    }
  };
  const show = async (data = {}, type = "alert") => {
    const card = $(".alert-card");
    const safeText = (value, fallback) => {
      const text = String(value ?? "").replace(/\bundefined\b/gi, "Anonymous viewer").trim();
      return text || fallback;
    };
    card.dataset.type = data.sound || type;
    const alertType = data.sound || type;
    const variants = {
      follow: ["UNIT REGISTRATION", "NEW SIGNAL", "ROLL CALL UPDATE"],
      sub: ["UNIT ASSIGNED", "PRECINCT ACCESS", "PATROL MEMBER"],
      gift: ["BACKUP DEPLOYED", "COMMUNITY SUPPORT", "MULTI-UNIT RESPONSE"],
      support: ["SUPPORT RECEIVED", "OPERATION FUNDED", "FIELD SUPPORT"],
      raid: ["BACKUP ARRIVING", "CODE 3 RESPONSE", "MULTIPLE UNITS"],
    };
    const variantPool = variants[alertType] || ["DISPATCH RECEIVED"];
    const variant = variantPool[Math.floor(Math.random() * variantPool.length)];
    card.dataset.variant = String(variantPool.indexOf(variant) + 1);
    const kicker = card.querySelector(".alert-copy small");
    if (kicker) kicker.textContent = `DISPATCH // ${variant}`;
    // The centered mission card is the sole presentation for an alert.
    // A second perimeter takeover made one event read as two notifications.
    const takeover = $(".dispatch-takeover");
    const character = $("#alert-character");
    const characterByType = {
      follow: "assets/street/arabwest-alert-character-v1.webp",
      sub: "assets/street/arabwest-alert-character-v1.webp",
      gift: "assets/street/arabwest-alert-character-v1.webp",
      support: "assets/street/arabwest-alert-character-v1.webp",
      raid: "assets/street/arabwest-alert-character-v1.webp",
      alert: "assets/street/arabwest-alert-character-v1.webp",
    };
    if (character) character.src = characterByType[data.sound || type] || characterByType.alert;
    const icon = $("#alert-icon");
    if (icon) icon.textContent = { follow: "F+", sub: "SUB", gift: "GIFT", support: "$", raid: "C3" }[data.sound || type] || "DPD";
    $("#alert-title").textContent = safeText(data.title, "NEW SUPPORTER");
    $("#alert-copy").textContent = safeText(data.message, "Anonymous viewer joined the night shift.");
    card.classList.remove("show");
    void card.offsetWidth;
    card.classList.add("show");
    card.setAttribute("aria-hidden", "false");
    const audio = await playAlertAudio(data.sound || type);
    const minimumMs = alertType === "follow" ? 3000 : 4200;
    const maximumMs = alertType === "follow" ? 4200 : 6500;
    const displayMs = Math.min(maximumMs, Math.max(minimumMs, Number.isFinite(audio?.duration) ? (audio.duration * 1000) + 120 : 0));
    await new Promise((resolve) => setTimeout(resolve, displayMs));
    card.classList.remove("show");
    card.setAttribute("aria-hidden", "true");
    if (takeover) {
      takeover.classList.remove("show");
      takeover.setAttribute("aria-hidden", "true");
    }
    await new Promise((resolve) => setTimeout(resolve, 140));
  };
  const drainAlerts = async () => {
    if (alertRunning) return;
    alertRunning = true;
    while (alertQueue.length) {
      const next = alertQueue.shift();
      const priority = { raid: 95, gift: 88, support: 82, sub: 78, follow: 65, alert: 60 }[next.type] || 60;
      await broadcastDirector.enqueue("alert", priority, () => show(next.data, next.type));
    }
    alertRunning = false;
  };
  const enqueueAlert = (data, type) => {
    // OBS may keep the same browser source alive in several hidden scenes.
    // Only the visible gameplay source may consume or acknowledge an alert.
    if (!sourceActive) return;
    // Some providers deliver the same item as both `alert` and its typed event.
    // Canonicalize before queuing so the gameplay source renders it exactly once.
    const alertType = String(data.sound || data.type || type || "alert").trim().toLowerCase();
    const eventId = String(data.eventId || data.event_id || data.id || "").trim().toLowerCase();
    if (eventId && Date.now() - (recentAlertIds.get(eventId) || 0) < 60000) return;
    const identity = String(data.user || data.username || data.name || data.title || "")
      .trim().toLowerCase();
    const content = String(data.message || data.title || "").trim().toLowerCase();
    const signature = [identity, content, data.amount || ""].join(":");
    const previous = recentAlerts.get(signature) || 0;
    if (Date.now() - previous < 20000) return;
    if (eventId) recentAlertIds.set(eventId, Date.now());
    recentAlerts.set(signature, Date.now());
    if (recentAlerts.size > 30) {
      const cutoff = Date.now() - 30000;
      for (const [key, seenAt] of recentAlerts) if (seenAt < cutoff) recentAlerts.delete(key);
      for (const [key, seenAt] of recentAlertIds) if (seenAt < Date.now() - 120000) recentAlertIds.delete(key);
    }
    alertQueue.push({ data, type: alertType });
    drainAlerts();
  };
  const es = liveEvents;
  ["alert", "follow", "sub", "gift", "support", "raid"].forEach((type) =>
    es.addEventListener(type, (event) => enqueueAlert(JSON.parse(event.data), type)),
  );
}
if ($(".activity-chip") && !document.body.classList.contains("gameplay-view")) {
  const chip = $(".activity-chip");
  const es = liveEvents;
  ["alert", "follow", "sub", "gift", "support", "raid"].forEach((type) =>
    es.addEventListener(type, (event) => {
      const data = JSON.parse(event.data);
      $("#activity-title").textContent = String(data.title ?? type.toUpperCase()).replace(/\bundefined\b/gi, "Anonymous viewer");
      $("#activity-copy").textContent = String(data.message ?? "").replace(/\bundefined\b/gi, "Anonymous viewer");
      chip.classList.remove("show");
      void chip.offsetWidth;
      chip.classList.add("show");
    }),
  );
}
if ($(".break-card")) {
  const card = $(".break-card");
  const paintBreak = (data = {}) => {
    $("#break-title").textContent = String(data.title || "BRB").toUpperCase();
    $("#break-message").textContent = String(data.message || "GRABBING FOOD").toUpperCase();
    $("#break-detail").textContent = String(data.detail || "PATROL RESUMES SHORTLY").toUpperCase();
    card.classList.toggle("show", Boolean(data.visible));
    card.setAttribute("aria-hidden", data.visible ? "false" : "true");
  };
  const es = liveEvents;
  es.addEventListener("brb", (event) => paintBreak(JSON.parse(event.data)));
}
if ($(".reward-fx")) {
  const fx = $(".reward-fx");
  let audioContext;
  let activeRewardAudio = null;
  let activeRewardAudioTimer = null;
  let interactionBlackout = false;
  const interactionHistory = [];
  let activeSpeechTimer = null;
  let speechStartTimer = null;
  let activeTtsAudio = null;
  let activeSpeechResolve = null;
  const cleanSpeech = (value) => String(value || "")
    .replace(/https?:\/\/\S+|www\.\S+/gi, " link removed ")
    .replace(/(.)\1{5,}/gi, "$1$1$1")
    .replace(/[<>\[\]{}]/g, " ")
    .replace(/\b(?:n[i1]gg(?:er|a)|f[a@]gg?[o0]t|c[u*]nt)\b/gi, "redacted")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 800);
  const roastLine = (target, user) => {
    const subject = cleanSpeech(target) || String(user || "rookie");
    const lines = [
      `${subject}, even the bodycam asked to be reassigned.`,
      `${subject}, dispatch checked the records. Confidence was not found.`,
      `${subject}, that plan had less backup than a solo traffic stop.`,
      `${subject}, ITSSIVAAS has seen cleaner work from a broken parking meter.`,
      `${subject}, Davis called. It wants its common sense back.`,
      `${subject}, report to briefing. Bring a plan this time.`,
    ];
    const seed = [...`${subject}:${user}`].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return lines[seed % lines.length];
  };
  const stopSpeech = () => {
    clearTimeout(activeSpeechTimer);
    clearTimeout(speechStartTimer);
    if (activeTtsAudio) {
      activeTtsAudio.pause();
      activeTtsAudio.currentTime = 0;
      activeTtsAudio = null;
    }
    const resolve = activeSpeechResolve;
    activeSpeechResolve = null;
    if (resolve) resolve();
  };
  const playLocalTts = async ({ effect, reward, user, message, source }) => {
    if (interactionBlackout) return false;
    const isRoast = /roast/i.test(reward);
    const isMegaphone = effect === "megaphone";
    const isShiftCall = /^(?:alpha|bravo) drop$/i.test(String(reward || ""));
    const isSystemDispatch = source === "impound-counter" || /^impound update$/i.test(String(reward || ""));
    const submitted = cleanSpeech(message);
    const speaker = cleanSpeech(user) || "A viewer";
    const copy = isRoast
      ? roastLine(submitted, speaker)
      : isShiftCall || isSystemDispatch
        ? submitted
      : isMegaphone
        ? `Attention Davis. Message from ${speaker}. ${submitted || "No message was provided."}`
        : submitted ? `${speaker} says. ${submitted}` : `${speaker} activated text to speech, but no message was provided.`;
    stopSpeech();
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: copy, mode: isRoast ? "roast" : isShiftCall ? "dispatch" : isMegaphone ? "megaphone" : "tts" }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.url) throw new Error(payload.error || "TTS unavailable");
      if (interactionBlackout) return false;
      const media = new Audio(`${payload.url}?v=1`);
      activeTtsAudio = media;
      media.volume = streamVolume("ttsVolume") * (isMegaphone ? 1 : .9);
      await media.play();
      const completedNormally = await new Promise((resolve) => {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          clearTimeout(activeSpeechTimer);
          if (activeTtsAudio === media) activeTtsAudio = null;
          if (activeSpeechResolve === finish) activeSpeechResolve = null;
          resolve(ok);
        };
        activeSpeechResolve = () => finish(false);
        media.addEventListener("ended", () => finish(true), { once: true });
        media.addEventListener("error", () => finish(false), { once: true });
        const durationMs = Number.isFinite(media.duration) && media.duration > 0
          ? Math.ceil(media.duration * 1000) + 10000
          : 90000;
        activeSpeechTimer = setTimeout(() => {
          if (activeTtsAudio === media) {
            media.pause();
            media.currentTime = 0;
          }
          finish(false);
        }, Math.min(120000, Math.max(30000, durationMs)));
      });
      return completedNormally;
    } catch {
      rewardSound("tts");
      return false;
    }
  };
  const audio = () => audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
  const tone = (frequency, start, duration, volume = 0.045, type = "sine") => {
    try {
      const ctx = audio();
      ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, ctx.currentTime + start);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(Math.max(.0001, volume * streamVolume("rewardVolume")), ctx.currentTime + start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + duration + 0.03);
    } catch {}
  };
  const rewardSound = (effect) => {
    const cues = {
      dispatch: [[440,0,.1,.035,"square"],[660,.12,.13,.03,"square"]],
      tts: [[520,0,.08,.03,"square"],[760,.09,.11,.025,"square"]],
      lights: [[185,0,.18,.04,"sine"],[245,.2,.18,.035,"sine"],[185,.42,.16,.03,"sine"]],
      wanted: [[92,0,.24,.07,"triangle"],[58,.04,.38,.035,"sine"]],
      glitch: [[110,0,.05,.03,"sawtooth"],[880,.07,.035,.02,"square"],[160,.13,.06,.025,"sawtooth"]],
      emojis: [[523,0,.1,.025,"sine"],[659,.1,.11,.025,"sine"],[784,.21,.18,.03,"sine"]],
      snack: [[392,0,.09,.025,"sine"],[494,.1,.09,.025,"sine"],[587,.2,.15,.03,"sine"]],
      cash: [[740,0,.06,.02,"sine"],[988,.08,.09,.025,"sine"],[1244,.18,.12,.025,"sine"]],
      vip: [[392,0,.1,.03,"sine"],[523,.1,.1,.03,"sine"],[784,.2,.2,.035,"sine"]],
      challenge: [[185,0,.12,.035,"square"],[220,.14,.14,.03,"square"]],
      megaphone: [[330,0,.08,.025,"sawtooth"],[440,.1,.16,.03,"sawtooth"]],
      tase: [[920,0,.045,.025,"square"],[140,.06,.12,.04,"sawtooth"],[1100,.2,.04,.02,"square"]],
      jumpscare: [[68,0,.42,.055,"sawtooth"],[880,.1,.05,.025,"square"]],
      jumpscare2: [[52,0,.5,.06,"sawtooth"],[104,.03,.28,.04,"square"],[1240,.27,.055,.03,"square"]],
    };
    (cues[effect] || cues.dispatch).forEach((args) => tone(...args));
  };
  const rewardAudioMap = {
    dispatch: "dispatch", lights: "lights", wanted: "wanted", glitch: "glitch",
    emojis: "emojis", snack: "snack", cash: "cash", tts: "tts",
    vip: "cash", challenge: "dispatch", megaphone: "tts", tase: "tase",
    nightstick: "dispatch", biker: "snack", doorcheck: "dispatch",
    jumpscare: "jumpscare", jumpscare2: "jumpscare2",
  };
  const rewardAudioMaxMs = {
    dispatch: 2400, lights: 3200, wanted: 3400, glitch: 2600,
    emojis: 2400, snack: 2400, cash: 2600, tts: 650,
    vip: 3000, challenge: 2600, megaphone: 650, tase: 4200,
    nightstick: 2200, biker: 2400, doorcheck: 2400,
    jumpscare: 5200, jumpscare2: 5000,
  };
  const playRewardAudio = async (effect) => {
    if (interactionBlackout) return;
    const key = rewardAudioMap[effect] || "dispatch";
    const media = $(`#reward-audio-${key}`);
    if (!media) {
      rewardSound(effect);
      return;
    }
    try {
      if (activeRewardAudio && activeRewardAudio !== media) {
        activeRewardAudio.pause();
        activeRewardAudio.currentTime = 0;
      }
      activeRewardAudio = media;
      clearTimeout(activeRewardAudioTimer);
      media.pause();
      media.currentTime = 0;
      media.volume = ["jumpscare", "jumpscare2"].includes(effect) ? .62 : .48;
      await media.play();
      activeRewardAudioTimer = setTimeout(() => {
        if (activeRewardAudio !== media) return;
        media.pause();
        media.currentTime = 0;
        activeRewardAudio = null;
      }, Math.min(6200, rewardAudioMaxMs[effect] || 2600));
    } catch {
      rewardSound(effect);
    }
  };
  const spawnChaos = (effect) => {
    const chaos = $(".fx-chaos");
    if (!chaos) return;
    chaos.replaceChildren();
    const sets = {
      dispatch: ["DPD", "10-4", "DISPATCH", "●"],
      lights: ["CODE 3", "🚨", "DAVIS PATROL", "●"],
      wanted: ["WANTED", "★", "BOLO", "SUSPECT"],
      glitch: ["SIGNAL LOST", "REC", "▓▒░", "ERROR"],
      emojis: ["🔥", "😂", "💯", "⭐", "🎮", "🚨"],
      snack: ["🍕", "🍔", "🍟", "🌭", "🍩", "🥤"],
      cash: ["💵", "💸", "🪙", "💰", "$", "$$$"],
      vip: ["VIP", "★", "ACCESS", "100K"],
      challenge: ["ACTION LOCKED", "10-33", "CHALLENGE", "⛔"],
      megaphone: ["📣", "LOUD HAILER", "COMMS", "SPEAK UP"],
      tase: ["⚡", "TASER", "DEPLOYED", "X26"],
      nightstick: ["BONK", "BATON", "IMPACT", "10-96"],
      biker: ["🚲", "DISMOUNT", "BIKE UNIT", "KICK"],
      doorcheck: ["🚪", "DOOR CHECK", "KNOCK", "CLEAR"],
      jumpscare: ["!", "SIGNAL BREACH", "UNKNOWN", "MOVE"],
      jumpscare2: ["!", "BACKUP FAILED", "AMBUSH", "MOVE"],
    };
    const pool = sets[effect] || sets.dispatch;
    const count = effect === "cash" ? 18 : ["emojis", "snack"].includes(effect) ? 14 : 10;
    for (let i = 0; i < count; i++) {
      const el = document.createElement("i");
      el.textContent = pool[i % pool.length];
      el.style.setProperty("--x", `${Math.random() * 100}%`);
      el.style.setProperty("--y", `${Math.random() * 100}%`);
      el.style.setProperty("--tx", `${(Math.random() - .5) * 700}px`);
      el.style.setProperty("--ty", `${-180 - Math.random() * 760}px`);
      el.style.setProperty("--rot", `${-160 + Math.random() * 320}deg`);
      el.style.setProperty("--delay", `${Math.random() * 1.5}s`);
      el.style.setProperty("--duration", `${2.7 + Math.random() * 2.2}s`);
      el.style.setProperty("--size", `${18 + Math.random() * 34}px`);
      el.style.setProperty("--depth", `${.65 + Math.random() * .9}`);
      chaos.appendChild(el);
    }
  };
  const floatEmojis = (effect) => {
    const layer = $(".emoji-layer");
    if (!layer) return;
    const sets = {
      emojis: ["🔥","😂","💯","⭐","🎮","🚨"],
      snack: ["🍕","🍔","🍟","🌭","🍩","🥤"],
      cash: ["💵","💸","🪙","💰"],
    };
    const set = sets[effect];
    if (!set) return;
    for (let i = 0; i < 12; i++) {
      const el = document.createElement("i");
      el.textContent = set[Math.floor(Math.random() * set.length)];
      el.style.setProperty("--x", `${4 + Math.random() * 92}%`);
      el.style.setProperty("--drift", `${-80 + Math.random() * 160}px`);
      el.style.setProperty("--delay", `${Math.random() * 1.2}s`);
      el.style.setProperty("--duration", `${3.2 + Math.random() * 2.1}s`);
      el.style.setProperty("--size", `${24 + Math.random() * 44}px`);
      layer.appendChild(el);
      setTimeout(() => el.remove(), 6500);
    }
  };
  const normalizeReward = (value) => String(value || "").toLowerCase();
  const chooseEffect = (reward) => {
    if (/\btts\b|text.?to.?speech/.test(reward)) return "tts";
    if (/emoji|emote|reaction/.test(reward)) return "emojis";
    if (/snack|food|eat|pizza/.test(reward)) return "snack";
    if (/cash|money|rain/.test(reward)) return "cash";
    if (/wanted|most wanted/.test(reward)) return "wanted";
    if (/lights|code 3|siren/.test(reward)) return "lights";
    if (/glitch|bodycam|signal/.test(reward)) return "glitch";
    if (/vip|gold card|chief/.test(reward)) return "vip";
    if (/ban.*action|action.*ban|challenge|restriction/.test(reward)) return "challenge";
    if (/megaphone|loud hailer|shout/.test(reward)) return "megaphone";
    if (/tase|taser|stun/.test(reward)) return "tase";
    if (/nightstick|baton|bonk/.test(reward)) return "nightstick";
    if (/bike|bicycle|dismount/.test(reward)) return "biker";
    if (/door|knock/.test(reward)) return "doorcheck";
    if (/backup.*jump|ambush|breach two/.test(reward)) return "jumpscare2";
    if (/jump.?scare|scare/.test(reward)) return "jumpscare";
    if (/kevin|roast|quip|voice/.test(reward)) return "tts";
    return "dispatch";
  };
  const aftermath = $(".reward-aftermath");
  let rewardClear;
  let aftermathClear;
  let aftermathClock;
  let rewardPlaying = false;
  let releaseRewardDirector = null;
  const rewardQueue = [];
  const seenRewardIds = new Set();
  let currentReward = null;
  const publishInteractionStatus = () => fetch("/api/trigger", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "interaction-status", data: {
      blackout: interactionBlackout,
      current: currentReward,
      queue: rewardQueue.map(({ reward, title, user, username, effect }) => ({ reward: reward || title, user: user || username, effect })),
      history: interactionHistory.slice(-12),
    } }),
  }).catch(() => {});
  const startAftermath = (effect) => {
    if (!aftermath) return;
    const symbols = {
      dispatch: ["DPD", "10-4", "●"],
      lights: ["🚨", "CODE 3", "●"],
      wanted: ["★", "BOLO", "WANTED"],
      glitch: ["REC", "▓▒░", "SIGNAL"],
      emojis: ["🔥", "😂", "💯", "⭐"],
      snack: ["🍕", "🍔", "🍟", "🥤"],
      cash: ["💵", "💸", "🪙", "$"],
      tts: ["VOICE", "▥", "●"],
      vip: ["VIP", "★", "ACCESS"],
      challenge: ["LOCKED", "⛔", "10-33"],
      megaphone: ["📣", "COMMS", "VOICE"],
      tase: ["⚡", "X26", "TASER"],
      nightstick: ["BONK", "BATON", "●"],
      biker: ["🚲", "DISMOUNT", "BIKE"],
      doorcheck: ["🚪", "KNOCK", "CLEAR"],
      jumpscare: ["!", "BREACH", "UNKNOWN"],
      jumpscare2: ["!", "AMBUSH", "BACKUP"],
    };
    const pool = symbols[effect] || symbols.dispatch;
    aftermath.replaceChildren();
    aftermath.dataset.effect = effect;
    // Four edge objects settle once; only two remain in motion for the minute.
    for (let i = 0; i < 6; i++) {
      const item = document.createElement("i");
      item.textContent = pool[i % pool.length];
      const stacking = i < 4;
      const leftSide = i % 2 === 0;
      item.dataset.motion = stacking ? "stack" : "float";
      item.style.setProperty("--x", stacking
        ? `${leftSide ? 1.5 + (i % 3) * 2.8 : 92 + (i % 3) * 2.2}%`
        : `${leftSide ? 1.5 + Math.random() * 13 : 85.5 + Math.random() * 13}%`);
      item.style.setProperty("--y", stacking ? `${88 - (i % 3) * 5.4}%` : `${10 + Math.random() * 68}%`);
      item.style.setProperty("--drift", `${leftSide ? 24 + Math.random() * 34 : -24 - Math.random() * 34}px`);
      item.style.setProperty("--rise", `${70 + Math.random() * 150}px`);
      item.style.setProperty("--delay", `${-Math.random() * 18}s`);
      item.style.setProperty("--duration", `${14 + Math.random() * 6}s`);
      item.style.setProperty("--size", `${stacking ? 23 + Math.random() * 8 : 18 + Math.random() * 17}px`);
      item.style.setProperty("--tilt", `${-8 + Math.random() * 16}deg`);
      aftermath.appendChild(item);
    }
    const timer = document.createElement("b");
    timer.className = "aftermath-timer";
    timer.innerHTML = `<small>${effect.toUpperCase()} EFFECT</small><span>60s</span>`;
    aftermath.appendChild(timer);
    aftermath.classList.add("active");
    aftermath.setAttribute("aria-hidden", "false");
    clearTimeout(aftermathClear);
    clearInterval(aftermathClock);
    const endsAt = Date.now() + 60000;
    aftermathClock = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      const copy = timer.querySelector("span");
      if (copy) copy.textContent = `${seconds}s`;
    }, 1000);
    aftermathClear = setTimeout(() => {
      clearInterval(aftermathClock);
      aftermath.classList.remove("active");
      aftermath.setAttribute("aria-hidden", "true");
      setTimeout(() => aftermath.replaceChildren(), 220);
    }, 60000);
  };
  const acknowledgeReward = (redemptionId) => {
    if (!redemptionId) return;
    fetch("/api/reward/ack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redemptionId, consumer: window.obsstudio ? "obs" : "browser" }),
    }).catch(() => {});
  };
  const playNextReward = () => {
    if (rewardPlaying || !rewardQueue.length) return;
    releaseRewardDirector = broadcastDirector.claim("reward", 90);
    if (!releaseRewardDirector) {
      setTimeout(playNextReward, 240);
      return;
    }
    const data = rewardQueue.shift();
    const reward = String(data.reward || data.title || "DISPATCH EFFECT");
    const user = String(data.user || data.username || "VIEWER");
    const effect = data.effect || chooseEffect(normalizeReward(reward));
    const message = String(data.message || data.user_input || "");
    const source = String(data.source || "");
    const visualReward = source !== "impound-counter";
    currentReward = { redemptionId: data.redemptionId || "", reward, user, effect, source, startedAt: Date.now() };
    publishInteractionStatus();
    const signatures = {
      dispatch: "DISPATCH RECEIVED",
      lights: "CODE 3 // RESPONDING",
      wanted: "FIVE-STAR HEAT",
      glitch: "BODYCAM JAMMED",
      emojis: "CHAT WENT WILD",
      snack: "SNACK ATTACK",
      cash: "MAKE IT RAIN",
      tts: "VOICE OVERRIDE",
      vip: "VIP ACCESS // PENDING",
      challenge: "ACTION RESTRICTION",
      megaphone: "LOUD HAILER ACTIVE",
      tase: "TASER DEPLOYED",
      nightstick: "BATON CHECK",
      biker: "RANDOM DISMOUNT",
      doorcheck: "DOOR CHECK",
      jumpscare: "SIGNAL BREACH",
      jumpscare2: "BACKUP FAILED // AMBUSH",
    };
    fx.dataset.effect = effect;
    $("#reward-signature").textContent = signatures[effect] || signatures.dispatch;
    $("#reward-title").textContent = reward.toUpperCase();
    $("#reward-user").textContent = source === "impound-counter" ? "VEHICLE PROCESSED // 5K FINE" : `${user.toUpperCase()} // REDEEMED`;
    fx.classList.remove("play");
    if (visualReward) {
      void fx.offsetWidth;
      fx.classList.add("play");
      fx.setAttribute("aria-hidden", "false");
    } else {
      fx.setAttribute("aria-hidden", "true");
    }
    rewardPlaying = true;
    clearTimeout(rewardClear);
    clearTimeout(activeRewardAudioTimer);
    const voiceEffect = effect === "tts" || effect === "megaphone";
    const speechLength = cleanSpeech(message).length;
    const displayMs = voiceEffect ? Math.min(12000, Math.max(6500, 2800 + speechLength * 52)) : 6500;
    fx.style.animationDuration = `${displayMs}ms`;
    const rewardCard = fx.querySelector(".reward-card");
    if (rewardCard) rewardCard.style.animationDuration = `${displayMs}ms`;
    let finished = false;
    const finishReward = (playedSuccessfully = true) => {
      if (finished) return;
      finished = true;
      if (playedSuccessfully && !data.realtime) acknowledgeReward(data.redemptionId);
      fx.classList.remove("play");
      fx.setAttribute("aria-hidden", "true");
      rewardPlaying = false;
      releaseRewardDirector?.();
      releaseRewardDirector = null;
      interactionHistory.push({ ...currentReward, endedAt: Date.now() });
      currentReward = null;
      publishInteractionStatus();
      setTimeout(playNextReward, 220);
    };
    if (voiceEffect) {
      speechStartTimer = setTimeout(async () => {
        const playedSuccessfully = await playLocalTts({ effect, reward, user, message, source });
        finishReward(playedSuccessfully);
        if (!playedSuccessfully && data.redemptionId && Number(data._attempts || 0) < 2) {
          setTimeout(() => playReward({ ...data, _attempts: Number(data._attempts || 0) + 1 }), 1800);
        }
      }, 60);
    } else {
      playRewardAudio(effect);
      rewardClear = setTimeout(finishReward, displayMs);
    }
    if (visualReward) {
      spawnChaos(effect);
      floatEmojis(effect);
      startAftermath(effect);
    }
  };
  const playReward = (data = {}) => {
    const id = String(data.redemptionId || "");
    // Live Kick redemptions belong exclusively to OBS. Browser previews still
    // receive local control tests, but cannot steal or acknowledge real rewards.
    if (id && !window.obsstudio) return;
    if (id && (seenRewardIds.has(id) || String(currentReward?.redemptionId || "") === id || rewardQueue.some((item) => String(item.redemptionId || "") === id))) return;
    if (id) seenRewardIds.add(id);
    rewardQueue.push(data);
    publishInteractionStatus();
    playNextReward();
  };
  const es = liveEvents;
  es.addEventListener("reward", (event) => playReward(JSON.parse(event.data)));
  window.addEventListener("arabwest:realtime-reward", (event) => playReward(event.detail || {}));
  const stopActiveReward = () => {
    clearTimeout(rewardClear);
    clearTimeout(activeRewardAudioTimer);
    stopSpeech();
    activeRewardAudio?.pause();
    if (activeRewardAudio) activeRewardAudio.currentTime = 0;
    activeRewardAudio = null;
    fx.classList.remove("play");
    fx.setAttribute("aria-hidden", "true");
    if (currentReward) interactionHistory.push({ ...currentReward, endedAt: Date.now(), skipped: true });
    currentReward = null;
    rewardPlaying = false;
    releaseRewardDirector?.();
    releaseRewardDirector = null;
    publishInteractionStatus();
    setTimeout(playNextReward, 80);
  };
  es.addEventListener("interaction-control", (event) => {
    const data = JSON.parse(event.data || "{}");
    if (data.action === "blackout") {
      interactionBlackout = Boolean(data.enabled);
      if (interactionBlackout && activeRewardAudio) {
        activeRewardAudio.pause();
        activeRewardAudio.currentTime = 0;
      }
      if (interactionBlackout) stopSpeech();
      publishInteractionStatus();
    }
    if (data.action === "skip") stopActiveReward();
    if (data.action === "clear") {
      rewardQueue.length = 0;
      publishInteractionStatus();
    }
  });
  es.addEventListener("interaction-status", (event) => {
    const data = JSON.parse(event.data || "{}");
    interactionBlackout = Boolean(data.blackout);
  });
}
if ($(".community-card")) {
  const card = $(".community-card");
  const messages = [
    {
      kind: "support",
      label: "STREAM SUPPORT // DIRECT IMPACT",
      title: "FUEL THE NEXT SHIFT",
      copy: "Your support helps cover internet, electricity, and the bills that keep ITSSIVAAS live, improving, and streaming longer.",
    },
    {
      kind: "follow",
      label: "COMMUNITY DISPATCH // NO COST",
      title: "ENJOYING THE PATROL?",
      copy: "Drop a follow so you can find your way back to the next shift.",
    },
    {
      kind: "support",
      label: "STREAM SUPPORT // TRANSPARENCY",
      title: "KEEPING THE LIGHTS ON",
      copy: "Every contribution helps pay the real costs behind the stream and goes back into stronger quality, longer sessions, and better shows.",
    },
  ];
  let messageIndex = 0;
  let supportIndex = 0;
  const showCommunity = (forcedKind) => {
    let selected;
    if (forcedKind === "support") {
      const supportMessages = messages.filter((item) => item.kind === "support");
      selected = supportMessages[supportIndex++ % supportMessages.length];
    } else {
      selected = forcedKind ? messages.find((item) => item.kind === forcedKind) || messages[0] : messages[messageIndex++ % messages.length];
    }
    broadcastDirector.enqueue("reminder", 10, async () => {
      card.dataset.kind = selected.kind;
      $("#community-label").textContent = selected.label;
      $("#community-title").textContent = selected.title;
      $("#community-copy").textContent = selected.copy;
      $(".community-impact")?.setAttribute("aria-hidden", selected.kind === "support" ? "false" : "true");
      card.classList.remove("show");
      void card.offsetWidth;
      card.classList.add("show");
      card.setAttribute("aria-hidden", "false");
      await new Promise((resolve) => setTimeout(resolve, 9000));
      card.classList.remove("show");
      card.setAttribute("aria-hidden", "true");
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
  };
  const es = liveEvents;
  es.addEventListener("community", (event) => showCommunity(JSON.parse(event.data).kind));
  setTimeout(() => {
    showCommunity("support");
    setInterval(() => showCommunity("support"), 5 * 60 * 1000);
  }, 3 * 60 * 1000);
  setTimeout(() => {
    showCommunity("follow");
    setInterval(() => showCommunity("follow"), 20 * 60 * 1000);
  }, 5.5 * 60 * 1000);
}
if ($(".now-playing")) {
  const card = $(".now-playing");
  const showTrack = (track = {}) => {
    broadcastDirector.enqueue("music", 20, async () => {
      $("#now-title").textContent = String(track.title || "UNKNOWN TRACK").toUpperCase();
      $("#now-artist").textContent = String(track.artist || "SPOTIFY").toUpperCase();
      $("#now-cover").src = track.cover || "";
      card.href = track.url || "https://open.spotify.com";
      card.classList.remove("show");
      void card.offsetWidth;
      card.classList.add("show");
      card.setAttribute("aria-hidden", "false");
      await new Promise((resolve) => setTimeout(resolve, 5000));
      card.classList.remove("show");
      card.setAttribute("aria-hidden", "true");
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
  };
  const es = liveEvents;
  es.addEventListener("spotify", (event) => showTrack(JSON.parse(event.data)));
}
if ($(".song-queue")) {
  const card = $(".song-queue");
  const list = $("#song-queue-list");
  let hideQueue;
  const renderQueue = (data = {}) => {
    const queue = Array.isArray(data.queue) ? data.queue : [];
    if (!queue.length && !data.notice) return;
    list.replaceChildren();
    $(".now-playing")?.classList.remove("show");
    $(".now-playing")?.setAttribute("aria-hidden", "true");
    for (const [index, track] of queue.slice(0, 2).entries()) {
      const row = document.createElement("li");
      const position = document.createElement("i");
      const copy = document.createElement("span");
      const title = document.createElement("b");
      const meta = document.createElement("small");
      position.textContent = String(index + 1).padStart(2, "0");
      title.textContent = String(track.title || "UNKNOWN TRACK").toUpperCase();
      meta.textContent = `${String(track.artist || "SPOTIFY").toUpperCase()} // REQUESTED BY ${String(track.requester || "VIEWER").toUpperCase()}`;
      copy.append(title, meta);
      row.append(position, copy);
      list.append(row);
    }
    $("#song-queue-count").textContent = `${queue.length} TRACK${queue.length === 1 ? "" : "S"}`;
    $("#song-queue-notice").textContent = data.notice || (queue.length > 2 ? `+ ${queue.length - 2} MORE QUEUED` : "!SONGREQUEST SONG OR ARTIST");
    card.classList.remove("show");
    void card.offsetWidth;
    card.classList.add("show");
    card.setAttribute("aria-hidden", "false");
    clearTimeout(hideQueue);
    hideQueue = setTimeout(() => {
      card.classList.remove("show");
      card.setAttribute("aria-hidden", "true");
    }, 8000);
  };
  liveEvents.addEventListener("songqueue", (event) => renderQueue(JSON.parse(event.data)));
}
if ($(".milestone-card")) {
  const card = $(".milestone-card");
  liveEvents.addEventListener("milestone", (event) => {
    const data = JSON.parse(event.data || "{}");
    broadcastDirector.enqueue("milestone", 72, async () => {
      card.dataset.kind = String(data.kind || "shift");
      $("#milestone-label").textContent = data.kind === "impound" ? "IMPOUND MILESTONE" : "SHIFT MILESTONE";
      $("#milestone-title").textContent = String(data.title || "PATROL RECORD").toUpperCase();
      $("#milestone-value").textContent = String(data.value ?? "");
      $("#milestone-copy").textContent = String(data.copy || "DAVIS NIGHT SHIFT // VERIFIED").toUpperCase();
      card.classList.remove("show");
      void card.offsetWidth;
      card.classList.add("show");
      card.setAttribute("aria-hidden", "false");
      await new Promise((resolve) => setTimeout(resolve, 4400));
      card.classList.remove("show");
      card.setAttribute("aria-hidden", "true");
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
  });
}
if ($("[data-live-chat]")) {
  const panel = $("[data-live-chat]");
  const stack = $(".radio-stack");
  const pusherUrl = "wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false";
  const rewardChannel = "chatroom_15095628";
  let socket;
  let reconnectTimer;
  let chatActive = sourceActive;
  const parse = (value) => {
    try {
      const parsed = typeof value === "string" ? JSON.parse(value) : value;
      return typeof parsed === "string" ? JSON.parse(parsed) : parsed;
    } catch { return {}; }
  };
  const normalizeBadges = (sender) => {
    const raw = sender.identity?.badges || sender.badges || [];
    return (Array.isArray(raw) ? raw : Object.values(raw)).map((badge) => ({
      type: String(badge?.type || badge?.slug || badge?.name || badge || "").toLowerCase(),
      text: String(badge?.text || badge?.label || badge?.count || ""),
    })).filter((badge) => badge.type);
  };
  const chatRank = (badges) => {
    const has = (pattern) => badges.find((badge) => pattern.test(badge.type));
    if (has(/broadcaster|owner/)) return ["COMMAND", "command"];
    if (has(/moderator|mod/)) return ["OFFICER", "mod"];
    if (has(/verified/)) return ["VERIFIED", "verified"];
    if (has(/vip|og|founder/)) return ["VIP UNIT", "vip"];
    const sub = has(/subscriber|sub/);
    if (sub) return [`UNIT ${sub.text || "I"}`, "sub"];
    return ["CIVILIAN", "viewer"];
  };
  const appendChatContent = (target, value) => {
    const content = String(value || "");
    const emotePattern = /\[emote:(\d+):([^\]]+)\]/gi;
    let cursor = 0;
    for (const match of content.matchAll(emotePattern)) {
      if (match.index > cursor) target.append(document.createTextNode(content.slice(cursor, match.index)));
      const image = document.createElement("img");
      image.className = "chat-emote";
      image.src = `https://files.kick.com/emotes/${match[1]}/fullsize`;
      image.alt = match[2];
      image.title = match[2];
      image.loading = "eager";
      image.addEventListener("error", () => image.replaceWith(document.createTextNode(`:${match[2]}:`)), { once: true });
      target.append(image);
      cursor = match.index + match[0].length;
    }
    if (cursor < content.length) target.append(document.createTextNode(content.slice(cursor)));
  };
  const pushMessage = (payload) => {
    const message = payload.message || payload;
    const sender = message.sender || payload.sender || {};
    const content = message.content || payload.content;
    if (!content || !sender.username) return;
    const persistentChat = document.body.classList.contains("just-chatting-view");
    const previousRows = persistentChat
      ? new Map([...stack.children].map((item) => [item, item.getBoundingClientRect().top]))
      : null;
    const row = document.createElement("div");
    row.className = "radio-message";
    const color = sender.identity?.color;
    if (/^#[0-9a-f]{6}$/i.test(color || "")) row.style.setProperty("--sender", color);
    const badges = normalizeBadges(sender);
    const [rank, rankType] = chatRank(badges);
    row.dataset.rank = rankType;
    const meta = document.createElement("small");
    meta.className = "radio-meta";
    const role = document.createElement("i");
    role.className = "radio-rank";
    role.textContent = rank;
    const user = document.createElement("b");
    user.textContent = sender.username;
    meta.append(role, user);
    const copy = document.createElement("span");
    appendChatContent(copy, content);
    row.append(meta, copy);
    stack.appendChild(row);
    requestAnimationFrame(() => {
      row.classList.add("is-visible");
      if (previousRows) {
        for (const [item, previousTop] of previousRows) {
          const delta = previousTop - item.getBoundingClientRect().top;
          if (Math.abs(delta) > 1) item.animate(
            [{ transform: `translate3d(0,${delta}px,0)` }, { transform: "translate3d(0,0,0)" }],
            { duration: 760, easing: "cubic-bezier(.23,1,.32,1)" },
          );
        }
      }
    });
    panel.classList.remove("signal-hit");
    requestAnimationFrame(() => panel.classList.add("signal-hit"));
    while (stack.children.length > (persistentChat ? 7 : 3)) stack.firstElementChild.remove();
    setTimeout(() => {
      row.classList.remove("is-visible");
      row.classList.add("is-leaving");
      setTimeout(() => row.remove(), persistentChat ? 1200 : 200);
    }, persistentChat ? 90000 : 11800);
  };
  liveEvents.addEventListener("chat", (event) => {
    try {
      pushMessage(JSON.parse(event.data));
      panel.dataset.state = "live";
    } catch {}
  });
  const cacheRewardIdentity = (payload = {}) => {
    const redemption = payload.redemption || payload.data?.redemption || payload.data || payload;
    const redeemer = redemption.redeemer || redemption.user || payload.redeemer || payload.user || {};
    const reward = redemption.reward || payload.reward || {};
    const id = String(redemption.id || redemption.redemption_id || payload.id || payload.redemption_id || "").trim();
    const userId = String(redeemer.user_id || redeemer.id || redemption.user_id || "").trim();
    const username = String(redeemer.username || redeemer.name || redeemer.display_name || payload.username || "").trim();
    if (username) {
      fetch("/api/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "reward-identity", data: { id, userId, username } }),
      }).catch(() => {});
    }
    const rewardTitle = String(reward.title || reward.name || redemption.reward_title || payload.reward_title || "CHANNEL REWARD");
    window.dispatchEvent(new CustomEvent("arabwest:realtime-reward", { detail: {
      redemptionId: id,
      realtime: true,
      reward: rewardTitle,
      effect: /\btts\b|text.?to.?speech/i.test(rewardTitle) ? "tts" : undefined,
      user: username || "VIEWER",
      message: String(redemption.user_input || redemption.message || redemption.input || payload.user_input || payload.message || ""),
      source: "kick-realtime",
    } }));
  };
  const connect = () => {
    if (!chatActive || socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING) return;
    panel.dataset.state = "connecting";
    socket = new WebSocket(pusherUrl);
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ event: "pusher:subscribe", data: { auth: "", channel: rewardChannel } }));
    });
    socket.addEventListener("message", (event) => {
      const frame = parse(event.data);
      if (frame.event === "pusher:ping") return socket.send(JSON.stringify({ event: "pusher:pong", data: {} }));
      if (frame.event === "pusher_internal:subscription_succeeded") panel.dataset.state = "live";
      if (/RewardRedeemedEvent/i.test(frame.event || "")) cacheRewardIdentity(parse(frame.data));
    });
    socket.addEventListener("close", () => {
      socket = null;
      clearTimeout(reconnectTimer);
      if (chatActive) reconnectTimer = setTimeout(connect, 2500);
    });
    socket.addEventListener("error", () => socket.close());
  };
  connect();
  window.addEventListener("arabwest:source-active", (event) => {
    chatActive = Boolean(event.detail?.active);
    clearTimeout(reconnectTimer);
    if (!chatActive) {
      if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    } else connect();
  });

}
if ($(".chat-widget")) {
  const es = liveEvents;
  es.addEventListener("chat", (event) => {
    const data = JSON.parse(event.data);
    $("#widget-user").textContent = data.user || "VIEWER";
    $("#widget-message").textContent = data.message || "";
  });
}
if ($(".goals-widget")) {
  const paint = (state) => {
    const follower = Math.min(
      100,
      (state.followers / state.followerTarget) * 100,
    );
    const support = Math.min(
      100,
      (state.donations / state.donationTarget) * 100,
    );
    $("#followers-copy").textContent =
      `${state.followers} / ${state.followerTarget}`;
    $("#support-copy").textContent =
      `${state.donations} / ${state.donationTarget}`;
    $("#followers-fill").style.width = `${follower}%`;
    $("#support-fill").style.width = `${support}%`;
  };
  const es = liveEvents;
  es.addEventListener("state", (event) => paint(JSON.parse(event.data)));
}
if ($(".stinger")) {
  const play = () => {
    const el = $(".stinger");
    el.classList.remove("play");
    void el.offsetWidth;
    el.classList.add("play");
  };
  play();
  setInterval(play, 5000);
}

if ($(".gameplay-view")) {
  const revealOps = (selector, duration = 4200) => {
    const el = $(selector); if (!el) return;
    el.setAttribute("aria-hidden", "false"); el.classList.add("is-visible");
    clearTimeout(el._opsTimer); el._opsTimer = setTimeout(() => { el.classList.remove("is-visible"); el.setAttribute("aria-hidden", "true"); }, duration);
  };
  liveEvents.addEventListener("radio-caption", e => { const d=JSON.parse(e.data); $("#ops-caption-label").textContent=d.label; $("#ops-caption-message").textContent=d.message; revealOps(".radio-caption",3400); });
  liveEvents.addEventListener("location-slate", e => { const d=JSON.parse(e.data); $("#ops-location-district").textContent=d.district; $("#ops-location-street").textContent=d.street; $("#ops-location-time").textContent=d.time; revealOps(".location-slate",4200); });
  liveEvents.addEventListener("poll-state", e => { const d=JSON.parse(e.data); if(!d?.active)return; $("#ops-poll-kind").textContent=d.kind==='prediction'?'CASE PREDICTION':'DISPATCH POLL'; $("#ops-poll-question").textContent=d.question; $("#ops-poll-options").textContent=d.options.map(o=>`${o.id} ${o.label} [${o.votes}]`).join(' // '); revealOps(".dispatch-poll",5200); });
  liveEvents.addEventListener("poll-result", e => { const d=JSON.parse(e.data); $("#ops-poll-kind").textContent='DISPATCH RESULT'; $("#ops-poll-question").textContent=d.result; $("#ops-poll-options").textContent=d.options.map(o=>`${o.label} ${o.votes}`).join(' // '); revealOps(".dispatch-poll",5200); });
  liveEvents.addEventListener("scene-director", e => { const d=JSON.parse(e.data); document.body.dataset.scene=d.mode||'idle'; const label=$("#patrol-state-label"); if(label)label.textContent=`${d.label}${d.detail?` // ${d.detail}`:''}`; });
  liveEvents.addEventListener("end-watch-report", e => { const d=JSON.parse(e.data); $("#watch-report-stats").textContent=`ALPHA ${d.alpha} // BRAVO ${d.bravo} // IMPOUNDS ${d.impounds} // MARKERS ${d.markers}`; $("#watch-report-mode").textContent=d.outroMode.replaceAll('-',' ').toUpperCase(); revealOps(".watch-report",8500); });
}
