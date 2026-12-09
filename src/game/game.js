// The fight controller: runs one attempt (a "pull") at the Bell Warden.
// Owns the local player (and bots when this client is the host), resolves mechanics for the
// members it owns, reads everyone else from room presence, and drives visuals + HUD.
//
// Classic action raid: everyone sees the cast bar and the telegraphs. Each class has a
// 4-slot kit (a global-cooldown weaponskill plus cooldowns), a Second Wind, and a class
// Limit Break that spends the shared party gauge.
import * as THREE from 'three';
import { ARENA_R, BOSS_R, CLASSES, GCD, MOVE_SPEED, ROLL_DIST, ROLL_TIME, ROLL_CD, ENRAGE_AT, DMG, DIFFS, SECOND_WIND, LB_RATE, LB_DPS, ANIM } from '../config.js';
import { buildSchedule, resolveMech, addPosition, bossMaxHp, solveSpot, steer, assignTowers, withOwners, TEAM_LEAD, MECH_NAMES, mechName, towerExclude } from '../sim/fight.js';
import { Boss } from './boss.js';
import { Telegraphs } from './telegraphs.js';
import { Fx } from './fx.js';
import { Hero, Add } from './actors.js';
import { audio } from '../audio/audio.js';
import { net } from '../net/net.js';
import { dist, clamp } from '../util/math.js';

const V3 = (x, z, y = 0) => new THREE.Vector3(x, y, z);
const BOSS_LINES = {
  pull: 'Little bells. Let us see how long you ring.',
  shatter: 'Cracked... but not SILENCED!',
  enrage: 'The hour is come. FINAL TOLL!',
  wipe: 'Silence.',
  victory: 'The hour... passes...',
  lb: 'What... was THAT?',
};

export class Game {
  // setup: { seed, diff, pull, best, members:[{id,name,cls,bot}], startAt (ms, my clock), myIndex, ownsBots, online, timeScale, autoplay }
  constructor(world, input, ui, setup) {
    this.world = world; this.input = input; this.ui = ui; this.s = setup;
    this.scene = world.scene;
    this.members = setup.members;
    this.n = this.members.length;
    this.me = setup.myIndex;
    this.diffId = DIFFS[setup.diff] ? setup.diff : 'normal';
    this.diff = DIFFS[this.diffId];
    this.groups = buildSchedule(setup.seed, this.n, this.diffId);
    this.maxBossHp = Math.round(bossMaxHp(this.members) * this.diff.hp);
    this.enrageAt = ENRAGE_AT;
    this.timeScale = setup.timeScale ?? 1;
    this.t = -99;
    this.over = null;
    this.overT = 0;
    this.phase = 1;

    this.boss = new Boss(this.scene, world);
    this.tele = new Telegraphs(this.scene);
    this.fx = new Fx(this.scene, world);

    this.st = this.members.map((m, i) => {
      const a = Math.PI / 2 + (i - (this.n - 1) / 2) * 0.5;
      const def = CLASSES[m.cls];
      return {
        x: Math.cos(a) * 7, z: Math.sin(a) * 7 + 1, rot: Math.PI, hp: def.hp, maxHp: def.hp, down: false, dm: 0, ad: {}, moving: false, vx: 0, vz: 0,
        rollT: 0, rollCd: 0, rollDir: { x: 0, z: 0 }, gcdAt: 0, cd: {}, swAt: 0, combo: 0, comboT: -9,
        wardUntil: -1, wardFor: [], coverUntil: -1, rampUntil: -1, rallyUntil: -1, rallyFor: [], furyUntil: -1, barrageUntil: -1,
        rv: null, ak: 0, akSeen: 0, hits: 0, deaths: 0, healed: 0, taken: 0, absorbUsed: new Set(), lastHitBy: '', vuln: -1,
        lb: 0, lu: 0, ev: [], evN: 0, stepAcc: 0, atkTimer: Math.random(), lbFullSince: -1,
      };
    });
    this.heroes = this.members.map((m, i) => { const h = new Hero(this.scene, m); h.pos.set(this.st[i].x, 0, this.st[i].z); h.rot = h.targetRot = Math.PI; return h; });
    if (this.heroes[this.me]) this.heroes[this.me].setMe(true);

    this.resolved = new Set();
    this.animated = new Set();
    this.towerOwners = new Map(); // group idx -> owners, frozen when the cast starts (bots pick towers)
    this.adds = new Map();
    this.replay = [];
    this.replayAcc = 0;
    this.announced = new Set();
    this.evSeen = new Set();      // network events already applied
    this.wallUntil = -1;          // Guard Limit Break, party-wide
    this.freeze = 0;
    this.mechFails = 0;
    this.ui.fightStart(this);
  }

  // ---------- helpers ----------
  owns(i) { return i === this.me || (this.s.ownsBots && this.members[i].bot); }
  alive(i) { return !this.st[i].down; }
  def(i) { return CLASSES[this.members[i].cls]; }
  castLead(g) { return Math.min(...g.mechs.map((m) => TEAM_LEAD[m.kind] ?? 3)) * this.diff.lead; }
  described(g) {
    if (!g.mechs.some((m) => m.kind === 'towers')) return g;
    let owners = this.towerOwners.get(g.idx);
    if (!owners) { const m = g.mechs.find((mm) => mm.kind === 'towers'); owners = assignTowers(m, this.st, this.st.map((s) => !s.down), towerExclude(g, this.members)); }
    return withOwners(g, owners);
  }
  lbGauge() { return clamp(this.st.reduce((a, s) => a + s.lb, 0) - 100 * this.st.reduce((a, s) => a + s.lu, 0), 0, 100); }
  cdLeft(i, id) { return Math.max(0, (this.st[i].cd[id] ?? 0) - this.t); }
  gcdLeft(i) { return Math.max(0, this.st[i].gcdAt - this.t); }

  // ---------- main update ----------
  update(rawDt) {
    let tNow;
    if (this.timeScale === 1) tNow = (Date.now() - this.s.startAt) / 1000;
    else { this._simT = (this._simT ?? Math.max((Date.now() - this.s.startAt) / 1000, -4)) + Math.min(rawDt, 0.25) * this.timeScale; tNow = this._simT; }
    if (this.tPrev == null) this.tPrev = tNow - 1 / 60;
    let span = tNow - this.tPrev;
    if (span > 0.5) { this.tPrev = tNow - 0.5; span = 0.5; }
    if (span < 0) span = 0;
    const steps = Math.min(30, Math.max(1, Math.ceil(span / (1 / 60))));
    const dt = span / steps;
    this._readNet();
    const inp = this.input.state();
    for (let k = 0; k < steps; k++) {
      this.t = this.tPrev + dt * (k + 1);
      if (!this.over) {
        this._localPlayer(dt, k === 0 ? inp : null);
        if (this.s.ownsBots) for (let i = 0; i < this.n; i++) if (this.members[i].bot) this._bot(i, dt);
        for (let i = 0; i < this.n; i++) if (this.owns(i)) { this._combat(i, dt); this._regen(i, dt); }
        this._mechanics();
        this._bossAuto();
        this._addsUpdate();
        this._revives(dt);
        this._checkEnd();
      } else this.overT += dt;
      this._record(dt);
    }
    this.tPrev = tNow;
    this.t = tNow;
    this._countdown();
    this._publish();
    this._visuals(Math.min(rawDt, 0.1));
    this.ui.fightUpdate(this);
  }

