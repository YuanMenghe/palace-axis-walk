// 环境音：全部用 WebAudio 实时合成（风声、鸟鸣、檐角风铃、雨声、虫鸣、脚步）
export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.volume = 0.7;
    this.muted = false;
    this.emitters = [];
    this.tBird = 2;
    this.tChime = 1;
    this.tCricket = 1;
  }

  // 必须在用户手势（点击「开始游览」）里调用
  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.3;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(this.master);

    this.white = this.makeNoise(3, false);
    this.pink = this.makeNoise(5, true);
    const loop = (buf) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start();
      return s;
    };
    const biquad = (type, f, q) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      return b;
    };
    const gain = (v) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    // 风：低频粉噪 + 窄带呼啸
    this.windBP = biquad('bandpass', 420, 0.5);
    this.windGain = gain(0);
    loop(this.pink).connect(this.windBP);
    this.windBP.connect(this.windGain);
    this.windGain.connect(this.bus);
    this.whistleBP = biquad('bandpass', 1100, 9);
    this.whistleGain = gain(0);
    loop(this.white).connect(this.whistleBP);
    this.whistleBP.connect(this.whistleGain);
    this.whistleGain.connect(this.bus);
    // 雨
    const hp = biquad('highpass', 1500, 0.5);
    const lp = biquad('lowpass', 8500, 0.5);
    this.rainGain = gain(0);
    loop(this.white).connect(hp);
    hp.connect(lp);
    lp.connect(this.rainGain);
    this.rainGain.connect(this.bus);
    this.started = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  makeNoise(seconds, pink) {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (pink) {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
      } else {
        d[i] = w;
      }
    }
    return buf;
  }

  setVolume(v) {
    this.volume = v;
    if (this.started) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.05);
  }
  setMuted(m) {
    this.muted = m;
    this.setVolume(this.volume);
  }

  // 一个带包络的音：频率自 f0 滑到 f1
  tone(f0, f1, dur, vol, pan = 0, when = 0, type = 'sine') {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.025, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(this.bus);
    } else {
      g.connect(this.bus);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // 一小段噪声（脚步、雨滴）
  burst(dur, vol, type, freq, q, when = 0, pan = 0) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource();
    s.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.bus);
    } else {
      g.connect(this.bus);
    }
    s.start(t, Math.random() * 2, dur + 0.05);
  }

  // 铃：非谐泛音
  bell(f0, vol, pan = 0, when = 0) {
    const parts = [
      [1, 1, 3.4],
      [2.76, 0.42, 2.1],
      [5.4, 0.2, 1.1],
      [8.93, 0.08, 0.6],
    ];
    for (const [r, a, d] of parts) this.tone(f0 * r, f0 * r, d, vol * a, pan, when);
  }

  // 鸟鸣：几种不同的句式
  bird() {
    const pan = Math.random() * 1.6 - 0.8;
    const far = 0.35 + Math.random() * 0.65;
    const v = 0.035 * far;
    const k = Math.random();
    if (k < 0.3) {
      // 麻雀式短啾
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.tone(3300 + Math.random() * 500, 4200 + Math.random() * 400, 0.07, v, pan, i * 0.14);
    } else if (k < 0.55) {
      // 山雀式两音
      const f = 3900 + Math.random() * 500;
      this.tone(f, f * 1.02, 0.13, v, pan, 0);
      this.tone(f * 0.8, f * 0.78, 0.17, v, pan, 0.2);
      if (Math.random() < 0.5) {
        this.tone(f, f * 1.02, 0.13, v, pan, 0.55);
        this.tone(f * 0.8, f * 0.78, 0.17, v, pan, 0.75);
      }
    } else if (k < 0.85) {
      // 鸫式婉转
      const n = 3 + Math.floor(Math.random() * 3);
      let t = 0;
      for (let i = 0; i < n; i++) {
        const f = 1700 + Math.random() * 1300;
        const d = 0.14 + Math.random() * 0.14;
        this.tone(f, f * (0.85 + Math.random() * 0.4), d, v * 1.2, pan, t);
        t += d + 0.04 + Math.random() * 0.08;
      }
    } else {
      // 柳莺式颤音
      const n = 6 + Math.floor(Math.random() * 6);
      for (let i = 0; i < n; i++) this.tone(i % 2 ? 4300 : 5200, i % 2 ? 4100 : 5400, 0.05, v * 0.8, pan, i * 0.065);
    }
  }

  // 檐角风铃：就近取一个发声点
  chimeAt(s) {
    let best = null;
    let bd = 1e9;
    for (const e of this.emitters) {
      const d = Math.hypot(e.x - s.px, e.y - s.py, e.z - s.pz);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (!best) return;
    const scale = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];
    const f = scale[Math.floor(Math.random() * scale.length)];
    const vol = (0.05 * (0.5 + 0.5 * s.wind)) / (1 + bd / 9);
    if (vol < 0.003) return;
    const pan = ((best.x - s.px) * Math.cos(s.yaw) - (best.z - s.pz) * Math.sin(s.yaw)) / 14;
    this.bell(f, vol, pan);
    if (Math.random() < 0.35) this.bell(scale[Math.floor(Math.random() * scale.length)], vol * 0.7, pan, 0.18 + Math.random() * 0.3);
  }

  // 文物近看时的一声清响
  chime() {
    if (!this.started) return;
    this.bell(880, 0.09, 0, 0);
    this.bell(1318.5, 0.05, 0, 0.12);
  }

  footstep(surface, run) {
    if (!this.started) return;
    const v = (run ? 0.11 : 0.075) * (0.8 + Math.random() * 0.4);
    const pan = Math.random() * 0.3 - 0.15;
    const k = 0.85 + Math.random() * 0.3;
    if (surface === 'snow') {
      this.burst(0.16, v * 1.3, 'lowpass', 2300 * k, 0.7, 0, pan);
      this.burst(0.09, v * 0.7, 'bandpass', 900 * k, 1.2, 0.04, pan);
    } else if (surface === 'earth') {
      this.burst(0.1, v * 1.2, 'lowpass', 650 * k, 0.8, 0, pan);
    } else {
      this.burst(0.06, v, 'bandpass', 1100 * k, 0.9, 0, pan);
      this.burst(0.03, v * 0.5, 'highpass', 3200 * k, 0.5, 0.005, pan);
      this.tone(95 * k, 70, 0.07, v * 0.8, pan);
    }
  }

  // s: { wind, rain, night, dawn, w:[春夏秋冬], px, py, pz, yaw }
  update(dt, s) {
    if (!this.started || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const set = (p, v, tc = 0.5) => p.setTargetAtTime(v, t, tc);
    set(this.windGain.gain, 0.05 + 0.2 * s.wind);
    set(this.windBP.frequency, 330 + 480 * s.wind + 70 * Math.sin(t * 0.31));
    set(this.whistleGain.gain, Math.max(0, s.wind - 0.45) * 0.045);
    set(this.whistleBP.frequency, 950 + 380 * Math.sin(t * 0.23) + 300 * s.wind);
    set(this.rainGain.gain, s.rain * 0.13);

    const act = (1 - s.night) * (0.2 + 0.8 * (s.w[0] + s.w[1] * 0.8 + s.w[2] * 0.35)) * (1 - Math.min(1, s.rain * 1.6)) * (0.55 + 0.9 * s.dawn);
    this.tBird -= dt * act;
    if (this.tBird <= 0) {
      this.bird();
      this.tBird = 1.0 + Math.random() * 4.2;
    }
    this.tChime -= dt * Math.max(0, s.wind - 0.22) * 1.7;
    if (this.tChime <= 0) {
      this.chimeAt(s);
      this.tChime = 0.5 + Math.random() * 2.6;
    }
    const cr = s.night * (s.w[1] + s.w[0] * 0.3) * (1 - s.rain);
    this.tCricket -= dt * cr;
    if (this.tCricket <= 0) {
      const pan = Math.random() * 1.6 - 0.8;
      const f = 4100 + Math.random() * 500;
      for (let i = 0; i < 3; i++) this.tone(f, f, 0.035, 0.012, pan, i * 0.055);
      this.tCricket = 0.4 + Math.random() * 1.1;
    }
  }
}
