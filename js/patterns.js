// 程序化信纸 / 信封图案：12 套底纹 + 16 个印章式小插画（全部 Canvas 绘制，不依赖图片素材）
// 导出：envelopeDataURL(key) 立体信封贴图 · letterHeaderDataURL(key) 信纸顶部装饰条 · wishTagDataURL(text) 许愿牌
const C = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

const STYLES = {
  snow:     { bg: ['#f7f1e6', '#e6eef8'], band: 'snow',    accent: '#5b7fa6', seal: '2026.12.25' },
  fire:     { bg: ['#fbf0e2', '#f6d9c2'], band: 'plaid',   accent: '#c2462b', seal: '2026.12.25' },
  coffee:   { bg: ['#f8efe0', '#ead9bf'], band: 'dots',    accent: '#8a5a33', seal: '2026.12.25' },
  moon:     { bg: ['#eef1f8', '#d9e0f0'], band: 'stars',   accent: '#3e4f86', seal: '2026.12.25' },
  table:    { bg: ['#fbf1e4', '#f1dcc4'], band: 'stripe',  accent: '#b03a2e', seal: '2026.12.25' },
  fridge:   { bg: ['#f2f6f4', '#dbe9e4'], band: 'dots',    accent: '#3f7f6b', seal: '2026.12.25' },
  gift:     { bg: ['#fbf0e6', '#f3d9d2'], band: 'plaid',   accent: '#b8322a', seal: '2026.12.25' },
  stairs:   { bg: ['#f8efe0', '#ecdcc2'], band: 'snow',    accent: '#7a5a34', seal: '2026.12.25' },
  pillow:   { bg: ['#f1f0f8', '#dcdcf0'], band: 'stars',   accent: '#5a5a9a', seal: '2026.12.25' },
  book:     { bg: ['#f7efdf', '#e8d8b8'], band: 'stripe',  accent: '#6a4a2a', seal: '2026.12.25' },
  window:   { bg: ['#eef2fa', '#d4e0f2'], band: 'stars',   accent: '#3a5a8c', seal: '2026.12.25' },
  wrap:     { bg: ['#fbf0e8', '#f2d8d8'], band: 'plaid',   accent: '#c04a5a', seal: '2026.12.25' },
  mail:     { bg: ['#f4f1ea', '#e0e6ee'], band: 'snow',    accent: '#3f5f8a', seal: 'FROM 雪地' },
  campfire: { bg: ['#fbf0e0', '#f3d5b8'], band: 'plaid',   accent: '#c2562b', seal: '2026.12.25' },
  tag:      { bg: ['#fbf1e2', '#f2dcc0'], band: 'dots',    accent: '#b0382e', seal: '2026.12.25' },
  igloo:    { bg: ['#eef4fb', '#d2e2f4'], band: 'snow',    accent: '#3a6a9c', seal: '2026.12.25' },
};