  _countdown() {
    for (const n of [3, 2, 1, 0]) {
      const key = 'cd' + n;
      if (!this.announced.has(key) && this.t >= -n - 0.02 && this.t < -n + 0.5) { this.announced.add(key); audio.sfxAt('count', { n }); if (n === 0) { this.ui.flashWord('PULL!'); audio.sfxAt('roar', { rate: 0.9 }); this.boss.play('summon', this.t, { dur: 1.6 }); } }
    }
    if (!this.announced.has('line-pull') && this.t >= -3.6) { this.announced.add('line-pull'); this.ui.bossLine(BOSS_LINES.pull); }
  }

  // ---------- local player ----------
  _localPlayer(dt, inp) {
    const i = this.me, s = this.st[i];
    if (this.s.autoplay) { this._bot(i, dt, true); return; }
    s.rollCd -= dt;
    if (!inp) inp = this._lastInp || { x: 0, z: 0 };
    else this._lastInp = { x: inp.x, z: inp.z, interact: inp.interact };
    if (this.t < 0 || s.down) { s.moving = false; s.vx = s.vz = 0; return; }
    let vx = inp.x, vz = inp.z;
    const len = Math.hypot(vx, vz);
    if (len > 1) { vx /= len; vz /= len; }
    if (inp.roll && s.rollCd <= 0) {
      const dx = len > 0.1 ? vx / Math.max(len, 1e-3) : Math.sin(s.rot), dz = len > 0.1 ? vz / Math.max(len, 1e-3) : Math.cos(s.rot);
      s.rollT = ROLL_TIME; s.rollCd = ROLL_CD; s.rollDir = { x: dx, z: dz }; audio.sfxAt('roll');
      this.heroes[i].play('Dodge_Forward', { once: true, lock: ROLL_TIME + 0.05, fade: 0.05 });
      this.fx.dust(s.x, s.z, 4, 0xb7a9c2, 0.5);
    }
    if (inp.slots) inp.slots.forEach((on, k) => { if (on) this.use(i, k); });
    if (inp.lb) this.useLb(i);
    if (inp.wind) this.secondWind(i);
    const tx = vx * MOVE_SPEED, tz = vz * MOVE_SPEED;
    const acc = 60 * dt;
    const dvx = tx - s.vx, dvz = tz - s.vz, dl = Math.hypot(dvx, dvz);
    if (dl <= acc) { s.vx = tx; s.vz = tz; } else { s.vx += (dvx / dl) * acc; s.vz += (dvz / dl) * acc; }
    this._move(i, s.vx / MOVE_SPEED, s.vz / MOVE_SPEED, dt);
    s.reviving = !!inp.interact;
  }

  _move(i, vx, vz, dt, speedMul = 1) {
    const s = this.st[i];
    let mx = vx * MOVE_SPEED * speedMul, mz = vz * MOVE_SPEED * speedMul;
    if (s.rollT > 0) { s.rollT -= dt; const sp = ROLL_DIST / ROLL_TIME; mx = s.rollDir.x * sp; mz = s.rollDir.z * sp; }
    s.x += mx * dt; s.z += mz * dt;
    const r = Math.hypot(s.x, s.z);
    if (r > ARENA_R) { s.x *= ARENA_R / r; s.z *= ARENA_R / r; }
    if (r < BOSS_R + 0.45) { const k = (BOSS_R + 0.45) / Math.max(r, 0.01); s.x *= k; s.z *= k; }
    const sp = Math.hypot(mx, mz);
    s.moving = sp > 0.5;
    if (sp > 0.5) { s.rot = Math.atan2(mx, mz); s.stepAcc += sp * dt; if (s.stepAcc > 1.1) { s.stepAcc = 0; if (i === this.me) audio.sfxAt('step'); } }
  }

  // ---------- the kit ----------
  // what a hit lands on: the nearest skeleton in range, else the Warden if in range, else nothing
  _target(i) {
    const s = this.st[i], def = this.def(i);
    const add = this._nearestAdd(s, def.range + 0.6);
    if (add) return { add };
    if (Math.hypot(s.x, s.z) - BOSS_R <= def.range + 0.4) return { boss: true };
    return null;
  }
  _dmgMul(i) { const s = this.st[i]; return (s.furyUntil > this.t ? 1.3 : 1); }
  _hit(i, pot, { big = false, quiet = false, anim = null } = {}) {
    const s = this.st[i], def = this.def(i), tg = this._target(i);
    if (!tg) return false;
    const crit = Math.random() < 0.12;
    let dmg = pot * def.dps * this._dmgMul(i) * (crit ? 1.5 : 1);
    if (s.barrageUntil > this.t && this.members[i].cls === 'ranger') dmg *= 2;
    if (tg.add) s.ad[tg.add.id] = (s.ad[tg.add.id] || 0) + dmg * 1.6;
    else s.dm += dmg;
    s.lb += dmg * LB_RATE.perDamage;
    s.ak++; s.an = anim;
    if (i === this.me && !quiet) {
      const p = tg.add ? tg.add.p : { x: s.x * 0.42, z: s.z * 0.42 };
      this.fx.number(p.x, tg.add ? 2.4 : 3.6, p.z, `${Math.round(dmg)}${crit ? '!' : ''}`, crit ? '#ffd04d' : '#ffffff', crit || big ? 1.1 : 0.75);
      audio.sfxAt('strike', { perfect: crit || big, magic: this.members[i].cls === 'medic' });
      if (big) { this.freeze = Math.max(this.freeze, 0.05); this.world.addTrauma(0.15); }
    }
    return true;
  }
  _ev(i, ev) { const s = this.st[i]; ev.id = `${i}:${++s.evN}`; ev.t = Math.round(this.t * 100) / 100; s.ev.push(ev); if (s.ev.length > 12) s.ev.shift(); this.evSeen.add(ev.id); }

