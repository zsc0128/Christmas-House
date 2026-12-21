// 雪夜暖屋 · 漫游 2.0：第一人称 / 第三人称小人 + 室内外漫游
// 新增：雪地脚印、呵白气、打雪仗（F 投掷）、冰面滑行、雪橇滑道、篝火取暖、望远镜观星
// 碰撞数据来自 colliders.js（由 scripts/export_collision.py 从 Blender 模型自动导出）
import * as THREE from 'three';

const STEP = 0.26;        // 可迈上的最大台阶高度
const BODY_H = 1.74;      // 碰撞身高
const RADIUS = 0.22;      // 碰撞半径
const EYE = 1.56;         // 第一人称视点高度
const SUP_R = 0.13;       // 脚下支撑判定的外扩
const GRAVITY = 20;
const WALK = 2.45;
const RUN = 4.25;
const SENS = 0.00215;
const START = { x: 0, y: 0, z: 8.7, yaw: 0, pitch: -0.02 };

// 阁楼木梯（与 build_house.py 中的阁楼开口一致）
const LADDER = { x: 3.05, z: -1.14, baseY: 3.25, topY: 6.05, standZ: -0.84, exitZ: -1.50 };
// 前门（双开门，向外开启）
const DOOR = { x: 0, z: 4.98 };
// 左院冰场（Three 坐标：x -11.7..-5.5, z 5.8..9.4）
const ICE = { x0: -11.5, x1: -5.6, z0: 5.98, z1: 9.22 };   // 整块冰面（东侧留了入口）
// 后院篝火
const CAMP = { x: -1.9, z: -8.8 };
const STAIR = { x0: 1.55, x1: 2.55, z0: -0.55, z1: 3.35, minY: 0.5, maxY: 3.3 };
// 雪橇滑道：从雪坡顶一路滑进冰场
const SLED_PTS = [
  [-14.92, 1.44, 6.0], [-14.5, 1.2, 5.9], [-13.7, 0.8, 5.6], [-12.9, 0.42, 5.25], [-12.1, 0.14, 5.05],
  [-11.2, 0.02, 5.2], [-10.1, 0.02, 5.75], [-9.0, 0.02, 6.15], [-7.9, 0.02, 6.34],
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const $ = (id) => document.getElementById(id);

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

function boxOf(arr) {
  return arr.map((b) => ({ x0: b[0], x1: b[1], y0: b[2], y1: b[3], z0: b[4], z1: b[5] }));
}

// ---------------------------------------------------------------- 小人模型（全部用基础几何体拼出来）
function buildCharacter() {
  const mat = (color, rough = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
  const M = {
    coat: mat(0xb8382f, 0.9), fur: mat(0xf2e8d6, 0.95), skin: mat(0xf7d6bd, 0.78),
    hair: mat(0x4a2c1c, 0.72), leg: mat(0x2b2a33, 0.86), boot: mat(0x5c3a24, 0.72),
    gold: mat(0xe8b86d, 0.35, { metalness: 0.55 }), dark: mat(0x1b1512, 0.45), pink: mat(0xf29a94, 0.85),
  };
  const g = new THREE.Group();
  const add = (parent, geo, m, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh;
  };

  // 腿 + 雪地靴（枢轴在髋部）
  const legL = new THREE.Group(); legL.position.set(-0.085, 0.58, 0); g.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.085, 0.58, 0); g.add(legR);
  for (const L of [legL, legR]) {
    add(L, new THREE.CapsuleGeometry(0.055, 0.25, 4, 10), M.leg, 0, -0.17, 0);
    add(L, new THREE.CylinderGeometry(0.072, 0.078, 0.085, 12), M.fur, 0, -0.395, 0);
    const boot = add(L, new THREE.CapsuleGeometry(0.058, 0.11, 4, 10), M.boot, 0, -0.512, -0.035);
    boot.rotation.x = Math.PI / 2; boot.scale.set(1.05, 1, 0.92);
  }

  // 红色呢子大衣（枢轴在下摆，方便走路时轻微摆动）
  const torso = new THREE.Group(); torso.position.y = 0.56; g.add(torso);
  add(torso, new THREE.CylinderGeometry(0.165, 0.238, 0.58, 22), M.coat, 0, 0.29, 0);
  add(torso, new THREE.CylinderGeometry(0.246, 0.252, 0.075, 22), M.fur, 0, 0.03, 0);   // 下摆毛边
  add(torso, new THREE.CylinderGeometry(0.148, 0.185, 0.065, 18), M.fur, 0, 0.585, 0);  // 领口毛边
  for (let i = 0; i < 3; i++) {
    const y = 0.2 + i * 0.11, r = 0.24 - 0.1293 * y;
    add(torso, new THREE.SphereGeometry(0.021, 10, 8), M.gold, 0, y, -(r + 0.004));
  }

  // 手臂（枢轴在肩部）
  const armL = new THREE.Group(); armL.position.set(-0.195, 1.06, 0); g.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.195, 1.06, 0); g.add(armR);
  for (const [A, s] of [[armL, -1], [armR, 1]]) {
    const sleeve = add(A, new THREE.CapsuleGeometry(0.052, 0.25, 4, 10), M.coat, s * 0.018, -0.165, 0);
    sleeve.rotation.z = s * 0.09;
    add(A, new THREE.SphereGeometry(0.06, 12, 10), M.fur, s * 0.042, -0.355, 0);
    A.rotation.z = s * 0.1;
  }

  // 头（面朝 -Z）
  const head = new THREE.Group(); head.position.y = 1.29; g.add(head);
  add(head, new THREE.SphereGeometry(0.148, 24, 18), M.skin, 0, 0, -0.014);
  const hair = add(head, new THREE.SphereGeometry(0.16, 24, 18), M.hair, 0, 0.022, 0.03); hair.scale.set(1.0, 0.98, 1.0);
  add(head, new THREE.SphereGeometry(0.072, 16, 12), M.hair, 0, 0.15, 0.088);            // 丸子头
  add(head, new THREE.SphereGeometry(0.032, 10, 8), M.coat, 0, 0.1, 0.145);              // 红色发绳
  const bangs = add(head, new THREE.SphereGeometry(0.115, 18, 12), M.hair, 0, 0.086, -0.068); bangs.scale.set(1.25, 0.52, 0.62);
  for (const s of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.019, 10, 8), M.dark, s * 0.052, 0.005, -0.14);
    const cheek = add(head, new THREE.SphereGeometry(0.025, 10, 8), M.pink, s * 0.09, -0.036, -0.108); cheek.scale.set(1, 0.7, 0.5);
  }

  // 奶白色围巾
  const scarf = add(g, new THREE.TorusGeometry(0.118, 0.05, 10, 24), M.fur, 0, 1.135, 0); scarf.rotation.x = Math.PI / 2;
  const tail = add(g, new THREE.BoxGeometry(0.08, 0.3, 0.035), M.fur, 0.085, 0.985, -0.168); tail.rotation.set(0.1, 0, -0.08);
  const tail2 = add(g, new THREE.BoxGeometry(0.075, 0.2, 0.035), M.fur, -0.07, 1.03, -0.172); tail2.rotation.set(0.12, 0, 0.12);

  // 随身的一点暖光，夜里也能看清她
  const glow = new THREE.PointLight(0xffd9a8, 1.0, 3.0, 2); glow.position.set(0, 1.55, 0.75); g.add(glow);

  g.visible = false;
  return { group: g, legL, legR, armL, armR, torso, head, tail, tail2 };
}

