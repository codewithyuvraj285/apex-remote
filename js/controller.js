(()=>{'use strict';
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),hostId=params.get('peer'),player=params.get('p'); // p is set only in 2 player mode
let deviceId=Math.random().toString(36).slice(2),lobby=null;
try{deviceId=localStorage.getItem('apex-device')||deviceId;localStorage.setItem('apex-device',deviceId);}catch{try{deviceId=sessionStorage.getItem('apex-device')||deviceId;sessionStorage.setItem('apex-device',deviceId);}catch{}}
const pad=$('pad'),zone=$('wheel-zone'),wheel=$('wheel'),restart=$('restart');
let peer=null,conn=null,retry=null,lastVibrate=0,wheelPointer=null,grabAngle=0,angle=0,spring=0;
const MAX=120;
const buttons={left:false,right:false,accelerate:false,brake:false,nitro:false,handbrake:false,steer:0};
const held={};
// ---- Feel: vibration (Android) + phone speaker sound (all phones, incl. iPhone which has no vibration API) ----
const fx={on:true,ctx:null};
try{fx.on=localStorage.getItem('apex-fx')!=='0';}catch{}
const race={mode:'',speed:0,nitroOn:false,nitro:100};
function vibrate(ms=10){if(fx.on&&navigator.vibrate&&Date.now()-lastVibrate>30){try{navigator.vibrate(ms);}catch{}lastVibrate=Date.now();}}
function audioInit(){
  if(fx.ctx){if(fx.ctx.state==='suspended')fx.ctx.resume();return;}
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  const c=fx.ctx=new C(),out=c.createGain();out.gain.value=.55;out.connect(c.destination);
  const buf=c.createBuffer(1,c.sampleRate,c.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  const noise=(type,freq,q)=>{const s=c.createBufferSource();s.buffer=buf;s.loop=true;const f=c.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=q;const g=c.createGain();g.gain.value=0;s.connect(f);f.connect(g);g.connect(out);s.start();return g;};
  fx.o1=c.createOscillator();fx.o1.type='sawtooth';fx.o2=c.createOscillator();fx.o2.type='square';
  fx.lp=c.createBiquadFilter();fx.lp.type='lowpass';fx.lp.frequency.value=400;fx.eng=c.createGain();fx.eng.gain.value=0;
  fx.o1.connect(fx.lp);fx.o2.connect(fx.lp);fx.lp.connect(fx.eng);fx.eng.connect(out);fx.o1.start();fx.o2.start();
  fx.nitroG=noise('bandpass',1400,.8);fx.skidG=noise('bandpass',2800,7);fx.offG=noise('lowpass',350,.7);fx.out=out;
}
function blip(freq,len=.03,vol=.18,type='square'){
  if(!fx.on||!fx.ctx)return;const c=fx.ctx,o=c.createOscillator(),g=c.createGain(),t=c.currentTime;
  o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(Math.max(40,freq*.6),t+len);
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+len);o.connect(g);g.connect(fx.out);o.start(t);o.stop(t+len+.02);
}
function crash(){vibrate([70,30,90]);blip(120,.35,.5,'sawtooth');blip(60,.45,.5,'sine');}
function setFx(on){fx.on=on;try{localStorage.setItem('apex-fx',on?'1':'0');}catch{}$('sound').classList.toggle('off',!on);if(!on&&fx.ctx){fx.eng.gain.value=0;fx.nitroG.gain.value=0;fx.skidG.gain.value=0;fx.offG.gain.value=0;}else audioInit();}
// Runs ~12x a second: engine hum follows the car's real speed, rumble follows speed and nitro.
let rumbleAt=0;
setInterval(()=>{
  if(!fx.on||!conn?.open||document.hidden)return;
  const playing=race.mode==='playing',sp=race.speed,t=fx.ctx?.currentTime||0,set=(g,v)=>g&&g.gain.setTargetAtTime(v,t,.06);
  if(fx.ctx){
    const run=playing||race.mode==='countdown';
    fx.o1.frequency.setTargetAtTime(48+sp*2.7,t,.08);fx.o2.frequency.setTargetAtTime(24+sp*1.35,t,.08);fx.lp.frequency.setTargetAtTime(260+sp*11+(buttons.accelerate?220:0),t,.08);
    set(fx.eng,run?(buttons.accelerate?.2:.08):0);
    set(fx.nitroG,playing&&race.nitroOn?.3:0);
    set(fx.skidG,playing&&((buttons.brake&&sp>15)||(buttons.handbrake&&sp>10)||(Math.abs(buttons.steer)>.75&&sp>55))?.1:0);
  }
  if(!playing||!navigator.vibrate)return;
  const now=Date.now();
  if(race.nitroOn){if(now-rumbleAt>90){navigator.vibrate(38);rumbleAt=now;lastVibrate=now;}}                       // nitro: hard continuous kick
  else if(buttons.accelerate&&sp>4){if(now-rumbleAt>Math.max(70,190-sp*1.4)){navigator.vibrate(Math.min(16,4+sp/6));rumbleAt=now;lastVibrate=now;}} // engine rumble grows with speed
  else if(buttons.brake&&sp>15){if(now-rumbleAt>110){navigator.vibrate(12);rumbleAt=now;lastVibrate=now;}}
},80);
function send(){if(conn?.open)conn.send({type:'input',buttons:{...buttons}});}
function command(type){if(conn?.open){conn.send({type});vibrate(20);}}
function online(ok){$('offline').hidden=ok;if(!ok){restart.hidden=true;$('lobby').hidden=true;releaseAll();}}
// Keeps trying, so a game refresh or a short network drop recovers by itself.
let blocked=false;
function notice(text){const n=$('notice');n.textContent=text||'';n.hidden=!text;}
function reconnect(){clearTimeout(retry);if(blocked)return;online(false);if(hostId)retry=setTimeout(connect,2000);}
function connect(){
  if(!hostId){online(false);notice('Scan the game QR code again');return;}
  if(!window.Peer){online(false);clearTimeout(retry);retry=setTimeout(connect,1000);return;}
  if(peer)peer.destroy();
  const me=peer=new Peer(undefined,window.APEX_PEER||{debug:1});
  clearTimeout(retry);retry=setTimeout(()=>{if(me===peer&&!conn?.open)connect();},12000);
  me.on('open',()=>{
    const link=conn=me.connect(hostId,{reliable:true,serialization:'json',metadata:{player,id:deviceId}});
    link.on('open',()=>{clearTimeout(retry);blocked=false;notice('');online(true);vibrate(40);});
    link.on('data',onData);
    link.on('close',()=>{if(me===peer)reconnect();});
    link.on('error',()=>{if(me===peer)reconnect();});
  });
  me.on('error',()=>{if(me===peer)reconnect();});
}
// 2 player mode: the game owns the choice, the phone only shows it and asks for changes.
function showLobby(data){
  lobby=data;
  if($('lobby').hidden){releaseAll();$('lobby').hidden=false;restart.hidden=true;}
  $('lobby-player').textContent='PLAYER '+data.player;$('car-name').textContent=data.carName;
  const box=$('swatches');
  if(box.childElementCount!==data.colors.length)box.replaceChildren(...data.colors.map((c,i)=>{const b=document.createElement('button');b.type='button';b.style.background=c;b.setAttribute('aria-label','Colour '+(i+1));b.onclick=()=>pick(lobby.car,i);return b;}));
  [...box.children].forEach((b,i)=>b.classList.toggle('on',i===data.color));
  box.style.visibility=data.paintable?'visible':'hidden';
  $('ready').textContent=data.ready?'Ready ✓ (waiting)':'Ready';$('ready').classList.toggle('on',data.ready);
}
function pick(car,color){if(conn?.open){conn.send({type:'pick',car,color});vibrate(20);}}
$('car-prev').onclick=()=>lobby&&pick((lobby.car+(lobby.count||5)-1)%(lobby.count||5),lobby.color);
$('car-next').onclick=()=>lobby&&pick((lobby.car+1)%(lobby.count||5),lobby.color);
$('ready').onclick=()=>{if(lobby&&conn?.open){conn.send({type:'ready',ready:!lobby.ready});vibrate(30);}};
const BUSY={'seat-taken':'Another phone is already driving this car','one-phone-one-car':'One phone can drive only one car. Use another phone for the other car','wrong-link':'Wrong QR code. Scan the code on the game screen again'};
function onData(data){
  if(data?.type==='busy'){blocked=true;clearTimeout(retry);notice((BUSY[data.reason]||'Could not connect')+' (tap to retry)');return;}
  if(data?.type==='lobby'){showLobby(data);return;}
  if(data?.type!=='raceState')return;
  $('lobby').hidden=true;
  const prev=race.speed,sp=Number(data.speed)||0;
  if(data.mode==='playing'&&prev-sp>9&&!buttons.brake&&!buttons.handbrake)crash();
  Object.assign(race,{mode:data.mode,speed:sp,nitroOn:!!data.nitroOn,nitro:data.nitro});
  const over=data.mode==='gameover'||data.mode==='finished';
  if(over&&restart.hidden)vibrate(120);
  restart.hidden=!(over||data.mode==='paused');
  $('marker').style.left=(data.progress||0)*100+'%';
  document.querySelector('.nitro').classList.toggle('empty',data.nitro<4);
}
setInterval(send,40);
document.querySelectorAll('[data-control]').forEach(el=>{
  const name=el.dataset.control;
  const set=on=>{buttons[name]=on;el.classList.toggle('pressed',on);if(on){audioInit();vibrate(name==='nitro'?[25,20,45]:name==='handbrake'?[40,20,20]:name==='left'||name==='right'?14:10);blip({nitro:300,handbrake:180,brake:220,accelerate:420}[name]||520,name==='nitro'?.12:.03);}send();};
  el.addEventListener('pointerdown',e=>{e.preventDefault();el.setPointerCapture?.(e.pointerId);held[name]=e.pointerId;set(true);});
  const release=e=>{if(held[name]!==e.pointerId)return;delete held[name];set(false);};
  ['pointerup','pointercancel','lostpointercapture'].forEach(t=>el.addEventListener(t,release));
});
// Steering wheel: grab anywhere and turn it round like a real one.
const pointerAngle=e=>{const r=zone.getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)*180/Math.PI;};
function setWheel(a){
  const notch=Math.round(a/20)!==Math.round(angle/20);
  angle=Math.max(-MAX,Math.min(MAX,a));wheel.style.transform=`rotate(${angle}deg)`;
  const steer=Math.abs(angle)<4?0:angle/(MAX*.8);
  buttons.steer=Math.max(-1,Math.min(1,steer));buttons.left=buttons.steer<-.35;buttons.right=buttons.steer>.35;
  zone.setAttribute('aria-valuenow',String(Math.round(buttons.steer*100)));
  if(notch&&wheelPointer!==null){vibrate(7);blip(650+angle*2,.02,.1);}
}
function springBack(){angle*=.78;if(Math.abs(angle)<1)angle=0;setWheel(angle);if(angle)spring=requestAnimationFrame(springBack);else send();}
zone.addEventListener('pointerdown',e=>{e.preventDefault();cancelAnimationFrame(spring);wheelPointer=e.pointerId;grabAngle=pointerAngle(e);zone.setPointerCapture?.(e.pointerId);vibrate();});
zone.addEventListener('pointermove',e=>{if(e.pointerId!==wheelPointer)return;const now=pointerAngle(e);let d=now-grabAngle;if(d>180)d-=360;if(d<-180)d+=360;grabAngle=now;setWheel(angle+d);send();});
const drop=e=>{if(e.pointerId!==wheelPointer)return;wheelPointer=null;cancelAnimationFrame(spring);springBack();};
['pointerup','pointercancel','lostpointercapture'].forEach(t=>zone.addEventListener(t,drop));
function releaseAll(){
  Object.keys(buttons).forEach(k=>buttons[k]=k==='steer'?0:false);Object.keys(held).forEach(k=>delete held[k]);
  document.querySelectorAll('.pressed').forEach(el=>el.classList.remove('pressed'));
  cancelAnimationFrame(spring);wheelPointer=null;slidePointer=null;angle=0;wheel.style.transform='rotate(0deg)';if(typeof thumb!=='undefined')thumb.style.left='50%';send();
}
// Slide steering: the finger position on the strip IS the steering, so full lock is one swipe away.
const slide=$('slide-zone'),thumb=$('slide-thumb');let slidePointer=null;
let lastTick=0;
function slideTo(x){x=Math.max(-1,Math.min(1,x));const step=Math.round(x*5);if(step!==lastTick){lastTick=step;if(slidePointer!==null){vibrate(7);blip(700+step*40,.02,.1);}}const dz=Math.abs(x)<.06?0:x;buttons.steer=dz;buttons.left=dz<-.35;buttons.right=dz>.35;thumb.style.left=(50+x*42)+'%';}
function slideFromEvent(e){const r=slide.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  const f=[x,y,1-x,1-y][rotation/90]; // the pad may be turned, so measure along its own left-to-right axis
  slideTo((f-.5)/.42);}
