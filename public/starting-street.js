const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];

const audio=$('#intro-audio');
audio.volume=.55;window.__arabwestIntroAudio=audio;

let sourceActive=true;
let lastAudioTime=-1;
let stalledChecks=0;
async function startAudio(){
  if(!sourceActive)return;
  try{
    if(audio.error||audio.readyState===0)audio.load();
    await audio.play();
    document.documentElement.dataset.audioState='playing';
  }catch{document.documentElement.dataset.audioState='blocked'}
}
function restartIntro(){audio.currentTime=0;startAudio()}
function recoverAudio(){
  if(!sourceActive)return;
  const resumeAt=Number.isFinite(audio.currentTime)?audio.currentTime:0;
  audio.load();
  audio.addEventListener('loadedmetadata',()=>{
    if(audio.duration&&resumeAt<audio.duration)audio.currentTime=resumeAt;
    startAudio();
  },{once:true});
}
function setObsActive(event){
  sourceActive=event.detail?.active??event.detail?.visible??true;
  if(sourceActive){
    stalledChecks=0;lastAudioTime=-1;startAudio();
    if(!frameRequest){lastTick=performance.now();frameRequest=requestAnimationFrame(tick)}
  }else{
    audio.pause();
    if(frameRequest){cancelAnimationFrame(frameRequest);frameRequest=0}
  }
}
document.addEventListener('pointerdown',startAudio);
document.addEventListener('keydown',startAudio);
audio.addEventListener('ended',restartIntro);
audio.addEventListener('canplay',startAudio,{once:true});
audio.addEventListener('error',()=>{if(sourceActive)setTimeout(recoverAudio,750)});
window.addEventListener('obsSourceActiveChanged',setObsActive);
window.addEventListener('obsSourceVisibleChanged',setObsActive);
window.addEventListener('arabwest:source-active',setObsActive);
startAudio();

// OBS can leave a hidden Browser Source alive while its media decoder goes idle.
// Restart only the audio decoder if playback stops advancing; visuals stay independent.
setInterval(()=>{
  if(!sourceActive)return;
  if(audio.paused||audio.ended){startAudio();return}
  const now=audio.currentTime;
  stalledChecks=Math.abs(now-lastAudioTime)<.05?stalledChecks+1:0;
  lastAudioTime=now;
  if(stalledChecks>=2){stalledChecks=0;recoverAudio()}
},3000);

