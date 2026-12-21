// 雪夜暖屋 · 户外环境与特效：极光 / 月亮 / 圣诞老人雪橇 / 雪地脚印 / 雪雾星屑粒子 / 大圣诞树点灯 / 篝火
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createOutdoor({ scene, camera, audio, isMobile = false }) {
  const hooks = {};
  const dummy = new THREE.Object3D();

  // ---------------------------------------------------------------- 月亮
  {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(110, 100, 10, 128, 128, 128);
    gr.addColorStop(0, '#fffdf4'); gr.addColorStop(0.72, '#f3ead2'); gr.addColorStop(1, '#d9cdb0');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = 'source-atop';
    const craters = [[86, 92, 22], [140, 80, 13], [160, 128, 26], [104, 150, 18], [176, 178, 12], [66, 142, 10], [122, 118, 8], [150, 190, 16]];
    for (const [x, y, r] of craters) {
      const cg = g.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
      cg.addColorStop(0, 'rgba(150,138,112,.55)'); cg.addColorStop(0.75, 'rgba(170,158,130,.35)'); cg.addColorStop(1, 'rgba(210,200,176,0)');
      g.fillStyle = cg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const moonMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false });
    const moonMesh = new THREE.Mesh(new THREE.CircleGeometry(3.6, 48), moonMat);
    moonMesh.position.set(-26, 31, -66);
    moonMesh.lookAt(0, 2, 0);
    scene.add(moonMesh);
    // 月晕
    const hc = document.createElement('canvas'); hc.width = hc.height = 128;
    const hg = hc.getContext('2d');
    const hgr = hg.createRadialGradient(64, 64, 0, 64, 64, 64);
    hgr.addColorStop(0, 'rgba(255,246,220,.55)'); hgr.addColorStop(0.4, 'rgba(220,230,255,.2)'); hgr.addColorStop(1, 'rgba(180,200,255,0)');
    hg.fillStyle = hgr; hg.fillRect(0, 0, 128, 128);
    const htex = new THREE.CanvasTexture(hc);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: htex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.scale.setScalar(20); halo.position.copy(moonMesh.position); halo.position.z -= 0.5;
    scene.add(halo);
  }

  // ---------------------------------------------------------------- 极光（两条缓慢流动的带）
  const auroraMats = [];
  {
    const mk = (w, h, colA, colB, pos, rotZ) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: {
          uTime: { value: 0 }, uBoost: { value: 1 },
          uColorA: { value: new THREE.Color(colA) }, uColorB: { value: new THREE.Color(colB) },
          uSeed: { value: Math.random() * 10 },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv; uniform float uTime, uBoost, uSeed; uniform vec3 uColorA, uColorB;
          void main(){
            float x = vUv.x, y = vUv.y;
            float sway = sin(x * 5.0 + uTime * 0.22 + uSeed) * 0.5 + 0.5;
            float rays = 0.42 + 0.58 * pow(0.5 + 0.5 * sin(x * 58.0 + sin(x * 7.0 + uTime * 0.28 + uSeed) * 3.2 + uTime * 0.55), 2.0);
            float rays2 = 0.6 + 0.4 * sin(x * 23.0 - uTime * 0.4 + uSeed * 2.0);
            float yb = y + (sway - 0.5) * 0.16;
            float band = smoothstep(0.02, 0.42, yb) * (1.0 - smoothstep(0.62, 0.98, yb));
            float edge = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x);
            float breathe = 0.62 + 0.38 * sin(uTime * 0.7 + x * 3.4 + uSeed);
            float a = band * rays * rays2 * edge * breathe * uBoost;
            vec3 col = mix(uColorA, uColorB, clamp(yb * 1.15 + 0.2 * sin(x * 8.0 + uTime * 0.2), 0.0, 1.0));
            col += vec3(0.25, 0.35, 0.3) * pow(rays, 3.0);
            gl_FragColor = vec4(col * (0.75 + 0.7 * rays), a * 0.62);
          }`,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), mat);
      m.position.set(pos[0], pos[1], pos[2]); m.rotation.z = rotZ || 0;
      m.renderOrder = -2;
      scene.add(m);
      auroraMats.push(mat);
      return m;
    };
    mk(120, 30, 0x2bffb4, 0x7a55ff, [0, 25, -62], 0.04);
    mk(90, 24, 0x3fe0ff, 0x5cff9a, [-26, 23, -58], -0.14);
    mk(80, 22, 0x6cffb0, 0xa25cff, [34, 27, -60], 0.18);
  }
  let auroraBoost = 1, auroraBoostTarget = 1;

  // ---------------------------------------------------------------- 圣诞老人雪橇
  const santa = new THREE.Group();
  const santaLegs = [];
  {
    const dark = new THREE.MeshStandardMaterial({ color: 0x6b2a20, roughness: 0.7, emissive: 0x35100c, emissiveIntensity: 0.6 });
    const deerMat = new THREE.MeshStandardMaterial({ color: 0x7a4a2e, roughness: 0.8, emissive: 0x2a150c, emissiveIntensity: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: 0xb8241e, roughness: 0.7, emissive: 0x5a0f0c, emissiveIntensity: 0.9 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.9, emissive: 0x554c40, emissiveIntensity: 0.5 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe8b86d, roughness: 0.35, metalness: 0.6, emissive: 0x6a4a1c, emissiveIntensity: 0.6 });
    const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

    // 雪橇（朝 +x 飞）
    const sleigh = new THREE.Group(); santa.add(sleigh);
    add(sleigh, new THREE.BoxGeometry(2.0, 0.62, 0.95), red, 0, 0, 0);
    add(sleigh, new THREE.BoxGeometry(0.16, 0.8, 0.95), red, 1.02, 0.16, 0).rotation.z = -0.5;
    add(sleigh, new THREE.BoxGeometry(0.14, 0.86, 0.95), red, -1.02, 0.2, 0);
    add(sleigh, new THREE.BoxGeometry(2.1, 0.08, 1.02), gold, 0, 0.33, 0);
    for (const sz of [-0.48, 0.48]) {
      add(sleigh, new THREE.BoxGeometry(2.3, 0.08, 0.08), gold, 0, -0.42, sz);
      add(sleigh, new THREE.BoxGeometry(0.08, 0.3, 0.08), gold, 0.95, -0.3, sz).rotation.z = 0.6;
      add(sleigh, new THREE.BoxGeometry(0.08, 0.3, 0.08), gold, -0.85, -0.3, sz).rotation.z = -0.5;
    }
    // 圣诞老人
    add(sleigh, new THREE.CapsuleGeometry(0.26, 0.34, 4, 10), red, -0.25, 0.72, 0);
    add(sleigh, new THREE.SphereGeometry(0.2, 14, 12), new THREE.MeshStandardMaterial({ color: 0xf7d6bd, roughness: 0.8, emissive: 0x4a3226, emissiveIntensity: 0.5 }), -0.2, 1.16, 0);
    add(sleigh, new THREE.SphereGeometry(0.16, 12, 10), white, -0.12, 1.02, 0).scale.set(0.9, 0.8, 1.05);
    const hat = add(sleigh, new THREE.ConeGeometry(0.2, 0.42, 12), red, -0.24, 1.42, 0); hat.rotation.z = 0.25;
    add(sleigh, new THREE.SphereGeometry(0.07, 10, 8), white, -0.34, 1.62, 0);
    add(sleigh, new THREE.BoxGeometry(0.5, 0.42, 0.7), dark, -0.85, 0.62, 0); // 礼物袋
    // 四只驯鹿
    const deerPos = [[2.3, 0.05, 0], [3.35, 0.15, -0.55], [3.35, 0.15, 0.55], [4.4, 0.25, 0]];
    for (const [dx, dy, dz] of deerPos) {
      const d = new THREE.Group(); d.position.set(dx, dy, dz); santa.add(d);
      const body = add(d, new THREE.CapsuleGeometry(0.15, 0.62, 4, 10), deerMat, 0, 0.1, 0); body.rotation.z = Math.PI / 2;
      const neck = add(d, new THREE.CapsuleGeometry(0.08, 0.3, 4, 8), deerMat, 0.44, 0.34, 0); neck.rotation.z = -0.65;
      add(d, new THREE.SphereGeometry(0.115, 12, 10), deerMat, 0.62, 0.56, 0).scale.set(1.25, 0.9, 0.9);
      add(d, new THREE.ConeGeometry(0.035, 0.16, 6), deerMat, 0.74, 0.6, 0).rotation.z = -1.3;
      for (const s of [-1, 1]) {
        const a1 = add(d, new THREE.CylinderGeometry(0.016, 0.022, 0.34, 5), gold, 0.56, 0.82, s * 0.06); a1.rotation.set(s * 0.35, 0, 0.35);
        const a2 = add(d, new THREE.CylinderGeometry(0.012, 0.016, 0.22, 5), gold, 0.64, 0.98, s * 0.14); a2.rotation.set(s * 0.6, 0, -0.2);
        const ear = add(d, new THREE.ConeGeometry(0.04, 0.12, 6), deerMat, 0.56, 0.66, s * 0.1); ear.rotation.set(s * 0.9, 0, 0);
      }
      for (const lx of [-0.28, 0.3]) {
        for (const s of [-1, 1]) {
          const leg = new THREE.Group(); leg.position.set(lx, -0.02, s * 0.11); d.add(leg);
          add(leg, new THREE.CylinderGeometry(0.035, 0.028, 0.42, 6), deerMat, 0, -0.21, 0);
          santaLegs.push({ leg, ph: Math.random() * 6.28, front: lx > 0 });
        }
      }
    }
    // 车头灯与暖光
    const lc = document.createElement('canvas'); lc.width = lc.height = 64;
    const lg = lc.getContext('2d'); const lgr = lg.createRadialGradient(32, 32, 0, 32, 32, 32);
    lgr.addColorStop(0, 'rgba(255,240,200,1)'); lgr.addColorStop(0.4, 'rgba(255,190,110,.5)'); lgr.addColorStop(1, 'rgba(255,150,80,0)');
    lg.fillStyle = lgr; lg.fillRect(0, 0, 64, 64);
    const ltex = new THREE.CanvasTexture(lc);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: ltex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    gl.scale.setScalar(5.5); gl.position.set(0.2, 0.8, 0); sleigh.add(gl);
    const nose = new THREE.Sprite(new THREE.SpriteMaterial({ map: ltex, color: 0xff4a3a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    nose.scale.setScalar(1.1); nose.position.set(5.05, 0.6, 0); santa.add(nose);
    const sl = new THREE.PointLight(0xffc27a, 0, 26, 2); sl.position.set(0.6, 1.2, 0); santa.add(sl);
    santa.userData.light = sl;
  }
  santa.visible = false;
  santa.scale.setScalar(1.35);
  scene.add(santa);
  const santaState = { active: false, t: 0, dur: 27, next: 0, announced: false };

  function startSanta() {
    if (santaState.active) return;
    santaState.active = true; santaState.t = 0; santaState.announced = false;
    santa.visible = true;
    santa.userData.light.intensity = 30;
    if (hooks.onSanta) hooks.onSanta();
  }
  function updateSanta(dt, t) {
    if (!santaState.active) {
      // 每 3 分钟左右自己飞过一次
      if (santaState.next > 0) {
        santaState.next -= dt;
        if (santaState.next <= 0) startSanta();
      }
      return;
    }
    santaState.t += dt;
    const k = santaState.t / santaState.dur;
    if (k >= 1) { santaState.active = false; santa.visible = false; santaState.next = 170 + Math.random() * 40; return; }
    const e = k;
    const x = lerp(-52, 52, e);
    const z = lerp(-34, -12, e);
    const y = 27 + Math.sin(e * Math.PI) * 6 + Math.sin(t * 2.2) * 0.45;
    santa.position.set(x, y, z);
    santa.rotation.z = Math.sin(t * 2.2) * 0.04 - Math.cos(e * Math.PI) * 0.06;
    santa.rotation.y = Math.atan2(-(-16), 104) * 0; // 朝 +x
    for (const L of santaLegs) L.leg.rotation.z = Math.sin(t * 9 + L.ph + (L.front ? 0 : 1.6)) * 0.6;
    if (!santaState.announced && k > 0.42) { santaState.announced = true; if (hooks.onSantaPass) hooks.onSantaPass(); }
  }

  // ---------------------------------------------------------------- 雪地脚印池
  const FOOT_N = 72;
  const footTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 96;
    const g = c.getContext('2d');
    const blob = (x, y, rx, ry, a) => {
      g.save(); g.translate(x, y); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, 0.1, 0, 0, 1);
      gr.addColorStop(0, `rgba(38,58,96,${a})`); gr.addColorStop(0.65, `rgba(52,76,120,${a * 0.8})`); gr.addColorStop(1, 'rgba(70,96,140,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
    };
    blob(32, 34, 17, 28, 0.72);   // 前掌
    blob(32, 78, 13, 14, 0.68);   // 后跟
    return new THREE.CanvasTexture(c);
  })();
  const feet = [];
  for (let i = 0; i < FOOT_N; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: footTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.3), mat);
    m.visible = false; m.renderOrder = 2;
    scene.add(m);
    feet.push({ mesh: m, mat, life: 0, max: 8 });
  }
  let footCursor = 0;
  function stamp(x, z, yaw, side = 1) {
    const f = feet[footCursor]; footCursor = (footCursor + 1) % FOOT_N;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    f.mesh.position.set(x + rx * side * 0.095, 0.022, z + rz * side * 0.095);
    f.mesh.rotation.set(-Math.PI / 2, 0, yaw);
    f.mesh.visible = true;
    f.life = f.max = 8;
    f.mat.opacity = 0.85;
  }
  function updateFeet(dt) {
    for (const f of feet) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) { f.mesh.visible = false; f.mat.opacity = 0; continue; }
      f.mat.opacity = 0.85 * clamp(f.life / 2.6, 0, 1);
    }
  }

  // ---------------------------------------------------------------- 雪雾 / 星屑 / 爱心 粒子池
  const PN = isMobile ? 380 : 640;
  const P = {
    max: PN, cursor: 0,
    pos: new Float32Array(PN * 3), vel: new Float32Array(PN * 3), col: new Float32Array(PN * 3),
    life: new Float32Array(PN), ml: new Float32Array(PN), size: new Float32Array(PN), bs: new Float32Array(PN),
    grav: new Float32Array(PN), drag: new Float32Array(PN), kind: new Uint8Array(PN), alpha: new Float32Array(PN),
  };
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(P.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(P.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(P.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vColor; varying float vAlpha;
        void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(0.1, -mv.z);
          vAlpha = alpha * smoothstep(0.3, 0.95, d); gl_PointSize = min(size * (320.0 / d), 92.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vColor; varying float vAlpha;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = pow(smoothstep(0.5, 0.0, d), 2.0); gl_FragColor = vec4(vColor * (1.0 + a), a * vAlpha); }`,
    });
    P.points = new THREE.Points(g, m); P.points.frustumCulled = false; P.points.renderOrder = 9;
    scene.add(P.points);
  }
  const tmpCol = new THREE.Color();
  function emit(x, y, z, vx, vy, vz, color, life, size, grav, drag, kind) {
    const i = P.cursor; P.cursor = (P.cursor + 1) % P.max;
    P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
    P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
    tmpCol.set(color);
    P.col[i * 3] = tmpCol.r; P.col[i * 3 + 1] = tmpCol.g; P.col[i * 3 + 2] = tmpCol.b;
    P.life[i] = P.ml[i] = life; P.bs[i] = size; P.size[i] = size; P.grav[i] = grav; P.drag[i] = drag; P.kind[i] = kind; P.alpha[i] = 1;
  }
  // 粒子团：o = {spread, up, life, size, grav, drag, kind, jitter}
  function puff(pos, color, n = 20, o = {}) {
    const spread = o.spread ?? 2.0, up = o.up ?? 1.4, life = o.life ?? 0.7, size = o.size ?? 0.28;
    const grav = o.grav ?? 6, drag = o.drag ?? 0.95, kind = o.kind ?? 0, jit = o.jitter ?? 0.1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u);
      const sp = spread * (0.3 + Math.random() * 0.7);
      emit(pos.x + (Math.random() - 0.5) * jit, pos.y + (Math.random() - 0.5) * jit, pos.z + (Math.random() - 0.5) * jit,
        Math.cos(a) * s * sp, u * sp * 0.8 + up, Math.sin(a) * s * sp,
        Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color,
        life * (0.6 + Math.random() * 0.7), size * (0.6 + Math.random() * 0.7), grav, drag, kind);
    }
  }
  function updateP(dt) {
    for (let i = 0; i < P.max; i++) {
      if (P.life[i] <= 0) { if (P.alpha[i] !== 0) { P.alpha[i] = 0; P.size[i] = 0; } continue; }
      P.life[i] -= dt;
      if (P.life[i] <= 0) { P.alpha[i] = 0; P.size[i] = 0; continue; }
      const k = P.life[i] / P.ml[i];
      const d = Math.pow(P.drag[i], dt * 60);
      P.vel[i * 3] *= d; P.vel[i * 3 + 1] = P.vel[i * 3 + 1] * d - P.grav[i] * dt; P.vel[i * 3 + 2] *= d;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
      P.alpha[i] = Math.pow(k, P.kind[i] === 1 ? 0.8 : 1.25) * (P.kind[i] === 1 ? (0.72 + 0.28 * Math.sin(P.life[i] * 26 + i)) : 1);
      P.size[i] = P.bs[i] * (P.kind[i] === 0 ? (0.6 + 0.9 * (1 - k)) : (0.5 + 0.5 * k));
    }
    const g = P.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.alpha.needsUpdate = true; g.attributes.size.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 大圣诞树点灯
  const tiers = [];
  for (let i = 0; i < 5; i++) {
    const node = scene.getObjectByName('OutTreeTier' + i);
    let mat = null;
    if (node) node.traverse((c) => { if (c.isMesh && c.material && /OutTreeGlow/.test(c.material.name || '')) mat = c.material; });
    if (!mat) mat = scene.getObjectByName('OutTreeTier' + i)?.material;
    tiers.push({ node, mat });
  }
  const starNode = scene.getObjectByName('OutTreeStar');
  const TREE = new THREE.Vector3(11.2, 0, 8.0);
  // 树顶星光晕
  const starGlow = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,244,210,1)'); gr.addColorStop(0.3, 'rgba(255,205,110,.6)'); gr.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.position.set(11.2, 6.66, 8.0); s.scale.setScalar(1.6); scene.add(s); return s;
  })();
  const treeLight = new THREE.PointLight(0xffc070, 0, 26, 2);
  treeLight.position.set(11.2, 4.4, 8.0); scene.add(treeLight);
  const tree = { lit: false, t: 0, prevTier: 0 };
  const treeStars = (() => {
    const count = isMobile ? 320 : 700;
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    const phase = new Float32Array(count), size = new Float32Array(count);
    const layers = [
      [1.62, 1.9, 2.05], [1.34, 1.8, 3.05], [1.06, 1.7, 4.0],
      [0.80, 1.55, 4.9], [0.52, 1.45, 5.75],
    ];
    const cGreen = new THREE.Color(0x58ff9a), cBlue = new THREE.Color(0x5ab7ff);
    const cRed = new THREE.Color(0xff4d5e), cGold = new THREE.Color(0xffd27a), cWhite = new THREE.Color(0xfff3d6);
    for (let i = 0; i < count; i++) {
      let x, y, z, c;
      if (i < count * 0.18) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 2.35;
        x = TREE.x + Math.cos(a) * r; z = TREE.z + Math.sin(a) * r; y = 0.045 + Math.random() * 0.10;
        c = Math.random() < 0.12 ? cWhite : cBlue;
      } else {
        const layer = layers[Math.floor(Math.random() * layers.length)];
        const a = Math.random() * Math.PI * 2;
        const radius = layer[0] * (0.16 + Math.pow(Math.random(), 0.72) * 0.92);
        x = TREE.x + Math.cos(a) * radius;
        z = TREE.z + Math.sin(a) * radius;
        y = layer[2] + (Math.random() - 0.5) * layer[1] * 0.56;
        const pick = Math.random();
        c = pick < 0.07 ? cRed : pick < 0.13 ? cGold : pick < 0.16 ? cWhite : cGreen;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      phase[i] = Math.random() * 6.283;
      size[i] = 1.4 + Math.random() * 1.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      uniforms: { uTime: { value: 0 }, uLit: { value: 0 } },
      vertexShader: `
        attribute float aPhase; attribute float aSize;
        uniform float uTime, uLit; varying vec3 vColor; varying float vAlpha;
        void main(){
          vColor = color;
          float tw = 0.58 + 0.42 * sin(uTime * 2.1 + aPhase);
          vAlpha = (0.16 + 0.84 * uLit) * tw;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (420.0 / max(1.0, -mv.z)) * (0.7 + 0.3 * uLit);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uLit; varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          float star = smoothstep(0.5, 0.0, d);
          float cross = smoothstep(0.08, 0.0, abs(p.x)) * smoothstep(0.5, 0.0, abs(p.y)) + smoothstep(0.08, 0.0, abs(p.y)) * smoothstep(0.5, 0.0, abs(p.x));
          float a = clamp(star * 0.55 + cross * 0.55, 0.0, 1.0) * vAlpha;
          gl_FragColor = vec4(vColor * (1.0 + 0.5 * uLit), a);
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 8; scene.add(pts);
    return pts;
  })();
  function setTreeLit(on, instant = false) {
    tree.lit = !!on;
    if (instant) { tree.t = tree.lit ? 5 : 0; tree.prevTier = Math.floor(tree.t); }
    treeStars.material.uniforms.uLit.value = tree.t / 5;
  }

  // ---------------------------------------------------------------- 篝火
  const flames = [];
  for (let i = 0; i < 4; i++) { const n = scene.getObjectByName('OutFire_Flame' + i); if (n) flames.push(n); }
  const firePos = new THREE.Vector3(-1.9, 0.8, -8.8);
  const fireLight = new THREE.PointLight(0xff7a33, 0, 18, 2);
  fireLight.position.copy(firePos); scene.add(fireLight);
  let warm = 0, warmTarget = 0;

  function update(dt, t) {
    for (const m of auroraMats) m.uniforms.uTime.value = t;
    auroraBoost += (auroraBoostTarget - auroraBoost) * (1 - Math.exp(-dt * 1.2));
    for (const m of auroraMats) m.uniforms.uBoost.value = auroraBoost;

    updateSanta(dt, t);
    updateFeet(dt);

    // 大圣诞树
    if (tree.lit && tree.t < 5) tree.t = Math.min(5, tree.t + dt * 1.25);
    else if (!tree.lit && tree.t > 0) tree.t = Math.max(0, tree.t - dt * 2.5);
    treeStars.material.uniforms.uTime.value = t;
    treeStars.material.uniforms.uLit.value = tree.t / 5;
    for (let i = 0; i < tiers.length; i++) {
      const { mat } = tiers[i];
      if (!mat) continue;
      const lit = clamp(tree.t - i, 0, 1);
      const base = 0.1 + 0.07 * Math.sin(t * 2.1 + i * 1.4);
      mat.emissiveIntensity = base + lit * (2.5 + 0.55 * Math.sin(t * 5.2 + i * 1.3));
    }
    const ti = Math.floor(tree.t + 1e-6);
    if (ti > tree.prevTier) {
      tree.prevTier = ti;
      if (hooks.onTreeTier) hooks.onTreeTier(ti - 1);
      puff(new THREE.Vector3(TREE.x, 1.9 + (ti - 1) * 0.95, TREE.z), [0xffd27a, 0xfff0c8], 22, { spread: 2.6, up: 0.6, life: 0.9, size: 0.3, grav: -0.4, kind: 1 });
    } else if (ti < tree.prevTier) tree.prevTier = ti;
    const starOn = clamp((tree.t - 4.4) / 0.6, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
    starGlow.material.opacity = 0.3 + 0.16 * pulse + starOn * (0.55 + 0.25 * pulse);
    starGlow.scale.setScalar(1.5 + 0.25 * pulse + starOn * (1.4 + 0.35 * pulse));
    if (starNode) { const s = 1 + starOn * 0.12 * Math.sin(t * 3.1); starNode.scale.setScalar(s); starNode.rotation.y = t * (0.25 + starOn * 0.6); }
    treeLight.intensity = (tree.t / 5) * (20 + 4 * Math.sin(t * 5.1));

    // 篝火
    warm += (warmTarget - warm) * (1 - Math.exp(-dt * 3.2));
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i], ph = i * 1.9;
      const s = 1 + warm * 0.35;
      f.scale.set(s * (1 + 0.1 * Math.sin(t * 10 + ph)), s * (1 + 0.24 * Math.sin(t * 9 + ph) + 0.1 * Math.sin(t * 17 + ph * 2)), s * (1 + 0.1 * Math.cos(t * 12 + ph)));
    }
    const flick = 0.82 + 0.14 * Math.sin(t * 11.1) + 0.08 * Math.sin(t * 23.3 + 1.1);
    fireLight.intensity = (6 + warm * 9) * flick;
    if (Math.random() < dt * (9 + warm * 14)) {
      emit(firePos.x + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.2, firePos.z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 0.5,
        Math.random() < 0.6 ? 0xffb060 : 0xff6a2a, 0.7 + Math.random() * 0.8, 0.09, -0.7, 0.985, 1);
    }
    updateP(dt);
  }

  return {
    hooks,
    update,
    puff, emit,
    stamp,
    startSanta,
    setTreeLit,
    get treeLit() { return tree.lit; },
    setWarm(v) { warmTarget = v; },
    setAuroraBoost(v) { auroraBoostTarget = v; },
    get warm() { return warm; },
    treePos: TREE,
    firePos,
    moonPos: new THREE.Vector3(-26, 31, -66),
  };
}
