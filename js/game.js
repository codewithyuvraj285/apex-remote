import { GameLink } from './network.js';
import { RoadFrame, RACE_LENGTH, ROAD_HALF, LANES, curvature } from './track.js';
import { level } from './levels.js';
import { RaceAudio } from './audio.js';
import { createFx, newWreck, stepWreck, poseWreck, HARD_HIT } from './fx.js';

let THREE, GLTFLoader, scene, camera, renderer, clock, world, fx3d, player, truck, brakeGlows = [], link, controllerUrl = '';
let engineReady = false, engineLoading = null;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const audio = new RaceAudio();
const frame = new RoadFrame();
const TRAFFIC_SPEED = 30, CAMERA_MODES = ['cinematic', 'close', 'hood'];
const state = {
  mode: 'menu', modeTime: 0, speed: 0, s: 0, lat: 0, latVel: 0, steer: 0, nitro: 100, buttons: {}, remote: {},
  traffic: [], spawn: 0, time: 0, checkpoint: 1, cameraMode: 0, shot: null, shotCooldown: 0, lastShot: '', shake: 0,
  hp: 100, hitCd: 0, wreck: null,
  menuFocus: -1, tapped: {}, menuNavAt: 0, confirmWasDown: true, backWasDown: true
};

// ---------- loading ----------
function setLoadProgress(percent, label) {
  $('loading-bar').style.width = clamp(percent, 0, 100) + '%';
  $('loading-percent').textContent = Math.round(percent) + '%';
  if (label) $('loading-status').textContent = label;
}
async function init() {
  setLoadProgress(5, 'Loading engine');
  const [three, loader, worldModule] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'),
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js'),
    import('./world.js')
  ]);
  THREE = three; GLTFLoader = loader.GLTFLoader;
  setLoadProgress(15, 'Building track');
  await new Promise(done => setTimeout(done, 60)); // let the TV paint the progress bar first
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 1500);
  renderer = new THREE.WebGLRenderer({ antialias: !window.APEX_LITE, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = !window.APEX_LITE; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  $('game-root').replaceChildren(renderer.domElement);
  resize();
  clock = new THREE.Clock();
  world = worldModule.createWorld(THREE, scene, renderer);
  fx3d = createFx(THREE, scene);
  const styles = ['sport', 'sedan', 'suv'], paints = worldModule.PAINTS;
  state.traffic = Array.from({ length: 12 }, (_, i) => {
    const mesh = world.makeCar(styles[i % 3], paints[i % paints.length]); mesh.visible = false; scene.add(mesh);
    return { mesh, color: paints[i % paints.length], active: false, s: 0, lat: 0, passed: false, wreck: null };
  });
  player = new THREE.Group(); scene.add(player);
  if (carChoice === 'gmc') await loadTruck(); // 6 MB model: only when that car is picked
  setLoadProgress(100, 'Ready');
  window.addEventListener('resize', resize);
  animate();
}
function loadTruck() {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load('./assets/gmc_sierra.glb', gltf => {
      const model = gltf.scene;
      model.traverse(o => {
        if (!o.isMesh) return;
        const flat = o.geometry.attributes.position.count <= 4; // the model's baked ground shadow
        o.castShadow = !flat; o.receiveShadow = !flat;
        for (const m of [].concat(o.material)) { m.envMapIntensity = 1.25; if ('roughness' in m) m.roughness = Math.min(m.roughness, .8); }
      });
      model.rotation.set(0, Math.PI, 0); model.updateMatrixWorld(true);
      const solidBounds = () => { // size the truck itself, not its larger shadow plane
        const box = new THREE.Box3();
        model.traverse(o => { if (o.isMesh && o.geometry.attributes.position.count > 4) box.expandByObject(o); });
        return box;
      };
      let bounds = solidBounds();
      const size = bounds.getSize(new THREE.Vector3()), footprint = Math.max(size.x, size.z);
      if (!(footprint > .01)) { reject(new Error('GMC model has invalid dimensions')); return; }
      model.scale.setScalar(4.6 / footprint); model.updateMatrixWorld(true);
      bounds = solidBounds();
      const center = bounds.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -bounds.min.y, -center.z);
      gmcModel = model; resolve();
    }, xhr => {
      if (xhr.lengthComputable) setLoadProgress(Math.min(92, 15 + xhr.loaded / xhr.total * 77), 'Loading car');
    }, () => reject(new Error('GMC Sierra 3D model could not be loaded.')));
  });
}
// Car picker on the start screen.
let gmcModel = null, carChoice = 'vesta', carShown = '';
try { carChoice = localStorage.getItem('apex-car') || carChoice; } catch {}
const carSelect = document.createElement('select');
carSelect.setAttribute('aria-label', 'Car');
carSelect.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);bottom:4rem;z-index:20;padding:0.625rem 1rem;font:700 1rem sans-serif;color:#fff;background:#101827;border:2px solid #ff3045;border-radius:0.5rem;pointer-events:auto';
for (const [id, name] of [['vesta', 'Apex Vesta'], ['riviera', 'Apex Riviera Open'], ['marauder', 'Apex Marauder'], ['gmc', 'GMC Sierra']]) carSelect.add(new Option(name, id, false, id === carChoice));
if (carSelect.selectedIndex < 0) carSelect.selectedIndex = 0;
carChoice = carSelect.value;
carSelect.onchange = () => { carChoice = carSelect.value; try { localStorage.setItem('apex-car', carChoice); } catch {} };
$('start-screen').append(carSelect);
function applyCar() {
  if (carShown === carChoice) return;
  if (truck) fx3d.repair(truck); // the GMC model is reused when picked again
  player.clear(); brakeGlows = []; carShown = carChoice;
  if (carChoice === 'gmc') { truck = gmcModel; player.add(truck); addTruckLights(); }
  else { truck = world.makeShowcar(carChoice); player.add(truck); }
}
function addTruckLights() {
  truck.updateMatrixWorld(true);
  const box = new THREE.Box3();
  truck.traverse(o => { if (o.isMesh && o.geometry.attributes.position.count > 4) box.expandByObject(o); });
  const size = box.getSize(new THREE.Vector3());
  const x = size.x * .36, y = size.y * .5, z = size.z / 2;
  brakeGlows = [-x, x].map(px => { const g = world.glow(0xff1525, .7, px, y, z); player.add(g); return g; });
  for (const px of [-x, x]) player.add(world.glow(0xfff0c0, .9, px, y * .95, -z));
  const beam = new THREE.SpotLight(0xfff0d0, 60, 45, .5, .7, 1.4);
  beam.position.set(0, 1.2, -z); beam.target.position.set(0, 0, -z - 18); player.add(beam, beam.target);
}
function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(window.APEX_LITE ? Math.min(1, 960 / innerWidth) : Math.min(devicePixelRatio, innerWidth < 700 ? 1.25 : 1.6));
  renderer.setSize(innerWidth, innerHeight);
}

