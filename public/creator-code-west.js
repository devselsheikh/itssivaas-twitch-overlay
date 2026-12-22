(() => {
  const params = new URLSearchParams(location.search);
  const preview = params.get('preview') === '1';
  const auto = params.get('auto') !== '0';
  let active = true;
  let timer;
  let exitTimer;
  let characterTimer;
  let swapTimer;
  let westiya = false;
  const visibleMs = preview ? 12000 : 120000;
  const hiddenMs = preview ? 5000 : 45000;
  const exitMs = 300;
  const characterMs = preview ? 3600 : 18000;
  const seasonalChannel = "BroadcastChannel" in window ? new BroadcastChannel("arabwest-seasonal") : null;
  const signalSeasonal = (state) => {
    const payload = { type: "code-west", state, at: Date.now() };
    seasonalChannel?.postMessage(payload);
    try { localStorage.setItem("arabwest:seasonal", JSON.stringify(payload)); } catch {}
  };

  function setCharacter(nextWestiya) {
    westiya = nextWestiya;
    document.body.classList.add('identity-swap');
    clearTimeout(swapTimer);
    swapTimer = setTimeout(() => {
      document.body.classList.toggle('westiya', westiya);
      swapTimer = setTimeout(() => document.body.classList.remove('identity-swap'), 430);
    }, 410);
  }

  function startCharacterCycle() {
    clearInterval(characterTimer);
    setCharacter(false);
    characterTimer = setInterval(() => setCharacter(!westiya), characterMs);
  }

  function show() {
    if (!active) return;
    clearTimeout(timer);
    clearTimeout(exitTimer);
    document.body.classList.remove('leaving');
    document.body.classList.remove('play');
    void document.body.offsetWidth;
    document.body.classList.add('play');
    signalSeasonal("show");
    setTimeout(() => signalSeasonal("show"), 280);
    setTimeout(() => signalSeasonal("show"), 920);
    startCharacterCycle();
    timer = setTimeout(hide, visibleMs);
  }

  function hide() {
    clearTimeout(timer);
    clearInterval(characterTimer);
    document.body.classList.add('leaving');
    signalSeasonal("hide");
    exitTimer = setTimeout(() => {
      document.body.classList.remove('play', 'leaving');
      if (active && auto) timer = setTimeout(show, hiddenMs);
    }, exitMs);
  }

  function setActive(event) {
    active = event.detail?.active ?? event.detail?.visible ?? true;
    clearTimeout(timer);
    clearTimeout(exitTimer);
    clearInterval(characterTimer);
    if (active) show();
    else document.body.classList.remove('play', 'leaving', 'identity-swap', 'westiya');
  }

  addEventListener('obsSourceActiveChanged', setActive);
  addEventListener('obsSourceVisibleChanged', setActive);
  addEventListener('arabwest:source-active', setActive);
  addEventListener('message', event => {
    if (event.data === 'arabwest:code-west' || event.data?.type === 'arabwest:code-west') show();
  });
  addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 't') show();
  });

  window.ArabwestCodeWest = { play: show, show, hide };
  show();
  // OBS can occasionally drop visibility callbacks during scene transitions.
  // Recover the rotation instead of allowing the card to remain gone forever.
  setInterval(() => {
    if (active && auto && !document.body.classList.contains('play') && !document.body.classList.contains('leaving')) show();
  }, 10000);
})();