// ---------------------------------------------------------------- bands
function band(g, x, y, w, h, kind, accent) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (kind === 'plaid') {
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x, y, w, h);
    g.strokeStyle = accent; g.globalAlpha = 0.35; g.lineWidth = 2;
    for (let i = x; i < x + w + h; i += 14) {
      g.beginPath(); g.moveTo(i, y); g.lineTo(i - h, y + h); g.stroke();
      g.beginPath(); g.moveTo(i - h, y); g.lineTo(i, y + h); g.stroke();
    }
    g.globalAlpha = 0.5;
    for (let i = x; i < x + w + 6; i += 28) { g.fillStyle = accent; g.fillRect(i, y, 6, h); }
  } else if (kind === 'stripe') {
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x, y, w, h);
    for (let i = x; i < x + w + h; i += 22) {
      g.fillStyle = accent; g.globalAlpha = 0.55;
      g.beginPath(); g.moveTo(i, y); g.lineTo(i + 9, y); g.lineTo(i + 9 - h, y + h); g.lineTo(i - h, y + h); g.closePath(); g.fill();
    }
  } else if (kind === 'dots') {
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x, y, w, h);
    g.fillStyle = accent; g.globalAlpha = 0.55;
    for (let j = 0; j < Math.ceil(h / 12); j++) for (let i = 0; i < Math.ceil(w / 14); i++) {
      g.beginPath(); g.arc(x + 7 + i * 14 + (j % 2) * 7, y + 6 + j * 12, 2.4, 0, 7); g.fill();
    }
  } else if (kind === 'stars') {
    g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(x, y, w, h);
    g.fillStyle = accent; g.globalAlpha = 0.7;
    for (let i = 0; i < w / 20; i++) {
      const sx = x + 10 + i * 20, sy = y + h / 2 + ((i % 3) - 1) * (h * 0.22);
      star(g, sx, sy, 5.2, 2.2, 5);
    }
  } else { // snow
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x, y, w, h);
    g.strokeStyle = accent; g.fillStyle = accent; g.globalAlpha = 0.6;
    for (let i = 0; i < w / 18; i++) {
      const sx = x + 9 + i * 18, sy = y + h / 2 + ((i % 2) * 2 - 1) * h * 0.16;
      g.lineWidth = 1.4;
      for (let k = 0; k < 3; k++) {
        const a = k * Math.PI / 3;
        g.beginPath(); g.moveTo(sx - Math.cos(a) * 4.5, sy - Math.sin(a) * 4.5); g.lineTo(sx + Math.cos(a) * 4.5, sy + Math.sin(a) * 4.5); g.stroke();
      }
    }
  }
  g.restore();
}

function star(g, cx, cy, R, r, n) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R;
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.closePath(); g.fill();
}
function heart(g, cx, cy, s) {
  g.beginPath();
  for (let t = 0; t <= Math.PI * 2 + 0.05; t += 0.12) {
    const x = 16 * Math.pow(Math.sin(t), 3), y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const px = cx + x * s, py = cy - y * s;
    if (t === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath(); g.fill();
}
function snowflake(g, cx, cy, R) {
  g.save(); g.translate(cx, cy); g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    g.rotate(Math.PI / 3);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R); g.stroke();
    g.beginPath(); g.moveTo(0, -R * 0.62); g.lineTo(R * 0.22, -R * 0.80); g.stroke();
    g.beginPath(); g.moveTo(0, -R * 0.62); g.lineTo(-R * 0.22, -R * 0.80); g.stroke();
  }
  g.restore();
}

