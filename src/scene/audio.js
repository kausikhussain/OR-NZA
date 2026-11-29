export class CafeAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.roomFilter = null;
    this.breezeFilter = null;
    this.enabled = false;
    this.mode = 'sunset';
    this._timer = null;
  }

  init() {
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);

    // Warm hospitality brown-noise ambience bed (2 seconds seamless buffer)
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 2.2;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass';
    roomFilter.frequency.value = 340;
    const roomGain = ctx.createGain();
    roomGain.gain.value = 0.24;

    noiseSrc.connect(roomFilter);
    roomFilter.connect(roomGain);
    roomGain.connect(master);
    noiseSrc.start();

    // Subtle soft harmonic pad (warm fourth/ninth interval at very low volume)
    const chord = [196, 293.66, 329.63];
    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = 0.014;
      osc.connect(g);
      g.connect(master);
      osc.start();
    });

    this.ctx = ctx;
    this.master = master;
    this.roomFilter = roomFilter;
    this.setAtmosphere(this.mode);
    return true;
  }

  setAtmosphere(mode) {
    this.mode = mode;
    if (!this.roomFilter || !this.ctx) return;
    const freq = mode === 'day' ? 430 : mode === 'sunset' ? 320 : 230;
    this.roomFilter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.8);
  }

  toggle() {
    if (!this.enabled) {
      if (!this.init()) return false;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.master.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.35);
      this.enabled = true;
    } else {
      if (this.ctx && this.master) {
        this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
      }
      this.enabled = false;
    }
    return this.enabled;
  }

  dispose() {
    if (this._timer) clearInterval(this._timer);
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
  }
}
