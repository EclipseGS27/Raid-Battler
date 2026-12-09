// How every skill looks and sounds: the clip, its speed, the frame the hit lands on, the
// weapon trail, the slash arcs, projectiles, impacts, camera, and the sound. Driven for every
// party member (local, bots and remote players), so the whole raid reads as alive. The fight
// state changes happen in game.js; this file only shows them.
import * as THREE from 'three';
import { ARENA_R, BOSS_R } from '../config.js';
import { FX } from './vfx.js';
import { audio } from '../audio/audio.js';
import { addPosition } from '../sim/fight.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COL = { guard: 0x4da3ff, medic: 0x3fd08a, striker: 0xff6fb5, ranger: 0x5ee0ff };
const LIGHT = { guard: 0xbfe0ff, medic: 0xb8ffe0, striker: 0xffc2e2, ranger: 0xc8f6ff };
const GOLD = 0xffd04d, WHITE = 0xfff4d6;

// melee weaponskills: clip, playback speed, hit time (clip seconds), slash arc, sound
const MELEE = {
  guard: [
    { anim: '1H_Melee_Attack_Chop', speed: 1.45, hit: 0.42, arc: { roll: Math.PI / 2, sweep: 2.4, r: 1.5, y: 1.3 }, sfx: 'g_slash' },
    { anim: '1H_Melee_Attack_Slice_Diagonal', speed: 1.45, hit: 0.38, arc: { roll: Math.PI / 2 - 0.75, sweep: 2.4, r: 1.6, y: 1.2, flip: true }, sfx: 'g_slash' },
    { anim: '1H_Melee_Attack_Slice_Horizontal', speed: 1.25, hit: 0.42, arc: { roll: 0.08, sweep: 3.2, r: 2.4, y: 1.05 }, sfx: 'g_finisher', big: true },
  ],
  striker: [
    { anim: '2H_Melee_Attack_Chop', speed: 1.5, hit: 0.62, arc: { roll: Math.PI / 2, sweep: 2.6, r: 2.1, y: 1.4 }, sfx: 's_heavy', crack: true },
    { anim: '2H_Melee_Attack_Slice', speed: 1.35, hit: 0.42, arc: { roll: 0.2, sweep: 3.2, r: 2.6, y: 1.1, flip: true }, sfx: 's_heavy' },
    { anim: '2H_Melee_Attack_Spin', speed: 1.7, hit: 0.55, spin: true, sfx: 's_spin', big: true },
  ],
};

export class SkillFx {
  constructor(game) {
    this.g = game; this.v = game.vfx; this.world = game.world;
    this.acc = game.members.map(() => 0);
    this.dome = null;
  }
  h(i) { return this.g.heroes[i]; }
  s(i) { return this.g.st[i]; }
  cls(i) { return this.g.members[i].cls; }
  vol(i) { return i === this.g.me ? 1 : 0.32; }
  sfx(i, name, opts = {}) { audio.sfxAt(name, { vol: this.vol(i), ...opts }); }
  pos(i, y = 0) { const s = this.s(i); return V(s.x, y, s.z); }
  // where a hit on the Warden lands: the bell's surface facing the attacker
  bossPoint(i, y = 2.1) { const s = this.s(i), r = Math.hypot(s.x, s.z) || 1; return V((s.x / r) * BOSS_R * 0.85, y, (s.z / r) * BOSS_R * 0.85); }
  facing(i, tp) { const s = this.s(i); return Math.atan2(tp.x - s.x, tp.z - s.z); }
  me(i) { return i === this.g.me; }
  shake(i, k) { if (this.me(i)) this.world.addTrauma(k); }

