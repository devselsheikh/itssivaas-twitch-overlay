const nameOf = (payload = {}) => String(
  payload.username || payload.sender?.username || payload.user?.username || payload.gifter?.username || "Anonymous viewer",
).trim() || "Anonymous viewer";

const countOf = (payload = {}, ...keys) => keys
  .map((key) => Number(payload[key]))
  .find((value) => Number.isFinite(value) && value > 0);

export function normalizeKickletEvent(event, payload = {}) {
  const name = nameOf(payload);
  const at = payload.createdAt || payload.created_at || new Date().toISOString();
  if (event === "kick/follow-add") return { type: "follow", title: "NEW FACE IN DAVIS", message: `${name} just rolled into the night shift.`, user: name, amount: 1, at };
  if (event === "kick/subscription") {
    const months = countOf(payload, "months");
    return { type: "sub", title: "UNIT CLOCKED IN", message: `${name} is riding with the patrol${months && months > 1 ? ` — ${months} months on watch` : ""}.`, user: name, amount: months || 1, at };
  }
  if (event === "kick/gift-subscription") {
    const gifts = countOf(payload, "amount", "count", "quantity", "giftedSubscriptions") || 1;
    return { type: "gift", title: "BACKUP CALLED IN", message: `${name} deployed ${gifts} unit${gifts === 1 ? "" : "s"} to Davis.`, user: name, amount: gifts, at };
  }
  if (event === "kick/stream-host") {
    const viewers = countOf(payload, "viewers", "amount", "viewerCount");
    return { type: "raid", title: "CONVOY INBOUND", message: `${name} pulled up${viewers ? ` with ${viewers}` : " with the"} viewer${viewers === 1 ? "" : "s"}.`, user: name, amount: viewers || 0, at };
  }
  return null;
}

export function historyToKickletEvent(bucket, row = {}) {
  if (bucket === "follows") return ["kick/follow-add", row];
  if (bucket === "hosts") return ["kick/stream-host", { ...row, viewers: row.amount }];
  if (bucket === "subscriptions") {
    return Number(row.amount) > 1
      ? ["kick/gift-subscription", row]
      : ["kick/subscription", { ...row, months: row.amount }];
  }
  return null;
}
