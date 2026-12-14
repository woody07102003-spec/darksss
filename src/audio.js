// Tiny WebAudio synth: no audio files. Buses: master -> music / sfx. SFX are short oscillator/noise envelopes.
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicVol = 0.55;
    this.sfxVol = 0.8;
    this.mode = 'off';
    this.musicNodes = [];
    this.musicTimer = null;
    this.noiseBuf = null;
    this.step = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);
      this.applyVolumes();
      const len = this.ctx.sampleRate * 1.2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (e) {
      this.ctx = null;
      return false;
    }
  }

  setVolumes(music, sfx) {
    this.musicVol = Math.max(0, Math.min(1, music));
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.musicGain.gain.value = this.musicVol * this.musicVol * 0.5;
    this.sfxGain.gain.value = this.sfxVol * this.sfxVol * 0.9;
  }

  // ---------------------------------------------------------------- sfx
  tone(type, f0, f1, dur, vol = 0.5, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  noise(dur, vol = 0.4, f0 = 1800, f1 = 200, q = 1.2, delay = 0) {
    if (!this.ctx || !this.noiseBuf) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  sfx(name) {
    if (!this.ctx) return;
    try {
      switch (name) {
        case 'click': this.tone('square', 620, 420, 0.06, 0.16); break;
        case 'confirm': this.tone('triangle', 420, 880, 0.12, 0.3); this.tone('triangle', 660, 1320, 0.14, 0.2, 0.06); break;
        case 'slash': this.noise(0.14, 0.45, 2600, 420, 1.0); this.tone('sawtooth', 340, 120, 0.1, 0.14); break;
        case 'heavyCharge': this.tone('sawtooth', 90, 180, 0.3, 0.16); this.noise(0.25, 0.2, 400, 900, 0.8); break;
        case 'bossdie': this.tone('sawtooth', 220, 40, 1.4, 0.55); this.noise(1.0, 0.5, 700, 60, 0.6); this.tone('sine', 90, 28, 1.6, 0.5, 0.15); break;
        case 'heavy': this.noise(0.24, 0.55, 1800, 160, 0.8); this.tone('sawtooth', 190, 60, 0.24, 0.24); break;
        case 'hit': this.noise(0.1, 0.55, 1500, 240, 0.9); this.tone('square', 210, 90, 0.09, 0.28); break;
        case 'hitHeavy': this.noise(0.18, 0.7, 1100, 120, 0.8); this.tone('square', 140, 48, 0.18, 0.4); this.tone('sine', 90, 40, 0.28, 0.4); break;
        case 'block': this.tone('triangle', 1500, 900, 0.09, 0.25); this.noise(0.07, 0.35, 4200, 2200, 3); break;
        case 'guardbreak': this.noise(0.3, 0.6, 2400, 300, 1.4); this.tone('square', 520, 80, 0.3, 0.3); break;
        case 'kill': this.tone('sine', 520, 1040, 0.14, 0.25); this.tone('sine', 780, 1560, 0.2, 0.18, 0.07); break;
        case 'roll': this.noise(0.2, 0.32, 700, 180, 0.7); break;
        case 'hurt': this.tone('sawtooth', 240, 70, 0.26, 0.42); this.noise(0.16, 0.5, 900, 140, 0.8); break;
        case 'noStamina': this.tone('square', 160, 120, 0.1, 0.16); break;
        case 'heal': this.tone('sine', 520, 780, 0.28, 0.3); this.tone('sine', 780, 1040, 0.3, 0.22, 0.12); break;
        case 'healStart': this.tone('triangle', 300, 420, 0.2, 0.2); break;
        case 'death': this.tone('sawtooth', 160, 40, 1.1, 0.5); this.tone('sine', 110, 30, 1.3, 0.5, 0.1); this.noise(0.8, 0.35, 600, 90, 0.6); break;
        case 'respawn': this.tone('sine', 220, 440, 0.4, 0.3); this.tone('sine', 330, 660, 0.5, 0.22, 0.1); break;
        case 'enemyWindup': this.tone('sawtooth', 180, 240, 0.12, 0.1); break;
        case 'enemyAct': this.noise(0.12, 0.4, 900, 300, 1.2); break;
        case 'bossWindup': this.tone('sawtooth', 90, 140, 0.3, 0.28); break;
        case 'slam': this.tone('sine', 110, 28, 0.6, 0.7); this.noise(0.45, 0.65, 500, 70, 0.6); break;
        case 'roar': this.tone('sawtooth', 70, 120, 0.9, 0.5); this.tone('square', 45, 90, 1.0, 0.35); this.noise(0.9, 0.5, 380, 90, 0.5); break;
        case 'press': this.tone('sine', 140, 40, 0.3, 0.5); this.noise(0.22, 0.5, 600, 90, 0.7); break;
        case 'hazard': this.noise(0.12, 0.45, 2200, 500, 1.5); break;
        case 'souls': this.tone('sine', 660, 990, 0.14, 0.2); this.tone('sine', 880, 1320, 0.18, 0.16, 0.07); break;
        case 'pickup': this.tone('triangle', 520, 1040, 0.2, 0.3); this.tone('triangle', 780, 1560, 0.25, 0.22, 0.09); break;
        case 'rest': this.noise(0.5, 0.25, 600, 1600, 0.5); this.tone('sine', 330, 495, 0.5, 0.18); break;
        case 'chest': this.tone('triangle', 440, 880, 0.16, 0.3); this.tone('triangle', 660, 1320, 0.2, 0.25, 0.09); this.tone('triangle', 880, 1760, 0.26, 0.2, 0.18); break;
        case 'card': this.tone('triangle', 600, 1200, 0.14, 0.3); this.noise(0.1, 0.25, 3000, 1200, 2); break;
        case 'gate': this.tone('square', 180, 320, 0.18, 0.22); this.tone('square', 240, 420, 0.2, 0.18, 0.1); break;
        case 'victory': [330, 440, 550, 660, 880].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.5, 0.26, i * 0.12)); break;
        case 'empty': this.tone('square', 200, 140, 0.08, 0.14); break;
        default: break;
      }
    } catch (e) { /* audio must never break gameplay */ }
  }

  // ---------------------------------------------------------------- music
  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.stopMusic();
    if (!this.ctx) return;
    if (mode === 'menu' || mode === 'explore' || mode === 'boss' || mode === 'foundry' || mode === 'core') this.startMusic(mode);
  }

  stopMusic() {
    this.musicNodes.forEach((n) => { try { n.stop ? n.stop() : n.disconnect(); } catch (e) { /* ignore */ } });
    this.musicNodes = [];
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }

  startMusic(mode) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const scales = {
      menu: [55, 82.4, 110, 130.8, 164.8],
      explore: [55, 65.4, 82.4, 98, 110, 130.8],
      boss: [49, 58.3, 73.4, 87.3, 98, 116.5],
      foundry: [55, 69.3, 82.4, 103.8, 110, 138.6],
      core: [61.7, 73.4, 92.5, 110, 123.5, 146.8],
    };
    const sc = scales[mode] || scales.explore;
    const boss = mode === 'boss';
    // drone pad: two detuned oscillators through a lowpass
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = boss ? 420 : 300;
    filt.Q.value = 0.7;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.0001;
    padGain.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 2.5);
    filt.connect(padGain).connect(this.musicGain);
    for (const [f, type, det] of [[sc[0], 'sawtooth', -6], [sc[0] * 1.5, 'triangle', 5], [sc[1], 'sine', 0]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(filt);
      o.start();
      this.musicNodes.push(o);
    }
    // slow filtered noise bed (wind / furnace)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    noise.loop = true;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = boss ? 520 : 340;
    nf.Q.value = 0.6;
    const ng = ctx.createGain();
    ng.gain.value = 0.035;
    noise.connect(nf).connect(ng).connect(this.musicGain);
    noise.start();
    this.musicNodes.push(noise);
    // arpeggio / pulse sequencer
    this.step = 0;
    const bpm = boss ? 132 : 84;
    const interval = 60000 / bpm / 2;
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const seq = boss ? [0, 2, 4, 2, 3, 4, 5, 4] : [0, 2, 1, 3, 2, 4, 3, 1];
      const idx = seq[this.step % seq.length];
      const f = sc[idx % sc.length] * (boss && this.step % 4 === 2 ? 2 : 1);
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = boss ? 'square' : 'triangle';
      o.frequency.value = f * 2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(boss ? 0.07 : 0.05, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (boss ? 0.22 : 0.5));
      o.connect(g).connect(this.musicGain);
      o.start(t);
      o.stop(t + 0.6);
      this.step++;
    }, interval);
  }
}