// ---------------------------------------------------------------- motif icons (drawn in a 100x100 box centred at cx,cy)
function motif(g, key, cx, cy, S, accent) {
  g.save(); g.translate(cx, cy); g.scale(S / 100, S / 100);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const ink = '#4a3520';
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 4;
  switch (key) {
    case 'snow':
      g.strokeStyle = accent; g.lineWidth = 6; snowflake(g, 0, 0, 38);
      g.fillStyle = accent; g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); break;
    case 'fire':
      g.fillStyle = accent; g.beginPath(); g.moveTo(0, -40); g.bezierCurveTo(26, -10, 30, 18, 0, 38); g.bezierCurveTo(-30, 18, -26, -10, 0, -40); g.fill();
      g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(0, -8); g.bezierCurveTo(13, 8, 14, 22, 0, 32); g.bezierCurveTo(-14, 22, -13, 8, 0, -8); g.fill();
      g.fillStyle = '#d94a3a'; heart(g, 34, -26, 0.8); heart(g, -34, -18, 0.6); break;
    case 'coffee':
      g.fillStyle = '#fff'; g.strokeStyle = ink; g.lineWidth = 5;
      g.beginPath(); g.roundRect(-30, -14, 52, 42, 10); g.fill(); g.stroke();
      g.beginPath(); g.arc(26, 6, 12, -Math.PI / 2, Math.PI / 2); g.stroke();
      g.strokeStyle = accent; g.lineWidth = 4;
      for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * 12 - 4, -22); g.bezierCurveTo(i * 12 + 4, -30, i * 12 - 6, -36, i * 12 + 2, -44); g.stroke(); }
      g.fillStyle = '#c98a4a'; g.beginPath(); g.arc(38, 30, 10, 0, 7); g.fill(); break;
    case 'moon':
      g.fillStyle = '#f6d67a'; g.beginPath(); g.arc(0, 0, 34, 0, 7); g.fill();
      g.fillStyle = '#eef1f8'; g.beginPath(); g.arc(16, -8, 28, 0, 7); g.fill();
      g.fillStyle = accent; star(g, 28, 8, 7, 3, 5); star(g, -22, -22, 5, 2, 5); star(g, 34, -26, 4, 1.8, 5); break;
    case 'table':
      g.strokeStyle = ink; g.lineWidth = 5; g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(0, 8, 34, 20, 0, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(0, 4, 20, 11, 0, 0, 7); g.strokeStyle = accent; g.lineWidth = 3; g.stroke();
      g.strokeStyle = ink; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-40, -34); g.lineTo(-40, 30); g.moveTo(-46, -34); g.lineTo(-46, -12); g.moveTo(-34, -34); g.lineTo(-34, -12);
      g.moveTo(40, -34); g.lineTo(40, 30); g.beginPath(); g.ellipse(40, -22, 6, 12, 0, 0, 7); g.stroke(); break;
    case 'fridge':
      g.fillStyle = '#fff'; g.strokeStyle = ink; g.lineWidth = 5;
      g.beginPath(); g.roundRect(-24, -36, 48, 72, 6); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-24, -10); g.lineTo(24, -10); g.stroke();
      g.beginPath(); g.moveTo(-12, -28); g.lineTo(-12, -16); g.moveTo(-12, 0); g.lineTo(-12, 16); g.stroke();
      g.fillStyle = accent; heart(g, 30, 26, 0.7); g.fillStyle = '#7ab0d8'; g.fillRect(4, -30, 12, 16); break;
    case 'gift':
      g.fillStyle = accent; g.fillRect(-32, -8, 64, 44);
      g.fillStyle = '#f6d67a'; g.fillRect(-6, -8, 12, 44); g.fillRect(-32, 8, 64, 10);
      g.fillStyle = '#f6d67a'; g.beginPath(); g.ellipse(-14, -16, 13, 9, -0.4, 0, 7); g.fill(); g.beginPath(); g.ellipse(14, -16, 13, 9, 0.4, 0, 7); g.fill();
      g.fillStyle = '#fff'; star(g, 36, -30, 6, 2.5, 5); star(g, -38, -26, 4, 1.8, 5); break;
    case 'stairs':
      g.fillStyle = ink;
      for (let i = 0; i < 4; i++) g.fillRect(-40 + i * 20, 28 - i * 16, 20, 16 + i * 16);
      g.strokeStyle = accent; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-40, -34); g.lineTo(40, -34); g.stroke();
      g.fillStyle = '#f6d67a';
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-36 + i * 18, -24 + (i % 2) * 5, 5, 0, 7); g.fill(); } break;
    case 'pillow':
      g.fillStyle = '#fff'; g.strokeStyle = ink; g.lineWidth = 5;
      g.beginPath(); g.roundRect(-38, -20, 70, 42, 16); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-30, -10); g.quadraticCurveTo(0, -2, 22, -10); g.strokeStyle = accent; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#f6d67a'; g.beginPath(); g.arc(34, -26, 14, 0, 7); g.fill(); g.fillStyle = '#eef1f8'; g.beginPath(); g.arc(40, -30, 11, 0, 7); g.fill(); break;
    case 'book':
      g.fillStyle = accent; g.beginPath(); g.roundRect(-38, -22, 76, 44, 4); g.fill();
      g.fillStyle = '#fff8ea'; g.fillRect(-28, -16, 56, 32);
      g.strokeStyle = ink; g.lineWidth = 3;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-20, -8 + i * 8); g.lineTo(18, -8 + i * 8); g.stroke(); }
      g.strokeStyle = '#f6d67a'; g.lineWidth = 4; g.beginPath(); g.moveTo(26, -34); g.lineTo(40, -6); g.stroke();
      g.fillStyle = '#f6d67a'; g.beginPath(); g.moveTo(40, -6); g.lineTo(36, 0); g.lineTo(32, -6); g.fill(); break;
    case 'window':
      g.fillStyle = '#31426e'; g.beginPath(); g.arc(0, 0, 34, 0, 7); g.fill();
      g.strokeStyle = '#f6d67a'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 34, 0, 7); g.stroke();
      g.fillStyle = '#fff'; star(g, -8, -6, 8, 3, 5); g.fillStyle = '#ffe9b0';
      for (let i = 0; i < 6; i++) { const a = i / 6 * 7 + 0.3; g.beginPath(); g.arc(Math.cos(a) * 26, Math.sin(a) * 26, 2.6, 0, 7); g.fill(); }
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(14, -26); g.lineTo(-2, -4); g.stroke(); break;
    case 'wrap':
      g.fillStyle = accent; g.beginPath(); g.roundRect(-38, -14, 52, 28, 12); g.fill();
      g.fillStyle = '#fff8ea'; g.beginPath(); g.roundRect(-14, -8, 20, 16, 8); g.fill();
      g.strokeStyle = ink; g.lineWidth = 4;
      g.beginPath(); g.moveTo(18, 18); g.lineTo(42, -8); g.moveTo(18, -8); g.lineTo(42, 18); g.stroke();
      g.beginPath(); g.arc(12, 22, 6, 0, 7); g.stroke(); g.beginPath(); g.arc(12, -12, 6, 0, 7); g.stroke();
      g.fillStyle = '#f6d67a'; g.beginPath(); g.ellipse(34, 30, 11, 7, 0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(20, 32, 11, 7, -0.5, 0, 7); g.fill(); break;
    case 'mail':
      g.fillStyle = accent; g.beginPath(); g.roundRect(-30, -14, 60, 38, 6); g.fill();
      g.fillStyle = '#fff8ea'; g.beginPath(); g.roundRect(-26, -32, 26, 22, 3); g.fill();
      g.strokeStyle = '#fff8ea'; g.lineWidth = 3; g.beginPath(); g.moveTo(-26, -18); g.lineTo(-13, -26); g.lineTo(0, -18); g.stroke();
      g.fillStyle = '#f6d67a'; g.fillRect(-38, -4, 8, 28); g.fillRect(-38, -4, 22, 7);
      g.fillStyle = '#fff'; heart(g, 18, 4, 0.8); break;
    case 'campfire':
      g.strokeStyle = '#7a4a22'; g.lineWidth = 7;
      g.beginPath(); g.moveTo(-30, 26); g.lineTo(30, 10); g.moveTo(-30, 10); g.lineTo(30, 26); g.stroke();
      g.fillStyle = accent; g.beginPath(); g.moveTo(0, -40); g.bezierCurveTo(22, -12, 24, 8, 0, 20); g.bezierCurveTo(-24, 8, -22, -12, 0, -40); g.fill();
      g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(0, -14); g.bezierCurveTo(11, 0, 12, 10, 0, 16); g.bezierCurveTo(-12, 10, -11, 0, 0, -14); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(34, -20); g.lineTo(34, 34); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(27, -28, 14, 14, 4); g.fill(); break;
    case 'tag':
      g.fillStyle = '#fff8ea'; g.strokeStyle = accent; g.lineWidth = 5;
      g.beginPath(); g.moveTo(-34, -22); g.lineTo(14, -22); g.lineTo(36, 0); g.lineTo(14, 22); g.lineTo(-34, 22); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = accent; g.beginPath(); g.arc(-22, 0, 4, 0, 7); g.fill();
      g.fillStyle = '#f6d67a'; g.beginPath(); g.arc(22, -34, 8, 0, 7); g.fill(); g.fillRect(20, -30, 4, 8);
      g.strokeStyle = accent; g.lineWidth = 3; g.beginPath(); g.moveTo(-10, -6); g.lineTo(12, -6); g.moveTo(-10, 6); g.lineTo(6, 6); g.stroke(); break;
    case 'igloo':
      g.fillStyle = '#fff'; g.strokeStyle = accent; g.lineWidth = 4;
      g.beginPath(); g.arc(0, 24, 44, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.arc(0, 24, 16, Math.PI, 0); g.fillStyle = accent; g.fill();
      g.lineWidth = 2.5;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * 16, 24); g.lineTo(i * 16, 24 - Math.sqrt(Math.max(0, 44 * 44 - i * i * 256))); g.stroke(); }
      g.beginPath(); g.moveTo(-38, 6); g.lineTo(38, 6); g.stroke();
      g.fillStyle = '#f6d67a'; star(g, -28, -34, 6, 2.5, 5); star(g, 24, -38, 5, 2, 5); break;
  }
  g.restore();
}