  // ---------- weaponskills and auto-attacks (sent over the network as an attack counter + key) ----------
  // key: combo0..2, bolt, shot, rend, snipe, volley, auto
  attack(i, key, tp, onHit) {
    const cls = this.cls(i), h = this.h(i), v = this.v, col = COL[cls];
    if (h.down) return;
    const auto = key === 'auto' || !key;
    if (auto && h.lockAnim > 0.25) return;           // the kit's own swings own the body
    h.face(tp.x, tp.z, 0.8);
    if (cls === 'guard' || cls === 'striker') {
      if (key === 'rend') return this._rend(i, tp, onHit);
      const step = auto ? 0 : +String(key).slice(5) || 0;
      const M = MELEE[cls][step];
      h.play(M.anim, { once: true, lock: Math.min(1.1, M.hit / M.speed + 0.35), fade: 0.06, speed: auto ? M.speed * 0.9 : M.speed });
      const delay = M.hit / (auto ? M.speed * 0.9 : M.speed);
      h.swing(delay + 0.12);
      if (!auto) this.sfx(i, 'whoosh', { heavy: cls === 'striker' });
      v.after(delay, () => {
        if (h.down) return;
        const f = this.facing(i, tp), s = this.s(i);
        const fwd = V(Math.sin(f), 0, Math.cos(f));
        if (M.spin) {
          // whirlwind: two full rings of steel around the striker
          for (let k = 0; k < 2; k++) v.after(k * 0.12, () => v.arc(this.pos(i), { facing: f + k * Math.PI, radius: 2.6, color: col, dur: 0.3, tname: 'twirl_02', roll: 0.05, sweep: Math.PI * 2, y: 1 }));
          v.burst({ tex: 'smoke_07', blend: 'normal', n: 10, pos: this.pos(i, 0.2), shape: 'ring', radius: 1, speed: [3, 6], up: [0.2, 1], life: [0.5, 0.8], size: [[0.8, 1.2], [2, 2.6]], color: 0x8a7a96, alpha: 0.45 });
        } else if (!auto || Math.random() < 0.5) {
          const a = M.arc;
          v.arc(V(s.x + fwd.x * 0.7, 0, s.z + fwd.z * 0.7), { facing: f, radius: a.r * (auto ? 0.8 : 1), color: auto ? LIGHT[cls] : col, dur: 0.22, tname: 'slash_03', roll: a.roll, sweep: a.sweep, y: a.y, flip: a.flip, alpha: auto ? 0.6 : 1 });
        }
        FX.hit(v, tp, col, M.big ? 1.6 : auto ? 0.7 : 1, fwd);
        if (M.crack && !auto) { const gp = V(s.x + fwd.x * 1.6, 0, s.z + fwd.z * 1.6); v.decal(gp, { tname: 'cracks', size: 2.4, alpha: 0.7, dur: 2.5 }); v.burst({ tex: 'dirt_02', blend: 'normal', n: 6, pos: gp.setY(0.2), speed: [2, 4], up: [2, 4], gravity: 12, life: [0.4, 0.7], size: [[0.4, 0.6], 0.3], color: 0x6d6178, alpha: 0.8 }); }
        if (M.big) { v.ring(tp.clone().setY(0), { r0: 0.3, r1: 2.6, dur: 0.35, color: col }); v.light(tp, { color: col, intensity: 18, dur: 0.25, dist: 7 }); }
        if (!auto) this.sfx(i, M.sfx); else if (this.me(i)) this.sfx(i, 'tap', { cls });
        this.shake(i, M.big ? 0.22 : auto ? 0 : 0.08);
        onHit?.();
      });
      return;
    }
    if (cls === 'medic') {
      h.play('Spellcast_Shoot', { once: true, lock: 0.45, fade: 0.06, speed: auto ? 1.1 : 1.3 });
      const rel = 0.33 / (auto ? 1.1 : 1.3);
      if (!auto) { v.decal(this.pos(i), { tname: 'magic_02', size: 1.8, color: col, blend: 'add', alpha: 0.8, dur: 0.6, spin: 4 }); this.sfx(i, 'm_cast'); }
      v.after(rel, () => {
        if (h.down) return;
        const from = h.weaponTip();
        v.flash(from, { size: 1.2, color: LIGHT.medic, dur: 0.15, tname: 'magic_05' });
        v.projectile(from, tp, { dur: auto ? 0.28 : 0.32, color: auto ? LIGHT.medic : 0x9cffd0, size: auto ? 0.7 : 1.1, head: 'magic_05', arc: 0.9, trailSize: auto ? 0.3 : 0.5,
          onHit: (p) => { FX.magicHit(v, p, col, auto ? 0.6 : 1); if (!auto) this.sfx(i, 'm_hit'); onHit?.(); } });
      });
      return;
    }
    // ranger
    if (key === 'snipe') return this._snipe(i, tp, onHit);
    if (key === 'volley') return this._volley(i, tp, onHit);
    h.play('1H_Ranged_Shoot', { once: true, lock: 0.4, fade: 0.05, speed: auto ? 1.2 : 1.4 });
    const rel = 0.22 / (auto ? 1.2 : 1.4);
    const twice = this.s(i).barrageUntil > this.g.t;
    v.after(rel, () => {
      if (h.down) return;
      for (let k = 0; k < (twice && !auto ? 2 : 1); k++) v.after(k * 0.09, () => {
        const from = h.weaponTip();
        v.flash(from, { size: 1, color: LIGHT.ranger, dur: 0.08, tname: 'muzzle_02' });
        const aim = tp.clone().add(V((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4));
        v.projectile(from, aim, { dur: 0.11, color: auto ? LIGHT.ranger : col, size: 0.6, head: 'star_06', arc: 0.05, trail: 'circle_05', trailSize: 0.22, trailLife: 0.12,
          onHit: (p) => { FX.hit(v, p, col, auto ? 0.6 : 0.9); onHit?.(); } });
        this.sfx(i, auto ? 'r_shot_soft' : 'r_shot');
      });
    });
  }

  _rend(i, tp, onHit) {
    const h = this.h(i), v = this.v, col = COL.striker;
    h.play('2H_Melee_Attack_Chop', { once: true, lock: 0.75, fade: 0.05, speed: 1.3 });
    const land = 0.62 / 1.3;
    h.hop(1.7, land); h.swing(land + 0.1);
    this.sfx(i, 's_leap');
    v.after(land, () => {
      if (h.down) return;
      const f = this.facing(i, tp), s = this.s(i);
      const gp = V(s.x + Math.sin(f) * 1.4, 0, s.z + Math.cos(f) * 1.4);
      v.arc(V(s.x + Math.sin(f) * 0.6, 0, s.z + Math.cos(f) * 0.6), { facing: f, radius: 2.4, color: col, dur: 0.25, tname: 'slash_03', roll: Math.PI / 2, sweep: 2.6, y: 1.6 });
      FX.slam(v, gp, { color: col, size: 0.55, rocks: 4 });
      FX.hit(v, tp, col, 1.6);
      this.sfx(i, 's_rend'); onHit?.();
      if (this.me(i)) { this.world.addTrauma(0.35); this.g.freeze = Math.max(this.g.freeze, 0.07); }
    });
  }

  _snipe(i, tp, onHit) {
    const h = this.h(i), v = this.v, col = COL.ranger;
    h.play('1H_Ranged_Aiming', { once: true, lock: 0.8, fade: 0.08 });
    this.sfx(i, 'r_charge');
    // laser sight and a gathering glint at the muzzle
    const sight = () => { const from = h.weaponTip(); v.beam(from, tp, { width: 0.05, color: 0xff6a6a, dur: 0.06, alpha: 0.9, shrinkW: false }); v.one('star_06', { pos: from, size: [0.4, 1.4], life: 0.08, color: LIGHT.ranger }); };
    for (let k = 0; k < 6; k++) v.after(k * 0.05, sight);
    v.after(0.32, () => {
      if (h.down) return;
      h.play('1H_Ranged_Shoot', { once: true, lock: 0.45, fade: 0.04, speed: 1.6 });
      v.after(0.12, () => {
        const from = h.weaponTip();
        v.flash(from, { size: 2.4, color: col, dur: 0.14, tname: 'muzzle_02' });
        v.ring(from, { r0: 0.2, r1: 1.6, dur: 0.25, color: 0xffffff, y: from.y, tname: 'circle_02' });
        v.beam(from, tp, { width: 0.32, color: 0xffffff, dur: 0.16, tname: 'bar', alpha: 1 });
        v.beam(from, tp, { width: 0.9, color: col, dur: 0.28, tname: 'bar', alpha: 0.8 });
        FX.hit(v, tp, col, 2.2);
        v.flash(tp, { size: 3, color: col, dur: 0.25, tname: 'star_09' });
        this.sfx(i, 'r_snipe'); onHit?.();
        if (this.me(i)) { this.world.addTrauma(0.25); this.g.freeze = Math.max(this.g.freeze, 0.06); }
      });
    });
  }

  _volley(i, tp, onHit) {
    const h = this.h(i), v = this.v, col = COL.ranger;
    h.play('Throw', { once: true, lock: 0.55, fade: 0.06, speed: 1.4 });
    this.sfx(i, 'r_volley');
    const targets = [];
    for (const [, a] of this.g.adds) if (!a.dead && !a.arrived) { const p = addPosition(a.add, a.spawnT, this.g.t); if (Math.hypot(p.x - this.s(i).x, p.z - this.s(i).z) < 10.5) targets.push(V(p.x, 1, p.z)); }
    if (!targets.length) targets.push(tp);
    v.after(0.38, () => {
      const from = h.weaponTip();
      targets.forEach((t, k) => { for (let j = 0; j < 3; j++) v.after(j * 0.05 + k * 0.03, () => {
        const aim = t.clone().add(V((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8));
        v.projectile(from, aim, { dur: 0.42, color: col, size: 0.55, head: 'star_06', arc: 3.4, trailSize: 0.25, onHit: (p) => { FX.hit(v, p, col, 0.8); if (j === 0) v.ring(p.clone().setY(0), { r0: 0.2, r1: 1.4, dur: 0.3, color: col }); if (j === 0 && k === 0) onHit?.(); } });
      }); });
    });
  }

  // ---------- cooldown skills (sent over the network as events) ----------
  skill(i, id, tgt = -1) {
    const h = this.h(i), v = this.v, cls = this.cls(i), col = COL[cls], p = this.pos(i);
    const chest = p.clone().setY(1.2);
    switch (id) {
      case 'cover':
        h.play('Block', { once: true, lock: 0.6 });
        v.flash(chest, { size: 3.2, color: col, dur: 0.35, tname: 'magic_03' });
        v.ring(p, { r0: 0.4, r1: 3.6, dur: 0.45, color: col });
        v.decal(p, { tname: 'magic_01', size: 7.2, color: col, blend: 'add', alpha: 0.6, dur: 1.2, spin: 1.5, fadeIn: 0.1 });
        this.sfx(i, 'g_cover');
        break;
      case 'rampart':
        h.play('Block_Attack', { once: true, lock: 0.6, speed: 1.2 });
        v.flash(chest, { size: 3, color: 0xa8b8d8, dur: 0.4, tname: 'magic_03' });
        v.burst({ tex: 'dirt_02', blend: 'normal', n: 14, pos: p.clone().setY(0.2), shape: 'ring', radius: 0.9, speed: [0.5, 1.5], up: [3, 6], gravity: 9, life: [0.6, 0.9], size: [[0.4, 0.7], 0.3], color: 0x8a8096, alpha: 0.9 });
        v.decal(p, { tname: 'cracks2', size: 2.6, alpha: 0.6, dur: 2 });
        v.ring(p, { r0: 1.6, r1: 0.6, dur: 0.35, color: 0xc8d8ff, power: 1 });
        this.sfx(i, 'g_rampart'); this.shake(i, 0.15);
        break;
      case 'rally': {
        h.play('Spellcast_Raise', { once: true, lock: 0.7, speed: 1.3 });
        v.after(0.35, () => {
          v.beam(p, p.clone().setY(9), { width: 1.4, color: GOLD, dur: 0.6 });
          v.ring(p, { r0: 0.5, r1: 8, dur: 0.7, color: col, alpha: 0.9 });
          v.ring(p, { r0: 0.5, r1: 8, dur: 0.9, color: GOLD, tname: 'light_02', alpha: 0.4 });
          const s = this.s(i);
          (s.rallyFor ?? []).forEach((j) => { const q = this.pos(j); v.burst({ tex: 'star_06', n: 10, pos: q, shape: 'disc', radius: 0.6, speed: 0.2, up: [3, 5], drag: 2, life: [0.6, 0.9], size: [[0.4, 0.6], 0.1], color: GOLD, color2: col }); v.flash(q.setY(1.2), { size: 2, color: col, dur: 0.3, tname: 'magic_05' }); });
        });
        this.sfx(i, 'g_rally');
        break;
      }
      case 'ward':
        h.play('Spellcasting', { once: true, lock: 0.6 });
        v.decal(p, { tname: 'magic_01', size: 3, color: col, blend: 'add', alpha: 1, dur: 0.9, spin: 2.5, grow: 3 });
        v.ring(p, { r0: 0.5, r1: 6, dur: 0.6, color: 0x7dffc4 });
        (this.s(i).wardFor ?? []).forEach((j) => { const q = this.pos(j, 1); v.flash(q, { size: 2.6, color: 0x7dffc4, dur: 0.4, tname: 'magic_03' }); v.burst({ tex: 'star_06', n: 8, pos: q, radius: 0.8, speed: 1.5, life: 0.5, size: [[0.3, 0.5], 0.05], color: 0xffffff, color2: 0x7dffc4 }); });
        this.sfx(i, 'ward');
        break;
      case 'mend': {
        h.play('Spellcast_Raise', { once: true, lock: 0.6, speed: 1.5 });
        this.sfx(i, 'm_mend');
        if (tgt < 0) break;
        const q = this.pos(tgt);
        v.after(0.2, () => {
          v.beam(h.weaponTip(), q.clone().setY(1.2), { width: 0.35, color: 0x7dffc4, dur: 0.3, tname: 'bar' });
          v.burst({ tex: 'twirl_01', n: 6, pos: q, shape: 'disc', radius: 0.5, speed: 0.2, up: [1.5, 3], drag: 1, life: [0.6, 0.9], size: [[0.8, 1.2], 0.3], color: 0x7dffc4, spin: 6 });
          v.burst({ tex: 'star_06', n: 12, pos: q.clone().setY(0.4), shape: 'disc', radius: 0.8, speed: 0.3, up: [2, 4], drag: 1.5, life: [0.5, 1], size: [[0.3, 0.5], 0.05], color: 0xffffff, color2: 0x3fd08a });
          v.flash(q.clone().setY(1), { size: 2.4, color: 0x7dffc4, dur: 0.3, tname: 'magic_05' });
          v.decal(q, { tname: 'magic_02', size: 2, color: 0x3fd08a, blend: 'add', alpha: 0.9, dur: 0.8, spin: 3 });
        });
        break;
      }
      case 'raise': {
        h.play('Spellcast_Long', { once: true, lock: 0.9, speed: 1.3 });
        this.sfx(i, 'raise');
        if (tgt < 0) break;
        const q = this.pos(tgt);
        v.beam(q, q.clone().setY(22), { width: 2.6, color: WHITE, dur: 1.3, alpha: 0.9, tname: 'trace_06', shrinkW: true });
        v.beam(q, q.clone().setY(22), { width: 1, color: 0xffffff, dur: 0.8 });
        v.decal(q, { tname: 'magic_01', size: 3.4, color: GOLD, blend: 'add', alpha: 1, dur: 1.6, spin: 1.2 });
        v.burst({ tex: 'star_06', n: 22, pos: q.clone().setY(5), radius: 1.5, speed: 0.3, up: -2, drag: 0.5, life: [1, 1.6], size: [[0.35, 0.55], 0.1], color: WHITE, color2: GOLD });
        v.light(q.clone().setY(2), { color: WHITE, intensity: 25, dur: 1, dist: 10 });
        break;
      }
      case 'dash': {
        h.play('Dodge_Forward', { once: true, lock: 0.3 });
        this.sfx(i, 's_dash');
        v.burst({ tex: 'smoke_07', blend: 'normal', n: 6, pos: p.clone().setY(0.2), speed: [1, 2], up: [0.3, 1], life: 0.6, size: [[0.6, 0.9], [1.6, 2]], color: 0x8a7a96, alpha: 0.5 });
        for (let k = 0; k < 10; k++) v.after(k * 0.03, () => {
          const q = this.pos(i, 0.9);
          v.one('circle_05', { pos: q, size: [1.6, 0.4], life: 0.3, color: col, alpha: 0.7 });
          v.one('spark_05', { pos: q.add(V((Math.random() - 0.5), Math.random() * 0.8 - 0.4, (Math.random() - 0.5))), size: [0.8, 0.2], life: 0.2, color: LIGHT.striker });
        });
        break;
      }
      case 'fury':
        h.play('Cheer', { once: true, lock: 0.5, speed: 1.4 });
        v.flash(chest, { size: 3.4, color: 0xff3a6a, dur: 0.35, tname: 'star_09' });
        v.ring(p, { r0: 0.3, r1: 3, dur: 0.45, color: col });
        v.burst({ tex: 'flame_05', n: 16, pos: p.clone().setY(0.3), shape: 'disc', radius: 0.8, speed: 0.3, up: [3, 6], drag: 1, life: [0.4, 0.7], size: [[0.8, 1.2], 0.2], color: 0xffc2a0, color2: 0xff2a5a });
        v.decal(p, { tname: 'scorch_01', size: 2.4, alpha: 0.6, dur: 3 });
        this.sfx(i, 's_fury'); this.shake(i, 0.15);
        break;
      case 'barrage':
        h.play('1H_Ranged_Reload', { once: true, lock: 0.6, speed: 1.4 });
        v.flash(chest, { size: 2.6, color: col, dur: 0.3, tname: 'magic_04' });
        v.ring(p, { r0: 0.3, r1: 2.4, dur: 0.4, color: col });
        v.burst({ tex: 'spark_05', n: 12, pos: chest, speed: [3, 6], life: 0.3, size: [[0.4, 0.6], 0.05], color: 0xffffff, color2: col });
        this.sfx(i, 'r_barrage');
        break;
      case 'wind':
        v.burst({ tex: 'star_06', n: 12, pos: p, shape: 'disc', radius: 0.6, speed: 0.2, up: [2, 4], drag: 1.5, life: [0.5, 0.9], size: [[0.3, 0.5], 0.05], color: 0xffffff, color2: 0x7dffc4 });
        v.flash(chest, { size: 2, color: 0x7dffc4, dur: 0.3, tname: 'magic_05' });
        break;
      default: break;
    }
  }

  // ---------- Limit Breaks ----------
  // returns the delay (s) until the hit lands, so the game can stagger the boss on it
  lb(i, cls, onImpact) {
    const h = this.h(i), v = this.v, col = COL[cls], p = this.pos(i);
    const W = this.world, g = this.g;
    const impact = (fn) => (k) => { fn(k); onImpact?.(); };
    switch (cls) {
      case 'guard': {
        h.play('2H_Melee_Attack_Chop', { once: true, lock: 1.1, speed: 1.2 });
        audio.sfxAt('lb_guard');
        v.after(0.55, impact(() => {
          FX.slam(v, p, { color: col, size: 1, rocks: 8 });
          v.ring(V(0, 0, 0), { r0: 1, r1: ARENA_R + 1, dur: 0.9, color: col });
          this._dome(g.wallUntil);
          W.addTrauma(0.6); W.fovPunch(0.05); g.freeze = Math.max(g.freeze, 0.12);
        }));
        return 0.55;
      }
      case 'medic': {
        h.play('Spellcast_Long', { once: true, lock: 1.2, speed: 1.1 });
        audio.sfxAt('lb_medic');
        v.decal(p, { tname: 'magic_01', size: 4, color: 0x7dffc4, blend: 'add', alpha: 1, dur: 1.6, spin: 3, grow: 1 });
        v.after(0.7, impact(() => {
          v.ring(V(0, 0, 0), { r0: 1, r1: ARENA_R + 1, dur: 1, color: 0x7dffc4 });
          v.ring(V(0, 0, 0), { r0: 1, r1: ARENA_R + 1, dur: 1.3, color: WHITE, tname: 'light_02', alpha: 0.6 });
          for (let j = 0; j < g.n; j++) {
            const q = this.pos(j);
            v.beam(q, q.clone().setY(24), { width: 3, color: 0xc8ffe8, dur: 1.2, tname: 'trace_06' });
            v.burst({ tex: 'star_06', n: 16, pos: q.clone().setY(0.4), shape: 'disc', radius: 1, speed: 0.3, up: [2, 5], drag: 1, life: [0.7, 1.2], size: [[0.4, 0.6], 0.1], color: 0xffffff, color2: 0x3fd08a });
          }
          v.burst({ tex: 'star_06', n: 60, pos: V(0, 9, 0), shape: 'disc', radius: ARENA_R, speed: 0.2, up: -3, drag: 0.3, life: [1.5, 2.4], size: [[0.3, 0.5], 0.1], color: WHITE, color2: 0x7dffc4 });
          v.light(V(0, 4, 0), { color: 0xc8ffe8, intensity: 60, dur: 1.4, dist: 30 });
          W.addTrauma(0.4); W.fovPunch(0.04);
        }));
        return 0.7;
      }
      case 'striker': {
        // a huge leap, a spin at the top, and a crash onto the bell
        h.play('2H_Melee_Attack_Spinning', { once: false, lock: 1.2, fade: 0.05 });
        h.hop(6.5, 0.95); h.face(0, 0, 1.4); h.swing(1);
        audio.sfxAt('lb_charge');
        v.burst({ tex: 'smoke_07', blend: 'normal', n: 12, pos: p.clone().setY(0.2), shape: 'ring', radius: 0.5, speed: [3, 6], up: [0.3, 1], life: 0.8, size: [[1, 1.4], [2.6, 3.2]], color: 0x8a7a96, alpha: 0.5 });
        for (let k = 0; k < 16; k++) v.after(k * 0.05, () => { const q = h.model.getWorldPosition(new THREE.Vector3()); q.y += 1; v.one('circle_05', { pos: q, size: [2, 0.4], life: 0.35, color: col, alpha: 0.6 }); });
        v.after(0.92, () => h.play('2H_Melee_Attack_Chop', { once: true, lock: 0.8, fade: 0.04, speed: 2 }));
        v.after(0.95, impact(() => this._bellbreak(i, col)));
        return 0.95;
      }
      case 'ranger': {
        h.play('1H_Ranged_Aiming', { once: true, lock: 1.4, fade: 0.08 }); h.face(0, 0, 1.6);
        audio.sfxAt('lb_charge');
        for (let k = 0; k < 14; k++) v.after(k * 0.05, () => {
          const from = h.weaponTip();
          v.burst({ tex: 'star_06', n: 3, pos: from, shape: 'sphere', radius: 1.8, speed: -5, drag: 0, life: 0.35, size: [[0.3, 0.5], 0.05], color: 0xffffff, color2: col });
          v.one('magic_04', { pos: from, size: [0.6 + k * 0.12, 0.3], life: 0.08, color: col });
        });
        v.after(0.72, () => h.play('1H_Ranged_Shoot', { once: true, lock: 0.6, fade: 0.04, speed: 1.2 }));
        v.after(0.78, impact(() => {
          const from = h.weaponTip(), to = this.bossPoint(i, 2.2);
          audio.sfxAt('lb_beam');
          v.beam(from, to, { width: 2.4, color: col, dur: 0.75, tname: 'bar' });
          v.beam(from, to, { width: 0.8, color: 0xffffff, dur: 0.6, tname: 'bar' });
          v.flash(from, { size: 4, color: col, dur: 0.3, tname: 'muzzle_02' });
          for (let k = 0; k < 6; k++) v.after(k * 0.08, () => { FX.hit(v, to, col, 2.2); v.ring(to.clone().setY(0), { r0: 0.5, r1: 4, dur: 0.4, color: col }); });
          this._bellbreak(i, col, 0.8);
        }));
        return 0.78;
      }
      default: return 0;
    }
  }

  _bellbreak(i, col, size = 1) {
    const v = this.v, W = this.world, g = this.g;
    const bp = this.bossPoint(i, 0);
    audio.sfxAt('lb');
    FX.slam(v, bp, { color: GOLD, size: 1.6 * size, rocks: 14 });
    v.flash(V(0, 3, 0), { size: 12 * size, color: GOLD, dur: 0.4, tname: 'light_02' });
    v.flash(bp.clone().setY(2), { size: 6, color: 0xffffff, dur: 0.2, tname: 'star_09' });
    v.burst({ tex: 'spark_05', n: 40, pos: bp.clone().setY(2), speed: [6, 16], up: [2, 6], gravity: 12, life: [0.4, 0.8], size: [[0.6, 0.9], 0.05], color: 0xffffff, color2: GOLD });
    v.light(V(0, 3, 0), { color: GOLD, intensity: 80, dur: 0.7, dist: 24 });
    for (let k = 0; k < 3; k++) v.after(k * 0.1, () => v.ring(V(0, 0, 0), { r0: BOSS_R, r1: ARENA_R + 1, dur: 0.7, color: k === 1 ? 0xffffff : GOLD, alpha: 0.9 }));
    g.boss.play('stagger', g.t); g.boss.squash = 1;
    g.fx.shards(16);
    W.addTrauma(0.9); W.fovPunch(0.07); g.freeze = Math.max(g.freeze, 0.16);
  }

  // Bronze Wall: a dome over the whole arena that lasts as long as the buff
  _dome(until) {
    if (this.dome) { this.v.scene.remove(this.dome); this.dome.traverse((o) => o.material?.dispose()); }
    const geo = new THREE.SphereGeometry(ARENA_R + 0.8, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const shell = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COL.guard, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(ARENA_R + 0.85, 3), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, wireframe: true, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(shell, wire);
    this.dome = g; this.domeUntil = until; this.domeT = 0;
    this.v.scene.add(g);
  }

  // continuous effects: buff auras, the dome
  update(dt) {
    const g = this.g, v = this.v, t = g.t;
    for (let i = 0; i < g.n; i++) {
      const s = g.st[i]; if (s.down) continue;
      let rate = 0, tex = null, col = 0, col2 = 0;
      if (s.furyUntil > t) { rate = 14; tex = 'flame_05'; col = 0xffb0c8; col2 = 0xff2a5a; }
      else if (s.barrageUntil > t) { rate = 8; tex = 'spark_05'; col = 0xffffff; col2 = COL.ranger; }
      else if (s.rampUntil > t) { rate = 5; tex = 'dirt_02'; col = 0x9a90a8; col2 = 0x6d6178; }
      if (!rate) continue;
      this.acc[i] += dt * rate;
      while (this.acc[i] > 1) {
        this.acc[i]--;
        const a = Math.random() * 6.28, r = 0.3 + Math.random() * 0.4;
        if (tex === 'dirt_02') v.one(tex, { blend: 'normal', pos: V(s.x + Math.cos(a) * 0.9, 0.3 + Math.random() * 1.4, s.z + Math.sin(a) * 0.9), v: V(-Math.sin(a) * 2, 0.4, Math.cos(a) * 2), size: [0.35, 0.2], life: 0.6, color: col, color2: col2, alpha: 0.9 });
        else v.one(tex, { pos: V(s.x + Math.cos(a) * r, 0.2 + Math.random() * 0.5, s.z + Math.sin(a) * r), v: V(0, 2 + Math.random() * 2, 0), size: [0.7, 0.15], life: 0.5, color: col, color2: col2 });
      }
    }
    if (this.dome) {
      this.domeT += dt;
      const left = this.domeUntil - t;
      const a = Math.min(1, this.domeT / 0.3) * Math.min(1, Math.max(0, left) / 0.5);
      this.dome.children[0].material.opacity = 0.08 * a * (1 + 0.3 * Math.sin(this.domeT * 4));
      this.dome.children[1].material.opacity = 0.07 * a;
      this.dome.children[1].rotation.y += dt * 0.1;
      if (left <= 0) { v.scene.remove(this.dome); this.dome.traverse((o) => o.material?.dispose()); this.dome = null; }
    }
  }
  dispose() { if (this.dome) { this.v.scene.remove(this.dome); this.dome = null; } }
}
export { COL as CLASS_FX_COLORS };
