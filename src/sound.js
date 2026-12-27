const SCALE = [0, 3, 5, 7, 10];
const ROOT = 220;
const LOUD = 0.8;

export class Sound {
  constructor() {
    this.context = null;
    this.out = null;
    this.muted = false;
  }

  arm() {
    if (this.context) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const context = new Context();
    const out = context.createGain();
    out.gain.value = LOUD;
    out.connect(context.destination);
    this.context = context;
    this.out = out;
    this.wind();
  }

  toggle() {
    if (!this.out) return;
    this.muted = !this.muted;
    this.out.gain.setTargetAtTime(this.muted ? 0 : LOUD, this.context.currentTime, 0.2);
  }

  wind() {
    const { context, out } = this;
    const frames = context.sampleRate * 4;
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < frames; i++) {
      last = (last + (Math.random() * 2 - 1) * 0.02) * 0.995;
      data[i] = last * 3.5;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const gain = context.createGain();
    gain.gain.value = 0.05;
    const swell = context.createOscillator();
    swell.frequency.value = 0.07;
    const depth = context.createGain();
    depth.gain.value = 0.03;
    swell.connect(depth).connect(gain.gain);
    source.connect(filter).connect(gain).connect(out);
    source.start();
    swell.start();
  }

  note() {
    if (!this.context) return;
    const { context, out } = this;
    const now = context.currentTime;
    const semitones = SCALE[Math.floor(Math.random() * SCALE.length)] + 12 * Math.floor(Math.random() * 3);
    const osc = context.createOscillator();
    osc.frequency.value = ROOT * 2 ** (semitones / 12);
    const env = context.createGain();
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(0.035, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0005, now + 1.6);
    osc.connect(env).connect(out);
    osc.start(now);
    osc.stop(now + 1.7);
  }

  drop() {
    if (!this.context) return;
    const { context, out } = this;
    const now = context.currentTime;
    const osc = context.createOscillator();
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    const env = context.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.09, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(env).connect(out);
    osc.start(now);
    osc.stop(now + 0.5);
  }
}
