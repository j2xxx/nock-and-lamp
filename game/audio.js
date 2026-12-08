// WebAudio synth for NOCK & LAMP: mechanical clacks, thocks and chimes.
//
// No audio files. Every sound is a short oscillator/noise envelope
// built on the fly — a flipper clack, a bumper thock, a ramp chime
// arpeggio, the bank bell, the drain thunk. The context starts on the
// first user gesture (browser policy) and M mutes the master gain.
// Sounds are triggered by simulation events, so what you hear is
// exactly what the physics did.

export class Synth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  /** Create/resume the context. Call from any user gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, seconds, { type = 'square', gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + seconds);
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  noise(seconds, { gain = 0.25, filterFreq = 1800, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic pseudo-noise from a tiny LCG: the game ships no
    // Math.random anywhere, audio included.
    let s = 22222;
    for (let i = 0; i < length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (s / 0x40000000 - 1) * (1 - i / length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  /** Map a simulation event to its mechanical sound. */
  playEvent(event) {
    if (!this.ctx || this.muted) return;
    switch (event.type) {
      case 'flipperFire':
        this.noise(0.05, { gain: 0.3, filterFreq: 900 });
        this.tone(140, 0.06, { type: 'triangle', gain: 0.22, slideTo: 80 });
        break;
      case 'flipperHit':
        this.noise(0.04, { gain: 0.22, filterFreq: 2400 });
        break;
      case 'bumper':
        this.tone(210, 0.11, { type: 'triangle', gain: 0.34, slideTo: 120 });
        this.noise(0.05, { gain: 0.18, filterFreq: 1400 });
        break;
      case 'slingshot':
        this.tone(320, 0.07, { type: 'square', gain: 0.14, slideTo: 180 });
        break;
      case 'target':
        this.tone(880, 0.09, { type: 'square', gain: 0.12 });
        break;
      case 'rollover':
      case 'letter':
        this.tone(660, 0.1, { type: 'sine', gain: 0.2 });
        break;
      case 'spinner':
        this.tone(1240, 0.05, { type: 'sine', gain: 0.1 });
        break;
      case 'launch':
        this.noise(0.16, { gain: 0.26, filterFreq: 600 });
        this.tone(90, 0.18, { type: 'triangle', gain: 0.3, slideTo: 240 });
        break;
      case 'ramp':
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.14, { type: 'sine', gain: 0.2, delay: i * 0.07 }));
        break;
      case 'bank':
        this.tone(1046, 0.3, { type: 'sine', gain: 0.26 });
        this.tone(1568, 0.34, { type: 'sine', gain: 0.18, delay: 0.06 });
        break;
      case 'multiball':
        [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, { type: 'square', gain: 0.13, delay: i * 0.09 }));
        break;
      case 'skillshot':
      case 'nock':
        [784, 988, 1175].forEach((f, i) => this.tone(f, 0.16, { type: 'sine', gain: 0.2, delay: i * 0.08 }));
        break;
      case 'ballsave':
        this.tone(587, 0.16, { type: 'sine', gain: 0.22 });
        this.tone(880, 0.22, { type: 'sine', gain: 0.22, delay: 0.12 });
        break;
      case 'drain':
        this.tone(160, 0.32, { type: 'triangle', gain: 0.32, slideTo: 55 });
        this.noise(0.12, { gain: 0.16, filterFreq: 400, delay: 0.05 });
        break;
      case 'nudge':
        this.noise(0.09, { gain: 0.3, filterFreq: 300 });
        break;
      case 'tilt':
        [220, 220, 220].forEach((f, i) => this.tone(f, 0.14, { type: 'square', gain: 0.16, delay: i * 0.18 }));
        break;
      case 'gameover':
        [523, 440, 349, 262].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', gain: 0.2, delay: i * 0.22 }));
        break;
      default:
        break;
    }
  }
}
