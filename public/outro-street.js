const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const chapters = Array.from({ length: 12 }, () => ["END OF WATCH", ""]);
const outroCopy = {
  successful: [["SHIFT COMPLETE", "DAVIS SECURED"], ["GOOD WORK", "END OF WATCH"]],
  chaotic: [["WHAT A NIGHT", "REPORTS PENDING"], ["END OF WATCH", "DAVIS SURVIVED"]],
  community: [["UNIT STRONG", "COMMUNITY ON COMMS"], ["THANK YOU", "END OF WATCH"]],
  major: [["MAJOR SCENE CLOSED", "EVIDENCE LOGGED"], ["END OF WATCH", "CASE CONTINUES"]],
  quiet: [["END OF WATCH", "PATROL COMPLETE"], ["OFF DUTY", "UNTIL NEXT SHIFT"]],
};
fetch("/api/features").then(r => r.json()).then(data => {
  const mode = data.outroMode || "quiet"; document.body.dataset.outroMode = mode;
  const copy = outroCopy[mode] || outroCopy.quiet;
  chapters.forEach((_, i) => { chapters[i] = copy[i % copy.length]; });
}).catch(() => {});

const audio = $("#outro-audio");
audio.volume = 0.55;
let sourceActive = true;
let lastAudioTime = -1;
let stalledChecks = 0;

async function startAudio() {
  if (!sourceActive) return;
  try {
    if (audio.error || audio.readyState === 0) audio.load();
    await audio.play();
    document.documentElement.dataset.audioState = "playing";
  } catch {
    document.documentElement.dataset.audioState = "blocked";
  }
}

function recoverAudio() {
  if (!sourceActive) return;
  const resumeAt = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  audio.load();
  audio.addEventListener("loadedmetadata", () => {
    if (audio.duration && resumeAt < audio.duration) audio.currentTime = resumeAt;
    startAudio();
  }, { once: true });
}

function setSourceActive(event) {
  sourceActive = event.detail?.active ?? event.detail?.visible ?? true;
  if (sourceActive) {
    stalledChecks = 0;
    lastAudioTime = -1;
    startAudio();
  } else {
    audio.pause();
  }
}

audio.addEventListener("ended", () => { audio.currentTime = 0; startAudio(); });
audio.addEventListener("canplay", startAudio, { once: true });
audio.addEventListener("error", () => { if (sourceActive) setTimeout(recoverAudio, 750); });
document.addEventListener("pointerdown", startAudio);
document.addEventListener("keydown", startAudio);
window.addEventListener("obsSourceActiveChanged", setSourceActive);
window.addEventListener("obsSourceVisibleChanged", setSourceActive);
window.addEventListener("arabwest:source-active", setSourceActive);
document.addEventListener("visibilitychange", () => setSourceActive({ detail: { active: !document.hidden } }));
startAudio();

setInterval(() => {
  if (!sourceActive) return;
  if (audio.paused || audio.ended) { startAudio(); return; }
  const now = audio.currentTime;
  stalledChecks = Math.abs(now - lastAudioTime) < 0.05 ? stalledChecks + 1 : 0;
  lastAudioTime = now;
  if (stalledChecks >= 2) { stalledChecks = 0; recoverAudio(); }
}, 3000);

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});
setInterval(() => {
  if (sourceActive) $("#local-time").textContent = clock.format(new Date());
}, 1000);
$("#local-time").textContent = clock.format(new Date());

const scenes = $$(".scene");
let current = 0;
let swapTimer;
let outgoingTimer;

function switchScene(next) {
  if (!sourceActive || next === current) return;
  const previous = current;
  current = next;
  clearTimeout(swapTimer);
  clearTimeout(outgoingTimer);
  const commit = () => {
    scenes.forEach((scene) => scene.classList.remove("active", "outgoing"));
    scenes[next].classList.add("active");
  };
  const burn = window.ArabwestBurnDissolve;
  if (burn) burn.play(scenes[previous], scenes[next], { duration: 760, onCommit: commit }).catch(commit);
  else commit();
  const [title, sub] = chapters[next];
  $("#chapter-title").textContent = title;
  $("#chapter-sub").textContent = sub;
  $("#chapter-number").textContent = String(next + 1).padStart(2, "0");
  $(".progress").style.width = `${((next + 1) / scenes.length) * 100}%`;
}

setInterval(() => switchScene((current + 1) % scenes.length), 10000);
