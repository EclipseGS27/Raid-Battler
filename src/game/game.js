// The fight controller: runs one attempt at the Bell Warden.
// Owns the local player (and bots when this client is the host), resolves mechanics for the
// members it owns, reads everyone else from room presence, and drives visuals + HUD.
//
// The Caller builds real calls out of order tokens (see sim/fight.js). Bots follow the call
// they hear, right or wrong, until they can see the attack themselves. Everyone can strike
// on the beat of the music for bonus damage, which fills a shared Limit Break: when the
// Caller calls "Ring it!", everyone who strikes on that downbeat rings the bell for a huge hit.
import * as THREE from 'three';
import { ARENA_R, BOSS_R, BEAT, CLASSES, MOVE_SPEED, ROLL_DIST, ROLL_TIME, ROLL_CD, ENRAGE_AT, DMG, DIFFS, STRIKE, RING_FRACTION } from '../config.js';
import { buildSchedule, resolveMech, addPosition, bossMaxHp, solveSpot, steer, assignTowers, withOwners, TEAM_LEAD, MECH_NAMES, correctOrders, callIsRight, ordersToGroup, orderText, ordersMention, towerExclude } from '../sim/fight.js';
import { Boss } from './boss.js';
import { Telegraphs } from './telegraphs.js';
import { Fx } from './fx.js';
import { Hero, Add } from './actors.js';
import { audio } from '../audio/audio.js';
import { net } from '../net/net.js';
import { dist, clamp } from '../util/math.js';

const V3 = (x, z, y = 0) => new THREE.Vector3(x, y, z);
const hash01 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };
const BAR = BEAT * 4;
const BOSS_LINES = {
  pull: 'Little bells. Let us see who listens.',
  shatter: 'Cracked... but not SILENCED!',
  enrage: 'The hour is come. FINAL TOLL!',
  wipe: 'Silence.',
  victory: 'The hour... passes...',
  ring: 'You... rang... ME?',
};

export class Game {
  // setup: { seed, diff, members:[{id,name,cls,bot}], callerIndex, callerLead, startAt (ms, my clock), myIndex, ownsBots, online, timeScale, textCalls }
  constructor(world, input, ui, setup) {
    this.world = world; this.input = input; this.ui = ui; this.s = setup;
    this.scene = world.scene;
    this.members = setup.members;
    this.n = this.members.length;
    this.me = setup.myIndex;
    this.callerIndex = setup.callerIndex;
    this.isCaller = this.me === this.callerIndex;
    this.diffId = DIFFS[setup.diff] ? setup.diff : 'normal';
    this.diff = DIFFS[this.diffId];
    this.groups = buildSchedule(setup.seed, this.n, this.diffId);
    this.maxBossHp = Math.round(bossMaxHp(this.members) * this.diff.hp);
    this.callerLead = clamp((setup.callerLead ?? 3) + this.diff.callerLeadAdd, 1.5, 5);
    this.enrageAt = ENRAGE_AT;
    this.timeScale = setup.timeScale ?? 1;
    this.t = -99;
    this.over = null;      // 'victory' | 'wipe'
    this.overT = 0;
    this.phase = 1;

    this.boss = new Boss(this.scene, world);
    this.tele = new Telegraphs(this.scene);
    this.fx = new Fx(this.scene, world);

    this.st = this.members.map((m, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / this.n + Math.PI; // start on the south side
      const def = CLASSES[m.cls];
      return {
        x: Math.cos(a) * 3 + 0, z: 8.5 + Math.sin(a) * 1.2, rot: Math.PI, hp: def.hp, maxHp: def.hp, down: false, dm: 0, ad: {}, moving: false, vx: 0, vz: 0,
        rollT: 0, rollCd: 0, rollDir: { x: 0, z: 0 }, abilityCd: 0, wardUntil: -1, wardFor: [], coverUntil: -1, rv: null, ak: 0, akSeen: 0, pk: 0, pkSeen: 0,
        atkTimer: Math.random(), hits: 0, deaths: 0, absorbUsed: new Set(), lastHitBy: '', lastBeat: -1, vuln: -1,
        combo: 0, maxCombo: 0, perfects: 0, goods: 0, offs: 0, lb: 0, rang: -1, rings: 0, stepAcc: 0,
      };
    });
    this.heroes = this.members.map((m, i) => { const h = new Hero(this.scene, m); h.pos.set(this.st[i].x, 0, this.st[i].z); h.rot = h.targetRot = Math.PI; return h; });
    this.heroes[this.callerIndex]?.setCaller(true);
    if (this.heroes[this.me]) this.heroes[this.me].setMe(true);

    this.resolved = new Set();
    this.animated = new Set();
    this.calls = new Map();       // group idx -> { at, orders }
    this.towerOwners = new Map(); // group idx -> owner per tower, frozen when called
    this.callLog = [];            // { g, at, lead, orders, right }
    this.draft = [];              // the Caller's call being built
    this.ringCalls = [];          // fight times of called Limit Break rings
    this.ringResolved = new Set();
    this.adds = new Map();
    this.replay = [];
    this.replayAcc = 0;
    this.announced = new Set();
    this.freeze = 0;              // visual hitstop (seconds)
    this.beatSeen = -1;
    this.latency = 0;
    this.ui.fightStart(this);
  }