function stamp(g, key, x, y, s, accent) {
  // perforated postage stamp
  g.save();
  g.fillStyle = '#fffdf6'; g.strokeStyle = 'rgba(90,60,30,.35)'; g.lineWidth = 1.5;
  g.beginPath(); g.roundRect(x, y, s, s * 1.12, 4); g.fill(); g.stroke();
  g.fillStyle = accent; g.globalAlpha = 0.16; g.fillRect(x + 5, y + 5, s - 10, s * 1.12 - 10); g.globalAlpha = 1;
  motif(g, key, x + s / 2, y + s * 0.52, s * 0.62, accent);
  g.restore();
}
function postmark(g, cx, cy, R, text, accent) {
  g.save();
  g.strokeStyle = accent; g.globalAlpha = 0.55; g.lineWidth = 2.5;
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.beginPath(); g.arc(cx, cy, R * 0.78, 0, 7); g.stroke();
  g.fillStyle = accent; g.font = `700 ${Math.round(R * 0.3)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, cx, cy + 1);
  g.globalAlpha = 0.4; g.lineWidth = 2;
  for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(cx - R * 2.2, cy - 8 + i * 8); g.lineTo(cx - R * 1.15, cy - 8 + i * 8); g.stroke(); }
  g.restore();
}

// ---------------------------------------------------------------- 3D envelope texture (512 x 352)
const _cache = {};
export function envelopeDataURL(key) {
  if (_cache['env_' + key]) return _cache['env_' + key];
  const st = STYLES[key] || STYLES.snow, W = 512, H = 352;
  const c = C(W, H), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, st.bg[0]); gr.addColorStop(1, st.bg[1]);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // paper border
  g.strokeStyle = 'rgba(120,90,50,.35)'; g.lineWidth = 3; g.strokeRect(10, 10, W - 20, H - 20);
  band(g, 14, 14, W - 28, 26, st.band, st.accent);
  band(g, 14, H - 40, W - 28, 26, st.band, st.accent);
  // flap fold lines
  g.strokeStyle = 'rgba(110,80,45,.42)'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(12, 14); g.lineTo(W / 2, H * 0.56); g.lineTo(W - 12, 14); g.stroke();
  g.beginPath(); g.moveTo(12, H - 12); g.lineTo(W * 0.30, H * 0.50); g.moveTo(W - 12, H - 12); g.lineTo(W * 0.70, H * 0.50); g.stroke();
  // wax seal 「肥」
  const sx = W / 2, sy = H * 0.56, sr = 40;
  g.save();
  const rg = g.createRadialGradient(sx - 10, sy - 12, 4, sx, sy, sr);
  rg.addColorStop(0, '#d24a3c'); rg.addColorStop(0.7, '#a52a22'); rg.addColorStop(1, '#7c1a15');
  g.fillStyle = rg; g.beginPath();
  for (let i = 0; i <= 22; i++) { const a = i / 22 * Math.PI * 2, rr = sr + (i % 2 ? 3 : -2) + Math.sin(i * 2.3) * 1.5; const px = sx + Math.cos(a) * rr, py = sy + Math.sin(a) * rr; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,220,190,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, sr - 8, 0, 7); g.stroke();
  g.fillStyle = '#ffe6c8'; g.font = '700 44px "Songti SC","STSong",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('肥', sx, sy + 2);
  g.restore();
  // stamp + postmark
  stamp(g, key, W - 108, 56, 62, st.accent);
  postmark(g, W - 150, 122, 34, st.seal, st.accent);
  // address lines
  g.fillStyle = 'rgba(70,48,26,.85)'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = '700 30px "Songti SC","STSong",serif';
  g.fillText('TO  肥肥', 44, H - 74);
  g.font = '600 22px Georgia, "Snell Roundhand", cursive';
  g.fillStyle = st.accent; g.fillText('from  zsc', 44, H - 44);
  g.strokeStyle = 'rgba(90,60,30,.35)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(44, H - 84); g.lineTo(270, H - 84); g.stroke();
  motif(g, key, 92, 150, 104, st.accent);
  const url = c.toDataURL('image/jpeg', 0.9);
  _cache['env_' + key] = url; return url;
}

// ---------------------------------------------------------------- letter card header strip (640 x 128)
export function letterHeaderDataURL(key) {
  if (_cache['hdr_' + key]) return _cache['hdr_' + key];
  const st = STYLES[key] || STYLES.snow, W = 640, H = 128;
  const c = C(W, H), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, st.bg[0]); gr.addColorStop(1, st.bg[1]);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  band(g, 0, 0, W, 22, st.band, st.accent);
  band(g, 0, H - 22, W, 22, st.band, st.accent);
  motif(g, key, 86, H / 2, 84, st.accent);
  g.fillStyle = 'rgba(70,48,26,.28)';
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(176 + i * 22, H / 2, 2.6, 0, 7); g.fill(); }
  g.fillStyle = st.accent; g.font = '700 19px Georgia, serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.globalAlpha = 0.78; g.fillText('A LETTER FOR FEIFEI', 296, H / 2 - 9);
  g.font = '600 16px "Snell Roundhand","Brush Script MT",cursive'; g.fillText('from zsc, with love', 298, H / 2 + 15);
  g.globalAlpha = 1;
  stamp(g, key, W - 68, 32, 46, st.accent);
  const url = c.toDataURL('image/jpeg', 0.9);
  _cache['hdr_' + key] = url; return url;
}

// ---------------------------------------------------------------- wishing tag texture
export function wishTagDataURL(text) {
  const W = 256, H = 160;
  const c = C(W, H), g = c.getContext('2d');
  g.fillStyle = '#f6e3c0'; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 14); g.fill();
  g.strokeStyle = '#a52a22'; g.lineWidth = 6; g.beginPath(); g.roundRect(8, 8, W - 16, H - 16, 11); g.stroke();
  g.fillStyle = '#7c1a15'; g.beginPath(); g.arc(26, 26, 8, 0, 7); g.fill();
  g.fillStyle = '#3b2b18'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const t = (text || '').slice(0, 22);
  g.font = '600 24px "Songti SC","STSong",serif';
  // wrap 2 lines
  const mid = Math.ceil(t.length / 2);
  g.fillText(t.slice(0, mid), W / 2, H / 2 - 14);
  g.fillText(t.slice(mid), W / 2, H / 2 + 18);
  return c.toDataURL('image/png');
}

export const PATTERN_KEYS = Object.keys(STYLES);
