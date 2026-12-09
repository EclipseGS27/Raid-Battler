// The Bell Warden: an original low-poly boss built from code (a bronze bell golem with
// floating stone fists), with a small keyframe-free animation system driven by the fight
// timeline. Wind-ups are deliberately generic until the last half second so the model does
// not give away what only the Caller should know.
import * as THREE from 'three';
import { DIR4 } from '../util/math.js';

const BRONZE = 0xc18a2c, BRONZE_DARK = 0x7a5418, STONE = 0x6d6178, GLOW = 0xffc46b;
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t * t * t;
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function bellGeometry() {
  // profile of a bell (radius, height), from mouth to crown
  const pts = [
    [1.95, 0.0], [2.05, 0.12], [1.92, 0.32], [1.6, 0.7], [1.42, 1.2], [1.3, 1.8], [1.22, 2.35], [1.12, 2.75], [0.92, 3.05], [0.55, 3.22], [0.0, 3.28],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const inner = [[0.0, 3.0], [0.8, 2.85], [1.05, 2.4], [1.18, 1.8], [1.32, 1.1], [1.55, 0.55], [1.82, 0.12], [1.88, 0.0]].map(([r, y]) => new THREE.Vector2(r, y));
  const outer = new THREE.LatheGeometry(pts, 28);
  const innerG = new THREE.LatheGeometry(inner, 28);
  return { outer, innerG };
}

export class Boss {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.body = new THREE.Group();      // bob + tilt
    this.root.add(this.body);
    scene.add(this.root);

    this.matBronze = new THREE.MeshStandardMaterial({ color: BRONZE, metalness: 0.65, roughness: 0.38, flatShading: true, emissive: 0x2a1504, emissiveIntensity: 1 });
    const matDark = new THREE.MeshStandardMaterial({ color: BRONZE_DARK, metalness: 0.5, roughness: 0.5, flatShading: true });
    const matInner = new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.8, side: THREE.BackSide });
    this.matStone = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.95, flatShading: true, emissive: 0x000000 });
    this.matGlow = new THREE.MeshBasicMaterial({ color: GLOW });
    this.matCrack = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0 });

    const { outer, innerG } = bellGeometry();
    this.bell = new THREE.Group();
    this.bell.position.y = 0.9;
    this.body.add(this.bell);
    const shell = new THREE.Mesh(outer, this.matBronze); shell.castShadow = true;
    const inside = new THREE.Mesh(innerG, matInner);
    this.bell.add(shell, inside);
    // bands
    for (const [y, r, tube] of [[0.12, 2.0, 0.1], [0.75, 1.58, 0.06], [2.38, 1.22, 0.07], [2.9, 1.06, 0.05]]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 28), matDark);
      band.rotation.x = Math.PI / 2; band.position.y = y; this.bell.add(band);
    }
    // crown / hanging loop
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.14, 6, 12), matDark);
    loop.position.y = 3.55; this.bell.add(loop);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 0.5), this.matStone);
    yoke.position.y = 3.95; yoke.castShadow = true; this.bell.add(yoke);
    // face: two eye slits + a mouth grille facing +Z (towards camera by default)
    this.eyes = [];
    for (const sx of [-0.42, 0.42]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.12), this.matGlow);
      e.position.set(sx, 1.95, 1.27); e.rotation.z = sx * -0.35; this.bell.add(e); this.eyes.push(e);
    }
    const brow = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.2), matDark);
    brow.position.set(0, 2.18, 1.22); this.bell.add(brow);
    // phase-2 cracks (hidden until shatter)
    this.cracks = new THREE.Group();
    const crackPts = [[0.3, 2.6, 0.4, -0.6], [-0.6, 1.4, 0.5, 0.8], [0.9, 0.9, 0.3, 0.4], [-0.2, 0.5, 0.45, -0.2]];
    for (const [x, y, len, rot] of crackPts) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), this.matCrack);
      const a = Math.atan2(x, 1.3);
      const r = 1.38 - y * 0.06;
      c.position.set(Math.sin(a) * r, y, Math.cos(a) * r); c.rotation.z = rot; c.rotation.y = a;
      this.cracks.add(c);
    }
    this.bell.add(this.cracks);
    // clapper
    this.clapper = new THREE.Group();
    this.clapper.position.y = 2.9;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), matDark); rod.position.y = -1.1;
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), matDark); ball.position.y = -2.25;
    this.clapper.add(rod, ball); this.bell.add(this.clapper);

    // floating stone arms
    this.arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 1.9, 2.6, 0);
      const upper = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), this.matStone); upper.castShadow = true;
      const elbow = new THREE.Group(); elbow.position.set(side * 0.55, -0.9, 0);
      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.66), this.matStone); fore.position.y = -0.45; fore.castShadow = true;
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), this.matStone); fist.position.y = -1.35; fist.castShadow = true;
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.16), this.matGlow); knuckle.position.set(0, -1.45, 0.52);
      elbow.add(fore, fist, knuckle);
      shoulder.add(upper, elbow);
      this.body.add(shoulder);
      this.arms.push({ shoulder, elbow, side, fist });
    }
    // orbiting runes
    this.runes = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), this.matGlow);
      const a = (i / 6) * Math.PI * 2; r.position.set(Math.cos(a) * 2.7, 2.2, Math.sin(a) * 2.7);
      this.runes.add(r);
    }
    this.body.add(this.runes);
    // ground glow
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.18, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2; this.glow.position.y = 0.03;
    this.root.add(this.glow);

    this.facing = 0;          // yaw
    this.wantFacing = 0;
    this.action = null;       // { name, t0, dur, dir, target }
    this.charge = 0;          // generic wind-up glow 0..1
    this.phase = 1;
    this.enraged = false;
    this.dead = false;
    this.deadT = 0;
    this.hurt = 0;
    this.blue = 0;            // Savage: reversed sweep tell (eyes and runes turn blue)
    this.squash = 0;          // hit squash from strikes
  }

  // start an animation; t is fight time
  play(name, t, opts = {}) {
    this.action = { name, t0: t, dur: opts.dur ?? 1, dir: opts.dir, target: opts.target, kind: opts.kind, out: opts.out };
  }

  faceTowards(x, z) { this.wantFacing = Math.atan2(x, z); }

  update(dt, t, focus) {
    const now = performance.now() / 1000;
    if (this.dead) {
      this.deadT += dt;
      const k = clamp01(this.deadT / 1.6);
      this.body.rotation.x = easeIn(k) * 1.35;
      this.body.position.y = -easeIn(k) * 0.5;
      this.matBronze.emissiveIntensity = 1 - k;
      this.world.bossLight.intensity = 0;
      return;
    }
    // idle motion
    const bob = Math.sin(now * 1.6) * 0.12;
    this.body.position.y = 0.2 + bob;
    this.runes.rotation.y += dt * (this.enraged ? 2.4 : 0.6 + this.charge * 2);
    this.runes.children.forEach((r, i) => { r.position.y = 2.2 + Math.sin(now * 2 + i) * 0.3 + this.charge * 0.6; r.scale.setScalar(1 + this.charge * 0.8); });
    this.clapper.rotation.z = Math.sin(now * 2.1) * 0.12;
    let tiltX = Math.sin(now * 0.9) * 0.03, tiltZ = Math.sin(now * 1.1) * 0.03;
    const armPose = [{ s: 0.25, e: -0.2 }, { s: 0.25, e: -0.2 }];
    for (let i = 0; i < 2; i++) { armPose[i].s += Math.sin(now * 1.3 + i) * 0.08; armPose[i].y = Math.sin(now * 1.7 + i * 2) * 0.12; }
    let spin = 0;

    // facing
    if (focus && !this.action) this.wantFacing = Math.atan2(focus.x, focus.z);
    const d = ((this.wantFacing - this.facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.facing += d * (1 - Math.exp(-3 * dt));

    const a = this.action;
    if (a) {
      const k = clamp01((t - a.t0) / a.dur);
      switch (a.name) {
        case 'charge': { // wind-up: each attack has its own readable tell
          const e = ease(k);
          if (a.kind === 'cleave') { // leans and cocks the arm on the side it will sweep
            const dir = DIR4[a.dir]; this.wantFacing = Math.atan2(dir.x, dir.z);
            armPose[1].s = 0.25 + e * 1.6; armPose[1].e = -0.9 * e; spin = -0.7 * e; tiltZ += 0.18 * e;
          } else if (a.kind === 'inout' && a.out) { // rises up: about to slam the ground (get out)
            this.body.position.y += e * 1.1; armPose[0].s = armPose[1].s = 0.25 + e * 2.0;
          } else if (a.kind === 'inout') { // hunches and the clapper rattles: the edge will ring (get in)
            tiltX += 0.25 * e; this.clapper.rotation.z = Math.sin(now * 30) * 0.35 * e; armPose[0].s = armPose[1].s = 0.25 - e * 0.4;
          } else if (a.kind === 'buster') { // turns to its target and draws back a fist
            if (a.target) this.wantFacing = Math.atan2(a.target.x, a.target.z);
            armPose[0].s = 0.25 - e * 0.7; armPose[0].e = -1.2 * e; tiltX -= 0.1 * e;
          } else { tiltX -= e * 0.12; armPose[0].s = armPose[1].s = 0.25 + e * 0.9; }
          break;
        }
        case 'cleave': { // sweep a fist across the hit half
          const dir = DIR4[a.dir];
          this.wantFacing = Math.atan2(dir.x, dir.z);
          const sw = k < 0.45 ? ease(k / 0.45) : 1 - easeOut((k - 0.45) / 0.55) * 0.3;
          armPose[1].s = 0.2 + sw * 1.9; armPose[1].e = -0.1 - sw * 0.6;
          spin = (k < 0.6 ? easeOut(k / 0.6) : 1) * 1.6 - 0.8;
          break;
        }
        case 'slam': // both fists hit the floor (Get out)
          if (k < 0.35) { armPose[0].s = armPose[1].s = 2.2 * ease(k / 0.35); this.body.position.y += ease(k / 0.35) * 1.0; }
          else { const k2 = easeIn(clamp01((k - 0.35) / 0.2)); armPose[0].s = armPose[1].s = 2.2 - k2 * 2.4; armPose[0].e = armPose[1].e = -k2 * 0.9; this.body.position.y += (1 - k2) * 1.0 - k2 * 0.15; }
          break;
        case 'toll': // big swing of the bell (Get in, shatter)
          tiltX = Math.sin(k * Math.PI * 3) * 0.45 * (1 - k);
          this.clapper.rotation.z = Math.sin(k * Math.PI * 6) * 0.6 * (1 - k);
          break;
        case 'cast': // spread / stack / towers
          spin = easeOut(k) * Math.PI * 2;
          armPose[0].s = armPose[1].s = 1.6 - k * 0.8; armPose[0].e = armPose[1].e = -0.9;
          break;
        case 'punch': { // buster at a target
          if (a.target) this.wantFacing = Math.atan2(a.target.x, a.target.z);
          const p = k < 0.3 ? -ease(k / 0.3) * 0.6 : ease(clamp01((k - 0.3) / 0.15)) * 1.8 * (1 - clamp01((k - 0.6) / 0.4));
          armPose[0].s = 0.3 + Math.max(0, p) * 0.9; armPose[0].e = -0.2 + p * 0.4;
          tiltX += p * 0.15;
          break;
        }
        case 'summon':
          armPose[0].s = armPose[1].s = 2.6 * ease(Math.min(1, k * 2)); armPose[0].e = armPose[1].e = 0.4;
          tiltX -= 0.2 * ease(Math.min(1, k * 2));
          break;
        case 'stagger':
          tiltX = Math.sin(k * Math.PI * 4) * 0.25 * (1 - k); tiltZ = Math.sin(k * Math.PI * 5) * 0.2 * (1 - k);
          this.body.position.y -= Math.sin(k * Math.PI) * 0.6;
          break;
        case 'hit':
          tiltX += Math.sin(k * Math.PI) * 0.1;
          break;
        default: break;
      }
      if (k >= 1) this.action = null;
    }
    this.body.rotation.set(tiltX, this.facing + spin, tiltZ);
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i];
      arm.shoulder.rotation.x = -armPose[i].s;
      arm.shoulder.rotation.z = arm.side * 0.15;
      arm.elbow.rotation.x = armPose[i].e;
      arm.shoulder.position.y = 2.6 + (armPose[i].y || 0);
    }
    // glow
    const g = this.enraged ? 1 : this.charge;
    this.matBronze.emissive.setHex(this.enraged ? 0x5a0d00 : 0x2a1504);
    this.matBronze.emissiveIntensity = 1 + g * 2.5 + this.hurt * 2;
    this.matGlow.color.setHex(this.enraged ? 0xff4d1f : GLOW);
    if (this.blue > 0.01) { this.matGlow.color.lerp(new THREE.Color(0x4dc3ff), this.blue); this.world.bossLight.color.setHex(0x6fc8ff); } else this.world.bossLight.color.setHex(0xffa04d);
    this.glow.material.opacity = 0.12 + g * 0.35;
    this.glow.scale.setScalar(1 + g * 0.6);
    this.world.bossLight.intensity = 4 + g * 22;
    this.eyes.forEach((e) => e.scale.set(1, 1 + g * 1.5, 1));
    this.hurt = Math.max(0, this.hurt - dt * 4);
    this.squash = Math.max(0, this.squash - dt * 9);
    this.body.scale.set(1 + this.squash * 0.035, 1 - this.squash * 0.05, 1 + this.squash * 0.035);
    if (this.phase >= 2) this.matCrack.opacity = 0.6 + Math.sin(now * 5) * 0.3;
  }

  setPhase(p) { this.phase = p; }
  kill() { this.dead = true; this.deadT = 0; this.action = null; }
  reset() {
    this.dead = false; this.deadT = 0; this.phase = 1; this.enraged = false; this.action = null; this.charge = 0;
    this.matCrack.opacity = 0; this.body.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0);
  }
}
