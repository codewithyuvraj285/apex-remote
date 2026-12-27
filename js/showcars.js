// Three original, detailed APEX cars: lofted geometry plus canvas-drawn textures (no Three.js dependency).
// Cars face -z, y is up, units are metres.
export const SHOWCARS = {
  vesta: {
    name: 'Apex Vesta', color: '#f4540c', accent: '#111318', wheel: 'twin', wheelR: .385, track: .925, wheelZ: [-1.40, 1.38], mid: true,
    // stations: z, halfWidth, bottomY, shoulderY, fenderY, deckY
    body: [[-2.36,.62,.17,.30,.34,.33],[-2.2,.84,.15,.40,.46,.43],[-1.85,.99,.16,.56,.68,.54],[-1.4,1.06,.17,.66,.85,.64],[-.9,1.0,.17,.72,.80,.72],[-.3,.94,.17,.74,.76,.76],[.5,.95,.18,.79,.82,.80],[1.0,1.07,.19,.84,.94,.84],[1.4,1.11,.20,.88,1.0,.88],[1.9,1.07,.24,.90,.96,.89],[2.25,.98,.34,.86,.89,.87]],
    roof: [[-1.02,.72],[-.55,.98],[-.1,1.16],[.4,1.18],[.9,1.10],[1.55,.93]]
  },
  riviera: {
    name: 'Apex Riviera Open', color: '#0a93e8', accent: '#111318', wheel: 'mesh', wheelR: .385, track: .925, wheelZ: [-1.40, 1.38], mid: true, open: [-.45, .72],
    body: [[-2.36,.62,.17,.30,.34,.33],[-2.2,.84,.15,.40,.46,.43],[-1.85,.99,.16,.56,.68,.54],[-1.4,1.06,.17,.66,.85,.64],[-.9,1.0,.17,.72,.80,.72],[-.3,.95,.17,.75,.77,.76],[.5,.96,.18,.79,.82,.80],[1.0,1.07,.19,.84,.94,.85],[1.4,1.11,.20,.88,1.0,.90],[1.9,1.07,.24,.91,.97,.91],[2.25,.98,.34,.87,.90,.88]],
    roof: [[-.98,.73],[-.45,1.08]]
  },
  marauder: {
    name: 'Apex Marauder', color: '#565a61', accent: '#ff6a13', wheel: 'split', wheelR: .385, track: .89, wheelZ: [-1.45, 1.40],
    body: [[-2.4,.76,.20,.60,.63,.61],[-2.25,.92,.18,.66,.72,.68],[-1.85,.99,.19,.70,.82,.74],[-1.4,1.01,.20,.74,.89,.80],[-.8,.96,.20,.83,.87,.86],[0,.95,.20,.86,.88,.88],[.8,.98,.20,.90,.94,.91],[1.4,1.04,.21,.93,1.03,.95],[2.0,1.0,.25,.94,.99,.97],[2.36,.90,.38,.90,.93,.95]],
    roof: [[-.75,.87],[-.3,1.18],[.15,1.33],[.65,1.34],[1.25,1.20],[2.0,.97]]
  }
};

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function curve(p, steps) { // Catmull-Rom through equal-sized points
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < steps; k++) { const t = k / steps; out.push(b.map((v, j) => .5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t * t * t))); }
  }
  return [...out, p[p.length - 1]];
}
const at = (table, z, col) => {
  if (z <= table[0][0]) return table[0][col];
  for (let i = 1; i < table.length; i++) if (z <= table[i][0]) { const a = table[i - 1], b = table[i]; return lerp(a[col], b[col], (z - a[0]) / (b[0] - a[0])); }
  return table[table.length - 1][col];
};

