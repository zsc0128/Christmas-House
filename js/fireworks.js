// 雪夜暖屋 · 烟花 2.0
// 10 种花型（牡丹/金柳/环形/双心/双环/棕榈/十字花/频闪/地面喷泉/屋檐瀑布）+ 文字烟花（点阵成形）
// + 40 秒六幕演出 + 升空/爆裂/噼啪三层音效回调 + 天空闪光
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const C = {
  gold: 0xffc45a, paleGold: 0xffe2a0, red: 0xff3b4e, deepRed: 0xff2438, green: 0x58ff9a, silver: 0xeaf2ff,
  pink: 0xff7fb0, purple: 0xb07bff, rose: 0xff9a7a, ice: 0x7fd8ff, white: 0xfff6e0, orange: 0xff9a3c, blue: 0x7ad7ff,
};
// 颜色组合：玫瑰金 / 正红+金 / 墨绿+银白 / 粉+紫 / 冰蓝+白 / 彩虹
export const COMBOS = {
  roseGold: [C.rose, C.gold],
  redGold: [C.red, C.gold],
  greenSilver: [C.green, C.silver],
  pinkPurple: [C.pink, C.purple],
  iceWhite: [C.ice, C.white],
  rainbow: [C.red, C.gold, C.green, C.ice, C.purple],
};
const COMBO_LIST = Object.values(COMBOS);
export const BUILTIN_TEXTS = ['肥肥', '圣诞快乐', 'LOVE', '我喜欢你', '平安喜乐', '新年快乐', '万事顺意', '一起看雪'];

const FORM_T = 0.62;   // 收束到字形的时间
const SCATTER_T = 0.42; // 爆开后先散开的时间

