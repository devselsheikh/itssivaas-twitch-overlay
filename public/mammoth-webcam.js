const source = new EventSource("/events");
const ribbon = document.querySelector(".support-rotation");
const labels = {
  follow: ["FOLLOWER", "UNIT JOINED"], sub: ["SUBSCRIBER", "HERD MEMBER"],
  gift: ["GIFTED SUBS", "COMMUNITY DROP"], raid: ["RAID", "UNIT ARRIVAL"], support: ["BITS", "SUPPORT RECEIVED"],
};
let items = [];
let index = -1;
let timer;
const ago = (at) => {
  const seconds = Math.max(0, Math.round((Date.now() - Number(at || Date.now())) / 1000));
  return seconds < 60 ? "NOW" : `${Math.floor(seconds / 60)}M`;
};
const show = (item) => {
  if (!item) return;
  ribbon.classList.add("is-changing");
  setTimeout(() => {
    const [kind, code] = labels[item.type] || [String(item.type || "ACTIVITY").toUpperCase(), "TWITCH EVENT"];
    document.querySelector("#support-kind").textContent = kind;
    document.querySelector("#support-code").textContent = code;
    document.querySelector("#support-name").textContent = item.name || "COMMUNITY";
    document.querySelector("#support-detail").textContent = item.detail || "TWITCH SIGNAL VERIFIED";
    document.querySelector("#support-time").textContent = ago(item.at);
    ribbon.classList.remove("is-changing");
  }, 180);
};
const rotate = () => {
  clearTimeout(timer);
  if (items.length) { index = (index + 1) % items.length; show(items[index]); }
  timer = setTimeout(rotate, 8000);
};
source.addEventListener("supporters", ({ data }) => {
  const supporters = JSON.parse(data || "{}");
  items = ["follow", "sub", "gift", "raid", "support"].map((type) => supporters[type]).filter(Boolean);
  index = -1;
  rotate();
});
