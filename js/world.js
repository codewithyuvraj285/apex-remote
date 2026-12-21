// Scene construction. THREE is injected because it is loaded lazily.
import { STYLES, buildBody, buildWheel } from './carmodel.js';
import { level } from './levels.js';
import { RACE_LENGTH, curvature } from './track.js';

const rand = (a, b) => a + Math.random() * (b - a);
export const PAINTS = [0x0b5fd1, 0xc9122b, 0xe9a400, 0xdfe3e8, 0x15181d, 0x0c8f6b];

export function createWorld(THREE, scene, renderer) {
  const std = (color, roughness = .7, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const canvasTexture = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities?.getMaxAnisotropy?.() || 4; return t;
  };
  const speckle = (g, w, h, base, spread, n, size = 2) => {
    g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const d = rand(-spread, spread); g.fillStyle = `rgb(${base.map(v => v + d | 0)})`; g.fillRect(rand(0, w), rand(0, h), size, size); }
  };

  // ---------- sky, sun, reflections ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 v; void main(){
      float y = v.y;
      vec3 col = mix(vec3(0.98,0.52,0.30), vec3(0.36,0.32,0.52), smoothstep(0.0,0.22,y));
      col = mix(col, vec3(0.05,0.10,0.24), smoothstep(0.18,0.75,y));
      col = mix(col, vec3(0.16,0.13,0.17), smoothstep(0.0,-0.08,y));
      float s = max(dot(v, normalize(vec3(-0.35,0.13,-1.0))), 0.0);
      col += vec3(1.0,0.72,0.42) * (pow(s,900.0)*2.0 + pow(s,24.0)*0.45);
      gl_FragColor = vec4(col,1.0);
      #include <colorspace_fragment>
    }`
  });
  const horizon = new THREE.Group(); scene.add(horizon);
  horizon.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMat));
  for (const [dist, height, color] of [[640, 85, 0x3b3452], [520, 48, 0x251f36]]) { // mountain ridges
    const pos = [], idx = [], n = 140; let h = height * .6;
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2; h = i === n ? pos[4] : Math.max(height * .2, Math.min(height, h + rand(-height * .18, height * .18)));
      pos.push(Math.sin(a) * dist, -10, -Math.cos(a) * dist, Math.sin(a) * dist, h, -Math.cos(a) * dist);
      if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    horizon.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide })));
  }
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMat));
  scene.environment = pmrem.fromScene(envScene, .02).texture;
  scene.fog = new THREE.Fog(0x8a5a5c, 90, 390);
  scene.add(new THREE.HemisphereLight(0xaec4ff, 0x2a2320, .9));
  const sun = new THREE.DirectionalLight(0xffc08a, 2.6);
  sun.position.set(-18, 22, -14); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 40, bottom: -40, near: 1, far: 90 });
  sun.shadow.bias = -.0004; scene.add(sun);
  const fill = new THREE.DirectionalLight(0x8fb2ff, .8); fill.position.set(12, 8, 14); scene.add(fill);

  // ---------- road ribbons that bend with the track ----------
  const ROWS = 200, FROM = -60, TO = 380, tmp = {}, ribbons = [];
  function ribbon(left, right, yl, yr, tile, material) {
    const pos = new Float32Array((ROWS + 1) * 6), uv = new Float32Array((ROWS + 1) * 4), idx = [];
    for (let i = 0; i < ROWS; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, material); mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
    ribbons.push({ geo, pos, uv, left, right, yl, yr, tile });
  }
  const asphalt = canvasTexture(512, 512, (g, w, h) => {
    speckle(g, w, h, [52, 54, 60], 20, 26000);
    for (const x of [.22, .5, .78]) { const gr = g.createLinearGradient((x - .09) * w, 0, (x + .09) * w, 0); gr.addColorStop(0, '#0000'); gr.addColorStop(.5, '#0005'); gr.addColorStop(1, '#0000'); g.fillStyle = gr; g.fillRect((x - .09) * w, 0, .18 * w, h); }
    g.fillStyle = '#e9e9e4'; g.fillRect(8, 0, 9, h); g.fillRect(w - 17, 0, 9, h);
    for (const x of [w * .34, w * .66]) g.fillRect(x - 3, 0, 6, h * .45);
  });
  const kerb = canvasTexture(32, 128, (g, w, h) => { g.fillStyle = '#c7182c'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#eee'; g.fillRect(0, h / 2, w, h / 2); });
  const gravel = canvasTexture(128, 128, (g, w, h) => speckle(g, w, h, [128, 108, 88], 32, 2600, 3));
  const grass = canvasTexture(256, 256, (g, w, h) => speckle(g, w, h, [52, 70, 42], 20, 9000, 3));
  grass.repeat.set(6, 1);
  const barrier = canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#aab3bd'; g.fillRect(0, 0, w, h); g.fillStyle = '#59636e'; g.fillRect(0, h * .3, w, 7); g.fillRect(0, h * .66, w, 7); g.fillStyle = '#e8eef5'; g.fillRect(0, h * .18, w, 5); g.fillRect(0, h * .54, w, 5); });
  const roadMaterial = std(0xffffff, .82, .05, { map: asphalt });
  ribbon(-6.5, 6.5, 0, 0, 14, roadMaterial);
  for (const s of [-1, 1]) {
    ribbon(s * 6.5, s * 7.4, .012, .07, 4, std(0xffffff, .6, 0, { map: kerb }));
    ribbon(s * 7.4, s * 9.6, .0, -.02, 5, std(0xffffff, 1, 0, { map: gravel }));
    ribbon(s * 9.6, s * 70, -.03, -.1, 24, std(0xffffff, 1, 0, { map: grass }));
    ribbon(s * 9.5, s * 9.5, .28, 1.02, 4, std(0xffffff, .35, .75, { map: barrier }));
  }

  // ---------- roadside objects, placed by track distance ----------
  const SPAN = 440, props = [];
  function instanced(geo, material, items, shadow = false) {
    const mesh = new THREE.InstancedMesh(geo, material, items.length); mesh.castShadow = shadow; mesh.frustumCulled = false; scene.add(mesh);
    props.push({ mesh, items });
  }
  const spread = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  for (const s of [-1, 1]) instanced(new THREE.BoxGeometry(.14, 1.1, .14), std(0x6d7782, .5, .6), spread(110, i => ({ s: i * 4, lat: s * 9.65, y: .55, k: 1, r: 0 })));

  const jitter = (geo, amount) => { const p = geo.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join();
      if (!seen.has(key)) seen.set(key, rand(1 - amount, 1 + amount)); const k = seen.get(key); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    geo.computeVertexNormals(); return geo; };
  const pines = spread(110, i => ({ s: i * 4 + rand(0, 3), lat: (i % 2 ? 1 : -1) * rand(18, 48), y: 0, k: rand(.75, 1.5), r: rand(0, 6) }));
  instanced(new THREE.CylinderGeometry(.16, .28, 2.2, 8), std(0x4a3426, 1), pines.map(p => ({ ...p, y: 1 })), true);
  [[2.0, 2.6, 2.4], [1.55, 2.3, 3.7], [1.05, 2.0, 4.9]].forEach(([r, h, y]) => instanced(jitter(new THREE.ConeGeometry(r, h, 11, 2), .13), std(0x1f4030, .95), pines.map(p => ({ ...p, y })), true));
  const oaks = spread(46, i => ({ s: i * 9.5 + rand(0, 5), lat: (i % 2 ? -1 : 1) * rand(16, 34), y: 0, k: rand(.8, 1.35), r: rand(0, 6) }));
  instanced(new THREE.CylinderGeometry(.2, .34, 2.6, 8), std(0x513a29, 1), oaks.map(p => ({ ...p, y: 1.2 })), true);
  instanced(jitter(new THREE.IcosahedronGeometry(1.9, 1), .22), std(0x3d5a2c, .95), oaks.map(p => ({ ...p, y: 3.4 })), true);
  instanced(jitter(new THREE.IcosahedronGeometry(1.3, 1), .25), std(0x567232, .95), oaks.map(p => ({ ...p, y: 4.4, lat: p.lat + .9 })));
  instanced(jitter(new THREE.DodecahedronGeometry(.8, 0), .3), std(0x6c655f, 1), spread(55, i => ({ s: i * 8 + rand(0, 6), lat: (i % 2 ? 1 : -1) * rand(10.6, 15), y: .2, k: rand(.3, 1.1), r: rand(0, 6) })));

  // street lamps with glowing heads
  const lamps = spread(12, i => ({ s: i * (SPAN / 12), lat: i % 2 ? 10.4 : -10.4, y: 0, k: 1, r: 0 }));
  instanced(new THREE.CylinderGeometry(.08, .13, 7, 8), std(0x39414b, .4, .8), lamps.map(p => ({ ...p, y: 3.5 })));
  instanced(new THREE.BoxGeometry(2.2, .1, .14), std(0x39414b, .4, .8), lamps.map(p => ({ ...p, y: 6.95, lat: p.lat * .9 })));
  instanced(new THREE.SphereGeometry(.24, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }), lamps.map(p => ({ ...p, y: 6.84, lat: p.lat * .8 })));

  // buildings with lit windows
  const windows = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#262b38'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 10; y += 20) for (let x = 8; x < w - 10; x += 20) { g.fillStyle = Math.random() < .35 ? '#ffd58c' : '#4d5d78'; g.fillRect(x, y, 12, 13); }
  });
  const towers = spread(18, i => ({ s: i * (SPAN / 18), lat: (i % 2 ? 1 : -1) * rand(52, 72), h: rand(10, 30), k: 1, r: 0 }));
  instanced(new THREE.BoxGeometry(9, 1, 9), std(0xffffff, .5, .3, { map: windows, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: .45 }), towers.map(t => ({ ...t, y: t.h / 2, sy: t.h })));
  instanced(new THREE.BoxGeometry(6, 1.6, 6), std(0x1b1f29, .7, .2), towers.map(t => ({ ...t, y: t.h + .8 })));

  // chevron boards on the outside of real corners (fixed track positions)
  const chevron = dir => canvasTexture(128, 96, (g, w, h) => {
    g.fillStyle = '#c8102e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 17;
    for (const x of [38, 80]) { g.beginPath(); g.moveTo(x - 14 * dir, 16); g.lineTo(x + 16 * dir, h / 2); g.lineTo(x - 14 * dir, h - 16); g.stroke(); }
  });
  const signGeo = new THREE.PlaneGeometry(1.8, 1.35);
  const signMats = [-1, 1].map(d => new THREE.MeshBasicMaterial({ map: chevron(d), side: THREE.DoubleSide }));
  const signs = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(signGeo, signMats[0]); m.visible = false; scene.add(m); return m; });

  // gantries: start, checkpoints, finish
  const checker = canvasTexture(256, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 16, y * 16, 16, 16); } });
  const steel = std(0x2b323c, .35, .85);
  const gantries = [8, RACE_LENGTH * .25, RACE_LENGTH * .5, RACE_LENGTH * .75, RACE_LENGTH].map((s, i) => {
    const g = new THREE.Group(), end = i === 0 || i === 4;
    for (const x of [-8.6, 8.6]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.22, .28, 7, 10), steel); p.position.set(x, 3.5, 0); p.castShadow = true; g.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(17.6, 1.1, .5), end ? std(0xffffff, .5, 0, { map: checker }) : std(0xd21f36, .4, .3, { emissive: 0x500812 }));
    beam.position.y = 6.6; g.add(beam);
    if (end) { const line = new THREE.Mesh(new THREE.PlaneGeometry(13, 1.6), std(0xffffff, .8, 0, { map: checker })); line.rotation.x = -Math.PI / 2; line.position.y = .025; g.add(line); }
    scene.add(g); return { g, s };
  });

  // ---------- cars ----------
  const materials = {
    glass: std(0x0d1a26, .06, .9, { envMapIntensity: 1.6 }), trim: std(0x0c0e12, .55, .3), chrome: std(0xd9dee6, .12, 1),
    tyre: std(0x101113, .93), rim: std(0xc3c9d2, .22, 1), disc: std(0x555b63, .4, .9), caliper: std(0xd1162c, .4, .4),
    headlight: std(0xffffff, .1, .2, { emissive: 0xfff1cf, emissiveIntensity: 2.2 }),
    taillight: std(0x7a0510, .2, .2, { emissive: 0xff1020, emissiveIntensity: 1.6 }), plate: std(0xf1f1e8, .5), stripe: std(0xf4f6f8, .3, .35)
  };
  const geometry = part => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3)); g.setIndex(part.indices); g.computeVertexNormals(); return g; };
  const cache = {};
  const glowTexture = canvasTexture(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.3, '#fff8'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  function glow(color, size, x, y, z) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.set(size, size, 1); s.position.set(x, y, z); return s;
  }
  const shadowTexture = canvasTexture(64, 128, g => { g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(12, 14, 40, 100); });
  const beamTexture = canvasTexture(64, 128, g => { const r = g.createLinearGradient(0, 128, 0, 0); r.addColorStop(0, '#fff9'); r.addColorStop(1, '#fff0'); g.filter = 'blur(5px)'; g.fillStyle = r; g.beginPath(); g.moveTo(22, 128); g.lineTo(42, 128); g.lineTo(60, 4); g.lineTo(4, 4); g.fill(); });
  // Brake lights, nitro flames and headlight beam for the racing car.
  function addEffects(car, z0, z1) {
    const additive = (color, opacity, extra) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });
    const brakes = [-.6, 0, .6].map(x => glow(0xff1020, x ? 1.5 : 1, x, .82, z1 + .12));
    const flames = [-.38, -.18, .18, .38].map(x => {
      const flame = new THREE.Group();
      for (const [radius, length, color] of [[.09, .9, 0x2a7bff], [.045, .5, 0xdff4ff]]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, length, 12, 1, true), additive(color, .85));
        cone.rotation.x = Math.PI / 2; cone.position.z = length / 2; flame.add(cone);
      }
      flame.position.set(x, .5, z1 + .11); return flame;
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(5, 11), additive(0xfff1cf, .35, { map: beamTexture }));
    beam.rotation.x = -Math.PI / 2; beam.position.set(0, .05, z0 - 5.5);
    for (const o of [...brakes, ...flames]) o.visible = false;
    car.add(...brakes, ...flames, beam); car.userData.fx = { brakes, flames };
  }
  function makeCar(style, color) {
    const st = STYLES[style];
    cache[style] ||= { body: Object.entries(buildBody(style)).map(([n, p]) => [n, geometry(p)]), wheel: Object.entries(buildWheel(st.wheelR, st.racing)).map(([n, p]) => [n, geometry(p)]) };
    const car = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ color, roughness: .28, metalness: .65, clearcoat: 1, clearcoatRoughness: .08 });
    if (st.racing) { paint.roughness = .18; paint.clearcoatRoughness = .03; paint.envMapIntensity = 1.8; }
    const add = (parent, name, geo) => { const m = new THREE.Mesh(geo, name === 'paint' ? paint : materials[name]); if (name !== 'paint') materials[name].side = THREE.DoubleSide; else paint.side = THREE.DoubleSide; m.castShadow = true; parent.add(m); };
    for (const [n, g] of cache[style].body) add(car, n, g);
    car.userData.wheels = [];
    for (const x of [-1, 1]) for (const z of st.wheelZ) {
      const holder = new THREE.Group(), spin = new THREE.Group();
      holder.position.set(x * st.track, st.wheelR, z); holder.rotation.y = x < 0 ? Math.PI : 0; holder.scale.x = st.tyreWidth || 1;
      for (const [n, g] of cache[style].wheel) add(spin, n, g);
      holder.add(spin); car.add(holder); car.userData.wheels.push({ spin, dir: x });
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.6), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: .55, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = .03; car.add(blob);
    const rearZ = st.body[st.body.length - 1][0], belt = st.body[st.body.length - 1][3];
    for (const x of [-.52, .52]) car.add(glow(0xff2030, .8, x, belt - .1, rearZ + .08));
    if (st.racing) addEffects(car, st.body[0][0], rearZ);
    return car;
  }

  const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), vec = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // s0 = distance travelled by the player.
  function update(frame) {
    const s0 = frame.s;
    for (const r of ribbons) {
      for (let i = 0; i <= ROWS; i++) {
        const ds = FROM + (TO - FROM) * i / ROWS;
        frame.at(ds, r.left, tmp); r.pos.set([tmp.x, r.yl, tmp.z], i * 6);
        frame.at(ds, r.right, tmp); r.pos.set([tmp.x, r.yr, tmp.z], i * 6 + 3);
        const v = ((s0 % r.tile) + ds) / r.tile; r.uv.set([0, v, 1, v], i * 4);
      }
      r.geo.attributes.position.needsUpdate = true; r.geo.attributes.uv.needsUpdate = true;
      if (!r.lit) { r.geo.computeVertexNormals(); r.lit = true; }
    }
    for (const { mesh, items } of props) {
      items.forEach((it, i) => {
        const ds = (((it.s - s0 + 40) % SPAN) + SPAN) % SPAN - 40;
        frame.at(ds, it.lat, tmp);
        quat.setFromAxisAngle(up, it.r - tmp.h); vec.set(tmp.x, it.y * (it.sy ? 1 : it.k), tmp.z); scl.set(it.k, it.sy || it.k, it.k);
        mesh.setMatrixAt(i, matrix.compose(vec, quat, scl));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    let used = 0;
    for (let s = Math.ceil((s0 - 20) / 11) * 11; s < s0 + 300 && used < signs.length; s += 11) {
      const k = curvature(s + 25);
      if (Math.abs(k) < 1 / 130) continue;
      const sign = signs[used++]; frame.at(s - s0, -Math.sign(k) * 10.2, tmp);
      sign.visible = true; sign.material = signMats[k > 0 ? 1 : 0]; sign.position.set(tmp.x, 1.8, tmp.z); sign.rotation.y = -tmp.h + Math.sign(k) * .35;
    }
    for (; used < signs.length; used++) signs[used].visible = false;
    for (const { g, s } of gantries) {
      const ds = s - s0; g.visible = ds > -50 && ds < 360;
      if (g.visible) { frame.at(ds, 0, tmp); g.position.set(tmp.x, 0, tmp.z); g.rotation.y = -tmp.h; }
    }
  }
  const dirt = canvasTexture(256, 256, (g, w, h) => speckle(g, w, h, [139, 100, 62], 45, 7000, 4));
  dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.colorSpace = asphalt.colorSpace; dirt.anisotropy = asphalt.anisotropy;
  function applyLevel() {
    const l = level();
    roadMaterial.map = l.dirt ? dirt : asphalt; roadMaterial.roughness = l.dirt ? 1 : .82; roadMaterial.needsUpdate = true;
    scene.fog.color.setHex(l.fog[0]); scene.fog.near = l.fog[1]; scene.fog.far = l.fog[2];
    renderer.toneMappingExposure = l.exposure;
  }
  applyLevel(); addEventListener('levelchange', applyLevel);
  return { update, makeCar, glow, horizon, sun };
}
