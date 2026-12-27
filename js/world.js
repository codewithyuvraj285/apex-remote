// Scene construction. THREE is injected because it is loaded lazily.
import { STYLES, buildBody, buildWheel } from './carmodel.js';
import { level } from './levels.js';
import { SHOWCARS, TEXTURE_SIZE, buildShowcar, buildCaliper, materialSpecs, drawTexture } from './showcars.js';
import { RACE_LENGTH, ROAD_HALF as W, curvature } from './track.js';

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
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uDay: { value: 0 } },
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uDay; varying vec3 v;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
    void main(){
      float y = v.y;
      vec3 col = mix(vec3(0.98,0.52,0.30), vec3(0.36,0.32,0.52), smoothstep(0.0,0.22,y));
      col = mix(col, vec3(0.05,0.10,0.24), smoothstep(0.18,0.75,y));
      col = mix(col, vec3(0.16,0.13,0.17), smoothstep(0.0,-0.08,y));
      float s = max(dot(v, normalize(vec3(-0.35,0.13,-1.0))), 0.0);
      col += vec3(1.0,0.72,0.42) * (pow(s,900.0)*2.0 + pow(s,24.0)*0.45);
      if (uDay > 0.0) {
        vec3 day = mix(vec3(0.88,0.84,0.72), vec3(0.40,0.60,0.88), smoothstep(0.0,0.25,y));
        day = mix(day, vec3(0.12,0.31,0.70), smoothstep(0.2,0.8,y));
        vec2 cp = v.xz / (y + 0.35) * 1.6;
        float cl = vnoise(cp*1.2)*0.55 + vnoise(cp*2.6)*0.3 + vnoise(cp*5.0)*0.15;
        day = mix(day, vec3(1.0), smoothstep(0.5,0.85,cl) * smoothstep(0.02,0.25,y) * 0.85);
        day = mix(day, vec3(0.36,0.40,0.33), smoothstep(0.0,-0.08,y));
        float s2 = max(dot(v, normalize(vec3(-0.35,0.5,-1.0))), 0.0);
        day += vec3(1.0,0.9,0.7) * (pow(s2,1200.0)*3.0 + pow(s2,18.0)*0.35);
        col = mix(col, day, uDay);
      }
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
  const skylineTex = canvasTexture(1024, 256, (g, w, h) => {
    for (const [color, lo, hi, lit] of [['#2c2a48', 80, 210, .12], ['#1a1a2e', 40, 140, .2]]) {
      for (let x = 0; x < w;) {
        const bw = Math.min(w - x, rand(22, 58) | 0), bh = rand(lo, hi) | 0;
        g.fillStyle = color; g.fillRect(x, h - bh, bw, bh);
        if (Math.random() < .3) g.fillRect(x + bw * .45, h - bh - 24, 3, 24);
        for (let y = h - bh + 6; y < h - 4; y += 9) for (let i = 4; i < bw - 5; i += 8) if (Math.random() < lit) { g.fillStyle = Math.random() < .7 ? '#ffd58c' : '#9fd4ff'; g.fillRect(x + i, y, 3, 4); }
        x += bw + (rand(0, 5) | 0);
      }
    }
  });
  skylineTex.repeat.set(4, 1);
  const skyline = new THREE.Mesh(new THREE.CylinderGeometry(470, 470, 120, 96, 1, true), new THREE.MeshBasicMaterial({ map: skylineTex, transparent: true, alphaTest: .4, side: THREE.BackSide, fog: false }));
  skyline.position.y = 48; horizon.add(skyline);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMat));
  scene.environment = pmrem.fromScene(envScene, .02).texture;
  scene.fog = new THREE.Fog(0x8a5a5c, 90, 390);
  const hemi = new THREE.HemisphereLight(0xaec4ff, 0x2a2320, .9); scene.add(hemi);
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
    const r = { geo, pos, uv, left, right, yl, yr, tile, mesh }; ribbons.push(r); return r;
  }
  const asphalt = canvasTexture(1024, 512, (g, w, h) => {
    speckle(g, w, h, [50, 52, 58], 18, 52000);
    for (const x of [.125, .375, .625, .875]) { const gr = g.createLinearGradient((x - .07) * w, 0, (x + .07) * w, 0); gr.addColorStop(0, '#0000'); gr.addColorStop(.5, '#0004'); gr.addColorStop(1, '#0000'); g.fillStyle = gr; g.fillRect((x - .07) * w, 0, .14 * w, h); }
    g.fillStyle = '#e9e9e4'; g.fillRect(14, 0, 10, h); g.fillRect(w - 24, 0, 10, h);
    for (const x of [.25, .75]) g.fillRect(w * x - 4, 0, 8, h * .45);
    g.fillStyle = '#e9b52e'; g.fillRect(w * .5 - 9, 0, 6, h); g.fillRect(w * .5 + 3, 0, 6, h);
  });
  const kerb = canvasTexture(32, 128, (g, w, h) => { g.fillStyle = '#c7182c'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#eee'; g.fillRect(0, h / 2, w, h / 2); });
  const gravel = canvasTexture(128, 128, (g, w, h) => speckle(g, w, h, [128, 108, 88], 32, 2600, 3));
  const barrier = canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#aab3bd'; g.fillRect(0, 0, w, h); g.fillStyle = '#59636e'; g.fillRect(0, h * .3, w, 7); g.fillRect(0, h * .66, w, 7); g.fillStyle = '#e8eef5'; g.fillRect(0, h * .18, w, 5); g.fillRect(0, h * .54, w, 5); });
  const meadow = canvasTexture(256, 256, (g, w, h) => {
    speckle(g, w, h, [78, 102, 48], 28, 9000, 3);
    for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(150,112,68,.32)'; g.beginPath(); g.ellipse(rand(0, w), rand(0, h), rand(10, 30), rand(6, 16), rand(0, 3), 0, 7); g.fill(); }
    for (let i = 0; i < 90; i++) { g.fillStyle = ['#f3e27a', '#f4f4f0', '#e58aa8'][i % 3]; g.fillRect(rand(0, w), rand(0, h), 2, 2); }
  });
  meadow.repeat.set(6, 1);
  const paving = canvasTexture(128, 128, (g, w, h) => {
    speckle(g, w, h, [112, 110, 112], 14, 1800, 2);
    g.fillStyle = '#4c4b52'; for (let i = 0; i <= 4; i++) { g.fillRect(i * 32 - 1, 0, 2, h); g.fillRect(0, i * 32 - 1, w, 2); }
  });
  paving.repeat.set(12, 1);
  const roadMaterial = std(0xffffff, .78, .05, { map: asphalt });
  ribbon(-W, W, 0, 0, 14, roadMaterial);
  const verges = [], outer = [];
  for (const s of [-1, 1]) {
    ribbon(s * W, s * (W + .9), .012, .07, 4, std(0xffffff, .6, 0, { map: kerb }));
    verges.push(ribbon(s * (W + .9), s * (W + 3.1), .0, -.02, 5, std(0xffffff, 1, 0, { map: gravel })));
    outer.push(ribbon(s * (W + 3.1), s * 90, -.03, -.1, 8, std(0xffffff, 1, 0, { map: paving })));
    verges.push(ribbon(s * (W + 3), s * (W + 3), .28, 1.02, 4, std(0xffffff, .35, .75, { map: barrier })));
  }

  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function terr(s, lat) { // extra ground height beside the road (open-world level)
    const a = Math.abs(lat), k = Math.max(0, a - 46) / 24;
    return smooth(W + 1.5, W + 11.5, a) * .35 * (.6 * Math.sin(s * .031 + lat * .12) + .4 * Math.sin(s * .017 - lat * .2 + 1.3) + .3 * Math.sin(s * .09 + lat * .31)) + 7 * k * k;
  }
  const TC = 16, terrain = [-1, 1].map(side => {
    const n = (ROWS + 1) * (TC + 1), idx = [];
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < TC; j++) { const a = i * (TC + 1) + j, b = a + TC + 1; idx.push(...(side > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, std(0xffffff, 1, 0, { map: meadow, vertexColors: true, side: THREE.DoubleSide }));
    mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
    return { side, geo, pos, uv, col, mesh };
  });

  // ---------- roadside objects, placed by track distance ----------
  const SPAN = 440, props = [];
  let currentTag = null, currentSway = 0;
  function instanced(geo, material, items, shadow = false) {
    const mesh = new THREE.InstancedMesh(geo, material, items.length); mesh.castShadow = shadow; mesh.frustumCulled = false; scene.add(mesh);
    props.push({ mesh, items, tag: currentTag, sway: currentSway });
  }
  const spread = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  currentTag = 'normal';
  for (const s of [-1, 1]) instanced(new THREE.BoxGeometry(.14, 1.1, .14), std(0x6d7782, .5, .6), spread(110, i => ({ s: i * 4, lat: s * (W + 3.15), y: .55, k: 1, r: 0 })));

  currentTag = 'wild';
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
  instanced(jitter(new THREE.DodecahedronGeometry(.8, 0), .3), std(0x6c655f, 1), spread(55, i => ({ s: i * 8 + rand(0, 6), lat: (i % 2 ? 1 : -1) * rand(W + 4, W + 9), y: .2, k: rand(.3, 1.1), r: rand(0, 6) })));

  // ---------- the city (highway and night levels) ----------
  currentTag = 'normal';
  const lampX = W + 4;
  const lamps = spread(24, i => ({ s: i * (SPAN / 24), lat: i % 2 ? lampX : -lampX, y: 0, k: 1, r: 0 }));
  instanced(new THREE.CylinderGeometry(.08, .14, 7.6, 10), std(0x39414b, .4, .8), lamps.map(p => ({ ...p, y: 3.8 })));
  instanced(new THREE.BoxGeometry(2.6, .1, .14), std(0x39414b, .4, .8), lamps.map(p => ({ ...p, y: 7.55, lat: p.lat - Math.sign(p.lat) * 1.2 })));
  instanced(new THREE.BoxGeometry(.7, .16, .36), new THREE.MeshBasicMaterial({ color: 0xffe6b4 }), lamps.map(p => ({ ...p, y: 7.45, lat: p.lat - Math.sign(p.lat) * 2.4 })));

  // Small street trees in planters.
  const street = spread(40, i => ({ s: i * (SPAN / 40) + 4, lat: (i % 2 ? 1 : -1) * (W + 6), y: 0, k: rand(.85, 1.15), r: rand(0, 6) }));
  instanced(new THREE.CylinderGeometry(.09, .13, 2.2, 8), std(0x4a3426, 1), street.map(p => ({ ...p, y: 1.1 })));
  instanced(jitter(new THREE.IcosahedronGeometry(1.15, 2), .12), std(0x3c6434, .9), street.map(p => ({ ...p, y: 2.9 })), true);
  instanced(new THREE.BoxGeometry(1.3, .5, 1.3), std(0x55565e, .8), street.map(p => ({ ...p, y: .25 })));

  // Facades: every window is drawn once per floor, so tall towers never look stretched.
  // Three maps per facade: colour, night glow, and roughness/metalness so glass shines and walls stay matte.
  const facade = (wall, frameColor, glassColors, litRate, cols, gapX, gapY, brick = false) => {
    const lights = [], panes = [], W2 = 512, H2 = 1024, cw = W2 / cols, ch = H2 / 12;
    const map = canvasTexture(W2, H2, g => {
      g.fillStyle = wall; g.fillRect(0, 0, W2, H2);
      if (brick) for (let y = 0; y < H2; y += 7) for (let x = (y / 7 % 2) * -9; x < W2; x += 18) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,210,180'},${rand(.03, .16)})`; g.fillRect(x + 1, y + 1, 16, 5); }
      else for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(rand(0, W2), rand(0, H2), 3, 3); }
      for (let i = 0; i < 70; i++) { const x = rand(0, W2), y = rand(0, H2), gr = g.createLinearGradient(0, y, 0, y + 110); gr.addColorStop(0, 'rgba(20,15,10,.22)'); gr.addColorStop(1, 'rgba(20,15,10,0)'); g.fillStyle = gr; g.fillRect(x, y, rand(2, 9), 110); } // rain streaks
      for (let row = 0; row < 12; row++) {
        g.fillStyle = frameColor; g.fillRect(0, row * ch, W2, 5);
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, row * ch + 5, W2, 4);
        for (let c = 0; c < cols; c++) {
          const lit = Math.random() < litRate, x = c * cw + gapX * 2, y = row * ch + gapY * 2, ww = cw - gapX * 4, wh = ch - gapY * 4;
          panes.push([x, y, ww, wh]);
          g.fillStyle = frameColor; g.fillRect(x - 3, y - 3, ww + 6, wh + 6); // window frame
          const gr = g.createLinearGradient(x, y, x, y + wh);
          if (lit) { const tone = ['#ffd58c', '#fff0c4', '#bfe2ff'][rand(0, 3) | 0]; gr.addColorStop(0, tone); gr.addColorStop(1, '#8a6a45'); }
          else { gr.addColorStop(0, '#8fa9c4'); gr.addColorStop(.35, glassColors[rand(0, glassColors.length) | 0]); gr.addColorStop(1, '#141b26'); }
          g.fillStyle = gr; g.fillRect(x, y, ww, wh);
          const roll = Math.random();
          if (roll < .22) { g.fillStyle = lit ? 'rgba(120,70,40,.45)' : 'rgba(215,205,185,.4)'; g.fillRect(x, y, ww, wh * rand(.2, .6)); } // blind
          else if (roll < .4) { g.fillStyle = 'rgba(190,150,120,.35)'; g.fillRect(x, y, ww * .24, wh); g.fillRect(x + ww * .76, y, ww * .24, wh); } // curtains
          else if (!lit) { g.fillStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.moveTo(x + ww * .15, y + wh); g.lineTo(x + ww * .55, y); g.lineTo(x + ww * .8, y); g.lineTo(x + ww * .4, y + wh); g.fill(); }
          g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, ww, 4); g.fillRect(x, y, 3, wh); // recess shadow
          g.fillStyle = frameColor; g.fillRect(x + ww / 2 - 1.5, y, 3, wh); g.fillRect(x, y + wh * .3, ww, 2);
          g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x - 5, y + wh + 3, ww + 10, 3); // sill
          g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 5, y + wh + 6, ww + 10, 4);
          if (lit) lights.push([x, y, ww, wh]);
        }
      }
    });
    const glowMap = canvasTexture(W2, H2, g => { g.fillStyle = '#000'; g.fillRect(0, 0, W2, H2); g.fillStyle = '#c9a56a'; for (const r of lights) g.fillRect(...r); });
    const orm = canvasTexture(W2, H2, g => { g.fillStyle = 'rgb(0,225,0)'; g.fillRect(0, 0, W2, H2); g.fillStyle = 'rgb(0,28,190)'; for (const r of panes) g.fillRect(...r); });
    orm.colorSpace = THREE.NoColorSpace;
    return std(0xffffff, 1, 1, { map, roughnessMap: orm, metalnessMap: orm, emissive: 0xffffff, emissiveMap: glowMap, emissiveIntensity: .8, envMapIntensity: 1.5 });
  };
  const facades = [
    facade('#1d2f45', '#6f8aa8', ['#2c4d72', '#3a6491', '#25405f'], .18, 8, 2, 3), // glass tower
    facade('#a08c79', '#6d5d50', ['#35404f', '#465468'], .34, 5, 11, 9),           // apartments
    facade('#c3c6cc', '#8c9099', ['#31465e', '#415a78'], .24, 6, 5, 9),            // office
    facade('#8a4535', '#d8cbb8', ['#2e3846', '#3d4a5c'], .4, 4, 15, 8, true),      // brick
    facade('#171b26', '#c8a45c', ['#1f2a3d', '#2a3850'], .3, 7, 4, 4)              // dark luxury
  ];
  const block = (w, h, d, y = h / 2) => {
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4), across = (face < 2 ? d : w) / 9;
      if (face === 2 || face === 3) uv.setXY(i, .002, .002); else uv.setXY(i, uv.getX(i) * across, uv.getY(i) * h / 36);
    }
    geo.translate(0, y, 0);
    return geo;
  };
  // Join many boxes into one geometry, so all the detail of a building type is one draw call.
  const boxes = list => {
    const pos = [], nor = [], idx = []; let off = 0;
    for (const [w, h, d, x, y, z, tilt = 0] of list) {
      const g = new THREE.BoxGeometry(w, h, d); if (tilt) g.rotateZ(tilt); g.translate(x, y, z);
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
      for (const k of g.index.array) idx.push(k + off);
      off += g.attributes.position.count; g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
    return out;
  };
  const roofMat = std(0x2a2d36, .8, .2), beacon = new THREE.MeshBasicMaterial({ color: 0xff3040 });
  const trimMats = [std(0x7f93ab, .3, .85), std(0xd2c3ac, .85), std(0xe3e5e8, .7, .1), std(0xc9b9a2, .9), std(0xb8934e, .32, .9)];
  const railMat = std(0x23262d, .45, .75), tankMat = std(0x6e5442, .9), plantMat = std(0x35602f, .95);
  const awningMats = [0xb4202f, 0x1f6b52, 0x1d4e8f].map(c => std(c, .75));
  const shopTex = canvasTexture(1024, 128, g => {
    g.scale(2, 2); g.fillStyle = '#20222b'; g.fillRect(0, 0, 512, 64);
    const names = ['CAFE', 'MARKET', 'BOOKS', 'PIZZA', 'HOTEL', 'GYM'], colors = ['#ff5a6e', '#3fd8ff', '#ffd23a', '#5dffa0'];
    for (let i = 0; i < 4; i++) {
      const x = i * 128, glow = g.createLinearGradient(0, 28, 0, 60); glow.addColorStop(0, '#fff0cc'); glow.addColorStop(1, '#c58a4e');
      g.fillStyle = glow; g.fillRect(x + 8, 28, 112, 32);
      g.fillStyle = 'rgba(60,40,30,.55)'; for (let k = 0; k < 9; k++) g.fillRect(x + 12 + k * 12 + rand(0, 4), 60 - rand(5, 18), rand(5, 9), 18); // goods and people
      g.fillStyle = '#2b2622'; for (let k = 0; k <= 4; k++) g.fillRect(x + 7 + k * 28, 28, 3, 32); g.fillRect(x + 8, 36, 112, 2);
      g.fillStyle = colors[i]; g.font = '800 19px sans-serif'; g.textAlign = 'center'; g.fillText(names[(i * 3 + 1) % names.length], x + 64, 20);
    }
  });
  const shopMat = std(0xffffff, .3, .2, { map: shopTex, emissive: 0xffffff, emissiveMap: shopTex, emissiveIntensity: .5 });
  const sides = (n, make) => spread(n * 2, i => make(i % 2 ? 1 : -1, Math.floor(i / 2), i));
  // Ledges, pilasters, balconies and roof furniture. The road side of every building is its -x face.
  function detail(w, h, d, style, shops) {
    const trim = [], rail = [], plants = [], x0 = -w / 2, floors = Math.round(h / 3), base = shops ? 3.6 : 0;
    const band = (y, t, out) => trim.push([w + out * 2, t, d + out * 2, 0, y, 0]);
    // cornice and parapet
    band(h - .15, .45, .35);
    for (const x of [-w / 2, w / 2]) trim.push([.25, .9, d + .25, x, h + .45, 0]);
    for (const z of [-d / 2, d / 2]) trim.push([w + .25, .9, .25, 0, h + .45, z]);
    if (style === 0 || style === 4) { // towers: vertical fins
      for (let z = -d / 2; z <= d / 2 + .01; z += d / Math.round(d / 2.25)) for (const x of [-w / 2, w / 2]) trim.push([.4, h - base, .14, x, (h + base) / 2, z]);
      for (let x = -w / 2; x <= w / 2 + .01; x += w / Math.round(w / 2.25)) for (const z of [-d / 2, d / 2]) trim.push([.14, h - base, .4, x, (h + base) / 2, z]);
      for (let y = 18; y < h - 4; y += 15) band(y, .35, .25);
    } else {
      for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) trim.push([.6, h, .6, x, h / 2, z]); // corner pilasters
      for (let f = 1; f < floors; f += style === 2 ? 1 : 3) if (f * 3 > base) band(f * 3, style === 2 ? .2 : .28, style === 2 ? .3 : .18);
    }
    if (style === 1 || style === 3) { // balconies with railings, some with plants
      const cols = style === 1 ? 5 : 4, col = 9 / cols, count = Math.floor(d / col);
      for (let f = 2; f < floors - 1; f++) for (let c = (f % 2); c < count; c += 2) {
        const z = -d / 2 + (c + .5) * col, y = f * 3 + .12, bw = col * .94;
        trim.push([1.1, .16, bw, x0 - .55, y, z]);
        rail.push([.06, .07, bw, x0 - 1.06, y + 1.02, z], [1.06, .07, .06, x0 - .55, y + 1.02, z - bw / 2], [1.06, .07, .06, x0 - .55, y + 1.02, z + bw / 2]);
        for (let k = 0; k <= 5; k++) rail.push([.04, .95, .04, x0 - 1.06, y + .54, z - bw / 2 + k * bw / 5]);
        if ((f * 7 + c * 3) % 5 === 0) plants.push([.3, .42, bw * .7, x0 - .8, y + .3, z]);
      }
    } else if (style === 2) for (let f = 2; f < floors; f += 2) for (let z = -d / 2 + 1.5; z < d / 2 - 1; z += 4.5) rail.push([.5, .55, .9, x0 - .26, f * 3 + .55, z]); // AC units
    // roof: stair room, plant units and pipes
    const roof = [[w * .36, 2.4, d * .3, w * .2, h + 1.2, d * .2], [1.5, .9, 2.1, -w * .22, h + .45, -d * .24], [1.5, .9, 1.5, -w * .22, h + .45, d * .02], [.18, 1.6, .18, -w * .3, h + .8, d * .3], [w * .5, .18, .18, -w * .05, h + .35, d * .34]];
    return { trim: boxes(trim), rail: rail.length && boxes(rail), plants: plants.length && boxes(plants), roof: boxes(roof) };
  }
  function district(items, shapes, shops) {
    shapes.forEach(([w, h, d, mat], t) => {
      const list = items.filter(it => it.type === t), ground = list.map(it => ({ ...it, y: 0 }));
      instanced(block(w, h, d, 0), facades[mat], list.map(it => ({ ...it, y: h / 2 })));
      const parts = detail(w, h, d, mat, shops);
      instanced(parts.trim, trimMats[mat], ground);
      if (parts.rail) instanced(parts.rail, railMat, ground);
      if (parts.plants) instanced(parts.plants, plantMat, ground);
      instanced(parts.roof, roofMat, ground);
      if ((mat === 1 || mat === 3) && h < 26) { // water tank on stilts
        instanced(new THREE.CylinderGeometry(1.2, 1.2, 2, 14), tankMat, list.map(it => ({ ...it, y: h + 2.4 })));
        instanced(new THREE.ConeGeometry(1.35, .7, 14), roofMat, list.map(it => ({ ...it, y: h + 3.75 })));
        instanced(boxes([[.14, 1.4, .14, -.8, 0, -.8], [.14, 1.4, .14, .8, 0, -.8], [.14, 1.4, .14, -.8, 0, .8], [.14, 1.4, .14, .8, 0, .8]]), railMat, list.map(it => ({ ...it, y: h + .7 })));
      }
      if (h > 26) { // set-back crown with mast
        instanced(block(w * .66, 7.5, d * .66, 0), facades[mat], list.map(it => ({ ...it, y: h + 3.75 })));
        instanced(boxes([[w * .66 + .5, .4, d * .66 + .5, 0, 0, 0], [w * .3, 1.6, d * .3, 0, 1, 0]]), trimMats[mat], list.map(it => ({ ...it, y: h + 7.7 })));
        instanced(new THREE.CylinderGeometry(.06, .14, 8, 6), roofMat, list.map(it => ({ ...it, y: h + 13.5 })));
        instanced(new THREE.SphereGeometry(.28, 8, 6), beacon, list.map(it => ({ ...it, y: h + 17.6 })));
      }
      if (shops) {
        instanced(new THREE.BoxGeometry(w + .3, 3.4, d + .3), shopMat, list.map(it => ({ ...it, y: 1.7 })));
        const front = -w / 2 - .15, stripes = [];
        for (let z = -d / 2 + 1.4; z < d / 2 - 1; z += 2.8) stripes.push([1.35, .09, 2.3, front - .6, 3.05, z, .34]);
        instanced(boxes(stripes), awningMats[t % 3], ground);
        instanced(boxes([[.5, .35, d + .7, front - .1, 3.6, 0], [.4, 3.5, .4, front, 1.75, -d / 2], [.4, 3.5, .4, front, 1.75, d / 2]]), trimMats[mat], ground);
      }
    });
  }
  const face = side => side > 0 ? 0 : Math.PI;
  district(sides(24, (side, j, i) => ({ s: j * (SPAN / 24) + (side > 0 ? 8 : 0), lat: side * rand(W + 18, W + 21), k: 1, r: face(side), type: (i * 7 + j) % 4 })),
    [[9, 16, 11, 1], [10, 27, 11, 2], [10, 12, 13, 3], [9, 21, 10, 3]], true);
  district(sides(16, (side, j, i) => ({ s: j * (SPAN / 16) + rand(0, 8), lat: side * rand(W + 38, W + 62), k: 1, r: face(side), type: (i * 5 + j) % 3 })),
    [[12, 45, 12, 0], [14, 33, 12, 4], [10, 57, 10, 0]], false);

  // Billboards beside the road, turned towards the driver.
  ['APEX MOTORS', 'NITRO ENERGY', 'CITY GRAND PRIX', 'SPEED ZONE'].forEach((text, i) => {
    const tex = canvasTexture(512, 192, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h), c = [['#b90d28', '#3a0410'], ['#0a5fd1', '#04163a'], ['#6a1fc2', '#16042e'], ['#0c8f6b', '#022018']][i];
      gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = '#fff'; g.font = 'italic 800 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2, w - 60);
    });
    const side = i % 2 ? 1 : -1, at = [{ s: 40 + i * (SPAN / 4), lat: side * (W + 9), k: 1, r: -side * .3 }];
    instanced(new THREE.PlaneGeometry(8, 3), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }), at.map(p => ({ ...p, y: 6.2 })));
    instanced(new THREE.CylinderGeometry(.18, .22, 4.8, 8), roofMat, at.map(p => ({ ...p, y: 2.4 })));
  });

  currentTag = null;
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
    for (const x of [-(W + 2.4), W + 2.4]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.22, .28, 7, 10), steel); p.position.set(x, 3.5, 0); p.castShadow = true; g.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * W + 5.2, 1.1, .5), end ? std(0xffffff, .5, 0, { map: checker }) : std(0xd21f36, .4, .3, { emissive: 0x500812 }));
    beam.position.y = 6.6; g.add(beam);
    if (end) { const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 1.6), std(0xffffff, .8, 0, { map: checker })); line.rotation.x = -Math.PI / 2; line.position.y = .025; g.add(line); }
    const label = canvasTexture(512, 96, (c, w, h) => {
      c.fillStyle = '#0d1018'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffd23a'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
      c.fillStyle = '#fff'; c.font = 'italic 800 56px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(['START', 'CHECKPOINT 1', 'HALFWAY', 'CHECKPOINT 3', 'FINISH'][i], w / 2, h / 2 + 2);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.5), new THREE.MeshBasicMaterial({ map: label })); plate.position.set(0, 5.3, .05); g.add(plate);
    scene.add(g); return { g, s };
  });

  // ---------- open-world off-road scenery (only shown in the off-road level) ----------
  currentTag = 'wild'; currentSway = .02;
  const wild = spread(170, i => ({ s: i * 2.6 + rand(0, 2), lat: (i % 2 ? 1 : -1) * (W + 2.5 + Math.pow(Math.random(), 1.5) * 50), y: 0, k: rand(.8, 1.5), r: rand(0, 6) }));
  const smoothN = geo => { // weld normals by position so foliage shades softly
    const p = geo.attributes.position, key = i => p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3), acc = new Map(), n = new Float32Array(p.count * 3);
    const ix = geo.index ? geo.index.array : null, at = i => ix ? ix[i] : i, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let t = 0; t < (ix ? ix.length : p.count); t += 3) {
      const tri = [at(t), at(t + 1), at(t + 2)]; A.fromBufferAttribute(p, tri[0]); B.fromBufferAttribute(p, tri[1]); C.fromBufferAttribute(p, tri[2]);
      const f = B.clone().sub(A).cross(C.clone().sub(A));
      for (const v of tri) { const k = key(v); acc.set(k, (acc.get(k) || new THREE.Vector3()).add(f)); }
    }
    for (let i = 0; i < p.count; i++) { const s = acc.get(key(i)).clone().normalize(); n.set([s.x, s.y, s.z], i * 3); }
    geo.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return geo;
  };
  const tint = (geo, lo, hi, dx = 0, dy = 0, dz = 0) => {
    geo.translate(dx, dy, dz); geo.computeBoundingBox(); const { min, max } = geo.boundingBox, p = geo.attributes.position, c = [], A = new THREE.Color(lo), B = new THREE.Color(hi), M = new THREE.Color();
    for (let i = 0; i < p.count; i++) { M.copy(A).lerp(B, (p.getY(i) - min.y) / (max.y - min.y || 1)); c.push(M.r, M.g, M.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return geo;
  };
  const merge = list => {
    const pos = [], nor = [], col = [], idx = []; let off = 0;
    for (const g of list) {
      const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.getX(i), c.getY(i), c.getZ(i)); }
      if (g.index) for (const k of g.index.array) idx.push(k + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
      off += p.count;
    }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.setIndex(idx); return out;
  };
  const trunk = (r0, r1, h, lo, hi) => tint(new THREE.CylinderGeometry(r0, r1, h, 7), lo, hi, 0, h / 2, 0);
  const blob = (r, x, y, z, lo, hi) => tint(smoothN(jitter(new THREE.IcosahedronGeometry(r, 2), .14)), lo, hi, x, y, z);
  const pineGeo = merge([trunk(.14, .26, 6, 0x2f2118, 0x5a4030), ...[0, 1, 2, 3, 4, 5].map(i => tint(smoothN(jitter(new THREE.ConeGeometry(2.2 * (1 - i * .15), 2.1, 12, 3, true), .12)), 0x14301f, 0x3f6e3f, 0, 1.9 + i * .95, 0))]);
  const oakGeo = merge([trunk(.22, .42, 3.2, 0x3a2a1c, 0x5e4630), blob(1.9, 0, 4.4, 0, 0x2a4a1c, 0x6c9236), blob(1.4, 1.5, 3.7, .5, 0x2d4d1d, 0x6a9034), blob(1.4, -1.4, 3.9, -.6, 0x2b491b, 0x68902f), blob(1.2, .3, 5.6, .6, 0x3a5c22, 0x7aa43c), blob(1.1, -.5, 3.6, 1.5, 0x2a461b, 0x5f862c)]);
  const birchGeo = merge([trunk(.1, .17, 4.4, 0xcfc9ba, 0xf0ece0), blob(1.1, 0, 5.2, 0, 0x52782a, 0x95b84a), blob(.9, .7, 4.4, .3, 0x54792b, 0x8fb246), blob(.9, -.6, 4.8, -.4, 0x58802d, 0x9abc4e)]);
  const bladeGeo = merge([[.05, .4, 0, .5], [-.06, .4, .03, -.4], [0, .4, -.07, .1]].map(([x, y, z, lean]) => tint(new THREE.ConeGeometry(.07, .8, 3, 1, true).rotateZ(lean * .4), 0x4a6a1f, 0xa3bb55, x, y, z)));
  const treeMat = std(0xffffff, .92, 0, { vertexColors: true, side: THREE.DoubleSide });
  const wildBirch = wild.filter((_, i) => i % 6 === 0), wildOaks = wild.filter((_, i) => i % 3 === 0 && i % 6), wildPines = wild.filter((_, i) => i % 3);
  instanced(pineGeo, treeMat, wildPines, true); instanced(oakGeo, treeMat, wildOaks, true); instanced(birchGeo, treeMat, wildBirch, true);
  currentSway = 0;
  instanced(jitter(new THREE.DodecahedronGeometry(1, 1), .28), std(0x7a7469, .95), spread(70, i => { const k = rand(.7, 2.2); return { s: i * 6.3 + rand(0, 4), lat: (i % 2 ? 1 : -1) * rand(W + 1.5, 52), y: k * .25, k, sy: k * .65, r: rand(0, 6) }; }), true);
  instanced(tint(smoothN(jitter(new THREE.IcosahedronGeometry(.8, 2), .16)), 0x2c4a1d, 0x71a03a), treeMat, spread(140, i => ({ s: i * 3.1 + rand(0, 2), lat: (i % 2 ? 1 : -1) * rand(W + 1.5, 56), y: .35, k: rand(.6, 1.4), r: rand(0, 6) })));
  currentSway = .18; instanced(bladeGeo, treeMat, spread(520, i => ({ s: i * .85 + rand(0, 1), lat: (i % 2 ? 1 : -1) * rand(W + .3, 52), y: 0, k: rand(.7, 1.6), r: rand(0, 6) })));
  currentSway = 0;
  instanced(jitter(new THREE.IcosahedronGeometry(1, 2), .1), std(0x7d8c9a, 1), spread(10, i => ({ s: i * (SPAN / 10), lat: (i % 2 ? 1 : -1) * rand(80, 98), y: -2, k: rand(22, 34), sy: rand(26, 44), r: 0 })));
  instanced(jitter(new THREE.IcosahedronGeometry(1, 2), .08), std(0x56653a, 1), spread(26, i => ({ s: i * (SPAN / 26), lat: (i % 2 ? 1 : -1) * rand(62, 74), y: -1, k: rand(8, 15), sy: rand(7, 15), r: 0 })));
  currentTag = null;
  const solids = [...wild, ...pines, ...oaks];
  function hitTree(s, lat) { // trunk collision, only in the open-world level
    if (!openWorld) return null;
    for (const it of solids) { const ds = (((it.s - s + 40) % SPAN) + SPAN) % SPAN - 40; if (Math.abs(ds) < 2.4 && Math.abs(it.lat - lat) < 1.3 * it.k) return it; }
    return null;
  }

  // ---------- pickups: gold coins and nitro cans along the road ----------
  const PK = { start: 70, gap: 24 }, none = new Set();
  const pickLat = k => Math.round(6.2 * Math.sin(k * .8) * 2) / 2, isCan = k => k % 5 === 4;
  const coinGeo = new THREE.CylinderGeometry(.55, .55, .12, 24); coinGeo.rotateZ(Math.PI / 2);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc933, emissive: 0x8a5a00, metalness: .9, roughness: .25 });
  const canMat = new THREE.MeshStandardMaterial({ color: 0x2a8cff, emissive: 0x0a3d99, emissiveIntensity: 1.2, metalness: .5, roughness: .3 });
  const pool = (geo, mat, n) => Array.from({ length: n }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); return m; });
  const coins = pool(coinGeo, coinMat, 14), cans = pool(new THREE.CylinderGeometry(.32, .32, 1.1, 14), canMat, 5);
  function collect(frame, s, lat) {
    const got = [], taken = frame.taken || (frame.taken = new Set());
    for (let k = Math.max(0, Math.ceil((s - 4 - PK.start) / PK.gap)); PK.start + k * PK.gap < s + 4; k++) {
      if (!taken.has(k) && Math.abs(pickLat(k) - lat) < 2.1) { taken.add(k); got.push(isCan(k) ? 'nitro' : 'coin'); }
    }
    return got;
  }
  function placePickups(frame, s0, hd, now) {
    const taken = frame.taken || none; let ci = 0, ni = 0;
    for (let k = Math.max(0, Math.ceil((s0 - 10 - PK.start) / PK.gap)); ; k++) {
      const ds = PK.start + k * PK.gap - s0; if (ds > 300) break;
      if (taken.has(k)) continue;
      const list = isCan(k) ? cans : coins, i = isCan(k) ? ni++ : ci++; if (i >= list.length) continue;
      frame.at(ds, pickLat(k), tmp); const m = list[i];
      m.visible = true; m.position.set(tmp.x, 1 + hd(ds), tmp.z); m.rotation.y = now * 2.5 + k;
    }
    for (; ci < coins.length; ci++) coins[ci].visible = false;
    for (; ni < cans.length; ni++) cans[ni].visible = false;
  }

  // ---------- dust puffs kicked up by cars in the open-world level ----------
  const dustTex = canvasTexture(64, 64, g => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const dust = Array.from({ length: 90 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color: 0xc2ab84, transparent: true, depthWrite: false })); m.visible = false; scene.add(m); return { m, t: -9, s: 0, lat: 0, vl: 0, size: 1, power: 1 }; });
  let dustNext = 0; const dustClock = {};
  function emitDust(key, s, lat, speed) {
    const now = performance.now() / 1000;
    if (!openWorld || speed < 8 || now - (dustClock[key] || 0) < .04) return; dustClock[key] = now;
    for (const off of [-.9, .9]) Object.assign(dust[dustNext++ % dust.length], { t: now, s: s - 2.2, lat: lat + off, vl: Math.sign(off) * (.4 + Math.random() * .8), size: .9 + Math.random() * .5, power: Math.min(1, speed / 40) });
  }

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
  function addEffects(car, z0, z1, flameX = [-.38, -.18, .18, .38], flameY = .5) {
    const additive = (color, opacity, extra) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });
    const brakes = [-.6, 0, .6].map(x => glow(0xff1020, x ? 1.5 : 1, x, .82, z1 + .12));
    const flames = flameX.map(x => {
      const flame = new THREE.Group();
      for (const [radius, length, color] of [[.09, .9, 0x2a7bff], [.045, .5, 0xdff4ff]]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, length, 12, 1, true), additive(color, .85));
        cone.rotation.x = Math.PI / 2; cone.position.z = length / 2; flame.add(cone);
      }
      flame.position.set(x, flameY, z1 + .11); return flame;
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(5, 11), additive(0xfff1cf, .35, { map: beamTexture }));
    beam.rotation.x = -Math.PI / 2; beam.position.set(0, .05, z0 - 5.5);
    for (const o of [...brakes, ...flames]) o.visible = false;
    car.add(...brakes, ...flames, beam); car.userData.fx = { brakes, flames };
  }
  // hero = the players' own cars (full detail); traffic uses a lighter mesh.
  function makeCar(style, color, hero = false) {
    const st = STYLES[style];
    const key = style + (hero ? '+' : '');
    cache[key] ||= { body: Object.entries(buildBody(style, hero)).map(([n, p]) => [n, geometry(p)]), wheel: Object.entries(buildWheel(st.wheelR, st.racing, hero)).map(([n, p]) => [n, geometry(p)]) };
    const car = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ color, roughness: .28, metalness: .65, clearcoat: 1, clearcoatRoughness: .08 });
    if (st.racing) { paint.roughness = .18; paint.clearcoatRoughness = .03; paint.envMapIntensity = 1.8; }
    const add = (parent, name, geo) => { const m = new THREE.Mesh(geo, name === 'paint' ? paint : materials[name]); if (name !== 'paint') materials[name].side = THREE.DoubleSide; else paint.side = THREE.DoubleSide; m.castShadow = true; parent.add(m); };
    for (const [n, g] of cache[key].body) add(car, n, g);
    car.userData.wheels = [];
    for (const x of [-1, 1]) for (const z of st.wheelZ) {
      const holder = new THREE.Group(), spin = new THREE.Group();
      holder.position.set(x * st.track, st.wheelR, z); holder.rotation.y = x < 0 ? Math.PI : 0; holder.scale.x = st.tyreWidth || 1;
      for (const [n, g] of cache[key].wheel) add(spin, n, g);
      holder.add(spin); car.add(holder); car.userData.wheels.push({ spin, dir: x });
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.6), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: .55, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = .03; car.add(blob);
    const rearZ = st.body[st.body.length - 1][0], belt = st.body[st.body.length - 1][3];
    for (const x of [-.52, .52]) car.add(glow(0xff2030, .8, x, belt - .1, rearZ + .08));
    if (st.racing) addEffects(car, st.body[0][0], rearZ);
    return car;
  }

  // The three detailed, textured APEX cars (js/showcars.js). Built once per car, then shared.
  const showCache = {};
  function showAssets(id) {
    const textures = {}, mats = {};
    for (const [name, [w, h]] of Object.entries(TEXTURE_SIZE)) textures[name] = canvasTexture(w, h, g => drawTexture(name, id, g));
    for (const [name, s] of Object.entries(materialSpecs(id))) {
      const opts = { color: s.color, roughness: s.rough, metalness: s.metal, side: THREE.DoubleSide, map: s.map ? textures[s.map] : null };
      if (s.emissive) Object.assign(opts, { emissive: new THREE.Color(s.emissive), emissiveIntensity: s.glow });
      if (s.opacity) Object.assign(opts, { transparent: true, opacity: s.opacity });
      mats[name] = s.coat ? new THREE.MeshPhysicalMaterial({ ...opts, clearcoat: s.coat, clearcoatRoughness: .05, envMapIntensity: 1.6 }) : new THREE.MeshStandardMaterial(opts);
    }
    const geo = parts => Object.entries(parts).map(([n, p]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.positions, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uvs, 2));
      g.setIndex(p.indices); g.computeVertexNormals(); return [n, g];
    });
    const built = buildShowcar(id);
    return { mats, body: geo(built.parts), wheel: geo(built.wheel), caliper: geo(buildCaliper(SHOWCARS[id].wheelR)), z0: built.z0, z1: built.z1 };
  }
  function makeShowcar(id) {
    const st = SHOWCARS[id], a = showCache[id] ||= showAssets(id), car = new THREE.Group();
    const add = (parent, list) => { for (const [n, g] of list) { const m = new THREE.Mesh(g, a.mats[n]); m.castShadow = true; parent.add(m); } };
    add(car, a.body);
    car.userData.wheels = [];
    for (const x of [-1, 1]) for (const z of st.wheelZ) {
      const holder = new THREE.Group(), spin = new THREE.Group();
      holder.position.set(x * st.track, st.wheelR, z); holder.rotation.y = x < 0 ? Math.PI : 0;
      add(spin, a.wheel); add(holder, a.caliper); holder.add(spin); car.add(holder); car.userData.wheels.push({ spin, dir: x });
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.6), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: .55, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = .03; car.add(blob);
    for (const x of [-.55, .55]) car.add(glow(0xff2030, .7, x, .72, a.z1 + .08));
    addEffects(car, a.z0, a.z1, st.mid ? [-.1, .1] : [-.63, -.46, .46, .63], st.mid ? .5 : .4);
    return car;
  }

  const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), vec = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // s0 = distance travelled by the player.
  const swayAxis = new THREE.Vector3(1, 0, 0), swayQ = new THREE.Quaternion();
  function update(frame) {
    const s0 = frame.s, hd = ds => hillAmp ? hillAmp * (hillAt(s0 + ds) - hillAt(s0)) : 0, now = performance.now() / 1000;
    for (const r of ribbons) {
      for (let i = 0; i <= ROWS; i++) {
        const ds = FROM + (TO - FROM) * i / ROWS;
        const h = hd(ds); frame.at(ds, r.left, tmp); r.pos.set([tmp.x, r.yl + h, tmp.z], i * 6);
        frame.at(ds, r.right, tmp); r.pos.set([tmp.x, r.yr + h, tmp.z], i * 6 + 3);
        const v = ((s0 % r.tile) + ds) / r.tile; r.uv.set([0, v, 1, v], i * 4);
      }
      r.geo.attributes.position.needsUpdate = true; r.geo.attributes.uv.needsUpdate = true;
      if (!r.lit) { r.geo.computeVertexNormals(); r.lit = true; }
    }
    if (openWorld) for (const t of terrain) {
      for (let i = 0; i <= ROWS; i++) {
        const ds = FROM + (TO - FROM) * i / ROWS, sw = s0 + ds, h = hd(ds);
        for (let j = 0; j <= TC; j++) {
          const lat = t.side * (W - .2 + Math.pow(j / TC, 1.8) * 64), a = Math.abs(lat), v = i * (TC + 1) + j;
          frame.at(ds, lat, tmp);
          t.pos[v * 3] = tmp.x; t.pos[v * 3 + 1] = h + terr(sw, lat) - .05 * (1 - smooth(W - .2, W + 2.5, a)); t.pos[v * 3 + 2] = tmp.z;
          t.uv[v * 2] = (a - W + .2) / 64; t.uv[v * 2 + 1] = ((s0 % 24) + ds) / 24;
          const dirt = 1 - smooth(W - .2, W + 6.5, a), n = .5 + .5 * Math.sin(sw * .013 + lat * .07) * Math.sin(sw * .021 - lat * .05);
          t.col[v * 3] = (1 - dirt) * (.9 + .2 * n) + dirt * .78; t.col[v * 3 + 1] = (1 - dirt) * (.95 + .15 * n) + dirt * .62; t.col[v * 3 + 2] = (1 - dirt) * (.85 + .1 * n) + dirt * .46;
        }
      }
      for (const k of ['position', 'uv', 'color']) t.geo.attributes[k].needsUpdate = true;
      t.geo.computeVertexNormals();
    }
    for (const { mesh, items, sway } of props) {
      if (!mesh.visible) continue;
      items.forEach((it, i) => {
        const ds = (((it.s - s0 + 40) % SPAN) + SPAN) % SPAN - 40;
        frame.at(ds, it.lat, tmp);
        quat.setFromAxisAngle(up, it.r - tmp.h); if (sway) quat.premultiply(swayQ.setFromAxisAngle(swayAxis, Math.sin(now * 1.6 + it.s * .7) * sway)); vec.set(tmp.x, it.y * (it.sy ? 1 : it.k) + hd(ds) + (openWorld ? terr(s0 + ds, it.lat) : 0), tmp.z); scl.set(it.k, it.sy || it.k, it.k);
        mesh.setMatrixAt(i, matrix.compose(vec, quat, scl));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    placePickups(frame, s0, hd, now);
    for (const d of dust) {
      const age = now - d.t, life = 1.3;
      if (age < 0 || age > life) { d.m.visible = false; continue; }
      const ds = d.s - s0; frame.at(ds, d.lat + d.vl * age, tmp);
      d.m.visible = true; d.m.position.set(tmp.x, .35 + age + hd(ds) + terr(d.s, d.lat), tmp.z);
      const sc = d.size * (1 + age * 3.2); d.m.scale.set(sc, sc, 1); d.m.material.opacity = .5 * d.power * Math.pow(1 - age / life, 1.6);
    }
    let used = 0;
    for (let s = Math.ceil((s0 - 20) / 11) * 11; s < s0 + 300 && used < signs.length; s += 11) {
      const k = curvature(s + 25);
      if (Math.abs(k) < 1 / 130 || openWorld) continue;
      const sign = signs[used++]; frame.at(s - s0, -Math.sign(k) * (W + 3.5), tmp);
      sign.visible = true; sign.material = signMats[k > 0 ? 1 : 0]; sign.position.set(tmp.x, 1.8, tmp.z); sign.rotation.y = -tmp.h + Math.sign(k) * .35;
    }
    for (; used < signs.length; used++) signs[used].visible = false;
    for (const { g, s } of gantries) {
      const ds = s - s0; g.visible = !openWorld && ds > -50 && ds < 360;
      if (g.visible) { frame.at(ds, 0, tmp); g.position.set(tmp.x, 0, tmp.z); g.rotation.y = -tmp.h; }
    }
  }
  const dirt = canvasTexture(256, 256, (g, w, h) => {
    speckle(g, w, h, [139, 100, 62], 45, 7000, 4);
    g.fillStyle = 'rgba(90,62,38,.32)'; for (const x of [.3, .7]) g.fillRect(w * (x - .05), 0, w * .1, h);
    g.fillStyle = 'rgba(112,128,56,.5)'; for (let i = 0; i < 260; i++) g.fillRect(w * .47 + rand(0, w * .06), rand(0, h), 2, 3 + rand(0, 4));
    for (let i = 0; i < 120; i++) { g.fillStyle = ['#a99a86', '#7d7468', '#b8a58a'][i % 3]; g.fillRect(rand(0, w), rand(0, h), 2 + rand(0, 2), 2); }
  });
  dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.colorSpace = asphalt.colorSpace; dirt.anisotropy = asphalt.anisotropy;
  let openWorld = false, hillAmp = 0;
  const hillAt = s => Math.sin(s * .018) + .6 * Math.sin(s * .047 + 2);
  function applyLevel() {
    const l = level();
    const wasOpen = openWorld; openWorld = !!l.open; hillAmp = l.hills || 0;
    for (const t of terrain) t.mesh.visible = openWorld;
    skyMat.uniforms.uDay.value = openWorld ? 1 : 0;
    sun.color.setHex(openWorld ? 0xfff1d6 : 0xffc08a); sun.intensity = openWorld ? 3.2 : 2.6; sun.position.set(...(openWorld ? [-20, 34, -26] : [-18, 22, -14]));
    hemi.color.setHex(openWorld ? 0xbfd8ff : 0xaec4ff); hemi.groundColor.setHex(openWorld ? 0x55633a : 0x2a2320); hemi.intensity = openWorld ? 1.15 : .9;
    horizon.children[1].material.color.setHex(openWorld ? 0x7e93a8 : 0x3b3452); horizon.children[2].material.color.setHex(openWorld ? 0x5f7c78 : 0x251f36);
    skyline.visible = !openWorld;
    if (wasOpen !== openWorld) { const env = pmrem.fromScene(envScene, .02).texture; scene.environment?.dispose(); scene.environment = env; }
    for (const r of [...verges, ...outer, ribbons[1], ribbons[5]]) r.mesh.visible = !openWorld; // the terrain mesh takes over off-road
    for (const p of props) p.mesh.visible = p.tag === 'wild' ? openWorld : !(openWorld && p.tag === 'normal');
    roadMaterial.map = l.dirt ? dirt : asphalt; roadMaterial.roughness = l.dirt ? 1 : .82; roadMaterial.needsUpdate = true;
    scene.fog.color.setHex(l.fog[0]); scene.fog.near = l.fog[1]; scene.fog.far = l.fog[2];
    renderer.toneMappingExposure = l.exposure;
  }
  applyLevel(); addEventListener('levelchange', applyLevel);
  return { update, makeCar, makeShowcar, collect, hitTree, emitDust, glow, horizon, sun };
}
