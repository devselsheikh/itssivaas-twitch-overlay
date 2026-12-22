(() => {
  const canvas = document.querySelector('.burn-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  const work = document.createElement('canvas');
  const workCtx = work.getContext('2d', { alpha: true, willReadFrequently: true });
  const edge = document.createElement('canvas');
  const edgeCtx = edge.getContext('2d', { alpha: true });
  const W = 640;
  const H = 360;
  const FRAME_W = .9;
  const FRAME_H = .9;
  const FRAME_SCALE = .95;
  let running = 0;
  let noise;
  let afterBurnTimer;
  let propTimer;
  let propExitTimer;
  const imageCache = new Map();
  const propLayer = document.querySelector('.scene-props');
  const propImages = propLayer ? [...propLayer.querySelectorAll('.scene-prop')] : [];

  function hideProps() {
    clearTimeout(propTimer);
    clearTimeout(propExitTimer);
    if (!propLayer?.classList.contains('active')) return;
    propLayer.classList.add('burning-out');
    propExitTimer = setTimeout(() => propLayer.classList.remove('active', 'burning-out'), 440);
  }

  function showProps(scene) {
    if (!propLayer || !scene) return;
    clearTimeout(propExitTimer);
    const names = (scene.dataset.props || '').split(',').map((name) => name.trim()).filter(Boolean);
    propLayer.dataset.layout = scene.dataset.propLayout || 'right';
    propImages.forEach((image, index) => {
      const name = names[index];
      image.hidden = !name;
      if (name) image.src = `assets/props/${name}-v1.webp`;
    });
    propLayer.classList.remove('active', 'burning-out');
    void propLayer.offsetWidth;
    propLayer.classList.add('active');
  }

  const hash = (x, y) => {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };

  const smooth = (t) => t * t * (3 - 2 * t);
  const valueNoise = (x, y, scale) => {
    const gx = x / scale;
    const gy = y / scale;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx = smooth(gx - x0);
    const ty = smooth(gy - y0);
    const a = hash(x0, y0);
    const b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1);
    const d = hash(x0 + 1, y0 + 1);
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
  };

  function buildNoise() {
    noise = new Float32Array(W * H);
    const starts = [[.15, .72], [.57, .23], [.86, .68]];
    let min = 1;
    let max = 0;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const nx = x / W;
        const ny = y / H;
        let distance = 2;
        for (const [sx, sy] of starts) distance = Math.min(distance, Math.hypot(nx - sx, ny - sy));
        const fractal = valueNoise(x, y, 72) * .52 + valueNoise(x, y, 29) * .29 + valueNoise(x, y, 11) * .19;
        const value = fractal * .7 + Math.min(distance, .72) * .58;
        noise[y * W + x] = value;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    const span = max - min || 1;
    for (let i = 0; i < noise.length; i += 1) noise[i] = (noise[i] - min) / span;
  }

  function imageUrl(scene) {
    return getComputedStyle(scene).getPropertyValue('--image').trim().replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
  }

  function loadImage(url) {
    if (imageCache.has(url)) return imageCache.get(url);
    const pending = new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = async () => {
        try { await image.decode(); } catch {}
        resolve(image);
      };
      image.onerror = reject;
      image.src = url;
    });
    imageCache.set(url, pending);
    return pending;
  }

  function angleOf(scene) {
    return Number.parseFloat(scene?.dataset?.angle) || -2.5;
  }

  // Draw the chapter the way the browser shows it: a tilted inset frame with a
  // slow horizontal pan, so the burn never flashes a differently-framed image.
  function drawFramed(target, image, angle, pan) {
    const fw = W * FRAME_W * FRAME_SCALE;
    const fh = H * FRAME_H * FRAME_SCALE;
    const scale = Math.max(fw / image.naturalWidth, fh / image.naturalHeight) * 1.1;
    const iw = image.naturalWidth * scale;
    const ih = image.naturalHeight * scale;
    target.save();
    target.fillStyle = '#030405';
    target.fillRect(0, 0, W, H);
    target.translate(W / 2, H / 2);
    target.rotate(angle * Math.PI / 180);
    target.beginPath();
    target.rect(-fw / 2, -fh / 2, fw, fh);
    target.clip();
    const dx = (fw - iw) / 2 + (.02 - .07 * pan) * fw;
    target.drawImage(image, dx, (fh - ih) / 2, iw, ih);
    const grade = target.createLinearGradient(-fw / 2, 0, fw / 2, 0);
    grade.addColorStop(0, 'rgba(3,4,7,.34)');
    grade.addColorStop(.34, 'rgba(3,4,7,0)');
    grade.addColorStop(.68, 'rgba(3,4,7,0)');
    grade.addColorStop(1, 'rgba(3,4,7,.3)');
    target.fillStyle = grade;
    target.fillRect(-fw / 2, -fh / 2, fw, fh);
    target.restore();
  }

  async function play(fromScene, toScene, options = {}) {
    const config = typeof options === 'number' ? { duration: options } : options;
    const duration = config.duration ?? 760;
    const onCommit = typeof config.onCommit === 'function' ? config.onCommit : null;
    const token = ++running;
    let committed = false;
    const afterBurn = document.querySelector('.post-burn');
    clearTimeout(afterBurnTimer);
    afterBurn?.classList.remove('play');
    hideProps();
    const [fromImage, toImage] = await Promise.all([loadImage(imageUrl(fromScene)), loadImage(imageUrl(toScene))]);
    if (token !== running) return;

    canvas.width = work.width = edge.width = W;
    canvas.height = work.height = edge.height = H;
    canvas.style.opacity = '1';
    canvas.style.imageRendering = 'auto';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    workCtx.clearRect(0, 0, W, H);
    workCtx.filter = 'saturate(.82) contrast(1.13) brightness(.72)';
    drawFramed(workCtx, fromImage, angleOf(fromScene), 1);
    workCtx.filter = 'none';
    const source = workCtx.getImageData(0, 0, W, H);
    const masked = workCtx.createImageData(W, H);
    const embers = edgeCtx.createImageData(W, H);

    for (let p = 0; p < source.data.length; p += 4) {
      masked.data[p] = source.data[p];
      masked.data[p + 1] = source.data[p + 1];
      masked.data[p + 2] = source.data[p + 2];
      embers.data[p] = 255;
      embers.data[p + 1] = 112;
      embers.data[p + 2] = 28;
    }

    const started = performance.now();
    let lastRendered = -Infinity;
    return new Promise((resolve) => {
      const frame = (now) => {
        if (token !== running) { resolve(); return; }
        if (now - lastRendered < 17 && now - started < duration) {
          requestAnimationFrame(frame);
          return;
        }
        lastRendered = now;
        const raw = Math.min(1, (now - started) / duration);
        const progress = 1 - Math.pow(1 - raw, 1.35);
        const threshold = -.075 + progress * 1.15;
        const feather = .036;
        const band = .052;

        for (let i = 0, p = 0; i < noise.length; i += 1, p += 4) {
          const delta = noise[i] - threshold;
          const remain = Math.max(0, Math.min(1, delta / feather));
          const glow = delta >= -feather * .35 && delta < band ? 1 - Math.abs(delta) / band : 0;
          masked.data[p + 3] = Math.round(remain * remain * (3 - 2 * remain) * 255);
          embers.data[p + 1] = glow > .64 ? 224 : 94;
          embers.data[p + 2] = glow > .78 ? 142 : 22;
          embers.data[p + 3] = Math.round(Math.max(0, glow) * 225);
        }

        ctx.clearRect(0, 0, W, H);
        ctx.filter = 'saturate(.82) contrast(1.13) brightness(.72)';
        drawFramed(ctx, toImage, angleOf(toScene), 0);
        ctx.filter = 'none';
        workCtx.putImageData(masked, 0, 0);
        ctx.drawImage(work, 0, 0);
        edgeCtx.putImageData(embers, 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = .86;
        ctx.shadowColor = '#ff6a2a';
        ctx.shadowBlur = 7;
        ctx.drawImage(edge, 0, 0);
        ctx.restore();

        // Swap the DOM scene while the fully opaque canvas still owns the frame.
        // The viewer only ever sees the composited burn, never an empty handoff.
        if (!committed && raw >= .62) {
          committed = true;
          onCommit?.();
        }

        if (raw < 1) {
          requestAnimationFrame(frame);
          return;
        }

        if (!committed) {
          committed = true;
          onCommit?.();
        }
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (token !== running) return;
          canvas.style.opacity = '0';
          ctx.clearRect(0, 0, W, H);
          afterBurn?.classList.remove('play');
          void afterBurn?.offsetWidth;
          afterBurn?.classList.add('play');
          propTimer = setTimeout(() => {
            if (token === running) showProps(toScene);
          }, 20);
          resolve();
        }));
      };
      frame(started);
    });
  }

  buildNoise();
  document.querySelectorAll('.scene').forEach((scene) => loadImage(imageUrl(scene)).catch(() => {}));
  const propNames = new Set([...document.querySelectorAll('.scene')].flatMap((scene) => (scene.dataset.props || '').split(',').map((name) => name.trim()).filter(Boolean)));
  propNames.forEach((name) => {
    const image = new Image();
    image.decoding = 'async';
    image.src = `assets/props/${name}-v1.webp`;
    image.decode?.().catch(() => {});
  });
  propTimer = setTimeout(() => showProps(document.querySelector('.scene.active')), 420);
  window.ArabwestBurnDissolve = { play };
})();
