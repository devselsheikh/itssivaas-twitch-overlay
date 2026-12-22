import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const clean = (value, limit = 160) => String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
const key = (value) => clean(value, 48).toLowerCase();
const blankState = () => ({
  poll: null, pollHistory: [], reputation: {}, replayMarkers: [],
  scene: { mode: "idle", label: "IDLE PATROL", detail: "DAVIS NIGHT SHIFT", at: Date.now() },
  location: null, captions: [], report: null, outroMode: "quiet", startedAt: Date.now(),
});

export async function createFeatureDirector({ persistPath, broadcast, getCoreState, getHealth }) {
  let state = blankState();
  let pollTimer;
  const save = async () => {
    await mkdir(dirname(persistPath), { recursive: true });
    await writeFile(persistPath, JSON.stringify(state, null, 2));
  };
  try { state = { ...blankState(), ...JSON.parse(await readFile(persistPath, "utf8")) }; } catch {}
  const emit = (type, data) => broadcast?.(type, data);
  const snapshot = () => structuredClone(state);
  const schedulePoll = () => {
    clearTimeout(pollTimer);
    if (!state.poll?.active) return;
    const remaining = state.poll.closesAt - Date.now();
    if (remaining <= 0) closePoll();
    else pollTimer = setTimeout(closePoll, remaining).unref();
  };
  const pollPublic = () => state.poll ? { ...state.poll, voters: undefined } : null;
  const createPoll = async ({ question, options, durationSeconds = 60, kind = "poll" }) => {
    if (state.poll?.active) throw new Error("Close the current dispatch poll first");
    const choices = [...new Set((options || []).map(x => clean(x, 48)).filter(Boolean))].slice(0, 4);
    if (!clean(question) || choices.length < 2) throw new Error("A question and at least two choices are required");
    const seconds = Math.max(20, Math.min(600, Number(durationSeconds) || 60));
    state.poll = { id: `case-${Date.now()}`, kind: kind === "prediction" ? "prediction" : "poll", question: clean(question), options: choices.map((label, i) => ({ id: i + 1, label, votes: 0 })), voters: {}, active: true, createdAt: Date.now(), closesAt: Date.now() + seconds * 1000 };
    await save(); schedulePoll(); emit("poll-state", pollPublic()); return pollPublic();
  };
  const vote = async ({ username, choice }) => {
    if (!state.poll?.active) throw new Error("No dispatch poll is active");
    const who = key(username); if (!who) throw new Error("Viewer name missing");
    const selected = state.poll.options.find(o => o.id === Number(choice) || key(o.label) === key(choice));
    if (!selected) throw new Error("Use !vote followed by a choice number");
    const previous = state.poll.voters[who];
    if (previous === selected.id) return { poll: pollPublic(), changed: false };
    if (previous) state.poll.options.find(o => o.id === previous).votes--;
    selected.votes++; state.poll.voters[who] = selected.id;
    await addReputation(username, 2, "dispatch vote", false); await save(); emit("poll-state", pollPublic());
    return { poll: pollPublic(), changed: true, selected: selected.label };
  };
  async function closePoll({ outcome } = {}) {
    if (!state.poll?.active) return pollPublic();
    clearTimeout(pollTimer); state.poll.active = false; state.poll.closedAt = Date.now();
    const winner = outcome ? state.poll.options.find(o => o.id === Number(outcome) || key(o.label) === key(outcome)) : [...state.poll.options].sort((a,b) => b.votes-a.votes)[0];
    state.poll.result = winner?.label || "NO RESULT";
    state.pollHistory.unshift({ ...state.poll, voters: undefined }); state.pollHistory = state.pollHistory.slice(0, 20);
    await save(); emit("poll-result", pollPublic()); return pollPublic();
  }
  const cancelPoll = async () => { if (state.poll) { state.poll.active = false; state.poll.cancelled = true; } clearTimeout(pollTimer); await save(); emit("poll-state", pollPublic()); };
  async function addReputation(username, points = 1, reason = "patrol activity", persist = true) {
    const id = key(username); if (!id) return null;
    const current = state.reputation[id] || { username: clean(username, 48), points: 0, actions: 0 };
    current.username = clean(username, 48); current.points = Math.max(0, current.points + Number(points || 0)); current.actions++; current.lastReason = clean(reason, 80); current.updatedAt = Date.now(); state.reputation[id] = current;
    if (persist) await save(); emit("reputation", { profile: current, leaderboard: leaderboard() }); return current;
  }
  const leaderboard = () => Object.values(state.reputation).sort((a,b) => b.points-a.points).slice(0, 10);
  const profile = username => state.reputation[key(username)] || { username: clean(username, 48), points: 0, actions: 0 };
  const addMarker = async ({ category = "moment", note = "" }) => { const marker = { id: `marker-${Date.now()}`, category: clean(category, 24), note: clean(note, 120), at: Date.now() }; state.replayMarkers.unshift(marker); state.replayMarkers = state.replayMarkers.slice(0, 50); await save(); emit("replay-markers", state.replayMarkers); return marker; };
  const setScene = async ({ mode = "idle", label, detail }) => { state.scene = { mode: clean(mode, 24), label: clean(label || mode, 44).toUpperCase(), detail: clean(detail, 80).toUpperCase(), at: Date.now() }; await save(); emit("scene-director", state.scene); return state.scene; };
  const showCaption = async ({ label = "DPD RADIO", message, tone = "neutral" }) => { const caption = { label: clean(label, 30), message: clean(message, 180), tone: clean(tone, 16), at: Date.now() }; if (!caption.message) throw new Error("Caption text is required"); state.captions.unshift(caption); state.captions = state.captions.slice(0, 20); await save(); emit("radio-caption", caption); return caption; };
  const showLocation = async ({ district = "DAVIS", street, time }) => { const location = { district: clean(district, 36).toUpperCase(), street: clean(street, 60).toUpperCase(), time: clean(time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), 20), at: Date.now() }; state.location = location; await save(); emit("location-slate", location); return location; };
  const generateReport = async () => {
    const core = getCoreState(); const durationMs = Date.now() - (core.shiftScore?.startedAt || state.startedAt);
    const report = { generatedAt: Date.now(), durationMs, alpha: core.shiftScore?.alpha || 0, bravo: core.shiftScore?.bravo || 0, impounds: core.impounds?.count || 0, support: Object.keys(core.supporters || {}).length, markers: state.replayMarkers.length, topPatrol: leaderboard().slice(0, 3) };
    report.outroMode = report.support >= 4 ? "community" : report.alpha + report.impounds % 10 >= 8 ? "successful" : report.bravo >= 5 ? "chaotic" : report.markers >= 4 ? "major" : "quiet";
    state.report = report; state.outroMode = report.outroMode; await save(); emit("end-watch-report", report); emit("outro-mode", { mode: report.outroMode }); return report;
  };
  const health = () => ({ ...getHealth(), updatedAt: Date.now() });
  schedulePoll();
  return { snapshot, pollPublic, createPoll, vote, closePoll, cancelPoll, addReputation, leaderboard, profile, addMarker, setScene, showCaption, showLocation, generateReport, health };
}
