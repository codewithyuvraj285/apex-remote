// All sounds are synthesised with Web Audio, so no sound files are needed.
// Engine character per car: firing pitch (idle + range), harmonic recipe and extras.
const VOICES = {
  vesta:    { idle: 62, range: 150, step: 9, harmonics: [1, .8, .55, .7, .35, .45, .2, .25, .12, .1], formant: 950, bright: 2600, sub: .18, breath: .35, lope: .08, spread: 9, turbo: .012, pops: 5 },
  riviera:  { idle: 66, range: 165, step: 9, harmonics: [1, .6, .8, .45, .6, .25, .35, .2, .18, .14], formant: 1300, bright: 3200, sub: .14, breath: .3, lope: .06, spread: 7, turbo: .01, pops: 6 },
  marauder: { idle: 38, range: 78, step: 6, harmonics: [1, .95, .5, .6, .2, .25, .1, .08], formant: 260, bright: 1500, sub: .5, breath: .7, lope: .28, spread: 17, turbo: 0, pops: 4 },
  gmc:      { idle: 34, range: 62, step: 5, harmonics: [1, .7, .35, .25, .12, .08], formant: 180, bright: 900, sub: .55, breath: .6, lope: .15, spread: 12, turbo: .006, pops: 0 }
};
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
    // Engine bus: tone and exhaust noise -> soft drive -> moving filter -> gain, with a short room reflection.
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.2 + .15) - Math.tanh(.15); }
    shaper.curve = curve; shaper.oversample = '2x';
    this.drive = ctx.createGain(); this.drive.gain.value = .7;
    this.body = ctx.createBiquadFilter(); this.body.type = 'peaking'; this.body.Q.value = 1.1; this.body.gain.value = 7;
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.Q.value = 1.4;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.drive.connect(shaper); shaper.connect(this.body); this.body.connect(this.engineFilter); this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.out);
    const room = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * .45, ctx.sampleRate), wet = ctx.createGain();
    for (let c = 0; c < 2; c++) { const r = ir.getChannelData(c); for (let i = 0; i < r.length; i++) r[i] = (Math.random() * 2 - 1) * (1 - i / r.length) ** 3; }
    room.buffer = ir; wet.gain.value = .12; this.engineGain.connect(room); room.connect(wet); wet.connect(this.out);
    const osc = (level, dest) => { const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = level; o.connect(g); g.connect(dest); o.start(); return { o, g }; };
    this.main = osc(.5, this.drive); this.twin = osc(.3, this.drive); this.sub = osc(.3, this.drive); this.sub.o.type = 'sine';
    // Exhaust breath: noise pulsed at the firing rate, so it sounds like combustion rather than hiss.
    this.exhaust = this.loop('bandpass', 420, .9, this.drive); this.pulse = ctx.createGain(); this.pulse.gain.value = 0;
    this.main.o.connect(this.pulse); this.pulse.connect(this.exhaust.gain.gain);
    // Uneven idle lope.
    this.lope = ctx.createOscillator(); this.lopeDepth = ctx.createGain(); this.lopeDepth.gain.value = 0;
    this.lope.connect(this.lopeDepth); this.lopeDepth.connect(this.drive.gain); this.lope.start();
    this.turbo = osc(0, this.out); this.turbo.o.type = 'sine';
    this.intake = this.loop('bandpass', 900, 1.6);
    this.setVoice('vesta');
    this.wind = this.loop('lowpass', 600, .7);
    this.skid = this.loop('bandpass', 1900, 9);
    this.rumble = this.loop('lowpass', 130, 1);
    this.nitro = this.loop('highpass', 2400, .8);
    this.brake = this.loop('bandpass', 3400, 14);
  }
  setVoice(car) {
    if (!this.ctx || this.car === car) return;
    this.car = car; const p = this.profile = VOICES[car] || VOICES.vesta;
    const wave = this.ctx.createPeriodicWave(new Float32Array(p.harmonics.length + 1), new Float32Array([0, ...p.harmonics]));
    this.main.o.setPeriodicWave(wave); this.twin.o.setPeriodicWave(wave); this.twin.o.detune.value = p.spread;
    this.body.frequency.value = p.formant;
  }
  loop(type, frequency, q, dest = this.out) {
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    src.buffer = this.noise; src.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(dest); src.start(); return { filter, gain };
  }
  update({ active, speed, throttle, nitro, skid, braking, offRoad, car }) {
    if (!this.ctx || !this.enabled) return 0;
    if (car) this.setVoice(car);
    const p = this.profile, t = this.ctx.currentTime, set = (param, v, tc = .06) => param.setTargetAtTime(v, t, tc);
    const tops = [0, 16, 28, 41, 55, 70, 200];
    let gear = this.gear;
    if (speed > tops[gear]) gear++; else if (gear > 1 && speed < tops[gear - 1] - 3) gear--;
    const shifted = gear > this.gear;
    this.gear = gear;
    const low = tops[gear - 1], span = Math.min(tops[gear], 96) - low;
    const rpm = Math.max(0, Math.min(1, (speed - low) / span));
    const freq = p.idle + rpm * p.range + gear * p.step + (nitro ? 16 : 0);
    set(this.main.o.frequency, freq, .045); set(this.twin.o.frequency, freq, .06); set(this.sub.o.frequency, freq / 2, .045);
    set(this.sub.g.gain, p.sub);
    set(this.pulse.gain, throttle ? p.breath : p.breath * .5);
    set(this.exhaust.gain.gain, p.breath, .05); set(this.exhaust.filter.frequency, 260 + rpm * 900);
    set(this.lope.frequency, freq / 8); set(this.lopeDepth.gain, p.lope * Math.max(0, 1 - speed / 30), .2);
    set(this.engineFilter.frequency, 420 + rpm * p.bright * .6 + (throttle ? p.bright : 0));
    if (shifted) { this.shift(); this.engineGain.gain.setValueAtTime(.03, t); } // brief torque cut
    set(this.engineGain.gain, active ? (throttle ? .2 : .11) : 0, .07);
    set(this.turbo.o.frequency, 1400 + rpm * 3200, .18);
    set(this.turbo.g.gain, active && throttle && speed > 8 ? p.turbo * (.3 + rpm) : 0, .25);
    set(this.intake.gain.gain, active && throttle ? .012 + rpm * .03 : 0, .1); set(this.intake.filter.frequency, 700 + rpm * 1800);
    // Overrun crackle when the throttle is lifted at high revs.
    if (active && this.wasThrottle && !throttle && speed > 25) for (let i = 0; i < p.pops; i++) this.burst('bandpass', 1500 - i * 90, 300, .06, .28 - i * .025, .004, .04 + i * .07 + Math.random() * .04);
    this.wasThrottle = throttle;
    set(this.wind.gain.gain, active ? Math.min(.14, speed * speed / 46000) : 0, .15);
    set(this.wind.filter.frequency, 300 + speed * 14);
    set(this.skid.gain.gain, active ? skid * .12 : 0, .05);
    set(this.rumble.gain.gain, active && offRoad ? .5 : 0, .05);
    set(this.nitro.gain.gain, active && nitro ? .09 : 0, .08);
    set(this.brake.gain.gain, active && braking && speed > 20 ? .03 : 0, .05);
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
  shift() {
    this.burst('lowpass', 1100, 180, .14, .2, .005);
    if (this.profile?.turbo) this.burst('highpass', 4200, 1800, .28, .06, .02, .05); // blow-off valve
  }
  passBy() { this.burst('bandpass', 2200, 260, .8, .5, .3); this.tone('sawtooth', 190, 95, .7, .05, .1); }
  nitroStart() { this.burst('highpass', 500, 5000, .5, .3, .05); }
  crash() { this.burst('lowpass', 6000, 120, .9, .9); this.tone('triangle', 120, 30, .5, .5); for (let i = 0; i < 6; i++) this.tone('square', 900 + Math.random() * 1800, 300, .12, .08, .05 + Math.random() * .4); }
  bump() { this.burst('lowpass', 900, 90, .25, .45); this.tone('triangle', 140, 55, .18, .3); }
  explosion() { this.crash(); this.burst('lowpass', 900, 45, 1.8, .85, .02); this.tone('sine', 85, 28, 1.1, .7); }
  countdown(go) { this.tone('square', go ? 1040 : 520, go ? 1040 : 520, go ? .5 : .18, .12); }
  checkpoint() { this.tone('sine', 880, 880, .12, .18); this.tone('sine', 1320, 1320, .25, .18, .12); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, .4, .2, i * .14)); }
}
