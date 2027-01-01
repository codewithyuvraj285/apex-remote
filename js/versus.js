// Two or three player split-screen race (versus.html?players=3). Single player lives in game.js and does not use this file.
import { RoadFrame, RACE_LENGTH, ROAD_HALF, LANES, curvature } from './track.js';
import { level } from './levels.js';
import { RaceAudio } from './audio.js';
import { createFx, newWreck, stepWreck, poseWreck, HARD_HIT } from './fx.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const clock_ = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const audio = new RaceAudio();
const CARS = [{ id: 'vesta', name: 'Apex Vesta', show: true }, { id: 'riviera', name: 'Apex Riviera Open', show: true }, { id: 'marauder', name: 'Apex Marauder', show: true }, { id: 'super', name: 'Supercar' }, { id: 'gmc', name: 'GMC Sierra' }, { id: 'sport', name: 'Sport' }, { id: 'sedan', name: 'Sedan' }, { id: 'suv', name: 'SUV' }];
const COUNT = new URLSearchParams(location.search).get('players') === '3' ? 3 : 2;
const COLORS = ['#1e78ff', '#e0243a', '#14a866'];
const START_LAT = COUNT === 3 ? [-5, 0, 5] : [-4, 4], PARK_LAT = COUNT === 3 ? [-6.5, 0, 6.5] : [-5, 5];
const ORDINAL = ['1st', '2nd', '3rd'];
const TRAFFIC_SPEED = 30, CAMERA_MODES = ['cinematic', 'close', 'hood'];
const FINISH_WAIT = 40; // seconds the others get after the winner finishes

let THREE, scene, renderer, clock, world, fx3d, gmcModel = null, PAINTS = [], peer = null;
const race = { mode: 'loading', modeTime: 0, time: 0, count: 0, traffic: [], firstFinish: null };

const players = Array.from({ length: COUNT }, (_, i) => i).map(i => ({
  i, conn: null, deviceId: null, lastSeen: 0, url: '', remote: {}, keys: {}, tapped: {},
  car: i, color: [0, 1, 5][i], ready: false, mesh: null, frame: new RoadFrame(), camera: null,
  camPos: { x: 0, y: 3, z: 8 }, camAim: { x: 0, y: 1, z: -8 }, camSnap: true, cameraMode: 0, ui: {}
}));
const linked = p => !!p.conn?.open;

// ---------- lobby and HUD markup ----------
document.body.classList.add('p' + COUNT);
document.title = `APEX — ${COUNT} Players`;
document.querySelector('.progress').insertAdjacentHTML('beforeend', players.map(p => `<span class="m m${p.i + 1}" id="marker-${p.i}">${p.i + 1}</span>`).join(''));
for (const p of players) {
  const slot = document.createElement('div');
  slot.className = 'slot'; slot.style.setProperty('--c', COLORS[p.i]);
  slot.innerHTML = `<h2>PLAYER ${p.i + 1}</h2><div class="card">
    <div class="qr-frame"><div></div></div><p class="msg">Connecting…</p>
    <button class="copy">Copy link</button><strong class="car"></strong><p class="state"></p></div>`;
  $('lobby').append(slot);
  const view = document.createElement('div');
  view.className = 'view'; view.style.setProperty('--c', COLORS[p.i]);
  view.innerHTML = `<div class="tag"></div><div class="note"></div>
    <div class="dash"><div class="speed"><strong>0</strong><small>km/h</small></div>
    <div class="meter rpm"><i></i></div><div class="meter nitro"><i></i></div></div>`;
  $('views').append(view);
  const q = (root, s) => root.querySelector(s);
  p.ui = {
    card: q(slot, '.card'), qrFrame: q(slot, '.qr-frame'), qr: q(slot, '.qr-frame div'), msg: q(slot, '.msg'), copy: q(slot, '.copy'),
    car: q(slot, '.car'), state: q(slot, '.state'), tag: q(view, '.tag'), note: q(view, '.note'),
    speed: q(view, '.speed strong'), rpm: q(view, '.rpm i'), nitro: q(view, '.nitro i')
  };
  p.ui.copy.onclick = async () => { try { await navigator.clipboard.writeText(p.url); p.ui.msg.textContent = 'Link copied'; } catch { p.ui.msg.textContent = p.url; } };
}
function refreshLobby() {
  for (const p of players) {
    const on = linked(p);
    p.ui.qrFrame.hidden = on; p.ui.copy.hidden = on;
    p.ui.msg.textContent = on ? 'Phone connected ✓' : p.url ? 'Scan with your phone' : 'Connecting…';
    p.ui.car.textContent = CARS[p.car].name;
    p.ui.state.textContent = !on ? '' : p.ready ? 'READY' : 'Pick a car on your phone, then press Ready';
    p.ui.card.classList.toggle('ready', p.ready);
    sendLobby(p);
  }
}