  // ---------- helpers ----------
  owns(i) { return i === this.me || (this.s.ownsBots && this.members[i].bot); }
  alive(i) { return !this.st[i].down; }
  nextGroup(after = this.t) { return this.groups.find((g) => g.t > after); }
  teamLead(g) { return Math.min(...g.mechs.map((m) => TEAM_LEAD[m.kind] ?? 1)) * this.diff.lead; }
  // the group with tower owners filled in (frozen at call time, else nearest player now)
  described(g) {
    if (!g.mechs.some((m) => m.kind === 'towers')) return g;
    let owners = this.towerOwners.get(g.idx);
    if (!owners) { const m = g.mechs.find((mm) => mm.kind === 'towers'); owners = assignTowers(m, this.st, this.st.map((s) => !s.down), towerExclude(g, this.members)); }
    return withOwners(g, owners);
  }
  lbGauge() { return clamp(this.st.reduce((a, s) => a + s.lb, 0) - 100 * this.ringCalls.length, 0, 100); }
  ringAt() { const r = this.ringCalls.at(-1); return r != null && this.t < r + 0.6 ? r : null; }
  // the group the Caller would be calling now
  callable() { return this.groups.find((g) => g.t > this.t + 0.2 && !this.calls.has(g.idx) && g.t - this.t <= this.callerLead + 0.01 && g.mechs.some((m) => !['shatter', 'enrage'].includes(m.kind))); }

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
    this.latency = audio.ctx ? (audio.ctx.outputLatency || 0) + (audio.ctx.baseLatency || 0) : 0;
    for (let k = 0; k < steps; k++) {
      this.t = this.tPrev + dt * (k + 1);
      if (!this.over) {
        this._localPlayer(dt, k === 0 ? inp : null);
        if (this.s.ownsBots) for (let i = 0; i < this.n; i++) if (this.members[i].bot) this._bot(i, dt);
        for (let i = 0; i < this.n; i++) if (this.owns(i)) { this._combat(i, dt); this._regen(i, dt); }
        this._aiCaller();
        this._mechanics();
        this._bossAuto();
        this._ring();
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
      if (!this.announced.has(key) && this.t >= -n - 0.02 && this.t < -n + 0.5) { this.announced.add(key); audio.sfxAt('count', { n }); if (n === 0) this.ui.flashWord('PULL!'); }
    }
    if (!this.announced.has('line-pull') && this.t >= -3.6) { this.announced.add('line-pull'); this.ui.bossLine(BOSS_LINES.pull); }
  }