// ---------- screens ----------
function show(id) {
  for (const s of ['start-screen', 'pause-screen', 'gameover-screen']) $(s).hidden = s !== id;
  state.menuFocus = 0; state.confirmWasDown = true; state.backWasDown = true;
}
function setMode(mode) { state.mode = mode; state.modeTime = 0; if (link) link.send({ type: 'raceState', mode }); }
const hudVisible = on => { $('hud').hidden = !on; $('pause-btn').hidden = !on; };
const linked = () => !!link?.conn?.open;
async function startGame() {
  if (!linked()) { openPair(); return; }
  if (['countdown', 'playing'].includes(state.mode)) return;
  audio.unlock();
  if (!engineReady) {
    if (!engineLoading) {
      $('loading-screen').hidden = false;
      engineLoading = init().then(() => { engineReady = true; }).catch(err => {
        console.error('APEX boot failed', err); setLoadProgress(99, 'Load failed. Check internet, then press Start again.');
        engineLoading = null; throw err;
      });
      try { await engineLoading; } catch { return; } finally { $('pair-panel').hidden = true; }
      $('loading-screen').hidden = true;
    } else return;
  }
  if (carChoice === 'gmc' && !gmcModel) {
    $('loading-screen').hidden = false;
    try { await loadTruck(); } catch (e) { console.error(e); carChoice = carSelect.value = 'vesta'; }
    $('loading-screen').hidden = true;
  }
  applyCar();
  resetRace();
  show(null); hudVisible(true); $('pair-panel').hidden = true;
  setMode('countdown');
}
function resetRace() {
  Object.assign(state, { speed: 0, s: 0, lat: 0, latVel: 0, steer: 0, nitro: 100, spawn: 0, time: 0, checkpoint: 1, shot: null, shotCooldown: 0, shake: 0, count: 0, coins: 0, treeCd: 0, hp: 100, hitCd: 0, wreck: null });
  fx3d.reset(); if (truck) fx3d.repair(truck);
  frame.taken = new Set();
  for (const t of state.traffic) { t.active = false; t.wreck = null; t.mesh.visible = false; fx3d.repair(t.mesh); }
  for (let s = 90; s < 300; s += 55) spawnTraffic(s);
  camSnap = true; banner('');
}
function pauseGame() { if (!['playing', 'countdown'].includes(state.mode)) return; state.resumeTo = state.mode; const t = state.modeTime; setMode('paused'); state.pausedAt = t; show('pause-screen'); }
function resumeGame() { if (state.mode !== 'paused') return; setMode(state.resumeTo); state.modeTime = state.pausedAt; show(null); }
function mainMenu() { setMode('menu'); hudVisible(false); banner(''); show('start-screen'); }
function endRace(mode) {
  setMode(mode); state.shot = null; state.cardShown = false; hudVisible(false); banner('');
  if (mode === 'finished') audio.finish();
  else { audio.crash(); state.shake = 1; }
  $('result-title').textContent = mode === 'finished' ? 'Finish!' : 'Crashed';
  $('result-value').textContent = mode === 'finished' ? clock_(state.time) : Math.floor(state.s) + ' m';
}
const clock_ = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
let bannerTimer = 0;
function banner(text, seconds = 1) { $('banner').textContent = text; bannerTimer = seconds; }