// ---------- phones ----------
function send(p, data) { if (linked(p)) { try { p.conn.send(data); } catch (e) { console.warn(e); } } }
function sendLobby(p) {
  if (race.mode !== 'lobby') return;
  send(p, { type: 'lobby', player: p.i + 1, carName: CARS[p.car].name, car: p.car, color: p.color, colors: PAINTS.map(c => '#' + c.toString(16).padStart(6, '0')), count: CARS.length, paintable: CARS[p.car].id !== 'gmc' && !CARS[p.car].show, ready: p.ready });
}
function accept(conn) {
  const p = players[Number(conn.metadata?.player) - 1];
  const id = conn.metadata?.id || conn.peer;
  const refuse = reason => conn.on('open', () => { try { conn.send({ type: 'busy', reason }); } catch {} setTimeout(() => conn.close(), 300); });
  if (!p) { refuse('wrong-link'); return; }
  // A second phone cannot take a seat that is in use. The same phone, or a silent one, can be replaced.
  if (linked(p) && p.deviceId !== id && performance.now() - p.lastSeen < 3000) { refuse('seat-taken'); return; }
  // One phone = one car: a phone that already drives another car cannot take this seat as well.
  if (players.some(q => q !== p && linked(q) && q.deviceId === id && performance.now() - q.lastSeen < 3000)) { refuse('one-phone-one-car'); return; }
  const old = p.conn; p.conn = conn; p.deviceId = id; p.lastSeen = performance.now();
  if (old && old !== conn) old.close();
  conn.on('open', () => { if (conn !== p.conn) return; refreshLobby(); showPauseQr(); });
  conn.on('data', data => { if (conn === p.conn && data) onData(p, data); });
  conn.on('close', () => lost(p, conn));
  conn.on('error', () => lost(p, conn));
}
function lost(p, conn) {
  if (conn !== p.conn) return;
  p.conn = null; p.remote = {}; p.ready = false;
  if (['countdown', 'playing'].includes(race.mode)) pause(`Player ${p.i + 1} disconnected`);
  refreshLobby(); showPauseQr();
}
function onData(p, data) {
  p.lastSeen = performance.now();
  if (data.type === 'input') {
    const next = data.buttons || {};
    for (const name in next) if (next[name] === true && !p.remote[name]) p.tapped[name] = true; // keep quick taps on slow TVs
    p.remote = next;
  }
  else if (data.type === 'pick' && race.mode === 'lobby') {
    const car = Math.trunc(data.car), color = Math.trunc(data.color);
    if (!CARS[car] || PAINTS[color] === undefined) return;
    Object.assign(p, { car, color, ready: false }); buildCar(p); refreshLobby();
  } else if (data.type === 'ready' && race.mode === 'lobby') {
    p.ready = !!data.ready; audio.countdown(false); refreshLobby();
    if (players.every(q => linked(q) && q.ready)) startRace();
  } else if (data.type === 'pause') togglePause();
  else if (data.type === 'restart' && ['paused', 'finished'].includes(race.mode)) startRace();
  else if (data.type === 'camera') { p.cameraMode = (p.cameraMode + 1) % CAMERA_MODES.length; }
}
function startHost() {
  const fail = text => { for (const p of players) p.ui.msg.textContent = text; };
  if (!window.Peer) { fail('Could not load PeerJS. Check your internet and refresh.'); return; }
  peer = new window.Peer(undefined, window.APEX_PEER || { debug: 1 });
  peer.on('open', id => {
    const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, '');
    for (const p of players) {
      p.url = `${base}controller.html?peer=${encodeURIComponent(id)}&p=${p.i + 1}`;
      if (window.QRCode) { p.ui.qr.innerHTML = ''; new window.QRCode(p.ui.qr, { text: p.url, width: 144, height: 144, colorDark: '#101827', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M }); }
    }
    refreshLobby();
  });
  peer.on('connection', accept);
  peer.on('error', () => fail('Connection problem. Refresh and try again.'));
  peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
}