slide.addEventListener('pointerdown',e=>{e.preventDefault();slidePointer=e.pointerId;slide.setPointerCapture?.(e.pointerId);slideFromEvent(e);vibrate();send();});
slide.addEventListener('pointermove',e=>{if(e.pointerId!==slidePointer)return;slideFromEvent(e);send();});
const slideDrop=e=>{if(e.pointerId!==slidePointer)return;slidePointer=null;slideTo(0);send();};
['pointerup','pointercancel','lostpointercapture'].forEach(t=>slide.addEventListener(t,slideDrop));
const MODES=['arrows','wheel','slide'];let mode='arrows';
function setMode(m){releaseAll();mode=m;slideTo(0);pad.classList.toggle('wheel-mode',m!=='arrows');pad.classList.toggle('slide-mode',m==='slide');zone.hidden=m!=='wheel';slide.hidden=m!=='slide';$('arrows').hidden=m!=='arrows';try{localStorage.setItem('apex-mode',m);}catch{}}
const tap=(el,fn)=>el.addEventListener('pointerdown',e=>{e.preventDefault();el.classList.add('pressed');setTimeout(()=>el.classList.remove('pressed'),150);vibrate();fn();});
document.addEventListener('pointerdown',audioInit,{passive:true});
setFx(fx.on);
tap($('sound'),()=>setFx(!fx.on));
tap($('swap'),()=>setMode(MODES[(MODES.indexOf(mode)+1)%MODES.length]));
$('notice').addEventListener('pointerdown',()=>{blocked=false;notice('');connect();});
tap($('pause'),()=>command('pause'));
tap($('camera'),()=>command('camera'));
restart.addEventListener('click',()=>command('restart'));
// ---- Layout: fits any phone, and the lock button keeps the pad still while the phone turns. ----
let rotation=0,lockAt=null; // lockAt = pad direction fixed to the phone's body, in degrees
try{const v=localStorage.getItem('apex-lock');if(v!==null&&v!=='')lockAt=Number(v);}catch{}
function screenAngle(){
  const a=screen.orientation&&typeof screen.orientation.angle==='number'?screen.orientation.angle:Number(window.orientation)||0;
  return((Math.round(a/90)*90)%360+360)%360;
}
const probe=document.body.appendChild(Object.assign(document.createElement('div'),{className:'safe-probe'}));
function layout(){
  const W=document.documentElement.clientWidth||innerWidth,H=innerHeight;
  const cs=getComputedStyle(probe),top=parseFloat(cs.paddingTop)||0,right=parseFloat(cs.paddingRight)||0,bottom=parseFloat(cs.paddingBottom)||0,left=parseFloat(cs.paddingLeft)||0;
  const aw=W-left-right,ah=H-top-bottom;
  const next=lockAt===null?(ah>aw?90:0):((lockAt-screenAngle())%360+360)%360;
  if(next!==rotation){rotation=next;releaseAll();}
  const side=rotation%180!==0,w=side?ah:aw,h=side?aw:ah,st=pad.style;
  st.width=w+'px';st.height=h+'px';st.left=left+(aw-w)/2+'px';st.top=top+(ah-h)/2+'px';
  st.transform=rotation?`rotate(${rotation}deg)`:'none';
  pad.style.setProperty('--u',Math.min(h*.01,w*.0055)+'px');
  pad.classList.toggle('compact',w/h<1.6);
}
function showLock(){const on=lockAt!==null;$('lock').classList.toggle('on',on);$('lock').setAttribute('aria-pressed',String(on));}
function setLock(on){
  lockAt=on?(screenAngle()+rotation)%360:null;
  try{localStorage.setItem('apex-lock',on?String(lockAt):'');}catch{}
  // Where the browser allows it (Android full screen), also stop the screen itself from turning.
  try{if(on)screen.orientation?.lock?.(screen.orientation.type)?.catch(()=>{});else screen.orientation?.unlock?.();}catch{}
  showLock();layout();
}
let layoutTimer=0;
const relayout=()=>{layout();clearTimeout(layoutTimer);layoutTimer=setTimeout(layout,300);}; // iOS reports the new size a little late
['resize','orientationchange'].forEach(t=>window.addEventListener(t,relayout));
window.visualViewport?.addEventListener('resize',relayout);
screen.orientation?.addEventListener?.('change',relayout);
document.addEventListener('fullscreenchange',relayout);
tap($('lock'),()=>setLock(lockAt===null));
showLock();layout();
// First touch: go full screen (not on iPhone, which has no page full screen).
document.addEventListener('pointerup',()=>{try{const p=document.documentElement.requestFullscreen?.();Promise.resolve(p).then(()=>{if(lockAt===null)return screen.orientation?.lock?.('landscape');}).catch(()=>{});}catch{}},{once:true});
// Keep the screen awake while driving.
let awake=null;
async function keepAwake(){try{if(!awake&&navigator.wakeLock&&!document.hidden){awake=await navigator.wakeLock.request('screen');awake.addEventListener('release',()=>{awake=null;});}}catch{}}
document.addEventListener('pointerdown',keepAwake);
// iOS: stop pinch zoom and rubber-band scrolling.
['gesturestart','touchmove','dblclick'].forEach(t=>document.addEventListener(t,e=>e.preventDefault(),{passive:false}));
document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseAll();else if(!conn?.open)connect();});
window.addEventListener('pagehide',()=>{releaseAll();peer?.destroy();});
try{const saved=localStorage.getItem('apex-mode')||(localStorage.getItem('apex-wheel')==='1'?'wheel':'arrows');if(MODES.includes(saved)&&saved!=='arrows')setMode(saved);}catch{}
connect();
})();