// ---------- input ----------
function inputs() {
  const k = state.buttons, r = state.remote;
  const any = name => !!(k[name] || r[name] || state.tapped[name]);
  const left = any('left'), right = any('right');
  const analog = clamp(Number(r.steer) || 0, -1, 1);
  return { left, right, accelerate: any('accelerate'), brake: any('brake'), nitro: any('nitro'), handbrake: any('handbrake'), steer: analog || (right ? 1 : 0) - (left ? 1 : 0) };
}
function command(name) {
  if (name === 'pause') { state.mode === 'paused' ? resumeGame() : pauseGame(); }
  else if (name === 'restart') { if (['gameover', 'finished', 'paused', 'playing', 'menu'].includes(state.mode)) { if (state.mode !== 'menu') state.mode = 'menu'; startGame(); } }
  else if (name === 'camera') { state.cameraMode = (state.cameraMode + 1) % CAMERA_MODES.length; state.shot = null; banner(CAMERA_MODES[state.cameraMode].toUpperCase()); }
}
const KEYS = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'accelerate', w: 'accelerate', arrowdown: 'brake', s: 'brake', shift: 'nitro', ' ': 'handbrake' };
function bindUI() {
  $('start-btn').onclick = startGame;
  $('resume-btn').onclick = resumeGame;
  $('pause-btn').onclick = pauseGame;
  $('restart-btn').onclick = () => command('restart');
  $('again-btn').onclick = () => command('restart');
  $('menu-btn').onclick = mainMenu;
  $('pair-btn').onclick = openPair;
  $('close-pair').onclick = () => { $('pair-panel').hidden = true; };
  $('sound-toggle').onclick = () => { audio.setEnabled(!audio.enabled); if (audio.enabled) audio.unlock(); $('sound-toggle').classList.toggle('off', !audio.enabled); $('sound-toggle').setAttribute('aria-pressed', String(audio.enabled)); };
  $('copy-controller').onclick = async () => { try { await navigator.clipboard.writeText(controllerUrl); $('pair-message').textContent = 'Link copied'; } catch { $('pair-message').textContent = controllerUrl; } };
  // Browsers only allow sound after a click or key press on this screen.
  window.addEventListener('pointerdown', () => audio.unlock());
  window.addEventListener('keydown', e => {
    audio.unlock();
    const key = e.key.toLowerCase();
    if (KEYS[key]) { if (key.startsWith('arrow') || key === ' ') e.preventDefault(); state.buttons[KEYS[key]] = true; }
    if (e.repeat) return;
    if (key === 'escape' || key === 'p') command('pause');
    if (key === 'c') command('camera');
  });
  window.addEventListener('keyup', e => { const name = KEYS[e.key.toLowerCase()]; if (name) state.buttons[name] = false; });
  window.addEventListener('blur', () => { state.buttons = {}; });
}
function openPair() { $('pair-panel').hidden = false; state.menuFocus = 0; state.confirmWasDown = true; }
function setupLink() {
  link = new GameLink(status => {
    const connected = status === 'connected';
    $('remote-status').classList.toggle('connected', connected);
    $('remote-status').title = connected ? 'Phone connected' : 'Phone not connected';
    $('pair-message').textContent = connected ? 'Phone connected' : status === 'ready' ? 'Scan with your phone' : 'Connection problem. Refresh to retry.';
    if (connected) $('pair-panel').hidden = true;
    if (status !== 'connected') { state.remote = {}; if (state.mode === 'playing') pauseGame(); }
  }, buttons => {
    // Remember quick taps until the next frame, so a slow TV does not miss them.
    for (const name in buttons) if (buttons[name] === true && !state.remote[name]) state.tapped[name] = true;
    state.remote = buttons;
  }, command);
  link.startHost().then(id => {
    const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, '');
    controllerUrl = base + 'controller.html?peer=' + encodeURIComponent(id);
    if (window.QRCode) { $('qr-code').innerHTML = ''; new QRCode($('qr-code'), { text: controllerUrl, width: 160, height: 160, colorDark: '#101827', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); }
    if (!linked()) $('pair-message').textContent = 'Scan with your phone';
  }).catch(err => { $('pair-message').textContent = err.message; });
}
// Phone left/right moves the highlight, accelerator = OK, brake = back.
function remoteMenu() {
  const b = inputs();
  const cardsUp = !['playing', 'countdown'].includes(state.mode);
  const panel = !$('pair-panel').hidden;
  const list = !cardsUp ? [] : [...document.querySelectorAll(panel ? '#pair-panel button' : '.screen-layer:not([hidden]) button, .screen-layer:not([hidden]) a, .screen-layer:not([hidden]) select')];
  document.querySelectorAll('.remote-focus').forEach(el => el.classList.remove('remote-focus'));
  if (list.length && linked()) {
    state.menuFocus = clamp(state.menuFocus, 0, list.length - 1);
    const now = performance.now();
    if ((b.left || b.right) && now - state.menuNavAt > 260) { state.menuFocus = (state.menuFocus + (b.right ? 1 : -1) + list.length) % list.length; state.menuNavAt = now; }
    list[state.menuFocus].classList.add('remote-focus');
    if (b.accelerate && !state.confirmWasDown) {
      const el = list[state.menuFocus];
      if (el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + 1) % el.options.length; el.dispatchEvent(new Event('change')); } // OK = next car / level
      else el.click();
    }
    else if (b.brake && !state.backWasDown) { if (panel) $('close-pair').click(); else if (state.mode === 'paused') resumeGame(); else if (state.cardShown) mainMenu(); }
  }
  state.confirmWasDown = b.accelerate; state.backWasDown = b.brake;
}

