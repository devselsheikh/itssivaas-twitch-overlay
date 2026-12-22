(() => {
  const freezeStyle = document.createElement("style");
  freezeStyle.textContent = "html.aw-source-inactive *,html.aw-source-inactive *::before,html.aw-source-inactive *::after{animation-play-state:paused!important;transition:none!important}";
  document.head.appendChild(freezeStyle);
  const inObs = Boolean(window.obsstudio);
  let active = inObs ? true : !document.hidden;
  let lastObsSignalAt = 0;
  const suspendedFrames = new Map();
  const apply = (next) => {
    next = Boolean(next);
    if (active === next && document.documentElement.classList.contains("aw-source-inactive") === !next) return;
    active = next;
    document.documentElement.classList.toggle("aw-source-inactive", !active);
    if (!active) {
      document.querySelectorAll("audio,video").forEach((media) => {
        media.dataset.awWasPlaying = String(!media.paused);
        media.pause();
      });
      document.querySelectorAll("iframe[src]").forEach((frame) => {
        if (frame.src === "about:blank") return;
        suspendedFrames.set(frame, frame.getAttribute("src"));
        frame.setAttribute("src", "about:blank");
      });
    } else {
      for (const [frame, src] of suspendedFrames) {
        if (frame.isConnected) frame.setAttribute("src", src);
      }
      suspendedFrames.clear();
      document.querySelectorAll("audio[data-aw-was-playing='true'],video[data-aw-was-playing='true']")
        .forEach((media) => media.play().catch(() => {}));
    }
    window.dispatchEvent(new CustomEvent("arabwest:source-active", { detail: { active } }));
  };
  const fromObs = (event) => {
    lastObsSignalAt = Date.now();
    apply(event.detail?.active ?? event.detail?.visible ?? event.detail ?? true);
  };
  window.addEventListener("obsSourceActiveChanged", fromObs);
  window.addEventListener("obsSourceVisibleChanged", fromObs);
  document.addEventListener("visibilitychange", () => {
    if (!inObs || !document.hidden) apply(!document.hidden);
  });
  window.ArabWestLifecycle = { get active() { return active; }, setActive: apply };
  requestAnimationFrame(() => apply(active));
  // OBS can occasionally leave a visible browser source in the inactive state
  // after a scene transition. Recover only when Chromium itself says visible;
  // genuinely hidden duplicate sources remain paused.
  if (inObs) setInterval(() => {
    if (!active && document.visibilityState === "visible" && Date.now() - lastObsSignalAt > 1800) apply(true);
  }, 2000);
})();
