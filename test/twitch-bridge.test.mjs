import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTwitchEvent } from "../twitch-bridge.mjs";

test("normalizes Twitch chat for the overlay and command router", () => {
  const event = normalizeTwitchEvent("channel.chat.message", {
    chatter_user_id: "42", user_name: "Viewer", message: { text: "!doorcheck" }, badges: [{ set_id: "subscriber" }],
  });
  assert.equal(event.type, "chat");
  assert.equal(event.data.platform, "twitch");
  assert.equal(event.data.message.content, "!doorcheck");
  assert.equal(event.data.message.sender.username, "Viewer");
});

test("normalizes follower activity", () => {
  const event = normalizeTwitchEvent("channel.follow", { user_name: "NewViewer" });
  assert.equal(event.type, "follow");
  assert.equal(event.data.user, "NewViewer");
  assert.match(event.data.message, /Mammoth herd/);
});

test("normalizes gifted subscriptions and raids", () => {
  const gift = normalizeTwitchEvent("channel.subscription.gift", { user_name: "Gifter", total: 5 });
  const raid = normalizeTwitchEvent("channel.raid", { from_broadcaster_user_name: "Raider", viewers: 24 });
  assert.deepEqual([gift.type, gift.data.amount], ["gift", 5]);
  assert.deepEqual([raid.type, raid.data.amount], ["raid", 24]);
});

test("normalizes channel point redemptions", () => {
  const reward = normalizeTwitchEvent("channel.channel_points_custom_reward_redemption.add", {
    id: "redeem-1", user_name: "Viewer", user_input: "hello", reward: { title: "TTS", cost: 100 },
  });
  assert.equal(reward.type, "reward");
  assert.equal(reward.data.title, "TTS");
  assert.equal(reward.data.cost, 100);
});
