import assert from "node:assert/strict";
import { heartbeatReply } from "../lib/centrifugo-heartbeat.mjs";

assert.equal(heartbeatReply({}), "{}", "empty Centrifugo ping must receive an empty pong");
assert.equal(heartbeatReply({ push: { pub: { data: "{}" } } }), null, "publication frames are not heartbeats");

console.log("centrifugo heartbeat behavior verified");
