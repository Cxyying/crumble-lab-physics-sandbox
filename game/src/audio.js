import { clamp } from './config.js';

export class WorkshopAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.nextCreak = 0;
    this.voices = 0;
  }

  unlock() {
    if (this.muted) return;
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (Audio && !this.context) {
      this.context = new Audio();
      this.master = this.context.createGain();
      this.master.gain.value = .25;
      const compressor = this.context.createDynamicsCompressor();
      this.master.connect(compressor);
      compressor.connect(this.context.destination);
      this.noise = this.makeNoise();
    }
    if (this.context?.state === 'suspended') this.context.resume().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.context) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? .0001 : .25, now, .025);
  }

  makeNoise() {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, sampleRate, sampleRate);
    const data = buffer.getChannelData(0);
    let filtered = 0;
    let value = 31337;
    for (let i = 0; i < data.length; i++) {
      value = (Math.imul(1664525, value) + 1013904223) >>> 0;
      const sample = value / 2147483648 - 1;
      filtered += .17 * (sample - filtered);
      data[i] = sample * .62 + filtered * .38;
    }
    return buffer;
  }

  envelope(at, length, peak, attack) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), at + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    gain.connect(this.master);
    return gain;
  }

  finish(source, gain, at, length, filter) {
    this.voices++;
    source.onended = () => {
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
      this.voices--;
    };
    source.start(at);
    source.stop(at + length + .012);
  }

  tone(type, from, to, length, level, wait = 0) {
    const at = this.context.currentTime + wait;
    const oscillator = this.context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = this.envelope(at, length, level, .007);
    oscillator.connect(gain);
    this.finish(oscillator, gain, at, length);
  }

  grit(mode, from, to, length, level, resonance = .6) {
    const at = this.context.currentTime;
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = mode;
    filter.Q.setValueAtTime(resonance, at);
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = this.envelope(at, length, level, .008);
    source.connect(filter);
    filter.connect(gain);
    this.finish(source, gain, at, length, filter);
  }

  play(name, strength = .5) {
    if (!this.context || this.context.state !== 'running' || this.muted || this.voices > 38) return;
    const level = clamp(strength, .1, 1);
    switch (name) {
      case 'thud':
        this.tone('triangle', 115, 44, .13, level * .55);
        this.grit('lowpass', 970, 88, .11, level * .44);
        break;
      case 'snap':
        this.grit('bandpass', 1900, 470, .14, level * .91, 1.9);
        this.tone('triangle', 260, 68, .085, level * .29);
        break;
      case 'glass':
        this.grit('highpass', 4900, 1320, .23, level * .73);
        for (const [index, pitch] of [1670, 2120, 1070].entries()) {
          this.tone('sine', pitch, pitch * .97, .24, level * .18, index * .026);
        }
        break;
      case 'explosion':
        this.grit('lowpass', 1450, 49, .79, level * 1.4, .94);
        this.tone('sine', 91, 25, .62, level * .79);
        break;
      case 'splash':
        this.grit('bandpass', 2900, 540, .33, level * .85, 1.6);
        this.tone('sine', 279, 98, .21, level * .27);
        break;
      case 'boing':
        this.tone('sine', 375, 108, .37, level * .72);
        this.tone('triangle', 630, 180, .17, level * .17);
        break;
      case 'success':
        [523, 659, 784, 1047].forEach((pitch, i) => {
          this.tone('triangle', pitch, pitch * .998, .29 + i * .022, level * .66, i * .095);
        });
        break;
      case 'launch':
        this.grit('bandpass', 140, 1520, .72, level * .97, .82);
        this.tone('sawtooth', 72, 193, .39, level * .16);
        break;
      case 'firework':
        this.grit('highpass', 3380, 1180, .26, level * .55);
        break;
      case 'place':
        this.tone('sine', 326, 184, .075, level * .42);
        break;
      case 'weld':
        this.grit('bandpass', 3200, 2200, .095, level * .56);
        this.tone('triangle', 540, 386, .11, level * .23);
        break;
    }
  }

  creak(ratio, time) {
    if (!this.context || this.context.state !== 'running' || this.muted || ratio < .45 || this.voices > 22 || time < this.nextCreak) return;
    const rise = clamp(ratio, .45, 1);
    this.nextCreak = time + .84 - rise * .51;
    this.tone('triangle', 88 + rise * 140, 116 + rise * 174, .24, .15 * rise);
    this.grit('bandpass', 388 + rise * 440, 820 + rise * 540, .27, .22 * rise, 3);
  }
}