  // use slot k (0-3) of member i's kit; returns true if something happened
  use(i, k) {
    const s = this.st[i], m = this.members[i], def = this.def(i), sk = def.skills[k];
    if (!sk || s.down || this.t < 0 || this.over) return false;
    if (sk.gcd ? this.gcdLeft(i) > 0 : this.cdLeft(i, sk.id) > 0) return false;
    const h = this.heroes[i];
    let ok = true;
    switch (sk.id) {
      case 'combo': {
        if (this.t - s.comboT > 6) s.combo = 0;
        ok = this._hit(i, sk.combo[s.combo], { big: s.combo === 2, anim: ANIM[m.cls].combo[s.combo] });
        if (ok) { s.combo = (s.combo + 1) % 3; s.comboT = this.t; }
        break;
      }
      case 'bolt': case 'shot': ok = this._hit(i, sk.pot, { anim: ANIM[m.cls][sk.id] }); break;
      case 'rend': case 'snipe': ok = this._hit(i, sk.pot, { big: true, anim: ANIM[m.cls][sk.id] }); if (ok && i === this.me) audio.sfxAt('impact'); break;
      case 'mend': {
        let best = -1, bf = 0.999;
        for (let j = 0; j < this.n; j++) { const o = this.st[j]; if (o.down || dist(o.x, o.z, s.x, s.z) > 14) continue; const f = o.hp / o.maxHp; if (f < bf) { bf = f; best = j; } }
        if (best < 0) { ok = false; if (i === this.me) this.ui.toast('Everyone in range is at full health', 'warn'); break; }
        this._heal(i, best, sk.heal);
        h.play(ANIM.medic.mend, { once: true, lock: 0.6 });
        break;
      }
      case 'ward':
        s.wardUntil = this.t + 7;
        s.wardFor = this.members.map((_, j) => j).filter((j) => dist(this.st[j].x, this.st[j].z, s.x, s.z) < 6 && this.alive(j));
        h.play('Spellcasting', { once: true, lock: 0.6 }); audio.sfxAt('ward'); this.fx.shockwave(s.x, s.z, 0.5, 6, 0.6, 0x7dffc4);
        break;
      case 'raise': {
        let best = -1, bd = 12;
        for (let j = 0; j < this.n; j++) { const o = this.st[j]; if (!o.down || j === i) continue; const d = dist(o.x, o.z, s.x, s.z); if (d < bd) { bd = d; best = j; } }
        if (best < 0) { ok = false; if (i === this.me) this.ui.toast('Nobody to raise within 12 m', 'warn'); break; }
        if (this.owns(best)) this._raise(best, 0.5); else this._ev(i, { k: 'raise', tgt: best });
        audio.sfxAt('raise');
        h.play(ANIM.medic.raise, { once: true, lock: 0.9 }); this.fx.pillar(this.st[best].x, this.st[best].z, 0xfff4d6);
        break;
      }
      case 'cover': s.coverUntil = this.t + 4; h.play('Block', { once: true, lock: 0.6 }); audio.sfxAt('cover'); this.fx.shockwave(s.x, s.z, 0.5, 3.6, 0.5, 0x4da3ff); break;
      case 'rampart': s.rampUntil = this.t + 8; h.play(ANIM.guard.rampart, { once: true, lock: 0.6 }); audio.sfxAt('cover'); break;
      case 'rally':
        s.rallyUntil = this.t + 10;
        s.rallyFor = this.members.map((_, j) => j).filter((j) => dist(this.st[j].x, this.st[j].z, s.x, s.z) < 8 && this.alive(j));
        h.play('Cheer', { once: true, lock: 0.6 }); audio.sfxAt('ward'); this.fx.shockwave(s.x, s.z, 0.5, 8, 0.7, 0x4da3ff);
        break;
      case 'dash': {
        const dx = Math.sin(s.rot), dz = Math.cos(s.rot);
        s.rollT = 0.28; s.rollDir = { x: dx * 2.2, z: dz * 2.2 }; h.play('Dodge_Forward', { once: true, lock: 0.3 }); audio.sfxAt('roll');
        break;
      }
      case 'fury': s.furyUntil = this.t + 12; h.play('Cheer', { once: true, lock: 0.5 }); audio.sfxAt('lbready'); this.fx.shockwave(s.x, s.z, 0.3, 2, 0.5, 0xff6fb5); break;
      case 'barrage': s.barrageUntil = this.t + 10; h.play(ANIM.ranger.barrage, { once: true, lock: 0.6 }); audio.sfxAt('lbready'); this.fx.shockwave(s.x, s.z, 0.3, 2, 0.5, 0x5ee0ff); break;
      case 'volley': {
        let any = false;
        for (const [id, a] of this.adds) {
          if (a.dead || a.arrived) continue;
          const p = addPosition(a.add, a.spawnT, this.t);
          if (dist(p.x, p.z, s.x, s.z) < 10) { s.ad[id] = (s.ad[id] || 0) + 45; any = true; this.fx.projectile(V3(s.x, s.z, 1.2), V3(p.x, p.z, 1), 0x5ee0ff); }
        }
        this._hit(i, 1.2, { quiet: !any, anim: ANIM.ranger.volley });
        audio.sfxAt('swing');
        break;
      }
      default: break;
    }
    if (!ok) { if (i === this.me && sk.gcd) this.ui.flashSlot(k, 'oor'); return false; }
    if (sk.gcd) s.gcdAt = this.t + GCD; else s.cd[sk.id] = this.t + sk.cd;
    if (i === this.me) this.ui.flashSlot(k, 'used');
    if (sk.id !== 'combo' && sk.id !== 'bolt' && sk.id !== 'shot') this._ev(i, { k: 'fx', s: sk.id });
    return true;
  }

  _heal(i, j, amount) {
    const o = this.st[j];
    if (this.owns(j)) { const before = o.hp; o.hp = Math.min(o.maxHp, o.hp + amount); this.st[i].healed += o.hp - before; }
    else { this._ev(i, { k: 'heal', tgt: j, amt: amount }); this.st[i].healed += amount; }
    this.fx.number(o.x, 2.6, o.z, `+${amount}`, '#7dffc4', 0.9);
    this.fx.spark(o.x, 1, o.z, 0x7dffc4, 6);
    if (i === this.me || j === this.me) audio.sfxAt('heal');
  }

  secondWind(i) {
    const s = this.st[i];
    if (s.down || this.t < 0 || s.swAt > this.t) return false;
    s.swAt = this.t + SECOND_WIND.cd;
    this.heroes[i].play('Use_Item', { once: true, lock: 0.6 });
    const amt = Math.round(s.maxHp * SECOND_WIND.heal);
    s.hp = Math.min(s.maxHp, s.hp + amt);
    if (i === this.me) { audio.sfxAt('heal'); this.fx.number(s.x, 2.6, s.z, `+${amt}`, '#7dffc4', 0.9); }
    return true;
  }

