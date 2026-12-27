// Car destruction: explosions, smoke, debris and tumbling wrecks.
// Everything is stored in track coordinates (s = distance, lat = metres right) so it follows the road.
import { ROAD_HALF } from './track.js';

const rand = (a, b) => a + Math.random() * (b - a);
export const HARD_HIT = 16; // closing speed (m/s) above which a car is destroyed

export function createFx(THREE, scene) {
  const radial = stops => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, color] of stops) r.addColorStop(at, color);
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  };
  const fireTex = radial([[0, 'rgba(255,255,220,1)'], [.25, 'rgba(255,190,60,.95)'], [.6, 'rgba(230,70,10,.55)'], [1, 'rgba(120,20,0,0)']]);
  const smokeTex = radial([[0, 'rgba(255,255,255,.85)'], [.6, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]);

  // A fixed pool of particles; the oldest one is reused when the pool is full.
  function pool(count, make) {
    const list = Array.from({ length: count }, () => {
      const m = make(); m.visible = false; m.frustumCulled = false; scene.add(m);
      return { m, age: 1, life: 0 };
    });
    let next = 0;
    list.spawn = props => Object.assign(list[next++ % count], { age: 0, vs: 0, vl: 0, vy: 0, grav: 0, drag: 0 }, props);
    return list;
  }
  const sprite = (map, blending) => () => new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending }));
  const fire = pool(90, sprite(fireTex, THREE.AdditiveBlending));
  const smoke = pool(140, sprite(smokeTex, THREE.NormalBlending));
  const sparkGeo = new THREE.BoxGeometry(.05, .05, .34), sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc45a });
  const sparks = pool(120, () => new THREE.Mesh(sparkGeo, sparkMat));
  const chunkGeos = [new THREE.BoxGeometry(.55, .08, .34), new THREE.TetrahedronGeometry(.24), new THREE.BoxGeometry(.18, .14, .7)];
  let chunkN = 0;
  const chunks = pool(70, () => new THREE.Mesh(chunkGeos[chunkN++ % 3], new THREE.MeshStandardMaterial({ roughness: .4, metalness: .7 })));
  const tyreGeo = new THREE.TorusGeometry(.27, .12, 8, 18), tyreMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: .9 });
  const tyres = pool(12, () => new THREE.Mesh(tyreGeo, tyreMat));
  const ringGeo = new THREE.RingGeometry(.82, 1, 40); ringGeo.rotateX(-Math.PI / 2);
  const rings = pool(5, () => new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })));
  const scorchGeo = new THREE.PlaneGeometry(1, 1); scorchGeo.rotateX(-Math.PI / 2);
  const scorchTex = radial([[0, 'rgba(0,0,0,.85)'], [.55, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]);
  const scorches = pool(8, () => new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false })));
  // One light that is always in the scene, so shaders are not recompiled at the first explosion.
  const light = new THREE.PointLight(0xff8a30, 0, 40, 1.6); scene.add(light);
  const flash = { s: 0, lat: 0, power: 0 };
  const pools = [fire, smoke, sparks, chunks, tyres, rings, scorches];

  function explode(s, lat, color = 0x888888, power = 1, vs = 0) {
    const n = v => Math.round(v * power);
    Object.assign(flash, { s, lat, power });
    for (let i = 0; i < n(22); i++) fire.spawn({ s: s + rand(-1, 1), lat: lat + rand(-.8, .8), y: rand(.4, 1.6), vs: vs * .5 + rand(-5, 5), vl: rand(-5, 5), vy: rand(0, 6), drag: 2.4, life: rand(.35, .85), size: rand(1.3, 3.2) * power });
    for (let i = 0; i < n(18); i++) smoke.spawn({ s: s + rand(-1, 1), lat: lat + rand(-1, 1), y: rand(.6, 1.8), vs: vs * .4 + rand(-2.5, 2.5), vl: rand(-2.5, 2.5), vy: rand(.8, 3.5), drag: 1.1, life: rand(1.4, 2.8), size: rand(1.2, 2.4), shade: rand(.05, .22) });
    for (let i = 0; i < n(45); i++) sparks.spawn({ s, lat, y: rand(.3, 1.1), vs: vs + rand(-14, 14), vl: rand(-13, 13), vy: rand(1, 10), grav: 18, life: rand(.3, 1) });
    for (let i = 0; i < n(24); i++) {
      const c = chunks.spawn({ s: s + rand(-1, 1), lat: lat + rand(-.8, .8), y: rand(.4, 1.3), vs: vs * .8 + rand(-7, 7), vl: rand(-7, 7), vy: rand(2, 9), grav: 16, life: rand(2.5, 4.5), sx: rand(-12, 12), sz: rand(-12, 12) });
      c.m.material.color.setHex(i % 2 ? color : 0x1c1c20); c.m.scale.setScalar(rand(.6, 1.4));
    }
    if (power >= .8) {
      for (let i = 0; i < 2; i++) tyres.spawn({ s, lat: lat + (i ? .9 : -.9), y: .5, vs: vs * .9 + rand(-3, 6), vl: (i ? 1 : -1) * rand(3, 8), vy: rand(3, 7), grav: 14, life: 4.5, sx: rand(-14, 14), sz: rand(-4, 4) });
      rings.spawn({ s, lat, y: .15, life: .45 });
      scorches.spawn({ s, lat, y: .035, life: 9 });
    }
  }
  // Keep calling this to make a damaged or burning car smoke.
  function burn(wreck, s, lat, dt, flames = true, vs = 0) {
    wreck.puff = (wreck.puff || 0) - dt;
    if (wreck.puff > 0) return;
    wreck.puff = .07;
    smoke.spawn({ s: s + rand(-.6, .6), lat: lat + rand(-.5, .5), y: 1.1, vs: vs * .6, vl: rand(-.5, .5), vy: rand(1.4, 2.8), drag: .7, life: rand(1.2, 2.2), size: rand(.6, 1.2), shade: flames ? rand(.04, .14) : rand(.45, .65) });
    if (flames) fire.spawn({ s: s + rand(-1, 1), lat: lat + rand(-.6, .6), y: rand(.6, 1.1), vs: vs * .8, vy: rand(.8, 2), life: rand(.2, .5), size: rand(.6, 1.4) });
  }

  function step(dt) {
    flash.power = Math.max(0, flash.power - dt * 2.2);
    for (const list of pools) for (const p of list) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const k = Math.exp(-p.drag * dt);
      p.vs *= k; p.vl *= k; p.vy = p.vy * k - p.grav * dt;
      p.s += p.vs * dt; p.lat += p.vl * dt; p.y += p.vy * dt;
      if (p.grav && p.y < .12) { p.y = .12; p.vy = Math.abs(p.vy) > 2 ? -p.vy * .35 : 0; p.vs *= .8; p.vl *= .8; p.sx = (p.sx || 0) * .6; p.sz = (p.sz || 0) * .6; }
    }
  }
  // Place everything for one viewpoint (called once per split-screen view).
  const at = {};
  function place(frame) {
    for (const list of pools) for (const p of list) {
      const ds = p.s - frame.s;
      p.m.visible = p.age < p.life && ds > -50 && ds < 370;
      if (!p.m.visible) continue;
      const t = p.age / p.life;
      frame.at(ds, p.lat, at); p.m.position.set(at.x, p.y, at.z);
      if (list === fire) { p.m.scale.setScalar(p.size * (.5 + t * 1.1)); p.m.material.opacity = 1 - t * t; }
      else if (list === smoke) { p.m.scale.setScalar(p.size * (1 + t * 2.8)); p.m.material.opacity = .7 * (1 - t) * Math.min(1, t * 8); p.m.material.color.setScalar(p.shade); }
      else if (list === sparks) p.m.rotation.set(Math.atan2(p.vy, Math.hypot(p.vs, p.vl) || 1), -Math.atan2(p.vl, p.vs || 1e-3) - at.h, 0, 'YXZ');
      else if (list === rings) { p.m.scale.setScalar(1 + t * 11); p.m.material.opacity = .8 * (1 - t); }
      else if (list === scorches) { p.m.scale.set(5.5, 1, 7); p.m.material.opacity = 1 - t * t; p.m.rotation.y = -at.h; }
      else p.m.rotation.set(p.age * p.sx, 0, p.age * p.sz);
    }
    frame.at(flash.s - frame.s, flash.lat, at); light.position.set(at.x, 2.2, at.z); light.intensity = flash.power * 160;
  }
  function reset() {
    flash.power = 0; light.intensity = 0;
    for (const list of pools) for (const p of list) { p.life = 0; p.m.visible = false; }
  }

  // ---------- wrecked car models ----------
  const charred = new THREE.MeshStandardMaterial({ color: 0x17130f, roughness: .85, metalness: .35, side: THREE.DoubleSide });
  // Blacken and crumple a car. repair() puts the original look back.
  function damage(car) {
    if (car.userData.broken) return;
    car.updateMatrixWorld(true);
    const saved = car.userData.broken = [], seed = rand(0, 10), scale = new THREE.Vector3(), rootScale = car.getWorldScale(new THREE.Vector3()).x || 1;
    const wheelParts = new Set();
    for (const w of car.userData.wheels || []) w.spin.parent.traverse(o => wheelParts.add(o));
    car.traverse(o => {
      if (o.isSprite) { saved.push({ o, visible: o.visible }); o.visible = false; return; }
      if (!o.isMesh) return;
      if (o.material.blending === THREE.AdditiveBlending) { saved.push({ o, visible: o.visible }); o.visible = false; return; } // flames and headlight beam
      if (o.material.isMeshBasicMaterial) return; // ground shadow
      const keep = { o, material: o.material, geometry: o.geometry }; saved.push(keep);
      const paint = !Array.isArray(o.material) && o.material.clearcoat > 0;
      if (paint) { o.material = keep.own = o.material.clone(); o.material.color.multiplyScalar(.28); o.material.roughness = .7; o.material.clearcoat = .1; }
      else o.material = charred;
      if (wheelParts.has(o) || o.geometry.attributes.position.count <= 4) return;
      const unit = (o.getWorldScale(scale).x || 1) / rootScale;
      o.geometry = keep.bent = o.geometry.clone();
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        // Noise depends only on the position, so touching panels stay joined.
        const x = p.getX(i) * unit, y = p.getY(i) * unit, z = p.getZ(i) * unit;
        const a = Math.sin(x * 4.1 + z * 2.3 + seed) * Math.sin(y * 5.3 + seed * 2) * .2, b = Math.sin(z * 6.7 + x * 3.1 + seed) * .11;
        p.setXYZ(i, (x * (1 + b * .5) + a) / unit, (y * (y > .8 ? .8 : 1) + b * .8) / unit, (z * (Math.abs(z) > 1.4 ? .87 : 1) + a) / unit);
      }
      p.needsUpdate = true; o.geometry.computeVertexNormals();
    });
  }
  function repair(car) {
    for (const s of car.userData.broken || []) {
      if (s.material === undefined) { s.o.visible = s.visible; continue; }
      s.o.material = s.material; s.o.geometry = s.geometry; s.bent?.dispose(); s.own?.dispose();
    }
    car.userData.broken = null;
  }

  return { explode, burn, step, place, reset, damage, repair };
}