  // ---------- local player ----------
  _localPlayer(dt, inp) {
    const i = this.me, s = this.st[i];
    if (this.s.autoplay) { this._bot(i, dt, true); return; }
    s.rollCd -= dt; s.abilityCd -= dt;
    if (!inp) inp = this._lastInp || { x: 0, z: 0 };
    else this._lastInp = { x: inp.x, z: inp.z, interact: inp.interact };
    if (inp.orders?.length && this.isCaller) for (const o of inp.orders) this.toggleOrder(o);
    if (inp.call && this.isCaller) this.sendCall();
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
    if (inp.ability) this._ability(i);
    if (inp.strike) this._strike(i);
    // light acceleration: snappy but with a little weight
    const tx = vx * MOVE_SPEED, tz = vz * MOVE_SPEED;
    const acc = (tx * s.vx + tz * s.vz > 0 || len > 0.1 ? 60 : 40) * dt;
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

  _ability(i) {
    const s = this.st[i], m = this.members[i], def = CLASSES[m.cls];
    if (s.abilityCd > 0 || s.down || this.t < 0) return false;
    s.abilityCd = def.abilityCd;
    if (m.cls === 'guard') { s.coverUntil = this.t + 4; this.heroes[i].play('Block', { once: true, lock: 0.6 }); audio.sfxAt('cover'); this.fx.shockwave(s.x, s.z, 0.5, 3.6, 0.5, 0x4da3ff); }
    else if (m.cls === 'medic') {
      s.wardUntil = this.t + 7;
      s.wardFor = this.members.map((_, j) => j).filter((j) => dist(this.st[j].x, this.st[j].z, s.x, s.z) < 4.5 && this.alive(j));
      this.heroes[i].play('Spellcasting', { once: true, lock: 0.7 }); audio.sfxAt('ward'); this.fx.shockwave(s.x, s.z, 0.5, 4.5, 0.6, 0x7dffc4);
    } else if (m.cls === 'striker') {
      const dx = Math.sin(s.rot), dz = Math.cos(s.rot);
      s.rollT = 0.28; s.rollDir = { x: dx * 2.2, z: dz * 2.2 }; this.heroes[i].play('Dodge_Forward', { once: true, lock: 0.3 }); audio.sfxAt('roll');
    } else if (m.cls === 'ranger') {
      for (const [id, a] of this.adds) {
        if (a.dead || a.arrived) continue;
        const p = addPosition(a.add, a.spawnT, this.t);
        if (dist(p.x, p.z, s.x, s.z) < 9) { s.ad[id] = (s.ad[id] || 0) + 45; this.fx.projectile(V3(s.x, s.z, 1.2), V3(p.x, p.z, 1), 0x5ee0ff); }
      }
      this.heroes[i].play('1H_Ranged_Shoot', { once: true, lock: 0.5 }); audio.sfxAt('swing');
    }
    return true;
  }

  // ---------- rhythm strikes ----------
  // One strike per beat. Timing against the 120 BPM grid decides the grade.
  _strike(i, botGrade = null) {
    const s = this.st[i], def = CLASSES[this.members[i].cls];
    if (s.down || this.t < 0.3 || this.over) return;
    const bi = Math.round(this.t / BEAT);
    if (s.lastBeat === bi) return;
    s.lastBeat = bi;
    let e = this.t - bi * BEAT - (i === this.me ? this.latency : 0);
    const ae = Math.abs(e);
    let grade = botGrade ?? (ae <= STRIKE.perfect ? 'p' : ae <= STRIKE.good ? 'g' : 'o');
    // Limit Break ring
    const ringT = this.ringAt();
    if (ringT != null && Math.abs(this.t - ringT) <= 0.24 && s.rang !== ringT) { s.rang = ringT; s.rings++; grade = 'p'; if (i === this.me) this.ui.flashWord('RANG!', 'gold'); }
    const add = this._nearestAdd(s, def.range + 0.6);
    const reach = Math.hypot(s.x, s.z) - BOSS_R;
    if (!add && reach > def.range + 0.4) { if (i === this.me) { audio.sfxAt('miss'); this.ui.beat('x', 0); } return; }
    if (grade === 'p') { s.combo++; s.perfects++; } else if (grade === 'g') { s.goods++; } else { s.combo = 0; s.offs++; }
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    const mul = 1 + Math.min(s.combo, 20) * 0.025;
    const dmg = def.dps * (grade === 'p' ? STRIKE.perfectDmg : grade === 'g' ? STRIKE.goodDmg : STRIKE.offDmg) * mul;
    if (add) s.ad[add.id] = (s.ad[add.id] || 0) + dmg * 1.6; else s.dm += dmg;
    s.lb += grade === 'p' ? STRIKE.lbPerfect : grade === 'g' ? STRIKE.lbGood : 0;
    s.ak++; if (grade === 'p') s.pk++;
    s.atkTimer = 1.1;
    if (i === this.me) {
      this.ui.beat(grade, s.combo);
      audio.sfxAt('strike', { perfect: grade === 'p', pitch: ['D6', 'F6', 'A6', 'D7'][Math.min(3, Math.floor(s.combo / 4))] });
      if (grade === 'p' && def.range < 5 && !add) this.freeze = Math.max(this.freeze, 0.035);
    }
  }

  // ---------- calls ----------
  toggleOrder(o) {
    if (!this.isCaller || this.over) return;
    const d = this.draft;
    const has = d.indexOf(o);
    if (has >= 0) { d.splice(has, 1); audio.sfxAt('back'); return; }
    if (o === 'lb' && this.lbGauge() < 100) { audio.sfxAt('err'); this.ui.toast('Limit Break is not full yet', 'warn'); return; }
    const family = (x) => (x[0] === 'g' && x.length === 2 ? 'go' : x === 'in' || x === 'out' ? 'io' : x.startsWith('st') ? 'st' : x.startsWith('ru') ? 'ru' : x);
    for (let k = d.length - 1; k >= 0; k--) if (family(d[k]) === family(o)) d.splice(k, 1);
    d.push(o);
    audio.sfxAt('hover');
  }
  sendCall() {
    if (!this.isCaller || this.over || this.t < -1) return;
    const orders = this.draft.slice();
    if (orders.includes('lb')) this._callRing(this.t, true);
    const rest = orders.filter((o) => o !== 'lb');
    if (!rest.length) { if (!orders.length) { audio.sfxAt('err'); this.ui.toast('Pick what to call first', 'warn'); } this.draft = []; return; }
    const g = this.callable();
    if (!g) {
      audio.sfxAt('err');
      const missed = this.groups.find((gg) => gg.t <= this.t && gg.t > this.t - 1.5);
      if (missed) { this.ui.toast('Too late: that one already hit', 'warn'); this.draft = []; }
      else this.ui.toast('Nothing to call yet: wait for the next attack', 'warn');
      return;
    }
    this._registerCall(g.idx, this.t, rest, true);
    this.draft = [];
  }
  _registerCall(gi, at, orders, mine, owners = null) {
    if (this.calls.has(gi)) return;
    const g0 = this.groups[gi];
    this.calls.set(gi, { at, orders });
    if (g0.mechs.some((m) => m.kind === 'towers') && orders.includes('tw')) this.towerOwners.set(gi, owners ?? assignTowers(g0.mechs.find((m) => m.kind === 'towers'), this.st, this.st.map((s) => !s.down), towerExclude(g0, this.members)));
    const right = callIsRight(orders, g0);
    this.callLog.push({ g: gi, at, lead: g0.t - at, orders, right });
    audio.sfxAt('call');
    const owners2 = this.towerOwners.get(gi);
    const showText = mine || this.members[this.callerIndex].bot || this.s.textCalls !== false;
    const text = orderText(orders, this.members, { me: this.me, towerOwners: owners2 });
    const you = !this.isCaller && ordersMention(orders, this.me, this.members, owners2);
    this.ui.callBanner(showText ? text : 'Listen to your Caller!', orders, mine ? 'You called' : `${this.members[this.callerIndex].name} calls`, { mine, you });
    if (you) audio.sfxAt('ping');
    for (const o of orders) if (o[0] === 'g' && o.length === 2) this.world.pingWaymark(o[1]);
    if (this.members[this.callerIndex].bot && !this.isCaller) audio.speak(orderText(orders, this.members, { me: this.me, voice: true, towerOwners: owners2 }));
  }
  _callRing(at, mine) {
    if (this.lbGauge() < 100 && mine) return;
    // ring on the first bar line at least 1.5 s away, so everyone can hear it coming
    const ringT = Math.ceil((at + 1.5) / BAR) * BAR;
    if (this.ringCalls.includes(ringT)) return;
    this.ringCalls.push(ringT);
    this.ui.ringCall(ringT);
    audio.sfxAt('lbready');
    if (this.members[this.callerIndex].bot && !this.isCaller) audio.speak('Ring it on the downbeat!');
  }
  _aiCaller() {
    if (!this.members[this.callerIndex].bot) return;
    if (!this.s.ownsBots && this.s.online) return; // the host's bot calls; we hear it through presence
    for (const g of this.groups) {
      if (this.calls.has(g.idx) || g.t <= this.t) continue;
      const orders = correctOrders(this.described(g)).filter((o) => o);
      if (!orders.length) continue;
      // start early enough that the spoken line ends ~0.8 s before the hit
      const words = orderText(orders, this.members, { me: this.me, voice: true }).split(/\s+/).length;
      const lead = clamp(Math.max(this.callerLead - 0.3, words * 0.27 + 0.9), 1.4, this.callerLead + 1.5);
      if (g.t - lead <= this.t) this._registerCall(g.idx, this.t, orders, false);
      break;
    }
    // ring the bell when full and nothing is about to hit
    if (this.lbGauge() >= 100 && !this.ringAt() && !this.groups.some((g) => g.t > this.t && g.t - this.t < 4)) this._callRing(this.t, false);
  }

  // ---------- bots ----------
  _trusts(i) { return hash01(`${this.s.seed}|${i}`) < this.diff.trust; }
  // what bot i believes group g is (null = it does not know yet)
  _belief(i, g, self) {
    if (this.callerIndex === i || self) return this.t >= g.t - this.callerLead ? this.described(g) : null;
    const call = this.calls.get(g.idx);
    const sees = this.t >= g.t - this.teamLead(g) + 0.3;
    if (call && this.t >= call.at + 0.35) {
      if (sees && !callIsRight(call.orders, g) && !this._trusts(i)) return this.described(g);
      return ordersToGroup(call.orders, this.described(g));
    }
    return sees ? this.described(g) : null;
  }
  _bot(i, dt, self = false) {
    const s = this.st[i], m = this.members[i], def = CLASSES[m.cls];
    s.rollCd -= dt; s.abilityCd -= dt;
    if (this.t < 0 || s.down) { s.moving = false; return; }
    const upcoming = this.groups.filter((g) => g.t > this.t - 0.05 && g.t < this.t + 5 && g.mechs.some((mm) => !['shatter', 'enrage', 'adds'].includes(mm.kind)));
    let known = null;
    for (const g of upcoming) { const b = this._belief(i, g, self); if (b) { known = b; break; } }
    let goal;
    if (known && known.mechs.length) {
      goal = solveSpot(known, i, this.members, this.st, s);
      if (m.cls === 'guard' && known.mechs.some((mm) => mm.kind === 'buster' && mm.target !== i) && known.t - this.t < 1.6) this._ability(i);
      if (m.cls === 'medic' && known.mechs.some((mm) => mm.kind === 'stack') && known.t - this.t < 1.2) this._ability(i);
    } else {
      const downIdx = this.st.findIndex((o, j) => o.down && j !== i);
      const danger = this.groups.find((g) => g.t > this.t && g.t < this.t + 3.5 && !g.mechs.every((mm) => mm.kind === 'adds'));
      const target = this._nearestAdd(s, 30);
      if (downIdx >= 0 && !danger && (m.cls === 'medic' || !this.st.some((o, j) => j !== i && !o.down && this.members[j].cls === 'medic'))) {
        const d = this.st[downIdx];
        goal = { x: d.x + 0.6, z: d.z + 0.6 };
        s.reviving = dist(s.x, s.z, d.x, d.z) < 1.6;
      } else if (target && !danger) {
        // go deal with skeletons: melee walks up to them, ranged gets in range
        s.reviving = false;
        const melee = def.range < 5;
        const dd = dist(s.x, s.z, target.p.x, target.p.z);
        const want = melee ? 1.4 : Math.min(def.range - 1, 7);
        goal = dd > want ? { x: target.p.x + (s.x - target.p.x) * (want / dd), z: target.p.z + (s.z - target.p.z) * (want / dd) } : { x: s.x, z: s.z };
        if (m.cls === 'ranger') this._ability(i);
      } else {
        s.reviving = false;
        const melee = def.range < 5;
        // default uptime spot: the whole party loosely grouped south of the bell, so any call is a short run
        const a = Math.PI / 2 + (i - (this.n - 1) / 2) * 0.5;
        const r = melee ? BOSS_R + 1.5 : 6.2;
        goal = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        if (m.cls === 'medic' && this.groups.some((g) => g.mechs.some((mm) => mm.kind === 'shatter') && g.t - this.t < 1.5 && g.t > this.t)) this._ability(i);
      }
    }
    const st = steer(s, goal), d = st.d;
    let vx = 0, vz = 0;
    if (d > 0.2) { vx = st.x; vz = st.z; if (d < 0.8) { vx *= d / 0.8; vz *= d / 0.8; } }
    if (known && d > 4 && s.rollCd <= 0 && known.t - this.t < d / MOVE_SPEED + 0.2) { s.rollT = ROLL_TIME; s.rollCd = ROLL_CD; s.rollDir = { x: vx, z: vz }; this.heroes[i].play('Dodge_Forward', { once: true, lock: ROLL_TIME, fade: 0.05 }); }
    this._move(i, vx, vz, dt);
    if (!s.moving) s.rot = Math.atan2(-s.x, -s.z);
    // bots strike on the beat when standing still
    const bi = Math.round(this.t / BEAT);
    const ringT = this.ringAt();
    if (ringT != null && Math.abs(this.t - ringT) < 0.02 && s.rang !== ringT && (self || hash01(`${ringT}|${i}`) < 0.9)) { s.lastBeat = -1; this._strike(i, 'p'); }
    else if (!s.moving && bi !== s.lastBeat && Math.abs(this.t - bi * BEAT) < 0.02) {
      const r = self ? 0 : Math.random();
      if (r < 0.75) this._strike(i, r < 0.4 ? 'p' : 'g'); else s.lastBeat = bi;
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

  // ---------- combat (auto attacks: the floor; strikes on the beat are the ceiling) ----------
  _combat(i, dt) {
    const s = this.st[i], m = this.members[i], def = CLASSES[m.cls];
    if (s.down || this.t < 1 || this.bossDead()) return;
    const add = this._nearestAdd(s, def.range + 0.6);
    const mult = s.moving ? STRIKE.moveMul : STRIKE.autoMul;
    if (add) s.ad[add.id] = (s.ad[add.id] || 0) + def.dps * 1.6 * dt * mult;
    else {
      const reach = dist(s.x, s.z, 0, 0) - BOSS_R;
      if (reach > def.range + 0.4) return;
      s.dm += def.dps * dt * mult;
    }
    s.atkTimer -= dt;
    if (s.atkTimer <= 0 && !s.moving) { s.atkTimer = 1.6; s.ak++; }
  }

  _regen(i, dt) {
    const s = this.st[i];
    if (s.down || this.t < 0 || s.hp >= s.maxHp) return;
    let rate = 1.0;
    for (let j = 0; j < this.n; j++) if (this.members[j].cls === 'medic' && !this.st[j].down && dist(this.st[j].x, this.st[j].z, s.x, s.z) < 8) { rate += 3; break; }
    s.hp = Math.min(s.maxHp, s.hp + rate * dt);
  }

  bossHp() { let dmg = 0; for (const s of this.st) dmg += s.dm; return Math.max(0, this.maxBossHp - dmg); }
  bossDead() { return this.bossHp() <= 0; }
  addDamage(id) { let d = 0; for (const s of this.st) d += s.ad[id] || 0; return d; }

  // ---------- mechanics ----------
  _mechanics() {
    const t = this.t;
    for (const g of this.groups) {
      if (!this.animated.has(g.idx + 'c') && t >= g.t - 2 && t < g.t) {
        this.animated.add(g.idx + 'c');
        const lead = g.mechs.find((m) => ['cleave', 'buster', 'inout'].includes(m.kind)) ?? g.mechs[0];
        if (!g.mechs.some((m) => m.kind === 'enrage' || m.kind === 'adds')) this.boss.play('charge', t, { dur: 1.45, kind: lead.kind, dir: lead.dir, out: lead.out, target: lead.target != null ? this.st[lead.target] : null });
      }
      if (!this.animated.has(g.idx + 's') && t >= g.t - 0.66 && t < g.t + 0.2) {
        this.animated.add(g.idx + 's');
        this._bossStrikeAnim(g);
      }
      if (t >= g.t - 2) this.boss.charge = Math.max(this.boss.charge, clamp(1 - (g.t - t) / 2, 0, 1));
      if (t >= g.t - 2.2 && t < g.t + 0.3 && g.mechs.some((m) => m.rev)) this.boss.blue = Math.min(1, this.boss.blue + 0.08);
      for (const m of g.mechs) {
        if (this.resolved.has(m.id) || t < m.t) continue;
        this.resolved.add(m.id);
        this._resolve(m, g);
      }
      if (g.phase === 2 && t >= g.t && this.phase < 2) this._phase2();
      // tell the Caller how that one went, so they learn between pulls
      if (this.isCaller && t >= g.t && !this.announced.has('fb' + g.idx) && g.mechs.some((m) => !['shatter', 'enrage', 'adds'].includes(m.kind))) {
        this.announced.add('fb' + g.idx);
        const c = this.calls.get(g.idx), want = orderText(correctOrders(this.described(g)).filter((o) => o !== 'ad'), this.members);
        if (!c) this.ui.toast(`Not called. It was: ${want}`, 'bad');
        else if (!callIsRight(c.orders, g)) this.ui.toast(`Wrong call. It was: ${want}`, 'bad');
        if (this.draft.length && !this.draft.every((o) => o === 'lb')) this.draft = [];
      }
    }
    if (!this.groups.some((g) => g.t > t - 0.3 && g.t - t < 2.2 && g.mechs.some((m) => m.rev))) this.boss.blue = Math.max(0, this.boss.blue - 0.05);
    if (this.boss.charge > 0 && !this.groups.some((g) => g.t > t && g.t - t < 2)) this.boss.charge = Math.max(0, this.boss.charge - 0.05);
    if (t > this.enrageAt - 25 && !this.announced.has('enrage')) {
      this.announced.add('enrage'); this.ui.bossLine(BOSS_LINES.enrage); this.ui.flashWord('25 SECONDS', 'red');
      audio.setLayer(2); audio.sfxAt('vo', { line: 'hurry_up' }); this.boss.enraged = true;
    }
  }

  _phase2() {
    this.phase = 2; this.boss.setPhase(2); audio.setLayer(1);
    this.ui.phaseCard('Phase 2', 'Two at once');
    this.ui.bossLine(BOSS_LINES.shatter);
    this.freeze = 0.25;
    this.world.addTrauma(0.9); this.world.fovPunch(0.06);
    this.world.tint(0xff6a3a, 1.2);
    for (let i = 0; i < this.n; i++) if (this.owns(i) && this.st[i].down) this._raise(i, 0.5);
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
    (this.debugLog ||= []).push({ t: Math.round(t * 10) / 10, kind: m.kind, extra: m.dir ?? m.out ?? m.target, called: this.calls.get(g.idx)?.orders?.join(' ') ?? null, dmg: dmg.map((d) => Math.round(d * scale)), why });
    for (let i = 0; i < this.n; i++) {
      if (!this.owns(i)) continue;
      const serious = dmg[i] * scale >= 12 && !/clean|soaked|shared by [34]/.test(why[i]);
      if (dmg[i] > 0) this._damage(i, dmg[i] * scale, why[i], m);
      if (!serious && this.alive(i) && !['shatter', 'enrage'].includes(m.kind)) this.st[i].lb += STRIKE.lbClean;
    }
  }

  _damage(i, amount, reason, m) {
    const s = this.st[i];
    if (s.down) return;
    for (let j = 0; j < this.n; j++) {
      const w = this.st[j];
      if (w.wardUntil >= this.t && w.wardFor.includes(i)) {
        const key = `${j}:${w.wardUntil}`;
        if (!s.absorbUsed.has(key)) { s.absorbUsed.add(key); const ab = Math.min(40, amount); amount -= ab; if (i === this.me) this.ui.toast(`Ward absorbed ${Math.round(ab)}`, 'good'); }
      }
    }
    if (this.members[i].cls === 'guard') amount *= 0.85;
    if (m && s.vuln > this.t) amount *= 1.3;
    amount = Math.round(amount);
    if (amount <= 0) return;
    const rk = String(reason).replace(/ \(.*\)/, '').replace(/\d+ ally/, 'ally');
    (this.hurtLog ||= {})[rk] = (this.hurtLog[rk] || 0) + amount;
    if (amount >= s.hp) (this.killLog ||= {})[rk] = (this.killLog[rk] || 0) + 1;
    const serious = amount >= 25;
    if (serious) { s.hits++; s.combo = 0; if (m && m.kind !== 'enrage') s.vuln = this.t + 12; }
    s.hp -= amount;
    s.lastHitBy = reason;
    this.heroes[i].hit();
    this.fx.number(s.x, 2.5, s.z, `-${amount}`, i === this.me ? 'me' : 'ally');
    if (i === this.me) {
      audio.sfxAt('hit'); this.ui.hurt(amount, reason);
      this.world.addTrauma(serious ? 0.55 : 0.25);
      this.freeze = Math.max(this.freeze, amount >= 60 ? 0.09 : serious ? 0.06 : 0);
      try { navigator.vibrate?.(amount >= 60 ? 40 : 25); } catch (e) { /* no vibrate */ }
    }
    if (s.hp <= 0) {
      s.hp = 0; s.down = true; s.deaths++; s.combo = 0;
      this.heroes[i].setDown(true);
      audio.sfxAt('ko');
      if (i === this.me) { this.freeze = 0.15; try { navigator.vibrate?.(80); } catch (e) { /* */ } }
      this.ui.toast(`${this.members[i].name} is down: ${reason}`, 'bad');
    }
  }

  // The Warden swats whoever holds its attention every 3 s: the Guard if close, else the nearest.
  // A Guard who stays on the boss protects the squishies (tank identity).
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
    const p = this.st[tgt];
    this.fx.slash(V3(p.x, p.z, 0), 0xff3b2f);
    if (this.owns(tgt)) this._damage(tgt, 7 * this.diff.dmg / 0.6, 'the Warden\'s swat', null);
    if (tgt === this.me) audio.sfxAt('impact');
  }

  // ---------- Limit Break: ring the bell together ----------
  _ring() {
    for (const rt of this.ringCalls) {
      if (this.ringResolved.has(rt) || this.t < rt) continue;
      this.ringResolved.add(rt);
      // everyone sees the bell ring at the same moment; owners apply their ringers' damage a beat later
      this.boss.play('stagger', this.t, { dur: 1.4 }); this.boss.squash = 1;
      audio.sfxAt('lb'); this.world.addTrauma(0.7); this.world.fovPunch(0.05);
      this.fx.shockwave(0, 0, 1, ARENA_R, 0.8, 0xffd04d); this.fx.shockwave(0, 0, 2, ARENA_R + 2, 1.1, 0xfff4d6);
      this.ui.bossLine(BOSS_LINES.ring);
      setTimeout(() => {
        if (this.over && this.over !== 'victory') return;
        let k = 0;
        for (let i = 0; i < this.n; i++) {
          if (!this.owns(i) || this.st[i].rang !== rt) continue;
          this.st[i].dm += this.maxBossHp * RING_FRACTION; k++;
        }
        if (k) this.fx.number(0, 5.5, 0, `RING ×${k}`, 'gold');
        for (let i = 0; i < this.n; i++) if (this.owns(i) && this.st[i].down) this._raise(i, 0.3);
      }, 250);
    }
  }
  ringersFor(rt) { return this.st.filter((s) => s.rang === rt).length; }

  _addsUpdate() {
    for (const [id, a] of this.adds) {
      if (a.dead || a.arrived) continue;
      const p = addPosition(a.add, a.spawnT, this.t);
      const hp = a.add.hp - this.addDamage(id);
      if (hp <= 0) { a.dead = true; a.ent.die(); audio.sfxAt('impact'); this.fx.dust(p.x, p.z, 8, 0xe8e2d6); continue; }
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
      const speed = this.members[i].cls === 'medic' ? 1 / 1.2 : 1 / 2.4;
      s.rv = s.rv && s.rv[0] === target ? [target, Math.min(1, s.rv[1] + dt * speed)] : [target, 0];
      this.heroes[i].play('Interact', {});
    }
    for (let i = 0; i < this.n; i++) {
      if (!this.owns(i) || !this.st[i].down) continue;
      if (this.st.some((o, j) => j !== i && o.rv && o.rv[0] === i && o.rv[1] >= 1)) this._raise(i, 0.4);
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
  _publish() {
    if (!this.s.online) return;
    const s = this.st[this.me];
    const R = (v) => Math.round(v * 100) / 100;
    const patch = {
      f: this.s.seed, s: [R(s.x), R(s.z), R(s.rot), s.moving ? 1 : 0, s.down ? 1 : 0, Math.round(s.hp), s.ak, s.pk],
      dm: Math.round(s.dm), ad: this._roundAd(s.ad), cv: R(s.coverUntil), wd: [R(s.wardUntil), s.wardFor], rv: s.rv ? [s.rv[0], R(s.rv[1])] : null,
      st: [s.hits, s.deaths, s.perfects, s.goods, s.maxCombo], lb: Math.round(s.lb * 10) / 10, rg: s.rang,
    };
    if (this.isCaller) { patch.c = this._callPatch(); patch.r = this.ringCalls.at(-1) ?? null; }
    if (this.s.ownsBots) {
      patch.b = this.members.map((m, i) => {
        if (!m.bot) return null;
        const b = this.st[i];
        return [i, R(b.x), R(b.z), R(b.rot), b.moving ? 1 : 0, b.down ? 1 : 0, Math.round(b.hp), Math.round(b.dm), b.ak, R(b.coverUntil), R(b.wardUntil), b.wardFor, b.rv, this._roundAd(b.ad), [b.hits, b.deaths, b.perfects, b.goods, b.maxCombo], Math.round(b.lb * 10) / 10, b.rang, b.pk];
      }).filter(Boolean);
      if (this.members[this.callerIndex].bot) { patch.c = this._callPatch(); patch.r = this.ringCalls.at(-1) ?? null; }
    }
    if (this.over) patch.ov = this.over;
    net.set(patch);
  }
  _callPatch() {
    if (!this.callLog.length) return null;
    const last = this.callLog.at(-1);
    return [last.g, Math.round(last.at * 100) / 100, this.towerOwners.get(last.g) ?? null, last.orders.join(' ')];
  }
  _roundAd(ad) {
    const out = {};
    for (const [k, v] of Object.entries(ad)) { const a = this.adds.get(k); if (a && a.spawnT < this.t - 40) continue; out[k] = Math.round(v); }
    return out;
  }

  _readNet() {
    if (!this.s.online) return;
    const peers = net.peers();
    for (const p of peers) {
      if (p.isMe && p.sameTab) continue;
      const pr = p.presence;
      if (!pr || pr.f !== this.s.seed) continue;
      const idx = this.members.findIndex((m) => m.id === p.peer);
      if (idx >= 0 && Array.isArray(pr.s)) this._applyRemote(idx, pr.s, pr);
      if (Array.isArray(pr.b) && this.members.some((m) => m.bot && m.owner === p.peer)) {
        for (const b of pr.b) {
          const i = b[0]; if (!this.members[i]?.bot) continue;
          this._applyRemote(i, [b[1], b[2], b[3], b[4], b[5], b[6], b[8], b[17]], { dm: b[7], cv: b[9], wd: [b[10], b[11]], rv: b[12], ad: b[13], st: b[14], lb: b[15], rg: b[16] });
        }
      }
      const callerOwner = this.members[this.callerIndex].bot ? this.members[this.callerIndex].owner : this.members[this.callerIndex].id;
      if (p.peer === callerOwner) {
        if (Array.isArray(pr.c) && !this.calls.has(pr.c[0]) && this.groups[pr.c[0]]) this._registerCall(pr.c[0], pr.c[1], String(pr.c[3] || '').split(' ').filter(Boolean).slice(0, 6), false, Array.isArray(pr.c[2]) ? pr.c[2] : null);
        if (typeof pr.r === 'number' && !this.ringCalls.includes(pr.r)) { this.ringCalls.push(pr.r); this.ui.ringCall(pr.r); audio.sfxAt('lbready'); }
      }
    }
  }
  _applyRemote(i, sArr, pr) {
    const s = this.st[i];
    const [x, z, rot, moving, down, hp, ak, pk] = sArr;
    s.x = +x || 0; s.z = +z || 0; s.rot = +rot || 0; s.moving = !!moving; s.hp = +hp || 0;
    if (!!down !== s.down) { s.down = !!down; this.heroes[i].setDown(s.down); if (s.down) { audio.sfxAt('ko'); this.ui.toast(`${this.members[i].name} is down`, 'bad'); } else audio.sfxAt('revive'); }
    if (typeof ak === 'number') s.ak = ak;
    if (typeof pk === 'number') s.pk = pk;
    s.dm = +pr.dm || 0;
    s.coverUntil = +pr.cv || -1;
    if (Array.isArray(pr.wd)) { s.wardUntil = +pr.wd[0] || -1; s.wardFor = Array.isArray(pr.wd[1]) ? pr.wd[1] : []; }
    s.rv = Array.isArray(pr.rv) ? pr.rv : null;
    if (pr.ad && typeof pr.ad === 'object') s.ad = { ...pr.ad };
    if (Array.isArray(pr.st)) { s.hits = +pr.st[0] || 0; s.deaths = +pr.st[1] || 0; s.perfects = +pr.st[2] || 0; s.goods = +pr.st[3] || 0; s.maxCombo = +pr.st[4] || 0; }
    if (typeof pr.lb === 'number') s.lb = pr.lb;
    if (typeof pr.rg === 'number') s.rang = pr.rg;
  }

  // ---------- visuals ----------
  _visuals(rawDt) {
    const t = this.t;
    let dt = rawDt;
    if (this.freeze > 0) { this.freeze -= rawDt; dt = rawDt * 0.05; }
    // beat pulse on my ring (follows the music, compensating output latency)
    const bt = t - this.latency, bi = Math.floor(bt / BEAT), bk = bt / BEAT - bi;
    if (bi !== this.beatSeen && t > -4) { this.beatSeen = bi; this.ui.onBeat(bi, this); }
    for (let i = 0; i < this.n; i++) {
      const s = this.st[i], h = this.heroes[i];
      if (this.owns(i)) { h.pos.set(s.x, 0, s.z); h.targetRot = s.rot; h.update(dt, { moving: s.moving }); }
      else { h.target.set(s.x, 0, s.z); h.targetRot = s.rot; h.update(dt, { remote: true, moving: s.moving }); }
      if (s.akSeen !== s.ak) {
        s.akSeen = s.ak;
        const perfect = s.pkSeen !== s.pk; s.pkSeen = s.pk;
        const def = CLASSES[this.members[i].cls];
        const add = this._nearestAdd(s, def.range + 0.6);
        const tp = add ? V3(add.p.x, add.p.z, 1) : V3(s.x * 0.45, s.z * 0.45, 2.2);
        h.attack(tp);
        const col = new THREE.Color(def.color).getHex();
        if (def.range > 5) this.fx.projectile(V3(s.x, s.z, 1.2), tp, perfect ? 0xfff4d6 : col);
        else this.fx.slash(tp, perfect ? 0xfff4d6 : col);
        if (perfect) { if (i === this.me) this.fx.spark(tp.x, tp.y, tp.z, col, 6); if (!add) { this.boss.hurt = Math.max(this.boss.hurt, 0.6); this.boss.squash = Math.max(this.boss.squash, i === this.me ? 1 : 0.4); } }
        else if (!add) this.boss.hurt = Math.max(this.boss.hurt, 0.25);
        if (add) this.adds.get(add.id)?.ent.flash?.();
        if (i === this.me && !perfect) audio.sfxAt('swing', { vol: 0.7 });
      }
      h.bubble.visible = this.st.some((w) => w.wardUntil >= t && w.wardFor.includes(i) && !s.absorbUsed.has(`${this.st.indexOf(w)}:${w.wardUntil}`));
      if (i === this.me) h.pulse(1 - bk);
    }
    for (const [id, a] of this.adds) {
      const p = addPosition(a.add, a.spawnT, t);
      a.ent.update(dt, p, Math.max(0, 1 - this.addDamage(id) / a.add.hp), this.world.camera);
    }
    let focus = null, best = 1e9;
    for (let i = 0; i < this.n; i++) if (!this.st[i].down) { const d = Math.hypot(this.st[i].x, this.st[i].z); if (d < best) { best = d; focus = this.st[i]; } }
    this.boss.update(dt, t, focus);
    this.tele.update({
      t, describe: (g) => this.described(g), groups: this.groups, isCaller: this.isCaller, callerLead: this.callerLead, leadScale: this.diff.lead,
      members: this.members, pos: (i) => this.st[i], alive: this.st.map((s) => !s.down), me: this.me, calls: this.calls, towerOwners: this.towerOwners,
    });
    this.fx.update(dt);
    const me = this.st[this.me];
    this.world.update(rawDt, performance.now() / 1000, me);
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
