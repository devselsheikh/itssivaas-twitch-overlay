const source=document.querySelector('.merch-source');
const image=document.querySelector('#product-image');
const params=new URLSearchParams(location.search);
const slides=[
  {variant:'launch',image:'assets/merch/pma-mug.webp',tag:'STORE DROP // LIVE',channel:'PMA NETWORK // COMMUNITY BULLETIN',department:'NEW RELEASE',kicker:'PMA COMMUNITY ANNOUNCEMENT',title:'PMA-RP MERCH IS LIVE',detail:'Affordable keepsakes celebrating PMA groups, memories, and experiences.',destination:'MERCH.PMA.NETWORK'},
  {variant:'mug',image:'assets/merch/pma-mug.webp',tag:'CITY KEEPSAKE // 01',channel:'PMA ARCHIVE // PROPERTY',department:'EVIDENCE MUG',kicker:'MORNING ROLL CALL',title:'YOUR FAVORITE FACE. ON A MUG.',detail:'A city keepsake with the exact kind of energy your desk was missing.'},
  {variant:'deskmat',image:'assets/merch/pma-deskmat.webp',tag:'DESK DROP // 02',channel:'DEMON HOUR // COLLECTION',department:'DESK LOADOUT',kicker:'REP THE NIGHT SHIFT',title:'DEMON HOUR READY',detail:'Bring PMA-RP to the setup with a full-width community desk mat.'},
  {variant:'bottle',image:'assets/merch/pma-bottle.webp',tag:'PATROL GEAR // 03',channel:'PMA NETWORK // FIELD KIT',department:'HYDRATION UNIT',kicker:'STAY READY',title:'CITY ENERGY. BOTTLED.',detail:'A reusable PMA-inspired bottle built for long shifts and longer sessions.'},
  {variant:'custom',image:'assets/merch/pma-mug.webp',tag:'CUSTOM INTAKE // OPEN',channel:'PMA CREATIVE DESK // REQUESTS',department:'DESIGN REVIEW',kicker:'CUSTOM ITEMS AVAILABLE',title:'BRING AN IDEA TO THE PMA TEAM',detail:'Open a PMA ticket with the concept. All custom designs are reviewed before approval.',destination:'DISCORD.GG/PMA'},
  {variant:'pricing',image:'assets/merch/pma-deskmat.webp',tag:'GROUP ORDER // REVIEW',channel:'PMA COMMUNITY SERVICES',department:'GROUP PRICING',kicker:'ORDERING WITH A GROUP?',title:'LARGER RUNS MAY COST LESS',detail:'The PMA store team may be able to arrange lower pricing based on order volume.',destination:'MERCH.PMA.NETWORK'},
  {variant:'support',image:'assets/merch/pma-bottle.webp',tag:'WORLDWIDE SUPPORT',channel:'PMA NETWORK // HELP DESK',department:'ORDER SUPPORT',kicker:'COUNTRY OR CHECKOUT ISSUE?',title:'LET THE PMA TEAM KNOW',detail:'Report ordering problems as soon as possible so the store team can investigate.',destination:'DISCORD.GG/PMA'},
  {variant:'discord',image:'assets/merch/pma-deskmat.webp',tag:'COMMUNITY COMMS // OPEN',channel:'PMA NETWORK // OFFICIAL COMMS',department:'JOIN THE CITY',kicker:'QUESTIONS. TICKETS. COMMUNITY.',title:'JOIN THE PMA DISCORD',detail:'Follow PMA updates, open a custom-item ticket, and stay connected with the community.',destination:'DISCORD.GG/PMA'},
];
for(const slide of slides)slide.destination||='MERCH.PMA.NETWORK';
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const requestedMin=Number(params.get('min'))||5;
const requestedMax=Number(params.get('max'))||10;
const legacyCadence=requestedMin===10&&requestedMax===30;
const minMinutes=clamp(legacyCadence?5:requestedMin,1,120);
const maxMinutes=clamp(legacyCadence?10:requestedMax,minMinutes,180);
const requestedDuration=Number(params.get('duration'))||36;
const duration=clamp(requestedDuration===32?36:requestedDuration,15,60)*1000;
const position=params.get('position')||'top-left';
source.dataset.position=['top-left','top-right','bottom-left','bottom-right'].includes(position)?position:'top-left';
document.documentElement.style.setProperty('--x',`${clamp(Number(params.get('x'))||34,0,1800)}px`);
document.documentElement.style.setProperty('--y',`${clamp(Number(params.get('y'))||178,0,1000)}px`);
document.documentElement.style.setProperty('--scale',clamp(Number(params.get('scale'))||1,.55,1.6));
document.documentElement.style.setProperty('--duration',`${duration}ms`);
let active=true,timer,hideTimer,slideTimer,index=0;
const setSlide=(next)=>{index=next%slides.length;const s=slides[index];source.classList.add('slide-changing');image.classList.remove('is-ready');setTimeout(()=>{source.dataset.variant=s.variant;image.onload=()=>image.classList.add('is-ready');image.src=s.image;if(image.complete)image.classList.add('is-ready');document.querySelector('#product-tag').textContent=s.tag;document.querySelector('#merch-channel').textContent=s.channel;document.querySelector('#merch-department').textContent=s.department;document.querySelector('#merch-kicker').textContent=s.kicker;document.querySelector('#merch-title').textContent=s.title;document.querySelector('#merch-detail').textContent=s.detail;document.querySelector('#merch-destination').textContent=s.destination;document.querySelector('#slide-count').textContent=`${String(index+1).padStart(2,'0')} / ${String(slides.length).padStart(2,'0')}`;source.classList.remove('slide-changing')},180)};
const nextDelay=()=>((minMinutes+Math.random()*(maxMinutes-minMinutes))*60000);
const schedule=()=>{clearTimeout(timer);if(active)timer=setTimeout(show,nextDelay())};
const hide=()=>{source.classList.remove('is-visible');source.setAttribute('aria-hidden','true');clearInterval(slideTimer);schedule()};
function show(){if(!active)return schedule();clearTimeout(timer);clearTimeout(hideTimer);clearInterval(slideTimer);index=0;setSlide(0);source.classList.remove('is-visible');void source.offsetWidth;source.classList.add('is-visible');source.setAttribute('aria-hidden','false');slideTimer=setInterval(()=>setSlide(index+1),Math.max(3800,Math.floor(duration/slides.length)));hideTimer=setTimeout(hide,duration)}
const events=new EventSource('/events');
events.addEventListener('pma-merch',event=>{try{const command=JSON.parse(event.data||'{}');if(command.action==='hide')hide();else show()}catch{show()}});
window.addEventListener('arabwest:source-active',e=>{active=Boolean(e.detail?.active);clearTimeout(timer);clearTimeout(hideTimer);clearInterval(slideTimer);if(!active){source.classList.remove('is-visible');source.setAttribute('aria-hidden','true')}else schedule()});
image.onload=()=>image.classList.add('is-ready');
if(params.get('performance')==='1')document.body.classList.add('performance-mode');
if(params.get('preview')==='1')setTimeout(show,500);else schedule();