  useLb(i) {
    const s = this.st[i], m = this.members[i];
    if (s.down || this.t < 0 || this.over) return false;
    if (this.lbGauge() < 100) { if (i === this.me) { audio.sfxAt('err'); this.ui.toast('Limit Break is not full yet', 'warn'); } return false; }
    s.lu++;
    this._ev(i, { k: 'lb', cls: m.cls });
    this._lbEffect(i, m.cls, this.t);
    return true;
  }
  _lbEffect(i, cls, at) {
    const def = CLASSES[cls];
    this.heroes[i]?.play(ANIM[cls].lb, { once: true, lock: 1.2 });
    this.ui.flashWord(def.lb.name.toUpperCase(), 'gold');
    this.ui.toast(`${this.members[i].name}: ${def.lb.name}!`, 'good');
    audio.sfxAt('lb'); this.world.addTrauma(0.6); this.world.fovPunch(0.05); this.freeze = Math.max(this.freeze, 0.12);
    if (cls === 'guard') { this.wallUntil = at + 8; this.fx.shockwave(0, 0, 1, ARENA_R + 1, 1, 0x4da3ff); }
    else if (cls === 'medic') {
      this.fx.shockwave(0, 0, 1, ARENA_R + 1, 1, 0x7dffc4);
      for (let j = 0; j < this.n; j++) if (this.owns(j)) { if (this.st[j].down) this._raise(j, 1); else this.st[j].hp = this.st[j].maxHp; }
    } else {
      this.boss.play('stagger', this.t, { dur: 1.4 }); this.boss.squash = 1;
      this.fx.shockwave(0, 0, 1, ARENA_R, 0.8, 0xffd04d); this.fx.shards(16);
      this.ui.bossLine(BOSS_LINES.lb);
      if (this.owns(i)) { this.st[i].dm += this.maxBossHp * LB_DPS; }
      this.fx.number(0, 5.5, 0, `${Math.round(this.maxBossHp * LB_DPS)}`, '#ffd04d', 2.4);
    }
  }

  // ---------- bots ----------
  // a bot acts on an attack once its telegraph has been up for its reaction time
  _belief(i, g, self) {
    const lead = this.castLead(g);
    const react = self ? 0.25 : this.diff.react + ((i * 37) % 10) / 50;
    return this.t >= g.t - lead + react ? this.described(g) : null;
  }
  _bot(i, dt, self = false) {
    const s = this.st[i], m = this.members[i], def = this.def(i);
    s.rollCd -= dt;
    if (this.t < 0 || s.down) { s.moving = false; return; }
    const upcoming = this.groups.filter((g) => g.t > this.t - 0.05 && g.t < this.t + 6 && g.mechs.some((mm) => !['shatter', 'enrage', 'adds'].includes(mm.kind)));
    let known = null;
    for (const g of upcoming) { const b = this._belief(i, g, self); if (b) { known = b; break; } }
    const soon = (kinds, within) => this.groups.find((g) => g.t > this.t && g.t - this.t < within && g.mechs.some((mm) => kinds.includes(mm.kind)));
    let goal;
    if (known) goal = solveSpot(known, i, this.members, this.st, s);
    else {
      const downIdx = this.st.findIndex((o, j) => o.down && j !== i);
      const danger = this.groups.find((g) => g.t > this.t && g.t < this.t + 3.5 && !g.mechs.every((mm) => mm.kind === 'adds'));
      const target = this._nearestAdd(s, 30);
      if (downIdx >= 0 && !danger && m.cls !== 'medic' && !this.st.some((o, j) => j !== i && !o.down && this.members[j].cls === 'medic')) {
        const d = this.st[downIdx]; goal = { x: d.x + 0.6, z: d.z + 0.6 }; s.reviving = dist(s.x, s.z, d.x, d.z) < 1.6;
      } else if (target && !danger && m.cls !== 'guard') {
        s.reviving = false;
        const melee = def.range < 5, dd = dist(s.x, s.z, target.p.x, target.p.z), want = melee ? 1.4 : Math.min(def.range - 1, 7);
        goal = dd > want ? { x: target.p.x + (s.x - target.p.x) * (want / dd), z: target.p.z + (s.z - target.p.z) * (want / dd) } : { x: s.x, z: s.z };
      } else {
        s.reviving = false;
        const a = Math.PI / 2 + (i - (this.n - 1) / 2) * 0.5;
        const r = def.range < 5 ? BOSS_R + 1.5 : 6.2;
        goal = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      }
    }
    const st = steer(s, goal), d = st.d;
    let vx = 0, vz = 0;
    if (d > 0.2) { vx = st.x; vz = st.z; if (d < 0.8) { vx *= d / 0.8; vz *= d / 0.8; } }
    if (known && d > 4 && s.rollCd <= 0 && known.t - this.t < d / MOVE_SPEED + 0.2) { s.rollT = ROLL_TIME; s.rollCd = ROLL_CD; s.rollDir = { x: vx, z: vz }; this.heroes[i].play('Dodge_Forward', { once: true, lock: ROLL_TIME, fade: 0.05 }); }
    this._move(i, vx, vz, dt);
    if (!s.moving) s.rot = Math.atan2(-s.x, -s.z);

    // ---- rotation ----
    const me = known;
    const has = (k) => me && me.mechs.some((mm) => mm.kind === k);
    const hpF = s.hp / s.maxHp;
    if (hpF < 0.45) this.secondWind(i);
    if (m.cls === 'guard') {
      if (has('buster') && me.mechs.find((mm) => mm.kind === 'buster').target !== i && me.t - this.t < 1.6) this.use(i, 1);
      if (hpF < 0.6 || (has('buster') && me.mechs.find((mm) => mm.kind === 'buster').target === i)) this.use(i, 2);
      if (soon(['shatter', 'stack', 'spread'], 1.8)) this.use(i, 3);
      this.use(i, 0);
    } else if (m.cls === 'medic') {
      if (this.st.some((o, j) => o.down && j !== i && dist(o.x, o.z, s.x, s.z) < 12)) this.use(i, 3);
      if (soon(['shatter', 'stack', 'spread', 'towers'], 1.6)) this.use(i, 2);
      const low = this.st.some((o) => !o.down && o.hp / o.maxHp < 0.72 && dist(o.x, o.z, s.x, s.z) < 14);
      if (low) this.use(i, 1); else this.use(i, 0);
    } else if (m.cls === 'striker') {
      if (this.t > 6) this.use(i, 3);
      this.use(i, 2); this.use(i, 0);
    } else if (m.cls === 'ranger') {
      if (this._nearestAdd(s, 10)) this.use(i, 1);
      if (this.t > 6) this.use(i, 3);
      this.use(i, 2); this.use(i, 0);
    }
    // Limit Break: bots leave it to the humans for a while, then use it themselves
    const full = this.lbGauge() >= 100;
    if (full && s.lbFullSince < 0) s.lbFullSince = this.t; else if (!full) s.lbFullSince = -1;
    const humanParty = this.members.some((mm, j) => !mm.bot && !(self && j === i));
    const waited = s.lbFullSince >= 0 && this.t - s.lbFullSince > (humanParty ? 12 : 1);
    if (full && waited && !soon(['cleave', 'inout', 'spread', 'stack', 'towers', 'buster'], 2.5)) {
      const downs = this.st.filter((o) => o.down).length;
      if (m.cls === 'medic' && downs >= 2) this.useLb(i);
      else if ((m.cls === 'striker' || m.cls === 'ranger') && downs < 2) this.useLb(i);
    }
  }

