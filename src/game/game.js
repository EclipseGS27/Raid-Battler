// The fight controller: runs one attempt (a "pull") at the Bell Warden.
// Owns the local player (and bots when this client is the host), resolves mechanics for the
// members it owns, reads everyone else from room presence, and drives visuals + HUD.
//
// Classic action raid: everyone sees the cast bar and the telegraphs. Each class has a
// 4-slot kit (a global-cooldown weaponskill plus cooldowns), a Second Wind, and a class
// Limit Break that spends the shared party gauge.
import * as THREE from 'three';
import { ARENA_R, BOSS_R, CLASSES, GCD, MOVE_SPEED, ROLL_DIST, ROLL_TIME, ROLL_CD, ENRAGE_AT, PHASE2_AT, TOLL12_AT, DMG, DIFFS, SECOND_WIND, LB_RATE, LB_DPS } from '../config.js';
import { buildSchedule, correctHit, resolveMech, addPosition, bossMaxHp, solveSpot, steer, assignTowers, withOwners, TEAM_LEAD, MECH_NAMES, mechName, towerExclude } from '../sim/fight.js';
import { Boss, IMPACT } from './boss.js';
import { Vfx, FX } from './vfx.js';
import { BossFx } from './bossfx.js';
import { SkillFx } from './skillfx.js';
import { Telegraphs } from './telegraphs.js';
import { Fx } from './fx.js';
import { Hero, Add } from './actors.js';
import { audio } from '../audio/audio.js';
import { opts as OPTS, flashK } from '../options.js';
import { net } from '../net/net.js';
import { dist, clamp } from '../util/math.js';

