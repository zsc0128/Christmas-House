// 雪夜暖屋 2.0 · 给肥肥的圣诞小屋 · 主程序
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Fireworks, BUILTIN_TEXTS, C as FC } from './fireworks.js?v=20261221-6';
import { AudioEngine } from './audio.js?v=20261221-6';
import { createRoam } from './roam.js?v=20261221-6';
import { createOutdoor } from './outdoor.js?v=20261221-6';
import { envelopeDataURL, letterHeaderDataURL, wishTagDataURL } from './patterns.js?v=20261221-6';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const v3 = (bx, by, bz) => new THREE.Vector3(bx, bz, -by); // Blender (Z-up) -> Three (Y-up)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');
const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${pad2(s % 60)}`; };

const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900);
const STORE = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('winterhouse.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('winterhouse.' + k, JSON.stringify(v)); } catch {} },
};

// ---------------------------------------------------------------- state
const S = {
  cfg: null, notes: { sign: 'zsc', notes: [] }, playlist: { tracks: [] }, photos: { total: 20, slots: [] },
  discovered: new Set(STORE.get('photos', [])),
  readNotes: new Set(STORE.get('notes', [])),
  openedGifts: new Set(STORE.get('gifts', [])),
  bells: new Set(STORE.get('bells', [])),
  wishTags: STORE.get('wishTags', []),
  postcards: STORE.get('postcards', []),
  room: 'exterior', entered: false, introDone: false, finale: false,
  fireBoost: 0, lampOn: true, sleepy: false, cocoa: false, treeLit: !!STORE.get('treeLit', false),
  starNamed: false, warm: false, scope: false, snowballs: 0,
  currentPhoto: 0,
  lyricIdx: 0, lyricT: 0,
  fwBusy: false, fwLoop: false, fwPrevRoom: null, fwPendingTimer: null, fwRunId: 0, bellFlash: 0,
  photoObjs: {}, noteObjs: {}, giftObjs: {}, bellObjs: {}, interact: {}, snowTargets: [],
  dog: null, cat: null, dogIdx: 0, catIdx: 0, snowmanIdx: 0,
  tweens: [], wishTagMeshes: [], starGlows: [], fwCapT: null, lyricEl: null,
};
let roam = null, outdoor = null, audio = null, fireworks = null;

// ---------------------------------------------------------------- three base
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060b1a);
scene.fog = new THREE.FogExp2(0x0a1329, 0.0075);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.05, 600);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.28;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), isMobile ? 0.34 : 0.44, 0.6, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.rotateSpeed = 0.42;
controls.zoomSpeed = 0.5;
controls.minPolarAngle = 0.35;
controls.maxPolarAngle = Math.PI * 0.56;

// ---------------------------------------------------------------- sky + stars
{
  const skyGeo = new THREE.SphereGeometry(260, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x040817) }, mid: { value: new THREE.Color(0x0e1c3d) }, bot: { value: new THREE.Color(0x1b2f58) } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
      void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 c = mix(bot, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.18, 0.75, h)); gl_FragColor = vec4(c, 1.0); }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  const N = 1100;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.92 + 0.04);
    const r = 220;
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = r * Math.cos(ph); pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    const b = 0.55 + Math.random() * 0.45;
    col[i * 3] = b; col[i * 3 + 1] = b * (0.9 + Math.random() * 0.1); col[i * 3 + 2] = 1;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, fog: false, depthWrite: false })));
}

// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0x3a5288, 0x0a0f1c, 0.6);
scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0x9db8ff, 1.55);
moonLight.position.set(-14, 24, 15);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
moonLight.shadow.camera.left = -19; moonLight.shadow.camera.right = 19; moonLight.shadow.camera.top = 19; moonLight.shadow.camera.bottom = -19;
moonLight.shadow.camera.near = 1; moonLight.shadow.camera.far = 70;
moonLight.shadow.bias = -0.0006; moonLight.shadow.normalBias = 0.035;
scene.add(moonLight);

// 灯光表：Blender 位置 -> Three
const LIGHTS = {
  porch:   { p: v3(0, -5.85, 2.85),  c: 0xffa860, i: 6, d: 13 },
  living:  { p: v3(-3.2, 0.6, 2.55), c: 0xffc79a, i: 6.5, d: 9 },
  fire:    { p: v3(-6.05, 0.55, 1.05), c: 0xff7a33, i: 5.5, d: 7 },
  dining:  { p: v3(4.9, 0.8, 2.55),  c: 0xffc79a, i: 6.5, d: 9 },
  kitchen: { p: v3(5.2, 3.2, 2.4),   c: 0xffc79a, i: 3.4, d: 7 },
  hall:    { p: v3(1.2, -3.0, 2.6),  c: 0xffc79a, i: 3.4, d: 7 },
  bedroom: { p: v3(-4.4, -0.8, 5.35), c: 0xffc79a, i: 6.0, d: 9 },
  study:   { p: v3(4.4, 0.6, 5.35),  c: 0xffc79a, i: 4.2, d: 8 },
  attic:   { p: v3(0.0, -2.0, 7.0),  c: 0xffc08a, i: 2.3, d: 8 },
  gable:   { p: v3(0.0, -3.4, 7.3),  c: 0xffc890, i: 1.4, d: 6 },
  atticR:  { p: v3(3.6, -0.45, 8.15), c: 0xffc08a, i: 1.7, d: 6.5 },
  atticL:  { p: v3(-3.6, -0.45, 8.15), c: 0xffc08a, i: 1.5, d: 6.5 },
};
const lights = {};
for (const [k, L] of Object.entries(LIGHTS)) {
  const pl = new THREE.PointLight(L.c, L.i, L.d, 2);
  pl.position.copy(L.p);
  scene.add(pl);
  lights[k] = pl;
}
const lampLight = new THREE.PointLight(0xffc27a, 0, 5, 2);
scene.add(lampLight);

// 发光小精灵（径向渐变）
function glowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,190,110,.55)') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, mid); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const GLOW_WARM = glowTexture();
const sceneGlows = [];
function addGlow(pos, color = 0xffb060, size = 1.6, opacity = 0.55, parent = scene) {
  const m = new THREE.SpriteMaterial({ map: GLOW_WARM, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m); s.position.copy(pos); s.scale.setScalar(size); s.userData.base = opacity; sceneGlows.push(s); parent.add(s); return s;
}
addGlow(v3(0, -5.6, 2.85), 0xffb060, 2.6, 0.6);       // 门廊灯笼
addGlow(v3(-6.34, 0.5, 1.15), 0xff7a33, 2.0, 0.5);    // 壁炉

// ---------------------------------------------------------------- snow
let snow, snowVel;
{
  const N = isMobile ? 1100 : 2200;
  const pos = new Float32Array(N * 3); snowVel = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 64; pos[i * 3 + 1] = Math.random() * 28; pos[i * 3 + 2] = (Math.random() - 0.5) * 64;
    snowVel[i * 2] = 0.7 + Math.random() * 1.1; snowVel[i * 2 + 1] = Math.random() * Math.PI * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d'); const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: tex }, uScale: { value: window.innerHeight * 0.5 } },
    vertexShader: `uniform float uScale; varying float vFade;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
        vFade = smoothstep(1.2, 4.0, d) * (1.0 - smoothstep(40.0, 62.0, d));
        gl_PointSize = 0.062 * uScale / max(0.1, d); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; varying float vFade;
      void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), t.a * 0.85 * vFade); }`,
  });
  snow = new THREE.Points(g, mat); snow.frustumCulled = false; scene.add(snow);
  window.addEventListener('resize', () => { mat.uniforms.uScale.value = window.innerHeight * 0.5; });
}

// ---------------------------------------------------------------- fireworks + audio
fireworks = new Fireworks(scene, isMobile ? 7500 : 12000, camera);
audio = new AudioEngine();

// ---------------------------------------------------------------- cameras / rooms
const ROOMS = {
  exterior:  { pos: v3(-11.8, -16.8, 3.9), target: v3(0, -0.4, 4.9), hfov: 64, min: 13, max: 42, label: '屋外' },
  frontyard: { pos: v3(10.8, -15.2, 3.8), target: v3(-0.6, -6.0, 1.4), hfov: 70, min: 4, max: 30, label: '前院' },
  living:    { pos: v3(-0.3, -3.7, 2.75), target: v3(-4.8, 0.4, 1.0), hfov: 88, min: 0.5, max: 4.4, label: '客厅' },
  dining:    { pos: v3(3.45, -3.45, 2.0), target: v3(5.25, 1.3, 1.45), hfov: 84, min: 0.5, max: 3.8, label: '餐厅厨房' },
  bedroom:   { pos: v3(-1.0, -3.0, 4.95), target: v3(-4.9, 0.2, 4.3), hfov: 86, min: 0.5, max: 3.8, label: '卧室' },
  study:     { pos: v3(4.5, -3.5, 4.95), target: v3(6.2, 0.9, 4.15), hfov: 84, min: 0.5, max: 3.4, label: '书房' },
  attic:     { pos: v3(0.0, -3.1, 7.0), target: v3(0.0, 1.1, 6.85), hfov: 84, min: 0.4, max: 3.4, label: '阁楼' },
  backyard:  { pos: v3(2.5, 19.5, 4.4), target: v3(-1.5, 8.6, 1.3), hfov: 76, min: 4, max: 30, label: '后院' },
  fireworks: { pos: v3(0, -19.5, 6.4), target: v3(0, -4.6, 11.3), hfov: 78, min: 14, max: 42, label: '烟花' },
};
function vfovFor(hfov) {
  const h = THREE.MathUtils.degToRad(hfov);
  const v = 2 * Math.atan(Math.tan(h / 2) / camera.aspect);
  return clamp(THREE.MathUtils.radToDeg(v), 32, camera.aspect < 0.8 ? 90 : 78);
}
let tween = null;
function setRoom(id, dur = 1.6, instant = false) {
  if (roam && roam.active) return;
  const R = ROOMS[id]; if (!R) return;
  S.room = id;
  controls.minDistance = R.min; controls.maxDistance = R.max;
  const endPos = R.pos.clone(), endTarget = R.target.clone();
  if (instant) {
    camera.position.copy(endPos); camera.fov = vfovFor(R.hfov); camera.updateProjectionMatrix();
    controls.target.copy(endTarget); controls.update(); tween = null;
  } else {
    const fromPos = camera.position.clone(), fromT = controls.target.clone(), fromFov = camera.fov;
    const toFov = vfovFor(R.hfov);
    tween = { t: 0, dur, fromPos, endPos, fromT, endTarget, fromFov, toFov, lift: id === 'exterior' || id === 'fireworks' || id === 'frontyard' || id === 'backyard' ? 0.8 : 0 };
    controls.enabled = false;
  }
  document.querySelectorAll('#rooms button').forEach((b) => b.classList.toggle('active', b.dataset.room === id));
}
function updateTween(dt) {
  if (!tween) return;
  tween.t = Math.min(1, tween.t + dt / tween.dur);
  const k = ease(tween.t);
  camera.position.lerpVectors(tween.fromPos, tween.endPos, k);
  camera.position.y += Math.sin(k * Math.PI) * tween.lift;
  controls.target.lerpVectors(tween.fromT, tween.endTarget, k);
  camera.fov = lerp(tween.fromFov, tween.toFov, k);
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  if (tween.t >= 1) { controls.enabled = true; tween = null; controls.update(); }
}

// ---------------------------------------------------------------- front door + roam glue
let doorPivotL = null, doorPivotR = null, doorAngle = 0;
function setupDoor(root) {
  const hingeL = new THREE.Group(), hingeR = new THREE.Group();
  hingeL.position.set(-0.80, 0, 4.98); hingeR.position.set(0.80, 0, 4.98);
  scene.add(hingeL); scene.add(hingeR);
  scene.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => { if (/^FrontDoor_(leaf|panel|handle)/.test(o.name)) parts.push(o); });
  for (const o of parts) {
    const right = /^FrontDoor_(leaf|panel|handle)1/.test(o.name);
    (right ? hingeR : hingeL).attach(o);
  }
  doorPivotL = hingeL; doorPivotR = hingeR;
}
function updateDoor(dt) {
  if (!doorPivotL) return;
  if (!(roam && roam.active)) doorAngle = lerp(doorAngle, 0, 1 - Math.exp(-dt * 5));
  doorPivotR.rotation.y = doorAngle;
  doorPivotL.rotation.y = -doorAngle;
}
function nearestRoom(pos) {
  if (pos.z > 5.2 || Math.abs(pos.x) > 7.4 || pos.z < -4.3) {
    if (pos.z < -5.0) return 'backyard';
    if (pos.z > 9.6) return 'frontyard';
    return 'exterior';
  }
  if (pos.y > 6.0) return 'attic';
  if (pos.y > 3.2) return pos.x < -0.4 ? 'bedroom' : 'study';
  return pos.x < 2.8 ? 'living' : 'dining';
}

// ---------------------------------------------------------------- helpers: textures
function makePlaceholderTexture(idx, text = null, sub = '我们的瞬间') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 512, 384);
  gr.addColorStop(0, '#f6e7c8'); gr.addColorStop(0.55, '#e7c79a'); gr.addColorStop(1, '#c9955f');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 384);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 10; g.strokeRect(18, 18, 476, 348);
  g.fillStyle = 'rgba(90,55,25,.82)';
  g.font = '600 150px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text ?? pad2(idx), 256, 168);
  g.font = '500 26px "Songti SC", serif'; g.fillStyle = 'rgba(90,55,25,.7)';
  g.fillText(sub, 256, 290);
  g.fillStyle = 'rgba(160,50,45,.75)';
  g.beginPath(); const hx = 256, hy = 328, s = 1.15;
  for (let t = 0; t <= Math.PI * 2; t += 0.05) {
    const x = 16 * Math.pow(Math.sin(t), 3), y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    if (t === 0) g.moveTo(hx + x * s, hy - y * s); else g.lineTo(hx + x * s, hy - y * s);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function coverTexture(tex, planeAspect) {
  const img = tex.image; if (!img) return;
  const ia = (img.width || 1) / (img.height || 1);
  if (ia > planeAspect) { const r = planeAspect / ia; tex.repeat.set(r, 1); tex.offset.set((1 - r) / 2, 0); }
  else { const r = ia / planeAspect; tex.repeat.set(1, r); tex.offset.set(0, (1 - r) / 2); }
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
}
function textSprite(text, opts = {}) {
  const fs = opts.fs || 64, padX = 26, padY = 16;
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `700 ${fs}px "Songti SC","STSong","Noto Serif SC",serif`;
  const w = Math.ceil(g.measureText(text).width) + padX * 2;
  c.width = w; c.height = fs + padY * 2;
  const g2 = c.getContext('2d');
  g2.font = `700 ${fs}px "Songti SC","STSong","Noto Serif SC",serif`;
  g2.textAlign = 'center'; g2.textBaseline = 'middle';
  g2.shadowColor = 'rgba(0,0,0,.85)'; g2.shadowBlur = 12; g2.shadowOffsetY = 3;
  g2.lineWidth = 8; g2.strokeStyle = 'rgba(20,14,8,.85)'; g2.strokeText(text, w / 2, c.height / 2 + 2);
  g2.fillStyle = opts.color || '#ffe9c2'; g2.fillText(text, w / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sp = new THREE.Sprite(mat);
  const scale = opts.scale || 0.0034;
  sp.scale.set(w * scale, c.height * scale, 1);
  return sp;
}

// ---------------------------------------------------------------- interactive registry
const hitList = [];
function registerHit(mesh, data) {
  mesh.userData.act = data;
  if (!hitList.includes(mesh)) hitList.push(mesh);
  return mesh;
}
const HIT_MAT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false });
function invisibleHit(geo, pos, data, parent = scene) {
  const m = new THREE.Mesh(geo, HIT_MAT);
  m.position.copy(pos); m.renderOrder = -5;
  registerHit(m, data);
  parent.add(m);
  return m;
}
const WOOD = new THREE.MeshStandardMaterial({ color: 0x3a2213, roughness: 0.62, metalness: 0.0 });
const CREAM = new THREE.MeshStandardMaterial({ color: 0xd9c7a4, roughness: 0.8 });

// ---------------------------------------------------------------- build from anchors
function buildAnchors() {
  const anchors = [];
  scene.traverse((o) => { if (o.userData && o.userData.kind) anchors.push(o); });
  scene.updateMatrixWorld(true);
  const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3();
  const slotByIdx = {};
  for (const s of S.photos.slots) slotByIdx[s.idx] = s;
  const texLoader = new THREE.TextureLoader();

  for (const a of anchors) {
    a.getWorldPosition(wp); a.getWorldQuaternion(wq); a.getWorldScale(ws);
    const kind = a.userData.kind;
    const g = new THREE.Group();
    g.position.copy(wp); g.quaternion.copy(wq);
    scene.add(g);

    if (kind === 'photo' || kind === 'photo_empty') {
      const w = a.userData.photo_w || 0.6, h = a.userData.photo_h || 0.45;
      const isNum = kind === 'photo';
      const idx = isNum ? parseInt(a.name.split('_')[1], 10) : 0;
      const slot = isNum ? (slotByIdx[idx] || null) : null;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), isNum ? WOOD : CREAM);
      frame.position.z = -0.01; g.add(frame);
      const mat = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.054), CREAM);
      mat.position.z = -0.006; g.add(mat);
      const planeMat = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.0, emissive: 0xffb060, emissiveIntensity: 0.16 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), planeMat);
      plane.position.z = 0.026; g.add(plane);
      const hit = invisibleHit(new THREE.PlaneGeometry(w + 0.16, h + 0.16), new THREE.Vector3(0, 0, 0.03), null, g);
      if (isNum) {
        planeMat.map = makePlaceholderTexture(idx);
        planeMat.color.set(0xffffff); planeMat.needsUpdate = true;
        const act = { type: 'photo', idx, blank: !!(slot && slot.blank) };
        registerHit(hit, act);
        plane.userData.act = act; hitList.push(plane);
        S.photoObjs[idx] = { planeMat, plane, anchor: g, w, h, src: null, slot, hit };
      } else {
        const t = makePlaceholderTexture(0, '＋', '点我 · 留给你');
        planeMat.map = t; planeMat.emissiveIntensity = 0.3; planeMat.needsUpdate = true;
        registerHit(hit, { type: 'empty', slot: a.name });
        plane.userData.act = { type: 'empty', slot: a.name }; hitList.push(plane);
        S.photoObjs[a.name] = { planeMat, plane, anchor: g, w, h, src: null };
      }
    } else if (kind === 'note') {
      const n = (S.notes.notes || []).find((x) => x.id === a.name) || { pattern: 'snow', title: '一封信' };
      const noteMat = new THREE.MeshStandardMaterial({
        roughness: 0.8, metalness: 0, emissive: 0xffb060, emissiveIntensity: S.readNotes.has(a.name) ? 0.05 : 0.2, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.18), noteMat);
      mesh.position.z = 0.012; g.add(mesh);
      texLoader.load(envelopeDataURL(n.pattern), (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; noteMat.map = t; noteMat.needsUpdate = true; });
      const act = { type: 'note', id: a.name };
      const hit = invisibleHit(new THREE.PlaneGeometry(0.4, 0.3), new THREE.Vector3(0, 0, 0.03), act, g);
      mesh.userData.act = act; hitList.push(mesh);
      S.noteObjs[a.name] = { mesh, mat: noteMat, anchor: g, phase: Math.random() * 6.28, hit };
    } else if (kind === 'record_player') {
      a.traverse((c) => { if (c.isMesh) { c.userData.act = { type: 'music' }; hitList.push(c); } });
      invisibleHit(new THREE.BoxGeometry(0.7, 0.75, 0.7), new THREE.Vector3(0, 0.05, 0), { type: 'music' }, g);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: 0xffb060, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      gl.scale.setScalar(1.1); gl.position.set(0, 0.12, 0); g.add(gl);
      S.rpGlow = gl;
    } else if (kind === 'firework_button') {
      a.traverse((c) => { if (c.isMesh) { c.userData.act = { type: 'fireworks' }; hitList.push(c); } });
      invisibleHit(new THREE.SphereGeometry(0.26, 12, 10), new THREE.Vector3(0, 0, 0.05), { type: 'fireworks' }, g);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: 0xff4a3a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      gl.scale.setScalar(0.85); gl.position.set(0, 0, 0.06); g.add(gl);
      S.fbGlow = gl;
    } else if (kind === 'fireplace') {
      invisibleHit(new THREE.BoxGeometry(1.0, 1.0, 1.1), new THREE.Vector3(0, 0.05, 0.1), { type: 'fireplace' }, g);
    } else if (kind === 'snowman') {
      invisibleHit(new THREE.SphereGeometry(1.5, 12, 10), new THREE.Vector3(0, 0.3, 0), { type: 'snowman' }, g);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: 0xbfe0ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      gl.scale.setScalar(1.8); gl.position.set(0, 1.4, 0.3); g.add(gl);
      S.snowmanGlow = gl;
      S.snowTargets.push({ id: 'Snowman', pos: wp.clone().add(new THREE.Vector3(0, 1.05, 0)), r: 0.95 });
    } else if (kind === 'tree_star') {
      const starMat = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffc060, emissiveIntensity: 2.4, roughness: 0.25, metalness: 0.6 });
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), starMat);
      star.position.set(0, 0.08, 0); g.add(star);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: 0xffd27a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      gl.scale.setScalar(1.1); gl.position.set(0, 0.08, 0); g.add(gl);
      invisibleHit(new THREE.SphereGeometry(0.34, 12, 10), new THREE.Vector3(0, 0.05, 0), { type: 'treestar' }, g);
      S.star = star; S.starMat = starMat; S.starGlow = gl; S.starBoost = 0;
    } else if (kind === 'bed_lamp') {
      invisibleHit(new THREE.SphereGeometry(0.42, 12, 10), new THREE.Vector3(0, 0, 0), { type: 'bedlamp' }, g);
      lampLight.position.copy(wp).add(new THREE.Vector3(0, 0.05, 0));
      lampLight.intensity = 1.7;
      S.bedLampGlow = addGlow(wp.clone().add(new THREE.Vector3(0, 0.02, 0)), 0xffc27a, 1.3, 0.55);
    } else if (kind === 'round_window') {
      const m = invisibleHit(new THREE.SphereGeometry(1.0, 12, 10), new THREE.Vector3(0, 0, 0), { type: 'roundwindow' }, g);
      m.material = HIT_MAT.clone(); m.material.side = THREE.DoubleSide;   // 站得很近、相机在球内时也能命中
    }
  }
}

// 阁楼内：给三处十字山墙屋面加木质内衬，遮住伸入阁楼的屋面底面（只影响室内观感）
function addAtticSoffits() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x40281a, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide });
  const gables = [
    { rx: 5.6, ry: 8.45, ex: 4.0, ey: 6.05, z0: -0.8, z1: 4.05 },
    { rx: 5.6, ry: 8.45, ex: 7.0, ey: 6.35, z0: -0.8, z1: 4.05 },
    { rx: -5.6, ry: 8.45, ex: -4.0, ey: 6.05, z0: -0.8, z1: 4.05 },
    { rx: -5.6, ry: 8.45, ex: -7.0, ey: 6.35, z0: -0.8, z1: 4.05 },
  ];
  for (const g of gables) {
    const dy = 0.26;
    const v = [
      g.rx, g.ry - dy, g.z0, g.rx, g.ry - dy, g.z1, g.ex, g.ey - dy, g.z1,
      g.rx, g.ry - dy, g.z0, g.ex, g.ey - dy, g.z1, g.ex, g.ey - dy, g.z0,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    scene.add(m);
  }
}

// ---------------------------------------------------------------- glb loading
async function loadModels() {
  const loader = new GLTFLoader();
  const bar = $('loadBar'), sub = $('loadSub');
  bar.style.width = '18%';
  const [ext, int] = await Promise.all([
    loader.loadAsync('./assets/exterior.glb?v=20261221-6'),
    loader.loadAsync('./assets/interior.glb?v=20261221-6'),
  ]);
  bar.style.width = '68%'; sub.textContent = 'WARM LIGHTS · BAKING SHADOWS';
  scene.add(ext.scene); scene.add(int.scene);
  setupDoor(ext.scene);

  const flameMeshes = [];
  for (const root of [ext.scene, int.scene]) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      o.receiveShadow = true;
      o.castShadow = root === ext.scene && !/Snow|Glass/.test(m?.name || '');
      if (m) {
        m.envMapIntensity = 0.5;
        if (m.name === 'Window_Glass_Warm') { m.emissiveIntensity = 1.35; m.roughness = 0.2; }
        if (m.name === 'Fire_Emission') { m.emissiveIntensity = 3.6; m.toneMapped = true; }
        if (m.name === 'Lantern_Glow') { m.emissiveIntensity = 1.7; }
        if (/^OutTreeGlow_/.test(m.name || '')) { m.emissiveIntensity = 0.12; m.toneMapped = true; }
      }
      if (o.name.startsWith('Fire_Flame')) flameMeshes.push(o);
    });
  }
  S.flames = flameMeshes;
  addAtticSoffits();
  S.rpPlatter = int.scene.getObjectByName('RP_Platter');
  S.arm = int.scene.getObjectByName('RP_Arm');
  S.armHome = S.arm ? S.arm.rotation.clone() : null;
  return { ext, int };
}

// ---------------------------------------------------------------- fire sparks (fireplace / star)
const sparks = { max: 220, cursor: 0 };
{
  sparks.pos = new Float32Array(sparks.max * 3); sparks.vel = new Float32Array(sparks.max * 3);
  sparks.life = new Float32Array(sparks.max); sparks.maxLife = new Float32Array(sparks.max);
  sparks.col = new Float32Array(sparks.max * 3); sparks.alpha = new Float32Array(sparks.max); sparks.size = new Float32Array(sparks.max);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(sparks.pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(sparks.col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('alpha', new THREE.BufferAttribute(sparks.alpha, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(sparks.size, 1).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vColor; varying float vAlpha;
      void main(){ vColor=color; vAlpha=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(300.0/max(0.1,-mv.z)); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vColor; varying float vAlpha;
      void main(){ float d=length(gl_PointCoord-0.5); float a=pow(smoothstep(0.5,0.0,d),2.0); gl_FragColor=vec4(vColor*(1.0+a),a*vAlpha); }`,
  });
  sparks.points = new THREE.Points(g, m); sparks.points.frustumCulled = false; scene.add(sparks.points);
}
function emitSpark(x, y, z, vx, vy, vz, r, g, b, life, size) {
  const i = sparks.cursor; sparks.cursor = (sparks.cursor + 1) % sparks.max;
  sparks.pos[i * 3] = x; sparks.pos[i * 3 + 1] = y; sparks.pos[i * 3 + 2] = z;
  sparks.vel[i * 3] = vx; sparks.vel[i * 3 + 1] = vy; sparks.vel[i * 3 + 2] = vz;
  sparks.col[i * 3] = r; sparks.col[i * 3 + 1] = g; sparks.col[i * 3 + 2] = b;
  sparks.life[i] = sparks.maxLife[i] = life; sparks.size[i] = size; sparks.alpha[i] = 1;
}
function updateSparks(dt) {
  for (let i = 0; i < sparks.max; i++) {
    if (sparks.life[i] <= 0) { sparks.alpha[i] = 0; continue; }
    sparks.life[i] -= dt;
    const k = Math.max(0, sparks.life[i] / sparks.maxLife[i]);
    sparks.vel[i * 3 + 1] += 0.6 * dt;
    sparks.vel[i * 3] *= 0.985; sparks.vel[i * 3 + 2] *= 0.985;
    sparks.pos[i * 3] += sparks.vel[i * 3] * dt; sparks.pos[i * 3 + 1] += sparks.vel[i * 3 + 1] * dt; sparks.pos[i * 3 + 2] += sparks.vel[i * 3 + 2] * dt;
    sparks.alpha[i] = k * (0.6 + 0.4 * Math.sin(sparks.life[i] * 30 + i));
    sparks.size[i] = (0.04 + 0.05 * k);
  }
  const g = sparks.points.geometry;
  g.attributes.position.needsUpdate = true; g.attributes.alpha.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------- UI helpers
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
let bubbleTimer = null;
function bubble(msg, ms = 4200) {
  const b = $('bubble'); b.textContent = msg; b.classList.add('show');
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => b.classList.remove('show'), ms);
}
let veilOnClose = null;
function openVeil(innerHTML, cls = '', onClose = null) {
  closeVeil();
  const v = document.createElement('div'); v.className = 'veil ' + cls; v.id = 'veil';
  v.innerHTML = innerHTML;
  document.body.appendChild(v);
  veilOnClose = onClose;
  v.addEventListener('pointerdown', (e) => { if (e.target === v) closeVeil(); });
  v.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeVeil()));
  return v;
}
function closeVeil() {
  const v = $('veil');
  if (!v) return;
  v.remove();
  const f = veilOnClose; veilOnClose = null;
  if (f) setTimeout(f, 120);
}
function showCaption(text, ms = 3600) {
  const c = $('fwCaption'); if (!c) return;
  c.textContent = text; c.classList.add('show');
  clearTimeout(S.fwCapT);
  if (ms > 0) S.fwCapT = setTimeout(() => c.classList.remove('show'), ms);
}
function hideCaption() { clearTimeout(S.fwCapT); const c = $('fwCaption'); if (c) c.classList.remove('show'); }