// ---------- moulded features ----------
// Each outline is used three times: to press the surface in, to shade it in the texture and to run a surround strip.
export function moulds(id) {
  const mid = SHOWCARS[id].mid, both = list => list.flatMap(m => [m, { ...m, pts: m.pts.map(([z, x]) => [z, -x]) }]);
  return mid ? {
    side: [
      { pts: [[.50,.34],[.94,.30],[1.00,.62],[1.24,.79],[.80,.75]], depth: .17, trim: 'carbon' }, // main side scoop
      { pts: [[-.90,.27],[.30,.26],[.48,.37],[-.62,.34]], depth: .045 },                            // lower door channel
      { pts: [[-2.00,.24],[-1.90,.24],[-1.88,.40],[-1.96,.41]], depth: .03 }
    ],
    top: both([
      { pts: [[-2.06,.14],[-1.22,.22],[-1.12,.46],[-1.62,.42]], depth: .055 },                     // bonnet channels
      { pts: [[-1.98,.47],[-1.66,.55],[-1.52,.76],[-1.72,.74]], depth: .06 },                      // headlamp buckets
      { pts: [[1.02,.64],[1.60,.66],[1.90,.84],[1.30,.86]], depth: .06 }                           // haunch vents
    ])
  } : {
    side: [
      { pts: [[-.92,.66],[-.76,.70],[-.80,.36],[-.91,.38]], depth: .07, trim: 'carbon' },           // fender breather
      { pts: [[-.62,.30],[.62,.32],[.82,.43],[-.50,.40]], depth: .045 },
      { pts: [[.66,.40],[.86,.42],[.94,.72],[.80,.74]], depth: .085, trim: 'carbon' }               // rear brake duct
    ],
    top: both([
      { pts: [[-2.10,.40],[-1.00,.48],[-.92,.58],[-1.95,.62]], depth: .04 },
      { pts: [[-1.62,.24],[-1.12,.26],[-1.12,.44],[-1.62,.42]], depth: .06 }
    ])
  };
}
// Distance inside a polygon (0 outside), used to ramp the press depth.
function inside(a, b, pts) {
  let odd = false, near = 1e9;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [x1, y1] = pts[j], [x2, y2] = pts[i], dx = x2 - x1, dy = y2 - y1;
    if ((y1 > b) !== (y2 > b) && a < x1 + dx * (b - y1) / dy) odd = !odd;
    const t = clamp(((a - x1) * dx + (b - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    near = Math.min(near, Math.hypot(a - x1 - dx * t, b - y1 - dy * t));
  }
  return odd ? near : 0;
}
const press = (a, b, list) => list.reduce((d, m) => Math.max(d, m.depth * clamp(inside(a, b, m.pts) / .055, 0, 1)), 0);

// ---------- texture atlas layout (pixels on a 2048 square) ----------
const S = 2048, K = 409.6;
export const MAP = {
  side: (z, y) => [(z + 2.5) * K, 594 - y * K],
  top: (z, x) => [(z + 2.5) * K, 600 + (x + 1.2) * K],
  front: (x, y) => [(x + 1.2) * K, 2040 - y * K],
  rear: (x, y) => [1024 + (x + 1.2) * K, 2040 - y * K]
};
const uvOf = ([px, py]) => [px / S, 1 - py / S];

class Mesher {
  constructor(warp = p => p) { this.parts = {}; this.warp = warp; }
  part(n) { return this.parts[n] || (this.parts[n] = { positions: [], uvs: [], indices: [], keys: new Map() }); }
  vert(n, p, uv, salt) {
    const q = this.part(n), w = this.warp(p);
    if (!uv) uv = [(p[0] + p[2]) * 5, (p[1] + p[2] * .5) * 5]; // tiled carbon / leather
    const key = salt + w.map(v => v.toFixed(4)) + uv.map(v => v.toFixed(4));
    let i = q.keys.get(key);
    if (i === undefined) { i = q.positions.length / 3; q.positions.push(...w); q.uvs.push(...uv); q.keys.set(key, i); }
    return i;
  }
  tri(n, a, b, c, uv, salt = '') {
    const i = this.vert(n, a, uv?.[0], salt), j = this.vert(n, b, uv?.[1], salt), k = this.vert(n, c, uv?.[2], salt);
    if (i !== j && j !== k && i !== k) this.part(n).indices.push(i, j, k);
  }
  quad(n, a, b, c, d, uv, salt = '') { this.tri(n, a, b, c, uv && [uv[0], uv[1], uv[2]], salt); this.tri(n, a, c, d, uv && [uv[0], uv[2], uv[3]], salt); }
  flat(n, a, b, c, d, uv) { this.quad(n, a, b, c, d, uv, 'f' + (this.n = (this.n || 0) + 1)); }
  // 8-corner solid: four bottom corners then four top corners.
  solid(n, c) { for (const f of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]) this.flat(n, ...f.map(i => c[i])); }
  box(n, x, y, z, w, h, d, taper = 1) {
    const c = [];
    for (const sy of [-1, 1]) for (const [sx, sz] of [[-1,-1],[1,-1],[1,1],[-1,1]]) c.push([x + sx * w / 2 * (sy > 0 ? taper : 1), y + sy * h / 2, z + sz * d / 2 * (sy > 0 ? taper : 1)]);
    this.solid(n, c);
  }
  ball(n, x, y, z, rx, ry, rz, seg = 14, power = 1) {
    const pw = v => Math.sign(v) * Math.abs(v) ** power;
    const p = (i, j) => { const a = i / seg * Math.PI * 2, b = j / (seg <= 8 ? 4 : 8) * Math.PI - Math.PI / 2; return [x + pw(Math.cos(b)) * pw(Math.cos(a)) * rx, y + pw(Math.sin(b)) * ry, z + pw(Math.cos(b)) * pw(Math.sin(a)) * rz]; };
    const rows = seg <= 8 ? 4 : 8;
    for (let i = 0; i < seg; i++)
    for (let j = 0; j < rows; j++) this.quad(n, p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j));
  }
  // Round tube following a list of points.
  tube(n, pts, r, seg = 8) {
    const rings = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], t = b.map((v, k) => v - a[k]), l = Math.hypot(...t) || 1; t.forEach((_, k) => t[k] /= l);
      const up = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0], u = [t[1]*up[2]-t[2]*up[1], t[2]*up[0]-t[0]*up[2], t[0]*up[1]-t[1]*up[0]], m = Math.hypot(...u); u.forEach((_, k) => u[k] /= m);
      const v = [t[1]*u[2]-t[2]*u[1], t[2]*u[0]-t[0]*u[2], t[0]*u[1]-t[1]*u[0]];
      return Array.from({ length: seg + 1 }, (_, k) => { const g = k / seg * Math.PI * 2; return p.map((c, j) => c + (u[j] * Math.cos(g) + v[j] * Math.sin(g)) * r); });
    });
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < seg; k++) this.quad(n, rings[i-1][k], rings[i][k], rings[i][k+1], rings[i-1][k+1]);
  }
  done() { for (const p of Object.values(this.parts)) delete p.keys; return this.parts; }
}

