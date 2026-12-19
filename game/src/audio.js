// Generated WebAudio sound: engine hum, ring chimes, thuds. No audio files.
// The context is only created after a user gesture (browser autoplay rules).

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: two detuned saws through a low-pass, gain follows throttle.
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 31;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.6;
    this.engineOsc.connect(this.engineFilter);
    sub.connect(subGain).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.ctx.destination);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;
  }

  setEngine(throttle, flying) {
    if (!this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    const level = this.muted || !flying ? 0 : 0.028 + throttle * 0.05;
    this.engineGain.gain.setTargetAtTime(level, t, 0.12);
    const freq = 52 + throttle * 88;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.1);
    if (this.subOsc) this.subOsc.frequency.setTargetAtTime(freq / 2, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 760, t, 0.15);
  }

  tone(freq, dur, type, gain, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  ring(combo) {
    const base = 660 + Math.min(combo, 8) * 55;
    this.tone(base, 0.22, 'sine', 0.16);
    this.tone(base * 1.5, 0.3, 'sine', 0.12, 0.07);
  }

  miss() {
    this.tone(220, 0.25, 'triangle', 0.1, 0, 150);
  }

  thud() {
    if (!this.ctx || this.muted) return;
    const dur = 0.32;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    const g = this.ctx.createGain();
    g.gain.value = 0.5;
    src.connect(filter).connect(g).connect(this.ctx.destination);
    src.start();
    this.tone(70, 0.35, 'sine', 0.3, 0, 38);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.15, i * 0.13));
  }

  click() {
    this.tone(880, 0.06, 'square', 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }
}
