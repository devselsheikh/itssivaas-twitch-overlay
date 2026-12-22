export const heartbeatReply = (frame) => {
  if (!frame || typeof frame !== "object" || Array.isArray(frame)) return null;
  return Object.keys(frame).length === 0 ? "{}" : null;
};
