// Race track as curvature over distance. +curvature = right-hand bend.
export const RACE_LENGTH = 6000;
export const ROAD_HALF = 9; // half the asphalt width in metres
export const LANES = [-6.75, -2.25, 2.25, 6.75];
const SEGMENTS = [ // [length m, radius m]  (0 = straight, negative = left)
  [140,0],[170,150],[80,0],[150,-105],[60,-260],[110,0],[130,85],[90,0],[120,-90],[120,90],
  [180,0],[220,170],[70,0],[140,-80],[100,0],[100,120],[100,-120],[160,0],[190,-140],[90,0],
  [150,95],[120,0],[130,-100],[200,220],[300,0]
];
for (const seg of SEGMENTS) { // more and tighter bends: shorter straights, smaller radii
  if (seg[1]) { seg[1] = Math.sign(seg[1]) * Math.max(62, Math.abs(seg[1]) * .62); seg[0] *= 1.1; } else seg[0] *= .5;
}
const LOOP = SEGMENTS.reduce((n, s) => n + s[0], 0);
function rawCurvature(s) {
  let u = ((s % LOOP) + LOOP) % LOOP;
  for (const [len, r] of SEGMENTS) { if (u < len) return r ? 1 / r : 0; u -= len; }
  return 0;
}
// Averaging over 40 m gives smooth corner entry and exit.
export function curvature(s) {
  let sum = 0;
  for (let o = -20; o <= 20; o += 5) sum += rawCurvature(s + o);
  return sum / 9;
}
const STEP = 2, BACK = 80, AHEAD = 420, COUNT = (BACK + AHEAD) / STEP + 1;
// Road shape around the car: the car sits at (0,0) with the road pointing to -z.
export class RoadFrame {
  constructor() { this.x = new Float32Array(COUNT); this.z = new Float32Array(COUNT); this.h = new Float32Array(COUNT); this.s = 0; }
  update(s) {
    this.s = s;
    const origin = BACK / STEP;
    this.x[origin] = this.z[origin] = this.h[origin] = 0;
    for (const dir of [1, -1]) {
      for (let i = origin + dir; i >= 0 && i < COUNT; i += dir) {
        const prev = i - dir, mid = s + (prev - origin) * STEP + dir * STEP / 2;
        const h = this.h[prev] + dir * curvature(mid) * STEP, hm = (h + this.h[prev]) / 2;
        this.h[i] = h;
        this.x[i] = this.x[prev] + dir * Math.sin(hm) * STEP;
        this.z[i] = this.z[prev] - dir * Math.cos(hm) * STEP;
      }
    }
  }
  // ds = metres ahead of the car, lat = metres right of the centre line.
  at(ds, lat = 0, out = {}) {
    const f = Math.min(COUNT - 1.001, Math.max(0, (ds + BACK) / STEP)), i = Math.floor(f), t = f - i;
    const h = this.h[i] + (this.h[i + 1] - this.h[i]) * t;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t + Math.cos(h) * lat;
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t + Math.sin(h) * lat;
    out.h = h;
    return out;
  }
}
