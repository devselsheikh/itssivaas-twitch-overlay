const q = s => document.querySelector(s);
gsap.ticker.lagSmoothing(500, 33);

q('.top').innerHTML = `<img src="assets/aw-mark-v1.png" alt=""><span>WEST COMMAND // SECURE BROADCAST</span>`;
q('.eyebrow').textContent = 'ARAB/WEST';
const brandStyle = document.createElement('style');
brandStyle.textContent = `.top img{width:38px;height:38px;object-fit:contain;margin-right:2px}.top span{color:var(--amber)}.eyebrow{font-weight:600}.eyebrow::after{content:'DPD / LIVE';margin-left:18px;color:#77736b;font-size:9px;letter-spacing:.18em}`;
document.head.appendChild(brandStyle);

q('.coords').innerHTML = `
  <span>LOCAL</span> <b id="local-time">00:00:00</b><br>
  <span>NEW YORK / ET</span> <b id="et-time">00:00:00</b><br>
  DAVIS DISTRICT // UNIT 01`;

const timeFormat = options => new Intl.DateTimeFormat('en-US', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, ...options
});
const localClock = timeFormat({});
const eastClock = timeFormat({ timeZone: 'America/New_York', timeZoneName: 'short' });
function updateClocks() {
  const now = new Date();
  q('#local-time').textContent = localClock.format(now);
  q('#et-time').textContent = eastClock.format(now);
}
updateClocks();
setInterval(updateClocks, 1000);

Object.assign(q('.grain').style, { animation: 'none', opacity: '.055', transform: 'translateZ(0)' });
Object.assign(q('.rain').style, { animation: 'none', opacity: '.14', transform: 'rotate(12deg) translateZ(0)' });
for (const light of document.querySelectorAll('.light')) {
  Object.assign(light.style, { filter: 'none', transform: 'translateZ(0)' });
}

gsap.set('.hero', { scale: 1.085, xPercent: 1.2, transformOrigin: '60% 50%' });
gsap.set('.beam', { autoAlpha: 0, rotation: 18, transformOrigin: '50% 0%' });
gsap.set('.light', { autoAlpha: 0 });
gsap.set('.frame,.coords,.ticker', { autoAlpha: 0 });
gsap.set('.progress i', { scaleX: 0, transformOrigin: 'left center' });
gsap.set('.dispatch', { bottom: 76, width: 720 });

const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
intro
  .to('.flash', { autoAlpha: .7, duration: .055 }, .15)
  .to('.flash', { autoAlpha: 0, duration: .18 })
  .to('.hero', { scale: 1.025, xPercent: 0, duration: 3.1, ease: 'power3.inOut' }, 0)
  .to('.cinema', { scaleY: 0, duration: 1.25, ease: 'power4.inOut' }, .45)
  .to('.frame,.coords', { autoAlpha: 1, duration: .75, stagger: .12 }, .85)
  .fromTo('.top', { autoAlpha: 0, x: -22 }, { autoAlpha: 1, x: 0, duration: .65 }, 1.0)
  .fromTo('.eyebrow', { autoAlpha: 0, x: -28 }, { autoAlpha: 1, x: 0, duration: .65 }, 1.22)
  .fromTo('h1', { autoAlpha: 0, y: 42, clipPath: 'inset(0 100% 0 0)' }, { autoAlpha: 1, y: 0, clipPath: 'inset(0 0% 0 0)', duration: 1.05 }, 1.38)
  .fromTo('.status', { autoAlpha: 0, y: 15 }, { autoAlpha: 1, y: 0, duration: .6 }, 2.0)
  .to('.progress i', { scaleX: .88, duration: 3.4, ease: 'power2.inOut' }, 2.1)
  .to('.ticker', { autoAlpha: 1, duration: .65 }, 2.2)
  .to('.scanline', { autoAlpha: .7, duration: .1 }, 2.35)
  .to('.scanline', { y: innerHeight * .82, duration: 1.25, ease: 'power1.inOut' }, 2.35)
  .to('.scanline', { autoAlpha: 0, duration: .25 }, 3.5)
  .to('.progress i', { scaleX: 1, duration: .65, ease: 'power3.out' }, 5.45)
  .call(() => q('.status-value').textContent = 'COMMAND LINK ONLINE', null, 5.8);

gsap.to('.hero', { scale: 1.045, x: -8, y: 3, duration: 20, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 6, force3D: true });
gsap.to('.rain', { y: 52, duration: 1.15, repeat: -1, ease: 'none', force3D: true });
gsap.to('.beam', { autoAlpha: .58, rotation: 36, duration: 11, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 2, force3D: true });
gsap.to('h1', { y: -3, duration: 5.5, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 6, force3D: true });

function sirenBurst() {
  const t = gsap.timeline();
  for (let i = 0; i < 4; i++) {
    t.to(i % 2 ? '.light.red' : '.light.blue', { autoAlpha: .38, duration: .16, ease: 'sine.out' })
     .to(i % 2 ? '.light.red' : '.light.blue', { autoAlpha: .02, duration: .3, ease: 'sine.in' });
  }
  t.to('.lens', { autoAlpha: .7, scale: 1.04, duration: .22 }, 0)
   .to('.lens', { autoAlpha: 0, scale: 1, duration: 1.4 }, .75);
}

function dispatchMoment() {
  const t = gsap.timeline({ onComplete: () => gsap.delayedCall(13, dispatchMoment) });
  t.call(sirenBurst)
   .to('.reticle', { autoAlpha: .8, scale: 1.12, rotation: 45, duration: .65, ease: 'power3.out' }, .25)
   .to('.reticle', { scale: .9, rotation: 90, duration: 1.2, ease: 'power2.inOut' }, .9)
   .to('.reticle', { autoAlpha: 0, duration: .4 }, 2.0)
   .fromTo('.dispatch', { autoAlpha: 0, x: -38 }, { autoAlpha: 1, x: 0, duration: .55, ease: 'power3.out' }, .55)
   .to('.dispatch', { autoAlpha: 0, x: 24, duration: .45, ease: 'power2.in' }, 5.7);
}
gsap.delayedCall(9, dispatchMoment);

const statusMessages = ['COMMAND LINK ONLINE', 'ENCRYPTED CHANNEL ACTIVE', 'UNIT 01 READY FOR DISPATCH'];
let statusIndex = 0;
function rotateStatus() {
  const el = q('.status-value');
  gsap.timeline({ onComplete: () => gsap.delayedCall(8, rotateStatus) })
    .to(el, { autoAlpha: 0, y: -7, duration: .28, ease: 'power2.in' })
    .call(() => { statusIndex = (statusIndex + 1) % statusMessages.length; el.textContent = statusMessages[statusIndex]; })
    .fromTo(el, { autoAlpha: 0, y: 7 }, { autoAlpha: 1, y: 0, duration: .45, ease: 'power3.out' });
}
gsap.delayedCall(12, rotateStatus);

let frames = 0, sampleStart = performance.now();
function monitorFrameRate(now) {
  frames++;
  if (now - sampleStart > 4000) {
    const fps = frames * 1000 / (now - sampleStart);
    if (fps < 48) {
      q('.rain').style.display = 'none';
      q('.grain').style.display = 'none';
      gsap.set('.beam', { autoAlpha: .3 });
    }
    frames = 0; sampleStart = now;
  }
  requestAnimationFrame(monitorFrameRate);
}
requestAnimationFrame(monitorFrameRate);

document.addEventListener('visibilitychange', () => gsap.globalTimeline.paused(document.hidden));