// ---------- screens ----------
function setMode(mode) { race.mode = mode; race.modeTime = 0; }
function screens(id) {
  for (const s of ['pause-screen', 'gameover-screen']) $(s).hidden = s !== id;
  $('lobby').hidden = race.mode !== 'lobby';
  const inRace = ['countdown', 'playing', 'paused'].includes(race.mode);
  $('hud').hidden = !inRace; $('pause-btn').hidden = !inRace || race.mode === 'paused';
  $('back-btn').hidden = race.mode !== 'lobby';
}
function toLobby() {
  setMode('lobby'); resetRace(); banner('');
  for (const p of players) p.ready = false;
  screens(); refreshLobby();
}
function startRace() {
  if (!players.every(linked)) { toLobby(); return; }
  audio.unlock(); resetRace(); setMode('countdown'); screens(); banner('');
}
function pause(title = 'Paused') {
  if (!['countdown', 'playing'].includes(race.mode)) return;
  race.resume = { mode: race.mode, time: race.modeTime };
  setMode('paused'); $('pause-title').textContent = title; screens('pause-screen'); showPauseQr();
}
function resume() {
  if (race.mode !== 'paused' || !players.every(linked)) return;
  setMode(race.resume.mode); race.modeTime = race.resume.time; screens();
}
function togglePause() { race.mode === 'paused' ? resume() : pause(); }
function showPauseQr() {
  const box = $('pause-qr'), p = players.find(q => !linked(q));
  box.innerHTML = '';
  $('resume-btn').disabled = !!p;
  if (race.mode === 'paused' && p && p.url && window.QRCode) new window.QRCode(box, { text: p.url, width: 144, height: 144 });
}
let bannerTimer = 0;
function banner(text, seconds = 1) { $('banner').textContent = text; bannerTimer = seconds; }

// ---------- cars ----------
function marker(p) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = COLORS[p.i]; g.fillRect(16, 8, 96, 48);
  g.fillStyle = '#fff'; g.font = '800 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P' + (p.i + 1), 64, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false }));
  sprite.scale.set(1.5, .75, 1); sprite.position.set(0, 2.9, 0); return sprite;
}
function gmcCar() {
  const g = new THREE.Group(), model = gmcModel.clone(true);
  g.add(model);
  for (const x of [-.75, .75]) { g.add(world.glow(0xff1525, .7, x, 1.05, 2.3)); g.add(world.glow(0xfff0c0, .9, x, 1, -2.3)); }
  g.userData.wheels = [];
  return g;
}
function buildCar(p) {
  if (p.mesh) { fx3d.repair(p.body); scene.remove(p.mesh); }
  const id = CARS[p.car].id;
  p.mesh = new THREE.Group();
  p.body = CARS[p.car].show ? world.makeShowcar(id) : id === 'gmc' && gmcModel ? gmcCar() : world.makeCar(id === 'gmc' ? 'suv' : id, PAINTS[p.color], true);
  p.tag = marker(p);
  p.mesh.add(p.body, p.tag); scene.add(p.mesh);
}