export function buildShowcar(id) {
  const st = SHOWCARS[id], body = curve(st.body, 20), roof = curve(st.roof, 20);
  const z0 = body[0][0], z1 = body[body.length - 1][0], arch = st.wheelR + .055;
  // Bow the nose and tail in plan view and rake the faces back, so ends are not flat slabs.
  const warp = ([x, y, z]) => {
    const f = clamp((z0 + .7 - z) / .7, 0, 1), r = clamp((z - (z1 - .6)) / .6, 0, 1);
    return [x, y, z + f * f * (.30 * x * x + (st.mid ? .30 : .10) * Math.max(0, y - .2)) - r * r * (.14 * x * x + .10 * Math.max(0, y - .6))];
  };
  const M = new Mesher(warp);
  const zs = Array.from({ length: 131 }, (_, i) => lerp(z0, z1, i / 130));
  for (const wz of st.wheelZ) for (let k = 0; k <= 18; k++) zs.push(wz - Math.cos(Math.PI * k / 18) * arch);
  for (const m of [...moulds(id).side, ...moulds(id).top]) {
    const ks = m.pts.map(p => p[0]), a = Math.min(...ks), b = Math.max(...ks);
    for (const k of ks) zs.push(k - .045, k, k + .045);
    for (let z = a; z < b; z += .03) zs.push(z);
  }
  zs.sort((a, b) => a - b);
  const stations = zs.filter((z, i) => z >= z0 && z <= z1 && (!i || z - zs[i - 1] > .012));
  const F = 4; // pieces per cross-section segment
  const mold = moulds(id), pieces = [3, 6, 4, 6];
  const rawRing = z => {
    const [w, low0, sh, fe, deck] = [1,2,3,4,5].map(c => at(body, z, c));
    let low = low0, flare = 0;
    for (const wz of st.wheelZ) {
      const d = Math.abs(z - wz); if (d < arch) low = Math.max(low, st.wheelR + Math.sqrt(arch * arch - d * d));
      flare = Math.max(flare, Math.exp(-((d / (arch * .95)) ** 4)));
    }
    const top = sh + .045 * Math.log1p(Math.exp((low + .07 - sh) / .045)), h = top - low, tuck = .085 * Math.exp(-(((z - .15) / .75) ** 2)), F1 = 1 + .03 * flare;
    const c = [[0,low0,z],[w*.62,low0,z],[w*lerp(.74,.975,clamp(flare*1.3,0,1)),low,z],
      [w*(.985*F1),low+h*.17,z],                        // sill crease
      [w*(.955-tuck)*F1,low+h*.44,z],
      [w*(1.012-tuck*.3)*F1,low+h*.74,z],               // shoulder crease
      [w*.95*F1,top,z],[w*.80,Math.max(fe,top+.015),z],[w*.50,deck,z],[w*.22,deck+.014,z],[0,deck+.03,z]];
    // Each group is splined on its own, so the joins stay as crisp creases.
    return [[0,3],[3,5],[5,6],[6,10]].map(([i, j], gi) => curve(c.slice(i, j + 1), pieces[gi]));
  };
  const sculpt = (p, seg) => {
    let [x, y, z] = p;
    if (seg >= 2 && seg < 7) x -= press(z, y, mold.side);
    if (seg >= 6) y -= press(z, x, mold.top) * clamp(x / .05 + 100, 0, 1);
    return [x, y, z];
  };
  const groupStart = [0, 3, 5, 6];
  const ring = z => { // flat list of points; a parallel list says which crease group each segment is in
    const out = [], group = [], segs = [];
    rawRing(z).forEach((g, gi) => g.forEach((p, k) => {
      if (k === g.length - 1 && gi < 3) { out.push(sculpt(p, groupStart[gi + 1])); return; }
      const seg = groupStart[gi] + Math.floor(k / pieces[gi]); out.push(sculpt(p, seg)); group.push(gi); segs.push(seg);
    }));
    out.group = group; out.segs = segs; return out;
  };
  // Outermost body x at a given height, for strips that sit on the side.
  const sideX = (z, y) => { const r = ring(z); let best = 0; for (let j = 0; j < r.length - 1; j++) { const a = r[j], b = r[j + 1]; if (r.segs[j] >= 2 && r.segs[j] < 7 && (a[1] - y) * (b[1] - y) <= 0) best = Math.max(best, lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1] || 1))); } return best || at(body, z, 1) * .93; };
  const topY = (z, x) => { const r = ring(z), ax = Math.abs(x); let best = 0; for (let j = 0; j < r.length - 1; j++) { const a = r[j], b = r[j + 1]; if (r.segs[j] >= 6 && (a[0] - ax) * (b[0] - ax) <= 0) best = Math.max(best, lerp(a[1], b[1], (ax - a[0]) / (b[0] - a[0] || 1))); } return best || at(body, z, 5); };
  const mir = p => [-p[0], p[1], p[2]];
  const openAt = z => st.open && z > st.open[0] && z < st.open[1];
  let prev = ring(stations[0]);
  for (let i = 1; i < stations.length; i++) {
    const next = ring(stations[i]), zm = (stations[i] + stations[i - 1]) / 2;
    for (let j = 0; j < next.length - 1; j++) {
      const seg = next.segs[j];
      if (openAt(zm) && seg >= 7) continue; // cockpit opening
      const q = [prev[j], next[j], next[j + 1], prev[j + 1]];
      for (const m of [false, true]) {
        const pts = m ? [q[0], q[3], q[2], q[1]].map(mir) : q;
        if (seg < 2) { M.quad('carbon', ...pts); continue; }
        const uv = pts.map(p => uvOf(seg >= 6 ? MAP.top(p[2], p[0]) : MAP.side(p[2], p[1])));
        M.quad('paint', ...pts, uv, (seg >= 6 ? 't' : 's') + next.group[j]);
      }
    }
    prev = next;
  }
  for (const [z, map] of [[z0, MAP.front], [z1, MAP.rear]]) { // nose and tail faces, sliced so they follow the bow
    const r = ring(z);
    for (let j = 0; j < r.length - 1; j++) {
      const a = r[j], b = r[j + 1];
      for (let k = -8; k < 8; k++) {
        const p = (q, t) => [q[0] * t / 8, q[1], z];
        const lo = q => [p(q, k), p(q, k + 1)];
        const pts = [...lo(a), ...lo(b).reverse()];
        M.quad('paint', ...pts, pts.map(v => uvOf(map(v[0], v[1]))), 'e');
      }
    }
  }

  // ---------- glasshouse ----------
  const g0 = roof[0][0], g1 = roof[roof.length - 1][0];
  const belt = z => at(body, z, 5) - .012, shoulderW = z => at(body, z, 1);
  const cab = z => {
    const w = shoulderW(z), b = belt(z), r = Math.max(b + .01, at(roof, z, 1)), k = clamp((r - b) / .42, 0, 1);
    return curve([[w*.76,b,z],[w*lerp(.74,.64,k),lerp(b,r,.55),z],[w*lerp(.70,.55,k),lerp(b,r,.93),z],[w*lerp(.55,.42,k),r+.012,z],[0,r+.04,z]], F);
  };
  if (!st.open) {
    const N = 64;
    prev = cab(g0);
    for (let i = 1; i <= N; i++) {
      const z = lerp(g0, g1, i / N), next = cab(z), zm = z - (g1 - g0) / N / 2;
      const front = zm < roof[0][0] + .85, rear = zm > (st.mid ? .62 : .95);
      for (let j = 0; j < next.length - 1; j++) {
        const seg = Math.floor(j / F);
        let n = 'glass';
        if (seg < 2) n = (zm > (st.mid ? .55 : .9) || (zm > .12 && zm < .19)) ? (zm > .19 ? 'paint' : 'carbon') : 'glass';
        else if (seg === 2) n = 'paint';
        else n = front || rear ? (st.mid && rear ? 'carbon' : 'glass') : (st.mid ? 'paint' : 'carbon');
        const q = [prev[j], next[j], next[j + 1], prev[j + 1]];
        for (const m of [false, true]) {
          const pts = m ? [q[0], q[3], q[2], q[1]].map(mir) : q;
          M.quad(n, ...pts, n === 'paint' ? pts.map(() => uvOf([30, 30])) : undefined);
        }
      }
      prev = next;
    }
  } else {
    // Windscreen, frame, cockpit tub, seats, dash and roll humps.
    const N = 30, end = g1;
    for (let i = 0; i < N; i++) {
      const a = cab(lerp(g0, end, i / N)), b = cab(lerp(g0, end, (i + 1) / N));
      for (let j = 2 * F; j < a.length - 1; j++) for (const s of [1, -1]) M.quad('glass', ...[a[j], b[j], b[j + 1], a[j + 1]].map(p => [p[0] * s, p[1], p[2]]));
    }
    const edge = cab(end);
    for (const s of [1, -1]) {
      M.tube('carbon', Array.from({ length: 21 }, (_, i) => { const p = cab(lerp(g0, end, i / 20))[2 * F]; return [p[0] * s, p[1], p[2]]; }), .032);
      M.tube('carbon', edge.slice(2 * F).map(p => [p[0] * s, p[1], p[2]]), .03);
    }
    const [oa, ob] = st.open, floor = .34, cockpit = ring(oa).segs.indexOf(7);
    for (let i = 0; i < 24; i++) {
      const a = lerp(oa, ob, i / 24), b = lerp(oa, ob, (i + 1) / 24);
      for (const s of [1, -1]) {
        const ra = ring(a)[cockpit], rb = ring(b)[cockpit];
        M.quad('leatherDark', [ra[0] * s, ra[1], a], [rb[0] * s, rb[1], b], [rb[0] * s * .96, floor, b], [ra[0] * s * .96, floor, a]);
        M.quad('carbon', [0, floor, a], [0, floor, b], [rb[0] * s * .96, floor, b], [ra[0] * s * .96, floor, a]);
      }
    }
    for (const z of [oa, ob]) { const r = ring(z); for (let j = cockpit; j < r.length - 1; j++) for (const s of [1, -1]) M.quad('leatherDark', [r[j][0] * s, r[j][1], z], [r[j + 1][0] * s, r[j + 1][1], z], [r[j + 1][0] * s, floor, z], [r[j][0] * s, floor, z]); }
    M.box('carbon', 0, .70, oa + .12, 1.2, .14, .24, .9);
    M.box('screen', 0, .80, oa + .2, .26, .11, .03);
    M.box('carbon', 0, .52, .12, .22, .3, .95, .8);
    const wheel = Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2; return [-.38 + Math.cos(a) * .16, .77 + Math.sin(a) * .13, oa + .36 + Math.sin(a) * .03]; });
    M.tube('leatherDark', wheel, .026); M.box('carbon', -.38, .77, oa + .36, .3, .04, .04);
    for (const x of [-.4, .4]) {
      M.ball('leather', x, .46, .22, .24, .09, .26, 20, .6);                 // cushion
      M.ball('leather', x, .72, .50, .23, .32, .09, 20, .6);                 // backrest
      for (const s of [-1, 1]) { M.ball('leather', x + s * .21, .70, .46, .06, .27, .11, 12, .7); M.ball('leather', x + s * .22, .50, .22, .06, .09, .25, 12, .7); }
      M.ball('leather', x, 1.07, .53, .12, .12, .075, 16, .7);               // headrest
      M.ball('carbon', x, .9, ob + .02, .25, .2, .09, 16, .6);
      for (let k = 0; k < 14; k++) { // flowing rear buttresses behind each seat
        const h = t => .2 * (1 - t) ** 1.4, sect = k2 => { const t = k2 / 14, z = lerp(ob, 1.55, t), d = at(body, z, 5); return [[x - .23 * (1 - t * .5), d - .02, z], [x - .13 * (1 - t * .5), d + h(t), z], [x + .13 * (1 - t * .5), d + h(t), z], [x + .23 * (1 - t * .5), d - .02, z]]; };
        const a = sect(k), b = sect(k + 1); for (let j = 0; j < 3; j++) M.quad('paint', a[j], b[j], b[j + 1], a[j + 1], [0,1,2,3].map(() => uvOf([30, 30])));
      }
    }
  }

  // ---------- engine cover / hood / louvres ----------
  const deck = z => at(body, z, 5) + .02;
  if (st.mid) {
    const a = st.open ? 1.0 : 1.05;
    for (let i = 0; i < 6; i++) { const z = a + i * .17, w = .58 - i * .02, y = st.open ? deck(z) + .012 : Math.max(deck(z), at(roof, z, 1) + .05); M.solid('carbon', [[-w,y-.02,z],[w,y-.02,z],[w,y-.02,z+.11],[-w,y-.02,z+.11],[-w,y+.035,z+.01],[w,y+.035,z+.01],[w,y,z+.11],[-w,y,z+.11]]); }
  } else {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) M.box('carbon', s * .34, deck(-1.55 + i * .09) + .012, -1.55 + i * .09, .24, .02, .045, .8);
      for (let i = 0; i < 4; i++) { // quarter-window louvres
        const z = .98 + i * .17, p = cab(z)[F], b = cab(z + .09)[F];
        M.solid('carbon', [[s*(p[0]-.02),p[1]-.09,z],[s*(p[0]+.035),p[1]-.09,z],[s*(b[0]+.035),b[1]-.09,z+.09],[s*(b[0]-.02),b[1]-.09,z+.09],[s*(p[0]-.09),p[1]+.07,z+.03],[s*(p[0]-.035),p[1]+.07,z+.03],[s*(b[0]-.035),b[1]+.07,z+.12],[s*(b[0]-.09),b[1]+.07,z+.12]]);
      }
    }
  }

  // ---------- surround strips around every moulding ----------
  const edge = (pts, k = 9) => pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return Array.from({ length: k }, (_, n) => [lerp(p[0], q[0], n / k), lerp(p[1], q[1], n / k)]); }).concat([pts[0]]);
  for (const s of [-1, 1]) for (const m of mold.side) if (m.depth > .035) M.tube(m.trim ? 'accent' : 'paintPlain', edge(m.pts).map(([z, y]) => [s * (sideX(z, y) + .002), y, z]), m.trim ? .008 : .006, 6);
  for (const m of mold.top) M.tube('carbon', edge(m.pts, 18).map(([z, x]) => [x, topY(z, x) + .001, z]), .0048, 6);
  for (const s of [-1, 1]) {
    const sa = st.wheelZ[0] + arch + .02, sb = st.wheelZ[1] - arch - .02;
    M.tube('accent', Array.from({ length: 13 }, (_, i) => { const z = lerp(sa, sb, i / 12); return [s * (lerp(at(body, sa, 1), at(body, sb, 1), i / 12) + .052), .155, z]; }), .008, 6);
    if (!st.open) {
      M.tube('chrome', Array.from({ length: 41 }, (_, i) => { const p = cab(lerp(g0 + .04, g1 - .12, i / 40))[0]; return [s * (p[0] + .006), p[1] + .006, p[2]]; }), .009, 6);
      const seatZ = st.mid ? .12 : .42;
      M.ball('leather', s * .36, .74, seatZ + .2, .19, .26, .08, 14, .6); M.ball('leather', s * .36, 1.0, seatZ + .24, .09, .09, .06, 10, .7);
    }
  }
  if (!st.open) M.box('carbon', 0, at(body, -.55, 5) + .01, st.mid ? -.62 : -.4, 1.2, .1, .3, .85);

  // ---------- body furniture ----------
  const W = z => at(body, z, 1);
  for (const s of [-1, 1]) {
    // mirrors
    const mz = -.66, mx = W(mz) + .14, my = at(body, mz, 3) + .2;
    M.tube('carbon', [[s * W(mz) * .76, my - .11, mz - .06], [s * (mx - .06), my - .01, mz]], .022);
    M.ball('paintPlain', s * mx, my + .02, mz, .15, .065, .09, 18, .75);
    M.ball('mirror', s * mx, my + .018, mz + .062, .128, .05, .04, 18, .75);
    // side skirt and arch lips
    const sa = st.wheelZ[0] + arch + .03, sb = st.wheelZ[1] - arch - .03;
    M.solid('carbon', [[s*.78,.11,sa],[s*(W(sa)+.05),.11,sa],[s*(W(sb)+.05),.11,sb],[s*.78,.11,sb],[s*.78,.20,sa],[s*(W(sa)-.01),.19,sa],[s*(W(sb)-.01),.19,sb],[s*.78,.20,sb]]);
    for (const wz of st.wheelZ) {
      M.tube('carbon', Array.from({ length: 37 }, (_, i) => { const t = Math.PI * i / 36, z = wz - Math.cos(t) * arch; const r = ring(z), p = r[r.segs.indexOf(2)]; return [s * (p[0] + .006), p[1], z]; }), .022, 6);
      const p = i => { const t = Math.PI * i / 24; return [s * (st.track - .24), st.wheelR + Math.sin(t) * arch, wz - Math.cos(t) * arch]; };
      for (let i = 0; i < 24; i++) M.tri('dark', [s * (st.track - .24), st.wheelR, wz], p(i), p(i + 1));
    }
    // flush door handle and side marker
    const hz = st.mid ? .28 : .46; M.box('carbon', s * (W(hz) * .975), at(body, hz, 3) - .07, hz, .02, .028, .17);
    M.box('tail', s * (W(1.98) * .965), .5, 1.98, .02, .03, .16); M.box('amber', s * (W(-1.93) * .97), .46, -1.93, .02, .028, .15);
    // vertical vane inside the side scoop
    if (st.mid) M.tube('accent', [[s * (sideX(.72, .34) + .01), .34, .72], [s * (sideX(.9, .55) + .06), .55, .9], [s * (sideX(1.0, .74) + .01), .74, 1.0]], .014, 8);
  }

  // ---------- nose ----------
  const nose = z0 - .004, fw = st.body[0][1];
  const bar = (n, pts, r, z = nose - .012) => M.tube(n, pts.map(([x, y]) => [x, y, z]), r, 8);
  const line = (a, b, k = 8) => Array.from({ length: k + 1 }, (_, i) => [lerp(a[0], b[0], i / k), lerp(a[1], b[1], i / k)]);
  const half = fw + .24, lipAt = (u, y, out) => [u * (half + out), y, z0 - .05 - out + .46 * u ** 6];
  for (let i = 0; i < 20; i++) {
    const u = i / 10 - 1, v = (i + 1) / 10 - 1, a = lipAt(u, .10, .02), b = lipAt(v, .10, .02), c = [b[0], .10, z0 + .42], d = [a[0], .10, z0 + .42], up = p => [p[0], p[1] + .045, p[2]];
    M.solid('carbon', [a, b, c, d, up(a), up(b), up(c), up(d)]);
  }
  M.tube('accent', Array.from({ length: 41 }, (_, i) => lipAt(i / 20 - 1, .125, .028)), .009, 6);

  for (const s of [-1, 1]) {
    if (st.mid) {
      // Original signature: two rising light blades in each intake, slim hooded lamps above.
      bar('drl', line([s * .37, .18], [s * .48, .28]), .009); bar('drl', line([s * .46, .18], [s * .56, .28]), .009);
      const lz = -2.02, lp = (u, v) => [s * (lerp(.46, .8, u)), at(body, lz + u * .24, 5) + .02 + v + u * .03, lz + u * .24 + v];
      M.tube('carbon', [0,.25,.5,.75,1].map(u => lp(u, 0)), .035);
      for (const u of [.22, .48, .74]) M.ball('lamp', ...lp(u, .028), .045, .022, .04, 10);
      M.tube('drl', [0,.25,.5,.75,1].map(u => { const p = lp(u, .012); return [p[0], p[1], p[2] - .04]; }), .006);
    } else {
      M.box('dark', s * .6, .53, nose - .004, .34, .085, .015);
      bar('drl', line([s * .44, .57], [s * .76, .57]), .009, nose - .02);
      for (const x of [.52, .67]) M.ball('lamp', s * x, .525, nose - .012, .034, .034, .025, 14);
      bar('amber', line([s * .60, .34], [s * .72, .34]), .008);
      for (let i = 0; i < 3; i++) M.box('carbon', s * .66, .22 + i * .045, nose - .03, .26, .012, .04);
    }
    M.solid('carbon', [[s*(fw+.12),.15,z0+.05],[s*(fw+.14),.15,z0+.05],[s*(fw+.33),.15,z0+.4],[s*(fw+.31),.15,z0+.4],[s*(fw+.11),.27,z0+.12],[s*(fw+.13),.27,z0+.12],[s*(fw+.32),.22,z0+.4],[s*(fw+.30),.22,z0+.4]]);
  }
  for (let i = 0; i < (st.mid ? 3 : 5); i++) M.tube('carbon', line([-.3, .19 + i * .03 * (st.mid ? 1 : 2)], [.3, .19 + i * .03 * (st.mid ? 1 : 2)], 12).map(([x, y]) => [x, y, nose - .016]), .006, 6);
  M.box('plate', 0, st.mid ? .275 : .34, nose - .03, .42, .11, .012);
  { const p = M.part('plate'); for (let i = 0; i < p.positions.length / 3; i++) { p.uvs[i * 2] = .5 - p.positions[i * 3] / .42; p.uvs[i * 2 + 1] = .5 + (p.positions[i * 3 + 1] - (st.mid ? .275 : .34)) / .11; } }

  // ---------- tail ----------
  const tail = z1 + .006, rear = (n, a, b, r) => bar(n, line(a, b, 12), r, tail + .012), rw = st.body[st.body.length - 1][1];
  for (const s of [-1, 1]) {
    if (st.mid) {
      rear('tail', [s * .03, .72], [s * .72, .74], .011); rear('tail', [s * .72, .74], [s * .86, .62], .011); rear('tail', [s * .46, .68], [s * .66, .685], .007);
    } else {
      rear('tail', [s * .38, .77], [s * .76, .78], .022); rear('tail', [s * .42, .70], [s * .76, .71], .014);
    }
    for (const x of st.mid ? [.1] : [.46, .63]) { // exhaust tips
      const r = st.mid ? .085 : .062, y = st.mid ? .50 : .40;
      for (const [n, rr, len] of [['chrome', r, .09], ['dark', r * .7, .095]]) M.tube(n, [[s * x, y, z1 - .03], [s * x, y, z1 + len]], rr, 20);
      const c = [s * x, y, z1 + .096]; for (let i = 0; i < 20; i++) { const p = k => [c[0] + Math.cos(k / 20 * Math.PI * 2) * r * .68, c[1] + Math.sin(k / 20 * Math.PI * 2) * r * .68, c[2]]; M.tri('dark', c, p(i), p(i + 1)); }
    }
  }
  M.solid('carbon', [[-rw*.78,.20,z1-.3],[rw*.78,.20,z1-.3],[rw*.86,.27,z1+.1],[-rw*.86,.27,z1+.1],[-rw*.9,.38,z1-.3],[rw*.9,.38,z1-.3],[rw*.9,.38,z1+.02],[-rw*.9,.38,z1+.02]]);
  for (let i = -3; i <= 3; i++) M.box('carbon', i * .17, .24, z1 - .02, .022, .15, .3);
  M.box('tail', 0, .31, z1 + .09, .09, .07, .03);
  if (st.mid) {
    const y = deck(2.14) + .03; M.solid('paintPlain', [[-.93,y,2.06],[.93,y,2.06],[.93,y+.06,2.3],[-.93,y+.06,2.3],[-.93,y+.035,2.05],[.93,y+.035,2.05],[.93,y+.085,2.3],[-.93,y+.085,2.3]]);
    for (const s of [-.93, 0, .93]) M.box('carbon', s, y - .02, 2.16, .04, .08, .16);
  } else {
    const y = 1.19, z = 2.14;
    M.solid('carbon', [[-1.02,y,z-.18],[1.02,y,z-.18],[1.02,y+.02,z+.17],[-1.02,y+.02,z+.17],[-1.02,y+.035,z-.17],[1.02,y+.035,z-.17],[1.02,y+.065,z+.17],[-1.02,y+.065,z+.17]]);
    for (const s of [-1, 1]) {
      M.solid('carbon', [[s*.6,.93,1.98],[s*.64,.93,1.98],[s*.64,.93,2.16],[s*.6,.93,2.16],[s*.6,y+.01,2.1],[s*.64,y+.01,2.1],[s*.64,y+.02,2.22],[s*.6,y+.02,2.22]]);
      M.box('carbon', s * 1.03, y + .02, z + .01, .03, .2, .42, .8);
    }
  }
  M.tube('carbon', [[.0, deck(1.9), 1.9], [.0, deck(1.9) + .06, 1.94]], .012);
  // badges: the APEX triangle on nose and tail
  for (const [y, z] of [[deck(-2.0) + .012, -2.02]]) M.tri('badge', [0, y + .002, z - .07], [-.05, y + .012, z + .02], [.05, y + .012, z + .02], [[.5, 1], [0, 0], [1, 0]]);
  M.quad('badge', [.06, .80, tail + .008], [-.06, .80, tail + .008], [-.06, .89, tail + .004], [.06, .89, tail + .004], [[0,0],[1,0],[1,1],[0,1]], 'b');

  return { parts: M.done(), wheel: buildShowWheel(st), z0, z1: z1 };
}