const V3 = (x, z, y = 0) => new THREE.Vector3(x, y, z);
// The Warden's script (qa/r4_narrative.md). Vael fell at the twelfth stroke; its bell, Concordia,
// keeps ringing that last hour back. A wipe is a rewind: every pull is the same hour, played again.
const BOSS_LINES = {
  intro: 'Another hour. Another choir. Climb, little bells.',
  pull: 'Little bells. Let us see how long you ring.',
  pullN: { // by wipe count (highest key <= wipes)
    1: 'Back on the stairs? Good. The hour is young again.',
    3: 'I know your footsteps now. Do you know mine?',
    6: 'Again. Again. You are becoming part of the hour.',
    10: 'Ten hours. My ringers lasted longer. Barely.',
    20: 'Twenty times I have rung you back. I could do this forever.',
    40: 'Stay. Stay forever. Vael needs a new choir.',
  },
  cast: { // named-attack shouts as the cast starts (Normal and Savage)
    cleave: 'CLAPPER SWEEP!', rev: 'BACKSWING!', out: 'Kneel to BRONZE!', in: 'Hear my EDGE!',
    spread: 'Scatter, little notes. DISCORD!', stack: 'Huddle together. CONCORD!',
    towers: 'Hold up my belfry... if you can.', buster: 'STONEFIST!', adds: 'Ringers! To your ropes!',
  },
  shatter: 'Cracked... but not SILENCED!',
  toll12: 'Hear me count your hours. ALL TWELVE.',
  tolls: [
    'One. The gates fell.', 'Two. The market burned.', 'Three. The bridge gave way.', 'Four. The wells ran dark.',
    'Five. The watch broke.', 'Six. The lamps went out.', 'Seven. The doors were barred.', 'Eight. My ringers climbed to me.',
    'Nine. They rang for help.', 'TEN. None came.', 'ELEVEN. They rang until their hands bled.', 'TWELVE. And I kept them. FOREVER.',
  ],
  toll12Survived: 'You... endured the Twelfth? Then BURN with me!',
  toll12Wiped: 'And so the hour ends. And so it begins.',
  coreOpen: 'You see my heart? Then it will be the last thing you see!',
  enrage: 'The hour is come. FINAL TOLL!',
  finalToll: 'Back to the stairs. Back to the beginning.',
  victory: 'The hour... passes... Vael... may... sleep...',
  wipe: 'Silence. And then, again.',
  firstClear: 'No one has ever... heard thirteen...',
  lb: {
    guard: 'A wall? I have broken walls. I broke Vael.',
    medic: 'Who sings the dawn in MY hour?!',
    striker: 'What... was THAT?',
    ranger: 'You shoot at the hour itself?!',
  },
  savage: {
    pull: 'You chose the hard hour. I have tuned myself for you.',
    rev: 'Listen closer. I swing BACK.',
    toll12: 'Twelve, as always. But now each one is HEAVIER.',
    victory: 'Perfect pitch... At last... someone... in tune...',
  },
};
// the Warden talks back: one line per moment, never twice in a row
const QUIPS = {
  death: ['One less voice in the choir.', 'Ring... and fall silent.', 'Did you not hear me coming?', 'The floor remembers you.', 'Off the beat, little bell.'],
  deathBy: {
    guard: ['Your shield rings nicely. Rang.', 'The wall falls. As walls do.'],
    medic: ['Who mends the mender? No one.', 'Your little songs end here.'],
    striker: ['So eager to touch the bronze.', 'Close enough to hear me. Too close.'],
    ranger: ['Distance does not muffle me.', 'Every corner of my belfry is mine.'],
  },
  clean: ['Hm. You listened.', 'In tune. For now.', 'Clever little bells.', 'You remembered that one.'],
  hp75: ['You scratch the bronze. Nothing more.'],
  hp50: ['Half my voice... and still I ring!'],
  hp25: ['No... I will NOT be silenced!'],
  hp10: ['The hour... cannot... end!'],
  raise: ['Back again? Then fall again.', 'The dead do not stay quiet here.', 'I rang you back. Not them.'],
};
// the bots talk too: a speech bubble over their name, at most one every 6 s (deaths and LBs always)
const BARKS = {
  guard: {
    pull: ['On me. I have the bell.', 'Eyes on the cast bar. Go.', 'Same hour, better us.'],
    clean: ['Textbook.', 'Held.', 'That one is learned.'],
    death: ['Shield... down...', 'Sorry. Too slow.', 'Hold without me!'],
    raised: ['Back on the bell.', 'I have it. Again.', 'Thanks. Never again.'],
    lb: ['BRONZE WALL! Behind me!', 'Nothing gets through!', 'Twelve strikes? Bring them!'],
  },
  medic: {
    pull: ['Wards up when it counts.', 'Stay out of the red, please.', 'I remember this hour.'],
    clean: ['Barely a scratch.', 'Healthy and happy.', 'Lovely spacing.'],
    death: ['Who heals the healer...', 'Raise me, someone!', 'My fault. Learned.'],
    raised: ['Okay. Okay. Healing.', 'Never doing that again.', 'Back. Topping you off.'],
    lb: ['DAWN CHORUS! Up, all of you!', 'Not on my watch!', 'Everyone up! Now!'],
  },
  striker: {
    pull: ['Let\'s crack it.', 'I go in first.', 'One more. Last one. Probably.'],
    clean: ['Easy.', 'Too slow, bell.', 'Did not even flinch.'],
    death: ['Worth it!', 'Got greedy.', 'Next pull I dodge that.'],
    raised: ['Round two!', 'Where was I? Hitting.', 'Missed me? I missed it.'],
    lb: ['BELLBREAKER!', 'Ring THIS!', 'Crack, you bronze pot!'],
  },
  ranger: {
    pull: ['Got the ringers.', 'Arrows ready.', 'Watching the floor for you.'],
    clean: ['Clean.', 'Called it.', 'Right where I said.'],
    death: ['Out of range? Apparently not.', 'Should have moved.', 'Tag me in later.'],
    raised: ['Thanks. Lining up.', 'Back on the trigger.', 'Better angle now.'],
    lb: ['CLOCKSTOPPER!', 'Stop the hour!', 'Bullseye on bronze!'],
  },
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Story teaches: the first time each attack is cast, time slows and one plain sentence says what to do
const TEACH = {
  cleave: ['Clapper Sweep', 'Half the arena is about to be hit. Stand on the side WITHOUT the glow.'],
  rev: ['Backswing', 'Blue sweep: it hits the OTHER half. Stand IN the blue side.'],
  out: ['Bronze Slam', 'The ground around the bell explodes. Get OUT, away from the bell.'],
  in: ['Edge Peal', 'The outer ring explodes. Get IN, right next to the bell.'],
  spread: ['Discord', 'Everyone gets a circle. Spread out so no circles touch.'],
  stack: ['Concord', 'One player is marked. Everyone stand on them to share the hit.'],
  towers: ['Belfry Pillars', 'Stand in a glowing pillar, one player each. An empty pillar hurts everyone.'],
  buster: ['Stonefist', 'A huge hit on the marked player. The Guard takes it; everyone else stays clear.'],
  adds: ['Call to the Ropes', 'Skeletons walk to the bell. Kill them before they reach it.'],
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
    const guardIdx = this.members.findIndex((m) => m.cls === 'guard');
    if (guardIdx >= 0 && this.n > 1) for (const g of this.groups) for (const m of g.mechs) {
      if (m.kind !== 'buster') continue;
      if (g.t < PHASE2_AT) m.target = guardIdx, m.tank = true;
      else if (m.target === guardIdx) m.target = (guardIdx + 1 + (g.idx % (this.n - 1))) % this.n;
    }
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
    this.vfx = new Vfx(this.scene, world);
    this.boss.attachVfx(this.vfx);

    this.st = this.members.map((m, i) => {
      const a = Math.PI / 2 + (i - (this.n - 1) / 2) * 0.5;
      const def = CLASSES[m.cls];
      return {
        x: Math.cos(a) * 7, z: Math.sin(a) * 7 + 1, rot: Math.PI, hp: def.hp, maxHp: def.hp, down: false, dm: 0, ad: {}, moving: false, vx: 0, vz: 0,
        rollT: 0, rollCd: 0, rollDir: { x: 0, z: 0 }, gcdAt: -99, cd: {}, swAt: -99, combo: 0, comboT: -9,
        wardUntil: -99, wardFor: [], coverUntil: -99, rampUntil: -99, rallyUntil: -99, rallyFor: [], furyUntil: -99, barrageUntil: -99, weakUntil: -99, pend: [], q: null,
        rv: null, ak: 0, akSeen: 0, hits: 0, deaths: 0, healed: 0, taken: 0, absorbUsed: new Set(), lastHitBy: '', vuln: -99,
        lb: 0, lu: 0, ev: [], evN: 0, stepAcc: 0, atkTimer: Math.random(), lbFullSince: -1,
      };
    });
    this.heroes = this.members.map((m, i) => { const h = new Hero(this.scene, m); h.pos.set(this.st[i].x, 0, this.st[i].z); h.rot = h.targetRot = Math.PI; return h; });
    if (this.heroes[this.me]) this.heroes[this.me].setMe(true);
    this.heroes.forEach((h, i) => { const c = this.members[i].cls; if (c === 'guard' || c === 'striker') h.attachTrail(this.vfx, c === 'guard' ? 0x9fd0ff : 0xff9fd0); });

    this.resolved = new Set();
    this.animated = new Set();
    this.towerOwners = new Map(); // group idx -> owners, frozen when the cast starts (bots pick towers)
    this.adds = new Map();
    this.replay = [];
    this.replayAcc = 0;
    this.announced = new Set();
    this.evSeen = new Set();      // network events already applied
    this.seenAt = [];             // fight time each remote member was last heard from
    this.wallUntil = -99;          // Guard Limit Break, party-wide
    this.freeze = 0;
    this.mechFails = 0;
    this.bossFx = new BossFx(this);
    this.skillFx = new SkillFx(this);
    this.ui.fightStart(this);
  }

  // ---------- helpers ----------
  get leader() { return this._leader ??= Math.max(0, this.members.findIndex((m) => !m.bot)); }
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
  cdLeft(i, id) { return Math.max(0, (this.st[i].cd[id] ?? -99) - this.t); }
  gcdLeft(i) { return Math.max(0, this.st[i].gcdAt - this.t); }

  // ---------- main update ----------
  update(rawDt) {
    let tNow;
    if (this.teachUntil && performance.now() < this.teachUntil) this.s.startAt += Math.min(rawDt, 0.5) * 650;
    else if (this.teachUntil) { this.teachUntil = 0; this.ui.teach?.(null); }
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
      if (!this.announced.has(key) && this.t >= -n - 0.02 && this.t < -n + 0.5) { this.announced.add(key); audio.sfxAt('count', { n }); if (n === 0) this.ui.flashWord('PULL!'); }
    }
    // the Warden drops from the sky onto the arena during the countdown (skipped when joining late)
    if (!this.announced.has('intro') && this.t >= -4.3) { this.announced.add('intro'); if (this.t < -2.6) { this.boss.snapTo('intro'); this.boss.play('intro', this.t); this.world.cine({ dist: 1.08, height: 0.5, look: 3.2, dur: 3.1, in: 0.01, out: 1.1 }); } }
    if (!this.announced.has('line-pull') && this.t >= -3.6) {
      this.announced.add('line-pull');
      this.ui.bossLine(this._pullLine(), { voice: true });
    }
    if (!this.announced.has('bark-pull') && this.t >= -1.6) {
      this.announced.add('bark-pull');
      const bots = this.members.map((m, i) => (m.bot ? i : -1)).filter((i) => i >= 0);
      if (bots.length) this._bark(pick(bots), 'pull', true);
    }
    if (!this.announced.has('matins') && this.t >= 1.4 && this.t < 6) { this.announced.add('matins'); this.ui.phaseCard('Matins', 'The first hour. One attack at a time.'); }
  }

  // the Warden greets each pull by how many times the hour has turned back
  _pullLine() {
    const pull = this.s.pull ?? 1, wipes = Math.max(0, pull - 1 - (this.s.clears ?? 0));
    if (this.s.firstEver) return BOSS_LINES.intro;
    if (wipes >= 1) { const k = Object.keys(BOSS_LINES.pullN).map(Number).filter((n) => n <= wipes).pop(); return BOSS_LINES.pullN[k]; }
    return this.diffId === 'savage' ? BOSS_LINES.savage.pull : BOSS_LINES.pull;
  }

  // Story, solo: a new attack slows time for a moment and explains itself
  _teach(g) {
    if (this.diffId !== 'story' || this.s.online || this.timeScale !== 1 || this.over) return;
    const keys = g.mechs.map((m) => (m.kind === 'cleave' && m.rev ? 'rev' : m.kind === 'inout' ? (m.out ? 'out' : 'in') : m.kind)).filter((k) => TEACH[k]);
    const fresh = keys.filter((k) => !(this.taught ||= new Set()).has(k));
    if (!fresh.length) return;
    fresh.forEach((k) => this.taught.add(k));
    this.teachUntil = performance.now() + 2600 + 900 * (fresh.length - 1);
    this.ui.teach?.(fresh.map((k) => TEACH[k]));
  }

  // a named-attack shout as the cast starts (not on Story, where the cast bar teaches in plain words)
  _castShout(g) {
    if (this.diffId === 'story' || this.over) return;
    const m = g.mechs.find((mm) => ['cleave', 'buster', 'inout'].includes(mm.kind)) ?? g.mechs[0];
    const C = BOSS_LINES.cast;
    const line = m.kind === 'cleave' ? (m.rev ? (this.diffId === 'savage' ? BOSS_LINES.savage.rev : C.rev) : C.cleave)
      : m.kind === 'inout' ? (m.out ? C.out : C.in) : C[m.kind];
    if (line && performance.now() >= (this.ui.voicedUntil ?? 0)) { this.ui.bossLine(line, { shout: true }); this.lastQuipT = this.t; }
  }

  // a bot says something in a bubble over its name
  _bark(i, kind, force = false) {
    const mem = this.members[i];
    if (!mem?.bot || this.disposed || (this.over && kind !== 'death')) return;
    if (!force && (this.t - (this.lastBarkT ?? -99) < 6 || Math.random() > 0.4)) return;
    const pool = BARKS[mem.cls]?.[kind]; if (!pool) return;
    this.lastBarkT = this.t;
    this.ui.bark?.(this.heroes[i], pick(pool));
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
    // ability queue: a press up to 0.45 s early fires the moment the cooldown is up
    if (inp.slots) inp.slots.forEach((on, k) => {
      if (!on || this.use(i, k)) return;
      const sk = this.def(i).skills[k];
      const left = sk ? (sk.gcd ? this.gcdLeft(i) : this.cdLeft(i, sk.id)) : 9;
      if (left > 0 && left <= 0.45) s.q = { k, until: this.t + left + 0.2 };
    });
    if (s.q) {
      const sk = this.def(i).skills[s.q.k], left = sk ? (sk.gcd ? this.gcdLeft(i) : this.cdLeft(i, sk.id)) : 0;
      if (this.t > s.q.until) s.q = null; else if (left <= 0) { this.use(i, s.q.k); s.q = null; }
    }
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
  _dmgMul(i) { const s = this.st[i]; return (s.furyUntil > this.t ? 1.3 : 1) * (s.weakUntil > this.t ? 0.75 : 1) * (this.coreOpen ? 1.5 : 1); }
  _hit(i, pot, { big = false, quiet = false, key = null } = {}) {
    const s = this.st[i], def = this.def(i), tg = this._target(i);
    if (!tg) return false;
    const crit = Math.random() < 0.12;
    let dmg = pot * def.dps * this._dmgMul(i) * (crit ? 1.5 : 1);
    if (s.barrageUntil > this.t && this.members[i].cls === 'ranger') dmg *= 2;
    if (tg.add) s.ad[tg.add.id] = (s.ad[tg.add.id] || 0) + dmg * 1.6;
    else s.dm += dmg;
    s.lb += dmg * LB_RATE.perDamage;
    s.ak++; s.an = key;
    // the number, crunch and hit-stop wait for the weapon to connect (see _visuals: onHit)
    if (i === this.me && !quiet) {
      const p = tg.add ? tg.add.p : { x: s.x * 0.42, z: s.z * 0.42 };
      s.pend.push({ at: this.t, x: p.x, y: tg.add ? 2.4 : 3.6, z: p.z, text: `${Math.round(dmg)}${crit ? '!' : ''}`, crit, big });
      if (s.pend.length > 4) s.pend.shift();
    }
    return true;
  }
  _ev(i, ev) { const s = this.st[i]; ev.id = `${i}:${++s.evN}`; ev.t = Math.round(this.t * 100) / 100; s.ev.push(ev); if (s.ev.length > 12) s.ev.shift(); this.evSeen.add(ev.id); }

  // use slot k (0-3) of member i's kit; returns true if something happened
  use(i, k) {
    const s = this.st[i], m = this.members[i], def = this.def(i), sk = def.skills[k];
    if (!sk || s.down || this.t < 0 || this.over) return false;
    if (sk.gcd ? this.gcdLeft(i) > 0 : this.cdLeft(i, sk.id) > 0) return false;
    let ok = true, tgt = -1;
    switch (sk.id) {
      case 'combo': {
        if (this.t - s.comboT > 6) s.combo = 0;
        ok = this._hit(i, sk.combo[s.combo], { big: s.combo === 2, key: 'combo' + s.combo });
        if (ok) { s.combo = (s.combo + 1) % 3; s.comboT = this.t; }
        break;
      }
      case 'bolt': case 'shot': ok = this._hit(i, sk.pot, { key: sk.id }); break;
      case 'rend': case 'snipe': ok = this._hit(i, sk.pot, { big: true, key: sk.id }); break;
      case 'mend': {
        let best = -1, bf = 0.999;
        for (let j = 0; j < this.n; j++) { const o = this.st[j]; if (o.down || dist(o.x, o.z, s.x, s.z) > 14) continue; const f = o.hp / o.maxHp; if (f < bf) { bf = f; best = j; } }
        if (best < 0) { ok = false; if (i === this.me) this.ui.toast('Everyone in range is at full health', 'warn'); break; }
        this._heal(i, best, sk.heal);
        tgt = best;
        break;
      }
      case 'ward':
        s.wardUntil = this.t + 7;
        s.wardFor = this.members.map((_, j) => j).filter((j) => dist(this.st[j].x, this.st[j].z, s.x, s.z) < 6 && this.alive(j));
        break;
      case 'raise': {
        let best = -1, bd = 12;
        for (let j = 0; j < this.n; j++) { const o = this.st[j]; if (!o.down || j === i) continue; const d = dist(o.x, o.z, s.x, s.z); if (d < bd) { bd = d; best = j; } }
        if (best < 0) { ok = false; if (i === this.me) this.ui.toast('Nobody to raise within 12 m', 'warn'); break; }
        if (this.owns(best)) this._raise(best, 0.5); else this._ev(i, { k: 'raise', tgt: best });
        tgt = best;
        break;
      }
      case 'cover': s.coverUntil = this.t + 4; break;
      case 'rampart': s.rampUntil = this.t + 8; break;
      case 'rally':
        s.rallyUntil = this.t + 10;
        s.rallyFor = this.members.map((_, j) => j).filter((j) => dist(this.st[j].x, this.st[j].z, s.x, s.z) < 8 && this.alive(j));
        break;
      case 'dash': {
        const dx = Math.sin(s.rot), dz = Math.cos(s.rot);
        s.rollT = 0.28; s.rollDir = { x: dx * 2.2, z: dz * 2.2 };
        break;
      }
      case 'fury': s.furyUntil = this.t + 12; break;
      case 'barrage': s.barrageUntil = this.t + 10; break;
      case 'volley': {
        let any = false;
        for (const [id, a] of this.adds) {
          if (a.dead || a.arrived) continue;
          const p = addPosition(a.add, a.spawnT, this.t);
          if (dist(p.x, p.z, s.x, s.z) < 10) { s.ad[id] = (s.ad[id] || 0) + 45; any = true; }
        }
        if (!this._hit(i, 1.2, { quiet: !any, key: 'volley' }) && any) { s.ak++; s.an = 'volley'; }
        break;
      }
      default: break;
    }
    if (!ok) { if (i === this.me && sk.gcd) this.ui.flashSlot(k, 'oor'); return false; }
    if (sk.gcd) s.gcdAt = this.t + GCD; else s.cd[sk.id] = this.t + sk.cd;
    if (i === this.me) this.ui.flashSlot(k, 'used');
    // weaponskills show through the attack counter; cooldowns are sent as events
    if (!['combo', 'bolt', 'shot', 'rend', 'snipe', 'volley'].includes(sk.id)) { this._ev(i, { k: 'fx', s: sk.id, tgt }); this.skillFx.skill(i, sk.id, tgt); }
    return true;
  }

  _heal(i, j, amount) {
    const o = this.st[j];
    if (this.owns(j)) { const before = o.hp; o.hp = Math.min(o.maxHp, o.hp + amount); this.st[i].healed += o.hp - before; }
    else { this._ev(i, { k: 'heal', tgt: j, amt: amount }); this.st[i].healed += amount; }
    this.fx.number(o.x, 2.6, o.z, `+${amount}`, '#7dffc4', 0.9);
    if (i === this.me || j === this.me) audio.sfxAt('heal');
  }

  secondWind(i) {
    const s = this.st[i];
    if (s.down || this.t < 0 || s.swAt > this.t) return false;
    s.swAt = this.t + SECOND_WIND.cd;
    this.heroes[i].play('Use_Item', { once: true, lock: 0.6 });
    this.skillFx.skill(i, 'wind');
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
    this.ui.flashWord(def.lb.name.toUpperCase(), 'gold');
    const cs = this.st[i];
    this.world.cine({ dist: 0.68, height: 0.7, look: 1.6, focus: { x: cs.x, z: cs.z }, dur: cls === 'guard' || cls === 'medic' ? 1.5 : 2.1, in: 0.25 });
    this.ui.toast(`${this.members[i].name}: ${def.lb.name}!`, 'good');
    // the gameplay effect applies now; the show (leap, beam, dome) lands a beat later
    if (cls === 'guard') this.wallUntil = at + 8;
    else if (cls === 'medic') {
      for (let j = 0; j < this.n; j++) if (this.owns(j)) { if (this.st[j].down) this._raise(j, 1); else this.st[j].hp = this.st[j].maxHp; }
    } else if (this.owns(i)) this.st[i].dm += this.maxBossHp * LB_DPS;
    this._bark(i, 'lb', true);
    this.skillFx.lb(i, cls, () => {
      if (!this.over) this.ui.bossLine(BOSS_LINES.lb[cls]);
      if (cls === 'striker' || cls === 'ranger') {
        this.fx.number(0, 5.5, 0, `${Math.round(this.maxBossHp * LB_DPS)}`, '#ffd04d', 2.4);
      }
    });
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
      const medic = this.st.findIndex((o, j) => j !== i && !o.down && this.members[j].cls === 'medic');
      const raiseFar = medic < 0 || this.cdLeft(medic, 'raise') > 6;
      // the reviver is whoever stands closest among those who can help
      const closest = downIdx >= 0 && this.st.map((o, j) => ({ j, d: o.down || this.members[j].cls === 'medic' ? 1e9 : dist(o.x, o.z, this.st[downIdx].x, this.st[downIdx].z) })).sort((a, b) => a.d - b.d)[0].j === i;
      if (downIdx >= 0 && !danger && m.cls === 'medic' && this.cdLeft(i, 'raise') <= 0 && dist(s.x, s.z, this.st[downIdx].x, this.st[downIdx].z) > 10) {
        const d = this.st[downIdx]; s.reviving = false; goal = { x: d.x * 0.85, z: d.z * 0.85 };
      } else if (downIdx >= 0 && !danger && m.cls !== 'medic' && raiseFar && closest) {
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
      const saveRally = this.toll12G && !this.resolved.has(this.toll12G.mechs[0].id) && this.toll12G.t - this.t < 42 && this.toll12G.t - this.t > 2.5;
      if (soon(saveRally ? ['toll12'] : ['shatter', 'stack', 'spread', 'toll12'], 1.8)) this.use(i, 3);
      if (soon(['toll12'], 2.2)) { this.use(i, 2); if (this.lbGauge() >= 100) this.useLb(i); }
      this.use(i, 0);
    } else if (m.cls === 'medic') {
      if (this.st.some((o, j) => o.down && j !== i && dist(o.x, o.z, s.x, s.z) < 12)) this.use(i, 3);
      if (soon(['shatter', 'stack', 'spread', 'towers', 'toll12'], 1.6)) this.use(i, 2);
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
    // save the bar for the Twelfth Toll when there is a Guard to spend it
    const guardUp = this.st.some((o, j) => !o.down && this.members[j].cls === 'guard');
    const holdFor12 = guardUp && m.cls !== 'guard' && !(m.cls === 'medic' && this.st.filter((o) => o.down).length >= 2) && this.toll12G && !this.resolved.has(this.toll12G.mechs[0].id);   // offensive LBs wait for the core burn
    if (full && waited && !holdFor12 && !soon(['cleave', 'inout', 'spread', 'stack', 'towers', 'buster'], 2.5)) {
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
    if (s.atkTimer <= 0 && !s.moving && this.gcdLeft(i) <= 0.2) { s.atkTimer = 2.4; s.ak++; s.an = 'auto'; }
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
      // the marker / omen appears: FFXIV-style cue sound
      if (!this.animated.has(g.idx + 'm') && t >= g.t - lead && t < g.t) { this.animated.add(g.idx + 'm'); this.bossFx.cast(this.described(g)); this._castShout(g); this._teach(g); }
      if (!this.animated.has(g.idx + 'c') && t >= g.t - 2 && t < g.t) {
        this.animated.add(g.idx + 'c');
        const leadM = g.mechs.find((m) => ['cleave', 'buster', 'inout'].includes(m.kind)) ?? g.mechs[0];
        if (g.mechs.some((m) => m.kind === 'adds')) this.boss.play('summon', g.t - 2);
        else if (!g.mechs.some((m) => m.kind === 'enrage')) this.boss.play('charge', t, { kind: leadM.kind, dir: leadM.dir, out: leadM.out, target: leadM.target != null ? this.st[leadM.target] : null });
      }
      if (!this.animated.has(g.idx + 's') && t >= g.t - IMPACT && t < g.t) { this.animated.add(g.idx + 's'); this._bossStrikeAnim(g); }
      if (t >= g.t - 2) this.boss.charge = Math.max(this.boss.charge, clamp(1 - (g.t - t) / 2, 0, 1));
      if (t >= g.t - lead && t < g.t + 0.3 && g.mechs.some((m) => m.rev)) this.boss.blue = Math.min(1, this.boss.blue + 0.08);
      for (const m of g.mechs) {
        if (this.resolved.has(m.id) || t < m.t) continue;
        this.resolved.add(m.id);
        this._resolve(m);
      }
      if (g.phase === 2 && t >= g.t && this.phase < 2) this._phase2();
    }
    if (!this.groups.some((g) => g.t > t - 0.3 && g.t - t < 3.2 && g.mechs.some((m) => m.rev))) this.boss.blue = Math.max(0, this.boss.blue - 0.05);
    if (this.boss.charge > 0 && !this.groups.some((g) => g.t > t && g.t - t < 2)) this.boss.charge = Math.max(0, this.boss.charge - 0.05);
    // the Twelfth Toll: twelve strikes counted across its long cast, the twelfth on the hit
    const tg = this.toll12G ??= this.groups.find((gg) => gg.mechs[0].kind === 'toll12') ?? false;
    if (tg && !this.resolved.has(tg.mechs[0].id)) {
      const lead = this.castLead(tg), start = tg.t - lead;
      if (t >= start) {
        if (!this.announced.has('t12')) {
          this.announced.add('t12');
          this.ui.bossLine(this.diffId === 'savage' ? BOSS_LINES.savage.toll12 : BOSS_LINES.toll12, { voice: true });
          this.ui.phaseCard('The Twelfth Toll', 'Midnight. Survive it together: Ward, Rally, Rampart, Bronze Wall');
          this.boss.play('summon', t); audio.sfxAt('roar', { rate: 0.6 }); audio.hush?.(0.18, 2.5); this.world.addTrauma(0.6); this.world.tint(0xff2a00, 1.4);
          this.world.cine?.({ dist: 1.35, height: 1.2, dur: lead + 1.2, prio: 2 });
        }
        const k = Math.min(11, Math.floor(((t - start) / lead) * 12 + 1e-6));
        if (k > (this.tollK || 0)) {
          this.tollK = k;
          this.ui.tollCount(k, BOSS_LINES.tolls[k - 1]);
          audio.sfxAt('toll', { big: k >= 10 });
          this.fx.shockwave(0, 0, 1, 3 + k * 0.7, 0.7, k >= 10 ? 0xff2a00 : 0xff7a1a);
          this.world.addTrauma(0.05 + k * 0.025);
          // Savage: X and XI land for real, so mitigation has to be up before the twelfth, not on it
          if (this.diffId === 'savage' && k >= 10) {
            for (let i = 0; i < this.n; i++) if (this.owns(i)) this._damage(i, 20 * this.diff.dmg, `the ${k === 10 ? 'tenth' : 'eleventh'} toll`, null);
            this.world.tint(0xff2a00, 0.5);
          }
        }
        this.boss.charge = Math.max(this.boss.charge, (t - start) / lead);
        const me = this.st[this.me];
        if (!this.announced.has('t12lb') && tg.t - t < 4 && this.lbGauge() >= 100 && this.members[this.me].cls === 'guard' && !me.down) { this.announced.add('t12lb'); this.ui.flashWord('BRONZE WALL NOW!', 'gold'); audio.sfxAt('lbready'); }
      }
    }
    const hpF = this.bossHp() / this.maxBossHp;
    for (const [k, th] of [['hp10', 0.1], ['hp25', 0.25], ['hp50', 0.5], ['hp75', 0.75]]) if (hpF < th && !this.announced.has(k)) { ['hp10', 'hp25', 'hp50', 'hp75'].slice(['hp10', 'hp25', 'hp50', 'hp75'].indexOf(k)).forEach((kk) => this.announced.add(kk)); this._quip(k, 1, true); break; }
    if (t > this.enrageAt - 25 && !this.announced.has('enrage')) {
      this.announced.add('enrage'); this.ui.bossLine(BOSS_LINES.enrage, { voice: true }); this.ui.flashWord('25 SECONDS', 'red');
      setTimeout(() => !this.over && !this.disposed && this.ui.phaseCard('The Final Toll', 'The hour resets in 25 seconds'), 1400);
      audio.setLayer(2); audio.sfxAt('roar', { rate: 0.7 }); this.boss.enraged = true; this.world.addTrauma(0.5);
    }
  }

  // the party lived through the Twelfth Toll: the shell cracks open and the core takes +50%
  _afterToll12() {
    audio.hush?.(1, 0.4);
    if (this.st.every((s) => s.down)) { this.ui.bossLine(BOSS_LINES.toll12Wiped); return; }
    this.coreOpen = true; this.phase = 3;
    this.boss.enraged = true;
    this.ui.bossLine(BOSS_LINES.toll12Survived, { voice: true });
    setTimeout(() => !this.over && !this.disposed && this.ui.phaseCard('The Molten Hour', 'The core is open: the Warden takes 50% more damage. BURN IT!'), 900);
    setTimeout(() => !this.over && !this.disposed && this.ui.bossLine(BOSS_LINES.coreOpen), 4200);
    this.ui.whiteout(0.85); this.world.tint(0xff4a1a, 1.6); this.world.addTrauma(1); this.world.fovPunch(0.1);
    this.freeze = Math.max(this.freeze, 0.3);
    audio.setLayer(2); audio.sfxAt('shatter');
    this.bossFx._burst(1.3, 0xff3a10);
    const alive = this.st.filter((s) => !s.down).length;
    if (alive === this.n) this.ui.toast('Nobody fell to the Twelfth Toll!', 'good');
  }

  _phase2() {
    this.phase = 2; this.boss.setPhase(2); audio.setLayer(1);
    // the card waits for the whiteout and the burst to clear
    setTimeout(() => !this.over && !this.disposed && this.ui.phaseCard('Vespers', 'The second hour. Two attacks at once.'), 1100);
    this.ui.bossLine(BOSS_LINES.shatter, { voice: true });
    this.world.cine?.({ dist: 0.8, height: 0.85, dur: 1.6, prio: 1 });
    this.freeze = 0.25;
    this.world.addTrauma(0.9); this.world.fovPunch(0.06);
    this.world.tint(0xff6a3a, 1.2);
  }

  // strikes start IMPACT before the resolve so the blow lands exactly on the hit
  _bossStrikeAnim(g) {
    const kinds = g.mechs.map((m) => m.kind);
    const t0 = g.t - IMPACT;
    if (kinds.includes('cleave')) this.boss.play('cleave', t0, { dir: g.mechs.find((m) => m.kind === 'cleave').dir });
    else if (kinds.includes('inout')) this.boss.play(g.mechs.find((m) => m.kind === 'inout').out ? 'slam' : 'toll', t0);
    else if (kinds.includes('buster')) { const b = g.mechs.find((m) => m.kind === 'buster'); this.boss.play('punch', t0, { target: this.st[b.target] }); }
    else if (kinds.includes('adds')) return;
    else if (kinds.includes('shatter')) this.boss.play('toll', t0);
    else if (kinds.includes('toll12')) this.boss.play('slam', t0);
    else if (kinds.includes('enrage')) this.boss.play('slam', t0);
    else this.boss.play('cast', t0);
    this.bossFx.strikeStart(g);
  }

  _resolve(m) {
    const t = this.t;
    this.bossFx.resolve(m);
    if (m.kind === 'adds') { for (const a of m.adds) this.adds.set(a.id, { add: a, spawnT: m.t, ent: new Add(this.scene, a), dead: false, arrived: false }); this.ui.flashWord('SKELETONS!', 'purple'); }
    if (m.kind === 'shatter') this.boss.play('stagger', t);
    if (m.kind === 'adds') return;
    const ctx = { members: this.members, pos: this.st, alive: this.st.map((s) => !s.down), coverUntil: this.st.map((s) => s.coverUntil), t };
    const { dmg, why } = resolveMech(m, ctx);
    const scale = m.kind === 'enrage' ? 1 : this.diff.dmg * (t < this.diff.rehearsal ? 0.5 : 1);
    (this.debugLog ||= []).push({ t: Math.round(t * 10) / 10, kind: m.kind, extra: m.dir ?? m.out ?? m.target, dmg: dmg.map((d) => Math.round(d * scale)), why });
    const raidwide = ['shatter', 'enrage', 'toll12'].includes(m.kind);
    let anyFail = false;
    for (let i = 0; i < this.n; i++) {
      if (!this.owns(i)) continue;
      const failed = !raidwide && dmg[i] * scale >= 12 && !this._correctHit(m, i, why[i]);
      if (failed) { this.mechFails++; anyFail = true; }
      if (dmg[i] > 0) this._damage(i, dmg[i] * scale, why[i], m, failed);
      if (!failed && this.alive(i) && !raidwide) this.st[i].lb += LB_RATE.clean;
    }
    if (m.kind === 'toll12') { this.ui.tollCount(12, BOSS_LINES.tolls[11]); this._afterToll12(); }
    else if (!raidwide && !anyFail && m.kind !== 'adds') {
      if (Math.random() < 0.18) this._quip('clean');
      else { const bots = this.members.map((mm, j) => (mm.bot && !this.st[j].down ? j : -1)).filter((j) => j >= 0); if (bots.length) this._bark(pick(bots), 'clean'); }
    }
  }

  // a hit that comes from doing the mechanic right (never Vulnerability, never a 'big hit')
  _correctHit(m, i, why) { return correctHit(m, i, why, this.members, this.st.map((x) => !x.down)); }

  _mitigation(i) {
    const s = this.st[i];
    let k = 1;
    if (this.members[i].cls === 'guard') k *= 0.85;
    if (s.rampUntil > this.t) k *= 0.5;
    if (this.wallUntil > this.t) k *= this.diffId === 'savage' ? 0.5 : 0.3;
    for (let j = 0; j < this.n; j++) { const o = this.st[j]; if (o.rallyUntil > this.t && o.rallyFor.includes(i)) { k *= 0.8; break; } }
    return k;
  }

  _damage(i, amount, reason, m, failed = false) {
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
    // Vulnerability is the price of a mistake, never of doing a mechanic right
    if (failed) { s.hits++; s.vuln = this.t + 12; }
    s.hp -= amount; if (amount < 9000) s.taken += amount;
    s.lastHitBy = reason; s.lastKind = m?.kind ?? (reason.includes('swat') ? 'swat' : reason.includes('skeleton') ? 'addRing' : ''); s.lastHitT = this.t; s.lastHitAmt = amount;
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
      (this.deathLog ||= []).push({ t: this.t, i, reason });
      this.heroes[i].setDown(true);
      audio.sfxAt('ko');
      if (i === this.me) { this.freeze = 0.15; try { navigator.vibrate?.(80); } catch (e) { /* */ } }
      this.ui.toast(`${i === this.me ? 'You are' : this.members[i].name + ' is'} down: ${reason}`, 'bad');
      this._bark(i, 'death', true);
      if (m?.kind !== 'enrage' && m?.kind !== 'toll12' && !this.over) this._quip('death', 0.55, false, QUIPS.deathBy[this.members[i].cls]);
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
    if (!this.boss.action) this.boss.play('swat', this.t, { target: p });
    FX.hit(this.vfx, V3(p.x, p.z, 1.1), 0xff7a3a, 1.2);
    const tank = this.members[tgt].cls === 'guard';
    if (this.owns(tgt)) this._damage(tgt, (tank ? 16 : 22) * this.diff.dmg, tank ? 'the Warden\'s swat' : 'the Warden\'s swat (no Guard holding it)', null);
    audio.sfxAt('impact', { vol: tgt === this.me ? 1 : 0.35 });
  }

  _addsUpdate() {
    for (const [id, a] of this.adds) {
      if (a.dead || a.arrived) continue;
      const p = addPosition(a.add, a.spawnT, this.t);
      const hp = a.add.hp - this.addDamage(id);
      if (hp <= 0) { a.dead = true; a.ent.die(); audio.sfxAt('skdie'); this.fx.dust(p.x, p.z, 8, 0xe8e2d6); continue; }
      // online, only the leader decides that a skeleton got through (one enrage timer for everyone)
      if (p.k >= 1 && (!this.s.online || this.me === this.leader)) {
        if (this.s.online) this._ev(this.me, { k: 'ring', id });
        this._addRang(id);
      } else if (p.k >= 1.25) { a.arrived = true; a.ent.die(); }   // a follower's copy: wait for the leader's word
    }
  }
  _addRang(id) {
    const a = this.adds.get(id); if (!a || a.rang) return;
    a.rang = a.arrived = true; if (!a.dead) a.ent.die(); a.dead = true;
    this.enrageAt = Math.max(this.t + 12, this.enrageAt - 10);
    audio.sfxAt('toll', { big: true }); this.fx.shockwave(0, 0, 1, ARENA_R, 0.8, 0xb07dff);
    this.ui.toast('A skeleton rang the bell: everyone hurt, enrage 10 s sooner', 'bad');
    for (let i = 0; i < this.n; i++) if (this.owns(i)) this._damage(i, DMG.addRing * this.diff.dmg, 'a skeleton reached the bell', null);
  }

  _raise(i, frac) {
    const s = this.st[i]; if (!s.down) return;
    s.down = false; s.hp = Math.round(s.maxHp * frac);
    this.heroes[i].setDown(false); audio.sfxAt('revive'); this.fx.shockwave(s.x, s.z, 0.3, 2, 0.5, 0x7dffc4);
    this.ui.toast(`${this.members[i].name} is back up`, 'good');
    // raised (not by the Medic's Limit Break): Weakness, 25% less damage for 12 s
    if (frac < 1) s.weakUntil = this.t + 12;
    s.raisedN = (s.raisedN || 0) + 1;
    if (Math.random() < 0.3) this._quip('raise');
    else setTimeout(() => this._bark(i, 'raised'), 700);
  }

  // the Warden reacts (a line at most every 9 s, never the same one twice in a row)
  _quip(kind, chance = 1, force = false, extra = []) {
    if (this.over || Math.random() > chance) return;
    if (performance.now() < (this.ui.voicedUntil ?? 0)) return;
    if (!force && this.t - (this.lastQuipT ?? -99) < 9) return;
    const pool = [...(QUIPS[kind] || []), ...extra].filter((l) => l !== this.lastQuip);
    if (!pool.length) return;
    const line = pool[Math.floor(Math.random() * pool.length)];
    this.lastQuip = line; this.lastQuipT = this.t;
    this.ui.bossLine(line);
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

  onBossBurst() {
    if (this.over !== 'victory' || this.burstDone) return;
    this.burstDone = true;
    audio.sfxAt('victory'); this.ui.flashWord('BELL SILENCED', 'gold'); this.ui.whiteout(0.5);
    this.heroes.forEach((h, i) => { if (!this.st[i].down) h.cheer(); });
  }

  _end(kind) {
    if (this.over) return;
    this.over = kind; this.endT = this.t;
    try { this.s.onOver?.(this); } catch (e) { console.error(e); }
    this.overT = 0;
    this.tele.clear();
    audio.stopMusic(0.3);
    if (kind === 'victory') {
      // the killing blow: a beat of slow motion, one last dying toll, the bell shudders white-hot,
      // and only when it bursts: the fanfare, the cheer and BELL SILENCED (see onBossBurst)
      this.boss.kill(); this.slowmo = 0.9; this.freeze = Math.max(this.freeze, 0.12);
      audio.sfxAt('toll', { big: true }); this.world.addTrauma(0.5);
      this.ui.bossLine(this.s.firstClear ? BOSS_LINES.firstClear : this.diffId === 'savage' ? BOSS_LINES.savage.victory : BOSS_LINES.victory, { voice: true });
      this.world.cine?.({ dist: 0.75, height: 0.8, dur: 4, orbit: 0.5, prio: 3 });
    } else {
      // the hour turns back: a reversed bell under the line
      audio.sfxAt('wipe'); audio.sfxAt('rewind');
      this.ui.bossLine(this.t >= this.enrageAt - 1 ? BOSS_LINES.finalToll : BOSS_LINES.wipe, { voice: true }); this.world.tint(0x6a5a8a, 2);
    }
    setTimeout(() => { if (!this.disposed) this.ui.fightOver(this); }, kind === 'victory' ? 4200 : 2400);
  }

  // ---------- networking ----------
  _pack(i) {
    const b = this.st[i], R = (v) => Math.round(v * 100) / 100;
    return {
      s: [R(b.x), R(b.z), R(b.rot), b.moving ? 1 : 0, b.down ? 1 : 0, Math.round(b.hp), b.ak], an: b.an || null,
      dm: Math.round(b.dm), ad: this._roundAd(b.ad), cv: R(b.coverUntil), wd: [R(b.wardUntil), b.wardFor], rv: b.rv ? [b.rv[0], R(b.rv[1])] : null,
      bf: [R(b.rampUntil), R(b.rallyUntil), b.rallyFor, R(b.furyUntil), R(b.barrageUntil), R(b.weakUntil)],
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
      if (idx >= 0 && Array.isArray(pr.s)) { this._applyRemote(idx, pr); this.seenAt[idx] = this.t; }
      if (Array.isArray(pr.b) && this.members.some((m) => m.bot && m.owner === p.peer)) {
        for (const [i, pk] of pr.b) if (this.members[i]?.bot && pk && Array.isArray(pk.s)) { this._applyRemote(i, pk); this.seenAt[i] = this.t; }
      }
    }
    if (this.t < 3 || this.over) return;
    for (let i = 0; i < this.n; i++) {
      if (this.owns(i) || this.st[i].gone) continue;
      if (this.t - (this.seenAt[i] ?? 0) > 3) {
        const s = this.st[i]; s.gone = true;
        if (!s.down) { s.down = true; s.hp = 0; this.heroes[i].setDown(true); }
        this.ui.toast(`${this.members[i].name} left the fight`, 'warn');
      }
    }
  }
  _applyRemote(i, pr) {
    const s = this.st[i];
    if (s.gone) { s.gone = false; }
    const [x, z, rot, moving, down, hp, ak] = pr.s;
    s.x = +x || 0; s.z = +z || 0; s.rot = +rot || 0; s.moving = !!moving; s.hp = +hp || 0;
    if (!!down !== s.down) { s.down = !!down; this.heroes[i].setDown(s.down); if (s.down) { audio.sfxAt('ko'); this.ui.toast(`${i === this.me ? 'You are' : this.members[i].name + ' is'} down`, 'bad'); } else audio.sfxAt('revive'); }
    if (typeof ak === 'number') s.ak = ak;
    s.an = typeof pr.an === 'string' ? pr.an : null;
    s.dm = +pr.dm || 0;
    s.coverUntil = +pr.cv || -1;
    if (Array.isArray(pr.wd)) { s.wardUntil = +pr.wd[0] || -1; s.wardFor = Array.isArray(pr.wd[1]) ? pr.wd[1] : []; }
    if (Array.isArray(pr.bf)) { s.rampUntil = +pr.bf[0] || -1; s.rallyUntil = +pr.bf[1] || -1; s.rallyFor = Array.isArray(pr.bf[2]) ? pr.bf[2] : []; s.furyUntil = +pr.bf[3] || -99; s.barrageUntil = +pr.bf[4] || -99; s.weakUntil = +pr.bf[5] || -99; }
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
      else if (ev.k === 'ring' && typeof ev.id === 'string') this._addRang(ev.id);
      else if (ev.k === 'fx') this.skillFx.skill(i, ev.s, typeof ev.tgt === 'number' ? ev.tgt : -1);
    }
  }
  // my hit connects: number, crit chime, hit-stop and shake scaled to the blow
  _landHit(s) {
    const h = s.pend.shift(); if (!h) return;
    this.fx.number(h.x, h.y, h.z, h.text, h.crit ? '#ffd04d' : '#ffffff', h.crit || h.big ? 1.15 : 0.78);
    if (h.crit) audio.sfxAt('strike', { perfect: true, vol: 0.5 });
    if (h.big || h.crit) { this.freeze = Math.max(this.freeze, h.big ? 0.07 : 0.04); this.world.addTrauma(h.big ? 0.18 : 0.08); }
  }
  // ---------- visuals ----------
  _visuals(rawDt) {
    const t = this.t;
    this.ui.updateBarks?.(this.world.camera);
    let dt = rawDt;
    if (!OPTS.hitstop) this.freeze = 0;
    if (this.freeze > 0) { this.freeze -= rawDt; dt = rawDt * 0.05; }
    else if (this.slowmo > 0) { this.slowmo -= rawDt; dt = rawDt * 0.3; }
    for (let i = 0; i < this.n; i++) {
      const s = this.st[i], h = this.heroes[i];
      if (this.owns(i)) { h.pos.set(s.x, 0, s.z); h.targetRot = s.rot; h.update(dt, { moving: s.moving }); }
      else { h.target.set(s.x, 0, s.z); h.targetRot = s.rot; h.update(dt, { remote: true, moving: s.moving }); }
      if (s.akSeen !== s.ak) {
        s.akSeen = s.ak;
        const def = this.def(i);
        const add = this._nearestAdd(s, def.range + 0.6);
        const r = Math.hypot(s.x, s.z) || 1;
        const tp = add ? V3(add.p.x, add.p.z, 1) : V3((s.x / r) * BOSS_R * 0.9, (s.z / r) * BOSS_R * 0.9, 2 + Math.random() * 0.6);
        this.skillFx.attack(i, s.an, tp, () => {
          if (i === this.me) this._landHit(s);
          if (!add) { this.boss.hurt = Math.max(this.boss.hurt, 0.3); if (i === this.me) this.boss.squash = Math.max(this.boss.squash, 0.5); }
          else { this.adds.get(add.id)?.ent.flash?.(); if (i === this.me && Math.random() < 0.4) audio.sfxAt('skhurt'); }
        });
      }
      h.bubble.visible = this.st.some((w) => w.wardUntil >= t && w.wardFor.includes(i) && !s.absorbUsed.has(`${this.st.indexOf(w)}:${w.wardUntil}`));
      h.setAura(s.rampUntil > t || this.wallUntil > t ? 0x4da3ff : s.furyUntil > t ? 0xff6fb5 : s.barrageUntil > t ? 0x5ee0ff : null);
    }
    // a hit whose swing never connected (target moved, hero went down) still shows its number
    const ms = this.st[this.me];
    if (ms && ms.pend.length && t - ms.pend[0].at > 0.9) this._landHit(ms);
    for (const [id, a] of this.adds) a.ent.update(dt, addPosition(a.add, a.spawnT, t), Math.max(0, 1 - this.addDamage(id) / a.add.hp), this.world.camera);
    let focus = null, best = 1e9;
    for (let i = 0; i < this.n; i++) if (!this.st[i].down) { const d = Math.hypot(this.st[i].x, this.st[i].z); if (d < best) { best = d; focus = this.st[i]; } }
    this.boss.update(dt, t, focus);
    const meS = this.st[this.me]; this.boss.occlude(this.world.camera, meS && !meS.down ? meS : null, dt);
    if (!this.over) this.tele.update({
      t, describe: (g) => this.described(g), groups: this.groups, isCaller: true, callerLead: 0, leadScale: this.diff.lead,
      members: this.members, pos: (i) => this.st[i], alive: this.st.map((s) => !s.down), me: this.me, towerOwners: this.towerOwners, showMine: this.diffId === 'story',
    });
    this.fx.update(dt);
    this.skillFx.update(dt);
    this.vfx.update(dt);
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
    this.disposed = true;
    this.ui.clearBarks?.();
    this.tele.clear();
    this.heroes.forEach((h) => h.dispose());
    for (const [, a] of this.adds) a.ent.dispose();
    this.boss.dispose();
    this.skillFx.dispose();
    this.vfx.dispose();
    this.fx.clear?.();
  }
}