// ---------------------------------------------------------------- progress
function totalPhotos() { return (S.photos.slots && S.photos.slots.length) || 20; }
function updateProgressUI() {
  const n = S.discovered.size, total = totalPhotos();
  const wrap = $('lanterns');
  if (wrap.children.length !== total) {
    wrap.innerHTML = '';
    for (let i = 0; i < total; i++) { const d = document.createElement('div'); d.className = 'lantern'; wrap.appendChild(d); }
  }
  for (let i = 0; i < total; i++) wrap.children[i].classList.toggle('lit', S.discovered.has(i + 1));
  const noteTotal = (S.notes.notes || []).length || 16;
  $('countText').textContent = `照片 ${n}/${total} · 信件 ${S.readNotes.size}/${noteTotal} · 礼盒 ${S.openedGifts.size}/6 · 铃铛 ${S.bells.size}/12`;
  $('albumState').textContent = `${S.readNotes.size}/${noteTotal}`;
}

// ---------------------------------------------------------------- photo / note modals
function markPhoto(idx) {
  if (S.discovered.has(idx)) return false;
  S.discovered.add(idx);
  STORE.set('photos', [...S.discovered]);
  const o = S.photoObjs[idx];
  if (o) o.planeMat.emissiveIntensity = 0.04;
  updateProgressUI();
  return true;
}
function openPhoto(idx) {
  const o = S.photoObjs[idx]; if (!o) return;
  S.currentPhoto = idx;
  const slot = o.slot || {};
  const cap = slot.blank ? '留给以后的一张照片。' : (slot.caption || (S.cfg.photoCaptions || [])[idx - 1] || '');
  const src = o.src || o.planeMat.map?.image?.toDataURL?.() || '';
  const first = markPhoto(idx);
  openVeil(`
    <div class="polaroid">
      <span class="idx">${pad2(idx)} / ${totalPhotos()}${slot.place ? ' · ' + esc(slot.place) : ''}</span>
      <button class="x" data-close>×</button>
      <img src="${src}" alt="photo ${idx}" />
      <div class="cap">${esc(cap)}</div>
    </div>`, '', () => { if (first) checkMilestones(); });
}
function openNote(id) {
  const list = S.notes.notes || [];
  const n = list.find((x) => x.id === id) || { title: '一封信', place: '', text: '……', pattern: 'snow' };
  const idx = list.findIndex((x) => x.id === id);
  const first = !S.readNotes.has(id);
  if (first) {
    S.readNotes.add(id); STORE.set('notes', [...S.readNotes]);
    const o = S.noteObjs[id]; if (o) o.mat.emissiveIntensity = 0.05;
    updateProgressUI();
  }
  audio.paper();
  const paras = String(n.text || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const sign = S.notes.sign || 'zsc';
  const veil = openVeil(`
    <div class="lcard">
      <button class="x" data-close>×</button>
      <img class="lhead" src="${letterHeaderDataURL(n.pattern || 'snow')}" alt="" />
      <div class="lbody">${paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="lfoot">
        <div class="lmark"><span>2026.12.25</span><small>SNOW NIGHT</small></div>
        <div class="lsig"><span>—— 永远爱你的</span><b class="script">${esc(sign)}</b></div>
      </div>
    </div>`);
  veil.querySelectorAll('.lbody p').forEach((p, i) => setTimeout(() => p.classList.add('show'), 220 + i * 240));
}
function openAlbum() {
  const list = S.notes.notes || [];
  const items = list.map((n) => {
    const read = S.readNotes.has(n.id);
    const short = (n.title || '').split('·')[0].trim();
    return `<button class="env-item ${read ? '' : 'unread'}" data-id="${n.id}">
      <img src="${envelopeDataURL(n.pattern || 'snow')}" alt="" />
      <span>${esc(read ? n.title : short + ' · 未读')}</span>
    </button>`;
  }).join('');
  const veil = openVeil(`
    <div class="album">
      <button class="x" data-close>×</button>
      <h3>情书邮册</h3>
      <div class="album-sub">已读 <b>${S.readNotes.size}</b> / ${list.length} · 每一封都盖了火漆印，点开可以再读一遍</div>
      <div class="env-grid">${items}</div>
    </div>`);
  veil.querySelectorAll('.env-item').forEach((b) => b.addEventListener('click', () => { closeVeil(); setTimeout(() => openNote(b.dataset.id), 80); }));
}

// ---------------------------------------------------------------- letters / finale
function openLetter(title, text, isFinale = false, done = null) {
  const paras = (Array.isArray(text) ? text : String(text).split('\n')).filter((p) => p.trim().length);
  const wish = STORE.get('wish', '');
  const body = paras.map((p) => `<p>${esc(p)}</p>`).join('') +
    (isFinale && wish ? `<div class="wish">你对着流星许下的愿望：<br>“${esc(wish)}”<br>我替你收好了。</div>` : '') +
    (isFinale ? `<div class="sig"><span style="font-family:var(--serif);font-size:15px;color:#8a6a3a;letter-spacing:.14em;margin-right:10px">—— 永远爱你的</span><b class="script" style="font-family:var(--script);font-size:54px;background:linear-gradient(100deg,#b8342a,#e8b86d 50%,#a52a22);-webkit-background-clip:text;background-clip:text;color:transparent">${esc(S.cfg.finale.signature || 'zsc')}</b></div>` : '');
  const veil = openVeil(`
    <div class="lcard">
      <button class="x" data-close>×</button>
      <div style="padding:44px 40px 6px">
        <h3 style="font-family:var(--serif);font-weight:500;font-size:26px;letter-spacing:.26em;text-align:center;color:#2e2010;margin:0 0 10px">${esc(title)}</h3>
        <div style="width:60px;height:1px;background:linear-gradient(90deg,transparent,#b98a4a,transparent);margin:0 auto 24px"></div>
        <div class="lbody" style="padding:0;font-family:var(--serif);font-size:16.5px;line-height:2.1;letter-spacing:.035em">${body}</div>
      </div>
    </div>`);
  const ps = veil.querySelectorAll('.body p, .lbody p');
  ps.forEach((p, i) => setTimeout(() => p.classList.add('show'), 260 + i * (isFinale ? 800 : 420)));
  veil.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { closeVeil(); done && done(); }));
  veil.addEventListener('pointerdown', (e) => { if (e.target === veil) { closeVeil(); done && done(); } });
}
function checkMilestones() {
  const n = S.discovered.size, total = totalPhotos();
  if (n >= total && !S.finale) { runFinale(); return; }
  const t1 = Math.ceil(total / 3), t2 = Math.ceil((total * 2) / 3);
  if ((n === t1 || n === t2) && !STORE.get('milestone_' + n, false)) {
    STORE.set('milestone_' + n, true);
    const m = S.cfg.progress && S.cfg.progress[String(n)];
    if (m) openLetter(m.title, m.text, false);
  }
}