// Wheel centred on the origin, axle along x, outer face towards +x.
function buildShowWheel(st) {
  const R = st.wheelR, M = new Mesher(), SEG = 40;
  const P = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r];
  const lathe = (n, prof) => { for (let i = 0; i < SEG; i++) { const a = i / SEG * Math.PI * 2, b = (i + 1) / SEG * Math.PI * 2; for (let j = 0; j < prof.length - 1; j++) M.quad(n, P(prof[j][0], prof[j][1] * R, a), P(prof[j+1][0], prof[j+1][1] * R, a), P(prof[j+1][0], prof[j+1][1] * R, b), P(prof[j][0], prof[j][1] * R, b)); } };
  const half = [[-.15,.75],[-.168,.84],[-.162,.94],[-.135,.99],[-.09,1],[-.078,.97],[-.062,.97],[-.05,1],[-.012,1],[0,.97]];
  lathe('tyre', [...half, ...half.map(([x, r]) => [-x, r]).reverse()]);
  const disc = (n, x, r0, r1) => { for (let i = 0; i < SEG; i++) { const a = i / SEG * Math.PI * 2, b = (i + 1) / SEG * Math.PI * 2, q = [P(x, r0, a), P(x, r1, a), P(x, r1, b), P(x, r0, b)]; M.quad(n, ...q, q.map(p => [.5 - p[2] / (2 * r1), .5 + p[1] / (2 * r1)])); } };
  disc('sidewall', .151, R * .75, R * .93);
  lathe('rim', [[.15,.755],[.168,.74],[.17,.715],[.14,.69],[.05,.67],[-.15,.68]]);
  lathe('dark', [[-.08,.67],[-.08,0]]);
  disc('disc', .01, R * .17, R * .6);
  const spoke = (a0, a1, r0, r1, w, px0, px1, t = .03) => {
    const dish = r => -.065 * clamp((.69 - r) / .5, 0, 1), x0 = px0 + dish(r0), x1 = px1 + dish(r1);
    const c = (r, a, x, side) => P(x, r * R, a + side * w / (2 * r));
    M.solid('rim', [c(r0,a0,x0-t,-1), c(r1,a1,x1-t,-1), c(r1,a1,x1-t,1), c(r0,a0,x0-t,1), c(r0,a0,x0,-.7), c(r1,a1,x1,-.7), c(r1,a1,x1,.7), c(r0,a0,x0,.7)]);
  };
  if (st.wheel === 'mesh') for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, s = Math.PI / 10; spoke(a, a + s, .17, .46, .05, .14, .145); spoke(a, a - s, .17, .46, .05, .14, .145); spoke(a + s, a + s * 1.8, .46, .69, .04, .145, .155); spoke(a + s, a + s * .2, .46, .69, .04, .145, .155); }
  if (st.wheel === 'twin') for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; spoke(a - .06, a - .27, .17, .69, .045, .15, .15); spoke(a + .06, a + .27, .17, .69, .045, .15, .15); }
  if (st.wheel === 'split') for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; spoke(a, a + .06, .17, .45, .13, .15, .14); spoke(a + .06, a - .1, .43, .69, .05, .14, .155); spoke(a + .06, a + .25, .43, .69, .05, .14, .155); }
  lathe('rim', [[.11,0],[.11,.12],[.085,.18],[.04,.2]]);
  disc('badge', .112, 0, R * .085);
  lathe('accent', [[.168,.738],[.173,.728],[.168,.716]]);
  for (let k = 0; k < 24; k++) M.ball('chrome', .166, Math.cos(k / 24 * 6.283) * R * .70, Math.sin(k / 24 * 6.283) * R * .70, .006, .007, .007, 6);
  for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283; for (const sx of [-1, 1]) M.quad('tyre', P(sx * .012, R * 1.008, a), P(sx * .075, R * 1.006, a + .05), P(sx * .075, R * 1.006, a + .11), P(sx * .012, R * 1.008, a + .06)); }
  for (let k = 0; k < 5; k++) M.ball('chrome', .098, Math.cos(k / 5 * 6.283 + .3) * R * .15, Math.sin(k / 5 * 6.283 + .3) * R * .15, .018, .013, .013, 8);
  return M.done();
}
// Calipers stay still while the wheel spins.
export function buildCaliper(R) {
  const M = new Mesher(), P = (x, r, a) => [x, Math.cos(a) * r * R, Math.sin(a) * r * R];
  for (let i = 0; i < 12; i++) { const a = .75 + i * .11, b = a + .112; M.solid('caliper', [P(.0,.42,a), P(.0,.42,b), P(.0,.65,b), P(.0,.65,a), P(.085,.42,a), P(.085,.42,b), P(.085,.63,b), P(.085,.63,a)]); }
  return M.done();
}

