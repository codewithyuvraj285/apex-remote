// Pure geometry for detailed road cars (no Three.js dependency). Cars face -z, y is up.
const lerp = (a, b, t) => a + (b - a) * t;
function sample(table, z, col) {
  if (z <= table[0][0]) return table[0][col];
  for (let i = 1; i < table.length; i++) if (z <= table[i][0]) {
    const a = table[i - 1], b = table[i], t = (z - a[0]) / (b[0] - a[0]);
    return lerp(a[col], b[col], t * t * (3 - 2 * t) * 0.5 + t * 0.5);
  }
  return table[table.length - 1][col];
}
// Catmull-Rom curve through equal-sized points; `steps` pieces per segment.
function smooth(points, steps) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push(b.map((v, j) => .5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  return [...out, points[points.length - 1]];
}
class Parts {
  constructor() { this.map = {}; }
  get(name) { return this.map[name] || (this.map[name] = { positions: [], indices: [], keys: new Map() }); }
  vertex(name, p) {
    const part = this.get(name), key = p.map(v => v.toFixed(4)).join();
    let i = part.keys.get(key);
    if (i === undefined) { i = part.positions.length / 3; part.positions.push(...p); part.keys.set(key, i); }
    return i;
  }
  tri(name, a, b, c) { const i = this.vertex(name, a), j = this.vertex(name, b), k = this.vertex(name, c); if (i !== j && j !== k && i !== k) this.get(name).indices.push(i, j, k); }
  quad(name, a, b, c, d) { this.tri(name, a, b, c); this.tri(name, a, c, d); }
  // Rounded-looking box from 8 corners; taper shrinks the top face.
  box(name, cx, cy, cz, w, h, d, taper = 0.85) {
    const p = (sx, sy, sz) => [cx + sx * w / 2 * (sy > 0 ? taper : 1), cy + sy * h / 2, cz + sz * d / 2 * (sy > 0 ? taper : 1)];
    const q = (a, b, c, e) => this.quad(name, p(...a), p(...b), p(...c), p(...e));
    q([-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]); q([1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]);
    q([1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]); q([-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]);
    q([-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]); q([-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]);
  }
  done() { for (const p of Object.values(this.map)) delete p.keys; return this.map; }
}
// Station tables: [z, halfWidth, bottomY, beltY]  and roof tables: [z, roofY]
export const STYLES = {
  super: {
    wheelZ: [-1.38, 1.38], wheelR: 0.39, track: 0.93, tyreWidth: 1.3, racing: true,
    body: [[-2.38,.64,.14,.27],[-2.1,.9,.15,.42],[-1.4,1.1,.16,.92],[-.75,.97,.17,.74],[.25,.94,.17,.78],[1.35,1.14,.17,.98],[2.0,1.06,.22,.9],[2.28,.9,.34,.8]],
    roof: [[-.95,.74],[-.2,1.1],[.55,1.1],[1.75,.9]], pillars: [.6]
  },
  sport: {
    wheelZ: [-1.38, 1.38], wheelR: 0.36, track: 0.86,
    body: [[-2.3,.62,.3,.52],[-2.15,.86,.22,.64],[-1.4,.98,.2,.84],[-.7,.93,.2,.9],[.3,.9,.2,.93],[1.35,1,.2,.96],[2.05,.94,.28,.96],[2.25,.82,.4,.88]],
    roof: [[-.85,.9],[-.15,1.3],[.45,1.33],[1.0,1.24],[1.75,.95]], pillars: [.55], spoiler: true
  },
  sedan: {
    wheelZ: [-1.45, 1.4], wheelR: 0.36, track: 0.82,
    body: [[-2.35,.68,.34,.66],[-2.2,.88,.26,.78],[-1.4,.93,.24,.9],[-.8,.92,.24,.98],[.6,.92,.24,1.02],[1.5,.92,.25,1.05],[2.2,.87,.32,1.02],[2.35,.76,.44,.9]],
    roof: [[-.95,.98],[-.25,1.45],[.7,1.48],[1.55,1.04]], pillars: [.2,.85]
  },
  suv: {
    wheelZ: [-1.42, 1.42], wheelR: 0.42, track: 0.86,
    body: [[-2.3,.72,.46,.86],[-2.15,.94,.36,.98],[-1.4,.99,.34,1.1],[-.85,.96,.34,1.17],[1.0,.96,.34,1.2],[2.1,.95,.38,1.18],[2.3,.84,.5,1.1]],
    roof: [[-1.0,1.17],[-.45,1.78],[1.75,1.8],[2.22,1.22]], pillars: [0,.9], rails: true
  }
};
for (const key of ['body', 'roof']) STYLES.super[key] = smooth(STYLES.super[key], 8);
export function buildBody(styleName) {
  const st = STYLES[styleName], parts = new Parts();
  const z0 = st.body[0][0], z1 = st.body[st.body.length - 1][0], N = st.racing ? 150 : 72, fine = st.racing ? 3 : 1;
  const arch = st.wheelR + 0.09;
  const ring = i => {
    const z = lerp(z0, z1, i / N), w = sample(st.body, z, 1), top = sample(st.body, z, 3);
    let low = sample(st.body, z, 2);
    for (const wz of st.wheelZ) { const d = Math.abs(z - wz); if (d < arch) low = Math.max(low, st.wheelR + Math.sqrt(arch * arch - d * d)); }
    low = Math.min(low, top - 0.1);
    const side = f => lerp(low, top, f);
    const ring = [[0,low,z],[w*.72,low,z],[w*.97,side(.12),z],[w,side(.5),z],[w*.97,side(.84),z],[w*.84,top,z],[w*.45,top+.035,z],[0,top+.05,z]];
    return fine > 1 ? smooth(ring, fine) : ring;
  };
  const mirror = p => [-p[0], p[1], p[2]];
  let prev = ring(0);
  for (let i = 1; i <= N; i++) {
    const next = ring(i);
    for (let j = 0; j < next.length - 1; j++) {
      const name = j < 2 * fine ? 'trim' : 'paint';
      parts.quad(name, prev[j], next[j], next[j + 1], prev[j + 1]);
      parts.quad(name, mirror(prev[j]), mirror(prev[j + 1]), mirror(next[j + 1]), mirror(next[j]));
    }
    prev = next;
  }
  for (const [end, flip] of [[0, true], [N, false]]) { // nose and tail caps
    const r = ring(end), loop = [...r, ...r.slice(1, -1).reverse().map(mirror)];
    const c = [0, (r[0][1] + r[r.length - 1][1]) / 2, r[0][2]];
    for (let k = 0; k < loop.length; k++) { const a = loop[k], b = loop[(k + 1) % loop.length]; flip ? parts.tri('paint', c, a, b) : parts.tri('paint', c, b, a); }
  }
  // Glasshouse
  const g0 = st.roof[0][0], g1 = st.roof[st.roof.length - 1][0], M = 40;
  const cab = i => {
    const z = lerp(g0, g1, i / M), w = sample(st.body, z, 1), belt = sample(st.body, z, 3);
    const roof = Math.max(belt + 0.02, sample(st.roof, z, 1)), k = Math.min(1, (roof - belt) / 0.4);
    const section = [[w*.84,belt,z],[w*lerp(.82,.68,k),lerp(belt,roof,.86),z],[w*lerp(.7,.56,k),roof,z],[0,roof+.04,z]];
    return fine > 1 ? smooth(section, fine) : section;
  };
  prev = cab(0);
  for (let i = 1; i <= M; i++) {
    const next = cab(i), zm = (next[0][2] + prev[0][2]) / 2;
    const slope = Math.abs(sample(st.roof, next[0][2], 1) - sample(st.roof, prev[0][2], 1)) / (next[0][2] - prev[0][2]);
    const pillar = st.pillars.some(p => Math.abs(zm - p) < 0.07) || i <= 1 || i >= M;
    const names = [pillar ? 'paint' : 'glass', 'paint', slope > 0.22 ? 'glass' : 'paint'];
    for (let j = 0; j < 3 * fine; j++) {
      const name = names[Math.floor(j / fine)];
      parts.quad(name, prev[j], next[j], next[j + 1], prev[j + 1]);
      parts.quad(name, mirror(prev[j]), mirror(prev[j + 1]), mirror(next[j + 1]), mirror(next[j]));
    }
    prev = next;
  }
  // Details
  const front = sample(st.body, z0, 3), rear = sample(st.body, z1, 3), fw = st.body[0][1], rw = st.body[st.body.length - 1][1];
  for (const s of [-1, 1]) {
    parts.box('headlight', s * fw * .68, front - .06, z0 + .03, .34, .1, .12, .7);
    parts.box('taillight', s * rw * .6, rear - .1, z1 - .01, .46, .11, .08, .9);
    parts.box('paint', s * (sample(st.body, -.75, 1) + .12), sample(st.body, -.75, 3) + .1, -.72, .24, .15, .2, .65);
    parts.box('trim', s * (sample(st.body, -.75, 1) + .0), sample(st.body, -.75, 3) + .04, -.72, .14, .05, .08);
    parts.box('trim', s * (sample(st.body, 0, 1) - .03), sample(st.body, 0, 2) + .06, 0, .14, .14, (st.wheelZ[1] - st.wheelZ[0]) - arch * 2, .8);
    parts.box('chrome', s * rw * .5, sample(st.body, z1, 2) + .05, z1 + .03, .18, .1, .14, 1);
    parts.box('chrome', s * (sample(st.body, .25, 1) + .005), sample(st.body, .25, 3) - .13, .25, .02, .035, .18, 1);
    if (st.rails) parts.box('chrome', s * .55, sample(st.roof, .6, 1) + .09, .65, .06, .06, 2.0, .9);
    if (st.spoiler) parts.box('trim', s * .55, rear + .09, z1 - .22, .07, .18, .14, .8);
  }
  parts.box('trim', 0, front - .2, z0 - .005, fw * 1.0, .16, .06, .9);
  if (!st.racing) for (let i = -1; i <= 1; i++) parts.box('chrome', 0, front - .2 + i * .045, z0 - .04, fw * .9, .012, .02, 1);
  parts.box('plate', 0, rear - .28, z1 + .02, .56, .15, .03, 1);
  parts.box('trim', 0, sample(st.body, z1, 2) + .03, z1 - .08, rw * 1.7, .16, .2, .9);
  parts.box('taillight', 0, rear - .1, z1 - .02, rw * .6, .03, .05, 1);
  if (st.spoiler) parts.box('paint', 0, rear + .2, z1 - .18, 1.7, .05, .34, .85);
  if (st.racing) addRacingKit(parts, st, z0, z1);
  return parts.done();
}
// Splitter, skirts, intakes, stripes, GT wing, diffuser and exhausts.
function addRacingKit(parts, st, z0, z1) {
  const at = (z, col) => sample(st.body, z, col);
  const R = st.wheelR + .09;
  for (const s of [-1, 1]) for (const wz of st.wheelZ) for (let i = 0; i < 24; i++) { // wheel-arch flares
    const p = (k, r, out) => { const t = Math.PI * k / 24, z = wz - Math.cos(t) * r; return [s * (at(z, 1) + out), st.wheelR + Math.sin(t) * r, z]; };
    parts.quad('trim', p(i, R, .045), p(i + 1, R, .045), p(i + 1, R + .07, .012), p(i, R + .07, .012));
  }
  for (const s of [-1, 1]) parts.box('headlight', s * .66, .35, z0 - .005, .3, .022, .03, 1); // LED strip
  parts.box('trim', 0, .14, z0 + .08, 1.82, .05, .42, 1);
  parts.box('trim', 0, .25, z0 + .02, .8, .14, .1, .9);
  for (const s of [-1, 1]) {
    parts.box('trim', s * .62, .27, z0 + .08, .34, .14, .16, .8);
    parts.box('trim', s * .99, .19, 0, .16, .09, 1.7, 1);
    parts.box('trim', s * (at(.65, 1) - .02), .53, .65, .08, .28, .55, .5); // side intake
    parts.box('trim', s * .3, at(-1.55, 3) + .045, -1.55, .2, .025, .42, .7); // bonnet vent
    parts.box('trim', s * .66, 1.1, z1 - .3, .06, .32, .14, .8); // wing strut
    parts.box('trim', s * .99, 1.3, z1 - .22, .05, .24, .46, .85); // end plate
    for (const x of [.18, .38]) {
      parts.box('chrome', s * x, .5, z1 + .03, .11, .1, .12, 1);
      parts.box('trim', s * x, .5, z1 + .092, .07, .06, .01, 1);
    }
  }
  parts.box('paint', 0, 1.29, z1 - .22, 1.96, .05, .42, .95);
  parts.box('taillight', 0, .6, z1 + .02, 1.5, .05, .06, 1); // full-width LED tail bar
  for (const s of [-1, 1]) {
    parts.box('trim', s * 1.0, .3, z0 + .32, .22, .03, .24, 1); // front canards
    parts.box('trim', s * .78, .22, z0 + .3, .04, .12, .3, 1);
  }
  parts.box('trim', 0, 1.15, .02, .3, .09, .5, .8); // roof air scoop
  parts.box('trim', 0, .31, z1 - .08, 1.6, .16, .24, 1);
  for (let i = -2; i <= 2; i++) parts.box('trim', i * .3, .28, z1 + .02, .025, .13, .12, 1);
  const strip = (from, to, height) => {
    for (let i = 0; i < 24; i++) {
      const a = lerp(from, to, i / 24), b = lerp(from, to, (i + 1) / 24);
      for (const [l, r] of [[-.27, -.09], [.09, .27]]) parts.quad('stripe', [l, height(a), a], [r, height(a), a], [r, height(b), b], [l, height(b), b]);
    }
  };
  const bonnet = z => at(z, 3) + .065;
  strip(z0, st.roof[0][0], bonnet);
  strip(-.1, .5, z => sample(st.roof, z, 1) + .055);
  strip(st.roof[st.roof.length - 1][0], z1, bonnet);
}
// Wheel centred on the origin, axle along x, outer face towards +x.
export function buildWheel(R, racing) {
  const parts = new Parts(), SEG = racing ? 48 : 28, spokes = racing ? 10 : 7;
  const lathe = (name, profile) => {
    for (let i = 0; i < SEG; i++) {
      const a = i / SEG * Math.PI * 2, b = (i + 1) / SEG * Math.PI * 2;
      for (let j = 0; j < profile.length - 1; j++) {
        const p = (k, t) => [profile[k][0], Math.cos(t) * profile[k][1], Math.sin(t) * profile[k][1]];
        parts.quad(name, p(j, a), p(j + 1, a), p(j + 1, b), p(j, b));
      }
    }
  };
  lathe('tyre', [[-.14,R*.66],[-.15,R*.9],[-.11,R],[.11,R],[.15,R*.9],[.14,R*.66]]);
  lathe('rim', [[.14,R*.66],[.155,R*.62],[.06,R*.56],[-.14,R*.62]]);
  lathe('disc', [[.03,0],[.03,R*.5],[-.02,R*.5]]);
  for (let k = 0; k < spokes; k++) {
    const a = racing ? Math.floor(k / 2) / 5 * Math.PI * 2 + (k % 2 ? .22 : -.22) : k / spokes * Math.PI * 2;
    const p = (r, off, x) => [x, Math.cos(a + off) * r, Math.sin(a + off) * r];
    parts.quad('rim', p(R*.12,racing?-.2:-.35,.15), p(R*.6,racing?-.05:-.09,.13), p(R*.6,racing?.05:.09,.13), p(R*.12,racing?.2:.35,.15));
  }
  lathe('rim', [[.17,0],[.165,R*.14],[.1,R*.16]]);
  parts.box('caliper', .06, R * .34, R * .14, .05, R * .22, R * .4, .9);
  return parts.done();
}
