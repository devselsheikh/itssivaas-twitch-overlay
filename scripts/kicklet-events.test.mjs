import assert from "node:assert/strict";
import { normalizeKickletEvent } from "../kicklet-events.mjs";

assert.deepEqual(normalizeKickletEvent("kick/subscription", { username: "Solo", months: 1 }), {
  type: "sub", title: "NEW SUBSCRIBER", message: "Solo subscribed.",
});
assert.deepEqual(normalizeKickletEvent("kick/gift-subscription", { username: "Deon1213", amount: 10 }), {
  type: "gift", title: "GIFTED SUBS", message: "Deon1213 gifted 10 subscriptions.",
});
assert.deepEqual(normalizeKickletEvent("kick/stream-host", { username: "Raider", viewers: 7 }), {
  type: "raid", title: "CODE 3 // RAID", message: "Raider brought 7 viewers.",
});
console.log("Kicklet alert normalization passed");