// ---------- wreck physics ----------
// vs = forward speed after the hit, away = -1 or 1: which side the car is thrown to.
export function newWreck(s, lat, vs, away, power = 1) {
  return { s, lat, vs, vl: away * rand(5, 10) * power, y: .05, vy: rand(3.5, 6.5) * power, yaw: 0, yawRate: away * rand(3, 8), roll: 0, rollRate: away * rand(2, 9) * power, age: 0 };
}
export function stepWreck(w, dt) {
  w.age += dt;
  w.vy -= 15 * dt; w.y += w.vy * dt;
  const ground = w.y <= 0;
  if (ground) { w.y = 0; w.vy = w.vy < -3 ? -w.vy * .3 : 0; }
  const k = Math.exp(-(ground ? 1.5 : .2) * dt);
  w.vs *= k; w.vl *= k; w.yawRate *= k;
  w.s += w.vs * dt; w.lat += w.vl * dt; w.yaw += w.yawRate * dt;
  const limit = ROAD_HALF + 1.8;
  if (Math.abs(w.lat) > limit) { w.lat = Math.sign(w.lat) * limit; w.vl *= -.35; }
  if (ground && w.vy === 0) { // settle on its wheels or on its roof
    const rest = Math.round(w.roll / Math.PI) * Math.PI;
    w.roll += (rest - w.roll) * (1 - Math.exp(-7 * dt)); w.rollRate = 0;
  } else w.roll += w.rollRate * dt;
}
// Apply a wreck to a car object already positioned on the road.
export function poseWreck(obj, w, heading) {
  obj.position.y = w.y + (1 - Math.cos(w.roll)) * .68;
  obj.rotation.set(0, -heading - w.yaw, w.roll, 'YXZ');
}