let lightsBase = null;
function snapshotLights() {
  lightsBase = { hemi: hemi.intensity, moon: moonLight.intensity, env: scene.environmentIntensity, pts: {}, lamp: lampLight.intensity };
  for (const k in lights) lightsBase.pts[k] = lights[k].intensity;
}
async function dimForFinale() {
  if (!lightsBase) snapshotLights();
  S.finale = true;
  toast('灯一盏一盏暗下来，只剩壁炉还亮着。', 3600);
  const t0 = performance.now();
  const dur = 2200;
  await new Promise((res) => {
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      for (const key in lights) lights[key].intensity = lightsBase.pts[key] * (key === 'fire' ? 1.15 : lerp(1, 0.08, k));
      lampLight.intensity = lerp(lampLight.intensity, 0, k);
      hemi.intensity = lerp(lightsBase.hemi, lightsBase.hemi * 0.45, k);
      moonLight.intensity = lerp(lightsBase.moon, lightsBase.moon * 0.7, k);
      if (k < 1) requestAnimationFrame(step); else res();
    };
    step();
  });
}
function restoreLights() {
  if (!lightsBase) return;
  const from = { hemi: hemi.intensity, moon: moonLight.intensity };
  const fromPts = {}; for (const k in lights) fromPts[k] = lights[k].intensity;
  const fromLamp = lampLight.intensity;
  const t0 = performance.now(), dur = 1800;
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    for (const key in lights) lights[key].intensity = lerp(fromPts[key], lightsBase.pts[key], k);
    lampLight.intensity = lerp(fromLamp, lightsBase.lamp, k);
    hemi.intensity = lerp(from.hemi, lightsBase.hemi, k);
    moonLight.intensity = lerp(from.moon, lightsBase.moon, k);
    if (k < 1) requestAnimationFrame(step);
  };
  step();
  S.finale = false;
}
let finaleLetterShown = false;
async function runFinale() {
  if (S.finale) return;
  cancelFwPending();
  finaleLetterShown = false;
  closeVeil();
  if (roam && roam.active) roam.exit();
  await dimForFinale();
  S.fwPrevRoom = null;
  setRoom('fireworks', 2.6);
  await sleep(1700);
  S.fwBusy = true; $('btnFireworks').classList.add('on');
  fireworks.start({
    onDone: () => {
      S.fwBusy = false; $('btnFireworks').classList.remove('on'); hideCaption();
      outdoor.setAuroraBoost(1);
      if (!finaleLetterShown) { finaleLetterShown = true; showFinaleLetter(); }
    },
  });
  // 第六幕「肥肥 圣诞快乐」出现后，把长信递到她面前（烟花继续在背后放）
  const waitLetter = () => {
    if (finaleLetterShown) return;
    if (fireworks.time > 38.0 || !S.fwBusy) { finaleLetterShown = true; showFinaleLetter(); return; }
    setTimeout(waitLetter, 600);
  };
  setTimeout(waitLetter, 1000);
}
function showFinaleLetter() {
  if (S.finaleShown) return;
  S.finaleShown = true;
  const f = S.cfg.finale;
  openLetter(f.title, f.paragraphs, true, () => {
    S.finaleShown = false;
    setRoom('exterior', 2.4);
    restoreLights();
    outdoor.setAuroraBoost(1);
  });
}

// ---------------------------------------------------------------- music 2.0
function trackLines() {
  const t = audio.track || {};
  if (audio.mode === 'musicbox') return ['八音盒叮叮咚咚地响着，替我把没说完的话慢慢说完。'];
  return (t.lines && t.lines.length ? t.lines : [t.line || '']).filter(Boolean);
}
function renderLyric() {
  const el = $('mpLyric'); if (!el) return;
  const lines = trackLines();
  const s = lines[S.lyricIdx % lines.length] || '';
  if (el.textContent === s) return;
  el.style.opacity = '0';
  setTimeout(() => { el.textContent = s; el.style.opacity = '1'; }, 180);
}
function updateMusicUI() {
  const t = audio.track || {};
  const tracks = S.playlist.tracks || [];
  const isBox = audio.mode === 'musicbox';
  $('trackName').textContent = t.title || '八音盒 · 雪夜';
  $('trackArtist').textContent = t.artist || (isBox ? '内置旋律' : '');
  $('trackMood').textContent = t.mood || (isBox ? '没有找到音乐文件时的内置八音盒' : '');
  $('mpCover').style.setProperty('--cv', t.color || '#b8342a');
  $('mpIdx').textContent = pad2((audio.index || 0) + 1);
  $('mPlay').textContent = audio.playing ? '❚❚' : '▶';
  $('disc').classList.toggle('spin', audio.playing);
  $('musicState').textContent = audio.playing ? '开' : '关';
  $('btnMusic').classList.toggle('on', audio.playing);
  $('mDur').textContent = fmtTime(t.dur || audio.audio.duration || 0);
  const list = $('mList');
  [...list.children].forEach((el, k) => el.classList.toggle('on', k === audio.index && !isBox));
  renderLyric();
  audio.setDuck(audio.playing ? 0.65 : 1);
}
function buildTrackList() {
  const list = $('mList'); list.innerHTML = '';
  (S.playlist.tracks || []).forEach((t, i) => {
    const b = document.createElement('button'); b.className = 'trk'; b.dataset.i = i;
    b.innerHTML = `<i style="background:${t.color || '#e8b86d'}"></i><span>${esc(t.title)}</span><em>${esc(t.artist || '')}</em>`;
    b.addEventListener('click', () => { startMusic(i); });
    list.appendChild(b);
  });
}
function toggleMusicPanel(force) {
  const p = $('musicPanel');
  const show = force === undefined ? p.classList.contains('hidden') : force;
  p.classList.toggle('hidden', !show);
}
async function startMusic(i) {
  toggleMusicPanel(true);
  await audio.init(S.playlist.tracks || []);
  audio.resume();
  if (i !== undefined && i !== null) {
    S.lyricIdx = 0; S.lyricT = 0;
    audio.playIndex(i);
    $('mpLyric').textContent = '';
    renderLyric();
  } else if (!audio.playing) {
    audio.toggle();
  }
  updateMusicUI();
}
function togglePlay() {
  if (!audio.ctx) { startMusic(audio.index || 0); return; }
  audio.toggle();
  updateMusicUI();
}
function wireSeek() {
  const seek = $('mSeek');
  let dragging = false;
  const fracFromEvent = (e) => {
    const r = seek.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1);
  };
  const apply = (e) => {
    const f = fracFromEvent(e);
    $('mBar').style.width = (f * 100).toFixed(2) + '%';
    $('mKnob').style.left = (f * 100).toFixed(2) + '%';
    return f;
  };
  seek.addEventListener('pointerdown', (e) => {
    if (audio.mode !== 'tracks') return;
    dragging = true; seek.setPointerCapture && seek.setPointerCapture(e.pointerId);
    apply(e);
  });
  seek.addEventListener('pointermove', (e) => { if (dragging) apply(e); });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    const f = fracFromEvent(e);
    audio.seek(f);
    if (!audio.playing) updateMusicUI();
  };
  seek.addEventListener('pointerup', end);
  seek.addEventListener('pointercancel', () => { dragging = false; });
}