export class Fireworks {
  constructor(scene, max = 6000, camera = null) {
    this.scene = scene;
    this.max = max;
    this.camera = camera;
    this.maxText = max <= 8000 ? 760 : 1240;

    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.siz = new Float32Array(max);
    this.alp = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.baseAlp = new Float32Array(max);
    this.kind = new Uint8Array(max); // 0 idle 1 burst 2 rocket 3 trail 4 text 5 strobe 6 cascade
    // 文字烟花专用
    this.tx = new Float32Array(max); this.ty = new Float32Array(max); this.tz = new Float32Array(max);
    this.sx = new Float32Array(max); this.sy = new Float32Array(max); this.sz = new Float32Array(max);
    this.age = new Float32Array(max); this.hold = new Float32Array(max);
    this.cursor = 0;

    this.rockets = [];
    this.queue = [];
    this.pending = [];
    this.fountains = [];
    this.curtains = [];
    this.flashes = [];
    this.active = false;
    this.time = 0;
    this._dur = 0;
    this._loop = false;
    this._loopText = '';
    this._loopOpts = null;
    this._fullShow = false;
    this._rngState = 20261225;

    this.skyFlash = 0;               // 0..1 天空整体闪光强度
    this.flashColor = new THREE.Color(1, 0.9, 0.8);
    this.onBurst = null;             // (rk) => void 爆裂（放音效）
    this.onWhoosh = null;            // (type, timeToApex, x) => void 升空哨音
    this.onAct = null;               // (idx, label) => void 幕切换
    this.onText = null;              // (text) => void 文字烟花出现
    this.onDone = null;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alp, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (560.0 / max(0.1, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.0, d);
          a = pow(a, 2.2);
          gl_FragColor = vec4(vColor * (1.0 + a * 1.7), a * vAlpha);
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);

    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 110, 2);
      scene.add(l);
      this.flashes.push({ light: l, t: 0, dur: 0.6, peak: 0 });
    }
    this._textCache = {};
  }

  setCamera(cam) { this.camera = cam; }

  // 可复现的随机数（演出编排用）
  _rand() {
    this._rngState = (this._rngState * 1664525 + 1013904223) >>> 0;
    return this._rngState / 4294967296;
  }

  _spawn(x, y, z, vx, vy, vz, r, g, b, life, size, grav, drag, kind) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.maxLife[i] = life;
    this.baseSize[i] = size; this.siz[i] = size;
    this.grav[i] = grav; this.drag[i] = drag; this.kind[i] = kind;
    this.alp[i] = 1;
    this.baseAlp[i] = 1;
    return i;
  }

  _color(c) {
    const col = new THREE.Color(c);
    return [Math.pow(col.r, 0.75), Math.pow(col.g, 0.75), Math.pow(col.b, 0.75)];
  }

  _later(delay, fn) { this.pending.push({ t: this.time + delay, fn }); }

  // ================================================================ 文字取样
  _sampleText(text, maxPts) {
    const key = text + '|' + maxPts;
    if (this._textCache[key]) return this._textCache[key];
    const lines = String(text || '肥肥').split('\n').map((s) => s.trim()).filter(Boolean);
    const FS = 200;
    const font = `bold ${FS}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif`;
    const c = document.createElement('canvas');
    let g = c.getContext('2d', { willReadFrequently: true });
    g.font = font;
    let maxW = 1;
    for (const ln of lines) maxW = Math.max(maxW, g.measureText(ln).width);
    const pad = 24, lh = FS * 1.1;
    c.width = Math.ceil(maxW + pad * 2);
    c.height = Math.ceil(lines.length * lh + pad * 2);
    g = c.getContext('2d', { willReadFrequently: true });
    g.font = font; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((ln, i) => g.fillText(ln, c.width / 2, pad + lh * (i + 0.5)));
    let pts = [];
    try {
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const step = 2;
      for (let y = 0; y < c.height; y += step) {
        for (let x = 0; x < c.width; x += step) {
          if (data[(y * c.width + x) * 4 + 3] > 128) pts.push([x, y]);
        }
      }
    } catch (e) { pts = []; }
    if (!pts.length) {
      // 取样失败时的兜底点阵（一个小矩形）
      for (let i = 0; i < 40; i++) pts.push([c.width * (i % 8) / 8, c.height * Math.floor(i / 8) / 5]);
    }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = Math.max(1, (x1 - x0) / 2);
    let out = pts.map(([x, y]) => [(x - cx) / hw, (y - cy) / hw]);
    if (out.length > maxPts) {
      // 均匀抽稀，保留字形轮廓
      const keep = [];
      const stride = out.length / maxPts;
      for (let i = 0; i < maxPts; i++) keep.push(out[Math.floor(i * stride)]);
      out = keep;
    }
    this._textCache[key] = out;
    return out;
  }

  _formText(rk) {
    const cam = this.camera;
    const cx = rk.x, cy = rk.y, cz = rk.z;
    const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0);
    if (cam) {
      const dir = new THREE.Vector3(cam.position.x - cx, cam.position.y - cy, cam.position.z - cz).normalize();
      right.crossVectors(new THREE.Vector3(0, 1, 0), dir);
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
      right.normalize();
      up.crossVectors(dir, right).normalize();
    }
    const pts = this._sampleText(rk.text, this.maxText);
    let maxY = 0;
    for (const p of pts) maxY = Math.max(maxY, Math.abs(p[1]));
    const W = rk.width || (maxY > 0.62 ? 11 : maxY > 0.45 ? 12.5 : 14.5);
    const rgb1 = this._color(rk.color), rgb2 = this._color(rk.color2 ?? rk.color);
    const hold = rk.hold ?? 2.3;
    for (const [nx, ny] of pts) {
      const t = clamp((nx + 1) / 2, 0, 1);
      const r = lerp(rgb1[0], rgb2[0], t), g = lerp(rgb1[1], rgb2[1], t), b = lerp(rgb1[2], rgb2[2], t);
      const hx = nx * W * 0.5, hy = -ny * W * 0.5;
      const tx = cx + right.x * hx + up.x * hy, ty = cy + right.y * hx + up.y * hy, tz = cz + right.z * hx + up.z * hy;
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const sp = 5 + Math.random() * 7;
      const life = SCATTER_T + FORM_T + hold + 1.9 + Math.random() * 0.25;
      const i = this._spawn(cx, cy, cz, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp,
        r, g, b, life, 0.42, 1.2, 0.935, 4);
      this.tx[i] = tx; this.ty[i] = ty; this.tz[i] = tz;
      this.sx[i] = cx; this.sy[i] = cy; this.sz[i] = cz;
      this.age[i] = 0; this.hold[i] = hold + Math.random() * 0.25;
    }
    // 柔光层让字形更饱满，同时保留核心亮点保证远距离可读。
    for (let k = 0; k < pts.length; k += 2) {
      const [nx, ny] = pts[k];
      const t = clamp((nx + 1) / 2, 0, 1);
      const r = lerp(rgb1[0], rgb2[0], t), g = lerp(rgb1[1], rgb2[1], t), b = lerp(rgb1[2], rgb2[2], t);
      const hx = nx * W * 0.5, hy = -ny * W * 0.5;
      const tx = cx + right.x * hx + up.x * hy, ty = cy + right.y * hx + up.y * hy, tz = cz + right.z * hx + up.z * hy;
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const sp = 4.5 + Math.random() * 6;
      const life = SCATTER_T + FORM_T + hold + 1.45 + Math.random() * 0.2;
      const i = this._spawn(cx, cy, cz, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp,
        r, g, b, life, 1.08, 1.1, 0.94, 4);
      this.baseAlp[i] = 0.3;
      this.tx[i] = tx; this.ty[i] = ty; this.tz[i] = tz;
      this.sx[i] = cx; this.sy[i] = cy; this.sz[i] = cz;
      this.age[i] = 0; this.hold[i] = hold + Math.random() * 0.12;
    }
    // 爆心亮团 + 闪光
    this._spawn(cx, cy, cz, 0, 0, 0, 1, 0.94, 0.86, 0.30, 4.2, 0, 1, 1);
    this._flash(cx, cy, cz, rk.color, 380, 0.55);
    if (this.onText) this.onText(rk.text);
  }

  // ================================================================ 花型
  _explode(rk) {
    const { x, y, z, rgb, color, type } = rk;
    const [r, g, b] = rgb;
    const c2 = rk.color2 ?? null;
    const rgb2 = c2 !== null ? this._color(c2) : [1, 0.96, 0.86];
    const [r2, g2, b2] = rgb2;
    const count = Math.round((rk.count || 220) * 1.8);
    const speed = rk.speed || 12;

    if (type === 'text') {
      this._formText(rk);
      if (this.onBurst) this.onBurst(rk);
      return;
    }

    if (type === 'heart') {
      const scale = speed / 17;
      const heart = (n, sc, zoff, cr, cg, cb, lifeBase, size, jitter) => {
        for (let i = 0; i < n; i++) {
          const t = (i / n) * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
          const j = 1 - jitter + Math.random() * jitter * 2;
          const vz = (Math.random() - 0.5) * 1.4 + zoff;
          this._spawn(x, y, z, hx * j * sc * 0.95, hy * j * sc * 0.95, vz, cr, cg, cb,
            lifeBase + Math.random() * 0.7, size * 1.12, 1.7, 0.962, 1);
        }
      };
      heart(count, scale, 0, r, g, b, 2.5, 0.82, 0.07);
      heart(Math.floor(count * 0.55), scale * 0.55, 1.1, r2, g2, b2, 2.2, 0.7, 0.06);
      for (let i = 0; i < 46; i++) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 0.42;
        this._spawn(x, y, z, Math.cos(a) * rr * 8 * scale, Math.sin(a) * rr * 8 * scale, (Math.random() - 0.5) * 2,
          1, 0.86, 0.72, 1.5 + Math.random(), 0.45, 1.2, 0.96, 1);
      }
    } else if (type === 'willow') {
      for (let i = 0; i < count; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * (0.72 + Math.random() * 0.4);
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp * 0.9 + 2.2, Math.sin(th) * s * sp,
          r, g, b, 3.5 + Math.random() * 1.5, 1.0, 3.9, 0.9785, 1);
      }
      for (let i = 0; i < 40; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * 0.32 * Math.random();
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, 1, 0.96, 0.85, 1.1, 0.7, 1.5, 0.95, 1);
      }
    } else if (type === 'ring' || type === 'doublering') {
      const ring = (n, sp, tilt, cr, cg, cb, size, life) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const s2 = sp * (0.94 + Math.random() * 0.12);
          const vx = Math.cos(a) * s2, vy0 = Math.sin(a) * s2;
          this._spawn(x, y, z, vx, vy0 * Math.cos(tilt), vy0 * Math.sin(tilt), cr, cg, cb,
            life + Math.random() * 0.7, size * 1.12, 2.0, 0.9685, 1);
        }
      };
      if (type === 'doublering') {
        ring(Math.floor(count * 0.72), speed, 0.62, r, g, b, 0.9, 2.4);
        ring(Math.floor(count * 0.55), speed * 0.6, -0.72, r2, g2, b2, 0.82, 2.2);
      } else {
        ring(count, speed, (Math.random() - 0.5) * 1.1, r, g, b, 0.9, 2.3);
      }
      for (let i = 0; i < Math.floor(count * 0.28); i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * 0.42 * Math.random();
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, r2, g2, b2, 1.5 + Math.random(), 0.5, 2.0, 0.96, 1);
      }
    } else if (type === 'palm') {
      const fronds = 12;
      for (let f = 0; f < fronds; f++) {
        const u = Math.random() * 0.9 + 0.05, th = (f / fronds) * Math.PI * 2 + Math.random() * 0.3, s = Math.sqrt(1 - u * u);
        const dx = Math.cos(th) * s, dy = u, dz = Math.sin(th) * s;
        const sp = speed * (1.0 + Math.random() * 0.22);
        for (let k = 0; k < 18; k++) {
          const q = (k + 1) / 18;
          const spk = sp * (0.25 + 0.75 * q);
          this._spawn(x, y, z, dx * spk + (Math.random() - 0.5) * 0.5, dy * spk + (Math.random() - 0.5) * 0.5, dz * spk + (Math.random() - 0.5) * 0.5,
            r, g, b, 2.0 + Math.random() * 0.85, 1.24 - q * 0.3, 2.3, 0.962, 1);
        }
        // 光柱末端二次开花
        const tipX = x + dx * sp * 0.64, tipY = y + dy * sp * 0.64, tipZ = z + dz * sp * 0.64;
        this._later(0.62 + Math.random() * 0.08, () => {
          for (let i = 0; i < 26; i++) {
            const uu = Math.random() * 2 - 1, tt = Math.random() * Math.PI * 2, ss = Math.sqrt(1 - uu * uu);
            const s3 = 5.0 * (0.5 + Math.random() * 0.6);
            this._spawn(tipX, tipY, tipZ, Math.cos(tt) * ss * s3, uu * s3, Math.sin(tt) * ss * s3,
              r2, g2, b2, 1.35 + Math.random() * 0.6, 0.7, 2.0, 0.968, 1);
          }
          this._flash(tipX, tipY, tipZ, c2 ?? color, 140, 0.35);
        });
      }
    } else if (type === 'crossette') {
      const n = Math.min(count, 52);
      const tmpU = new THREE.Vector3(), tmpV = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const dx = Math.cos(th) * s, dy = u, dz = Math.sin(th) * s;
        const sp = speed * (0.86 + Math.random() * 0.24);
        this._spawn(x, y, z, dx * sp, dy * sp, dz * sp, r, g, b, 1.75 + Math.random() * 0.35, 0.98, 1.7, 0.964, 1);
        const dir = new THREE.Vector3(dx, dy, dz);
        tmpU.set(0, 1, 0).cross(dir); if (tmpU.lengthSq() < 1e-4) tmpU.set(1, 0, 0); tmpU.normalize();
        tmpV.crossVectors(dir, tmpU).normalize();
        const ux = tmpU.x, uy = tmpU.y, uz = tmpU.z, vx2 = tmpV.x, vy2 = tmpV.y, vz2 = tmpV.z;
        this._later(0.52 + Math.random() * 0.08, () => {
          const px = x + dx * sp * 0.5, py = y + dy * sp * 0.5, pz = z + dz * sp * 0.5;
          const sub = 4.8 * (0.8 + Math.random() * 0.4);
          for (const [ax, ay, az] of [[ux, uy, uz], [-ux, -uy, -uz], [vx2, vy2, vz2], [-vx2, -vy2, -vz2]]) {
            for (let k = 0; k < 5; k++) {
              this._spawn(px, py, pz, ax * sub + (Math.random() - 0.5) * 0.9, ay * sub + (Math.random() - 0.5) * 0.9, az * sub + (Math.random() - 0.5) * 0.9,
                r2, g2, b2, 1.4 + Math.random() * 0.55, 0.78, 1.9, 0.962, 1);
            }
          }
        });
      }
      for (let i = 0; i < 30; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * 0.3 * Math.random();
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, 1, 0.95, 0.85, 0.9, 0.6, 1.5, 0.95, 1);
      }
    } else if (type === 'strobe') {
      for (let i = 0; i < count; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * (0.55 + Math.random() * 0.5);
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, r, g, b,
          3.0 + Math.random() * 1.1, 0.92, 1.6, 0.972, 5);
      }
    } else {
      // peony 牡丹：球形均匀散开 + 亮芯 + 异色花蕊
      for (let i = 0; i < count; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * (0.8 + Math.random() * 0.34);
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp,
          r, g, b, 2.3 + Math.random() * 1.1, 0.96, 2.3, 0.968, 1);
      }
      for (let i = 0; i < Math.floor(count * 0.3); i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * 0.42 * Math.random();
        this._spawn(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, r2, g2, b2, 1.1 + Math.random() * 0.6, 0.72, 1.8, 0.95, 1);
      }
    }

    // 二次爆裂（子花）
    if (rk.secondary) {
      const sec = rk.secondary;
      const [r3, g3, b3] = this._color(sec.color);
      for (const off of sec.offsets) {
        const a = Math.random() * Math.PI * 2, rr = sec.radius * (0.5 + Math.random() * 0.6);
        const bx = x + Math.cos(a) * rr, by = y + (Math.random() - 0.5) * sec.radius, bz = z + Math.sin(a) * rr * 0.5;
        for (let i = 0; i < 64; i++) {
          const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
          const sp = 5.0 * (0.5 + Math.random() * 0.6);
          this._spawn(bx, by, bz, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, r3, g3, b3, 1.4 + Math.random() * 0.8, 0.64, 2.4, 0.964, 1);
        }
      }
    }
    // 爆心亮团
    this._spawn(x, y, z, 0, 0, 0, 1, 0.95, 0.82, 0.4, type === 'heart' ? 6.0 : 4.8, 0, 1, 1);
    this._flash(x, y, z, color, type === 'heart' ? 540 : type === 'willow' ? 300 : 380, 0.62);
    if (this.onBurst) this.onBurst(rk);
  }

  _flash(x, y, z, color, peak, dur) {
    let fl = this.flashes[0];
    for (const f of this.flashes) if (f.t <= 0) { fl = f; break; }
    fl.t = fl.dur = dur;
    fl.peak = peak;
    fl.light.position.set(x, y, z);
    fl.light.color.set(color);
    fl.light.intensity = peak;
    this.skyFlash = Math.min(1.4, this.skyFlash + peak / 420);
    this.flashColor.set(color);
  }

  _launchRocket(x, z, height, color, opts = {}) {
    const [r, g, b] = this._color(color);
    const vy = 0.55 * height + 5;
    this.rockets.push({
      x, y: 0.4, z, vy, target: height, color, rgb: [r, g, b],
      type: opts.type || 'peony', count: opts.count, speed: opts.speed || 12,
      color2: opts.color2 ?? null, secondary: opts.secondary || null,
      text: opts.text || null, width: opts.width || null, hold: opts.hold ?? null, quiet: !!opts.quiet,
    });
    if (this.onWhoosh && !opts.quiet) this.onWhoosh(opts.type || 'peony', (height / vy) * 1.05, x);
  }

  // ================================================================ 演出编排
  _shell(t, x, z, height, combo, type, extra = {}) {
    const c = typeof combo === 'string' ? COMBOS[combo] || COMBO_LIST[0] : combo;
    this.queue.push({
      t, kind: 'shell', x, z, height: height + 3.2, color: c[0], color2: c[1], type,
      count: extra.count || 250, speed: extra.speed || (type === 'willow' ? 14.2 : type === 'heart' ? 11.2 : type === 'ring' || type === 'doublering' ? 14.4 : 15.2),
      secondary: extra.secondary || null,
    });
  }
  _text(t, text, c1, c2, width, y = 17.6, z = -15.5, hold = 2.4) {
    this.queue.push({ t, kind: 'text', text, x: 0, y, z, width, color: c1, color2: c2, hold });
  }
  _act(t, idx, label) { this.queue.push({ t, kind: 'act', idx, label }); }
  _fountain(t, x, z, dur, color) { this.queue.push({ t, kind: 'fountain', x, z, dur, color }); }
  _curtain(t, x0, x1, y, z, dur, color) { this.queue.push({ t, kind: 'curtain', x0, x1, y, z, dur, color }); }

  _buildFullShow() {
    const rnd = () => this._rand();
    const combos = Object.keys(COMBOS);
    const cOf = (k) => COMBOS[k];

    // ---------- 第一幕 0–5s 开场：金柳 + 红牡丹 ----------
    this._act(0.05, 0, '第一幕 · 开场');
    this._shell(0.6, -6.5, -16.5, 15.5, [C.gold, C.paleGold], 'willow');
    this._text(1.7, '一起看雪', C.ice, C.white, 9.2, 16.6, -15.5, 1.35);
    this._shell(1.5, 5.0, -15.5, 14.2, 'redGold', 'peony', { secondary: { color: C.gold, radius: 3.4, offsets: [0, 1, 2] } });
    this._shell(2.4, 7.5, -18.0, 16.2, [C.gold, C.paleGold], 'willow');
    this._shell(3.3, -0.5, -17.0, 15.6, 'redGold', 'peony', { secondary: { color: C.red, radius: 3.8, offsets: [0, 1, 2, 3] } });
    this._shell(4.2, -3.8, -14.2, 13.2, 'redGold', 'peony');

    // ---------- 第二幕 5–12s 文字「肥肥」+ 双心环 ----------
    this._act(5.0, 1, '第二幕 · 「肥肥」');
    this._shell(5.2, -5.6, -16.6, 13.6, 'pinkPurple', 'ring');
    this._shell(5.6, 5.6, -16.6, 13.6, 'roseGold', 'ring');
    this._shell(6.3, -15.8, -18.0, 15.4, 'pinkPurple', 'heart', { speed: 9.2 });
    this._shell(6.7, 15.8, -18.0, 15.4, 'redGold', 'heart', { speed: 9.2 });
    this._text(7.1, '肥肥', C.pink, C.gold, 12.8, 17.6, -15.5, 2.9);
    this._shell(8.9, -16.5, -18.2, 15.4, [C.gold, C.paleGold], 'willow');
    this._shell(9.3, 16.5, -18.2, 15.4, [C.gold, C.paleGold], 'willow');
    this._shell(9.9, 0.0, -17.0, 16.2, 'roseGold', 'heart', { speed: 9.8 });
    this._shell(10.6, -8.4, -18.0, 15.6, [C.gold, C.paleGold], 'willow');
    this._shell(11.2, 8.0, -16.6, 15.0, 'pinkPurple', 'peony');

    // ---------- 第三幕 12–19s 副歌齐射：棕榈 / 十字花 / 频闪 ----------
    this._act(12.0, 2, '第三幕 · 副歌齐射');
    this._fountain(12.2, -4.5, -10.5, 4.2, C.gold);
    this._fountain(12.2, 4.5, -10.5, 4.2, C.gold);
    this._text(14.3, '平安喜乐', C.gold, C.red, 11.0, 17.0, -15.5, 1.5);
    const seq3 = ['palm', 'crossette', 'strobe', 'doublering', 'peony', 'palm', 'ring', 'crossette', 'strobe', 'heart'];
    for (let i = 0; i < 18; i++) {
      const t = 12.4 + i * 0.34;
      const type = seq3[i % seq3.length];
      const x = (rnd() - 0.5) * 17;
      const z = -14 - rnd() * 5.5;
      const h = 13 + rnd() * 4.6;
      const combo = cOf(combos[Math.floor(rnd() * combos.length)]);
      this._shell(t, x, z, h, combo, type, {
        count: 220 + Math.floor(rnd() * 60),
        secondary: (type === 'peony' && rnd() < 0.5) ? { color: combo[1], radius: 3.4, offsets: [0, 1, 2] } : null,
      });
    }

    // ---------- 第四幕 19–26s 文字「圣诞快乐」+ 屋檐瀑布 ----------
    this._act(19.0, 3, '第四幕 · 「圣诞快乐」');
    this._curtain(19.2, -6.2, 6.2, 6.25, 4.75, 4.8, C.gold);
    this._curtain(19.8, -5.6, 5.6, 6.35, 4.55, 4.3, C.paleGold);
    this._fountain(19.4, 3.45, -6.2, 4.2, C.red);
    this._text(20.4, '圣诞快乐', C.red, C.gold, 19.5, 17.8, -15.5, 2.9);
    this._shell(22.0, -19.6, -18.4, 16.0, 'redGold', 'willow');
    this._shell(22.4, 19.6, -18.4, 16.0, 'redGold', 'willow');
    this._shell(22.9, 0.0, -17.2, 16.0, 'redGold', 'heart', { speed: 9.8 });
    this._shell(23.5, -7.0, -16.4, 15.2, 'greenSilver', 'ring');
    this._shell(24.0, 7.0, -16.4, 15.2, 'redGold', 'ring');
    this._shell(24.5, -3.4, -18.0, 16.6, 'redGold', 'palm');
    this._shell(25.0, 3.8, -15.4, 14.6, 'greenSilver', 'peony');
    this._shell(25.5, 8.6, -17.4, 16.0, 'redGold', 'doublering');

    // ---------- 第五幕 26–32s 文字「LOVE」+ 立体爱心 + 地面喷泉 ----------
    this._act(26.0, 4, '第五幕 · 「LOVE」');
    this._fountain(26.2, -5.2, -9.8, 3.6, C.rose);
    this._fountain(26.2, 0.0, -10.6, 3.8, C.gold);
    this._fountain(26.2, 5.2, -9.8, 3.6, C.rose);
    this._text(27.1, 'LOVE', C.rose, C.gold, 13.5, 17.6, -15.5, 2.9);
    this._shell(28.4, -17.0, -18.2, 15.8, 'roseGold', 'willow');
    this._shell(28.8, 17.0, -18.2, 15.8, 'roseGold', 'willow');
    this._shell(29.4, 0.0, -17.2, 16.8, 'roseGold', 'heart', { speed: 10.6, count: 300 });
    this._shell(30.0, -8.4, -16.8, 15.2, 'pinkPurple', 'heart', { speed: 9.4 });
    this._shell(30.5, 8.4, -16.8, 15.2, 'redGold', 'heart', { speed: 9.4 });
    this._shell(31.0, 0.0, -18.2, 17.0, 'roseGold', 'doublering');
    this._shell(31.5, -6.6, -17.4, 16.0, [C.gold, C.paleGold], 'willow');

    // ---------- 第六幕 32–40s 终场大齐射 12 发 + 「肥肥 圣诞快乐」 ----------
    this._act(32.0, 5, '第六幕 · 终场大齐射');
    const fin = ['palm', 'peony', 'crossette', 'ring', 'strobe', 'heart', 'willow', 'doublering', 'palm', 'peony', 'crossette', 'strobe'];
    for (let i = 0; i < 12; i++) {
      const t = 32.1 + i * 0.16;
      const x = -9 + (i / 11) * 18 + (rnd() - 0.5) * 1.6;
      const combo = cOf(combos[i % combos.length]);
      this._shell(t, x, -15.5 - rnd() * 4, 14.5 + rnd() * 4, combo, fin[i], { count: 260, speed: 12.8 });
    }
    this._fountain(32.4, -3.2, -9.6, 4.2, C.gold);
    this._fountain(32.4, 3.2, -9.6, 4.2, C.gold);
    this._curtain(32.5, -6.2, 6.2, 6.3, 4.7, 4.2, C.gold);
    this._text(34.2, '肥肥\n圣诞快乐', C.pink, C.gold, 15.0, 18.6, -15.5, 3.0);
    this._shell(36.0, -18.0, -18.2, 15.6, 'redGold', 'willow');
    this._shell(36.3, 18.0, -18.2, 15.6, 'redGold', 'willow');
    this._shell(36.8, -16.6, -17.2, 14.6, 'roseGold', 'heart', { speed: 9.8 });
    this._shell(37.1, 16.6, -17.2, 14.6, 'redGold', 'heart', { speed: 9.8 });
    this._shell(38.0, 0.0, -18.0, 15.6, 'rainbow', 'peony', { count: 320, speed: 15.8 });
    this._fountain(36.6, 0.0, -10.4, 1.5, C.gold);
  }

  // 完整六幕演出（约 40 秒）
  start(opts = {}) {
    if (opts.quick) return this.playBurst(opts);
    this.stop(true);
    this.active = true;
    this._fullShow = true;
    this.time = 0;
    this.onDone = opts.onDone || null;
    this._loop = false;
    this._rngState = 20261225;
    this.queue = [];
    this._buildFullShow();
    this.queue.sort((a, b) => a.t - b.t);
    this._dur = 40;
  }

  // 短演出 / 彩蛋：count 发 + 可选文字
  playBurst(opts = {}) {
    this.stop(true);
    this.active = true;
    this._fullShow = false;
    this.time = 0;
    this.onDone = opts.onDone || null;
    this._loop = false;
    this._rngState = (Date.now() % 100000) + 7;
    this.queue = [];
    const n = opts.count ?? 4, dur = opts.duration ?? 3.0;
    const types = opts.types || ['peony', 'ring', 'strobe', 'heart', 'peony', 'willow', 'doublering'];
    const combos = Object.values(COMBOS);
    for (let i = 0; i < n; i++) {
      const t = 0.12 + (i / Math.max(1, n)) * dur;
      const combo = combos[Math.floor(this._rand() * combos.length)];
      const type = types[Math.floor(this._rand() * types.length)];
      this._shell(t, (this._rand() - 0.5) * 12, -13.5 - this._rand() * 5.5, 11.8 + this._rand() * 4.2, combo, type,
        { count: 210, speed: type === 'heart' ? 9 : 11.6 });
    }
    if (opts.text) this._text(opts.textAt ?? 0.25, opts.text, opts.c1 ?? C.pink, opts.c2 ?? C.gold, opts.width || 12.2, opts.y ?? 16.8, opts.z ?? -15.5, opts.hold ?? 2.2);
    this.queue.sort((a, b) => a.t - b.t);
    this._dur = Math.max(dur + 4.6, opts.text ? (opts.textAt ?? 0.25) + 8.4 : 0);
  }

  // 文字烟花：内置词库 / 自定义文字；loop=true 时循环播放文字幕
  textShow(text, opts = {}) {
    const t = String(text || '肥肥').trim().slice(0, 12) || '肥肥';
    this.stop(true);
    this.active = true;
    this._fullShow = false;
    this.time = 0;
    this.onDone = opts.onDone || null;
    this._loop = !!opts.loop;
    this._loopText = t;
    this._loopOpts = opts;
    this._rngState = (Date.now() % 100000) + 11;
    this.queue = [];
    this._pushTextRound(0.25, t, opts);
    this.queue.sort((a, b) => a.t - b.t);
    this._dur = 9.6;
  }
  _pushTextRound(t0, text, opts) {
    const c1 = opts.c1 ?? C.pink, c2 = opts.c2 ?? C.gold;
    const w = opts.width || (text.length >= 4 ? 14.5 : 11);
    this._text(t0, text, c1, c2, w, opts.y ?? 17.4, opts.z ?? -15.5, 2.5);
    if (!opts.bare) {
      this._shell(t0 - 0.15, -5.2, -16.4, 14.4, [c1, c2], 'ring');
      this._shell(t0 - 0.05, 5.2, -16.4, 14.4, [c2, c1], 'ring');
      this._shell(t0 + 2.6, -6.4, -17.2, 15.6, [C.gold, C.paleGold], 'willow');
      this._shell(t0 + 3.3, 6.4, -17.2, 15.6, [c2, c1], 'willow');
      this._shell(t0 + 4.0, 0.0, -17.0, 15.8, [c1, c2], 'heart', { speed: 9.2 });
    }
  }
  stopText() { this._loop = false; }

  // 停止一切（立即清场）
  stop(silent = false) {
    this.queue = [];
    this.rockets = [];
    this.pending = [];
    this.fountains = [];
    this.curtains = [];
    this._loop = false;
    this._fullShow = false;
    this.active = false;
    const d = this.onDone; this.onDone = null;
    if (!silent && d) d();
  }
  get busy() { return this.active; }
  get looping() { return this._loop; }

  // ================================================================ 每帧更新
  update(dt) {
    if (this.active) {
      this.time += dt;
      // 调度
      while (this.queue.length && this.queue[0].t <= this.time) {
        const q = this.queue.shift();
        if (q.kind === 'shell') this._launchRocket(q.x, q.z, q.height, q.color, q);
        else if (q.kind === 'text') this._launchRocket(q.x, q.z, q.y, q.color, { type: 'text', text: q.text, width: q.width, color2: q.color2, hold: q.hold });
        else if (q.kind === 'fountain') this.fountains.push({ x: q.x, z: q.z, y: 0.22, t: 0, dur: q.dur, color: q.color, rate: 108, acc: 0, spread: 0.55, power: 15.2 });
        else if (q.kind === 'curtain') this.curtains.push({ x0: q.x0, x1: q.x1, y: q.y, z: q.z, t: 0, dur: q.dur, color: q.color, rate: 190, acc: 0 });
        else if (q.kind === 'act') { if (this.onAct) this.onAct(q.idx, q.label); }
      }
      // 延时事件
      for (let i = this.pending.length - 1; i >= 0; i--) {
        if (this.pending[i].t <= this.time) { const p = this.pending.splice(i, 1)[0]; p.fn(); }
      }
      if (this._fullShow && this.time >= 40) {
        this.queue = [];
        this.rockets = [];
        this.pending = [];
        this.fountains = [];
        this.curtains = [];
        this._fullShow = false;
        this.active = false;
        const d = this.onDone; this.onDone = null;
        if (d) d();
      }
      // 结束 / 循环
      if (this.active && !this.queue.length && !this.rockets.length && !this.pending.length && !this.fountains.length && !this.curtains.length && this.time > this._dur) {
        if (this._loop) {
          const t0 = this.time + 0.5;
          this._pushTextRound(t0, this._loopText, this._loopOpts || {});
          this.queue.sort((a, b) => a.t - b.t);
          this._dur = t0 + 9.4;
        } else {
          this.active = false;
          const d = this.onDone; this.onDone = null;
          if (d) d();
        }
      }
    }

    // 地面喷泉
    for (let i = this.fountains.length - 1; i >= 0; i--) {
      const f = this.fountains[i];
      f.t += dt;
      if (f.t > f.dur + 1.9) { this.fountains.splice(i, 1); continue; }
      if (f.t < f.dur) {
        f.acc += dt * f.rate;
        const [r, g, b] = this._color(f.color);
        while (f.acc >= 1) {
          f.acc -= 1;
          const sp = f.power * (0.62 + Math.random() * 0.55);
          this._spawn(f.x + (Math.random() - 0.5) * f.spread * 2, f.y, f.z + (Math.random() - 0.5) * f.spread,
            (Math.random() - 0.5) * 1.5, sp, (Math.random() - 0.5) * 1.5, r, g, b, 1.2 + Math.random() * 0.8, 0.64, 9.4, 0.988, 6);
        }
        if (Math.random() < dt * 9) this._flash(f.x, f.y + 0.6, f.z, f.color, 70, 0.3);
      }
    }
    // 屋檐瀑布（冷焰火帘）
    for (let i = this.curtains.length - 1; i >= 0; i--) {
      const c = this.curtains[i];
      c.t += dt;
      if (c.t > c.dur + 2.2) { this.curtains.splice(i, 1); continue; }
      if (c.t < c.dur) {
        c.acc += dt * c.rate;
        const [r, g, b] = this._color(c.color);
        while (c.acc >= 1) {
          c.acc -= 1;
          const px = lerp(c.x0, c.x1, Math.random());
          this._spawn(px, c.y + Math.random() * 0.1, c.z, (Math.random() - 0.5) * 0.35, -(0.2 + Math.random() * 0.8), 0.12 + Math.random() * 0.2,
            r, g, b, 1.7 + Math.random() * 1.15, 0.6, 4.2, 0.992, 6);
        }
      }
    }

    // 火箭
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rk = this.rockets[i];
      rk.y += rk.vy * dt;
      rk.vy *= (1 - 0.55 * dt);
      if (rk.y >= rk.target) {
        this._explode(rk);
        this.rockets.splice(i, 1);
        continue;
      }
      const [r, g, b] = rk.rgb;
      for (let k = 0; k < 2; k++) {
        this._spawn(rk.x + (Math.random() - 0.5) * 0.14, rk.y, rk.z + (Math.random() - 0.5) * 0.14,
          (Math.random() - 0.5) * 0.7, -1.3 - Math.random() * 1.2, (Math.random() - 0.5) * 0.7,
          1, 0.86, 0.62, 0.55 + Math.random() * 0.5, 0.46, 0.6, 0.962, 3);
      }
      this._spawn(rk.x, rk.y, rk.z, 0, 0, 0, r, g, b, 0.16, 1.0, 0, 1, 3);
    }

    // 粒子
    const n = this.max;
    const pos = this.pos, vel = this.vel, life = this.life, ml = this.maxLife;
    for (let i = 0; i < n; i++) {
      const kd = this.kind[i];
      if (kd === 0) continue;
      if (kd === 4) {
        // ---- 文字烟花粒子
        const a0 = this.age[i];
        const a1 = a0 + dt;
        this.age[i] = a1;
        life[i] -= dt;
        if (life[i] <= 0) { this.kind[i] = 0; this.alp[i] = 0; this.siz[i] = 0; continue; }
        const holdEnd = SCATTER_T + FORM_T + this.hold[i];
        if (a1 < SCATTER_T) {
          const d = Math.pow(this.drag[i], dt * 60);
          vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - this.grav[i] * dt; vel[i * 3 + 2] *= d;
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          this.alp[i] = 0.95 * this.baseAlp[i];
          this.siz[i] = this.baseSize[i] * 0.9;
        } else if (a1 < SCATTER_T + FORM_T) {
          if (a0 < SCATTER_T) { this.sx[i] = pos[i * 3]; this.sy[i] = pos[i * 3 + 1]; this.sz[i] = pos[i * 3 + 2]; }
          const k = easeIO((a1 - SCATTER_T) / FORM_T);
          pos[i * 3] = lerp(this.sx[i], this.tx[i], k);
          pos[i * 3 + 1] = lerp(this.sy[i], this.ty[i], k);
          pos[i * 3 + 2] = lerp(this.sz[i], this.tz[i], k);
          this.alp[i] = (0.55 + 0.45 * k) * this.baseAlp[i];
          this.siz[i] = this.baseSize[i] * (1.15 - 0.25 * k);
        } else if (a1 < holdEnd) {
          const ph = a1 * 2.2 + i * 0.7;
          pos[i * 3] = this.tx[i] + Math.sin(ph) * 0.035;
          pos[i * 3 + 1] = this.ty[i] + Math.cos(ph * 1.3) * 0.035;
          pos[i * 3 + 2] = this.tz[i];
          this.alp[i] = (0.78 + 0.22 * Math.sin(a1 * 9 + i * 1.3)) * this.baseAlp[i];
          this.siz[i] = this.baseSize[i] * (1.0 + 0.16 * Math.sin(a1 * 7 + i));
        } else {
          // 散落
          if (a0 < holdEnd) {
            vel[i * 3] = (Math.random() - 0.5) * 0.9;
            vel[i * 3 + 1] = Math.random() * 0.4;
            vel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
          }
          vel[i * 3 + 1] -= 2.3 * dt;
          vel[i * 3] *= 0.99; vel[i * 3 + 2] *= 0.99;
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          const rem = clamp(life[i] / 1.9, 0, 1);
          this.alp[i] = rem * (0.65 + 0.35 * Math.sin(life[i] * 22 + i)) * this.baseAlp[i];
          this.siz[i] = this.baseSize[i] * (0.5 + 0.5 * rem);
        }
        continue;
      }
      life[i] -= dt;
      if (life[i] <= 0) { this.kind[i] = 0; this.alp[i] = 0; this.siz[i] = 0; continue; }
      const k = life[i] / ml[i];
      const d = Math.pow(this.drag[i], dt * 60);
      vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - this.grav[i] * dt; vel[i * 3 + 2] *= d;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      let tw;
      if (kd === 5) tw = Math.sin(life[i] * 46 + i * 2.1) > 0 ? 1 : 0.06;
      else if (kd === 3) tw = 1;
      else if (kd === 6) tw = 0.8 + 0.2 * Math.sin(life[i] * 30 + i);
      else tw = 0.72 + 0.28 * Math.sin(life[i] * 34 + i);
      this.alp[i] = Math.pow(k, kd === 5 ? 0.45 : 0.58) * tw;
      this.siz[i] = this.baseSize[i] * (0.68 + 0.32 * Math.pow(k, 0.4));
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;

    // 闪光衰减
    for (const f of this.flashes) {
      if (f.t > 0) {
        f.t -= dt;
        const k = Math.max(0, f.t / f.dur);
        f.light.intensity = f.peak * k * k;
      } else if (f.light.intensity !== 0) f.light.intensity = 0;
    }
    if (this.skyFlash > 0) this.skyFlash = Math.max(0, this.skyFlash - dt * 3.4);
  }
}