  _nearestAdd(s, range) {
    let best = null, bd = range;
    for (const [id, a] of this.adds) {
      if (a.dead || a.arrived || this.t < a.spawnT + 0.8) continue;
      const p = addPosition(a.add, a.spawnT, this.t);
      const d = dist(p.x, p.z, s.x, s.z);
      if (d < bd) { bd = d; best = { id, p }; }
    }
    return best;
  }

  // auto-attacks: a small steady floor under the kit
  _combat(i, dt) {
    const s = this.st[i], def = this.def(i);
    if (s.down || this.t < 1 || this.bossDead()) return;
    const tg = this._target(i);
    if (!tg) return;
    const d = def.dps * dt * 0.3 * this._dmgMul(i);
    if (tg.add) s.ad[tg.add.id] = (s.ad[tg.add.id] || 0) + d * 1.6; else s.dm += d;
    s.lb += d * LB_RATE.perDamage;
    s.atkTimer -= dt;
    if (s.atkTimer <= 0 && !s.moving && this.gcdLeft(i) <= 0.2) { s.atkTimer = 2.4; s.ak++; }
  }

  _regen(i, dt) {
    const s = this.st[i];
    if (s.down || this.t < 0 || s.hp >= s.maxHp) return;
    s.hp = Math.min(s.maxHp, s.hp + (this.diffId === 'story' ? 1.5 : 0.5) * dt);
  }

  bossHp() { let dmg = 0; for (const s of this.st) dmg += s.dm; return Math.max(0, this.maxBossHp - dmg); }
  bossDead() { return this.bossHp() <= 0; }
  addDamage(id) { let d = 0; for (const s of this.st) d += s.ad[id] || 0; return d; }

  // ---------- mechanics ----------
  _mechanics() {
    const t = this.t;
    for (const g of this.groups) {
      const lead = this.castLead(g);
      // freeze tower picks when the cast starts, so bots commit to one
      if (t >= g.t - lead && !this.towerOwners.has(g.idx) && g.mechs.some((m) => m.kind === 'towers')) this.towerOwners.set(g.idx, assignTowers(g.mechs.find((m) => m.kind === 'towers'), this.st, this.st.map((s) => !s.down), towerExclude(g, this.members)));
      if (!this.animated.has(g.idx + 'c') && t >= g.t - 2 && t < g.t) {
        this.animated.add(g.idx + 'c');
        const leadM = g.mechs.find((m) => ['cleave', 'buster', 'inout'].includes(m.kind)) ?? g.mechs[0];
        if (!g.mechs.some((m) => m.kind === 'enrage' || m.kind === 'adds')) this.boss.play('charge', t, { dur: 1.45, kind: leadM.kind, dir: leadM.dir, out: leadM.out, target: leadM.target != null ? this.st[leadM.target] : null });
      }
      if (!this.animated.has(g.idx + 's') && t >= g.t - 0.66 && t < g.t + 0.2) { this.animated.add(g.idx + 's'); this._bossStrikeAnim(g); }
      if (t >= g.t - 2) this.boss.charge = Math.max(this.boss.charge, clamp(1 - (g.t - t) / 2, 0, 1));
      if (t >= g.t - lead && t < g.t + 0.3 && g.mechs.some((m) => m.rev)) this.boss.blue = Math.min(1, this.boss.blue + 0.08);
      for (const m of g.mechs) {
        if (this.resolved.has(m.id) || t < m.t) continue;
        this.resolved.add(m.id);
        this._resolve(m, g);
      }
      if (g.phase === 2 && t >= g.t && this.phase < 2) this._phase2();
    }
    if (!this.groups.some((g) => g.t > t - 0.3 && g.t - t < 3.2 && g.mechs.some((m) => m.rev))) this.boss.blue = Math.max(0, this.boss.blue - 0.05);
    if (this.boss.charge > 0 && !this.groups.some((g) => g.t > t && g.t - t < 2)) this.boss.charge = Math.max(0, this.boss.charge - 0.05);
    if (t > this.enrageAt - 25 && !this.announced.has('enrage')) {
      this.announced.add('enrage'); this.ui.bossLine(BOSS_LINES.enrage); this.ui.flashWord('25 SECONDS', 'red');
      audio.setLayer(2); audio.sfxAt('roar', { rate: 0.7 }); this.boss.enraged = true; this.world.addTrauma(0.5);
    }
  }

  _phase2() {
    this.phase = 2; this.boss.setPhase(2); audio.setLayer(1);
    this.ui.phaseCard('Phase 2', 'Two attacks at once');
    this.ui.bossLine(BOSS_LINES.shatter);
    this.freeze = 0.25;
    this.world.addTrauma(0.9); this.world.fovPunch(0.06);
    this.world.tint(0xff6a3a, 1.2);
  }

  _bossStrikeAnim(g) {
    const kinds = g.mechs.map((m) => m.kind);
    const t = this.t;
    if (kinds.includes('cleave')) this.boss.play('cleave', t, { dur: 1.1, dir: g.mechs.find((m) => m.kind === 'cleave').dir });
    else if (kinds.includes('inout')) this.boss.play(g.mechs.find((m) => m.kind === 'inout').out ? 'slam' : 'toll', t, { dur: 1.2 });
    else if (kinds.includes('buster')) { const b = g.mechs.find((m) => m.kind === 'buster'); this.boss.play('punch', t, { dur: 1.1, target: this.st[b.target] }); }
    else if (kinds.includes('adds')) this.boss.play('summon', t - 2, { dur: 2.4 });
    else if (kinds.includes('shatter')) this.boss.play('stagger', t, { dur: 1.6 });
    else this.boss.play('cast', t, { dur: 1.1 });
  }

