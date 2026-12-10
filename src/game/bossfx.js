// The Bell Warden's attack effects: what you see and hear when each mechanic winds up,
// when its marker appears (FFXIV-style cue sounds), and when it lands.
import * as THREE from 'three';
import { ARENA_R } from '../config.js';
import { DIR4 } from '../util/math.js';
import { FX } from './vfx.js';
import { IMPACT } from './boss.js';
import { flashK } from '../options.js';
import { audio } from '../audio/audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ORANGE = 0xff8a2a, EMBER = 0xff5a1a, GOLD = 0xffd04d, WHITE = 0xfff4d6, RED = 0xff3b2f, PURPLE = 0xb07dff;

export class BossFx {
  constructor(game) {
    this.g = game; this.v = game.vfx; this.boss = game.boss; this.world = game.world;
    this.boss.onEvent = (name) => this.event(name);
  }
  pos(i) { const s = this.g.st[i]; return V(s.x, 0, s.z); }
  fist(i) { return this.boss.arms[i].fist.getWorldPosition(new THREE.Vector3()); }
  pan(x) { return Math.max(-0.8, Math.min(0.8, (x - this.world.camTarget.x) / 12)); }

  // ---- the marker / omen appears (cast start) ----
  cast(g) {
    const me = this.g.me;
    for (const m of g.mechs) {
      switch (m.kind) {
        case 'stack': audio.sfxAt('mk_stack', { you: m.target === me }); break;
        case 'buster': audio.sfxAt('mk_buster', { you: m.target === me }); break;
        case 'spread': audio.sfxAt('mk_spread'); break;
        case 'towers': audio.sfxAt('mk_tower'); break;
        case 'adds': audio.sfxAt('mk_summon'); for (const a of m.adds) this.v.decal(V(a.x, 0, a.z), { tname: 'magic_02', size: 3.2, color: PURPLE, blend: 'add', alpha: 0.9, dur: 3.4, spin: 1.4, fadeIn: 0.4 }); break;
        case 'enrage': case 'shatter': case 'toll12': audio.sfxAt('mk_raidwide'); break;
        default: audio.sfxAt('mk_omen'); break;
      }
    }
  }

  // ---- wind-up: IMPACT seconds before the hit ----
  strikeStart(g) {
    const kinds = g.mechs.map((m) => m.kind);
    const v = this.v;
    if (kinds.includes('cleave')) audio.sfxAt('b_windup', { kind: 'cleave' });
    else if (kinds.includes('inout')) {
      const out = g.mechs.find((m) => m.kind === 'inout').out;
      audio.sfxAt('b_windup', { kind: out ? 'out' : 'in' });
      if (out) for (const i of [0, 1]) v.after(0.1, () => v.flash(this.fist(i), { size: 3, color: ORANGE, dur: 0.5 }));
    } else if (kinds.includes('buster')) audio.sfxAt('b_windup', { kind: 'buster' });
    else audio.sfxAt('b_windup', { kind: 'cast' });
    // sky attacks: gather light above the bell while the arms rise
    if (kinds.some((k) => ['spread', 'stack', 'towers'].includes(k))) {
      v.burst({ tex: 'star_06', n: 26, pos: V(0, 3, 0), shape: 'sphere', radius: 4, speed: -6, life: 0.6, size: [[0.5, 0.8], 0.1], color: GOLD, color2: WHITE, drag: 0 });
    }
    for (const m of g.mechs) {
      if (m.kind === 'stack') this._meteor(m);
      if (m.kind === 'spread') v.after(IMPACT - 0.3, () => { for (let i = 0; i < this.g.n; i++) if (this.g.alive(i)) this._bolt(i); });
      if (m.kind === 'towers') for (const w of m.towers) v.beam(V(w.x, 0, w.z), V(w.x, 22, w.z), { width: 0.4, color: WHITE, dur: IMPACT + 0.1, alpha: 0.6, grow: 2, shrinkW: false });
      if (m.kind === 'buster') v.after(IMPACT - 0.07, () => { const p = this.pos(m.target); p.y = 1; v.projectile(this.fist(0), p, { dur: 0.07, color: RED, size: 2.2, head: 'star_08', trailSize: 1.2, arc: 0 }); });
    }
  }

