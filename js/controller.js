(()=>{'use strict';
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),hostId=params.get('peer'),player=params.get('p'); // p is set only in 2 player mode
let deviceId=Math.random().toString(36).slice(2),lobby=null;
try{deviceId=sessionStorage.getItem('apex-device')||deviceId;sessionStorage.setItem('apex-device',deviceId);}catch{}
const pad=$('pad'),zone=$('wheel-zone'),wheel=$('wheel'),restart=$('restart');
let peer=null,conn=null,retry=null,lastVibrate=0,wheelPointer=null,grabAngle=0,angle=0,spring=0;
const MAX=120;
const buttons={left:false,right:false,accelerate:false,brake:false,nitro:false,handbrake:false,steer:0};
const held={};
function vibrate(ms=10){if(navigator.vibrate&&Date.now()-lastVibrate>60){navigator.vibrate(ms);lastVibrate=Date.now();}}
function send(){if(conn?.open)conn.send({type:'input',buttons:{...buttons}});}
function command(type){if(conn?.open){conn.send({type});vibrate(20);}}
function online(ok){$('offline').hidden=ok;if(!ok){restart.hidden=true;$('lobby').hidden=true;releaseAll();}}
// Keeps trying, so a game refresh or a short network drop recovers by itself.
function reconnect(){clearTimeout(retry);online(false);if(hostId)retry=setTimeout(connect,2000);}
function connect(){
  if(!hostId||!window.Peer){online(false);return;}
  if(peer)peer.destroy();
  const me=peer=new Peer(undefined,{debug:1});
  clearTimeout(retry);retry=setTimeout(()=>{if(me===peer&&!conn?.open)connect();},12000);
  me.on('open',()=>{
    const link=conn=me.connect(hostId,{reliable:true,serialization:'json',metadata:{player,id:deviceId}});
    link.on('open',()=>{clearTimeout(retry);online(true);vibrate(40);});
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
$('car-prev').onclick=()=>lobby&&pick((lobby.car+4)%5,lobby.color);
$('car-next').onclick=()=>lobby&&pick((lobby.car+1)%5,lobby.color);
$('ready').onclick=()=>{if(lobby&&conn?.open){conn.send({type:'ready',ready:!lobby.ready});vibrate(30);}};
function onData(data){
  if(data?.type==='lobby'){showLobby(data);return;}
  if(data?.type!=='raceState')return;
  $('lobby').hidden=true;
  const over=data.mode==='gameover'||data.mode==='finished';
  if(over&&restart.hidden)vibrate(120);
  restart.hidden=!(over||data.mode==='paused');
  $('marker').style.left=(data.progress||0)*100+'%';
  document.querySelector('.nitro').classList.toggle('empty',data.nitro<4);
}
setInterval(send,40);
document.querySelectorAll('[data-control]').forEach(el=>{
  const name=el.dataset.control;
  const set=on=>{buttons[name]=on;el.classList.toggle('pressed',on);if(on)vibrate();send();};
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
  if(notch&&wheelPointer!==null)vibrate(6);
}
function springBack(){angle*=.78;if(Math.abs(angle)<1)angle=0;setWheel(angle);if(angle)spring=requestAnimationFrame(springBack);else send();}
zone.addEventListener('pointerdown',e=>{e.preventDefault();cancelAnimationFrame(spring);wheelPointer=e.pointerId;grabAngle=pointerAngle(e);zone.setPointerCapture?.(e.pointerId);vibrate();});
zone.addEventListener('pointermove',e=>{if(e.pointerId!==wheelPointer)return;const now=pointerAngle(e);let d=now-grabAngle;if(d>180)d-=360;if(d<-180)d+=360;grabAngle=now;setWheel(angle+d);send();});
const drop=e=>{if(e.pointerId!==wheelPointer)return;wheelPointer=null;cancelAnimationFrame(spring);springBack();};
['pointerup','pointercancel','lostpointercapture'].forEach(t=>zone.addEventListener(t,drop));
function releaseAll(){
  Object.keys(buttons).forEach(k=>buttons[k]=k==='steer'?0:false);Object.keys(held).forEach(k=>delete held[k]);
  document.querySelectorAll('.pressed').forEach(el=>el.classList.remove('pressed'));
  cancelAnimationFrame(spring);wheelPointer=null;angle=0;wheel.style.transform='rotate(0deg)';send();
}
function setMode(wheelMode){releaseAll();pad.classList.toggle('wheel-mode',wheelMode);zone.hidden=!wheelMode;$('arrows').hidden=wheelMode;try{localStorage.setItem('apex-wheel',wheelMode?'1':'0');}catch{}}
const tap=(el,fn)=>el.addEventListener('pointerdown',e=>{e.preventDefault();el.classList.add('pressed');setTimeout(()=>el.classList.remove('pressed'),150);vibrate();fn();});
tap($('swap'),()=>setMode(zone.hidden));
tap($('pause'),()=>command('pause'));
tap($('camera'),()=>command('camera'));
restart.addEventListener('click',()=>command('restart'));
document.addEventListener('pointerdown',()=>{try{const p=document.documentElement.requestFullscreen?.();Promise.resolve(p).then(()=>screen.orientation?.lock?.('landscape')).catch(()=>{});}catch{}},{once:true});
document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseAll();else if(!conn?.open)connect();});
window.addEventListener('pagehide',()=>{releaseAll();peer?.destroy();});
try{if(localStorage.getItem('apex-wheel')==='1')setMode(true);}catch{}
connect();
})();
