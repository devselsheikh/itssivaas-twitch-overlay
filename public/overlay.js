const $ = id => document.getElementById(id);
const queue = [];
let busy = false;

function updateState(data) {
  const f = Number(data.followers ?? 0), ft = Number(data.followerTarget ?? 1);
  const d = Number(data.donations ?? 0), dt = Number(data.donationTarget ?? 1);
  $("followersText").textContent = `${f} / ${ft}`;
  $("donationsText").textContent = `${d} / ${dt}`;
  $("followersBar").style.width = `${Math.min(100, f / ft * 100)}%`;
  $("donationsBar").style.width = `${Math.min(100, d / dt * 100)}%`;
}

function show(type, data) {
  queue.push({ type, data });
  if (!busy) next();
}

function next() {
  const item = queue.shift();
  if (!item) return busy = false;
  busy = true;
  const el = item.type === "chat" ? $("chat") : $("dispatch");
  if (item.type === "chat") {
    $("chatUser").textContent = item.data.user || "Viewer";
    $("chatMessage").textContent = item.data.message || "Locked in for tonight's patrol.";
  } else {
    $("dispatchTitle").textContent = item.data.title || "NEW SUPPORTER";
    $("dispatchMessage").textContent = item.data.message || "Welcome to the patrol.";
  }
  if (item.type === "raid") $("emergency").classList.add("show");
  el.classList.add("show");
  setTimeout(() => {
    el.classList.remove("show");
    $("emergency").classList.remove("show");
    setTimeout(next, 500);
  }, 5500);
}

const events = new EventSource("/events");
events.addEventListener("state", e => updateState(JSON.parse(e.data)));
for (const type of ["alert", "chat", "raid"]) events.addEventListener(type, e => show(type, JSON.parse(e.data)));
setInterval(() => $("clock").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), 1000);
