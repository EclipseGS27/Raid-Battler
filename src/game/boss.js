// The Bell Warden: an original low-poly boss built from code (a bronze bell golem with
// floating stone fists). Its animation is a small keyframe system: every move is a list of
// target poses with easing, and a set of springs chases the target, which gives the moves
// weight (overshoot, follow-through, settle). Strikes are authored so the hit lands exactly
// 0.66 s after the strike starts, which is when the fight resolves the mechanic.
import * as THREE from 'three';
import { DIR4 } from '../util/math.js';
import { TEX } from './vfx.js';

const BRONZE = 0xc18a2c, BRONZE_DARK = 0x7a5418, STONE = 0x6d6178, GLOW = 0xffc46b;
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const EASE = {
  lin: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
};
export const IMPACT = 0.66; // strike start -> hit

// ---- the pose: every animated scalar of the rig ----
const BASE = { y: 0.2, tx: 0, tz: 0, spin: 0, clap: 0, sq: 0, Ls: 0.25, Le: -0.2, Lr: 0, Lf: 0, Rs: 0.25, Re: -0.2, Rr: 0, Rf: 0, glow: 0 };
const KEYS = Object.keys(BASE);
// shorthand: {L:{s,e,r,f}, R:{...}, A:{...} (both arms)} -> flat keys
function flat(p) {
  const o = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'L' || k === 'R' || k === 'A') { for (const [kk, vv] of Object.entries(v)) { if (k !== 'R') o['L' + kk] = vv; if (k !== 'L') o['R' + kk] = vv; } }
    else o[k] = v;
  }
  return o;
}
// an action: dur, keys [[time, pose, ease]], events {time: name}, trail: arms that leave a trail, k: spring stiffness
const A = (dur, keys, extra = {}) => ({ dur, keys: keys.map(([t, p, e]) => [t, flat(p), e || 'io']), ...extra });

const CHARGE = {
  // cocks the sweeping arm out wide and twists away from the hit side
  cleave: A(1.45, [[1.2, { spin: 0.55, tz: 0.12, tx: -0.05, R: { s: 0.3, e: -0.5, r: 1.25 }, glow: 0.6 }]]),
  // rises with both fists overhead: about to slam the floor (get out)
  out: A(1.45, [[1.3, { y: 1.5, tx: -0.12, A: { s: 2.7, e: -0.6, r: 0.25 }, glow: 0.6 }]]),
  // hunches, clapper pulled back, arms open: the rim will ring (get in)
  in: A(1.45, [[1.3, { tx: 0.32, clap: -0.9, A: { s: 0.5, e: -0.3, r: 0.95 }, glow: 0.6 }]]),
  // turns on its target and draws a fist back
  buster: A(1.45, [[1.3, { spin: -0.45, tx: -0.1, L: { s: -0.55, e: -1.7, f: -0.7 }, glow: 0.6 }]]),
  // arms rise, runes gather
  cast: A(1.45, [[1.3, { y: 0.5, tx: -0.1, A: { s: 1.3, e: -0.2, r: 0.9 }, glow: 0.6 }]]),
};

