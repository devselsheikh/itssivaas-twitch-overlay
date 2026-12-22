(()=>{
  if(new URLSearchParams(location.search).get("seasonal")==="0")return;
  const path=location.pathname.toLowerCase(),body=document.body;
  const code=path.includes("creator-code-west"),gameplay=path.includes("gameplay"),chat=path.includes("chat"),cinematic=/starting|outro|brb/.test(path);
  const mode=code?"code":gameplay?"gameplay":chat?"chat":cinematic?"cinematic":"quiet";
  const count={code:0,gameplay:28,chat:20,cinematic:30,quiet:14}[mode];
  let seed=431;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  body.classList.add("seasonal-enabled",`seasonal-${mode}`);
  if(count){
    const snow=document.createElement("div");snow.className="seasonal-snow";snow.setAttribute("role","presentation");const fragment=document.createDocumentFragment();
    for(let i=0;i<count;i+=1){const flake=document.createElement("i");flake.style.setProperty("--x",`${(random()*100).toFixed(2)}%`);flake.style.setProperty("--s",`${(1.8+random()*3.8).toFixed(2)}px`);flake.style.setProperty("--d",`${(11+random()*13).toFixed(2)}s`);flake.style.setProperty("--delay",`${(-random()*24).toFixed(2)}s`);flake.style.setProperty("--drift",`${(-65+random()*130).toFixed(1)}px`);flake.style.setProperty("--a",(0.6+random()*.34).toFixed(2));flake.style.setProperty("--v",(0.52+random()*.38).toFixed(2));fragment.appendChild(flake)}
    snow.appendChild(fragment);body.appendChild(snow);
  }
  if(gameplay){
    const colors=["#ff304f","#ffd447","#28e59b","#28dfff","#ff3baa","#ff8a35"];
    const makeBulbs=(host,total,offset=0)=>{for(let index=0;index<total;index+=1){const bulb=document.createElement("i");bulb.style.setProperty("--bulb",colors[(index+offset)%colors.length]);bulb.style.setProperty("--bulb-delay",`${(-index*.31-offset*.17).toFixed(2)}s`);host.appendChild(bulb)}};
    const facecam=document.querySelector(".facecam");
    if(facecam){const ledge=document.createElement("div");ledge.className="seasonal-ledge";ledge.setAttribute("role","presentation");facecam.appendChild(ledge);const garland=document.createElement("div");garland.className="seasonal-garland";garland.setAttribute("role","presentation");makeBulbs(garland,12);facecam.appendChild(garland);const frost=document.createElement("div");frost.className="seasonal-webcam-frost";frost.setAttribute("role","presentation");frost.innerHTML='<i></i><i></i><i></i><i></i>';facecam.appendChild(frost)}
    const perimeter=document.createElement("div");perimeter.className="seasonal-perimeter";perimeter.setAttribute("role","presentation");
    [["top",24,0],["right",13,1],["bottom",24,3],["left",13,4]].forEach(([side,total,offset])=>{const rail=document.createElement("span");rail.className=`seasonal-perimeter-${side}`;makeBulbs(rail,total,offset);perimeter.appendChild(rail)});
    body.appendChild(perimeter);

    const environment=document.createElement("div");environment.className="seasonal-environment";environment.setAttribute("role","presentation");
    ["nw","ne","sw","se"].forEach((corner,index)=>{const mound=document.createElement("i");mound.className=`seasonal-mound seasonal-mound-${corner}`;mound.style.setProperty("--phase",`${-index*13}s`);environment.appendChild(mound)});
    const city=document.createElement("div");city.className="seasonal-city";
    for(let index=0;index<10;index+=1){const light=document.createElement("i");light.style.setProperty("--city-x",`${5+random()*90}%`);light.style.setProperty("--city-y",`${12+random()*67}%`);light.style.setProperty("--city-delay",`${(-random()*9).toFixed(2)}s`);city.appendChild(light)}
    city.insertAdjacentHTML("beforeend",'<b class="seasonal-palm seasonal-palm-left"></b><b class="seasonal-palm seasonal-palm-right"></b>');environment.appendChild(city);body.appendChild(environment);

    let stateTimer,patrolTimer,lastDoorcheck=Number(document.querySelector("#doorcheck-count")?.textContent||0);
    const pulseState=(name,duration=5200)=>{body.classList.remove(name);void body.offsetWidth;body.classList.add(name);clearTimeout(stateTimer);stateTimer=setTimeout(()=>body.classList.remove(name),duration)};
    const receiveCode=(payload)=>{if(payload?.type!=="code-west")return;if(payload.state==="show")pulseState("seasonal-code-focus",3400);else body.classList.remove("seasonal-code-focus")};
    if("BroadcastChannel" in window){const channel=new BroadcastChannel("arabwest-seasonal");channel.addEventListener("message",event=>receiveCode(event.data))}
    addEventListener("storage",event=>{if(event.key!=="arabwest:seasonal"||!event.newValue)return;try{receiveCode(JSON.parse(event.newValue))}catch{}});
    const schedulePatrol=()=>{patrolTimer=setTimeout(()=>{pulseState("seasonal-patrol",6800);schedulePatrol()},76000+Math.floor(random()*34000))};schedulePatrol();
    const milestone=document.querySelector(".milestone-card"),doorcheck=document.querySelector("#doorcheck-count"),chatStack=document.querySelector(".radio-stack");
    const observer=new MutationObserver(()=>{
      if(milestone?.classList.contains("show"))pulseState("seasonal-milestone",5200);
      const nextDoor=Number(doorcheck?.textContent||0);if(nextDoor>lastDoorcheck&&nextDoor>0&&nextDoor%5===0)pulseState("seasonal-milestone",5200);lastDoorcheck=nextDoor;
      const newest=chatStack?.lastElementChild;
      if(newest?.classList.contains("radio-message")&&["command","sub","vip"].includes(newest.dataset.rank)&&!newest.classList.contains("seasonal-featured-chat"))newest.classList.add("seasonal-featured-chat");
    });
    [milestone,doorcheck,chatStack].filter(Boolean).forEach(node=>observer.observe(node,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["class"]}));
  }
})();