// ---------- loading ----------
function setLoad(percent, label) {
  $('loading-bar').style.width = percent + '%'; $('loading-percent').textContent = Math.round(percent) + '%';
  if (label) $('loading-status').textContent = label;
}
function loadGmc(GLTFLoader) {
  return new Promise(resolve => {
    new GLTFLoader().load('./assets/gmc_sierra.glb', gltf => {
      const model = gltf.scene;
      const solid = o => o.isMesh && o.geometry.attributes.position.count > 4; // skip the baked ground shadow
      model.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = solid(o);
        for (const m of [].concat(o.material)) { m.envMapIntensity = 1.25; if ('roughness' in m) m.roughness = Math.min(m.roughness, .8); }
      });
      model.rotation.set(0, Math.PI, 0); model.updateMatrixWorld(true);
      const bounds = () => { const box = new THREE.Box3(); model.traverse(o => { if (solid(o)) box.expandByObject(o); }); return box; };
      const size = bounds().getSize(new THREE.Vector3()), footprint = Math.max(size.x, size.z);
      if (!(footprint > .01)) { resolve(null); return; }
      model.scale.setScalar(4.6 / footprint); model.updateMatrixWorld(true);
      const box = bounds(), center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      resolve(model);
    }, xhr => { if (xhr.lengthComputable) setLoad(Math.min(92, 20 + xhr.loaded / xhr.total * 72), 'Loading cars'); },
    () => resolve(null));
  });
}
async function init() {
  setLoad(5, 'Loading engine');
  const [three, loader, worldModule] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'),
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js'),
    import('./world.js')
  ]);
  THREE = three; PAINTS = worldModule.PAINTS;
  setLoad(15, 'Building track');
  scene = new THREE.Scene();
  renderer = new THREE.WebGLRenderer({ antialias: !window.APEX_LITE, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = !window.APEX_LITE; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  $('game-root').replaceChildren(renderer.domElement);
  world = worldModule.createWorld(THREE, scene, renderer);
  fx3d = createFx(THREE, scene);
  const styles = ['sport', 'sedan', 'suv'];
  race.traffic = Array.from({ length: 30 }, (_, i) => {
    const mesh = world.makeCar(styles[i % 3], PAINTS[i % PAINTS.length]); mesh.visible = false; scene.add(mesh);
    return { mesh, color: PAINTS[i % PAINTS.length], active: false, s: 0, lat: 0, wreck: null };
  });
  for (const p of players) p.camera = new THREE.PerspectiveCamera(58, 1, .1, 1500);
  gmcModel = window.APEX_LITE ? null : await loadGmc(loader.GLTFLoader); // 6 MB model is too heavy for a TV
  if (!gmcModel) CARS.find(c => c.id === 'gmc').name = 'GMC (basic model)';
  players.forEach(buildCar);
  if (COUNT === 3) $('views').insertAdjacentHTML('beforeend', '<div class="board"><h3>STANDINGS</h3><ol id="board"></ol></div>');
  clock = new THREE.Clock();
  window.addEventListener('resize', resize); resize();
  $('loading-screen').hidden = true;
  toLobby(); startHost(); animate();
}
function resize() {
  renderer.setPixelRatio(window.APEX_LITE ? Math.min(1, 960 / innerWidth) : Math.min(devicePixelRatio, COUNT === 3 ? 1.1 : 1.25));
  renderer.setSize(innerWidth, innerHeight);
}

// ---------- simulation ----------
function resetRace() {
  Object.assign(race, { time: 0, count: 0, firstFinish: null });
  for (const p of players) Object.assign(p, { speed: 0, s: 0, lat: START_LAT[p.i], latVel: 0, steer: 0, nitro: 100, nitroOn: false, finish: null, safe: 0, checkpoint: 1, shake: 0, camSnap: true, note: '', noteTime: 0 });
  fx3d.reset();
  for (const p of players) { fx3d.repair(p.body); p.wreck = null; }
  for (const p of players) { p.frame.taken = new Set(); p.coins = 0; p.treeCd = 0; }
  for (const t of race.traffic) { t.active = false; t.wreck = null; t.mesh.visible = false; fx3d.repair(t.mesh); }
  for (let s = 90; s < 300; s += 70) addTraffic(s);
}
function addTraffic(s) {
  if (level().open) return;
  const t = race.traffic.find(c => !c.active);
  if (t) { fx3d.repair(t.mesh); Object.assign(t, { active: true, s, lat: LANES[Math.floor(Math.random() * LANES.length)], wreck: null }); }
}
function inputs(p) {
  const any = name => !!(p.keys[name] || p.remote[name] || p.tapped[name]);
  const left = any('left'), right = any('right');
  const analog = clamp(Number(p.remote.steer) || 0, -1, 1);
  return { accelerate: any('accelerate'), brake: any('brake'), nitro: any('nitro'), handbrake: any('handbrake'), steer: analog || (right ? 1 : 0) - (left ? 1 : 0) };
}
function note(p, text, seconds = 1) { p.note = text; p.noteTime = seconds; }
function drive(p, dt, b) {
  const nitro = b.nitro && p.nitro > 1 && p.speed > 8;
  if (nitro && !p.nitroOn) audio.nitroStart();
  p.nitroOn = nitro;
  p.nitro = clamp(p.nitro + (nitro ? -26 : 7) * dt, 0, 100);
  const offRoad = !level().open && Math.abs(p.lat) > ROAD_HALF, limit = level().limit || ROAD_HALF + 1.8;
  let target = b.accelerate ? 72 : 12, rate = b.accelerate ? .55 : .3;
  if (nitro) { target = 92; rate = .9; }
  if (b.brake) { target = 0; rate = 1.5; }
  if (b.handbrake) { target = Math.min(target, 20); rate = .8; }
  if (offRoad) target = Math.min(target, 34);
  target *= level().speed;
  p.shake = Math.max(p.shake, level().bump * p.speed / 72);
  p.speed = damp(p.speed, target, offRoad && p.speed > target ? 1.6 : rate, dt);
  p.steer = damp(p.steer, b.steer, b.steer ? 7 : 10, dt);
  const v = p.speed, grip = Math.min(1, v / 14);
  const power = 1 + clamp((v - 55) / 45, 0, .9); // more steering authority at high speed so nitro can still turn
  const wanted = p.steer * (b.handbrake ? 14 : 11) * grip * power - curvature(p.s) * v * v * .11 * (nitro ? .6 : 1);
  p.latVel = damp(p.latVel, wanted, (b.handbrake ? 3 : 7) * level().grip, dt);
  p.lat += p.latVel * dt;
  if (Math.abs(p.lat) > limit) { p.lat = Math.sign(p.lat) * limit; p.latVel = 0; p.speed *= 1 - .6 * dt; p.shake = .5; }
  p.s += v * dt;
}
// Traffic hits slow a car down instead of ending the race, so everyone stays in it.
// A hard hit destroys the car that was struck; a destroyed player is repaired after a moment.
function destroyTraffic(t, vs, away) {
  t.wreck = newWreck(t.s, t.lat, vs, away);
  fx3d.damage(t.mesh); fx3d.explode(t.s, t.lat, t.color, 1, vs); audio.explosion();
}
function destroyPlayer(p, vs, away) {
  p.wreck = newWreck(p.s, p.lat, vs, away); p.nitroOn = false;
  fx3d.damage(p.body); fx3d.explode(p.s, p.lat, PAINTS[p.color], 1.1, vs); audio.explosion(); note(p, 'DESTROYED!', 2);
}
function driveWreck(p, dt) {
  stepWreck(p.wreck, dt);
  p.s = p.wreck.s; p.lat = p.wreck.lat; p.speed = p.wreck.vs;
  fx3d.burn(p.wreck, p.s, p.lat, dt, true, p.speed);
  if (p.wreck.age < 2.6) return;
  fx3d.repair(p.body); p.wreck = null;
  p.lat = clamp(p.lat, 1 - ROAD_HALF, ROAD_HALF - 1); p.latVel = 0; p.speed = 12; p.safe = 2.5; p.camSnap = true;
}
function collisions() {
  for (const p of players) {
    if (p.finish !== null || p.safe > 0 || p.wreck) continue;
    const hit = race.traffic.find(t => t.active && !t.wreck && Math.abs(t.s - p.s) < 4.3 && Math.abs(t.lat - p.lat) < 2);
    if (!hit) continue;
    const away = hit.lat >= p.lat ? 1 : -1;
    if (p.speed - TRAFFIC_SPEED + Math.abs(p.latVel) * 1.2 >= HARD_HIT) { destroyTraffic(hit, Math.max(8, p.speed * .75), away); note(p, 'SMASH!'); }
    else { audio.bump(); note(p, 'BUMP'); }
    p.speed = Math.min(p.speed * .35, 18); p.safe = 2; p.shake = 1; p.latVel = -away * 5;
  }
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) bump(players[i], players[j]);
}
function bump(a, b) {
  if (a.wreck || b.wreck || a.safe > 0 || b.safe > 0) return;
  if (a.finish !== null || b.finish !== null || Math.abs(a.s - b.s) >= 4.4 || Math.abs(a.lat - b.lat) >= 1.9) return;
  const side = a.lat <= b.lat ? -1 : 1, overlap = 1.9 - Math.abs(a.lat - b.lat);
  const [rear, front] = a.s < b.s ? [a, b] : [b, a];
  if (rear.speed - front.speed >= HARD_HIT) { // rammed from behind at high speed
    destroyPlayer(front, rear.speed * .7, front.lat >= rear.lat ? 1 : -1);
    rear.speed *= .5; rear.safe = 1.5; rear.shake = 1;
    return;
  }
  a.lat += side * overlap / 2; b.lat -= side * overlap / 2;
  a.latVel = side * 3; b.latVel = -side * 3;
  if (rear.speed > front.speed) { const mean = (rear.speed + front.speed) / 2; rear.speed = mean - 1; front.speed = mean + 1; }
  a.shake = b.shake = .4;
}
function pileUp() {
  for (const w of race.traffic) {
    if (!w.active || !w.wreck) continue;
    for (const t of race.traffic) {
      if (!t.active || t.wreck || Math.abs(t.s - w.s) >= 4.6 || Math.abs(t.lat - w.lat) >= 2.2) continue;
      const away = t.lat >= w.lat ? 1 : -1;
      if (Math.abs(w.wreck.vs - TRAFFIC_SPEED) > 10) { destroyTraffic(t, (w.wreck.vs + TRAFFIC_SPEED) / 2, away); w.wreck.vs *= .6; }
      else t.lat = clamp(t.lat + away * 2.3, 1 - ROAD_HALF, ROAD_HALF - 1);
    }
  }
}
function moveTraffic(dt) {
  const last = Math.min(...players.map(p => p.s)), lead = Math.max(...players.map(p => p.s));
  let newest = 0;
  for (const t of race.traffic) {
    if (!t.active) continue;
    if (t.wreck) {
      stepWreck(t.wreck, dt); t.s = t.wreck.s; t.lat = t.wreck.lat;
      if (t.wreck.age < 7) fx3d.burn(t.wreck, t.s, t.lat, dt, true, t.wreck.vs);
    } else t.s += TRAFFIC_SPEED * dt;
    if (t.s < last - 45) t.active = false; else newest = Math.max(newest, t.s);
  }
  if (lead + 320 - newest > Math.max(65, 110 - lead / 60)) addTraffic(lead + 320);
}
const order = () => [...players].sort((a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.s - a.s);
function finishRace() {
  setMode('finished');
  const ranked = order();
  $('result-title').textContent = `Player ${ranked[0].i + 1} wins! 🏆`;
  $('result-list').innerHTML = ranked.map((p, i) => `${i + 1}. Player ${p.i + 1} · ${CARS[p.car].name} · ${p.finish !== null ? clock_(p.finish) : Math.floor(p.s) + ' m'}`).join('<br>');
  screens('gameover-screen');
}
function update(dt) {
  race.modeTime += dt;
  if (race.mode !== 'paused') fx3d.step(dt);
  if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) $('banner').textContent = '';
  if (race.mode === 'countdown') {
    const n = Math.floor(race.modeTime) + 1;
    if (n !== race.count && n <= 3) { race.count = n; banner(String(4 - n), .9); audio.countdown(false); }
    if (race.modeTime >= 3) { banner('GO', .8); audio.countdown(true); setMode('playing'); }
  } else if (race.mode === 'playing') {
    race.time += dt;
    for (const p of players) {
      p.safe -= dt; p.noteTime -= dt; p.shake = Math.max(0, p.shake - dt * 2);
      if (p.finish !== null) { p.speed = damp(p.speed, 0, .8, dt); p.s += p.speed * dt; p.lat = damp(p.lat, PARK_LAT[p.i], 1, dt); p.latVel = 0; p.steer = 0; continue; }
      if (p.wreck) { driveWreck(p, dt); continue; }
      drive(p, dt, inputs(p));
      world.emitDust('p' + p.i, p.s, p.lat, p.speed);
      for (const kind of world.collect(p.frame, p.s, p.lat)) {
        if (kind === 'nitro') { p.nitro = Math.min(100, p.nitro + 40); note(p, '+40 NITRO', .8); } else { p.coins++; p.nitro = Math.min(100, p.nitro + 5); note(p, '\u25CF ' + p.coins, .6); }
        audio.checkpoint();
      }
      if ((p.treeCd -= dt) <= 0) {
        const tree = world.hitTree(p.s, p.lat);
        if (tree) { p.treeCd = .6; p.speed *= .35; p.latVel = (p.lat >= tree.lat ? 1 : -1) * 7; p.shake = .9; note(p, 'CRASH!', .6); }
      }
      if (p.checkpoint < 4 && p.s >= RACE_LENGTH * p.checkpoint / 4) { p.checkpoint++; audio.checkpoint(); note(p, 'CHECKPOINT'); }
      if (p.s >= RACE_LENGTH) {
        p.finish = race.time; race.firstFinish ??= race.time; audio.finish();
        note(p, race.firstFinish === race.time ? 'FINISH! 🏆' : 'FINISH!', 1e9);
      }
    }
    moveTraffic(dt); collisions(); pileUp();
    if (players.every(p => p.finish !== null) || (race.firstFinish !== null && race.time - race.firstFinish > FINISH_WAIT)) finishRace();
  } else if (race.mode === 'finished') {
    for (const p of players) { p.speed = damp(p.speed, 0, .8, dt); p.s += p.speed * dt; }
  }
}