const ACTIONS = {
  // a full 360 backhand: the fist crosses the front (hit) half at IMPACT
  cleave: A(1.35, [
    [0.0, { spin: 0.55, tz: 0.12, R: { s: 0.3, e: -0.5, r: 1.25 }, glow: 0.7 }],
    [0.5, { spin: 0.8, tz: 0.18, R: { s: 0.35, e: -0.6, r: 1.3 }, glow: 0.9 }, 'io'],
    [0.82, { spin: -3.7, tz: -0.18, R: { s: 0.15, e: 0, r: 1.45 }, glow: 1 }, 'lin'],
    [1.05, { spin: -5.6, tz: -0.06, R: { s: 0.2, e: -0.2, r: 0.9 }, glow: 0.4 }, 'out'],
    [1.35, { spin: -6.283, glow: 0 }, 'io'],
  ], { trail: [1], k: 520, unwind: true }),
  // leaps, hangs, crashes both fists into the floor (Bronze Slam)
  slam: A(1.4, [
    [0.0, { y: 1.5, tx: -0.12, A: { s: 2.7, e: -0.6, r: 0.25 }, glow: 0.7 }],
    [0.48, { y: 2.6, tx: -0.28, A: { s: 3.05, e: -0.8, r: 0.3 }, glow: 1 }, 'out'],
    [0.66, { y: -0.45, tx: 0.32, sq: 1, A: { s: 0.85, e: -0.15, r: 0.15 }, glow: 1 }, 'in'],
    [0.95, { y: -0.3, tx: 0.25, sq: 0.6, A: { s: 0.8, e: -0.1 }, glow: 0.4 }, 'lin'],
    [1.4, { glow: 0 }, 'io'],
  ], { trail: [0, 1], k: 700 }),
  // the bell swings like a bell and the clapper hammers the rim (Edge Peal / shatter)
  toll: A(1.5, [
    [0.0, { tx: 0.32, clap: -0.9, A: { s: 0.5, e: -0.3, r: 0.95 }, glow: 0.7 }],
    [0.5, { tx: 0.5, clap: -1.15, A: { s: 0.4, r: 1.05 }, glow: 1 }, 'io'],
    [0.66, { tx: -0.5, clap: 1.25, sq: 0.7, A: { s: 0.9, r: 1.2 }, glow: 1 }, 'in'],
    [0.9, { tx: 0.32, clap: -0.7, sq: 0 }, 'io'],
    [1.12, { tx: -0.16, clap: 0.45 }, 'io'],
    [1.5, { glow: 0 }, 'io'],
  ], { k: 420 }),
  // spins and flings both arms skyward (spread / stack / towers): the attack falls from above
  cast: A(1.3, [
    [0.0, { y: 0.5, tx: -0.1, A: { s: 1.3, e: -0.2, r: 0.9 }, glow: 0.7 }],
    [0.45, { y: 0.3, spin: 1.2, tx: 0.12, A: { s: 0.9, e: -0.5, r: 1.2 }, glow: 0.9 }, 'io'],
    [0.66, { y: 1.1, spin: 0, tx: -0.3, A: { s: 2.95, e: 0, r: 0.35 }, glow: 1 }, 'out'],
    [1.0, { y: 0.8, tx: -0.2, A: { s: 2.7 } }, 'lin'],
    [1.3, { glow: 0 }, 'io'],
  ], { k: 380 }),
  // a straight punch that launches a shockwave at the target (Hammer Strike)
  punch: A(1.3, [
    [0.0, { spin: -0.45, tx: -0.1, L: { s: -0.55, e: -1.7, f: -0.7 }, glow: 0.7 }],
    [0.52, { spin: -0.6, tx: -0.16, L: { s: -0.7, e: -1.9, f: -0.9 }, glow: 1 }, 'io'],
    [0.64, { spin: 0.3, tx: 0.28, sq: 0.6, L: { s: 1.57, e: 0, f: 2.3 }, glow: 1 }, 'in'],
    [0.92, { spin: 0.25, tx: 0.22, L: { s: 1.5, e: 0, f: 2.1 }, glow: 0.4 }, 'lin'],
    [1.3, { glow: 0 }, 'io'],
  ], { trail: [0], k: 650 }),
  summon: A(2.4, [
    [0.6, { y: 0.9, tx: -0.28, A: { s: 2.6, e: 0.3, r: 0.5 }, glow: 1 }, 'out'],
    [1.6, { y: 1.1, tx: -0.3, A: { s: 2.75, e: 0.35, r: 0.6 }, glow: 1 }, 'lin'],
    [2.0, { y: -0.1, tx: 0.2, sq: 0.6, A: { s: 0.9, r: 0.2 } }, 'in'],
    [2.4, {}, 'io'],
  ], { k: 360 }),
  stagger: A(1.5, [
    [0.08, { tx: -0.55, y: -0.25, sq: 0.9, tz: 0.2, A: { s: 1.0, r: 0.9 } }, 'out'],
    [0.45, { tx: 0.3, tz: -0.15, y: 0 }, 'io'],
    [0.85, { tx: -0.12, tz: 0.06 }, 'io'],
    [1.5, {}, 'io'],
  ], { k: 300 }),
  // the 3 s auto-attack: a quick backhand at whoever holds its attention
  swat: A(0.8, [
    [0.2, { spin: -0.6, R: { s: 0.9, e: -0.9, r: 1.0 } }, 'out'],
    [0.34, { spin: 0.55, R: { s: 1.2, e: 0, r: 1.3 } }, 'in'],
    [0.8, {}, 'io'],
  ], { trail: [1], k: 520 }),
  hit: A(0.35, [[0.08, { tx: -0.12, sq: 0.3 }, 'out'], [0.35, {}, 'io']], { k: 500 }),
  // drops from the sky onto the arena at the start of a pull
  intro: A(3.4, [
    [0.0, { y: 16, tx: -0.2, A: { s: 2.6, r: 0.4 } }],
    [0.75, { y: 15, tx: -0.25, A: { s: 2.8 } }, 'lin'],
    [1.12, { y: -0.5, tx: 0.3, sq: 1, A: { s: 0.8, r: 0.2 } }, 'in'],
    [1.5, { y: 0.1, tx: 0.15, sq: 0.3 }, 'io'],
    [2.2, { y: 0.7, tx: -0.35, A: { s: 1.5, e: 0.2, r: 1.25 }, glow: 1 }, 'out'],
    [2.9, { y: 0.6, tx: -0.3, A: { s: 1.6, r: 1.3 }, glow: 1 }, 'lin'],
    [3.4, { glow: 0 }, 'io'],
  ], { k: 900, events: { 1.12: 'land', 2.2: 'roar' } }),
};