  _meteor(m) {
    const v = this.v, g = this.g;
    const tp = () => { const s = g.st[m.target]; return V(s.x, 0.4, s.z); };
    const from = tp().add(V(3, 22, -4));
    v.projectile(from, tp(), { dur: IMPACT, color: GOLD, size: 3.2, head: 'magic_05', trail: 'smoke_07', trailSize: 1.6, trailLife: 0.5, arc: 0, ease: 'in', target: tp });
  }
  _bolt(i) {
    const p = this.pos(i); p.y = 1;
    const from = this.boss.clapBall.getWorldPosition(new THREE.Vector3());
    this.v.projectile(from, p, { dur: 0.3, color: ORANGE, size: 1.5, head: 'star_06', arc: 2.2, target: () => { const q = this.pos(i); q.y = 1; return q; } });
  }

  // ---- the hit ----
  resolve(m) {
    const v = this.v, g = this.g, W = this.world;
    switch (m.kind) {
      case 'cleave': {
        audio.sfxAt('b_sweep');
        W.addTrauma(0.4);
        const d = DIR4[m.dir], a0 = Math.atan2(d.z, d.x);
        this._sweep(a0, m.rev);
        break;
      }
      case 'inout':
        if (m.out) {
          audio.sfxAt('b_slam');
          W.addTrauma(0.7); W.fovPunch(0.04); g.freeze = Math.max(g.freeze, 0.08);
          FX.slam(v, V(0, 0, 0), { color: ORANGE, size: 1.4, rocks: 12 });
          v.ring(V(0, 0, 0), { r0: 2, r1: 6.2, dur: 0.4, color: RED, alpha: 1, power: 3 });
          v.decal(V(0, 0, 0), { tname: 'scorch_01', size: 11, alpha: 0.55, dur: 6 });
        } else {
          audio.sfxAt('b_toll');
          W.addTrauma(0.45);
          for (let k = 0; k < 4; k++) v.after(k * 0.07, () => v.ring(V(0, 0, 0), { r0: 2.2, r1: ARENA_R + 1, dur: 0.55, color: k % 2 ? WHITE : ORANGE, alpha: 0.9 - k * 0.15, power: 1.5, y: 0.1 + k * 0.01 }));
          // the rim erupts
          for (let k = 0; k < 18; k++) {
            const a = (k / 18) * Math.PI * 2 + Math.random() * 0.2, r = 5.2 + Math.random() * 5.5;
            v.after(0.12 + (r - 5) * 0.03, () => {
              const p = V(Math.cos(a) * r, 0, Math.sin(a) * r);
              v.beam(p, p.clone().setY(3 + Math.random() * 3), { width: 0.9, color: ORANGE, dur: 0.4 });
              v.burst({ tex: 'smoke_04', blend: 'normal', n: 3, pos: p, speed: [0.5, 2], up: [1, 3], life: [0.6, 1], size: [[1, 1.6], [2.2, 3]], color: 0x8a7a96, alpha: 0.5 });
            });
          }
          v.light(V(0, 2, 0), { color: ORANGE, intensity: 40, dur: 0.6, dist: 16 });
        }
        break;
      case 'spread':
        audio.sfxAt('b_spread');
        for (let i = 0; i < g.n; i++) if (g.alive(i)) {
          const p = this.pos(i);
          FX.magicHit(v, p.clone().setY(1), ORANGE, 1.4);
          v.ring(p, { r0: 0.3, r1: 3, dur: 0.35, color: ORANGE });
          v.burst({ tex: 'fire_01', n: 6, pos: p.clone().setY(0.5), speed: [1, 3], up: [1, 3], life: [0.3, 0.6], size: [[1, 1.4], [0.3, 0.5]], color: 0xffd08a, color2: EMBER });
          v.decal(p, { tname: 'scorch_03', size: 3.5, alpha: 0.5, dur: 4 });
        }
        W.addTrauma(0.3);
        break;
      case 'stack': {
        audio.sfxAt('b_stack');
        const p = this.pos(m.target);
        FX.slam(v, p, { color: GOLD, size: 1, rocks: 6 });
        v.burst({ tex: 'star_06', n: 30, pos: p.clone().setY(0.6), speed: [3, 9], up: [1, 4], gravity: 6, life: [0.4, 0.8], size: [[0.4, 0.7], 0.05], color: 0xffffff, color2: GOLD });
        v.ring(p, { r0: 3.2, r1: 0.2, dur: 0.35, color: GOLD, power: 1 });
        W.addTrauma(0.45, p.x - g.st[g.me].x, p.z - g.st[g.me].z);
        break;
      }
      case 'towers':
        audio.sfxAt('b_towers');
        for (const w of m.towers) {
          const p = V(w.x, 0, w.z);
          v.beam(p, p.clone().setY(24), { width: 3.6, color: WHITE, dur: 0.6, tname: 'trace_06', alpha: 1 });
          v.beam(p, p.clone().setY(24), { width: 1.4, color: 0xffffff, dur: 0.35, alpha: 1 });
          v.flash(p.clone().setY(1), { size: 5, color: WHITE, dur: 0.3 });
          v.ring(p, { r0: 0.4, r1: 2.6, dur: 0.45, color: WHITE });
          v.burst({ tex: 'star_06', n: 12, pos: p.clone().setY(0.3), shape: 'ring', radius: 1.7, speed: [0.5, 1.5], up: [3, 7], life: [0.5, 0.9], size: [[0.4, 0.6], 0.05], color: WHITE, color2: GOLD, drag: 1 });
        }
        v.light(V(m.towers[0].x, 3, m.towers[0].z), { color: WHITE, intensity: 30, dur: 0.5, dist: 20 });
        W.addTrauma(0.25);
        break;
      case 'buster': {
        audio.sfxAt('b_punch');
        const p = this.pos(m.target);
        FX.slam(v, p, { color: RED, size: 0.8, rocks: 6 });
        FX.hit(v, p.clone().setY(1.2), RED, 2);
        g.freeze = Math.max(g.freeze, 0.06);
        const me = g.st[g.me];
        W.addTrauma(Math.hypot(p.x - me.x, p.z - me.z) < 4 ? 0.55 : 0.3, p.x - me.x, p.z - me.z);
        break;
      }
      case 'adds':
        audio.sfxAt('b_summon');
        for (const a of m.adds) {
          const p = V(a.x, 0, a.z);
          v.beam(p, p.clone().setY(9), { width: 1.6, color: PURPLE, dur: 0.6 });
          v.burst({ tex: 'smoke_07', blend: 'normal', n: 10, pos: p, shape: 'ring', radius: 0.6, speed: [1, 3], up: [0.5, 2], life: [0.8, 1.3], size: [[1, 1.5], [2.5, 3.5]], color: 0x3a2350, alpha: 0.7 });
          v.burst({ tex: 'magic_05', n: 8, pos: p.clone().setY(0.5), speed: [1, 3], up: [2, 5], life: [0.5, 0.9], size: [[0.6, 1], 0.1], color: 0xe0c0ff, color2: PURPLE });
          v.decal(p, { tname: 'magic_01', size: 3, color: PURPLE, blend: 'add', alpha: 1, dur: 2.5, spin: -2 });
        }
        break;
      case 'shatter':
        audio.sfxAt('shatter');
        this._burst(1.2, ORANGE);
        W.addTrauma(1); W.tint(0xff6a3a, 1.2);
        break;
      case 'toll12':
      case 'enrage':
        audio.sfxAt('b_final');
        this._burst(1.6, 0xff2a00);
        // three warm rings, 0.35 s apart, one colour: weight without a strobe (WCAG 2.3.1)
        for (let k = 0; k < 3; k++) v.after(k * 0.35, () => v.ring(V(0, 0, 0), { r0: 1, r1: ARENA_R + 3, dur: 0.9, color: 0xff5a1a, alpha: 0.85 * (0.4 + 0.6 * flashK()) }));
        this.g.ui.whiteout?.(0.6);
        W.addTrauma(1);
        break;
      default: break;
    }
  }