  _resolve(m, g) {
    const t = this.t, me = this.st[this.me];
    const near = (x, z, r) => dist(me.x, me.z, x, z) < r;
    switch (m.kind) {
      case 'cleave': audio.sfxAt('sweep'); audio.sfxAt('toll'); this.world.addTrauma(0.25); { const d = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[m.dir]; for (let k = 0; k < 5; k++) this.fx.dust(d[0] * (3 + k * 1.6), d[1] * (3 + k * 1.6), 3); } break;
      case 'inout': audio.sfxAt(m.out ? 'boom' : 'toll', { big: !m.out }); this.world.addTrauma(0.3); this.fx.shockwave(0, 0, m.out ? 1 : ARENA_R, m.out ? 5.8 : 4.3, 0.55, 0xff3b2f); if (m.out) this.fx.dust(0, 0, 20, 0xb7a9c2, 1.6); break;
      case 'spread': audio.sfxAt('toll'); audio.sfxAt('impact'); for (let i = 0; i < this.n; i++) if (this.alive(i)) this.fx.shockwave(this.st[i].x, this.st[i].z, 0.4, 3, 0.4, 0xff3b2f); break;
      case 'stack': audio.sfxAt('toll'); audio.sfxAt('impact'); { const p = this.st[m.target]; this.fx.shockwave(p.x, p.z, 3.2, 0.3, 0.45, 0xffd04d); this.fx.flashDisc(p.x, p.z, 2.8, 0xffd04d); } break;
      case 'towers': audio.sfxAt('toll'); for (const w of m.towers) { this.fx.flashDisc(w.x, w.z, 1.7, 0xfff4d6); this.fx.shockwave(w.x, w.z, 0.3, 2.2, 0.4, 0xfff4d6); } break;
      case 'buster': audio.sfxAt('boom'); { const p = this.st[m.target]; this.fx.flashDisc(p.x, p.z, 3, 0xff3b2f); this.fx.dust(p.x, p.z, 14); if (near(p.x, p.z, 4)) this.world.addTrauma(0.4, p.x - me.x, p.z - me.z); } break;
      case 'adds': audio.sfxAt('spawn'); for (const a of m.adds) { this.adds.set(a.id, { add: a, spawnT: m.t, ent: new Add(this.scene, a), dead: false, arrived: false }); this.fx.dust(a.x, a.z, 10, 0x8f7aa8); } this.ui.flashWord('SKELETONS!', 'purple'); break;
      case 'shatter': audio.sfxAt('shatter'); this.fx.shockwave(0, 0, 1, ARENA_R + 1, 0.9, 0xff7a2a); this.fx.dust(0, 1, 30, 0xc18a2c, 1.4); this.fx.shards(30); break;
      case 'enrage': audio.sfxAt('toll', { big: true }); this.world.addTrauma(1); this.fx.shockwave(0, 0, 1, ARENA_R + 2, 1.2, 0xff2a00); break;
      default: break;
    }
    if (m.kind === 'adds') return;
    const ctx = { members: this.members, pos: this.st, alive: this.st.map((s) => !s.down), coverUntil: this.st.map((s) => s.coverUntil), t };
    const { dmg, why } = resolveMech(m, ctx);
    const scale = m.kind === 'enrage' ? 1 : this.diff.dmg * (t < this.diff.rehearsal ? 0.5 : 1);
    (this.debugLog ||= []).push({ t: Math.round(t * 10) / 10, kind: m.kind, extra: m.dir ?? m.out ?? m.target, dmg: dmg.map((d) => Math.round(d * scale)), why });
    for (let i = 0; i < this.n; i++) {
      if (!this.owns(i)) continue;
      const failed = dmg[i] * scale >= 12 && !/clean|soaked|shared by [34]|covered/.test(why[i]) && !['shatter', 'enrage'].includes(m.kind);
      if (failed) this.mechFails++;
      if (dmg[i] > 0) this._damage(i, dmg[i] * scale, why[i], m);
      if (!failed && this.alive(i) && !['shatter', 'enrage'].includes(m.kind)) this.st[i].lb += LB_RATE.clean;
    }
  }

  _mitigation(i) {
    const s = this.st[i];
    let k = 1;
    if (this.members[i].cls === 'guard') k *= 0.85;
    if (s.rampUntil > this.t) k *= 0.5;
    if (this.wallUntil > this.t) k *= 0.3;
    for (let j = 0; j < this.n; j++) { const o = this.st[j]; if (o.rallyUntil > this.t && o.rallyFor.includes(i)) { k *= 0.8; break; } }
    return k;
  }

  _damage(i, amount, reason, m) {
    const s = this.st[i];
    if (s.down) return;
    if (amount < 9000) amount *= this._mitigation(i);
    for (let j = 0; j < this.n; j++) {
      const w = this.st[j];
      if (w.wardUntil >= this.t && w.wardFor.includes(i)) {
        const key = `${j}:${w.wardUntil}`;
        if (!s.absorbUsed.has(key)) { s.absorbUsed.add(key); const ab = Math.min(40, amount); amount -= ab; if (i === this.me) this.ui.toast(`Ward absorbed ${Math.round(ab)}`, 'good'); }
      }
    }
    if (m && s.vuln > this.t) amount *= 1.3;
    amount = Math.round(amount);
    if (amount <= 0) return;
    const rk = String(reason).replace(/ \(.*\)/, '');
    (this.hurtLog ||= {})[rk] = (this.hurtLog[rk] || 0) + amount;
    const serious = amount >= 25;
    if (serious) { s.hits++; if (m && m.kind !== 'enrage') s.vuln = this.t + 12; }
    s.hp -= amount; s.taken += amount;
    s.lastHitBy = reason;
    this.heroes[i].hit(s.rampUntil > this.t);
    this.fx.number(s.x, 2.5, s.z, `-${amount}`, i === this.me ? 'me' : 'ally');
    if (i === this.me) {
      audio.sfxAt('hit'); this.ui.hurt(amount, reason);
      this.world.addTrauma(serious ? 0.55 : 0.2);
      this.freeze = Math.max(this.freeze, amount >= 60 ? 0.09 : serious ? 0.06 : 0);
      try { navigator.vibrate?.(amount >= 60 ? 40 : 25); } catch (e) { /* no vibrate */ }
    }
    if (s.hp <= 0) {
      s.hp = 0; s.down = true; s.deaths++;
      this.heroes[i].setDown(true);
      audio.sfxAt('ko');
      if (i === this.me) { this.freeze = 0.15; try { navigator.vibrate?.(80); } catch (e) { /* */ } }
      this.ui.toast(`${this.members[i].name} is down: ${reason}`, 'bad');
    }
  }