// ---------------------------------------------------------------- gift boxes
const GIFT_DEFS = {
  G01: {
    title: '愿望券', sub: 'NO.01 · 永久有效', tag: 'GIFT · G01 · 餐厅圣诞树下', g1: '#b8342a', g2: '#e8b86d',
    text: '凭此券，可以要求 zsc 做一件小事——\n不许赖账，不许拖延，不许说“下次一定”。\n\n比如：陪我吃一顿火锅、陪我看一场雪、\n一个抱抱，随时兑现。',
  },
  G02: {
    title: '《小熊》', sub: '歌词卡 · 已开始播放', tag: 'GIFT · G02 · 餐厅圣诞树下', g1: '#1f4634', g2: '#f3e6c6',
    text: '想做一只小熊，一直陪在你身边。\n\n这首歌现在正替你唱着，\n你只管听，剩下的交给我。',
  },
  G03: {
    title: '热可可券', sub: '壁炉已添柴 · 茶几上多了一杯可可', tag: 'GIFT · G03 · 客厅壁炉旁', g1: '#8a5a3a', g2: '#e8b86d',
    text: '凭此券，壁炉的火会烧得更旺一些，\n茶几上会多出一杯冒着热气的热可可。\n\n（真的在客厅茶几上，去看一眼。）',
  },
  G04: {
    title: '今晚早点睡', sub: '床头灯已调暗 · 星星串灯亮着', tag: 'GIFT · G04 · 卧室床尾', g1: '#c9b48a', g2: '#e8b86d',
    text: '凭此券，今晚可以什么都不想，早点睡。\n床头灯我替你调暗了，\n卧室的星星串灯替你亮着。\n\n晚安，肥肥。',
  },
  G05: {
    title: '星星命名卡', sub: '肥肥星 · FEIFEI STAR', tag: 'GIFT · G05 · 阁楼礼物工坊', g1: '#1d2a55', g2: '#dfe8ff',
    text: '从今晚起，夜空中有一颗星星\n正式命名为「肥肥星」。\n\n抬头看，它就在屋顶右上方最亮的那一片天上，\n只对你眨眼。',
  },
  G06: {
    title: '一捧雪球 + 小烟花', sub: '雪球已装满 · 三发小烟花升空', tag: 'GIFT · G06 · 礼物雪橇上', g1: '#a52a22', g2: '#58c47a',
    text: '雪球已经塞满你的口袋（3 个），\n抬头，还有三发小烟花替你庆祝。\n\n去院子里打一场雪仗吧。',
  },
};
function giftGlow(g, pos, color) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: color || 0xffc070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.position.copy(pos); s.scale.setScalar(0.75); s.visible = false; g.add(s);
  return s;
}
function buildGifts() {
  const box3 = new THREE.Box3(), ctr = new THREE.Vector3(), sz = new THREE.Vector3();
  for (const id of Object.keys(GIFT_DEFS)) {
    const base = scene.getObjectByName(`GiftBox_${id}_base`);
    const lid = scene.getObjectByName(`GiftBox_${id}_lid`);
    const ribbon = scene.getObjectByName(`GiftBox_${id}_ribbon`);
    if (!base || !lid) continue;
    box3.setFromObject(base); box3.getCenter(ctr); box3.getSize(sz);
    const lidBox = new THREE.Box3().setFromObject(lid); const lidSize = new THREE.Vector3(); lidBox.getSize(lidSize);
    const lidHome = lid.position.clone(), ribHome = ribbon ? ribbon.position.clone() : null;
    const restY = box3.max.y + lidSize.y / 2 - lidHome.y;
    const top = new THREE.Vector3(ctr.x, box3.max.y + 0.02, ctr.z);
    const glow = giftGlow(scene, top.clone().add(new THREE.Vector3(0, 0.05, 0)));
    const act = { type: 'gift', id };
    for (const m of [base, lid, ribbon]) if (m) registerHit(m, act);
    invisibleHit(new THREE.SphereGeometry(0.34, 10, 8), top.clone().add(new THREE.Vector3(0, 0.12, 0)), act);
    S.giftObjs[id] = { id, base, lid, ribbon, lidHome, ribHome, restY, top, glow, open: false, homeQ: lid.quaternion.clone() };
    if (S.openedGifts.has(id)) applyGiftOpened(id, true);
  }
}
function applyGiftOpened(id, instant = false) {
  const g = S.giftObjs[id]; if (!g) return;
  g.open = true;
  if (g.ribbon) g.ribbon.visible = false;
  g.lid.position.set(g.lidHome.x + 0.34, g.lidHome.y + g.restY, g.lidHome.z + 0.08);
  g.lid.rotation.set(-0.32, 0, 0.42);
  g.glow.visible = true; g.glow.material.opacity = 0.55;
}
function animateGiftOpen(id) {
  const g = S.giftObjs[id]; if (!g || g.open) return;
  g.open = true;
  g.glow.visible = true;
  outdoor.puff(g.top, [0xffd27a, 0xfff0c8, 0xffffff], 26, { spread: 1.5, up: 2.2, life: 1.2, size: 0.24, grav: -0.7, kind: 1 });
  audio.unwrap();
  if (g.ribbon) {
    const rb = g.ribbon, h = g.ribHome;
    S.tweens.push({ t: 0, dur: 0.8, fn: (k) => {
      rb.position.set(h.x + k * 0.3, h.y + easeOut(k) * 0.9, h.z - k * 0.18);
      rb.rotation.set(k * 3.4, k * 5.2, k * 2.2);
      const s = 1 - 0.45 * k; rb.scale.setScalar(s);
      if (k >= 1) rb.visible = false;
    } });
  }
  const ld = g.lid, h = g.lidHome;
  S.tweens.push({ t: 0, dur: 0.85, fn: (k) => {
    if (k < 0.42) {
      const p = k / 0.42;
      ld.position.set(h.x, h.y + easeOut(p) * 0.44, h.z);
      ld.rotation.set(-p * 0.45, 0, p * 0.2);
    } else {
      const q = (k - 0.42) / 0.58, qe = q * q;
      ld.position.set(h.x + easeOut(q) * 0.34, lerp(h.y + 0.44, h.y + g.restY, qe), h.z + easeOut(q) * 0.08);
      ld.rotation.set(lerp(-0.45, -0.32, easeOut(q)), 0, lerp(0.2, 0.42, easeOut(q)));
    }
  } });
}
function showGiftCard(id) {
  const d = GIFT_DEFS[id]; if (!d) return;
  audio.sparkle();
  openVeil(`
    <div class="giftcard" style="--g1:${d.g1};--g2:${d.g2}">
      <button class="x" data-close>×</button>
      <div class="gc-tag">${esc(d.tag)}</div>
      <h3>${esc(d.title)}</h3>
      <div class="gc-sub">${esc(d.sub)}</div>
      <div class="gc-rule"></div>
      <div class="gc-text">${esc(d.text)}</div>
      <div class="gc-foot"><span>给 肥肥</span><b class="script">${esc(S.notes.sign || 'zsc')}</b></div>
    </div>`);
}
function openGift(id) {
  if (!GIFT_DEFS[id]) return;
  const first = !S.openedGifts.has(id);
  if (first) {
    S.openedGifts.add(id); STORE.set('gifts', [...S.openedGifts]);
    animateGiftOpen(id);
    applyGiftReward(id);
    updateProgressUI();
  }
  setTimeout(() => showGiftCard(id), first ? 680 : 0);
}
function applyGiftReward(id) {
  if (id === 'G01') { audio.heartSfx(); }
  else if (id === 'G02') { setTimeout(() => startMusic(3), 500); }
  else if (id === 'G03') { S.fireBoost = 1; S.cocoa = true; if (S.cocoaMug) S.cocoaMug.visible = true; }
  else if (id === 'G04') { S.sleepy = true; S.lampOn = false; S.starGlows.forEach((s) => { s.visible = true; }); }
  else if (id === 'G05') {
    S.starNamed = true;
    if (S.feifeiStar) S.feifeiStar.visible = true;
    if (S.feifeiLabel) S.feifeiLabel.visible = true;
    audio.bell(1568, 0.07, 1.5); audio.bell(2093, 0.05, 1.5, 0.22); audio.bell(2637, 0.04, 1.5, 0.44);
  }
  else if (id === 'G06') {
    roam && roam.setSnowballs(3);
    setTimeout(() => { if (!S.fwBusy && !fireworks.busy) startBurst({ count: 3, duration: 2.2 }); }, 500);
  }
}