// ---------- simulation ----------
function spawnTraffic(ahead = 300) {
  if (level().open) return;
  const t = state.traffic.find(c => !c.active);
  const s = state.s + ahead;
  if (!t || state.traffic.some(c => c.active && Math.abs(c.s - s) < 55)) return;
  fx3d.repair(t.mesh);
  Object.assign(t, { active: true, s, lat: LANES[Math.floor(Math.random() * LANES.length)], passed: false, wreck: null });
}
function drive(dt, b) {
  const nitro = b.nitro && state.nitro > 1 && state.speed > 8;
  if (nitro && !state.nitroOn) audio.nitroStart();
  state.nitroOn = nitro;
  state.nitro = clamp(state.nitro + (nitro ? -26 : 7) * dt, 0, 100);
  const offRoad = !level().open && Math.abs(state.lat) > ROAD_HALF, limit = level().limit || ROAD_HALF + 1.8;
  let target = b.accelerate ? 72 : 12, rate = b.accelerate ? .55 : .3;
  if (nitro) { target = 92; rate = .9; }
  if (b.brake) { target = 0; rate = 1.5; }
  if (b.handbrake) { target = Math.min(target, 20); rate = .8; }
  if (offRoad) target = Math.min(target, 34);
  target *= level().speed;
  state.shake = Math.max(state.shake, level().bump * state.speed / 72);
  state.speed = damp(state.speed, target, offRoad && state.speed > target ? 1.6 : rate, dt);
  // Steering eases in like a real rack; corners push the car outwards.
  state.steer = damp(state.steer, b.steer, b.steer ? 7 : 10, dt);
  const v = state.speed, grip = Math.min(1, v / 14);
  const push = curvature(state.s) * v * v * .11;
  const power = 1 + clamp((v - 55) / 45, 0, .9); // more steering authority at high speed so nitro can still turn
  const wanted = state.steer * (b.handbrake ? 14 : 11) * grip * power - push * (nitro ? .6 : 1);
  state.latVel = damp(state.latVel, wanted, (b.handbrake ? 3 : 7) * level().grip, dt);
  state.lat += state.latVel * dt;
  if (Math.abs(state.lat) > limit) { state.lat = Math.sign(state.lat) * limit; state.latVel = 0; state.speed *= 1 - .6 * dt; state.shake = .5; }
  state.s += v * dt;
  return { nitro, offRoad, skid: clamp((Math.abs(push) - 3) / 4 + (b.handbrake ? 1 : 0), 0, 1) * grip };
}
// ---------- destruction ----------
function destroyTraffic(t, vs, away, power = 1) {
  t.wreck = newWreck(t.s, t.lat, vs, away, power);
  fx3d.damage(t.mesh);
  fx3d.explode(t.s, t.lat, t.color, power, vs);
  audio.explosion();
}
function destroyPlayer(away) {
  state.hp = 0;
  state.wreck = newWreck(state.s, state.lat, state.speed * .55, away, 1.1);
  fx3d.damage(truck);
  fx3d.explode(state.s, state.lat, 0xc9122b, 1.3, state.speed * .5);
  audio.explosion();
  state.speed = 0; state.latVel = 0; state.steer = 0;
  endRace('gameover');
}
function hurt(amount, away) {
  state.hp = Math.max(0, state.hp - amount);
  if (state.hp <= 0) destroyPlayer(away);
}
function collide(t) {
  const ds = t.s - state.s, gap = t.lat - state.lat;
  if (state.hitCd > 0 || Math.abs(ds) >= 4.3 || Math.abs(gap) >= 2) return;
  const away = gap >= 0 ? 1 : -1, otherSpeed = t.wreck ? t.wreck.vs : TRAFFIC_SPEED;
  const closing = ds >= 0 ? state.speed - otherSpeed : otherSpeed - state.speed;
  const impact = closing + Math.abs(state.latVel) * 1.2;
  state.hitCd = .7; state.shake = 1;
  state.latVel = -away * 4;
  if (impact < HARD_HIT) { // a tap: both cars survive
    audio.bump(); banner('BUMP', .5);
    if (ds >= 0) state.speed = Math.min(state.speed, Math.max(12, otherSpeed - 3));
    const shove = away * (2.1 - Math.abs(gap));
    if (t.wreck) t.wreck.lat += shove; else t.lat = clamp(t.lat + shove, 1 - ROAD_HALF, ROAD_HALF - 1);
    hurt(5, -away);
    return;
  }
  const vs = Math.max(8, state.speed * .75), brutal = impact > 52 && Math.abs(gap) < 1 && !t.wreck;
  if (t.wreck) { // ploughing through a wreck throws it aside
    Object.assign(t.wreck, { vs, vl: away * 11, vy: 4, rollRate: away * 8 });
    fx3d.explode(t.s, t.lat, t.color, .5, vs); audio.crash();
  } else destroyTraffic(t, vs, away);
  state.speed *= .55;
  banner(brutal ? 'WRECKED!' : 'SMASH!', .9);
  hurt(brutal ? 100 : t.wreck.age > .2 ? 17 : 34, -away);
  if (state.mode === 'playing') startShot('crash', t, -away);
}
// Flying wrecks destroy whatever they hit.
function pileUp() {
  for (const w of state.traffic) {
    if (!w.active || !w.wreck) continue;
    for (const t of state.traffic) {
      if (!t.active || t.wreck || Math.abs(t.s - w.wreck.s) >= 4.6 || Math.abs(t.lat - w.wreck.lat) >= 2.2) continue;
      const away = t.lat >= w.wreck.lat ? 1 : -1;
      if (Math.abs(w.wreck.vs - TRAFFIC_SPEED) > 10) { destroyTraffic(t, (w.wreck.vs + TRAFFIC_SPEED) / 2, away, .85); w.wreck.vs *= .6; }
      else t.lat = clamp(t.lat + away * 2.3, 1 - ROAD_HALF, ROAD_HALF - 1); // steer around it
    }
  }
}
function moveTraffic(dt, racing) {
  for (const t of state.traffic) {
    if (!t.active) continue;
    if (t.wreck) { stepWreck(t.wreck, dt); t.s = t.wreck.s; t.lat = t.wreck.lat; }
    else if (state.mode !== 'gameover') t.s += TRAFFIC_SPEED * dt; // the rest stop at the crash scene
    const ds = t.s - state.s, gap = t.lat - state.lat;
    if (t.wreck && t.wreck.age < 7) fx3d.burn(t.wreck, t.s, t.lat, dt, true, t.wreck.vs);
    if (ds < -45 || ds > 380) { t.active = false; continue; }
    if (!racing || state.mode !== 'playing') continue;
    if (state.shot?.type !== 'pass') collide(t); // the path is checked clear before an overtake shot
    // A close overtake cuts to a cinematic angle.
    if (!t.passed && !t.wreck && ds < 8 && ds > 2 && Math.abs(gap) >= 2 && Math.abs(gap) < 5) {
      t.passed = true; audio.passBy(); state.shake = Math.max(state.shake, .25);
      const blocked = state.traffic.some(c => c !== t && c.active && c.s - state.s > 0 && c.s - state.s < 50 && Math.abs(c.lat - state.lat) < 2.6);
      if (CAMERA_MODES[state.cameraMode] !== 'hood' && !state.shot && state.shotCooldown <= 0 && state.speed > TRAFFIC_SPEED + 8 && !blocked && Math.abs(curvature(state.s + 20)) < 1 / 90) startShot('pass', t, gap > 0 ? -1 : 1);
    }
  }
  if (racing) pileUp();
}