// ---------- materials and textures ----------
export function materialSpecs(id) {
  const st = SHOWCARS[id];
  return {
    paint: { color: '#ffffff', map: 'livery', rough: .24, metal: .35, coat: 1 },
    accent: { color: id === 'marauder' ? '#e8d2a0' : '#d9b368', rough: .22, metal: 1 },
    paintPlain: { color: st.color, rough: .24, metal: .35, coat: 1 },
    carbon: { color: '#ffffff', map: 'carbon', rough: .38, metal: .35, coat: .6 },
    dark: { color: '#050607', rough: .9, metal: 0 },
    glass: { color: '#0a1622', rough: .03, metal: .9, opacity: .7 },
    mirror: { color: '#9fb4c8', rough: .03, metal: 1 },
    chrome: { color: '#cfd5de', rough: .18, metal: 1 },
    rim: { color: id === 'marauder' ? '#1b1d22' : '#24272d', rough: .25, metal: .85 },
    tyre: { color: '#0d0e10', rough: .93, metal: 0 },
    sidewall: { color: '#ffffff', map: 'sidewall', rough: .85, metal: 0 },
    disc: { color: '#ffffff', map: 'disc', rough: .42, metal: .8 },
    caliper: { color: '#d71920', rough: .35, metal: .35, coat: .8 },
    leather: { color: '#ffffff', map: 'leather', rough: .7, metal: 0 },
    leatherDark: { color: '#17181c', rough: .75, metal: 0 },
    screen: { color: '#04101c', rough: .2, metal: 0, emissive: '#1b6fa8', glow: .7 },
    lamp: { color: '#ffffff', rough: .1, metal: .2, emissive: '#eaf4ff', glow: 2.4 },
    drl: { color: '#ffffff', rough: .2, metal: 0, emissive: '#e6f2ff', glow: 2 },
    tail: { color: '#6d0008', rough: .2, metal: .2, emissive: '#ff101c', glow: 1.7 },
    amber: { color: '#7a3b00', rough: .3, metal: .2, emissive: '#ff8a00', glow: 1 },
    plate: { color: '#ffffff', map: 'plate', rough: .45, metal: 0 },
    badge: { color: '#ffffff', map: 'badge', rough: .25, metal: .7 }
  };
}
export const TEXTURE_SIZE = { livery: [2048, 2048], carbon: [256, 256], sidewall: [512, 512], disc: [512, 512], leather: [256, 256], plate: [512, 128], badge: [128, 128] };