// ---------------------------------------------------------------- bells / tree / wish / pets / postbox
const BELL_HINTS = { 1: '雪堆旁', 2: '冰场围栏', 3: '礼物雪橇下', 4: '大圣诞树的树枝上', 5: '姜饼小摊上', 6: '冰屋里', 7: '许愿树上', 8: '篝火边', 9: '松树杈上', 10: '信箱后面', 11: '栅栏门柱上', 12: '烟囱下面' };
function collectBell(idx) {
  if (S.bells.has(idx)) return;
  S.bells.add(idx); STORE.set('bells', [...S.bells]);
  const b = S.bellObjs[idx];
  const p = b ? b.home.clone() : new THREE.Vector3();
  if (b) { b.node.visible = false; if (b.glow) b.glow.visible = false; }
  outdoor.puff(p, [0xffd27a, 0xfff0c8], 22, { spread: 1.2, up: 1.7, life: 1.0, size: 0.24, grav: -0.5, kind: 1 });
  audio.bellScale(S.bells.size - 1);
  toast(`捡到一枚小铃铛（${S.bells.size} / 12）· ${BELL_HINTS[idx] || ''}`, 2600);
  updateProgressUI();
  if (S.bells.size >= 12) setTimeout(bellEaster, 900);
}
function bellEaster() {
  if (S.bellDone) return;
  S.bellDone = true;
  S.bellFlash = 1.6;
  toast('12 枚铃铛集齐了！整个院子的灯都为你亮了一下。', 3600);
  audio.heartSfx();
  outdoor.setAuroraBoost(1.9);
  if (roam && roam.active) roam.exit();
  const prev = S.room === 'fireworks' ? 'exterior' : S.room;
  setRoom('fireworks', 1.6);
  S.fwBusy = true; $('btnFireworks').classList.add('on');
  fireworks.playBurst({
    count: 5, duration: 2.6, text: '肥肥', textAt: 0.5,
    onDone: () => {
      S.fwBusy = false; $('btnFireworks').classList.remove('on'); hideCaption();
      outdoor.setAuroraBoost(1);
      if (!S.finale) setRoom(prev, 1.8);
    },
  });
}
function lightTree() {
  if (!S.treeLit) {
    S.treeLit = true; STORE.set('treeLit', true);
    outdoor.setTreeLit(true);
    toast('灯串从下往上一层一层亮起来了——大圣诞树点亮啦！', 3200);
  } else {
    outdoor.puff(new THREE.Vector3(11.2, 5.2, 8.0), [0xffd27a, 0xfff0c8], 24, { spread: 2.4, up: 0.8, life: 1.1, size: 0.26, grav: -0.4, kind: 1 });
    audio.sparkle();
    toast('大圣诞树已经亮着呢。七米高，站在树下抬头看最漂亮。', 3000);
  }
}
const WISH_SLOTS = [
  { x: -0.72, y: 2.35, z: 1.12, ry: 0.25 }, { x: 0.62, y: 2.5, z: 1.16, ry: -0.2 }, { x: -0.12, y: 2.92, z: 1.02, ry: 0.05 },
  { x: 0.9, y: 3.1, z: 0.92, ry: -0.35 }, { x: -0.95, y: 3.0, z: 0.94, ry: 0.4 }, { x: 0.34, y: 3.5, z: 0.82, ry: -0.1 },
  { x: -0.52, y: 3.6, z: 0.78, ry: 0.2 }, { x: 1.1, y: 2.45, z: 0.98, ry: -0.5 }, { x: -1.12, y: 2.55, z: 0.98, ry: 0.55 }, { x: 0.0, y: 2.5, z: 1.28, ry: 0 },
];
function addWishTagMesh(text, slotIdx) {
  const sl = WISH_SLOTS[slotIdx % WISH_SLOTS.length];
  const tex = new THREE.TextureLoader().load(wishTagDataURL(text));
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, emissive: 0xffb060, emissiveIntensity: 0.16, side: THREE.DoubleSide, transparent: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), mat);
  mesh.position.set(-8.3 + sl.x, sl.y, -7.6 + sl.z);
  mesh.rotation.y = sl.ry;
  scene.add(mesh);
  // 红绳
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 5), new THREE.MeshStandardMaterial({ color: 0xa52a22, roughness: 0.7 }));
  cord.position.set(0, 0.24, 0.005); mesh.add(cord);
  S.wishTagMeshes.push({ mesh, phase: Math.random() * 6.28, baseRy: sl.ry });
}
function openWishTag() {
  const used = S.wishTags.length;
  if (used >= WISH_SLOTS.length) { toast('许愿树已经挂满啦，你的愿望我都记着呢。', 3000); return; }
  const veil = openVeil(`
    <div class="wishbox">
      <button class="x" data-close style="position:absolute;top:12px;right:12px">×</button>
      <h3>写一块许愿牌</h3>
      <p>写下一个愿望（不超过 20 个字），挂到许愿树上。风一吹，它就替你记着。</p>
      <textarea id="tagInput" maxlength="20" placeholder="比如：明年还要一起看雪"></textarea>
      <div class="cnt"><span id="tagCnt">0</span> / 20</div>
      <div class="row"><button class="pill" data-close>再想想</button><button class="pill on" id="tagSave">挂上去</button></div>
    </div>`);
  const input = veil.querySelector('#tagInput');
  input.addEventListener('input', () => { veil.querySelector('#tagCnt').textContent = input.value.length; });
  setTimeout(() => input.focus(), 60);
  veil.querySelector('#tagSave').addEventListener('click', () => {
    const val = input.value.trim();
    if (!val) { toast('还没写呢。'); return; }
    const slot = S.wishTags.length;
    S.wishTags.push({ text: val, slot });
    STORE.set('wishTags', S.wishTags);
    addWishTagMesh(val, slot);
    closeVeil();
    audio.paper(); audio.bell(1568, 0.06, 1.1); audio.bell(2093, 0.045, 1.1, 0.15);
    outdoor.puff(new THREE.Vector3(-8.3, 2.9, -6.6), [0xffd27a, 0xfff0c8], 18, { spread: 0.9, up: 1.0, life: 1.2, size: 0.22, grav: -0.5, kind: 1 });
    toast('愿望挂上去了，风一吹它就会替你记着。', 3000);
  });
}
function openPostbox() {
  const veil = openVeil(`
    <div class="wishbox">
      <button class="x" data-close style="position:absolute;top:12px;right:12px">×</button>
      <h3>从前院寄出一张明信片</h3>
      <p>写几句话给肥肥，或者给以后的你们。寄出后会自动生成一张带邮戳的明信片，存进下载文件夹。</p>
      <textarea id="postInput" maxlength="90" placeholder="想说的话……"></textarea>
      <div class="row"><button class="pill" data-close>先不寄</button><button class="pill on" id="postSave">盖戳寄出</button></div>
    </div>`);
  setTimeout(() => veil.querySelector('#postInput').focus(), 60);
  veil.querySelector('#postSave').addEventListener('click', () => {
    const val = veil.querySelector('#postInput').value.trim();
    closeVeil();
    makePostcard(val, true);
  });
}
function pet(who) {
  const lines = who === 'dog' ? (S.cfg.dogLines || []) : (S.cfg.catLines || []);
  if (!lines.length) return;
  const obj = who === 'dog' ? S.dog : S.cat;
  if (!obj) return;
  if (obj.cool > 0) return;
  obj.cool = 0.6;
  const pos = obj ? obj.pos.clone().add(new THREE.Vector3(0, 0.55, 0)) : new THREE.Vector3();
  if (who === 'dog') {
    S.dogIdx = (S.dogIdx + 1) % lines.length; obj.petT = 2.8; bubble(lines[S.dogIdx], 3600);
    audio.woof();
    outdoor.puff(pos, [0xff8fb0, 0xffd27a, 0xffb0c8], 14, { spread: 0.7, up: 1.3, life: 1.4, size: 0.24, grav: -0.8, kind: 1 });
  } else {
    S.catIdx = (S.catIdx + 1) % lines.length; obj.petT = 2.8; bubble(lines[S.catIdx], 3600);
    audio.meow();
    outdoor.puff(pos, [0xff8fb0, 0xffd27a, 0xc8b0ff], 12, { spread: 0.5, up: 1.0, life: 1.4, size: 0.22, grav: -0.7, kind: 1 });
  }
}
function buildPets() {
  const dogBody = scene.getObjectByName('Dog_Body'), dogTail = scene.getObjectByName('Dog_Tail');
  if (dogBody) {
    const p = new THREE.Vector3(); dogBody.getWorldPosition(p);
    const group = new THREE.Group(); group.position.copy(p); scene.add(group);
    scene.updateMatrixWorld(true); group.attach(dogBody); if (dogTail) group.attach(dogTail);
    S.dog = {
      body: dogBody, tail: dogTail, group, pos: p.clone(), home: p.clone(),
      tailHome: dogTail ? dogTail.rotation.clone() : null, bodyHome: dogBody.scale.clone(),
      kind: 'dog', petT: 0, cool: 0, idleT: 0, yaw: 0, targetYaw: 0, yawBase: 0,
      minX: -5.7, maxX: -4.3, minZ: -2.0, maxZ: -1.45,
    };
    const act = { type: 'pet', who: 'dog' };
    registerHit(dogBody, act); if (dogTail) registerHit(dogTail, act);
    invisibleHit(new THREE.SphereGeometry(0.6, 10, 8), new THREE.Vector3(0, 0.24, 0), act, group);
  }
  const catBody = scene.getObjectByName('Cat_Body'), catTail = scene.getObjectByName('Cat_Tail');
  if (catBody) {
    const p = new THREE.Vector3(); catBody.getWorldPosition(p);
    const group = new THREE.Group(); group.position.copy(p); scene.add(group);
    scene.updateMatrixWorld(true); group.attach(catBody); if (catTail) group.attach(catTail);
    S.cat = {
      body: catBody, tail: catTail, group, pos: p.clone(), home: p.clone(),
      tailHome: catTail ? catTail.rotation.clone() : null, bodyHome: catBody.scale.clone(),
      kind: 'cat', petT: 0, cool: 0, idleT: 0, yaw: 0, targetYaw: 0, yawBase: 0,
      minX: -3.5, maxX: -3.3, minZ: -1.15, maxZ: -0.78,
    };
    const act = { type: 'pet', who: 'cat' };
    registerHit(catBody, act); if (catTail) registerHit(catTail, act);
    invisibleHit(new THREE.SphereGeometry(0.46, 10, 8), new THREE.Vector3(0, 0.12, 0), act, group);
  }
}
function updatePet(p, dt, t) {
  p.petT = Math.max(0, p.petT - dt);
  p.cool = Math.max(0, p.cool - dt);
  p.idleT -= dt;
  if (p.petT <= 0 && p.idleT <= 0) {
    p.idleT = 2.4 + Math.random() * 3.2;
    const nx = p.home.x + (Math.random() - 0.5) * 0.55;
    const nz = p.home.z + (Math.random() - 0.5) * 0.35;
    p.tx = clamp(nx, p.minX, p.maxX);
    p.tz = clamp(nz, p.minZ, p.maxZ);
  }
  const tx = p.tx ?? p.home.x, tz = p.tz ?? p.home.z;
  const dx = tx - p.group.position.x, dz = tz - p.group.position.z;
  const dist = Math.hypot(dx, dz);
  if (p.petT <= 0 && dist > 0.025) {
    const step = Math.min(dist, dt * (p.kind === 'dog' ? 0.42 : 0.18));
    p.group.position.x += dx / dist * step;
    p.group.position.z += dz / dist * step;
    const target = p.kind === 'dog' ? Math.atan2(dz, -dx) : Math.atan2(dx, dz);
    p.targetYaw = target;
  } else if (p.petT > 0) {
    const player = roam && roam.active ? roam.state.pos : camera.position;
    const px = player.x - p.group.position.x, pz = player.z - p.group.position.z;
    const target = p.kind === 'dog' ? Math.atan2(pz, -px) : Math.atan2(px, pz);
    p.targetYaw = target;
  }
  let diff = ((p.targetYaw - p.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  p.yaw += diff * (1 - Math.exp(-dt * 5));
  p.group.rotation.y = p.yaw;
  const hop = p.petT > 0 ? Math.max(0, Math.sin((2.8 - p.petT) * 7.2)) * 0.055 * Math.min(1, p.petT * 3) : 0;
  p.group.position.y = p.home.y + hop;
  p.pos.copy(p.group.position);
}
function buildInteractives() {
  buildGifts();
  buildPets();

  // 可拆以外的户外交互点（GLB 里的空物体）
  const interactDefs = {
    Out_Interact_SnowPile0: [{ type: 'snowpile', idx: 0 }, 0.6], Out_Interact_SnowPile1: [{ type: 'snowpile', idx: 1 }, 0.6], Out_Interact_SnowPile2: [{ type: 'snowpile', idx: 2 }, 0.6],
    Out_Interact_Target0: [{ type: 'target', idx: 0 }, 0.42], Out_Interact_Target1: [{ type: 'target', idx: 1 }, 0.5], Out_Interact_Target2: [{ type: 'target', idx: 2 }, 0.45],
    Out_Interact_Sled: [{ type: 'sled' }, 0.55], Out_Interact_Sleigh: [{ type: 'sleigh' }, 0.8],
    Out_Interact_BellWall: [{ type: 'bellwall' }, 0.7], Out_Interact_Campfire: [{ type: 'campfire' }, 0.7],
    Out_Interact_Igloo: [{ type: 'igloo' }, 0.5], Out_Interact_Telescope: [{ type: 'telescope' }, 0.55],
    Out_Interact_WishTree: [{ type: 'wishtree' }, 0.7], Out_Interact_Launch: [{ type: 'fireworks' }, 0.65],
  };
  for (const [name, [act, r]] of Object.entries(interactDefs)) {
    const node = scene.getObjectByName(name);
    if (!node) continue;
    const p = new THREE.Vector3(); node.getWorldPosition(p);
    invisibleHit(new THREE.SphereGeometry(r, 10, 8), p, act);
    if (act.type === 'target') S.snowTargets.push({ id: 'Target' + act.idx, pos: p.clone(), r: 0.48 });
  }

  // 大圣诞树：整棵可点
  invisibleHit(new THREE.CylinderGeometry(2.3, 2.7, 7.2, 12), new THREE.Vector3(11.2, 3.5, 8.0), { type: 'treelight' });

  // 12 枚收集铃铛
  for (let i = 1; i <= 12; i++) {
    const node = scene.getObjectByName(`OutBell_${String(i).padStart(2, '0')}`);
    if (!node) continue;
    const p = new THREE.Vector3(); node.getWorldPosition(p);
    const act = { type: 'bell', idx: i };
    node.traverse((c) => { if (c.isMesh) registerHit(c, act); });
    invisibleHit(new THREE.SphereGeometry(0.36, 10, 8), p, act);
    const gl = addGlow(p, 0xffd27a, 0.62, 0.42);
    gl.visible = !S.bells.has(i);
    S.bellObjs[i] = { node, home: p.clone(), glow: gl };
    if (S.bells.has(i)) node.visible = false;
  }

  // 信箱下半截：写一张明信片（上半截留给第 13 封信）
  invisibleHit(new THREE.BoxGeometry(0.5, 0.42, 0.4), new THREE.Vector3(2.62, 1.12, 8.36), { type: 'postbox' });

  // 木牌文字（贴合固定牌面）
  const labels = {
    Welcome: ['肥肥的家', 0.95, 0.36], Plaza: ['雪人广场', 1.00, 0.36], Market: ['圣诞集市', 1.00, 0.36],
    StallMenu: ['热可可 · 姜饼人', 0.62, 0.30], Wish: ['许愿树', 0.90, 0.36],
    Launch: ['烟花发射点', 0.95, 0.36], BellWall: ['铃铛墙', 1.50, 0.30],
  };
  for (const [key, [text, w, h]] of Object.entries(labels)) {
    const node = scene.getObjectByName('Out_SignLabel_' + key);
    if (!node) continue;
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    node.getWorldPosition(p); node.getWorldQuaternion(q);
    const c = document.createElement('canvas'), g = c.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(768 * dpr); c.height = Math.round(768 * h / w * dpr);
    const W = c.width, H = c.height;
    g.scale(dpr, dpr);
    const cw = 768, ch = 768 * h / w;
    let fs = 58;
    g.font = `700 ${fs}px "Songti SC","STSong","Noto Serif SC",serif`;
    while (g.measureText(text).width > cw - 58 && fs > 28) {
      fs -= 2; g.font = `700 ${fs}px "Songti SC","STSong","Noto Serif SC",serif`;
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 9;
    g.strokeStyle = 'rgba(57,30,15,.62)'; g.strokeText(text, cw / 2, ch / 2);
    g.fillStyle = '#4a2515'; g.fillText(text, cw / 2, ch / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    plane.position.copy(p).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(q), 0.006);
    plane.quaternion.copy(q);
    plane.renderOrder = 3;
    scene.add(plane);
  }

  // 装饰：G03 的热可可、G04 的星星串灯、G05 的肥肥星
  const note3 = S.noteObjs['NoteAnchor_03'];
  if (note3) {
    const p = note3.anchor.position.clone();
    const mug = new THREE.Group();
    const mMug = new THREE.MeshStandardMaterial({ color: 0xf3e6c6, roughness: 0.6, emissive: 0x3a2a18, emissiveIntensity: 0.3 });
    const mBand = new THREE.MeshStandardMaterial({ color: 0xb8342a, roughness: 0.6 });
    const mCocoa = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.095, 18), mMug); body.position.y = 0.048; mug.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0495, 0.0495, 0.022, 18), mBand); band.position.y = 0.06; mug.add(band);
    const cocoa = new THREE.Mesh(new THREE.CircleGeometry(0.043, 16), mCocoa); cocoa.rotation.x = -Math.PI / 2; cocoa.position.y = 0.097; mug.add(cocoa);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 14, Math.PI * 1.2), mMug); handle.position.set(0.05, 0.05, 0); handle.rotation.z = -0.9; mug.add(handle);
    mug.position.set(p.x + 0.24, p.y + 0.004, p.z + 0.12);
    mug.visible = false; scene.add(mug);
    S.cocoaMug = mug;
    S.cocoaSteam = [];
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      s.position.set(0, 0.12 + i * 0.05, 0); s.scale.setScalar(0.1); mug.add(s); S.cocoaSteam.push(s);
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = -6.2 + i * 1.38;
    const s = addGlow(new THREE.Vector3(x, 5.48, -3.92), 0xffd27a, 0.9, 0.5);
    s.visible = false; S.starGlows.push(s);
  }
  {
    const p = new THREE.Vector3(20, 33, -50);
    const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_WARM, color: 0xfff2c8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    star.position.copy(p); star.scale.setScalar(3.6); star.visible = false; scene.add(star);
    S.feifeiStar = star;
    const lb = textSprite('肥肥星', { fs: 56, color: '#fff0c8', scale: 0.0078 });
    lb.position.copy(p).add(new THREE.Vector3(0, -2.2, 0)); lb.visible = false; scene.add(lb);
    S.feifeiLabel = lb;
  }
}