  // the Toll Sweep: a blade of force rakes across the hit half, ploughing dust behind it
  _sweep(a0, rev) {
    const v = this.v, R = ARENA_R + 0.5;
    const blade = new THREE.Group();
    const geo = new THREE.PlaneGeometry(R, 2.2).translate(R / 2, 0, 0).rotateX(-Math.PI / 2);
    const m1 = new THREE.Mesh(geo, v._mat('bar', ORANGE, 1)); m1.position.y = 0.6;
    const m2 = new THREE.Mesh(new THREE.PlaneGeometry(R, 3.2).translate(R / 2, 1.6, 0), v._mat('gradUp', 0xffd08a, 0.9));
    blade.add(m1, m2); blade.renderOrder = 7;
    const span = Math.PI * 1.15, start = a0 + span / 2, dur = 0.22;
    let last = start;
    v.add(blade, dur + 0.25, (k) => {
      const kk = Math.min(1, k * (dur + 0.25) / dur);
      const ang = start - span * (1 - (1 - kk) ** 2);
      blade.rotation.y = -ang;
      m1.material.opacity = kk < 1 ? 0.5 : 0.5 * (1 - (k * (dur + 0.25) - dur) / 0.25);
      m2.material.opacity = m1.material.opacity * 1.6;
      // dust and sparks along the blade
      for (let s = 0; s < 3; s++) {
        const aa = last + (ang - last) * (s / 3), r = 2.5 + Math.random() * (R - 2.5);
        const p = V(Math.cos(aa) * r, 0.3, Math.sin(aa) * r);
        v.one('smoke_07', { blend: 'normal', pos: p, v: { x: -Math.sin(aa) * 3, y: 1.5, z: Math.cos(aa) * 3 }, size: [1.4, 3.2], life: 0.9, color: 0x9a8aa6, alpha: 0.45, drag: 2 });
        if (Math.random() < 0.6) v.one('spark_05', { pos: p, v: { x: -Math.sin(aa) * 8, y: 3, z: Math.cos(aa) * 8 }, size: [0.5, 0.05], life: 0.35, color: 0xffe0a0, color2: ORANGE, gravity: 10 });
      }
      last = ang;
    });
    // the half it hit flashes
    const half = new THREE.Mesh(new THREE.CircleGeometry(R, 48, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), v._mat('circle_05', rev ? 0x6fc8ff : ORANGE, 0.5));
    half.material.map = null;
    half.rotation.y = -a0 + 0; half.position.y = 0.05;
    // CircleGeometry's half spans -90..90 deg around +x; rotate so it faces the hit direction
    v.add(half, 0.5, (k) => { half.material.opacity = 0.45 * (1 - k) * (1 - k); });
    v.light(V(Math.cos(a0) * 5, 2, Math.sin(a0) * 5), { color: ORANGE, intensity: 40, dur: 0.5, dist: 14 });
  }