export function drawTexture(name, id, g) {
  const st = SHOWCARS[id], [w, h] = TEXTURE_SIZE[name];
  const poly = (map, pts, fill, stroke, lw = 4) => {
    g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...map(...p))); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  };
  const path = (map, pts, color = '#0a0b0d', lw = 4) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...map(...p))); g.strokeStyle = color; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); if (color === '#0a0b0d') { g.save(); g.translate(0, lw * .85); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = lw * .5; g.stroke(); g.restore(); } };
  const mesh = (map, pts, cell = 13) => { // honeycomb grille clipped to a shape
    g.save(); poly(map, pts, '#050608'); g.clip(); g.strokeStyle = '#33373e'; g.lineWidth = 2.5;
    const xs = pts.map(p => map(...p)[0]), ys = pts.map(p => map(...p)[1]), dy = cell * .866;
    for (let row = 0, y = Math.min(...ys); y < Math.max(...ys) + cell; y += dy * 2 / 1.5, row++) for (let x = Math.min(...xs) + (row % 2) * cell * .75; x < Math.max(...xs) + cell; x += cell * 1.5) {
      g.beginPath(); for (let k = 0; k < 6; k++) g[k ? 'lineTo' : 'moveTo'](x + Math.cos(k * Math.PI / 3) * cell * .62, y + Math.sin(k * Math.PI / 3) * cell * .62); g.closePath(); g.stroke();
    }
    g.restore(); poly(map, pts, null, '#1c1f25', 7);
  };
  if (name === 'livery') {
    g.fillStyle = st.color; g.fillRect(0, 0, w, h);
    const { side, top, front, rear } = MAP, dark = '#0b0c0f';
    let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 70000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.09)'; g.fillRect(random() * w, random() * h, 2, 2); }
    if (st.mid) {
      // door, fuel flap, side intake, lower blackout
      path(side, [[-.78,.24],[-.86,.52],[-.80,.74],[.52,.78],[.68,.72],[.60,.24],[-.78,.24]]);
      path(side, [[-1.0,.56],[-.55,.46],[.5,.40],[.68,.36]], 'rgba(0,0,0,.35)', 5);
      path(side, [[-1.0,.575],[-.55,.475],[.5,.415]], 'rgba(255,255,255,.3)', 3);
      g.beginPath(); g.arc(...side(1.5, .85), 30, 0, 7); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3; g.stroke();
      poly(side, [[-.95,.17],[.9,.17],[.85,.25],[-.9,.23]], dark);
      for (const s of [-1, 1]) {
        path(top, [[-2.25,.30*s],[-1.6,.46*s],[-1.0,.62*s]]); path(top, [[-1.95,.0],[-1.95,.34*s]]);
        path(top, [[-2.0,.20*s],[-1.1,.34*s]], 'rgba(0,0,0,.3)', 6);
        poly(top, [[1.05,.66*s],[1.55,.70*s],[1.62,.86*s],[1.28,.84*s]], dark);
      }
      poly(top, [[-1.3,-.42],[-.98,-.58],[-.98,.58],[-1.3,.42]], dark);
      poly(top, [[.95,-.62],[2.02,-.54],[2.02,.54],[.95,.62]], dark);
      for (const s of [-1, 1]) {
        mesh(front, [[.30*s,.155],[.66*s,.155],[.76*s,.30],[.62*s,.335],[.34*s,.31]]);
        mesh(rear, [[.08*s,.56],[.82*s,.56],[.74*s,.66],[.08*s,.66]]);
      }
      mesh(front, [[-.30,.16],[.30,.16],[.27,.265],[-.27,.265]], 10);
      poly(rear, [[-.95,.68],[.95,.68],[.9,.77],[-.9,.77]], dark);
      poly(rear, [[-.98,.34],[.98,.34],[.92,.54],[-.92,.54]], '#15171b');
    } else {
      // Original "rising shards" livery: forward-leaning blades that grow towards the tail.
      const o = st.accent, shard = (z, y, len, ht, lean) => poly(side, [[z,y],[z+len,y],[z+len+lean,y+ht],[z+lean+len*.45,y+ht]], o, dark, 6);
      shard(.05, .27, .20, .20, .20); shard(.30, .27, .24, .34, .34); shard(.58, .27, .27, .52, .52);
      shard(1.86, .46, .18, .34, .28); shard(2.1, .50, .14, .36, .26);
      for (const [y, a, b] of [[.83,.75,1.75],[.89,1.2,2.25]]) poly(side, [[a,y],[b,y+.025],[b+.1,y+.055],[a+.22,y+.03]], o, dark, 4);
      for (let i = 0; i < 14; i++) for (let j = 0; j < 4; j++) { g.fillStyle = o; const s = 15 - i * .9; g.fillRect(...side(-.1 - i * .065 - j * .03, .30 + j * .045), s, s * .55); }
      poly(side, [[-.98,.72],[-.55,.70],[-.86,.62],[-1.02,.46],[-.96,.62]], o, dark, 5);
      poly(side, [[-.3,.70],[-.1,.44],[-.3,.52],[-.5,.44]], '#f4f5f7', dark, 4); // APEX arrowhead, reads the same on both sides
      path(side, [[-.74,.26],[-.80,.60],[-.66,.84],[.62,.87],[.70,.60],[.64,.26],[-.74,.26]]);
      poly(side, [[-.95,.20],[.9,.20],[.85,.265],[-.9,.265]], dark);
      poly(side, [[-.93,.66],[-.80,.72],[-.82,.42],[-.92,.40]], dark);
      for (const s of [-1, 1]) {
        poly(top, [[-2.4,.10*s],[-2.4,.22*s],[2.4,.22*s],[2.4,.10*s]], o);
        poly(top, [[-2.4,.25*s],[-2.4,.28*s],[2.4,.28*s],[2.4,.25*s]], o);
        poly(top, [[-1.65,.23*s],[-1.12,.25*s],[-1.12,.45*s],[-1.65,.43*s]], dark);
        path(top, [[-2.25,.60*s],[-1.0,.68*s],[.0,.72*s]]);
        poly(front, [[.42*s,.47],[.82*s,.48],[.78*s,.60],[.42*s,.59]], dark);
        poly(front, [[.50*s,.19],[.84*s,.22],[.80*s,.38],[.54*s,.37]], o);
        mesh(front, [[.54*s,.20],[.80*s,.23],[.77*s,.35],[.56*s,.34]]);
        poly(rear, [[.32*s,.65],[.82*s,.66],[.80*s,.82],[.32*s,.81]], dark);
        poly(rear, [[.68*s,.46],[.92*s,.52],[.86*s,.62],[.68*s,.58]], o);
      }
      mesh(front, [[-.40,.43],[.40,.43],[.36,.60],[-.36,.60]], 16);
      mesh(front, [[-.48,.19],[.48,.19],[.42,.31],[-.42,.31]]);
      poly(rear, [[-.3,.70],[.3,.70],[.3,.79],[-.3,.79]], dark);
      poly(rear, [[-.32,.48],[.32,.48],[.32,.62],[-.32,.62]], '#2a2d33', dark);
      g.font = 'italic 900 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#d9dde4'; g.fillText('MARAUDER', ...rear(0, .745));
    }
    for (const [map, list] of [[side, moulds(id).side], [top, moulds(id).top]]) for (const m of list) {
      poly(map, m.pts, m.trim ? 'rgba(4,5,7,.93)' : 'rgba(0,0,0,.28)', 'rgba(0,0,0,.6)', 5);
      if (m.trim) { g.save(); poly(map, m.pts); g.clip(); g.strokeStyle = '#2b2f36'; g.lineWidth = 7; const [x, y] = map(...m.pts[0]); for (let k = -20; k < 20; k++) { g.beginPath(); g.moveTo(x - 300, y + k * 26); g.lineTo(x + 500, y + k * 26 + 60); g.stroke(); } g.restore(); }
    }
    g.fillStyle = st.color; g.fillRect(0, 0, 60, 60); // plain swatch used by small painted parts
  } else if (name === 'carbon') {
    g.fillStyle = '#111317'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { const v = ((x + y * 2) / 16) % 4 < 2; const gr = g.createLinearGradient(x, y, x + (v ? 16 : 0), y + (v ? 0 : 16)); gr.addColorStop(0, '#0c0d10'); gr.addColorStop(.5, v ? '#2b2f36' : '#1d2025'); gr.addColorStop(1, '#0c0d10'); g.fillStyle = gr; g.fillRect(x, y, 16, 16); }
  } else if (name === 'sidewall') {
    g.fillStyle = '#0e0f11'; g.fillRect(0, 0, w, h); g.translate(256, 256);
    for (const r of [252, 214]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = '#22242a'; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = '#b9bdc4'; g.font = '800 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [text, mid] of [['APEX GRIP', -Math.PI / 2], ['305/30 R20', Math.PI / 2]]) [...text].forEach((c, i) => { g.save(); g.rotate(mid + (i - (text.length - 1) / 2) * .095 + Math.PI / 2); g.fillText(c, 0, -232); g.restore(); });
    g.setTransform(1, 0, 0, 1, 0, 0);
  } else if (name === 'disc') {
    g.fillStyle = '#777c83'; g.fillRect(0, 0, w, h); g.translate(256, 256);
    for (let r = 80; r < 256; r += 6) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = r % 12 ? '#858a91' : '#696e75'; g.lineWidth = 3; g.stroke(); }
    g.fillStyle = '#15171a'; for (let k = 0; k < 24; k++) for (let j = 0; j < 4; j++) { const a = k / 24 * 6.283 + j * .07; g.beginPath(); g.arc(Math.cos(a) * (130 + j * 30), Math.sin(a) * (130 + j * 30), 8, 0, 7); g.fill(); }
    g.beginPath(); g.arc(0, 0, 105, 0, 7); g.fillStyle = '#2b2e33'; g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
  } else if (name === 'leather') {
    g.fillStyle = '#d8c7a8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.12)' : 'rgba(80,50,20,.12)'; g.fillRect((i * 97) % w, (i * 57 + i * i) % h, 2, 2); }
    g.strokeStyle = '#8a7556'; g.lineWidth = 2; g.setLineDash([7, 5]);
    for (let x = -256; x < 512; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 256, 256); g.moveTo(x + 256, 0); g.lineTo(x, 256); g.stroke(); }
    g.setLineDash([]);
  } else if (name === 'plate') {
    g.fillStyle = '#0c0e12'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9aa0a8'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#f4f5f7'; g.font = 'italic 900 68px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(st.name.replace('Apex ', '').replace(' Open', '').toUpperCase(), w / 2, h / 2 + 4);
  } else {
    g.fillStyle = '#15161a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d8b45a'; g.lineWidth = 13; g.lineJoin = 'round'; g.beginPath(); g.moveTo(64, 14); g.lineTo(112, 108); g.lineTo(64, 76); g.lineTo(16, 108); g.closePath(); g.stroke();
  }
}