  // The Warden swats whoever holds its attention every 3 s: the Guard if close, else the nearest.
  _bossAuto() {
    const k = Math.floor(this.t / 3);
    if (this.t < 4 || k === this.autoK || this.bossDead()) return;
    this.autoK = k;
    if (this.groups.some((g) => Math.abs(g.t - this.t) < 1.2)) return;
    let tgt = -1, best = 1e9;
    for (let i = 0; i < this.n; i++) {
      const s = this.st[i]; if (s.down) continue;
      const d = Math.hypot(s.x, s.z) - (this.members[i].cls === 'guard' && Math.hypot(s.x, s.z) < BOSS_R + 3 ? 100 : 0);
      if (d < best) { best = d; tgt = i; }
    }
    if (tgt < 0 || Math.hypot(this.st[tgt].x, this.st[tgt].z) > BOSS_R + 4) return;
    this.swatTarget = tgt;
    const p = this.st[tgt];
    this.fx.slash(V3(p.x, p.z, 0), 0xff3b2f);
    if (this.owns(tgt)) this._damage(tgt, 12 * this.diff.dmg, 'the Warden\'s swat', null);
    if (tgt === this.me) audio.sfxAt('impact');
  }

  _addsUpdate() {
    for (const [id, a] of this.adds) {
      if (a.dead || a.arrived) continue;
      const p = addPosition(a.add, a.spawnT, this.t);
      const hp = a.add.hp - this.addDamage(id);
      if (hp <= 0) { a.dead = true; a.ent.die(); audio.sfxAt('skdie'); this.fx.dust(p.x, p.z, 8, 0xe8e2d6); continue; }
      if (p.k >= 1) {
        a.arrived = true; a.ent.die();
        this.enrageAt -= 10;
        audio.sfxAt('toll', { big: true }); this.fx.shockwave(0, 0, 1, ARENA_R, 0.8, 0xb07dff);
        this.ui.toast('A skeleton rang the bell: everyone hurt, enrage 10 s sooner', 'bad');
        for (let i = 0; i < this.n; i++) if (this.owns(i)) this._damage(i, DMG.addRing * this.diff.dmg, 'a skeleton reached the bell', null);
      }
    }
  }

  _raise(i, frac) {
    const s = this.st[i]; if (!s.down) return;
    s.down = false; s.hp = Math.round(s.maxHp * frac);
    this.heroes[i].setDown(false); audio.sfxAt('revive'); this.fx.shockwave(s.x, s.z, 0.3, 2, 0.5, 0x7dffc4);
    this.ui.toast(`${this.members[i].name} is back up`, 'good');
  }
  _revives(dt) {
    for (let i = 0; i < this.n; i++) {
      if (!this.owns(i)) continue;
      const s = this.st[i];
      if (s.down || !s.reviving) { if (s.rv) s.rv = null; continue; }
      const target = this.st.findIndex((o, j) => j !== i && o.down && dist(o.x, o.z, s.x, s.z) < 1.8);
      if (target < 0) { s.rv = null; continue; }
      s.rv = s.rv && s.rv[0] === target ? [target, Math.min(1, s.rv[1] + dt / 3)] : [target, 0];
      this.heroes[i].play('Interact', {});
    }
    for (let i = 0; i < this.n; i++) {
      if (!this.owns(i) || !this.st[i].down) continue;
      if (this.st.some((o, j) => j !== i && o.rv && o.rv[0] === i && o.rv[1] >= 1)) this._raise(i, 0.3);
    }
  }

  _checkEnd() {
    if (this.bossDead()) { this._end('victory'); return; }
    if (this.t > 2 && this.st.every((s) => s.down)) { this._end('wipe'); return; }
    if (this.t >= this.enrageAt && !this.resolved.has('enrage-dyn')) {
      this.resolved.add('enrage-dyn');
      this.fx.shockwave(0, 0, 1, ARENA_R + 2, 1.2, 0xff2a00); audio.sfxAt('toll', { big: true });
      for (let i = 0; i < this.n; i++) if (this.owns(i)) this._damage(i, 9999, MECH_NAMES.enrage, null);
    }
  }

  _end(kind) {
    if (this.over) return;
    this.over = kind;
    this.overT = 0;
    this.tele.clear();
    audio.stopMusic(0.3);
    if (kind === 'victory') {
      this.boss.kill(); audio.sfxAt('victory'); this.heroes.forEach((h, i) => { if (!this.st[i].down) h.cheer(); });
      this.world.addTrauma(0.8); this.freeze = 0.3; this.fx.dust(0, 0, 40, 0xc18a2c, 1.8); this.fx.shards(40);
      this.ui.bossLine(BOSS_LINES.victory); this.ui.flashWord('BELL SILENCED', 'gold');
    } else { audio.sfxAt('wipe'); this.ui.bossLine(BOSS_LINES.wipe); this.world.tint(0x6a5a8a, 2); }
    setTimeout(() => this.ui.fightOver(this), kind === 'victory' ? 3800 : 3000);
  }

