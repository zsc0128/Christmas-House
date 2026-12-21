// 音频引擎：壁炉/风声环境音 + 播放列表 + 内置八音盒旋律兜底
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.fwBus = null;
    this.ambientOn = false;
    this.muted = false;
    this.tracks = [];
    this.index = 0;
    this.playing = false;
    this.mode = 'idle'; // 'tracks' | 'musicbox'
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.addEventListener('ended', () => this.next());
    this.boxTimer = null;
    this.boxStep = 0;
    this.onState = () => {};
  }

  async init(tracks) {
    this.tracks = Array.isArray(tracks) ? tracks : [];
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -18;
    limiter.knee.value = 20;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    this.master.connect(limiter);
    limiter.connect(this.ctx.destination);
    this._buildFireworksBus();
    this._buildAmbient();
  }

  _buildFireworksBus() {
    const ctx = this.ctx;
    const bus = ctx.createGain();
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const verb = ctx.createConvolver();
    dry.gain.value = 0.82;
    wet.gain.value = 0.26;
    const len = Math.floor(ctx.sampleRate * 2.1);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const k = Math.pow(1 - i / len, 3.4);
        d[i] = (Math.random() * 2 - 1) * k * (i < ctx.sampleRate * 0.012 ? 0.25 : 1);
      }
    }
    verb.buffer = impulse;
    bus.connect(dry); dry.connect(this.master);
    bus.connect(verb); verb.connect(wet); wet.connect(this.master);
    this.fwBus = bus;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _buildAmbient() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    // 粉红化噪声
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + 0.03 * w;
      b1 = 0.985 * b1 + 0.04 * w;
      b2 = 0.95 * b2 + 0.05 * w;
      d[i] = (b0 + b1 + b2 + w * 0.2) * 0.35;
    }
    // 风
    const wind = ctx.createBufferSource();
    wind.buffer = buf; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0.055;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.03;
    lfo.connect(lfoG); lfoG.connect(wg.gain);
    wind.connect(wf); wf.connect(wg); wg.connect(this.master);
    wind.start(); lfo.start();
    this._amb = { wg, fg: null, duck: 1 };

    // 壁炉噼啪
    const fire = ctx.createBufferSource();
    fire.buffer = buf; fire.loop = true;
    fire.playbackRate.value = 1.7;
    const ff = ctx.createBiquadFilter(); ff.type = 'highpass'; ff.frequency.value = 900;
    const fg = ctx.createGain(); fg.gain.value = 0.02;
    fire.connect(ff); ff.connect(fg); fg.connect(this.master);
    fire.start();
    this._amb.fg = fg;
    this._amb.windBase = 0.055; this._amb.fireBase = 0.02;

    this.ambientOn = true;
    this._boxBus = ctx.createGain();
    this._boxBus.gain.value = 0;
    this._boxBus.connect(this.master);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    this.audio.muted = m;
    this.onState();
  }

  // 短促的交互音：开门铃、脚步
  _blip(freq, t0, dur, vol, type = 'sine') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + t0;
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  chime() { this._blip(1318.5, 0, 0.9, 0.05); this._blip(1975.5, 0.09, 1.1, 0.035); this._blip(659.3, 0, 1.2, 0.03); }
  step(inside) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * (inside ? 0.07 : 0.13));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const k = 1 - i / len; d[i] = (Math.random() * 2 - 1) * k * k; }
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = inside ? 240 : 760; f.Q.value = inside ? 1.1 : 0.7;
    const g = ctx.createGain(); g.gain.value = inside ? 0.09 : 0.055;
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
  }

  // ---------------- 2.0 音效（WebAudio 合成，无外部素材）
  _env(t0, dur, vol, attack = 0.006) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    return g;
  }
  _noiseBuf(dur, decay = 2) {
    const ctx = this.ctx, len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const k = Math.pow(1 - i / len, decay); d[i] = (Math.random() * 2 - 1) * k; }
    return buf;
  }
  _connectOut(node, bus = null, pan = 0) {
    const target = bus || this.master;
    const p = Math.max(-1, Math.min(1, Number(pan) || 0));
    if (p && this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = p;
      node.connect(panner);
      panner.connect(target);
    } else {
      node.connect(target);
    }
  }
  noiseBurst(dur, vol, freq, q = 1, type = 'bandpass', delay = 0, decay = 2, bus = null, pan = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuf(dur, decay);
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); this._connectOut(g, bus, pan); src.start(t);
  }
  tone(freq, dur, vol = 0.08, type = 'sine', delay = 0, slideTo = null, bus = null, pan = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this._env(t, dur, vol, 0.008);
    o.connect(g); this._connectOut(g, bus, pan); o.start(t); o.stop(t + dur + 0.05);
  }
  // 铃铛：基音 + 泛音
  bell(freq = 1568, vol = 0.08, dur = 1.1, delay = 0) {
    this.tone(freq, dur, vol, 'sine', delay);
    this.tone(freq * 2.01, dur * 0.7, vol * 0.42, 'sine', delay);
    this.tone(freq * 2.99, dur * 0.45, vol * 0.2, 'sine', delay);
  }
  bellScale(i) { // 五声音阶上行
    const sc = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
    this.bell(523.25 * Math.pow(2, sc[i % sc.length] / 12), 0.075, 1.0);
  }
  pop() { this.tone(220, 0.12, 0.16, 'sine', 0, 80); this.noiseBurst(0.08, 0.16, 1800, 0.8, 'bandpass', 0, 3); }
  throwSfx() { this.noiseBurst(0.22, 0.12, 900, 0.7, 'bandpass', 0, 1.5); }
  snowHit() { this.noiseBurst(0.16, 0.22, 1200, 0.6, 'lowpass', 0, 2); this.tone(160, 0.1, 0.1, 'sine', 0, 70); }
  paper() { this.noiseBurst(0.28, 0.11, 2600, 0.5, 'bandpass', 0, 1.6); this.noiseBurst(0.2, 0.08, 1400, 0.6, 'bandpass', 0.09, 1.6); }
  unwrap() { this.paper(); this.bell(1975, 0.06, 0.8, 0.16); this.bell(2637, 0.045, 0.9, 0.24); }
  whoosh(dur = 1.3, delay = 0, pan = 0) { // 烟花升空哨音
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const pitch = 0.88 + Math.random() * 0.24;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(360 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(1680 * pitch, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.018, t + dur * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); this._connectOut(g, this.fwBus, pan); o.start(t); o.stop(t + dur + 0.05);
    this.noiseBurst(dur, 0.024, 2100 * pitch, 0.75, 'bandpass', delay, 0.7, this.fwBus, pan);
    this.noiseBurst(dur * 0.85, 0.012, 820, 0.5, 'highpass', delay + 0.04, 1.1, this.fwBus, pan);
    this.noiseBurst(dur * 0.62, 0.009, 3900 * pitch, 0.9, 'bandpass', delay + dur * 0.08, 1.4, this.fwBus, pan);
  }
  boom(vol = 0.3, delay = 0, low = 62, pan = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const pitch = 0.9 + Math.random() * 0.18;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(low * 1.7 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(low * 0.52 * pitch, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * 0.72, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.08);
    o.connect(g); this._connectOut(g, this.fwBus, pan); o.start(t); o.stop(t + 1.14);
    const sub = ctx.createOscillator(); sub.type = 'sine';
    sub.frequency.setValueAtTime(low * 0.72 * pitch, t + 0.06);
    sub.frequency.exponentialRampToValueAtTime(low * 0.38 * pitch, t + 0.82);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t + 0.06);
    sg.gain.linearRampToValueAtTime(vol * 0.2, t + 0.16);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    sub.connect(sg); this._connectOut(sg, this.fwBus, pan); sub.start(t + 0.06); sub.stop(t + 1.02);
    this.noiseBurst(1.12, vol * 0.68, 230 * pitch, 0.55, 'lowpass', delay, 2.2, this.fwBus, pan);
    this.noiseBurst(0.24, vol * 0.3, 880 * pitch, 0.7, 'bandpass', delay + 0.012, 2.2, this.fwBus, pan);
    this.noiseBurst(0.19, vol * 0.26, 3100, 0.7, 'highpass', delay + 0.018, 2.4, this.fwBus, pan);
    this.crackle(vol * 0.34, 1.8, delay + 0.2, pan, this.fwBus);
    this.noiseBurst(0.72, vol * 0.16, 155 * pitch, 0.5, 'lowpass', delay + 0.3, 2.6, this.fwBus, pan);
    this.noiseBurst(0.58, vol * 0.085, 118 * pitch, 0.45, 'lowpass', delay + 0.58, 2.8, this.fwBus, pan);
  }
  crackle(vol = 0.1, dur = 0.9, delay = 0, pan = 0, bus = null) { // 噼里啪啦的余响
    if (!this.ctx || this.muted) return;
    const n = Math.floor(18 + dur * 22);
    for (let i = 0; i < n; i++) {
      const u = Math.random();
      const d = delay + u * u * dur, f = 1500 + Math.random() * 4100;
      const p = Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 0.34));
      this.noiseBurst(0.028 + Math.random() * 0.025, vol * (0.28 + Math.random() * 0.78), f, 2.2 + Math.random(), 'bandpass', d, 2.8, bus, p);
    }
  }
  click() { this.tone(880, 0.06, 0.05, 'triangle'); }
  heartSfx() { this.bell(1318.5, 0.06, 0.9); this.bell(1661.2, 0.05, 0.9, 0.1); this.bell(1975.5, 0.045, 1.1, 0.2); }
  sparkle() { this.bell(2093, 0.045, 0.7); this.bell(2637, 0.04, 0.7, 0.07); this.bell(3136, 0.03, 0.7, 0.14); }
  woof() {
    if (!this.ctx || this.muted) return;
    this.tone(430, 0.12, 0.14, 'triangle', 0, 230);
    this.tone(400, 0.13, 0.12, 'triangle', 0.17, 210);
    this.noiseBurst(0.1, 0.07, 900, 0.9, 'bandpass', 0, 2);
  }
  meow() {
    if (!this.ctx || this.muted) return;
    this.tone(620, 0.34, 0.055, 'sine', 0, 880);
    this.tone(880, 0.3, 0.04, 'sine', 0.28, 560);
  }
  skate() { this.noiseBurst(0.42, 0.05, 2600, 0.5, 'bandpass', 0, 1.1); }
  sledSfx() { this.noiseBurst(1.4, 0.09, 520, 0.6, 'bandpass', 0, 0.9); this.noiseBurst(0.9, 0.05, 1800, 0.5, 'bandpass', 0.1, 1.2); }
  // 环境音压低（播放音乐时 0.65）
  setDuck(k) {
    if (!this._amb || !this.ctx) return;
    if (this._amb.duck === k) return;
    this._amb.duck = k;
    const now = this.ctx.currentTime;
    this._amb.wg.gain.setTargetAtTime(this._amb.windBase * k, now, 0.35);
    if (this._amb.fg) this._amb.fg.gain.setTargetAtTime(this._amb.fireBase * k, now, 0.35);
  }

  // ---------------- 播放列表 / 八音盒
  toggle() {
    if (this.playing) this.pause(); else this.play();
  }

  play() {
    if (!this.ctx) return;
    this.resume();
    if (this.tracks.length > 0) {
      this.mode = 'tracks';
      const src = this.tracks[this.index].src;
      if (!this.audio.src || !this.audio.src.endsWith(src)) this.audio.src = src;
      this.audio.play().catch(() => { this._startBox(); });
    } else {
      this._startBox();
    }
    this.playing = true;
    this.onState();
  }

  playIndex(i) {
    if (this.tracks.length === 0) return;
    this.index = ((i % this.tracks.length) + this.tracks.length) % this.tracks.length;
    this.mode = 'tracks';
    this.audio.src = this.tracks[this.index].src;
    this.audio.currentTime = 0;
    this.playing = true;
    if (this.ctx) { this.resume(); this.audio.play().catch(() => {}); }
    this.onState();
  }

  seek(frac) {
    if (this.mode === 'tracks' && this.audio.duration) {
      this.audio.currentTime = Math.max(0, Math.min(0.995, frac)) * this.audio.duration;
    }
  }

  pause() {
    this.playing = false;
    this.audio.pause();
    this._stopBox();
    this.onState();
  }

  next() {
    if (this.tracks.length === 0) return;
    const was = this.playing || this.mode === 'tracks';
    this.index = (this.index + 1) % this.tracks.length;
    this.onState();
    if (was) this.playIndex(this.index);
  }

  prev() {
    if (this.tracks.length === 0) return;
    const was = this.playing || this.mode === 'tracks';
    this.index = (this.index - 1 + this.tracks.length) % this.tracks.length;
    this.onState();
    if (was) this.playIndex(this.index);
  }

  get track() {
    if (this.mode === 'musicbox') return { title: '八音盒 · 雪夜', artist: '内置旋律' };
    return this.tracks[this.index] || { title: '八音盒 · 雪夜', artist: '内置旋律' };
  }

  // 内置八音盒：五声音阶慢速琶音
  _startBox() {
    this.mode = 'musicbox';
    if (!this.ctx) return;
    this._boxBus.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.4);
    if (this.boxTimer) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
    const root = 523.25; // C5
    const pattern = [0, 2, 4, 5, 7, 5, 4, 2, 3, 5, 7, 8, 7, 5, 4, 2];
    this.boxStep = 0;
    const note = (freq, t, dur = 1.6, vol = 0.16) => {
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      const o2 = this.ctx.createOscillator(); const g2 = this.ctx.createGain();
      o2.type = 'triangle'; o2.frequency.value = freq * 2; g2.gain.value = 0.18;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this._boxBus);
      o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    };
    const tick = () => {
      if (!this.playing || this.mode !== 'musicbox') return;
      const t = this.ctx.currentTime + 0.05;
      const p = pattern[this.boxStep % pattern.length];
      note(root * Math.pow(2, scale[p] / 12), t, 1.8, 0.14);
      if (this.boxStep % 4 === 0) note(root / 2 * Math.pow(2, scale[(p + 2) % scale.length] / 12), t, 2.6, 0.09);
      this.boxStep++;
      this.boxTimer = setTimeout(tick, 430);
    };
    tick();
  }

  _stopBox() {
    if (this.boxTimer) { clearTimeout(this.boxTimer); this.boxTimer = null; }
    if (this._boxBus) this._boxBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }
}