const localFmt=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const eastFmt=new Intl.DateTimeFormat('en-US',{timeZone:'Etc/GMT+5',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
function updateClocks(){if(!sourceActive)return;const now=new Date();$('#local').textContent=localFmt.format(now);$('#east').textContent=eastFmt.format(now)}
updateClocks();setInterval(updateClocks,1000);

// --- Tilted-frame chapter cards -------------------------------------------------
// The reference loading stage holds artwork in a slightly rotated frame while a
// foreground cutout drifts the opposite way. Built here from Arabwest artwork only.
const scenes=$$('.scene');
const angles=[-2.8,1.8,-3.2,2.5,-2.1,3.4,-1.8,2.9,-2.4,1.6,-3.1,2.2,-1.9,3.1,-2.6];
// Real Kevin West silhouettes extracted from the authored scene artwork.
// Repeat the visual language, not the same pose: no fake mirror variants.
const characterPoses=[
  {src:'assets/street/poses/kevin-cruiser-lean-v1.webp',height:'96vh',scale:1,left:'76%',bottom:'-3vh'},
  {src:'assets/street/poses/kevin-corridor-gloves-v1.webp',height:'94vh',scale:1,left:'78%',bottom:'-4vh'},
  {src:'assets/street/poses/kevin-overpass-seated-v1.webp',height:'94vh',scale:1,left:'76%',bottom:'-2vh'},
  {src:'assets/street/poses/kevin-arrest-v1.webp',height:'92vh',scale:1,left:'75%',bottom:'-2vh'},
  {src:'assets/street/poses/kevin-caseboard-reach-v1.webp',height:'92vh',scale:1,left:'78%',bottom:'-3vh'},
  {src:'assets/street/poses/kevin-desk-lean-v1.webp',height:'88vh',scale:1,left:'77%',bottom:'-2vh'}
];
const fallbackTrackLength=221.54;
let chapterDuration=fallbackTrackLength/scenes.length;

scenes.forEach((scene,index)=>{
  const angle=angles[index%angles.length];
  scene.dataset.angle=String(angle);
  scene.style.setProperty('--angle',`${angle}deg`);
  const art=scene.querySelector('.scene-art');
  const frame=document.createElement('div');
  frame.className='scene-frame';
  if(art)frame.appendChild(art);
  frame.insertAdjacentHTML('beforeend','<div class="vignette"></div><div class="scanlines"></div>');

  const character=document.createElement('img');
  character.className='character';
  character.alt='';
  character.decoding='async';
  const pose=characterPoses[index%characterPoses.length];
  character.src=pose.src;
  character.style.setProperty('--char-left',pose.left);
  character.style.setProperty('--char-bottom',pose.bottom);
  character.style.setProperty('--char-height',pose.height);
  character.style.setProperty('--char-scale',String(pose.scale));

  if(art)scene.appendChild(frame);
  scene.appendChild(character);
  scene.style.setProperty('--chapter-duration',`${chapterDuration}s`);
});

function syncChapterDuration(){
  const length=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:fallbackTrackLength;
  chapterDuration=length/scenes.length;
  scenes.forEach(scene=>scene.style.setProperty('--chapter-duration',`${chapterDuration}s`));
}
syncChapterDuration();
audio.addEventListener('loadedmetadata',syncChapterDuration);

let current=0;
function switchScene(next,{immediate=false}={}){
  if(next===current)return;
  const activeIndex=scenes.findIndex(scene=>scene.classList.contains('active'));
  const previous=activeIndex>=0?activeIndex:current;
  current=next;
  let didCommit=false;
  const brand=$('.brand');
  brand.classList.add('exiting');
  const commit=()=>{
    if(didCommit)return;
    didCommit=true;
    scenes.forEach(scene=>scene.classList.remove('active','outgoing','character-exit'));
    scenes[next].classList.add('active');
    const scene=scenes[next];
    $('.stage').dataset.chapter=scene.dataset.shot||'';
    $('#cinematic-eyebrow').textContent=scene.dataset.eyebrow||'ARABWEST // LIVE PATROL';
    $('#cinematic-title').textContent=scene.dataset.title||'KEVIN WEST';
    $('#chapter-title').textContent=scene.dataset.chapter||'STARTING SOON';
    $('#chapter-sub').textContent=scene.dataset.sub||'';
    $('#chapter-number').textContent=String(next+1).padStart(2,'0');
    $('#chapter-total').textContent=`OF ${String(scenes.length).padStart(2,'0')}`;
    brand.classList.remove('enter','exiting');
    void brand.offsetWidth;
    brand.classList.add('enter');
  };
  if(immediate){commit();return}
  scenes[previous]?.classList.add('character-exit');
  const burn=window.ArabwestBurnDissolve;
  if(burn)burn.play(scenes[previous],scenes[next],{duration:760,onCommit:commit}).catch(commit);
  else commit();
}

$('.stage').dataset.chapter=scenes[0]?.dataset.shot||'';
$('#chapter-total').textContent=`OF ${String(scenes.length).padStart(2,'0')}`;

function clockText(seconds){
  const safe=Number.isFinite(seconds)?Math.max(0,seconds):0;
  const minute=Math.floor(safe/60);
  const second=Math.floor(safe%60);
  return `${String(minute).padStart(2,'0')}:${String(second).padStart(2,'0')}`;
}

// The intro track is the clock. If autoplay is blocked or the decoder stalls,
// a wall-clock fallback keeps the movie moving until audio catches up.
let virtualTime=0;
let lastRealTime=null;
let audioAdvancing=false;
let lastTick=performance.now();
let lastUiWrite=0;
let frameRequest=0;
function updateProgress(time,total){
  const rail=$('.rail-progress');
  if(rail)rail.style.width=`${(time/total)*100}%`;
  const timecode=$('#timecode');
  if(timecode)timecode.textContent=`${clockText(time)} // ${clockText(total)}`;
}
function tick(now){
  frameRequest=0;
  const delta=Math.min(.25,Math.max(0,(now-lastTick)/1000));
  lastTick=now;
  if(sourceActive){
    const realTime=audio.currentTime;
    if(Number.isFinite(realTime)){
      if(lastRealTime!==null&&realTime+1<lastRealTime){virtualTime=0;audioAdvancing=true}
      if(lastRealTime!==null&&realTime>lastRealTime+.005)audioAdvancing=true;
      lastRealTime=realTime;
      if(audioAdvancing&&!audio.paused&&realTime>0)virtualTime=realTime;
      else virtualTime+=delta;
    }else virtualTime+=delta;

    const total=chapterDuration*scenes.length;
    if(virtualTime>=total)virtualTime%=total;
    const index=Math.min(scenes.length-1,Math.floor(virtualTime/chapterDuration));
    if(index!==current)switchScene(index);
    if(now-lastUiWrite>200){updateProgress(virtualTime,total);lastUiWrite=now}
  }
  if(sourceActive)frameRequest=requestAnimationFrame(tick);
}
frameRequest=requestAnimationFrame(tick);

document.addEventListener('visibilitychange',()=>setObsActive({detail:{active:!document.hidden}}));