  // ---------- networking ----------
  _pack(i) {
    const b = this.st[i], R = (v) => Math.round(v * 100) / 100;
    return {
      s: [R(b.x), R(b.z), R(b.rot), b.moving ? 1 : 0, b.down ? 1 : 0, Math.round(b.hp), b.ak], an: b.an || null,
      dm: Math.round(b.dm), ad: this._roundAd(b.ad), cv: R(b.coverUntil), wd: [R(b.wardUntil), b.wardFor], rv: b.rv ? [b.rv[0], R(b.rv[1])] : null,
      bf: [R(b.rampUntil), R(b.rallyUntil), b.rallyFor, R(b.furyUntil), R(b.barrageUntil)],
      st: [b.hits, b.deaths, Math.round(b.healed), Math.round(b.taken)], lb: Math.round(b.lb * 10) / 10, lu: b.lu, ev: b.ev,
    };
  }
  _publish() {
    if (!this.s.online) return;
    const patch = { f: this.s.seed, ...this._pack(this.me) };
    if (this.s.ownsBots) patch.b = this.members.map((m, i) => (m.bot ? [i, this._pack(i)] : null)).filter(Boolean);
    if (this.over) patch.ov = this.over;
    net.set(patch);
  }
  _roundAd(ad) {
    const out = {};
    for (const [k, v] of Object.entries(ad)) { const a = this.adds.get(k); if (a && a.spawnT < this.t - 40) continue; out[k] = Math.round(v); }
    return out;
  }
  _readNet() {
    if (!this.s.online) return;
    for (const p of net.peers()) {
      if (p.isMe && p.sameTab) continue;
      const pr = p.presence;
      if (!pr || pr.f !== this.s.seed) continue;
      const idx = this.members.findIndex((m) => m.id === p.peer);
      if (idx >= 0 && Array.isArray(pr.s)) this._applyRemote(idx, pr);
      if (Array.isArray(pr.b) && this.members.some((m) => m.bot && m.owner === p.peer)) {
        for (const [i, pk] of pr.b) if (this.members[i]?.bot && pk && Array.isArray(pk.s)) this._applyRemote(i, pk);
      }
    }
  }
  _applyRemote(i, pr) {
    const s = this.st[i];
    const [x, z, rot, moving, down, hp, ak] = pr.s;
    s.x = +x || 0; s.z = +z || 0; s.rot = +rot || 0; s.moving = !!moving; s.hp = +hp || 0;
    if (!!down !== s.down) { s.down = !!down; this.heroes[i].setDown(s.down); if (s.down) { audio.sfxAt('ko'); this.ui.toast(`${this.members[i].name} is down`, 'bad'); } else audio.sfxAt('revive'); }
    if (typeof ak === 'number') s.ak = ak;
    s.an = typeof pr.an === 'string' ? pr.an : null;
    s.dm = +pr.dm || 0;
    s.coverUntil = +pr.cv || -1;
    if (Array.isArray(pr.wd)) { s.wardUntil = +pr.wd[0] || -1; s.wardFor = Array.isArray(pr.wd[1]) ? pr.wd[1] : []; }
    if (Array.isArray(pr.bf)) { s.rampUntil = +pr.bf[0] || -1; s.rallyUntil = +pr.bf[1] || -1; s.rallyFor = Array.isArray(pr.bf[2]) ? pr.bf[2] : []; s.furyUntil = +pr.bf[3] || -1; s.barrageUntil = +pr.bf[4] || -1; }
    s.rv = Array.isArray(pr.rv) ? pr.rv : null;
    if (pr.ad && typeof pr.ad === 'object') s.ad = { ...pr.ad };
    if (Array.isArray(pr.st)) { s.hits = +pr.st[0] || 0; s.deaths = +pr.st[1] || 0; s.healed = +pr.st[2] || 0; s.taken = +pr.st[3] || 0; }
    if (typeof pr.lb === 'number') s.lb = pr.lb;
    if (typeof pr.lu === 'number') s.lu = pr.lu;
    // events from that member: heals and raises on members I own, Limit Breaks, skill effects
    if (Array.isArray(pr.ev)) for (const ev of pr.ev) {
      if (!ev || typeof ev.id !== 'string' || this.evSeen.has(ev.id)) continue;
      this.evSeen.add(ev.id);
      if (ev.k === 'heal' && this.owns(ev.tgt) && !this.st[ev.tgt]?.down) { const o = this.st[ev.tgt]; o.hp = Math.min(o.maxHp, o.hp + (+ev.amt || 0)); this.fx.number(o.x, 2.6, o.z, `+${ev.amt}`, '#7dffc4', 0.9); }
      else if (ev.k === 'raise' && this.owns(ev.tgt)) this._raise(ev.tgt, 0.5);
      else if (ev.k === 'lb' && CLASSES[ev.cls]) this._lbEffect(i, ev.cls, +ev.t || this.t);
      else if (ev.k === 'fx') this._skillFx(i, ev.s);
    }
  }
  _skillFx(i, id) {
    const s = this.st[i];
    const col = { ward: 0x7dffc4, cover: 0x4da3ff, rally: 0x4da3ff, rampart: 0x4da3ff, fury: 0xff6fb5, barrage: 0x5ee0ff, raise: 0xfff4d6 }[id];
    if (col) this.fx.shockwave(s.x, s.z, 0.4, id === 'rally' ? 8 : id === 'ward' ? 6 : 3, 0.5, col);
    const an = ANIM[this.members[i].cls]?.[id]; if (an) this.heroes[i].play(an, { once: true, lock: 0.6 });
  }

  // ---------- visuals ----------
  _visuals(rawDt) {
    const t = this.t;
    let dt = rawDt;
    if (this.freeze > 0) { this.freeze -= rawDt; dt = rawDt * 0.05; }
    for (let i = 0; i < this.n; i++) {
      const s = this.st[i], h = this.heroes[i];
      if (this.owns(i)) { h.pos.set(s.x, 0, s.z); h.targetRot = s.rot; h.update(dt, { moving: s.moving }); }
      else { h.target.set(s.x, 0, s.z); h.targetRot = s.rot; h.update(dt, { remote: true, moving: s.moving }); }
      if (s.akSeen !== s.ak) {
        s.akSeen = s.ak;
        const def = this.def(i);
        const add = this._nearestAdd(s, def.range + 0.6);
        const tp = add ? V3(add.p.x, add.p.z, 1) : V3(s.x * 0.45, s.z * 0.45, 2.2);
        h.attack(tp, s.an);
        const col = new THREE.Color(def.color).getHex();
        if (def.range > 5) this.fx.projectile(V3(s.x, s.z, 1.2), tp, col);
        else this.fx.slash(tp, col);
        if (!add) { this.boss.hurt = Math.max(this.boss.hurt, 0.3); if (i === this.me) this.boss.squash = Math.max(this.boss.squash, 0.5); }
        else { this.adds.get(add.id)?.ent.flash?.(); if (i === this.me && Math.random() < 0.4) audio.sfxAt('skhurt'); }
        if (i === this.me) audio.sfxAt('swing', { vol: 0.6 });
      }
      h.bubble.visible = this.st.some((w) => w.wardUntil >= t && w.wardFor.includes(i) && !s.absorbUsed.has(`${this.st.indexOf(w)}:${w.wardUntil}`));
      h.setAura(s.rampUntil > t || this.wallUntil > t ? 0x4da3ff : s.furyUntil > t ? 0xff6fb5 : s.barrageUntil > t ? 0x5ee0ff : null);
    }
    for (const [id, a] of this.adds) a.ent.update(dt, addPosition(a.add, a.spawnT, t), Math.max(0, 1 - this.addDamage(id) / a.add.hp), this.world.camera);
    let focus = null, best = 1e9;
    for (let i = 0; i < this.n; i++) if (!this.st[i].down) { const d = Math.hypot(this.st[i].x, this.st[i].z); if (d < best) { best = d; focus = this.st[i]; } }
    this.boss.update(dt, t, focus);
    this.tele.update({
      t, describe: (g) => this.described(g), groups: this.groups, isCaller: true, callerLead: 0, leadScale: this.diff.lead,
      members: this.members, pos: (i) => this.st[i], alive: this.st.map((s) => !s.down), me: this.me, towerOwners: this.towerOwners, showMine: this.diffId === 'story',
    });
    this.fx.update(dt);
    this.world.update(rawDt, performance.now() / 1000, this.st[this.me]);
  }

  _record(dt) {
    if (this.over && this.overT > 0.2) return;
    this.replayAcc += dt;
    if (this.replayAcc < 0.1) return;
    this.replayAcc = 0;
    this.replay.push({ t: this.t, p: this.st.map((s) => [s.x, s.z, s.down ? 1 : 0]) });
    while (this.replay.length && this.replay[0].t < this.t - 14) this.replay.shift();
  }

  dispose() {
    this.tele.clear();
    this.heroes.forEach((h) => h.dispose());
    for (const [, a] of this.adds) a.ent.dispose();
    this.scene.remove(this.boss.root);
    this.fx.clear?.();
  }
}
