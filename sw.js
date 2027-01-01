const CACHE='apex-run-v28';
const CORE=['./','./index.html','./controller.html','./css/game.css','./css/controller.css','./js/game.js','./js/world.js','./js/levels.js','./js/track.js','./js/carmodel.js','./js/showcars.js','./js/audio.js','./js/fx.js','./js/controller.js','./js/network.js','./js/peerconfig.js','./js/compat.js','./js/vendor/peerjs.min.js','./js/vendor/qrcode.min.js','./versus.html','./css/versus.css','./js/versus.js','./manifest.webmanifest','./assets/icon.svg','./assets/apex-logo.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)));});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
