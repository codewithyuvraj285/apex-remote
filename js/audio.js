// All sounds are synthesised with Web Audio, so no sound files are needed.
export class RaceAudio {
  constructor() { this.ctx = null; this.enabled = true; this.gear = 1; }
  unlock() {
    if (!this.ctx) { try { this.build(); } catch (e) { console.warn('Audio unavailable', e); this.ctx = null; return; } }
    if (this.enabled && this.ctx.state === 'suspended') this.ctx.resume();
  }
  setEnabled(on) { this.enabled = on; if (!this.ctx) return; on ? this.ctx.resume() : this.ctx.suspend(); }
  build() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.out = ctx.createDynamicsCompressor(); this.out.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Engine: three detuned voices through a soft distortion and a moving filter.
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 512 - 1) * 2.6);
    shaper.curve = curve;
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.Q.value = 3;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    shaper.connect(this.engineFilter); this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.out);
    this.voices = [['sawtooth', 1, .5], ['square', .5, .35], ['sawtooth', 1.505, .22]].map(([type, ratio, level]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; g.gain.value = level; o.connect(g); g.connect(shaper); o.start(); return { o, ratio };
    });
    this.wind = this.loop('lowpass', 600, .7);
    this.skid = this.loop('bandpass', 1900, 9);
    this.rumble = this.loop('lowpass', 130, 1);
    this.nitro = this.loop('highpass', 2400, .8);
    this.brake = this.loop('bandpass', 3400, 14);
  }
  loop(type, frequency, q) {
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    src.buffer = this.noise; src.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(this.out); src.start(); return { filter, gain };
  }
  update({ active, speed, throttle, nitro, skid, braking, offRoad }) {
    if (!this.ctx || !this.enabled) return 0;
    const t = this.ctx.currentTime, set = (param, v, tc = .06) => param.setTargetAtTime(v, t, tc);
    const tops = [0, 16, 28, 41, 55, 70, 200];
    let gear = this.gear;
    if (speed > tops[gear]) gear++; else if (gear > 1 && speed < tops[gear - 1] - 3) gear--;
    if (gear > this.gear) this.shift();
    this.gear = gear;
    const low = tops[gear - 1], span = Math.min(tops[gear], 96) - low;
    const rpm = Math.max(0, Math.min(1, (speed - low) / span));
    const freq = 46 + rpm * 92 + gear * 7 + (nitro ? 18 : 0);
    for (const v of this.voices) set(v.o.frequency, freq * v.ratio, .045);
    set(this.engineFilter.frequency, 280 + rpm * 900 + (throttle ? 700 : 0));
    set(this.engineGain.gain, active ? (throttle ? .13 : .07) : 0, .1);
    set(this.wind.gain.gain, active ? Math.min(.16, speed * speed / 42000) : 0, .15);
    set(this.wind.filter.frequency, 300 + speed * 14);
    set(this.skid.gain.gain, active ? skid * .12 : 0, .05);
    set(this.rumble.gain.gain, active && offRoad ? .5 : 0, .05);
    set(this.nitro.gain.gain, active && nitro ? .09 : 0, .08);
    set(this.brake.gain.gain, active && braking && speed > 20 ? .045 : 0, .05);
    return (gear - 1 + rpm) / 6;
  }
  tone(type, from, to, length, level, delay = 0) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + length + .02);
  }
  burst(type, from, to, length, level, attack = .01, delay = 0) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay, src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(.001, t + length);
    src.connect(f); f.connect(g); g.connect(this.out); src.start(t); src.stop(t + length + .02);
  }
  shift() { this.burst('lowpass', 900, 200, .12, .12); }
  passBy() { this.burst('bandpass', 2200, 260, .8, .5, .3); this.tone('sawtooth', 190, 95, .7, .05, .1); }
  nitroStart() { this.burst('highpass', 500, 5000, .5, .3, .05); }
  crash() { this.burst('lowpass', 6000, 120, .9, .9); this.tone('triangle', 120, 30, .5, .5); for (let i = 0; i < 6; i++) this.tone('square', 900 + Math.random() * 1800, 300, .12, .08, .05 + Math.random() * .4); }
  countdown(go) { this.tone('square', go ? 1040 : 520, go ? 1040 : 520, go ? .5 : .18, .12); }
  checkpoint() { this.tone('sine', 880, 880, .12, .18); this.tone('sine', 1320, 1320, .25, .18, .12); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, .4, .2, i * .14)); }
}