  // the bell explodes outwards (phase 2, enrage, death)
  _burst(size, color) {
    const v = this.v;
    const c = V(0, 2.4, 0);
    v.flash(c, { size: 14 * size, color, dur: 0.5, tname: 'light_02' });
    v.flash(c, { size: 9 * size, color: 0xffffff, dur: 0.25, tname: 'star_09' });
    v.light(c, { color, intensity: 90, dur: 1, dist: 30 });
    v.ring(V(0, 0, 0), { r0: 1, r1: ARENA_R + 1, dur: 0.9, color, alpha: 1 });
    v.ring(V(0, 0, 0), { r0: 0.5, r1: 7, dur: 1.2, color: 0xffffff, tname: 'light_02', alpha: 0.6 });
    v.burst({ tex: 'smoke_10', blend: 'normal', n: 20 * size, pos: V(0, 1.5, 0), radius: 1.5, speed: [3, 7], up: [0, 2], life: [1, 1.8], size: [[2, 3], [5, 7]], color: 0x5a4a66, alpha: 0.6, drag: 2.5 });
    v.burst({ tex: 'circle_05', n: 50 * size, pos: V(0, 2.5, 0), radius: 1, speed: [5, 14], up: [2, 8], gravity: 9, life: [0.8, 1.8], size: [[0.3, 0.5], 0.05], color: 0xffe0a0, color2: color, drag: 1.2 });
    v.debris(V(0, 1.5, 0), { n: 16 * size, bronze: true, speed: [4, 10], up: [5, 11], size: [0.8, 1.8], life: 6 });
    v.cracks(V(0, 0, 0), { size: 12 * size, dur: 10, hot: color, variant: 1 });
    this.g.fx.shards(Math.round(24 * size));
  }

  // events raised by the boss animation itself
  event(name) {
    const v = this.v, W = this.world;
    if (name === 'land') {
      audio.sfxAt('b_land');
      FX.slam(v, V(0, 0, 0), { color: ORANGE, size: 1.6, rocks: 16 });
      W.addTrauma(0.9); W.fovPunch(0.06);
    } else if (name === 'roar') {
      audio.sfxAt('roar', { rate: 0.8 });
      for (let k = 0; k < 3; k++) v.after(k * 0.15, () => v.ring(V(0, 0, 0), { r0: 2, r1: 14, dur: 0.8, color: ORANGE, tname: 'light_02', alpha: 0.5 }));
      W.addTrauma(0.35);
    } else if (name === 'dying') {
      audio.sfxAt('b_dying');
      for (let k = 0; k < 10; k++) v.after(k * 0.11, () => v.burst({ tex: 'spark_05', n: 6, pos: V((Math.random() - 0.5) * 2.4, 1 + Math.random() * 3, (Math.random() - 0.5) * 2.4), speed: [4, 9], life: 0.4, size: [[0.5, 0.8], 0.05], color: 0xffffff, color2: ORANGE, gravity: 8 }));
    } else if (name === 'burst') {
      audio.sfxAt('b_burst');
      this._burst(1.8, ORANGE);
      this.g.onBossBurst?.();
      W.addTrauma(1); W.fovPunch(0.08);
      this.g.freeze = Math.max(this.g.freeze, 0.25);
    }
  }
}