// ---------- drawing ----------
const spot = {}, look = {}, from = {};
function cameraStep(p, dt) {
  const v = p.speed, mode = CAMERA_MODES[p.cameraMode];
  let rate = 6, fov = 60 + v * .2 + (p.nitroOn ? 7 : 0);
  let eye = [-8.6 - v * .012, p.lat * .9, 3.25], aim = [13, p.lat * .65, 1.1];
  if (mode === 'close') { eye = [-6.2, p.lat, 2.35]; aim = [12, p.lat * .85, 1.1]; }
  if (mode === 'hood') { eye = [.4, p.lat, 2.25]; aim = [22, p.lat * .9, 1.1]; rate = 30; fov += 8; }
  if (race.mode === 'lobby') { // slow orbit so each player can see the car they picked
    const angle = race.modeTime * .5 + p.i * 2;
    eye = [-Math.cos(angle) * 8, p.lat - Math.sin(angle) * 8, 2.6]; aim = [0, p.lat, .6]; fov = 50; rate = 20;
  }
  if (!level().open) eye[1] = clamp(eye[1], -16, 16);
  p.frame.at(eye[0], eye[1], from); p.frame.at(aim[0], aim[1], look);
  const k = p.camSnap ? 1 : 1 - Math.exp(-rate * dt); p.camSnap = false;
  p.camPos.x += (from.x - p.camPos.x) * k; p.camPos.y += (eye[2] - p.camPos.y) * k; p.camPos.z += (from.z - p.camPos.z) * k;
  p.camAim.x += (look.x - p.camAim.x) * k; p.camAim.y += (aim[2] - p.camAim.y) * k; p.camAim.z += (look.z - p.camAim.z) * k;
  const jolt = race.mode === 'playing' ? p.shake * .16 : 0;
  p.camera.position.set(p.camPos.x + (Math.random() - .5) * jolt, p.camPos.y + (Math.random() - .5) * jolt, p.camPos.z);
  p.camera.lookAt(p.camAim.x, p.camAim.y, p.camAim.z);
  p.camera.fov = damp(p.camera.fov, fov, 3, dt); p.camera.updateProjectionMatrix();
}
// The scene is re-arranged around each player and drawn once into that player's half.
function renderView(me, rect, dt) {
  me.frame.update(me.s);
  world.update(me.frame);
  for (const p of players) {
    const ds = p.s - me.s;
    p.mesh.visible = ds > -50 && ds < 360 && !(p.safe > 0 && Math.floor(p.safe * 10) % 2);
    if (p === me && CAMERA_MODES[me.cameraMode] === 'hood') p.mesh.visible = true;
    me.frame.at(ds, p.lat, spot);
    p.mesh.position.set(spot.x, 0, spot.z);
    p.mesh.rotation.set(0, -spot.h - Math.atan2(p.latVel, Math.max(18, p.speed)) * .7 - p.steer * .03, 0, 'XYZ');
    if (p.wreck) poseWreck(p.mesh, p.wreck, spot.h);
    p.tag.visible = p !== me && race.mode !== 'lobby';
  }
  for (const t of race.traffic) {
    const ds = t.s - me.s; t.mesh.visible = race.mode !== 'lobby' && t.active && ds > -45 && ds < 360;
    if (!t.mesh.visible) continue;
    me.frame.at(ds, t.lat, spot); t.mesh.position.set(spot.x, 0, spot.z);
    if (t.wreck) poseWreck(t.mesh, t.wreck, spot.h); else t.mesh.rotation.set(0, -spot.h, 0);
  }
  if (race.mode !== 'paused') { me.heading = (me.heading || 0) + curvature(me.s) * me.speed * dt; cameraStep(me, dt); }
  fx3d.place(me.frame);
  world.horizon.rotation.y = me.heading || 0;
  me.camera.aspect = rect.w / rect.h; me.camera.updateProjectionMatrix();
  renderer.setViewport(rect.x, rect.y, rect.w, rect.h); renderer.setScissor(rect.x, rect.y, rect.w, rect.h);
  renderer.render(scene, me.camera);
}
// Landscape: 2 players side by side; 3 players in a 2x2 grid with standings in the fourth square.
// Portrait: views are stacked.
function viewRect(i, w, h) {
  if (h > w) return { x: 0, y: h - (i + 1) * h / COUNT, w, h: h / COUNT };
  if (COUNT === 2) return { x: i * w / 2, y: 0, w: w / 2, h };
  return { x: (i % 2) * w / 2, y: i < 2 ? h / 2 : 0, w: w / 2, h: h / 2 };
}
function draw(dt) {
  const w = innerWidth, h = innerHeight;
  renderer.setScissorTest(true);
  players.forEach((p, i) => renderView(p, viewRect(i, w, h), dt));
  if (race.mode !== 'paused') for (const t of race.traffic) if (t.active && !t.wreck) for (const wheel of t.mesh.userData.wheels) wheel.spin.rotation.x -= TRAFFIC_SPEED / .38 * dt * wheel.dir;
  if (race.mode === 'playing') for (const p of players) for (const wheel of p.body.userData.wheels) wheel.spin.rotation.x -= p.speed / .38 * dt * wheel.dir;
  for (const p of players) {
    const fx = p.body.userData.fx; if (!fx) continue;
    const playing = race.mode === 'playing', braking = playing && inputs(p).brake;
    for (const glow of fx.brakes) glow.visible = !!braking;
    for (const flame of fx.flames) { flame.visible = playing && p.nitroOn && !p.wreck; flame.scale.z = .8 + Math.random() * .5; }
  }
}
let boardText = '';
function hud() {
  const ranked = order();
  for (const p of players) {
    p.ui.tag.textContent = `P${p.i + 1} · ${ORDINAL[ranked.indexOf(p)]}`;
    p.ui.note.textContent = p.noteTime > 0 || p.finish !== null ? p.note : '';
    p.ui.speed.textContent = Math.round(p.speed * 3.6);
    p.ui.rpm.style.width = clamp(p.speed / 92 * 100, 0, 100) + '%';
    p.ui.nitro.style.width = p.nitro + '%';
    $('marker-' + p.i).style.left = clamp(p.s / RACE_LENGTH * 100, 0, 100) + '%';
  }
  const board = $('board');
  if (board) {
    const text = ranked.map(p => `<li style="--c:${COLORS[p.i]}"><b>P${p.i + 1}</b><span>${p.finish !== null ? clock_(p.finish) : (Math.max(0, RACE_LENGTH - p.s) / 1000).toFixed(1) + ' km left'}</span></li>`).join('');
    if (text !== boardText) board.innerHTML = boardText = text;
  }
  $('race-time').textContent = clock_(race.time);
}
let sentAt = 0;
function telemetry() {
  const now = performance.now();
  if (now - sentAt < 100) return;
  sentAt = now;
  if (race.mode === 'lobby') { players.forEach(sendLobby); return; }
  for (const p of players) send(p, { type: 'raceState', mode: race.mode, progress: clamp(p.s / RACE_LENGTH, 0, 1), nitro: p.nitro, speed: p.speed, nitroOn: !!p.nitroOn });
}
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .1);
  update(dt); draw(dt); hud(); telemetry();
  for (const q of players) q.tapped = {};
  // One engine sound, following whoever is going faster.
  const p = players.reduce((a, b) => b.speed > a.speed ? b : a), b = inputs(p);
  audio.update({ car: CARS[p.car].id, active: ['countdown', 'playing'].includes(race.mode), speed: p.speed, throttle: b.accelerate, nitro: p.nitroOn, skid: b.handbrake ? 1 : 0, braking: b.brake, offRoad: Math.abs(p.lat) > ROAD_HALF });
}

