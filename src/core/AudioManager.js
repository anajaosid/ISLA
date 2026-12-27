// Procedural WebAudio: ocean/wind ambience, boat engine, UI/cooking/fishing
// cues and a gentle original pentatonic pluck pattern. No external audio files,
// no copyrighted music. Starts only after a user gesture (browser policy).

export class AudioManager {
  constructor() {
    this.ctx = null; this.started = false;
    this.vol = { music: 0.35, ambience: 0.5, sfx: 0.7 };
    this.nodes = {};
    this._musicTimer = 0; this._step = 0; this._birdTimer = 3;
  }

  setVolumes({ music, ambience, sfx }) {
    if (music !== undefined) this.vol.music = music;
    if (ambience !== undefined) this.vol.ambience = ambience;
    if (sfx !== undefined) this.vol.sfx = sfx;
    if (this.gains) {
      this.gains.music.gain.value = this.vol.music * 0.5;
      this.gains.ambience.gain.value = this.vol.ambience * 0.6;
      this.gains.sfx.gain.value = this.vol.sfx;
    }
  }

  ensure() {
    if (this.started) { if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.gains = {
        music: c.createGain(), ambience: c.createGain(), sfx: c.createGain(),
      };
      this.gains.music.gain.value = this.vol.music * 0.5;
      this.gains.ambience.gain.value = this.vol.ambience * 0.6;
      this.gains.sfx.gain.value = this.vol.sfx;
      this.gains.music.connect(c.destination);
      this.gains.ambience.connect(c.destination);
      this.gains.sfx.connect(c.destination);

      // ocean: looping filtered noise with slow LFO swell
      const noise = this._noiseBuffer();
      const ocean = c.createBufferSource(); ocean.buffer = noise; ocean.loop = true;
      const oceanFilter = c.createBiquadFilter(); oceanFilter.type = 'lowpass'; oceanFilter.frequency.value = 420;
      const oceanGain = c.createGain(); oceanGain.gain.value = 0.35;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
      const lfoGain = c.createGain(); lfoGain.gain.value = 0.16;
      lfo.connect(lfoGain); lfoGain.connect(oceanGain.gain);
      ocean.connect(oceanFilter); oceanFilter.connect(oceanGain); oceanGain.connect(this.gains.ambience);
      ocean.start(); lfo.start();

      // wind: bandpassed noise, gain driven by weather via setWind()
      const wind = c.createBufferSource(); wind.buffer = noise; wind.loop = true; wind.playbackRate.value = 0.7;
      const windFilter = c.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 800; windFilter.Q.value = 0.6;
      const windGain = c.createGain(); windGain.gain.value = 0.03;
      wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.gains.ambience);
      wind.start();
      this.nodes.windGain = windGain;

      // distant village chatter bed — very low modulated noise bursts are faked by music plucks; keep ambience simple
      this.started = true;
    } catch (e) { console.warn('Audio unavailable', e); }
  }

  _noiseBuffer() {
    const c = this.ctx;
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  setWind(v) { if (this.nodes.windGain && this.ctx) this.nodes.windGain.gain.setTargetAtTime(0.02 + v * 0.12, this.ctx.currentTime, 0.8); }

  setEngine(throttleAbs, running) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.nodes.engineOsc) {
      const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 55;
      const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 240;
      const g = c.createGain(); g.gain.value = 0;
      osc.connect(filt); filt.connect(g); g.connect(this.gains.sfx);
      osc.start();
      this.nodes.engineOsc = osc; this.nodes.engineGain = g;
    }
    const t = c.currentTime;
    this.nodes.engineGain.gain.setTargetAtTime(running ? 0.05 + throttleAbs * 0.12 : 0, t, 0.15);
    this.nodes.engineOsc.frequency.setTargetAtTime(52 + throttleAbs * 46, t, 0.2);
  }

  blip(freq = 660, dur = 0.12, type = 'sine', vol = 0.5) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol * 0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.gains.sfx); o.start(t); o.stop(t + dur + 0.02);
  }

  splash() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this._noiseBuffer();
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f); f.connect(g); g.connect(this.gains.sfx); src.start(t); src.stop(t + 0.4);
  }

  catchJingle() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.blip(f, 0.18, 'triangle', 0.6), i * 90)); }
  coin() { this.blip(880, 0.08, 'square', 0.25); setTimeout(() => this.blip(1174, 0.14, 'square', 0.25), 70); }
  bell(times = 3) {
    if (!this.ctx) return;
    for (let i = 0; i < times; i++) {
      const t0 = this.ctx.currentTime + i * 1.15;
      for (const [f, a] of [[392, 0.5], [587, 0.22], [784, 0.12], [1175, 0.06]]) {
        const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        gn.gain.setValueAtTime(a * this.vol.sfx, t0);
        gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
        o.connect(gn); gn.connect(this.gains.sfx);
        o.start(t0); o.stop(t0 + 1.45);
      }
    }
  }
  rooster() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const notes = [[520, 0], [660, 0.09], [880, 0.18], [660, 0.34], [880, 0.46], [520, 0.72], [392, 0.92]];
    for (const [f, dt2] of notes) {
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.82, t0 + dt2);
      o.frequency.exponentialRampToValueAtTime(f * 1.12, t0 + dt2 + 0.07);
      gn.gain.setValueAtTime(0.0001, t0 + dt2);
      gn.gain.exponentialRampToValueAtTime(0.16 * this.vol.sfx, t0 + dt2 + 0.03);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dt2 + 0.16);
      o.connect(gn); gn.connect(this.gains.sfx);
      o.start(t0 + dt2); o.stop(t0 + dt2 + 0.18);
    }
  }
  bark() {
    if (!this.ctx) return;
    for (let i = 0; i < 2; i++) {
      const t0 = this.ctx.currentTime + i * 0.22;
      const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuffer();
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.2;
      const gn = this.ctx.createGain();
      gn.gain.setValueAtTime(0.5 * this.vol.sfx, t0);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      src.connect(f); f.connect(gn); gn.connect(this.gains.sfx);
      src.start(t0); src.stop(t0 + 0.14);
      this.blip(180 - i * 20, 0.09, 'square', 0.3);
    }
  }
  netSplash() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuffer();
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t0);
    f.frequency.exponentialRampToValueAtTime(400, t0 + 0.4);
    const gn = this.ctx.createGain();
    gn.gain.setValueAtTime(0.5 * this.vol.sfx, t0);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    src.connect(f); f.connect(gn); gn.connect(this.gains.sfx);
    src.start(t0); src.stop(t0 + 0.5);
  }
  shutter() { this.blip(1800, 0.04, 'square', 0.35); setTimeout(() => this.blip(1200, 0.05, 'square', 0.3), 60); }
  horn() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.05);
    g.gain.setValueAtTime(0.32, t + 0.42);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    g.connect(this.gains.sfx);
    for (const f of [233.1, 311.1]) { // Bb2 + Eb3: cheerful dual-tone banca horn
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      o.connect(lp); lp.connect(g); o.start(t); o.stop(t + 0.66);
    }
  }
  click() { this.blip(520, 0.06, 'sine', 0.3); }
  ropeCreak() { this.blip(140, 0.25, 'sawtooth', 0.15); setTimeout(() => this.blip(110, 0.2, 'sawtooth', 0.12), 160); }

  sizzle(on) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (on && !this.nodes.sizzleSrc) {
      const src = c.createBufferSource(); src.buffer = this._noiseBuffer(); src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
      const g = c.createGain(); g.gain.value = 0.10;
      src.connect(f); f.connect(g); g.connect(this.gains.sfx); src.start();
      this.nodes.sizzleSrc = src; this.nodes.sizzleGain = g;
    } else if (!on && this.nodes.sizzleSrc) {
      try { this.nodes.sizzleGain.gain.setTargetAtTime(0, c.currentTime, 0.1); const s = this.nodes.sizzleSrc; setTimeout(() => { try { s.stop(); } catch {} }, 300); } catch {}
      this.nodes.sizzleSrc = null;
    }
  }

  update(dt, isDay) {
    if (!this.ctx || !this.started) return;
    // gentle original pluck pattern (C major pentatonic-ish), sparse
    this._musicTimer -= dt;
    if (this._musicTimer <= 0) {
      this._musicTimer = 1.6 + Math.random() * 1.8;
      const scale = [261.6, 293.7, 329.6, 392.0, 440.0, 523.2];
      const f = scale[(this._step + Math.floor(Math.random() * 2)) % scale.length];
      this._step++;
      if (Math.random() < 0.8) this.blip(f, 0.5, 'triangle', 0.16);
    }
    // daytime birds
    this._birdTimer -= dt;
    if (this._birdTimer <= 0) {
      this._birdTimer = 4 + Math.random() * 9;
      if (isDay && Math.random() < 0.7) {
        const base = 2400 + Math.random() * 800;
        for (let i = 0; i < 3; i++) setTimeout(() => this.blip(base + i * 180, 0.07, 'sine', 0.07), i * 110);
      }
    }
  }
}
export const audio = new AudioManager();
