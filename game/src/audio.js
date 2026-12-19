// Lantern Line — sound: everything synthesised with WebAudio, no files.
// Engine note follows throttle and airspeed, wind rises with speed, rain
// hisses in squalls, objectives chime, warnings beep, and the menu sits
// on a slow dusk pad. Starts on the first user gesture, as browsers ask.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.rainGain = null;
    this.padTimer = 0;
    this.padStep = 0;
  }

  ensure() {
    if (!this.enabled) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // engine: two detuned saws through a lowpass, pitch = rpm
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc = [];
    for (const detune of [0, 7, -5]) {
      const osc = ctx.createOscillator();
      osc.type = detune === 0 ? 'sawtooth' : 'square';
      osc.frequency.value = 55;
      osc.detune.value = detune;
      osc.connect(engineFilter);
      osc.start();
      this.engineOsc.push(osc);
    }
    this.engineFilter = engineFilter;

    // wind + rain: filtered noise buffers
    const noise = this.noiseBuffer();
    const mkNoise = (type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      return gain;
    };
    this.windGain = mkNoise('bandpass', 700, 0.6);
    this.rainGain = mkNoise('highpass', 2400, 0.4);
  }

  noiseBuffer() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // pinkish
      data[i] = last * 1.6;
    }
    return buffer;
  }

  setEnabled(on) {
    // never create the context here: browsers want a user gesture first,
    // and ensure() is called from the key/mouse handlers
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
  }

  // Called every frame while flying.
  flight(p, weather, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 42 + p.throttle * 88 + p.speed * 0.35;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + p.throttle * 900, t, 0.1);
    const engineLevel = p.onGround && p.speed < 1 && p.throttle < 0.05 ? 0.012 : 0.028 + p.throttle * 0.075;
    this.engineGain.gain.setTargetAtTime(p.fuel > 0 || p.speed > 3 ? engineLevel : 0.004, t, 0.12);
    this.windGain.gain.setTargetAtTime(Math.min(0.16, Math.pow(p.speed / 95, 2) * 0.17), t, 0.15);
    this.rainGain.gain.setTargetAtTime(weather.rain * 0.05, t, 0.4);
    void dt;
  }

  menu(dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0.006, t, 0.3);
    this.windGain.gain.setTargetAtTime(0.012, t, 0.4);
    this.rainGain.gain.setTargetAtTime(0, t, 0.4);
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      this.padTimer = 3.6;
      // slow dusk progression: Dm9 - Bbmaj7 - F - A7sus, one chord at a time
      const chords = [[146.8, 220, 261.6, 329.6], [116.5, 174.6, 220, 293.7],
        [174.6, 220, 261.6, 349.2], [110, 164.8, 220, 293.7]];
      const chord = chords[this.padStep % chords.length];
      this.padStep += 1;
      for (const freq of chord) this.tone(freq, 3.8, 0.016, 'triangle');
      this.tone(chord[0] * 2, 2.2, 0.008, 'sine');
    }
  }

  tone(freq, dur, level, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  chime() { // objective complete: a small lantern arpeggio
    [659.3, 880, 1318.5].forEach((f, i) => this.tone(f, 0.9, 0.07, 'sine', i * 0.09));
  }

  beaconLit() {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone(f, 1.4, 0.075, 'triangle', i * 0.12));
  }

  thud(hard = false) {
    this.tone(hard ? 58 : 74, 0.35, hard ? 0.22 : 0.12, 'sine');
    this.tone(140, 0.18, 0.05, 'triangle');
  }

  splash() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.7);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 0.85);
  }

  warningBeep() { this.tone(1180, 0.14, 0.045, 'square'); }
  click() { this.tone(840, 0.07, 0.04, 'triangle'); }
  shutter() {
    this.tone(2200, 0.05, 0.06, 'square');
    this.tone(1500, 0.07, 0.05, 'square', 0.07);
  }
  fanfare() {
    [392, 523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone(f, 1.6, 0.08, 'triangle', i * 0.14));
  }
}