// ---------- cinematic shots ----------
const ANGLES = ['side', 'front', 'drone', 'low', 'roadside'];
function startShot(type, target, side) {
  let angle = 'crash';
  if (type === 'pass') {
    const choices = ANGLES.filter(a => a !== state.lastShot && (a !== 'low' || Math.abs(target.lat - state.lat) > 3.6));
    angle = state.lastShot = choices[Math.floor(Math.random() * choices.length)];
    state.shotCooldown = 4.5;
  }
  state.shot = { type, angle, target, side, time: 0, length: type === 'pass' ? 1.8 : 1.5, anchor: state.s + 17 };
  camSnap = true;
}
function shotCamera() {
  const { angle, side, target, anchor } = state.shot, p = state.shot.time / state.shot.length;
  const od = clamp(target.s - state.s, -14, 30), ol = target.lat, me = state.lat;
  const midS = od / 2, midL = (me + ol) / 2;
  let eye, aim, fov;
  if (angle === 'side') { eye = [midS + 3 - p * 6, me + side * (8 + p), 1.5 + p * .7]; aim = [midS * .5, (me + midL) / 2, .9]; fov = 54; }
  else if (angle === 'front') { eye = [12 - p * 3, me + side * 2.6, 1.25]; aim = [0, midL, .9]; fov = 50; }
  else if (angle === 'drone') { eye = [midS - 7 + p * 9, midL + side * 3, 11 - p * 2.5]; aim = [midS + 1, midL, .4]; fov = 54; }
  else if (angle === 'low') { eye = [-5 + p * 3.5, midL, .55]; aim = [5, me * .7 + ol * .3, .85]; fov = 70; }
  else if (angle === 'roadside') { eye = [anchor - state.s, (ol >= me ? 1 : -1) * (ROAD_HALF + 2.3), 1.15]; aim = [midS * .4, midL, .9]; fov = 44; }
  else { eye = [od - 8 + p * 5, ol + side * (7.5 - p * 1.5), 2.2 + p]; aim = [od, ol, .9]; fov = 52; } // crash
  eye[1] = clamp(eye[1], -(ROAD_HALF + 2.5), ROAD_HALF + 2.5);
  return { eye, aim, fov };
}
function update(dt) {
  state.modeTime += dt;
  remoteMenu();
  const b = inputs();
  let fx = { nitro: false, offRoad: false, skid: 0 }, sim = dt;
  if (state.shot && state.mode !== 'paused') {
    state.shot.time += dt; sim = dt * .35; // slow motion
    if (state.shot.time > state.shot.length) { state.shot = null; camSnap = true; }
  }
  state.shotCooldown -= dt; state.hitCd -= sim; state.shake = Math.max(0, state.shake - dt * 2);
  if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) $('banner').textContent = '';

  if (state.mode === 'countdown') {
    const n = Math.floor(state.modeTime) + 1;
    if (n !== state.count && n <= 3) { state.count = n; banner(String(4 - n), .9); audio.countdown(false); }
    moveTraffic(0, false);
    if (state.modeTime >= 3) { banner('GO', .8); audio.countdown(true); setMode('playing'); }
  } else if (state.mode === 'playing') {
    fx = drive(sim, b); state.time += sim;
    world.emitDust('p', state.s, state.lat, state.speed);
    for (const kind of world.collect(frame, state.s, state.lat)) {
      if (kind === 'nitro') { state.nitro = Math.min(100, state.nitro + 40); banner('+40 NITRO', .8); } else { state.coins++; state.nitro = Math.min(100, state.nitro + 5); }
      audio.checkpoint();
    }
    if ((state.treeCd -= sim) <= 0) {
      const tree = world.hitTree(state.s, state.lat);
      if (tree) { state.treeCd = .6; state.speed *= .35; state.latVel = (state.lat >= tree.lat ? 1 : -1) * 7; state.shake = .9; banner('CRASH!', .6); }
    }
    if (state.shot?.type === 'pass') { // hold the line while the camera is away
      state.lat = clamp(state.lat, 1 - ROAD_HALF, ROAD_HALF - 1); state.latVel = 0;
    }
    moveTraffic(sim, true);
    if ((state.spawn -= sim) <= 0) { spawnTraffic(); state.spawn = Math.max(.8, 1.7 - state.s / 3000); }
    if (state.mode === 'playing' && state.checkpoint < 4 && state.s >= RACE_LENGTH * state.checkpoint / 4) { state.checkpoint++; audio.checkpoint(); banner('CHECKPOINT'); }
    if (state.mode === 'playing' && state.s >= RACE_LENGTH) endRace('finished');
  } else if (state.mode === 'finished') {
    state.speed = damp(state.speed, 0, .8, dt); state.s += state.speed * dt; state.lat = damp(state.lat, 0, 1, dt); state.latVel = 0; state.steer = 0;
    moveTraffic(dt, false);
  } else if (state.mode === 'gameover') {
    moveTraffic(sim, false);
    if (state.wreck) { stepWreck(state.wreck, sim); state.s = state.wreck.s; state.lat = state.wreck.lat; }
  }
  if (state.mode !== 'paused') {
    if (state.wreck) fx3d.burn(state.wreck, state.s, state.lat, sim, true, state.wreck.vs);
    else if (state.hp < 70 && ['playing', 'finished'].includes(state.mode)) fx3d.burn(state.smoke ||= {}, state.s - 1.6, state.lat, sim, state.hp < 35, state.speed);
    fx3d.step(sim);
  }
  if (['gameover', 'finished'].includes(state.mode) && !state.cardShown && state.modeTime > 1.6) { state.cardShown = true; show('gameover-screen'); }

  if (state.mode !== 'paused') render3d(dt, sim, b, fx);
  const rpm = audio.update({ active: ['countdown', 'playing', 'finished'].includes(state.mode), speed: state.speed, throttle: b.accelerate, nitro: fx.nitro, skid: fx.skid, braking: b.brake, offRoad: fx.offRoad, car: carChoice });
  hud(rpm);
}

