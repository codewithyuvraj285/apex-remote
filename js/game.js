import { GameLink } from './network.js';
import { RoadFrame, RACE_LENGTH, ROAD_HALF, LANES, curvature } from './track.js';
import { level } from './levels.js';
import { RaceAudio } from './audio.js';

let THREE, GLTFLoader, scene, camera, renderer, clock, world, player, truck, brakeGlows = [], link, controllerUrl = '';
let engineReady = false, engineLoading = null;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const audio = new RaceAudio();
const frame = new RoadFrame();
const TRAFFIC_SPEED = 30, CAMERA_MODES = ['cinematic', 'close', 'hood'];
const state = {
  mode: 'menu', modeTime: 0, speed: 0, s: 0, lat: 0, latVel: 0, steer: 0, nitro: 100, buttons: {}, remote: {},
  traffic: [], spawn: 0, time: 0, checkpoint: 1, cameraMode: 0, shot: null, shotCooldown: 0, shake: 0,
  menuFocus: -1, menuNavAt: 0, confirmWasDown: true, backWasDown: true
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
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 1500);
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  $('game-root').replaceChildren(renderer.domElement);
  resize();
  clock = new THREE.Clock();
  world = worldModule.createWorld(THREE, scene, renderer);
  const styles = ['sport', 'sedan', 'suv'], paints = worldModule.PAINTS;
  state.traffic = Array.from({ length: 12 }, (_, i) => {
    const mesh = world.makeCar(styles[i % 3], paints[i % paints.length]); mesh.visible = false; scene.add(mesh);
    return { mesh, active: false, s: 0, lat: 0, passed: false };
  });
  player = new THREE.Group(); scene.add(player);
  await loadTruck();
  addTruckLights();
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
      truck = model; player.add(model); resolve();
    }, xhr => {
      if (xhr.lengthComputable) setLoadProgress(Math.min(92, 15 + xhr.loaded / xhr.total * 77), 'Loading car');
    }, () => reject(new Error('GMC Sierra 3D model could not be loaded.')));
  });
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
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.25 : 1.6));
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
  resetRace();
  show(null); hudVisible(true); $('pair-panel').hidden = true;
  setMode('countdown');
}
function resetRace() {
  Object.assign(state, { speed: 0, s: 0, lat: 0, latVel: 0, steer: 0, nitro: 100, spawn: 0, time: 0, checkpoint: 1, shot: null, shotCooldown: 0, shake: 0, count: 0, coins: 0, treeCd: 0 });
  frame.taken = new Set();
  for (const t of state.traffic) { t.active = false; t.mesh.visible = false; }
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
  const any = name => !!(k[name] || r[name]);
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
  }, buttons => { state.remote = buttons; }, command);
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
  const list = !cardsUp ? [] : [...document.querySelectorAll(panel ? '#pair-panel button' : '.screen-layer:not([hidden]) button')];
  document.querySelectorAll('.remote-focus').forEach(el => el.classList.remove('remote-focus'));
  if (list.length && linked()) {
    state.menuFocus = clamp(state.menuFocus, 0, list.length - 1);
    const now = performance.now();
    if ((b.left || b.right) && now - state.menuNavAt > 260) { state.menuFocus = (state.menuFocus + (b.right ? 1 : -1) + list.length) % list.length; state.menuNavAt = now; }
    list[state.menuFocus].classList.add('remote-focus');
    if (b.accelerate && !state.confirmWasDown) list[state.menuFocus].click();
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
  Object.assign(t, { active: true, s, lat: LANES[Math.floor(Math.random() * LANES.length)], passed: false });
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
function moveTraffic(dt, racing) {
  for (const t of state.traffic) {
    if (!t.active) continue;
    t.s += TRAFFIC_SPEED * dt;
    const ds = t.s - state.s, gap = t.lat - state.lat;
    if (ds < -45 || ds > 380) { t.active = false; continue; }
    if (!racing) continue;
    if (!state.shot && Math.abs(ds) < 4.3 && Math.abs(gap) < 2) { endRace('gameover'); return; }
    // A close overtake triggers the side camera, on the opposite side of the other car.
    if (!t.passed && ds < 9 && ds > 3 && Math.abs(gap) < 5.6) {
      t.passed = true; audio.passBy(); state.shake = Math.max(state.shake, .25);
      if (state.cameraMode === 0 && state.shotCooldown <= 0 && state.speed > TRAFFIC_SPEED + 20 && !state.traffic.some(c => c !== t && c.active && c.s - state.s > 8 && c.s - state.s < 80) && Math.abs(gap) > 2.8 && Math.abs(curvature(state.s + 30)) < 1 / 100) {
        state.shot = { time: 0, side: gap > 0 ? -1 : 1 }; state.shotCooldown = 7;
      }
    }
  }
}
function update(dt) {
  state.modeTime += dt;
  remoteMenu();
  const b = inputs();
  let fx = { nitro: false, offRoad: false, skid: 0 }, sim = dt;
  if (state.shot) {
    state.shot.time += dt; sim = dt * .45; // slow motion for the pass
    if (state.shot.time > 1.7) state.shot = null;
  }
  state.shotCooldown -= dt; state.shake = Math.max(0, state.shake - dt * 2);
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
    if (state.shot) { // keep the car safe and in lane while the camera is away
      state.lat = clamp(state.lat, 1 - ROAD_HALF, ROAD_HALF - 1); state.latVel *= .9;
    }
    moveTraffic(sim, true);
    if ((state.spawn -= sim) <= 0) { spawnTraffic(); state.spawn = Math.max(.8, 1.7 - state.s / 3000); }
    if (state.mode === 'playing' && state.checkpoint < 4 && state.s >= RACE_LENGTH * state.checkpoint / 4) { state.checkpoint++; audio.checkpoint(); banner('CHECKPOINT'); }
    if (state.mode === 'playing' && state.s >= RACE_LENGTH) endRace('finished');
  } else if (state.mode === 'finished') {
    state.speed = damp(state.speed, 0, .8, dt); state.s += state.speed * dt; state.lat = damp(state.lat, 0, 1, dt); state.latVel = 0; state.steer = 0;
    moveTraffic(dt, false);
  }
  if (['gameover', 'finished'].includes(state.mode) && !state.cardShown && state.modeTime > 1.6) { state.cardShown = true; show('gameover-screen'); }

  if (state.mode !== 'paused') render3d(dt, sim, b, fx);
  const rpm = audio.update({ active: ['countdown', 'playing', 'finished'].includes(state.mode), speed: state.speed, throttle: b.accelerate, nitro: fx.nitro, skid: fx.skid, braking: b.brake, offRoad: fx.offRoad });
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
  if (truck) { // body roll and brake dive
    truck.rotation.z = damp(truck.rotation.z, clamp(state.steer * state.speed * .0009 + curvature(state.s) * state.speed * state.speed * .0006, -.06, .06), 5, dt);
  }
  for (const g of brakeGlows) g.scale.setScalar(b.brake || b.handbrake ? 1.5 : .65);
  for (const t of state.traffic) {
    const ds = t.s - state.s; t.mesh.visible = t.active && ds < 360;
    if (!t.mesh.visible) continue;
    frame.at(ds, t.lat, spot); t.mesh.position.set(spot.x, 0, spot.z); t.mesh.rotation.y = -spot.h;
    for (const w of t.mesh.userData.wheels) w.spin.rotation.x -= TRAFFIC_SPEED / .38 * sim * w.dir * (state.mode === 'gameover' ? 0 : 1);
  }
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
  } else if (state.shot) { // pull out and show the flank of the player's car
    const p = state.shot.time / 1.7;
    eye = [2.6 - p * 5, state.lat + state.shot.side * (9.5 + p * 1.5), 3 + p * .7];
    aim = [.4, state.lat - state.shot.side * 1.6, .95]; fov = 52; rate = 7;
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
  camera.fov = damp(camera.fov, fov, 3, dt); camera.updateProjectionMatrix();
  $('game-shell').classList.toggle('letterbox', !!state.shot || state.mode === 'countdown');
}
function hud(rpm) {
  $('speed').textContent = Math.round(state.speed * 3.6);
  $('race-time').textContent = clock_(state.time);
  $('progress-marker').style.left = clamp(state.s / RACE_LENGTH * 100, 0, 100) + '%';
  $('rpm-bar').style.width = clamp((rpm || state.speed / 92) * 100, 0, 100) + '%';
  $('nitro-bar').style.width = state.nitro + '%';
  coinEl.hidden = $('hud').hidden; coinEl.textContent = '\u25CF ' + (state.coins || 0);
}
const coinEl = Object.assign(document.createElement('div'), { hidden: true });
coinEl.style.cssText = 'position:absolute;top:70px;right:16px;z-index:15;font:800 20px sans-serif;color:#ffc933;text-shadow:0 2px 6px #000';
document.body.append(coinEl);
function sendTelemetry() {
  const now = performance.now();
  if (!linked() || now - (state.sentAt || 0) < 100) return;
  state.sentAt = now;
  link.send({ type: 'raceState', mode: state.mode, progress: clamp(state.s / RACE_LENGTH, 0, 1), nitro: state.nitro, speed: state.speed, nitroOn: !!state.nitroOn });
}
function animate() {
  requestAnimationFrame(animate);
  update(Math.min(clock.getDelta(), .05));
  sendTelemetry();
  renderer.render(scene, camera);
}
// Before the 3D engine loads, the phone can still drive the menus.
setInterval(() => { if (!engineReady) { remoteMenu(); sendTelemetry(); } }, 60);
if ('serviceWorker' in navigator && location.protocol !== 'file:') window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
bindUI();
setupLink();