// ---------------------------------------------------------------- 漫游引擎
export function createRoam(opts) {
  const { scene, camera, canvas, isMobile } = opts;
  const hooks = opts; // 回调：actionLabel / actionShort / onAction / onDoor / onDoorAngle / onStep / onModeChange / onToast / canRoam ...
  const solid = boxOf(window.GIFT_COLLIDERS || []);
  const guides = boxOf(window.GIFT_GUIDES || []);
  const all = solid.concat(guides);
  const isTouch = !!isMobile;
  const char = buildCharacter();
  let charNear = false;
  scene.add(char.group);

  const state = {
    active: false, mode: 'fp',
    pos: new THREE.Vector3(START.x, START.y, START.z), yaw: START.yaw, pitch: START.pitch,
    vy: 0, onGround: true, eyeY: EYE, walkPhase: 0, moveAmt: 0, speed: 0, stepAcc: 0,
    velX: 0, velZ: 0, onIce: false, warm: 0, warmOn: false,
    target: null, ladder: null, climb: null, sled: null, look: null,
    onStairs: false,
    snowballs: 0, balls: [], breathT: 1.2, footAcc: 0, footSide: 1,
    doorOpen: false, doorAngle: 0, blocked: false, locked: false, freePointer: false,
  };
  const keys = new Set();
  const joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
  let lookTouch = null;
  let mouse = null;
  let scanT = 0, hintTimer = 0, lastBlocked = false;
  const anim = { phase: 0, blend: 0, air: 0 };

  const ray = new THREE.Raycaster();
  const center = new THREE.Vector2(0, 0);
  const DOOR_BOX = { x0: -0.82, x1: 0.82, y0: 0.45, y1: 2.65, z0: 4.92, z1: 5.05 };
  const sledCurve = new THREE.CatmullRomCurve3(SLED_PTS.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.25);

  // ------------------------------------------------------------ 雪球模型池
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.92, metalness: 0, emissive: 0x8fb0e0, emissiveIntensity: 0.18 });
  const ballPool = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), snowMat);
    m.visible = false; m.castShadow = true; scene.add(m); ballPool.push(m);
  }

  // ------------------------------------------------------------ 碰撞 / 地面
  function circleHits(b, x, z, r) {
    const cx = Math.max(b.x0, Math.min(x, b.x1));
    const cz = Math.max(b.z0, Math.min(z, b.z1));
    const dx = x - cx, dz = z - cz;
    return dx * dx + dz * dz < r * r;
  }
  function blockedAt(x, z, feet) {
    const lo = feet + STEP + 0.001, hi = feet + BODY_H;
    for (const b of solid) {
      if (b.y1 <= lo || b.y0 >= hi) continue;
      if (circleHits(b, x, z, RADIUS)) return true;
    }
    for (const b of guides) {
      if (b.y1 <= lo || b.y0 >= hi) continue;
      if (circleHits(b, x, z, RADIUS)) return true;
    }
    if (state.doorAngle < 0.55 && feet < 2.6) {
      if (DOOR_BOX.y1 > lo && DOOR_BOX.y0 < hi && circleHits(DOOR_BOX, x, z, RADIUS)) return true;
    }
    return false;
  }
  function supportY(x, z, feet) {
    let best = 0;
    const lim = feet + STEP + 0.001;
    for (const b of solid) {
      if (b.y1 > lim || b.y1 <= best) continue;
      if (x < b.x0 - SUP_R || x > b.x1 + SUP_R || z < b.z0 - SUP_R || z > b.z1 + SUP_R) continue;
      best = b.y1;
    }
    return best;
  }
  function pointBlocked(x, y, z) {
    if (y < 0.22) return true;
    for (const b of all) {
      if (b.y1 <= state.pos.y + 0.28) continue;
      if (state.onStairs
          && b.x0 >= STAIR.x0 - 0.05 && b.x1 <= STAIR.x1 + 0.05
          && b.z0 >= STAIR.z0 - 0.2 && b.z1 <= STAIR.z1 + 0.2
          && b.y1 <= 3.35) continue;
      if (x > b.x0 - 0.17 && x < b.x1 + 0.17 && z > b.z0 - 0.17 && z < b.z1 + 0.17 && y > b.y0 - 0.04 && y < b.y1 + 0.18) return true;
    }
    return false;
  }
  function rayBox(o, d, b) {
    let tmin = 0, tmax = Infinity;
    const axes = [[o.x, d.x, b.x0, b.x1], [o.y, d.y, b.y0, b.y1], [o.z, d.z, b.z0, b.z1]];
    for (const [oc, dc, lo, hi] of axes) {
      if (Math.abs(dc) < 1e-8) { if (oc < lo || oc > hi) return Infinity; continue; }
      let t1 = (lo - oc) / dc, t2 = (hi - oc) / dc;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
    return tmin;
  }
  function occluded(o, d, dist) {
    for (const b of solid) { const t = rayBox(o, d, b); if (t < dist - 0.09) return true; }
    return false;
  }
  function inIce(x, z) {
    return x > ICE.x0 && x < ICE.x1 && z > ICE.z0 && z < ICE.z1;
  }
  function isIndoors(p) { return p.y > 0.3 && Math.abs(p.x) < 7.05 && p.z > -4.1 && p.z < 4.95; }

  // ------------------------------------------------------------ 相机 FOV
  function applyFov() {
    if (state.look) return;
    const asp = camera.aspect;
    let fov;
    if (state.mode === 'fp') fov = asp < 0.8 ? 80 : 68;
    else fov = asp < 0.8 ? 74 : 60;
    camera.fov = fov; camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ 提示 UI
  function setPrompt(text, active = true, short = '互动') {
    const pt = $('roamPrompt'), cross = $('roamCross'), act = $('roamAct');
    if (!pt) return;
    if (text && active) {
      pt.querySelector('.key').textContent = isTouch ? '点' : (state.look ? 'E' : 'E');
      $('roamPromptText').textContent = text;
      pt.classList.add('show'); cross.classList.add('on');
      if (act) { act.classList.add('on'); if (!isTouch) act.textContent = short; }
    } else {
      pt.classList.remove('show'); cross.classList.remove('on');
      if (act) { act.classList.remove('on'); act.textContent = '互动'; }
    }
  }
  function showHint(text, ms = 4200) {
    const h = $('roamHint'); if (!h) return;
    if (!text) { h.classList.remove('show'); return; }
    h.innerHTML = text; h.classList.add('show');
    clearTimeout(hintTimer);
    if (ms > 0) hintTimer = setTimeout(() => h.classList.remove('show'), ms);
  }
  const HINT_FULL = 'W A S D 移动 · 鼠标环视 · Shift 快走 · E 互动 · F 扔雪球 · V 切换视角 · Esc 退出';
  const HINT_LOCK = '点击画面 · 用鼠标环视（再点一下目标互动）';
  const HINT_TOUCH = '左侧拖动移动 · 右侧拖动环视 · 点一下画面互动';

  // ------------------------------------------------------------ 目标扫描
  function scanTarget() {
    state.target = null; state.ladder = null;
    if (state.blocked) { setPrompt(null); return; }
    ray.setFromCamera(center, camera);
    const hits = ray.intersectObjects(opts.hitList, false);
    if (hits.length && hits[0].distance < 3.4) {
      const h = hits[0];
      const act = h.object.userData.act || h.object.parent?.userData?.act;
      if (act && !occluded(ray.ray.origin, ray.ray.direction, h.distance)) state.target = act;
    }
    if (!state.target && !state.climb) {
      const dStand = Math.hypot(state.pos.x - LADDER.x, state.pos.z - LADDER.standZ);
      const dExit = Math.hypot(state.pos.x - LADDER.x, state.pos.z - LADDER.exitZ);
      if (Math.abs(state.pos.y - LADDER.baseY) < 0.3 && dStand < 1.25) state.ladder = 'up';
      else if (Math.abs(state.pos.y - LADDER.topY) < 0.3 && dExit < 0.95) state.ladder = 'down';
    }
    if (state.target) {
      const label = (hooks.actionLabel && hooks.actionLabel(state.target)) || '看看';
      const short = (hooks.actionShort && hooks.actionShort(state.target)) || '互动';
      setPrompt(label, true, short);
    } else if (state.ladder) {
      setPrompt(state.ladder === 'up' ? '顺着木梯爬上阁楼' : '顺着木梯爬回二楼', true, '爬梯');
    } else setPrompt(null);
  }

  // ------------------------------------------------------------ 互动
  function interact() {
    if (!state.active || state.blocked) return;
    if (state.look) { exitLook(); return; }
    if (state.sled) return;
    if (state.climb) return;
    if (state.target) {
      const act = state.target;
      if (hooks.onAction) hooks.onAction(act);
      // 打开了弹层就把鼠标交还给用户
      setTimeout(() => { if ($('veil') && document.pointerLockElement) document.exitPointerLock(); }, 20);
      return;
    }
    if (state.ladder === 'up') startClimb('up');
    else if (state.ladder === 'down') startClimb('down');
  }

  // ------------------------------------------------------------ 雪球
  function setSnowballs(n) {
    state.snowballs = clamp(n | 0, 0, 3);
    hooks.onSnowballs && hooks.onSnowballs(state.snowballs);
  }
  function throwSnowball() {
    if (!state.active || state.blocked || state.look || state.climb || state.sled) return false;
    if (state.snowballs <= 0) {
      hooks.onToast && hooks.onToast('手里没有雪球了，去雪堆旁按 E 抓一把。');
      return false;
    }
    const mesh = ballPool.find((m) => !m.visible) || ballPool[0];
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const origin = camera.position.clone().addScaledVector(dir, 0.42).addScaledVector(right, 0.16);
    origin.y -= 0.12;
    const vel = dir.clone().multiplyScalar(11.6).add(new THREE.Vector3(0, 1.1, 0));
    mesh.position.copy(origin); mesh.visible = true; mesh.scale.setScalar(1);
    state.balls.push({ mesh, vel, life: 5, spin: (Math.random() - 0.5) * 12 });
    setSnowballs(state.snowballs - 1);
    hooks.onThrow && hooks.onThrow();
    return true;
  }
  function updateBalls(dt) {
    if (!state.balls.length) return;
    const targets = (hooks.getSnowTargets && hooks.getSnowTargets()) || [];
    for (let i = state.balls.length - 1; i >= 0; i--) {
      const b = state.balls[i];
      b.life -= dt;
      b.vel.y -= 12 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.rotation.x += b.spin * dt; b.mesh.rotation.z += b.spin * 0.6 * dt;
      const p = b.mesh.position;
      let hit = false;
      for (const tg of targets) {
        if (p.distanceTo(tg.pos) < (tg.r || 0.42) + 0.2) {
          hit = true;
          hooks.onSnowHit && hooks.onSnowHit(tg.id, p.clone());
          break;
        }
      }
      if (!hit && (p.y <= 0.07 || b.life <= 0 || Math.abs(p.x) > 30 || Math.abs(p.z) > 30)) {
        hit = true;
        hooks.onSnowMiss && hooks.onSnowMiss(new THREE.Vector3(p.x, Math.max(0.05, p.y), p.z));
      }
      if (hit) { b.mesh.visible = false; state.balls.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------ 爬梯子
  function startClimb(dir) {
    state.onStairs = false;
    const from = state.pos.clone();
    const base = new THREE.Vector3(LADDER.x, LADDER.baseY, LADDER.standZ);
    const onL = new THREE.Vector3(LADDER.x, LADDER.baseY, LADDER.z);
    const topL = new THREE.Vector3(LADDER.x, LADDER.topY, LADDER.z);
    const exit = new THREE.Vector3(LADDER.x, LADDER.topY, LADDER.exitZ);
    const segs = dir === 'up'
      ? [{ a: from, b: base, dur: 0.5, climb: false }, { a: onL, b: topL, dur: 1.85, climb: true }, { a: topL, b: exit, dur: 0.45, climb: false }]
      : [{ a: from, b: exit, dur: 0.45, climb: false }, { a: exit, b: onL, dur: 1.85, climb: true }, { a: onL, b: base, dur: 0.45, climb: false }];
    state.climb = { dir, segs, idx: 0, t: 0, time: 0, climbing: false };
    state.target = null; state.ladder = null; state.vy = 0;
    setPrompt(null);
  }
  function updateClimb(dt) {
    const c = state.climb; if (!c) return;
    c.time += dt; c.t += dt;
    let seg = c.segs[c.idx];
    while (seg && c.t >= seg.dur) { c.t -= seg.dur; c.idx++; seg = c.segs[c.idx]; }
    if (!seg) { finishClimb(); return; }
    const k = ease(clamp(c.t / seg.dur, 0, 1));
    state.pos.lerpVectors(seg.a, seg.b, k);
    c.climbing = seg.climb;
    state.yaw = lerpAngle(state.yaw, c.dir === 'up' ? 0 : Math.PI, 1 - Math.exp(-dt * 7));
    let pT = 0;
    if (seg.climb) pT = c.dir === 'up' ? 0.5 : -0.42;
    else if (c.idx === 0) pT = c.dir === 'up' ? 0.3 : -0.3;
    state.pitch = lerp(state.pitch, pT, 1 - Math.exp(-dt * 4));
    if (c.idx === c.segs.length - 1 && c.t >= seg.dur - 1e-4) finishClimb();
  }
  function finishClimb() {
    const c = state.climb; if (!c) return;
    state.onStairs = false;
    state.pos.copy(c.segs[c.segs.length - 1].b);
    state.vy = 0; state.onGround = true; state.eyeY = state.pos.y + EYE;
    state.climb = null;
    state.yaw = c.dir === 'up' ? Math.PI / 2 : Math.PI;   // 上到阁楼后转向走廊（-x 方向），正对圆窗小屋
    state.pitch = c.dir === 'up' ? -0.1 : 0;
    if (hooks.onToast) hooks.onToast(c.dir === 'up' ? '到阁楼了。沿着走廊往前走，尽头是圆窗小屋。' : '回到二楼了。');
  }

  // ------------------------------------------------------------ 雪橇
  function startSled() {
    if (state.sled || state.climb || state.look || !state.active) return;
    state.onStairs = false;
    state.sled = { t: 0, dur: 4.8, camInit: false };
    state.velX = state.velZ = 0; state.vy = 0;
    setPrompt(null);
    hooks.onSled && hooks.onSled();
  }
  function updateSled(dt) {
    const s = state.sled; if (!s) return;
    s.t += dt;
    const k = clamp(s.t / s.dur, 0, 1);
    const ke = 1 - Math.pow(1 - k, 2.1);
    const p = sledCurve.getPoint(ke);
    const tg = sledCurve.getTangent(ke).normalize();
    state.pos.copy(p);
    state.yaw = Math.atan2(-tg.x, -tg.z);
    state.speed = 6 * (1 - k * 0.6);
    state.moveAmt = 0.6;
    // 镜头：跟在雪橇后上方
    const back = tg.clone().multiplyScalar(-3.3);
    const want = p.clone().add(back); want.y += 1.55;
    if (!s.camInit) { camera.position.copy(want); s.camInit = true; }
    camera.position.lerp(want, 1 - Math.exp(-dt * 5));
    const lookAt = p.clone().addScaledVector(tg, 1.8); lookAt.y += 0.7;
    camera.lookAt(lookAt);
    camera.updateMatrixWorld();
    if (k >= 1) {
      state.sled = null;
      state.pos.set(-7.9, 0.02, 6.34);
      state.yaw = -Math.PI / 2; state.pitch = -0.04;
      state.velX = 0; state.velZ = 0; state.eyeY = state.pos.y + EYE;
      applyFov();
      hooks.onToast && hooks.onToast('滑到冰场边啦！站起来，再滑一圈也行。');
      hooks.onSledEnd && hooks.onSledEnd();
    }
  }

  // ------------------------------------------------------------ 望远镜
  function startLook() {
    if (state.look || !state.active) return;
    const tgt = (hooks.lookTarget && hooks.lookTarget()) || new THREE.Vector3(-26, 31, -66);
    const eye = new THREE.Vector3(state.pos.x, state.eyeY, state.pos.z);
    const d = tgt.clone().sub(eye);
    const yaw = Math.atan2(-d.x, -d.z);
    const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    state.look = { fov: 23, yaw, pitch, savedYaw: state.yaw, savedPitch: state.pitch, t: 0 };
    hooks.onLook && hooks.onLook(true);
    setPrompt('移动鼠标看看星空 · 按 E 退出望远镜', true, '退出');
  }
  function exitLook() {
    if (!state.look) return;
    state.yaw = state.look.savedYaw; state.pitch = state.look.savedPitch;
    state.look = null;
    hooks.onLook && hooks.onLook(false);
    applyFov();
    setPrompt(null);
  }
  function updateLook(dt) {
    const L = state.look; if (!L) return;
    L.t += dt;
    let ax = 0, ay = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ay += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ay -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ax += 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ax -= 1;
    L.yaw += ax * dt * 0.5; L.pitch = clamp(L.pitch + ay * dt * 0.4, -1.15, 1.3);
    state.yaw = L.yaw; state.pitch = L.pitch;
    camera.position.set(state.pos.x, state.eyeY, state.pos.z);
    camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    const fov = lerp(camera.fov, L.fov, 1 - Math.exp(-dt * 4));
    if (Math.abs(fov - camera.fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  // ------------------------------------------------------------ 行走
  function updatePlayer(dt) {
    let fwd = 0, str = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) str += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) str -= 1;
    fwd += joy.y; str += joy.x;
    const mag = Math.hypot(fwd, str);
    if (mag > 1) { fwd /= mag; str /= mag; }
    const onStairs = state.pos.y >= STAIR.minY && state.pos.y <= STAIR.maxY
      && state.pos.x >= STAIR.x0 && state.pos.x <= STAIR.x1
      && state.pos.z >= STAIR.z0 && state.pos.z <= STAIR.z1;
    state.onStairs = onStairs;
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const spd = run ? RUN : WALK;
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
    let dx = (fx * fwd + rx * str) * spd, dz = (fz * fwd + rz * str) * spd;
    if (onStairs) {
      dx *= 0.72; dz *= 0.72;
      const centerX = (STAIR.x0 + STAIR.x1) * 0.5;
      if (state.pos.x < centerX - 0.10) dx += 0.72;
      else if (state.pos.x > centerX + 0.10) dx -= 0.72;
    }
    const wasIce = state.onIce;
    const onIce = state.pos.y < 0.2 && inIce(state.pos.x, state.pos.z);
    if (onIce !== state.onIce) {
      state.onIce = onIce;
      hooks.onSurface && hooks.onSurface(onIce ? 'ice' : 'snow');
    }
    // 冰面：惯性大、转向慢；普通地面：跟手
    const acc = onIce ? 1 - Math.exp(-dt * 1.35) : 1 - Math.exp(-dt * 16);
    state.velX += (dx - state.velX) * acc;
    state.velZ += (dz - state.velZ) * acc;
    if (onIce && mag < 0.05) {
      // 冰面摩擦很小
      const fr = Math.exp(-dt * 0.32);
      state.velX *= fr; state.velZ *= fr;
    }
    const mx = state.velX * dt, mz = state.velZ * dt;
    const ox = state.pos.x, oz = state.pos.z;
    const dist = Math.hypot(mx, mz);
    if (dist > 1e-6) {
      const n = Math.max(1, Math.ceil(dist / 0.06));
      for (let i = 0; i < n; i++) {
        const sx = mx / n, sz = mz / n;
        if (!blockedAt(state.pos.x + sx, state.pos.z, state.pos.y)) state.pos.x += sx; else state.velX *= 0.3;
        if (!blockedAt(state.pos.x, state.pos.z + sz, state.pos.y)) state.pos.z += sz; else state.velZ *= 0.3;
      }
    }
    // 冰场边界：滑到围栏边就停在雪堆里，不会滑出去；东侧入口处可以走出去
    if (onIce || wasIce) {
      const m = 0.01;
      const inGap = state.pos.z > 7.02 && state.pos.z < 8.18;
      if (state.pos.x < ICE.x0 + m) { state.pos.x = ICE.x0 + m; if (state.velX < 0) state.velX = 0; }
      if (!inGap && state.pos.x > ICE.x1 - m) { state.pos.x = ICE.x1 - m; if (state.velX > 0) state.velX = 0; }
      if (state.pos.z < ICE.z0 + m) { state.pos.z = ICE.z0 + m; if (state.velZ < 0) state.velZ = 0; }
      if (state.pos.z > ICE.z1 - m) { state.pos.z = ICE.z1 - m; if (state.velZ > 0) state.velZ = 0; }
    }
    const moved = Math.hypot(state.pos.x - ox, state.pos.z - oz);
    state.speed = moved / Math.max(dt, 1e-4);
    state.moveAmt = lerp(state.moveAmt, clamp(state.speed / WALK, 0, 1.35), 1 - Math.exp(-dt * 11));
    if (moved > 1e-4) {
      state.walkPhase += moved * 5.3;
      state.stepAcc += moved;
      const inside = isIndoors(state.pos);
      if (state.stepAcc > 0.82) {
        state.stepAcc = 0;
        hooks.onStep && hooks.onStep(inside, onIce ? 'ice' : inside ? 'wood' : 'snow');
      }
      // 雪地脚印
      if (!inside && !onIce && state.pos.y < 0.22 && state.onGround) {
        state.footAcc += moved;
        if (state.footAcc > 0.52) {
          state.footAcc = 0; state.footSide = -state.footSide;
          hooks.onFoot && hooks.onFoot(state.pos.x, state.pos.z, state.yaw, state.footSide);
        }
      }
    }

    const sup = supportY(state.pos.x, state.pos.z, state.pos.y);
    if (state.pos.y <= sup + 0.002) { state.pos.y = sup; state.vy = 0; state.onGround = true; }
    else if (state.onGround && state.pos.y - sup <= 0.36) { state.pos.y = sup; state.vy = 0; }
    else {
      state.vy -= GRAVITY * dt; state.pos.y += state.vy * dt;
      if (state.pos.y <= sup) { state.pos.y = sup; state.vy = 0; state.onGround = true; }
      else state.onGround = false;
    }
  }

  // ------------------------------------------------------------ 第三人称相机
  function tpCamera() {
    const tx = state.pos.x, ty = state.pos.y + 1.22, tz = state.pos.z;
    const dist = state.onStairs ? 2.15 : 3.0;
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const dx = Math.sin(state.yaw) * cp * dist, dy = -sp * dist, dz = Math.cos(state.yaw) * cp * dist;
    let best = 1;
    for (let i = 2; i <= 20; i++) {
      const k = i / 20;
      if (pointBlocked(tx + dx * k, ty + dy * k, tz + dz * k)) { best = Math.max(0.1, (i - 2) / 20); break; }
    }
    const cx = tx + dx * best, cz = tz + dz * best;
    const cy = Math.max(ty + dy * best, state.pos.y + 0.42);
    camera.position.set(cx, cy, cz);
    camera.lookAt(tx, ty, tz);
    // 贴墙时相机被拉到小人身上：太近就暂时藏起小人，避免看到"脑袋内部"
    charNear = !state.onStairs && best * dist < 0.95;
  }

  // ------------------------------------------------------------ 小人动画
  function updateCharacter(dt, t) {
    if (state.mode !== 'tp') { char.group.visible = false; return; }
    char.group.visible = !charNear;
    if (!char.group.visible) return;
    char.group.position.set(state.pos.x, state.pos.y, state.pos.z);
    const climb = state.climb;
    char.group.rotation.y = climb ? (climb.dir === 'up' ? 0 : Math.PI) : state.yaw;
    if (state.sled) {
      // 坐雪橇：腿往前伸，手抓前面
      char.legL.rotation.x = lerp(char.legL.rotation.x, -1.2, 0.25);
      char.legR.rotation.x = lerp(char.legR.rotation.x, -1.2, 0.25);
      char.armL.rotation.x = lerp(char.armL.rotation.x, -0.95, 0.25);
      char.armR.rotation.x = lerp(char.armR.rotation.x, -0.95, 0.25);
      char.torso.rotation.x = lerp(char.torso.rotation.x, -0.1, 0.2); char.torso.rotation.z = 0;
      char.group.position.y = state.pos.y + 0.02;
      return;
    }
    if (climb) {
      const c = climb.time * 9, amt = climb.climbing ? 1 : 0.25;
      char.armL.rotation.x = lerp(char.armL.rotation.x, -2.45 + Math.sin(c) * 0.42 * amt, 0.3);
      char.armR.rotation.x = lerp(char.armR.rotation.x, -2.45 - Math.sin(c) * 0.42 * amt, 0.3);
      char.legL.rotation.x = lerp(char.legL.rotation.x, Math.sin(c) * 0.55 * amt, 0.3);
      char.legR.rotation.x = lerp(char.legR.rotation.x, -Math.sin(c) * 0.55 * amt, 0.3);
      char.torso.rotation.x = 0.05; char.torso.rotation.z = 0;
      char.group.position.y = state.pos.y + (climb.climbing ? Math.abs(Math.sin(c)) * 0.03 : 0);
      return;
    }
    const moving = state.moveAmt > 0.08;
    anim.blend = lerp(anim.blend, moving ? 1 : 0, 1 - Math.exp(-dt * 10));
    if (moving) anim.phase += dt * (5.0 + state.speed * 1.35);
    const k = anim.blend, s = Math.sin(anim.phase);
    const rub = (1 - k) * clamp(state.warm, 0, 1);
    char.legL.rotation.x = s * 0.62 * k;
    char.legR.rotation.x = -s * 0.62 * k;
    char.armL.rotation.x = -s * 0.52 * k + rub * (-0.85 + 0.18 * Math.sin(t * 7));
    char.armR.rotation.x = s * 0.52 * k + rub * (-0.85 - 0.18 * Math.sin(t * 7));
    if (state.onStairs && moving) {
      const stairK = k * 0.72;
      char.legL.rotation.x = Math.max(0, s) * 0.92 * stairK;
      char.legR.rotation.x = Math.max(0, -s) * 0.92 * stairK;
      char.armL.rotation.x = -s * 0.46 * stairK;
      char.armR.rotation.x = s * 0.46 * stairK;
    }
    const stairBlend = state.onStairs && moving ? 1 : 0;
    char.torso.rotation.x = 0.07 * k + rub * 0.06 + stairBlend * 0.055;
    char.torso.rotation.z = s * 0.035 * k * (1 - stairBlend * 0.7) + (state.onIce ? clamp(state.velX * 0.05, -0.16, 0.16) : 0);
    char.head.rotation.x = -0.05 * k - stairBlend * 0.035 + Math.sin(t * 1.4) * 0.02;
    char.head.rotation.z = Math.sin(t * 1.1) * 0.035 * (1 - k);
    char.tail.rotation.x = 0.1 + s * 0.14 * k;
    char.tail2.rotation.x = 0.12 - s * 0.11 * k;
    anim.air = lerp(anim.air, state.onGround ? 0 : 1, 1 - Math.exp(-dt * 10));
    char.group.position.y = state.pos.y + Math.abs(Math.sin(anim.phase)) * 0.035 * k * (1 - stairBlend * 0.45) + anim.air * 0.04;
    char.torso.scale.y = 1 + (1 - k) * Math.sin(t * 2.1) * 0.012;
  }

  // ------------------------------------------------------------ 主更新
  function update(dt, t) {
    const veil = !!$('veil');
    const panelOpen = hooks.isPanelOpen ? hooks.isPanelOpen() : !!($('musicPanel') && !$('musicPanel').classList.contains('hidden'));
    const canRoam = hooks.canRoam ? hooks.canRoam() : true;
    state.blocked = veil || !canRoam;
    state.freePointer = state.blocked || panelOpen;

    if (state.blocked) {
      if (keys.size) keys.clear();
      joy.x = joy.y = 0;
      if (state.locked) document.exitPointerLock && document.exitPointerLock();
      if (lastBlocked !== true) { setPrompt(null); lastBlocked = true; }
      // 弹层期间只更新小人待机姿态，不移动
      state.eyeY = state.pos.y + EYE;
      if (state.mode === 'fp') {
        camera.position.set(state.pos.x, state.eyeY, state.pos.z);
        camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
        camera.updateMatrixWorld();
      } else tpCamera();
      updateCharacter(dt, t);
      return;
    }
    if (lastBlocked) { lastBlocked = false; if (!state.locked) showHint(isTouch ? HINT_TOUCH : HINT_LOCK, 3600); }
    if (state.freePointer && state.locked) document.exitPointerLock && document.exitPointerLock();

    // 雪球始终飞行
    updateBalls(dt);

    if (state.look) {
      updateLook(dt);
      updateCharacter(dt, t);
      return;
    }
    if (state.sled) {
      updateSled(dt);
      updateCharacter(dt, t);
      return;
    }
    if (state.climb) updateClimb(dt); else updatePlayer(dt);

    // 前门自动开合
    const nearDoor = state.pos.y < 1.2 && Math.hypot(state.pos.x - DOOR.x, state.pos.z - DOOR.z) < 1.95;
    if (nearDoor !== state.doorOpen) { state.doorOpen = nearDoor; hooks.onDoor && hooks.onDoor(nearDoor); }
    state.doorAngle = lerp(state.doorAngle, state.doorOpen ? 1.72 : 0, 1 - Math.exp(-dt * (state.doorOpen ? 7.5 : 4.5)));
    hooks.onDoorAngle && hooks.onDoorAngle(state.doorAngle);

    // 篝火取暖
    const dFire = Math.hypot(state.pos.x - CAMP.x, state.pos.z - CAMP.z);
    const warmOn = state.pos.y < 0.5 && dFire < 3.0;
    if (warmOn !== state.warmOn) { state.warmOn = warmOn; hooks.onWarm && hooks.onWarm(warmOn); }
    state.warm = lerp(state.warm, warmOn ? 1 : 0, 1 - Math.exp(-dt * 2.6));

    // 呵白气（室外）
    if (!isIndoors(state.pos) && state.pos.y < 0.5) {
      state.breathT -= dt;
      if (state.breathT <= 0) {
        state.breathT = 1.5 + Math.random() * 0.9;
        const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
        if (state.mode === 'fp') hooks.onBreath && hooks.onBreath(camera.position.x + fx * 0.55, camera.position.y - 0.17, camera.position.z + fz * 0.55, fx, fz);
        else hooks.onBreath && hooks.onBreath(state.pos.x + fx * 0.18, state.pos.y + 1.42, state.pos.z + fz * 0.18, fx, fz);
      }
    }

    // 相机
    state.eyeY = lerp(state.eyeY, state.pos.y + EYE, 1 - Math.exp(-dt * 15));
    if (state.mode === 'fp') {
      let bob = Math.sin(state.walkPhase * 2) * 0.03 * Math.min(1, state.moveAmt);
      let swayX = 0;
      if (state.climb && state.climb.climbing) {
        bob = Math.abs(Math.sin(state.climb.time * 9)) * 0.03 - 0.015;
        swayX = Math.sin(state.climb.time * 9) * 0.02;
      }
      camera.position.set(state.pos.x + swayX, state.eyeY + bob, state.pos.z);
      camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
    } else {
      tpCamera();
    }
    camera.updateMatrixWorld();

    updateCharacter(dt, t);

    scanT -= dt;
    if (scanT <= 0) { scanT = 0.07; scanTarget(); }
  }

  // ------------------------------------------------------------ 视角 / 进入 / 退出
  function toggleView() {
    if (!state.active) return;
    state.onStairs = false;
    state.mode = state.mode === 'fp' ? 'tp' : 'fp';
    char.group.visible = state.mode === 'tp';
    if (state.mode === 'tp') state.pitch = clamp(state.pitch, -0.85, 0.3);
    applyFov();
    hooks.onModeChange && hooks.onModeChange(true, state.mode);
    showHint(state.mode === 'tp' ? '第三人称 · 带着小人走' : '第一人称 · 回到她的眼睛', 2000);
  }
  function enter(start) {
    if (state.active) return;
    state.active = true;
    state.onStairs = false;
    state.pos.set(start ? start.x : START.x, start ? start.y : START.y, start ? start.z : START.z);
    state.yaw = start && start.yaw !== undefined ? start.yaw : START.yaw;
    state.pitch = start && start.pitch !== undefined ? start.pitch : START.pitch;
    state.vy = 0; state.onGround = true; state.eyeY = state.pos.y + EYE;
    state.velX = state.velZ = 0;
    state.doorOpen = false; state.doorAngle = 0; state.climb = null; state.target = null; state.ladder = null;
    state.sled = null; state.look = null; state.warm = 0; state.warmOn = false;
    state.blocked = false; lastBlocked = false;
    keys.clear(); joy.x = joy.y = 0;
    camera.rotation.order = 'YXZ';
    applyFov();
    char.group.visible = state.mode === 'tp';
    hooks.onModeChange && hooks.onModeChange(true, state.mode);
    hooks.onSnowballs && hooks.onSnowballs(state.snowballs);
    showHint(isTouch ? HINT_TOUCH : HINT_FULL, 7000);
  }
  function exit() {
    if (!state.active) return;
    state.onStairs = false;
    if (state.look) { state.look = null; hooks.onLook && hooks.onLook(false); }
    state.active = false; state.climb = null; state.doorOpen = false; state.target = null; state.ladder = null; state.sled = null;
    state.velX = state.velZ = 0;
    keys.clear(); joy.x = joy.y = 0; lookTouch = null; mouse = null;
    if (document.pointerLockElement) document.exitPointerLock();
    char.group.visible = false;
    camera.rotation.order = 'XYZ';
    setPrompt(null); showHint(null, 0);
    hooks.onWarm && state.warmOn && hooks.onWarm(false);
    state.warmOn = false;
    hooks.onModeChange && hooks.onModeChange(false, state.mode);
  }

  // ------------------------------------------------------------ 视角输入
  function look(dx, dy) {
    const s = state.look ? 0.42 : 1;
    state.yaw -= dx * SENS * s;
    state.pitch -= dy * SENS * s;
    if (state.look) { state.pitch = clamp(state.pitch, -1.15, 1.3); return; }
    const lim = state.mode === 'fp' ? 1.22 : 0.95;
    state.pitch = clamp(state.pitch, -lim, state.mode === 'fp' ? lim : 0.28);
  }
  function requestLock() {
    if (isTouch || document.pointerLockElement === canvas) return;
    try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }

  // ------------------------------------------------------------ 事件
  window.addEventListener('keydown', (e) => {
    if (!state.active) return;
    if (e.code === 'KeyV') { if (!e.repeat) toggleView(); e.preventDefault(); return; }
    if (state.blocked) return;
    if (state.look) {
      if (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'KeyT') { if (!e.repeat) exitLook(); e.preventDefault(); return; }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { keys.add(e.code); e.preventDefault(); }
      return;
    }
    if (e.code === 'KeyE') { if (!e.repeat) interact(); e.preventDefault(); return; }
    if (e.code === 'KeyF') { if (!e.repeat) throwSnowball(); e.preventDefault(); return; }
    if (e.code === 'Escape') { if (!document.pointerLockElement) exit(); return; }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      keys.add(e.code); e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); });
  window.addEventListener('blur', () => { keys.clear(); joy.x = joy.y = 0; });

  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
    if (!state.active) return;
    if (state.locked) showHint(isTouch ? '' : '鼠标已接管视角 · 按 E 互动 · F 扔雪球 · Esc 释放鼠标', 2800);
    else if (!state.blocked) showHint(isTouch ? HINT_TOUCH : HINT_LOCK, 3600);
  });
  document.addEventListener('mousemove', (e) => {
    if (!state.active || state.blocked) return;
    if (document.pointerLockElement === canvas) look(e.movementX || 0, e.movementY || 0);
  });

  // 鼠标：未锁定视角时按住拖动也能环视；轻点 = 互动 / 接管鼠标
  canvas.addEventListener('pointerdown', (e) => {
    if (!state.active || state.blocked) return;
    if (e.pointerType === 'touch') {
      if (e.clientX < window.innerWidth * 0.5) {
        joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = 0; joy.y = 0;
        const j = $('joy'); if (j) { j.style.display = 'block'; j.style.left = e.clientX + 'px'; j.style.top = e.clientY + 'px'; }
      } else {
        lookTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0 };
      }
      return;
    }
    if (document.pointerLockElement === canvas) {
      // 锁定状态下左键 = 互动
      if (e.button === 0) mouse = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, locked: true };
      return;
    }
    mouse = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, locked: false };
  });

  window.addEventListener('pointermove', (e) => {
    if (!state.active) return;
    if (e.pointerType === 'touch') {
      if (joy.id === e.pointerId) {
        const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
        const len = Math.hypot(dx, dy), max = 46;
        const k = len > max ? max / len : 1;
        joy.x = clamp(dx * k / max, -1, 1); joy.y = clamp(-dy * k / max, -1, 1);
        const knob = $('joy') && $('joy').querySelector('i');
        if (knob) knob.style.transform = `translate(calc(-50% + ${(joy.x * 34).toFixed(1)}px), calc(-50% + ${(-joy.y * 34).toFixed(1)}px))`;
      } else if (lookTouch && lookTouch.id === e.pointerId && !state.blocked) {
        const dx = e.clientX - lookTouch.x, dy = e.clientY - lookTouch.y;
        lookTouch.x = e.clientX; lookTouch.y = e.clientY;
        lookTouch.moved += Math.abs(dx) + Math.abs(dy);
        look(dx * 1.9, dy * 1.9);
      }
      return;
    }
    if (!mouse) return;
    const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y;
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.moved += Math.abs(dx) + Math.abs(dy);
    if (!mouse.locked && !state.blocked) look(dx * 1.85, dy * 1.85);
  });

  function endPointer(e) {
    if (!state.active) return;
    if (e.pointerType === 'touch') {
      if (joy.id === e.pointerId) { joy.id = null; joy.x = joy.y = 0; const j = $('joy'); if (j) { j.style.display = 'none'; const k = j.querySelector('i'); if (k) k.style.transform = 'translate(-50%,-50%)'; } }
      if (lookTouch && lookTouch.id === e.pointerId) {
        const dt = performance.now() - lookTouch.t;
        if (lookTouch.moved < 12 && dt < 380 && !state.blocked) interact();
        lookTouch = null;
      }
      return;
    }
    if (!mouse) return;
    const m = mouse; mouse = null;
    const dt = performance.now() - m.t;
    if (e.type === 'pointercancel' || m.moved > 8 || dt > 420) return;
    if (state.blocked) return;
    if (state.target || state.ladder || state.look) interact();
    else if (!m.locked) requestLock();
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  // 触屏「互动」按钮
  const actBtn = $('roamAct');
  if (actBtn) actBtn.addEventListener('click', (e) => { e.preventDefault(); interact(); });
  // 触屏「扔雪球」按钮
  const throwBtn = $('roamThrow');
  if (throwBtn) throwBtn.addEventListener('click', (e) => { e.preventDefault(); throwSnowball(); });
  // 触屏时隐藏十字准星（改用按钮提示）
  if (isTouch) { const c = $('roamCross'); if (c) c.style.display = 'none'; }

  return {
    state, enter, exit, toggleView, interact, update, applyFov,
    throwSnowball, setSnowballs, startSled, startLook, exitLook,
    getPos: () => state.pos.clone(),
    get active() { return state.active; },
    get mode() { return state.mode; },
    // 调试 / 自动化测试用
    debug: { keys, joy, supportY, blockedAt, startClimb, look, sledCurve },
  };
}