// ---------- laptop buttons and keyboard (P1: WASD, Shift, Space · P2: arrows, Enter, / · P3: IJKL, U, O) ----------
const KEYS = {
  a: [0, 'left'], d: [0, 'right'], w: [0, 'accelerate'], s: [0, 'brake'], shift: [0, 'nitro'], ' ': [0, 'handbrake'],
  arrowleft: [1, 'left'], arrowright: [1, 'right'], arrowup: [1, 'accelerate'], arrowdown: [1, 'brake'], enter: [1, 'nitro'], '/': [1, 'handbrake'],
  j: [2, 'left'], l: [2, 'right'], i: [2, 'accelerate'], k: [2, 'brake'], u: [2, 'nitro'], o: [2, 'handbrake']
};
const onKey = down => e => {
  const key = e.key.toLowerCase(), map = KEYS[key];
  if (map && players[map[0]]) { if (['countdown', 'playing'].includes(race.mode)) e.preventDefault(); players[map[0]].keys[map[1]] = down; }
  if (down && !e.repeat && (key === 'escape' || key === 'p')) togglePause();
};
window.addEventListener('keydown', e => { audio.unlock(); onKey(true)(e); });
window.addEventListener('keyup', onKey(false));
window.addEventListener('blur', () => { for (const p of players) p.keys = {}; });
window.addEventListener('pointerdown', () => audio.unlock());
window.addEventListener('pagehide', () => peer?.destroy());
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
$('pause-btn').onclick = () => pause();
$('resume-btn').onclick = resume;
$('restart-btn').onclick = startRace;
$('again-btn').onclick = startRace;
$('cars-btn').onclick = toLobby;
$('cars-btn-2').onclick = toLobby;
$('sound-toggle').onclick = () => { audio.setEnabled(!audio.enabled); if (audio.enabled) audio.unlock(); $('sound-toggle').classList.toggle('off', !audio.enabled); $('sound-toggle').setAttribute('aria-pressed', String(audio.enabled)); };

init().catch(err => { console.error('APEX 2P boot failed', err); setLoad(99, 'Load failed. Check your internet and refresh the page.'); });