function bellGeometry() {
  const pts = [[1.95, 0.0], [2.05, 0.12], [1.92, 0.32], [1.6, 0.7], [1.42, 1.2], [1.3, 1.8], [1.22, 2.35], [1.12, 2.75], [0.92, 3.05], [0.55, 3.22], [0.0, 3.28]].map(([r, y]) => new THREE.Vector2(r, y));
  const inner = [[0.0, 3.0], [0.8, 2.85], [1.05, 2.4], [1.18, 1.8], [1.32, 1.1], [1.55, 0.55], [1.82, 0.12], [1.88, 0.0]].map(([r, y]) => new THREE.Vector2(r, y));
  return { outer: new THREE.LatheGeometry(pts, 28), innerG: new THREE.LatheGeometry(inner, 28) };
}

export class Boss {
  constructor(scene, world) {
    this.world = world;
    this.scene = scene;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    scene.add(this.root);

    this.matBronze = new THREE.MeshStandardMaterial({ color: BRONZE, metalness: 0.65, roughness: 0.38, flatShading: true, emissive: 0x2a1504, emissiveIntensity: 1 });
    const matDark = new THREE.MeshStandardMaterial({ color: BRONZE_DARK, metalness: 0.5, roughness: 0.5, flatShading: true });
    this.matInner = new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.8, side: THREE.BackSide, emissive: 0xff6a1a, emissiveIntensity: 0 });
    this.matStone = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.95, flatShading: true, emissive: 0xff6a1a, emissiveIntensity: 0 });
    this.matGlow = new THREE.MeshBasicMaterial({ color: GLOW });
    this.matCrack = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0 });

    const { outer, innerG } = bellGeometry();
    this.bell = new THREE.Group();
    this.bell.position.y = 0.9;
    this.body.add(this.bell);
    const shell = new THREE.Mesh(outer, this.matBronze); shell.castShadow = true;
    this.bell.add(shell, new THREE.Mesh(innerG, this.matInner));
    for (const [y, r, tube] of [[0.12, 2.0, 0.1], [0.75, 1.58, 0.06], [2.38, 1.22, 0.07], [2.9, 1.06, 0.05]]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 28), matDark);
      band.rotation.x = Math.PI / 2; band.position.y = y; this.bell.add(band);
    }
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.14, 6, 12), matDark); loop.position.y = 3.55; this.bell.add(loop);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 0.5), this.matStone); yoke.position.y = 3.95; yoke.castShadow = true; this.bell.add(yoke);
    // horns on the yoke: a crown of bronze spikes
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 5), matDark);
      horn.position.set(sx * 0.72, 4.25, 0); horn.rotation.z = -sx * 0.55; this.bell.add(horn);
    }
    this.eyes = [];
    for (const sx of [-0.42, 0.42]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.12), this.matGlow);
      e.position.set(sx, 1.95, 1.27); e.rotation.z = sx * -0.35; this.bell.add(e); this.eyes.push(e);
    }
    const brow = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.2), matDark); brow.position.set(0, 2.18, 1.22); this.bell.add(brow);
    // phase-2 cracks
    this.cracks = new THREE.Group();
    for (const [x, y, len, rot] of [[0.3, 2.6, 0.4, -0.6], [-0.6, 1.4, 0.5, 0.8], [0.9, 0.9, 0.3, 0.4], [-0.2, 0.5, 0.45, -0.2], [1.1, 1.7, 0.35, 1.1], [-1.0, 2.2, 0.3, -0.9], [0.1, 1.1, 0.5, 0.2]]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), this.matCrack);
      const a = Math.atan2(x, 1.3), r = 1.38 - y * 0.06;
      c.position.set(Math.sin(a) * r, y, Math.cos(a) * r); c.rotation.z = rot; c.rotation.y = a;
      this.cracks.add(c);
    }
    this.bell.add(this.cracks);
    // clapper (and a molten core light inside the mouth)
    this.clapper = new THREE.Group(); this.clapper.position.y = 2.9;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), matDark); rod.position.y = -1.1;
    this.clapBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), matDark); this.clapBall.position.y = -2.25;
    this.clapper.add(rod, this.clapBall); this.bell.add(this.clapper);

    // floating stone arms
    this.arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group(); shoulder.position.set(side * 1.9, 2.6, 0);
      const upper = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), this.matStone); upper.castShadow = true;
      const elbow = new THREE.Group(); elbow.position.set(side * 0.55, -0.9, 0);
      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.66), this.matStone); fore.position.y = -0.45; fore.castShadow = true;
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), this.matStone); fist.position.y = -1.35; fist.castShadow = true;
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.16), this.matGlow); knuckle.position.set(0, -1.45, 0.52);
      // floating rings that bind the arm (spin faster as it charges)
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 6, 20), this.matGlow); band.position.y = -0.55; band.rotation.x = Math.PI / 2;
      elbow.add(fore, fist, knuckle, band);
      shoulder.add(upper, elbow);
      this.body.add(shoulder);
      this.arms.push({ shoulder, elbow, side, fist, band, tipL: new THREE.Vector3(0, -1.9, 0), baseL: new THREE.Vector3(0, -0.6, 0) });
    }
    this.runes = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), this.matGlow);
      const a = (i / 6) * Math.PI * 2; r.position.set(Math.cos(a) * 2.7, 2.2, Math.sin(a) * 2.7);
      this.runes.add(r);
    }
    this.body.add(this.runes);
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.18, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2; this.glow.position.y = 0.03;
    this.root.add(this.glow);

    this.facing = 0; this.wantFacing = 0;
    this.action = null; this.chargeAct = null;
    this.charge = 0; this.phase = 1; this.enraged = false;
    this.dead = false; this.deadT = 0; this.hurt = 0; this.blue = 0; this.squash = 0;
    this.pose = { ...BASE }; this.vel = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.vfx = null; this.trails = null; this.onEvent = null;
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
    this.emberAcc = 0;
  }

  // the game hands over its effect manager: fist trails, embers, eye flares
  attachVfx(vfx) {
    this.vfx = vfx;
    this.trails = this.arms.map(() => vfx.trail({ color: 0xffa040, len: 16, life: 0.28 }));
  }
  _ensureFlares() {
    if (this.flares || !TEX.star_06) return;
    this.flares = this.eyes.map((e) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.star_06, color: GLOW, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.scale.setScalar(1.2); s.position.z = 0.15; s.renderOrder = 8; e.add(s); return s;
    });
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.circle_05, color: 0xff8a2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    this.core.position.y = 0.9; this.core.scale.setScalar(3.4); this.bell.add(this.core);
  }

  // start an animation; t is fight time. charge(kind) holds a wind-up pose until the strike.
  play(name, t, opts = {}) {
    if (name === 'charge') {
      const kind = opts.kind === 'inout' ? (opts.out ? 'out' : 'in') : CHARGE[opts.kind] ? opts.kind : 'cast';
      this.action = { name, def: CHARGE[kind], t0: t, kind, dir: opts.dir, target: opts.target };
      return;
    }
    const def = ACTIONS[name];
    if (!def) return;
    this.action = { name, def, t0: t, dir: opts.dir, target: opts.target, fired: new Set(), speed: 1 };
    if (def.trail && this.trails) def.trail.forEach((i) => this.trails[i].start(IMPACT + 0.35));
  }
  faceTowards(x, z) { this.wantFacing = Math.atan2(x, z); }

  // keyframe target at action time s
  _target(def, s) {
    const out = { ...BASE };
    let prev = { t: 0, p: BASE };
    let acc = { ...BASE };
    for (const [kt, kp, ke] of def.keys) {
      const next = { ...acc, ...kp };
      if (s <= kt) {
        const k = kt <= prev.t ? 1 : EASE[ke](clamp01((s - prev.t) / (kt - prev.t)));
        for (const key of KEYS) out[key] = acc[key] + (next[key] - acc[key]) * k;
        return out;
      }
      acc = next; prev = { t: kt, p: next };
    }
    // past the last key: settle back to base
    const k = EASE.io(clamp01((s - prev.t) / 0.3));
    for (const key of KEYS) out[key] = acc[key] + (BASE[key] - acc[key]) * k;
    return out;
  }

  // fade the bell when it stands between the camera and your hero (the Guard's north spot sits right behind it)
  occlude(cam, me, dt) {
    if (!this._fadeMats) {
      const set = new Set();
      this.body.traverse((o) => { if (o.isMesh && o.material?.isMeshStandardMaterial) set.add(o.material); });
      this._fadeMats = [...set]; this._fade = 1;
    }
    let want = 1;
    if (me && !this.dead) {
      const cx = cam.position.x, cz = cam.position.z, dx = me.x - cx, dz = me.z - cz, L = Math.hypot(dx, dz) || 1;
      const along = (-cx * dx - cz * dz) / L;            // how far along the camera->hero line the bell's axis is
      const off = Math.abs(-cx * dz + cz * dx) / L;       // how far the bell's axis is from that line
      if (along > 0 && along < L - 0.6 && off < 3.2) want = 0.32 + 0.5 * Math.max(0, (off - 1.6) / 1.6);
    }
    const f = this._fade + (want - this._fade) * Math.min(1, dt * 8);
    if (Math.abs(f - this._fade) < 1e-3 && f === this._fade) return;
    this._fade = Math.abs(f - 1) < 0.01 ? 1 : f;
    const on = this._fade < 1;
    for (const m of this._fadeMats) {
      if (m.transparent !== on) { m.transparent = on; m.needsUpdate = true; }
      m.opacity = this._fade;
    }
  }

  update(dt, t, focus) {
    const now = performance.now() / 1000;
    this._ensureFlares();
    if (this.dead) { this._dying(dt, now); return; }
    let target = { ...BASE };
    let stiff = 260;
    const a = this.action;
    if (a) {
      const s = (t - a.t0) * (a.speed ?? 1);
      target = this._target(a.def, Math.max(0, s));
      stiff = a.def.k ?? 300;
      if (a.name === 'charge') {
        // shake harder as the wind-up builds
        const k = clamp01(s / a.def.dur);
        const sh = k * k * 0.04;
        target.tx += Math.sin(now * 41) * sh; target.tz += Math.sin(now * 37 + 1) * sh;
        if (a.kind === 'in') target.clap += Math.sin(now * 30) * 0.35 * k;
        if (a.kind === 'cleave' && a.dir) { const d = DIR4[a.dir]; this.wantFacing = Math.atan2(d.x, d.z); }
        if (a.kind === 'buster' && a.target) this.wantFacing = Math.atan2(a.target.x, a.target.z);
      } else {
        // the right fist (local +x) crosses the hit direction at the moment of impact
        if (a.name === 'cleave' && a.dir) { const d = DIR4[a.dir]; this.wantFacing = Math.atan2(d.x, d.z) - 0.12; }
        if (a.name === 'swat' && a.target) this.wantFacing = Math.atan2(a.target.x, a.target.z) - 1.8;
        if (a.name === 'punch' && a.target) this.wantFacing = Math.atan2(a.target.x, a.target.z);
        for (const [et, name] of Object.entries(a.def.events ?? {})) if (s >= +et && !a.fired.has(et)) { a.fired.add(et); this.onEvent?.(name); }
      }
      // a full turn ends where it started: drop the 2π once the last key is reached
      if (a.def.unwind) { const last = a.def.keys[a.def.keys.length - 1][0]; if (s >= last && !a.unwound) { a.unwound = true; this.pose.spin += Math.PI * 2; } if (a.unwound) target.spin = 0; }
      if (s >= a.def.dur + (a.name === 'charge' ? 2 : 0.3)) this.action = null;
    }
    // idle life on top of whatever is playing
    target.y += Math.sin(now * 1.6) * 0.12;
    target.tx += Math.sin(now * 0.9) * 0.03; target.tz += Math.sin(now * 1.1) * 0.03;
    target.Ls += Math.sin(now * 1.3) * 0.08; target.Rs += Math.sin(now * 1.3 + 1) * 0.08;
    target.clap += Math.sin(now * 2.1) * 0.12;

    // springs: stiff for strikes, a little under-damped for weight
    const k = stiff, c = 2 * Math.sqrt(k) * 0.62, h = Math.min(dt, 1 / 30);
    for (const key of KEYS) {
      const kk = key === 'spin' || key === 'y' ? k * 1.25 : key === 'clap' ? k * 0.6 : k;
      const cc = key === 'clap' ? c * 0.5 : c;
      const x = this.pose[key], v = this.vel[key];
      const acc = kk * (target[key] - x) - cc * v;
      this.vel[key] = v + acc * h; this.pose[key] = x + this.vel[key] * h;
    }
    const P = this.pose;
    if (!this.action && focus) this.wantFacing = Math.atan2(focus.x, focus.z);
    const d = ((this.wantFacing - this.facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.facing += d * (1 - Math.exp(-(this.action && this.action.name !== 'charge' ? 9 : 3) * dt));

    this.body.position.y = P.y;
    this.body.rotation.set(P.tx, this.facing + P.spin, P.tz);
    this.clapper.rotation.z = P.clap;
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i], pre = i ? 'R' : 'L';
      arm.shoulder.rotation.x = -P[pre + 's'];
      arm.shoulder.rotation.z = arm.side * (0.15 + P[pre + 'r']);
      arm.shoulder.position.set(arm.side * 1.9, 2.6, P[pre + 'f']);
      arm.elbow.rotation.x = P[pre + 'e'];
      arm.band.rotation.z += dt * (2 + this.charge * 10);
      if (this.trails) {
        arm.elbow.localToWorld(this._v.copy(arm.baseL)); arm.elbow.localToWorld(this._w.copy(arm.tipL));
        this.trails[i].push(this._v, this._w);
      }
    }
    this.runes.rotation.y += dt * (this.enraged ? 2.4 : 0.6 + this.charge * 3);
    this.runes.children.forEach((r, i) => { r.position.y = 2.2 + Math.sin(now * 2 + i) * 0.3 + this.charge * 0.6; r.scale.setScalar(1 + this.charge * 0.8); });

    // glow and colour
    const g = Math.max(this.enraged ? 1 : this.charge, P.glow);
    this.matBronze.emissive.setHex(this.enraged ? 0x5a0d00 : 0x2a1504);
    this.matBronze.emissiveIntensity = 1 + g * 2.5 + this.hurt * 2;
    this.matStone.emissiveIntensity = g * 0.35 + (this.enraged ? 0.25 : 0);
    this.matInner.emissiveIntensity = g * 0.8 + (this.phase >= 2 ? 0.4 : 0);
    this.matGlow.color.setHex(this.enraged ? 0xff4d1f : GLOW);
    if (this.blue > 0.01) { this.matGlow.color.lerp(new THREE.Color(0x4dc3ff), this.blue); this.world.bossLight.color.setHex(0x6fc8ff); } else this.world.bossLight.color.setHex(this.enraged ? 0xff5a2a : 0xffa04d);
    this.glow.material.opacity = 0.12 + g * 0.35;
    this.glow.scale.setScalar(1 + g * 0.6);
    this.world.bossLight.intensity = 4 + g * 22;
    this.eyes.forEach((e) => e.scale.set(1, 1 + g * 1.5, 1));
    if (this.flares) {
      const fl = 0.9 + g * 2.2 + Math.sin(now * 23) * 0.1 * g;
      this.flares.forEach((f) => { f.scale.setScalar(fl); f.material.color.copy(this.matGlow.color); });
      this.core.material.opacity = 0.15 + g * 0.6 + (this.phase >= 2 ? 0.15 : 0);
      this.core.material.color.setHex(this.blue > 0.5 ? 0x6fc8ff : this.enraged ? 0xff3a10 : 0xff8a2a);
    }
    this.hurt = Math.max(0, this.hurt - dt * 4);
    this.squash = Math.max(0, this.squash - dt * 9);
    const sq = Math.max(this.squash, P.sq);
    this.body.scale.set(1 + sq * 0.06, 1 - sq * 0.08, 1 + sq * 0.06);
    if (this.phase >= 2) this.matCrack.opacity = 0.6 + Math.sin(now * 5) * 0.3;
    this._embers(dt);
  }

  // phase 2 sheds sparks from the cracks; enrage pours heat off the whole bell
  _embers(dt) {
    if (!this.vfx || (this.phase < 2 && !this.enraged)) return;
    this.emberAcc += dt * (this.enraged ? 26 : 7);
    while (this.emberAcc > 1) {
      this.emberAcc--;
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 0.8;
      this.vfx.one('circle_05', { pos: { x: Math.cos(a) * r, y: 1 + Math.random() * 3 + this.body.position.y, z: Math.sin(a) * r }, v: { x: Math.cos(a) * 0.6, y: 1.5 + Math.random() * 2, z: Math.sin(a) * 0.6 },
        size: [0.28, 0.02], life: 1.2 + Math.random(), color: this.enraged ? 0xff5a1a : 0xffa040, color2: 0xff2a00, drag: 0.5 });
    }
  }

  _dying(dt, now) {
    this.deadT += dt;
    const T = this.deadT;
    // 0 - 1.2 s: shudder, glowing white-hot; 1.2 s: burst; then topple and go dark
    if (T < 1.2) {
      const k = T / 1.2;
      this.body.rotation.set(Math.sin(now * 47) * 0.05 * k, this.facing, Math.sin(now * 53) * 0.05 * k);
      this.body.position.y = 0.2 + k * 0.6;
      this.matBronze.emissive.setHex(0xff8a2a); this.matBronze.emissiveIntensity = 0.5 + k * 3;
      this.matCrack.opacity = 1; this.cracks.scale.setScalar(1 + k * 0.5);
      if (this.core) this.core.material.opacity = 0.4 + k;
      this.world.bossLight.intensity = 10 + k * 40;
      if (!this._shudder) { this._shudder = true; this.onEvent?.('dying'); }
    } else {
      if (!this._burst) { this._burst = true; this.onEvent?.('burst'); }
      const k = clamp01((T - 1.2) / 1.5);
      const e = k * k;
      this.body.rotation.set(e * 1.45, this.facing, e * 0.3);
      this.body.position.y = 0.8 - e * 1.4;
      this.matBronze.emissive.setHex(0x2a1504); this.matBronze.emissiveIntensity = 3 * (1 - k);
      this.matCrack.opacity = 1 - k;
      if (this.core) this.core.material.opacity = Math.max(0, 1 - k * 1.5);
      this.world.bossLight.intensity = 40 * (1 - k);
      this.arms.forEach((arm, i) => { arm.shoulder.position.y = 2.6 - e * 2.3; arm.shoulder.rotation.z = arm.side * (0.15 + e * 1.2); arm.shoulder.position.x = arm.side * (1.9 + e * (1 + i)); });
    }
    if (this.flares) this.flares.forEach((f) => { f.scale.setScalar(T < 1.2 ? 2 + Math.random() : Math.max(0, 2 * (1 - (T - 1.2)))); });
  }

  setPhase(p) { this.phase = p; }
  kill() { this.dead = true; this.deadT = 0; this.action = null; this._shudder = this._burst = false; this.trails?.forEach((tr) => { tr.on = false; }); }
  reset() {
    this.dead = false; this.deadT = 0; this.phase = 1; this.enraged = false; this.action = null; this.charge = 0;
    this.matCrack.opacity = 0; this.body.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0);
    this.pose = { ...BASE }; for (const k of KEYS) this.vel[k] = 0;
  }
  // put the pose at the start of an action instantly (no spring catch-up), e.g. high in the sky for the intro
  snapTo(name) { const def = ACTIONS[name]; if (!def) return; Object.assign(this.pose, this._target(def, 0)); for (const k of KEYS) this.vel[k] = 0; }
  dispose() { this.scene.remove(this.root); this.trails?.forEach((t) => this.vfx.dropTrail(t)); }
}
