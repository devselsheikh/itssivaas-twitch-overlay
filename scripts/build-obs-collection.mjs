import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const sourceCollection = "C:/Users/Shehab/AppData/Roaming/obs-studio/basic/scenes/Untitled.json";
const outputCollection = "C:/Users/Shehab/AppData/Roaming/obs-studio/basic/scenes/ARABWEST_PRODUCTION.json";
const original = JSON.parse(await readFile(sourceCollection, "utf8"));
const capture = structuredClone(original.sources.find((source) => source.name === "GAME"));
const camera = structuredClone(original.sources.find((source) => source.name === "Video Capture Device"));
if (!capture || !camera) throw new Error("Existing GAME or webcam source was not found.");

const common = (name, id, settings, audio = false) => ({
  prev_ver: 537001985,
  name,
  uuid: randomUUID(),
  id,
  versioned_id: id,
  settings,
  mixers: audio ? 255 : 0,
  sync: 0,
  flags: 0,
  volume: 1,
  balance: 0.5,
  enabled: true,
  muted: false,
  "push-to-mute": false,
  "push-to-mute-delay": 0,
  "push-to-talk": false,
  "push-to-talk-delay": 0,
  hotkeys: id === "browser_source" ? { "ObsBrowser.Refresh": [], "libobs.mute": [], "libobs.unmute": [] } : {},
  deinterlace_mode: 0,
  deinterlace_field_order: 0,
  monitoring_type: 0,
  private_settings: {},
});

const browser = (name, path, audio = false, restart = false) => common(name, "browser_source", {
  url: `http://127.0.0.1:8099/${path}`,
  width: 1920,
  height: 1080,
  fps: 60,
  shutdown: false,
  restart_when_active: restart,
  reroute_audio: audio,
}, audio);

const sources = {
  starting: browser("AW // Starting Soon", "starting-street.html", true, true),
  gameplay: browser("AW // Gameplay Overlay", "gameplay.html"),
  chatting: browser("AW // Just Chatting Overlay", "just-chatting.html"),
  brb: browser("AW // BRB", "brb.html"),
  ending: browser("AW // Ending", "ending.html"),
  offline: browser("AW // Offline", "offline.html"),
  alerts: browser("AW // Alerts", "alerts.html", true),
};

const item = (source, id, options = {}) => ({
  name: source.name,
  source_uuid: source.uuid,
  visible: true,
  locked: options.locked ?? true,
  rot: 0,
  scale_ref: { x: 1920, y: 1080 },
  align: 5,
  bounds_type: options.bounds ? 2 : 0,
  bounds_align: 0,
  bounds_crop: false,
  crop_left: 0,
  crop_top: 0,
  crop_right: 0,
  crop_bottom: 0,
  id,
  group_item_backup: false,
  pos: options.pos ?? { x: 0, y: 0 },
  pos_rel: { x: -1.7777778, y: -1 },
  scale: options.bounds ? { x: 1, y: 1 } : (options.scale ?? { x: 1, y: 1 }),
  scale_rel: options.bounds ? { x: 1, y: 1 } : (options.scale ?? { x: 1, y: 1 }),
  bounds: options.bounds ?? { x: 0, y: 0 },
  bounds_rel: options.bounds ?? { x: 0, y: 0 },
  scale_filter: "lanczos",
  blend_method: "default",
  blend_type: "normal",
  show_transition: { duration: 250 },
  hide_transition: { duration: 250 },
  private_settings: {},
});

const scene = (name, items) => common(name, "scene", {
  id_counter: items.length,
  custom_size: false,
  items,
});

const sceneSources = [
  scene("01 // STARTING SOON", [item(sources.starting, 1)]),
  scene("02 // GAMEPLAY", [
    item(capture, 1),
    item(camera, 2, { pos: { x: 40, y: 750 }, bounds: { x: 500, y: 292 } }),
    item(sources.gameplay, 3),
    item(sources.alerts, 4),
  ]),
  scene("03 // JUST CHATTING", [
    item(camera, 1, { pos: { x: 55, y: 130 }, bounds: { x: 1110, y: 780 } }),
    item(sources.chatting, 2),
    item(sources.alerts, 3),
  ]),
  scene("04 // BRB", [item(sources.brb, 1), item(sources.alerts, 2)]),
  scene("05 // ENDING", [item(sources.ending, 1)]),
  scene("06 // OFFLINE", [item(sources.offline, 1)]),
];

const collection = {
  name: "ARABWEST_PRODUCTION",
  DesktopAudioDevice1: structuredClone(original.DesktopAudioDevice1),
  AuxAudioDevice1: structuredClone(original.AuxAudioDevice1),
  sources: [capture, camera, ...Object.values(sources), ...sceneSources],
  groups: [],
  scene_order: sceneSources.map(({ name }) => ({ name })),
  current_scene: sceneSources[0].name,
  current_program_scene: sceneSources[0].name,
  canvases: [],
  current_transition: "Fade",
  transition_duration: 350,
  transitions: [],
  quick_transitions: [
    { name: "Cut", duration: 0, hotkeys: [], id: 1, fade_to_black: false },
    { name: "Fade", duration: 350, hotkeys: [], id: 2, fade_to_black: false },
  ],
  saved_projectors: [],
  preview_locked: true,
  scaling_enabled: false,
  scaling_level: -13,
  scaling_off_x: 0,
  scaling_off_y: 0,
  "virtual-camera": { type2: 3 },
  modules: original.modules ?? {},
  version: 2,
};

await writeFile(outputCollection, `${JSON.stringify(collection, null, 2)}\n`, { flag: "w" });
console.log(outputCollection);
