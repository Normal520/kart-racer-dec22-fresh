// audio.js — every sound is synthesized with WebAudio: engine hum, drift
// squeal, item chimes, horn, spin-out wobble and a light orchard melody.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.noteIndex = 0;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    // Two detuned saws through a low-pass make a puttering kart engine.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 70;
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 35;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 620;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter); sub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start();
    this.engineSub = sub;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  updateEngine(speedRatio, drifting, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 62 + speedRatio * 175 + (drifting ? 26 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speedRatio * 0.05 : 0.012, t, 0.09);
  }

  blip(freqA, freqB, seconds, type = 'sine', volume = 0.16, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + seconds + 0.02);
  }

  noiseBurst(seconds, volume = 0.12, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const gain = this.ctx.createGain(); gain.gain.value = volume;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 1400;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  playCountdown(final) { this.blip(final ? 880 : 440, final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12); }
  playPickup() { this.blip(660, 990, 0.12, 'triangle', 0.18); this.blip(990, 1320, 0.16, 'triangle', 0.14, 0.09); }
  playBoost() { this.noiseBurst(0.45, 0.1); this.blip(300, 900, 0.4, 'sawtooth', 0.07); }
  playShield() { this.blip(520, 780, 0.25, 'sine', 0.16); }
  playHorn() { this.blip(392, 392, 0.28, 'square', 0.14); this.blip(494, 494, 0.28, 'square', 0.1); }
  playSpin() { this.blip(700, 140, 0.55, 'triangle', 0.18); }
  playBump() { this.noiseBurst(0.12, 0.14); this.blip(150, 70, 0.14, 'sine', 0.16); }
  playLap(finalLap) {
    const notes = finalLap ? [523, 659, 784, 1046] : [659, 784];
    notes.forEach((n, i) => this.blip(n, n, 0.22, 'triangle', 0.16, i * 0.13));
  }
  playFinish() { [523, 659, 784, 1046, 784, 1046].forEach((n, i) => this.blip(n, n, 0.3, 'triangle', 0.16, i * 0.16)); }
  playDriftCharge(level) { this.blip(500 + level * 500, 700 + level * 600, 0.14, 'sine', 0.05); }
  playCrateRespawn() { this.blip(440, 660, 0.1, 'triangle', 0.04); }

  // A gentle pentatonic loop under the race, one plucked note at a time.
  updateMusic(dt, racing) {
    if (!this.ctx || !racing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.42;
    const scale = [262, 294, 330, 392, 440, 523, 440, 392];
    const note = scale[this.noteIndex % scale.length];
    this.noteIndex++;
    this.blip(note, note, 0.34, 'triangle', 0.045);
    if (this.noteIndex % 4 === 0) this.blip(note / 2, note / 2, 0.6, 'sine', 0.05);
  }
}