// ---------------------------------------------------------------- actions
function cancelFwPending() {
  if (S.fwPendingTimer) {
    clearTimeout(S.fwPendingTimer);
    S.fwPendingTimer = null;
  }
  S.fwRunId++;
}
let fireworksBusy = false;
function startShow(opts = {}) {
  if (S.fwBusy) return;
  cancelFwPending();
  const runId = S.fwRunId;
  if (roam && roam.active) roam.exit();
  S.fwBusy = true;
  $('btnFireworks').classList.add('on');
  toggleFwPanel(false);
  if (S.room !== 'fireworks') { S.fwPrevRoom = S.room; setRoom('fireworks', 2.0); }
  toast('烟花要开始了，抬头看。', 3000);
  const delay = opts.delay !== undefined ? opts.delay : 1500;
  S.fwPendingTimer = setTimeout(() => {
    S.fwPendingTimer = null;
    if (runId !== S.fwRunId) return;
    fireworks.start({
      onDone: () => {
        S.fwBusy = false; $('btnFireworks').classList.remove('on'); hideCaption();
        outdoor.setAuroraBoost(1);
        if (!S.finale) setRoom(S.fwPrevRoom && S.fwPrevRoom !== 'fireworks' ? S.fwPrevRoom : 'exterior', 1.8);
        S.fwPrevRoom = null;
      },
    });
  }, delay);
}
function startBurst(opts = {}) {
  if (S.fwBusy) return;
  S.fwBusy = true;
  $('btnFireworks').classList.add('on');
  fireworks.playBurst({
    ...opts,
    onDone: () => {
      S.fwBusy = false; $('btnFireworks').classList.remove('on'); hideCaption();
      opts.onDone && opts.onDone();
    },
  });
}
const TEXT_COLORS = {
  '肥肥': [FC.pink, FC.gold], '圣诞快乐': [FC.red, FC.gold], 'LOVE': [FC.rose, FC.gold], '我喜欢你': [FC.pink, FC.purple],
  '平安喜乐': [FC.green, FC.gold], '新年快乐': [FC.red, FC.gold], '万事顺意': [FC.rose, FC.ice], '一起看雪': [FC.ice, FC.white],
};
function fireText(text, opts = {}) {
  const t = String(text || '').trim().slice(0, 10);
  if (!t) return;
  cancelFwPending();
  const runId = S.fwRunId;
  if (roam && roam.active) roam.exit();
  if (S.fwBusy) { fireworks.stop(true); S.fwBusy = false; $('btnFireworks').classList.remove('on'); }
  toggleFwPanel(false);
  if (S.room !== 'fireworks') { S.fwPrevRoom = S.room; setRoom('fireworks', 1.6); }
  const col = TEXT_COLORS[t] || (opts.custom ? [FC.ice, FC.white] : [FC.pink, FC.gold]);
  const width = t.length >= 4 ? 15.5 : t.length === 3 ? 12.5 : 11;
  S.fwLoop = !!opts.loop;
  showCaption(opts.loop ? `文字烟花 · 「${t}」循环中 · 点「停下」结束` : `文字烟花 · 「${t}」`, opts.loop ? 0 : 5200);
  S.fwPendingTimer = setTimeout(() => {
    S.fwPendingTimer = null;
    if (runId !== S.fwRunId) return;
    fireworks.textShow(t, {
      c1: col[0], c2: col[1], width, loop: !!opts.loop,
      onDone: () => { hideCaption(); if (!S.finale) setRoom(S.fwPrevRoom && S.fwPrevRoom !== 'fireworks' ? S.fwPrevRoom : 'exterior', 1.8); S.fwPrevRoom = null; },
    });
  }, 900);
}
function stopFireworks() {
  cancelFwPending();
  fireworks.stop(true);
  S.fwBusy = false; S.fwLoop = false;
  $('btnFireworks').classList.remove('on'); hideCaption();
  outdoor.setAuroraBoost(1);
  if (!S.finale && S.room === 'fireworks') setRoom(S.fwPrevRoom || 'exterior', 1.6);
  S.fwPrevRoom = null;
}
function toggleFwPanel(force) {
  const p = $('fwPanel');
  const show = force === undefined ? p.classList.contains('hidden') : force;
  p.classList.toggle('hidden', !show);
  if (show) toggleMusicPanel(false);
}
function addFireLog() {
  S.fireBoost = 1;
  for (let i = 0; i < 34; i++) {
    emitSpark(-6.38 + (Math.random() - 0.5) * 0.5, 0.95 + Math.random() * 0.2, 0.5 + (Math.random() - 0.5) * 0.7,
      (Math.random() - 0.5) * 0.9, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.9,
      1, 0.55 + Math.random() * 0.3, 0.18, 0.7 + Math.random() * 0.8, 0.06);
  }
  audio.crackle(0.09, 0.9, 0.05);
  toast(S.cfg.fireplaceAdd);
}
function toggleBedLamp() {
  S.lampOn = !S.lampOn;
  audio.click();
  toast(S.lampOn ? S.cfg.bedLampOn : S.cfg.bedLampOff);
}
function clickTreeStar() {
  S.starBoost = 1;
  const p = S.star.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 0.6;
    emitSpark(p.x + Math.cos(a) * r, p.y + Math.random() * 0.2, p.z + Math.sin(a) * r,
      Math.cos(a) * (0.3 + Math.random() * 0.6), 0.5 + Math.random() * 0.9, Math.sin(a) * (0.3 + Math.random() * 0.6),
      1, 0.82 + Math.random() * 0.18, 0.45, 1.2 + Math.random() * 0.9, 0.055);
  }
  audio.sparkle();
  toast(S.cfg.treeStarMessage, 3200);
}
function clickSnowman() {
  const lines = S.cfg.snowmanLines || ['嗨。'];
  S.snowmanIdx = (S.snowmanIdx + 1 + Math.floor(Math.random() * (lines.length - 1))) % lines.length;
  bubble(lines[S.snowmanIdx], 4600);
  if (S.snowmanGlow) S.snowmanGlow.material.opacity = 0.8;
  audio.bell(1318.5, 0.05, 0.8);
}
function clickRoundWindow() {
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    emitSpark(1.6 - t * 3.0, 8.9 - t * 0.75, 5.2 + (Math.random() - 0.5) * 0.05,
      -2.2, -0.55, 0, 0.9 + Math.random() * 0.1, 0.95, 1, 0.9, 0.075);
  }
  audio.bell(1568, 0.05, 1.0);
  const saved = STORE.get('wish', '');
  const veil = openVeil(`
    <div class="wishbox">
      <button class="x" data-close style="position:absolute;top:12px;right:12px">×</button>
      <h3>${esc(S.cfg.roundWindowMessage || '看，有流星。')}</h3>
      <p>${esc(S.cfg.wishPrompt || '')}</p>
      <textarea id="wishInput" maxlength="120" placeholder="${esc(S.cfg.wishPlaceholder || '')}">${esc(saved)}</textarea>
      <div class="row"><button class="pill" data-close>再想想</button><button class="pill on" id="wishSave">收好愿望</button></div>
    </div>`);
  veil.querySelector('#wishSave').addEventListener('click', () => {
    const val = veil.querySelector('#wishInput').value.trim();
    STORE.set('wish', val);
    closeVeil();
    if (val) { toast(S.cfg.wishSaved); bubble('愿望收好了，下次来它还在。'); audio.bell(1568, 0.06, 1.1); }
  });
}
function fillSnowballs() {
  if (roam.state.snowballs >= 3) { toast('雪球已经装满啦（3 个），按 F 扔出去。'); return; }
  roam.setSnowballs(3);
  audio.noiseBurst(0.2, 0.14, 900, 0.7, 'bandpass', 0, 1.6);
  outdoor.puff(new THREE.Vector3(roam.state.pos.x, 0.4, roam.state.pos.z), [0xffffff, 0xd8e8ff], 10, { spread: 0.9, up: 1.0, life: 0.6, size: 0.26, grav: 5 });
  toast('抓了一捧雪球（3 / 3）。按 F，或者点右下角的「扔雪球」。');
}
function onSnowHit(id, pos) {
  outdoor.puff(pos, [0xffffff, 0xcfe4ff], 26, { spread: 2.4, up: 1.6, life: 0.7, size: 0.3, grav: 5 });
  audio.snowHit();
  if (id === 'Target0') { audio.bell(1568, 0.09, 1.3); audio.bell(2093, 0.05, 1.1, 0.08); toast('叮——正中铜铃！', 1800); }
  else if (id === 'Target1' || id === 'Snowman') { clickSnowman(); }
  else if (id === 'Target2') { audio.pop(); toast('姜饼人被你打中啦，它说：圣诞快乐！', 2200); }
}
function onSnowMiss(pos) {
  outdoor.puff(pos, [0xffffff, 0xd8e8ff], 14, { spread: 1.6, up: 1.0, life: 0.6, size: 0.28, grav: 5 });
  audio.noiseBurst(0.14, 0.12, 1100, 0.6, 'lowpass', 0, 2);
}
function makePostcard(customText = '', fromPostbox = false) {
  composer.render();
  const w = 1280, h = 720;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(renderer.domElement, 0, 0, w, h);
  const grad = g.createLinearGradient(0, h * 0.5, 0, h);
  grad.addColorStop(0, 'rgba(4,7,16,0)'); grad.addColorStop(1, 'rgba(4,7,16,.86)');
  g.fillStyle = grad; g.fillRect(0, h * 0.42, w, h * 0.58);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  if (customText) {
    const lines = [];
    let cur = '';
    for (const ch of customText) { cur += ch; if (g.measureText(cur).width > 620 || cur.length >= 22) { lines.push(cur); cur = ''; } }
    if (cur) lines.push(cur);
    g.font = '400 26px "Songti SC", "STSong", serif'; g.fillStyle = 'rgba(255,244,224,.95)';
    const startY = h - 150 - (lines.length - 1) * 38;
    lines.slice(0, 3).forEach((ln, i) => g.fillText(ln, 58, startY + i * 38));
    g.font = '400 18px "Songti SC", "STSong", serif'; g.fillStyle = 'rgba(243,214,162,.82)';
    g.fillText('FROM 肥肥的家 · WITH LOVE', 58, h - 54);
    g.font = '500 40px "Songti SC", "STSong", serif'; g.fillStyle = '#f3d6a2';
    g.fillText('雪夜暖屋', 56, h - 88);
  } else {
    g.fillStyle = '#f3d6a2';
    g.font = '500 46px "Songti SC", "STSong", serif';
    g.fillText('雪夜暖屋', 56, h - 86);
    g.font = '400 18px "Songti SC", "STSong", serif'; g.fillStyle = 'rgba(243,214,162,.82)';
    g.fillText('A WINTER HOUSE · MADE FOR FEIFEI', 58, h - 54);
  }
  const d = new Date();
  const ds = `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
  g.textAlign = 'right'; g.font = '400 18px Georgia, serif'; g.fillStyle = '#f3d6a2';
  g.fillText(ds, w - 56, h - 56);
  g.strokeStyle = 'rgba(232,184,109,.5)'; g.lineWidth = 1; g.strokeRect(28, 28, w - 56, h - 56);
  // 邮戳
  g.save(); g.translate(w - 120, h - 140); g.rotate(-0.2);
  g.strokeStyle = 'rgba(232,184,109,.75)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 46, 0, 7); g.stroke();
  g.beginPath(); g.arc(0, 0, 36, 0, 7); g.stroke();
  g.fillStyle = 'rgba(232,184,109,.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 13px Georgia, serif'; g.fillText('SNOW NIGHT', 0, -8); g.fillText('2026 · 12 · 25', 0, 10);
  g.restore();
  const a = document.createElement('a');
  a.download = `雪夜暖屋_明信片_${ds.replace(/\./g, '')}_${pad2(d.getHours())}${pad2(d.getMinutes())}.png`;
  a.href = c.toDataURL('image/png');
  a.click();
  if (fromPostbox) {
    S.postcards.push({ text: customText, date: ds });
    if (S.postcards.length > 8) S.postcards.shift();
    STORE.set('postcards', S.postcards);
    audio.paper(); audio.bell(1568, 0.05, 1.0);
    toast('盖好邮戳，寄出去啦。明信片已经存进下载文件夹。', 3200);
  } else {
    toast('明信片已经保存到你的下载文件夹。');
  }
}

// ---------------------------------------------------------------- roam hooks
function actLabel(act) {
  if (!act) return '';
  switch (act.type) {
    case 'photo': return act.blank ? `看看相框 ${pad2(act.idx)}（留给以后）` : `查看相框 ${pad2(act.idx)}`;
    case 'empty': return '放进一张照片';
    case 'note': return '拆开这封信';
    case 'music': return '打开唱片机';
    case 'fireworks': return '按下烟花按钮';
    case 'fireplace': return '往壁炉里添一把柴';
    case 'snowman': return '和雪人聊聊天';
    case 'treestar': return '摸摸树顶的星星';
    case 'bedlamp': return '开关床头灯';
    case 'roundwindow': return '对着圆窗许个愿';
    case 'pet': return act.who === 'dog' ? '摸摸小狗' : '摸摸小猫';
    case 'gift': return S.openedGifts.has(act.id) ? '再看看礼盒里的卡片' : '拆开礼盒';
    case 'snowpile': return roam && roam.state.snowballs >= 3 ? '雪球已经装满啦' : '抓一把雪球';
    case 'target': return '朝靶子扔个雪球';
    case 'sled': return '坐上雪橇滑下去';
    case 'sleigh': return S.openedGifts.has('G06') ? '看看礼物雪橇' : '拆开雪橇上的礼盒';
    case 'bellwall': return '摇响铃铛墙';
    case 'campfire': return '烤烤火';
    case 'igloo': return '钻进冰屋看看';
    case 'telescope': return '用望远镜看星空';
    case 'wishtree': return '写一块许愿牌';
    case 'treelight': return S.treeLit ? '看看亮着的大圣诞树' : '点亮大圣诞树';
    case 'bell': return '捡起小铃铛';
    case 'postbox': return '写一张明信片寄出去';
  }
  return '看看';
}
function actShort(act) {
  switch (act && act.type) {
    case 'note': return '读信';
    case 'gift': case 'sleigh': return '拆开';
    case 'wishtree': case 'roundwindow': return '许愿';
    case 'sled': return '坐下';
    case 'treelight': return '点灯';
    case 'snowpile': return '抓雪';
    case 'pet': return '摸摸';
    case 'telescope': return '看看';
    case 'bell': return '捡起';
    case 'postbox': return '寄信';
    case 'bellwall': return '摇铃';
    default: return '互动';
  }
}
function onRoamChange(active, mode) {
  if (active) {
    tween = null;
    controls.enabled = false;
    toggleFwPanel(false);
    $('rooms').classList.add('hidden');
    $('hud').querySelector('.tools').classList.add('hidden');
    $('roamBar').classList.remove('hidden');
    $('roamCross').classList.remove('hidden');
    $('roamTouch').classList.toggle('hidden', !isMobile);
    $('btnRoam').classList.add('on');
    $('roamViewState').textContent = mode === 'tp' ? '第三人称' : '第一人称';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  } else {
    controls.enabled = true;
    document.body.classList.remove('scope', 'warm');
    $('warmVeil').classList.remove('on'); $('warmTag').classList.remove('on');
    outdoor.setWarm(0);
    $('rooms').classList.remove('hidden');
    $('hud').querySelector('.tools').classList.remove('hidden');
    $('roamBar').classList.add('hidden');
    $('roamCross').classList.add('hidden');
    $('roamTouch').classList.add('hidden');
    $('btnRoam').classList.remove('on');
    const nr = nearestRoom(roam.getPos());
    setRoom(nr, 1.7);
    toast('已回到导览模式。想再走走，点右上角「漫游」。');
  }
}
function startRoam() {
  if (!S.entered || !S.introDone) return;
  if (!roam.active) roam.enter();
}

// ---------------------------------------------------------------- pick (orbit mode)
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (roam && roam.active) return; down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (e) => {
  if (roam && roam.active) { down = null; return; }
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y, dt = performance.now() - down.t;
  down = null;
  if (!S.entered || dx * dx + dy * dy > 64 || dt > 500) return;
  ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
  ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(hitList, false);
  if (!hits.length) return;
  handleAction(hits[0].object.userData.act || hits[0].object.parent?.userData?.act);
});
function handleAction(act) {
  if (!act) return;
  switch (act.type) {
    case 'photo': openPhoto(act.idx); break;
    case 'empty': openEmptyFrame(act.slot); break;
    case 'note': openNote(act.id); break;
    case 'music':
      if ($('musicPanel').classList.contains('hidden')) startMusic(audio.ctx ? audio.index : 0);
      else togglePlay();
      break;
    case 'fireworks':
      if (roam && roam.active) startShow({ delay: 1200 });
      else startShow();
      break;
    case 'fireplace': addFireLog(); break;
    case 'snowman': clickSnowman(); break;
    case 'treestar': clickTreeStar(); break;
    case 'bedlamp': toggleBedLamp(); break;
    case 'roundwindow': clickRoundWindow(); break;
    case 'pet': pet(act.who); break;
    case 'gift': openGift(act.id); break;
    case 'sleigh': openGift('G06'); break;
    case 'snowpile': fillSnowballs(); break;
    case 'target': {
      const tg = S.snowTargets.find((t) => t.id === 'Target' + act.idx);
      if (tg) onSnowHit(tg.id, tg.pos.clone());
      break;
    }
    case 'sled':
      if (roam && roam.active) roam.startSled();
      else { setRoom('exterior', 1.6); toast('想坐雪橇，就让小人走到左院雪坡上，对准雪橇按 E。', 3400); }
      break;
    case 'bellwall': playBellWall(); break;
    case 'campfire':
      outdoor.setWarm(1);
      outdoor.puff(new THREE.Vector3(-1.9, 0.9, -8.8), [0xffb060, 0xff6a2a], 26, { spread: 1.2, up: 2.2, life: 1.1, size: 0.14, grav: -0.8, kind: 1 });
      audio.crackle(0.1, 1.0, 0.05);
      bubble('篝火噼啪作响。坐下烤烤火吧——手冷的话，我借你捂。', 4200);
      break;
    case 'igloo':
      bubble('冰屋里比外面暖和多了：毛毯、坐垫，还有一盏小灯。', 4200);
      break;
    case 'telescope':
      if (roam && roam.active) roam.startLook();
      else { setRoom('backyard', 1.8); toast('想看星空，就让小人去后院观星台，对准望远镜按 E。', 3400); }
      break;
    case 'wishtree': openWishTag(); break;
    case 'treelight': lightTree(); break;
    case 'bell': collectBell(act.idx); break;
    case 'postbox': openPostbox(); break;
  }
}
function playBellWall() {
  for (let i = 0; i < 12; i++) setTimeout(() => audio.bellScale(i), i * 150);
  outdoor.puff(new THREE.Vector3(14.6, 1.6, 5.75), [0xffd27a, 0xfff0c8], 24, { spread: 1.6, up: 0.6, life: 1.0, size: 0.22, grav: -0.3, kind: 1 });
  toast('十二个铜铃，从低到高敲出了一整段音阶。', 2600);
}
function openEmptyFrame(slot) { S.emptyTarget = slot; $('fileInput').value = ''; $('fileInput').click(); toast('选一张照片，放进这个相框。', 2600); }
$('fileInput').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f || !S.emptyTarget) return;
  const reader = new FileReader();
  reader.onload = () => {
    const url = reader.result;
    STORE.set('empty_' + S.emptyTarget, url);
    applyEmptyFrame(S.emptyTarget, url);
    toast('放好了。这张照片，只属于这栋房子。');
  };
  reader.readAsDataURL(f);
});
function applyEmptyFrame(slot, url) {
  const o = S.photoObjs[slot]; if (!o) return;
  new THREE.TextureLoader().load(url, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    coverTexture(t, o.w / o.h);
    o.planeMat.map = t; o.planeMat.emissiveIntensity = 0.05; o.planeMat.needsUpdate = true;
    o.src = url;
  });
  o.src = url;
}

// ---------------------------------------------------------------- HUD wiring
function buildFwPanel() {
  const chips = $('fwChips'); chips.innerHTML = '';
  for (const t of BUILTIN_TEXTS) {
    const b = document.createElement('button'); b.className = 'pill'; b.textContent = t;
    b.addEventListener('click', () => fireText(t));
    chips.appendChild(b);
  }
  const loopBtn = document.createElement('button'); loopBtn.className = 'pill'; loopBtn.textContent = '循环文字';
  loopBtn.addEventListener('click', () => fireText(BUILTIN_TEXTS[0], { loop: true }));
  chips.appendChild(loopBtn);
  $('fwSend').addEventListener('click', () => {
    const v = $('fwInput').value.trim();
    if (!v) { $('fwInput').focus(); return; }
    fireText(v, { custom: true });
  });
  $('fwInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('fwSend').click(); });
  $('fwSmall').addEventListener('click', () => { toggleFwPanel(false); startBurst({ count: 4, duration: 2.6 }); });
  $('fwStop').addEventListener('click', () => stopFireworks());
  $('fwStart').addEventListener('click', () => startShow());
  $('fwClose').addEventListener('click', () => toggleFwPanel(false));
}
function buildUI() {
  const c = S.cfg;
  $('introTitle').innerHTML = esc(c.title || '雪夜暖屋').replace(/\s*·\s*/g, ' ·</span><br class="sm-only"><span class="seg">').replace(/^/, '<span class="seg">').replace(/<br class="sm-only"><span class="seg">$/, '</span>');
  $('introSub').textContent = c.subtitle || '';
  $('brandTitle').textContent = c.title || '雪夜暖屋';
  $('introLines').innerHTML = (c.intro || []).map((l) => `<p>${esc(l)}</p>`).join('');
  $('enterBtn').textContent = c.enterButton || '推门进屋';
  document.title = (c.title || '雪夜暖屋');

  const rooms = $('rooms');
  rooms.innerHTML = '';
  (c.rooms || []).forEach((r) => {
    const b = document.createElement('button');
    b.textContent = r.label; b.dataset.room = r.id;
    b.addEventListener('click', () => { if (r.id !== S.room) setRoom(r.id, 1.7); });
    rooms.appendChild(b);
  });
  updateProgressUI();
  buildTrackList();
  buildFwPanel();
  wireSeek();

  $('btnMusic').addEventListener('click', () => {
    if ($('musicPanel').classList.contains('hidden')) startMusic(audio.ctx ? audio.index : 0);
    else toggleMusicPanel(false);
  });
  const toggleMute = () => {
    audio.setMuted(!audio.muted);
    $('muteState').textContent = audio.muted ? '静' : '开';
    $('roamMuteState').textContent = audio.muted ? '静' : '开';
  };
  $('btnFireworks').addEventListener('click', () => toggleFwPanel());
  $('btnAlbum').addEventListener('click', openAlbum);
  $('btnPostcard').addEventListener('click', () => makePostcard('', false));
  $('btnMute').addEventListener('click', toggleMute);
  $('roamMute').addEventListener('click', toggleMute);
  $('musicClose').addEventListener('click', () => toggleMusicPanel(false));
  $('mPlay').addEventListener('click', togglePlay);
  $('mPrev').addEventListener('click', () => { audio.prev(); updateMusicUI(); });
  $('mNext').addEventListener('click', () => { audio.next(); updateMusicUI(); });
  audio.onState = updateMusicUI;

  $('btnRoam').addEventListener('click', startRoam);
  $('roamBtn').addEventListener('click', () => enterHouse(true));
  $('roamExit').addEventListener('click', () => roam.exit());
  $('roamView').addEventListener('click', () => roam.toggleView());
  $('enterBtn').addEventListener('click', () => enterHouse(false));
}
function setSnowUI(n) {
  S.snowballs = n;
  const c = $('roamSnowCnt'); if (c) c.textContent = String(n);
  const th = $('roamThrow'); const tc = $('roamThrowCnt');
  if (tc) tc.textContent = String(n);
  if (th) th.style.display = (isMobile && n > 0) ? 'block' : 'none';
}
async function enterHouse(withRoam = false) {
  if (S.entered) return;
  S.entered = true;
  const intro = $('intro'); intro.style.opacity = '0';
  setTimeout(() => { intro.classList.add('hidden'); S.introDone = true; }, 900);
  $('hud').classList.remove('hidden'); $('rooms').classList.remove('hidden');
  await audio.init(S.playlist.tracks || []);
  audio.resume();
  updateMusicUI();
  if (withRoam) {
    S.introDone = true;
    roam.enter();
  } else {
    setRoom('living', 3.0);
    setTimeout(() => bubble('欢迎回家。相框、信封、礼盒和院子里的小铃铛都可以点一点；想自己走走，就点右上角「漫游」。', 5600), 2400);
  }
}

// ---------------------------------------------------------------- animation loop
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  if (roam && roam.active) {
    roam.update(dt, t);
  } else {
    updateTween(dt);
    if (controls.enabled) controls.update();
  }
  updateDoor(dt);
  outdoor.update(dt, t);

  // 雪球 / 铃铛拾取（漫游时）
  if (roam && roam.active && !roam.state.blocked) {
    const p = roam.state.pos;
    for (let i = 1; i <= 12; i++) {
      if (S.bells.has(i) || !S.bellObjs[i]) continue;
      const b = S.bellObjs[i].home;
      const dx = p.x - b.x, dz = p.z - b.z, dy = (p.y + 1.0) - b.y;
      if (dx * dx + dz * dz + dy * dy * 0.55 < 1.45 * 1.45) collectBell(i);
    }
  }

  // 火焰
  const boost = 1 + S.fireBoost * 0.9;
  if (S.flames) {
    for (let i = 0; i < S.flames.length; i++) {
      const f = S.flames[i];
      const ph = i * 1.7;
      f.scale.set(1 + 0.12 * Math.sin(t * 11 + ph), (1 + 0.22 * Math.sin(t * 9 + ph) + 0.1 * Math.sin(t * 17 + ph * 2)) * boost, 1 + 0.12 * Math.cos(t * 12 + ph));
    }
  }
  if (S.fireBoost > 0) S.fireBoost = Math.max(0, S.fireBoost - dt * 0.22);
  const flick = 0.86 + 0.14 * Math.sin(t * 11.3) + 0.08 * Math.sin(t * 23.1 + 1.3) + 0.06 * Math.sin(t * 5.7);
  lights.fire.intensity = (LIGHTS.fire.i * flick * boost) * (S.finale && lightsBase ? 1.15 : 1);
  if (Math.random() < dt * 14) {
    emitSpark(-6.38 + (Math.random() - 0.5) * 0.35, 0.95 + Math.random() * 0.15, 0.5 + (Math.random() - 0.5) * 0.6,
      (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3, 1, 0.5 + Math.random() * 0.3, 0.15, 0.6 + Math.random() * 0.7, 0.045);
  }
  updateSparks(dt);

  // 信封轻晃 + 未读微光
  for (const id in S.noteObjs) {
    const n = S.noteObjs[id];
    n.mesh.rotation.z = 0.035 * Math.sin(t * 1.3 + n.phase);
    n.mesh.position.z = 0.012 + 0.004 * Math.sin(t * 1.8 + n.phase);
    if (!S.readNotes.has(id)) n.mat.emissiveIntensity = 0.16 + 0.1 * Math.sin(t * 2.4 + n.phase);
  }
  // 未发现相框微光呼吸
  const pulse = 0.14 + 0.08 * Math.sin(t * 2.2);
  for (const k in S.photoObjs) {
    const o = S.photoObjs[k];
    const isNum = !isNaN(parseInt(k, 10));
    if (isNum && S.discovered.has(parseInt(k, 10))) continue;
    if (!isNum && o.src) continue;
    o.planeMat.emissiveIntensity = isNum ? pulse : 0.24 + 0.12 * Math.sin(t * 2.6 + 1);
  }
  // 唱片机
  if (S.rpPlatter && audio.playing) S.rpPlatter.rotation.y -= dt * 2.2;
  if (S.arm && S.armHome) S.arm.rotation.z = lerp(S.arm.rotation.z, S.armHome.z + (audio.playing ? -0.2 : 0), 1 - Math.exp(-dt * 4));
  if (S.rpGlow) S.rpGlow.material.opacity = 0.28 + 0.16 * Math.sin(t * 2.0) + (audio.playing ? 0.2 : 0);
  if (S.fbGlow) S.fbGlow.material.opacity = 0.42 + 0.26 * Math.sin(t * 3.2);

  // 礼盒动画补间 + 盒内暖光
  for (let i = S.tweens.length - 1; i >= 0; i--) {
    const tw = S.tweens[i];
    tw.t += dt; const k = Math.min(1, tw.t / tw.dur);
    tw.fn(k);
    if (k >= 1) S.tweens.splice(i, 1);
  }
  for (const id in S.giftObjs) {
    const g = S.giftObjs[id];
    if (g.open) g.glow.material.opacity = 0.42 + 0.2 * Math.sin(t * 3.1 + g.top.x);
  }
  // 小狗 / 小猫
  if (S.dog) {
    const br = Math.sin(t * 2.0);
    S.dog.body.scale.set(S.dog.bodyHome.x, S.dog.bodyHome.y * (1 + br * 0.018), S.dog.bodyHome.z);
    updatePet(S.dog, dt, t);
    if (S.dog.tail && S.dog.tailHome) {
      const sp = S.dog.petT > 0 ? 15 : 3.4;
      S.dog.tail.rotation.y = S.dog.tailHome.y + Math.sin(t * sp) * (S.dog.petT > 0 ? 0.62 : 0.22);
      S.dog.tail.rotation.x = S.dog.tailHome.x + (S.dog.petT > 0 ? 0.25 : 0);
    }
  }
  if (S.cat) {
    const br = Math.sin(t * 1.25);
    S.cat.body.scale.set(S.cat.bodyHome.x, S.cat.bodyHome.y * (1 + br * 0.022), S.cat.bodyHome.z);
    updatePet(S.cat, dt, t);
    if (S.cat.tail && S.cat.tailHome) {
      S.cat.tail.rotation.y = S.cat.tailHome.y + Math.sin(t * (S.cat.petT > 0 ? 6 : 1.4)) * (S.cat.petT > 0 ? 0.35 : 0.08);
    }
  }
  // 圣诞树顶星（餐厅小树）
  if (S.star) {
    const b = S.starBoost;
    S.starMat.emissiveIntensity = 2.0 + 0.7 * Math.sin(t * 2.4) + b * 3.5;
    S.star.rotation.y += dt * (0.6 + b * 4);
    S.starGlow.material.opacity = 0.6 + 0.25 * Math.sin(t * 2.4) + b * 0.4;
    S.starGlow.scale.setScalar(1.0 + 0.15 * Math.sin(t * 2.4) + b * 0.8);
    if (S.starBoost > 0) S.starBoost = Math.max(0, S.starBoost - dt * 0.6);
  }
  // 床头灯（G04 之后保持调暗）
  const targetLamp = S.lampOn ? 1.7 : 0;
  lampLight.intensity = lerp(lampLight.intensity, targetLamp * (0.92 + 0.08 * Math.sin(t * 2.1)), 0.06);
  if (S.bedLampGlow) S.bedLampGlow.material.opacity = lerp(S.bedLampGlow.material.opacity, S.lampOn ? 0.55 : 0.0, 0.06);
  if (S.sleepy && lightsBase) lights.bedroom.intensity = lerp(lights.bedroom.intensity, lightsBase.pts.bedroom * (S.finale ? 0.08 : 0.42), 1 - Math.exp(-dt * 2));
  for (let i = 0; i < S.starGlows.length; i++) {
    const s = S.starGlows[i];
    if (!s.visible) continue;
    s.material.opacity = 0.45 + 0.3 * Math.sin(t * 2.2 + i * 1.1);
    s.scale.setScalar(0.85 + 0.2 * Math.sin(t * 2.2 + i * 1.1));
  }
  // 热可可热气
  if (S.cocoaMug && S.cocoaMug.visible && S.cocoaSteam) {
    S.cocoaSteam.forEach((s, i) => {
      const k = (t * 0.45 + i / 3) % 1;
      s.position.set(Math.sin(t * 1.3 + i * 2) * 0.02, 0.11 + k * 0.2, Math.cos(t * 1.1 + i) * 0.02);
      s.scale.setScalar(0.08 + k * 0.14);
      s.material.opacity = Math.sin(k * Math.PI) * 0.32;
    });
  }
  // 肥肥星
  if (S.feifeiStar && S.feifeiStar.visible) {
    const k = 0.5 + 0.5 * Math.sin(t * 2.3);
    S.feifeiStar.material.opacity = 0.7 + 0.3 * k;
    S.feifeiStar.scale.setScalar(5.0 + 1.2 * k);
    if (S.feifeiLabel) S.feifeiLabel.material.opacity = 0.65 + 0.35 * k;
  }
  // 许愿牌轻晃
  for (const w of S.wishTagMeshes) {
    w.mesh.rotation.z = 0.09 * Math.sin(t * 1.5 + w.phase);
    w.mesh.rotation.y = w.baseRy + 0.05 * Math.sin(t * 1.1 + w.phase);
  }
  // 铃铛微光
  for (let i = 1; i <= 12; i++) {
    const b = S.bellObjs[i];
    if (b && b.glow && b.glow.visible) b.glow.material.opacity = 0.3 + 0.2 * Math.sin(t * 2.6 + i * 1.3);
  }
  if (S.bellFlash > 0) {
    S.bellFlash -= dt;
    const k = Math.sin(t * 22) * 0.5 + 0.5;
    for (const g of sceneGlows) g.material.opacity = Math.min(1, g.userData.base + k * 0.5 * clamp(S.bellFlash, 0, 1));
  }
  // 雪人光
  if (S.snowmanGlow) S.snowmanGlow.material.opacity = lerp(S.snowmanGlow.material.opacity, 0.22 + 0.1 * Math.sin(t * 1.6), 0.05);

  // 光晕贴脸时自动变淡
  for (const g of sceneGlows) {
    if (S.bellFlash > 0) continue;
    const d = camera.position.distanceTo(g.position);
    g.material.opacity = g.userData.base * clamp((d - 1.4) / 6.5, 0.02, 1);
  }

  // 雪
  if (snow) {
    const p = snow.geometry.attributes.position.array;
    const n = p.length / 3;
    for (let i = 0; i < n; i++) {
      const vy = snowVel[i * 2], ph = snowVel[i * 2 + 1];
      p[i * 3 + 1] -= vy * dt;
      p[i * 3] += Math.sin(t * 0.6 + ph) * 0.25 * dt + 0.12 * dt;
      if (p[i * 3 + 1] < 0) { p[i * 3 + 1] = 26 + Math.random() * 4; p[i * 3] = (Math.random() - 0.5) * 64; p[i * 3 + 2] = (Math.random() - 0.5) * 64; }
      if (p[i * 3] > 32) p[i * 3] = -32;
    }
    snow.geometry.attributes.position.needsUpdate = true;
  }

  // 烟花 + 天空闪光染色
  fireworks.update(dt);
  const fl = fireworks.flashes.reduce((a, f) => a + f.light.intensity, 0);
  const sf = Math.min(1, fireworks.skyFlash);
  if ((fl > 1 || sf > 0.03) && !S.finale) {
    const c = fireworks.flashColor;
    const k = Math.max(Math.min(1, fl / 300), sf * 0.65);
    hemi.color.setRGB(lerp(0.23, c.r, k), lerp(0.32, c.g, k), lerp(0.53, c.b, k));
    hemi.intensity = (lightsBase ? lightsBase.hemi : 0.6) * (1 + sf * 0.9);
    moonLight.intensity = (lightsBase ? lightsBase.moon : 1.55) * (1 + sf * 1.0);
  } else if (!S.finale && lightsBase && (hemi.color.r !== 0.23 || Math.abs(hemi.intensity - lightsBase.hemi) > 0.01 || Math.abs(moonLight.intensity - lightsBase.moon) > 0.01)) {
    hemi.color.setHex(0x3a5288);
    hemi.intensity = lerp(hemi.intensity, lightsBase.hemi, 1 - Math.exp(-dt * 5));
    moonLight.intensity = lerp(moonLight.intensity, lightsBase.moon, 1 - Math.exp(-dt * 5));
  }

  // 音乐进度 + 歌词轮播
  let frac = 0, curDur = 0;
  if (audio.mode === 'tracks') {
    if (audio.audio.duration) { frac = audio.audio.currentTime / audio.audio.duration; curDur = audio.audio.duration; }
    else curDur = (audio.track && audio.track.dur) || 0;
  } else if (audio.mode === 'musicbox') {
    frac = audio.playing ? ((audio.boxStep % 16) / 16) : 0; curDur = 0;
  }
  if (!draggingSeek) {
    $('mBar').style.width = (clamp(frac, 0, 1) * 100).toFixed(2) + '%';
    $('mKnob').style.left = (clamp(frac, 0, 1) * 100).toFixed(2) + '%';
    $('mCur').textContent = fmtTime(frac * curDur);
  }
  if (audio.playing) {
    S.lyricT += dt;
    if (S.lyricT > 5.6) { S.lyricT = 0; S.lyricIdx++; renderLyric(); }
  }

  composer.render();
}
let draggingSeek = false;
$('mSeek').addEventListener('pointerdown', () => { draggingSeek = true; });
window.addEventListener('pointerup', () => { draggingSeek = false; });

// ---------------------------------------------------------------- resize
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  if (roam && roam.active) roam.applyFov();
  else if (!tween) camera.fov = vfovFor((ROOMS[S.room] || ROOMS.exterior).hfov);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.setSize(w, h);
}
window.addEventListener('resize', onResize);

// ---------------------------------------------------------------- boot
async function boot() {
  try {
    const [cfg, notes, playlist, photos] = await Promise.all([
      fetch('./config.json').then((r) => r.json()),
      fetch('./notes/notes.json').then((r) => r.json()).catch(() => ({ sign: 'zsc', notes: [] })),
      fetch('./music/playlist.json').then((r) => r.json()).catch(() => ({ tracks: [] })),
      fetch('./photos.json').then((r) => r.json()).catch(() => ({ total: 20, slots: [] })),
    ]);
    S.cfg = cfg; S.notes = notes || { sign: 'zsc', notes: [] }; S.playlist = playlist || { tracks: [] };
    S.photos = photos || { total: 20, slots: [] };
    if (!S.notes.sign) S.notes.sign = (cfg.finale && cfg.finale.signature) || 'zsc';
  } catch (e) {
    console.error('config load failed', e);
    S.cfg = { title: '雪夜暖屋', intro: [], rooms: [{ id: 'exterior', label: '屋外' }], photoCaptions: [] };
  }
  snapshotLights();
  await loadModels();
  $('loadBar').style.width = '82%';
  outdoor = createOutdoor({ scene, camera, audio, isMobile });
  outdoor.setTreeLit(S.treeLit, true);
  outdoor.hooks.onTreeTier = (i) => { audio.bellScale(i + 2); };
  outdoor.hooks.onSanta = () => { audio.bell(1568, 0.07, 1.2); audio.bell(2093, 0.05, 1.2, 0.18); toast('听——是铃铛声。Ho Ho Ho，肥肥圣诞快乐！', 5200); };
  outdoor.hooks.onSantaPass = () => { bubble('Ho Ho Ho，肥肥圣诞快乐！圣诞老人从屋顶上飞过去了。', 5200); };
  outdoor.setAuroraBoost(1);
  fireworks.onAct = (idx, label) => {
    showCaption(label, 3600);
    if (idx === 5) outdoor.setAuroraBoost(1.8);
    if (idx === 0) outdoor.setAuroraBoost(1.2);
  };
  fireworks.onText = (text) => { if (!S.fwLoop) showCaption(`文字烟花 · 「${text}」`, 4200); };
  fireworks.onWhoosh = (type, tApex, x) => {
    audio.whoosh(clamp(tApex * 0.9, 0.5, 1.6), 0, clamp(x / 18, -1, 1));
  };
  fireworks.onBurst = (rk) => {
    const pan = clamp(rk.x / 18, -1, 1);
    if (rk.type === 'text') {
      audio.boom(0.42, 0, 56, pan);
      audio.heartSfx();
      return;
    }
    const big = rk.type === 'heart' || rk.type === 'willow';
    audio.boom(big ? 0.36 : 0.26, 0, rk.type === 'willow' ? 52 : 64, pan);
    if (rk.type === 'heart') audio.heartSfx();
  };

  buildAnchors();
  buildInteractives();
  for (const w of S.wishTags) addWishTagMesh(w.text, w.slot ?? 0);

  roam = createRoam({
    scene, camera, canvas, isMobile, hitList,
    actionLabel: actLabel,
    actionShort: actShort,
    onAction: (act) => handleAction(act),
    onDoor: (open) => { if (open) audio.chime(); },
    onDoorAngle: (a) => { doorAngle = a; },
    onStep: (inside, surface) => { if (surface === 'ice') audio.skate(); else audio.step(inside); },
    onModeChange: onRoamChange,
    onToast: (msg) => toast(msg, 2800),
    canRoam: () => S.entered && S.introDone,
    isPanelOpen: () => !$('musicPanel').classList.contains('hidden') || !$('fwPanel').classList.contains('hidden'),
    getSnowTargets: () => S.snowTargets,
    onSnowHit: (id, pos) => onSnowHit(id, pos),
    onSnowMiss: (pos) => onSnowMiss(pos),
    onSnowballs: (n) => setSnowUI(n),
    onThrow: () => audio.throwSfx(),
    onFoot: (x, z, yaw, side) => outdoor.stamp(x, z, yaw, side),
    onBreath: (x, y, z, fx, fz) => {
      for (let i = 0; i < 5; i++) {
        outdoor.emit(x + (Math.random() - 0.5) * 0.05, y + (Math.random() - 0.5) * 0.04, z + (Math.random() - 0.5) * 0.05,
          fx * (0.7 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.18, 0.2 + Math.random() * 0.22, fz * (0.7 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.18,
          0xdfe9ff, 0.85 + Math.random() * 0.45, 0.2, -0.3, 0.95, 0);
      }
    },
    onSurface: (s) => { if (s === 'ice') audio.skate(); },
    onWarm: (on) => {
      document.body.classList.toggle('warm', on);
      $('warmVeil').classList.toggle('on', on);
      $('warmTag').classList.toggle('on', on);
      outdoor.setWarm(on ? 1 : 0);
      if (on) { toast('篝火边暖和了，手也不冷了。', 2600); audio.crackle(0.06, 0.8, 0.1); }
    },
    onLook: (on) => {
      document.body.classList.toggle('scope', on);
      if (on) { hideCaption(); toast('慢慢转一转：「肥肥星」在正前方，极光在左边，月亮在右下方。', 5200); }
    },
    lookTarget: () => new THREE.Vector3(20, 33, -50),
    onSled: () => { audio.sledSfx(); },
    onSledEnd: () => { audio.sparkle(); },
  });
  buildUI();
  setSnowUI(0);
  if (S.treeLit) { /* 已在 outdoor 中瞬间点亮 */ }

  // 预载照片（photos.json）
  const loader = new THREE.TextureLoader();
  const slots = S.photos.slots || [];
  await Promise.all(slots.map((slot) => new Promise((res) => {
    const o = S.photoObjs[slot.idx]; if (!o) return res();
    loader.load(slot.file, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      coverTexture(tex, o.w / o.h);
      o.planeMat.map = tex; o.planeMat.needsUpdate = true; o.src = slot.file;
      if (S.discovered.has(slot.idx)) o.planeMat.emissiveIntensity = 0.04;
      res();
    }, undefined, () => res());
  })));
  for (const slot of ['PhotoAnchor_Empty_1', 'PhotoAnchor_Empty_2']) {
    const saved = STORE.get('empty_' + slot, '');
    if (saved) applyEmptyFrame(slot, saved);
  }
  $('loadBar').style.width = '100%';

  setRoom('exterior', 0, true);
  onResize();
  animate();

  window.__gift = {
    THREE, scene, camera, S, setRoom, openPhoto, openNote, openAlbum, handleAction, openGift, collectBell, lightTree,
    fireworks, audio, renderer, controls, raycaster, enterHouse, startShow, fireText, startMusic, startBurst, makePostcard,
    get roam() { return roam; }, get outdoor() { return outdoor; }, get doorAngle() { return doorAngle; },
  };

  setTimeout(() => {
    const ld = $('loading'); ld.style.opacity = '0';
    setTimeout(() => ld.classList.add('hidden'), 800);
    $('intro').classList.remove('hidden');
  }, 500);
}
boot().catch((e) => { console.error(e); $('loadSub').textContent = '加载失败：' + e.message; });