// ---------- visuals and camera ----------
const spot = {}, look = {}, from = {};
let camSnap = true;
const camPos = { x: 0, y: 3, z: 8 }, camAim = { x: 0, y: 1, z: -8 };
function render3d(dt, sim, b, fx) {
  frame.update(state.s);
  world.update(frame);
  frame.at(0, state.lat, spot);
  player.position.set(spot.x, state.speed > 1 ? Math.sin(performance.now() * .02) * .006 * Math.min(1, state.speed / 30) : 0, spot.z);
  const drift = b.handbrake && state.mode === 'playing' ? 2.4 : 1;
  player.rotation.set(0, -Math.atan2(state.latVel, Math.max(18, state.speed)) * .7 * drift - state.steer * .03, 0);
  if (state.wreck) poseWreck(player, state.wreck, 0);
  if (truck) { // body roll and brake dive
    truck.rotation.z = damp(truck.rotation.z, clamp(state.steer * state.speed * .0009 + curvature(state.s) * state.speed * state.speed * .0006, -.06, .06), 5, dt);
  }
  for (const w of truck?.userData.wheels || []) w.spin.rotation.x -= state.speed / .385 * sim * w.dir;
  const carFx = truck?.userData.fx;
  if (carFx) {
    for (const g of carFx.brakes) g.visible = !state.wreck && state.mode === 'playing' && !!b.brake;
    for (const f of carFx.flames) { f.visible = !!fx.nitro && !state.wreck; f.scale.z = .8 + Math.random() * .5; }
  }
  for (const g of brakeGlows) g.scale.setScalar(b.brake || b.handbrake ? 1.5 : .65);
  for (const t of state.traffic) {
    const ds = t.s - state.s; t.mesh.visible = t.active && ds < 360;
    if (!t.mesh.visible) continue;
    frame.at(ds, t.lat, spot); t.mesh.position.set(spot.x, 0, spot.z);
    if (t.wreck) { poseWreck(t.mesh, t.wreck, spot.h); continue; }
    t.mesh.rotation.set(0, -spot.h, 0);
    for (const w of t.mesh.userData.wheels) w.spin.rotation.x -= TRAFFIC_SPEED / .38 * sim * w.dir * (state.mode === 'gameover' ? 0 : 1);
  }
  fx3d.place(frame);
  // distant scenery turns as the road turns
  state.heading = (state.heading || 0) + curvature(state.s) * state.speed * sim;
  world.horizon.rotation.y = state.heading;
  cameraStep(dt);
}
function cameraStep(dt) {
  const v = state.speed, mode = CAMERA_MODES[state.cameraMode];
  let rate = 6, fov = 56 + v * .2 + (state.nitroOn ? 7 : 0);
  // [metres ahead, metres right, height] for the eye and the aim point
  let eye = [-8.6 - v * .012, state.lat * .9, 3.25], aim = [13, state.lat * .65, 1.1];
  if (mode === 'close') { eye = [-6.2, state.lat, 2.35]; aim = [12, state.lat * .85, 1.1]; }
  if (mode === 'hood') { eye = [.4, state.lat, 2.25]; aim = [22, state.lat * .9, 1.1]; rate = 30; fov += 8; }
  const t = state.modeTime;
  if (state.mode === 'menu') { eye = [6, -6, 2]; aim = [0, 0, 1]; fov = 48; }
  else if (state.mode === 'countdown') { // sweeping intro from the front to behind the car
    const k = Math.min(1, t / 2.7), e = k * k * (3 - 2 * k), angle = (1 - e) * 2.7, radius = 8.6 - (1 - e) * 1.8;
    eye = [-Math.cos(angle) * radius, -Math.sin(angle) * radius, 1.3 + e * 1.95]; aim = [13 * e, 0, 1.1]; fov = 50 + 6 * e; rate = 20;
  } else if (state.mode === 'gameover' || state.mode === 'finished') {
    const angle = .5 + t * .35;
    eye = [-Math.cos(angle) * 9, state.lat - Math.sin(angle) * 9, 2.6]; aim = [0, state.lat, 1]; fov = 50; rate = 2.5;
  } else if (state.shot) {
    ({ eye, aim, fov } = shotCamera()); rate = 30;
  }
  eye[1] = level().open ? eye[1] : clamp(eye[1], -16, 16);
  frame.at(eye[0], eye[1], from); frame.at(aim[0], aim[1], look);
  const k = camSnap ? 1 : 1 - Math.exp(-rate * dt); camSnap = false;
  camPos.x += (from.x - camPos.x) * k; camPos.y += (eye[2] - camPos.y) * k; camPos.z += (from.z - camPos.z) * k;
  camAim.x += (look.x - camAim.x) * k; camAim.y += (aim[2] - camAim.y) * k; camAim.z += (look.z - camAim.z) * k;
  const jolt = state.shake * .16 + (state.mode === 'playing' ? Math.max(0, v - 45) * .0007 + (Math.abs(state.lat) > ROAD_HALF ? .05 : 0) : 0);
  camera.position.set(camPos.x + (Math.random() - .5) * jolt, camPos.y + (Math.random() - .5) * jolt, camPos.z);
  camera.lookAt(camAim.x, camAim.y, camAim.z);
  if (!state.shot && state.mode === 'playing') camera.rotateZ(clamp(curvature(state.s + 15) * v * v * .0011, -.07, .07) * (mode === 'hood' ? 1.4 : 1));
  camera.fov = state.shot ? fov : damp(camera.fov, fov, 3, dt); camera.updateProjectionMatrix();
  $('game-shell').classList.toggle('letterbox', !!state.shot || state.mode === 'countdown');
}
function hud(rpm) {
  $('speed').textContent = Math.round(state.speed * 3.6);
  $('race-time').textContent = clock_(state.time);
  $('progress-marker').style.left = clamp(state.s / RACE_LENGTH * 100, 0, 100) + '%';
  $('rpm-bar').style.width = clamp((rpm || state.speed / 92) * 100, 0, 100) + '%';
  $('nitro-bar').style.width = state.nitro + '%';
  $('hp-bar').style.width = state.hp + '%';
  coinEl.hidden = $('hud').hidden; coinEl.textContent = '\u25CF ' + (state.coins || 0);
}
const coinEl = Object.assign(document.createElement('div'), { hidden: true });
coinEl.style.cssText = 'position:absolute;top:4.375rem;right:1rem;z-index:15;font:800 1.25rem sans-serif;color:#ffc933;text-shadow:0 2px 0.375rem #000';
document.body.append(coinEl);
function sendTelemetry() {
  const now = performance.now();
  if (!linked() || now - (state.sentAt || 0) < 100) return;
  state.sentAt = now;
  link.send({ type: 'raceState', mode: state.mode, progress: clamp(state.s / RACE_LENGTH, 0, 1), nitro: state.nitro, speed: state.speed, nitroOn: !!state.nitroOn });
}
function animate() {
  requestAnimationFrame(animate);
  update(Math.min(clock.getDelta(), .1));
  state.tapped = {};
  sendTelemetry();
  renderer.render(scene, camera);
}
// Before the 3D engine loads, the phone can still drive the menus.
setInterval(() => { if (!engineReady) { remoteMenu(); state.tapped = {}; sendTelemetry(); } }, 60);
if ('serviceWorker' in navigator && location.protocol !== 'file:') window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
bindUI();
setupLink();
