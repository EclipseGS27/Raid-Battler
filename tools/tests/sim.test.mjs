// Pure-Node checks for the fight sim (no browser): node --test tools/tests/sim.test.mjs
// Schedule invariants per party size and difficulty, resolveMech edges, bot spots vs the rules,
// and the Twelfth Toll damage against every mitigation combination (replicates Game._mitigation/_damage).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSchedule, correctHit, resolveMech, solveSpot, assignTowers, withOwners, towerExclude, TEAM_LEAD } from '../../src/sim/fight.js';
import { DIFFS, DIFF_IDS, CLASSES, CLASS_IDS, DMG, BEAT, PHASE2_AT, TOLL12_AT, ENRAGE_AT, ARENA_R } from '../../src/config.js';

const SEEDS = ['test', 'abc', 'daily-2026-12-09', 'x1', 'x2', 'x3', 'zz9', 'bell', 'q', 'r4'];
const castLead = (g, diff) => Math.min(...g.mechs.map((m) => TEAM_LEAD[m.kind] ?? 3)) * DIFFS[diff].lead;
// party for n members as the online lobby builds it (classes in order, no duplicates)
const partyOf = (n, first = 'guard') => [first, ...CLASS_IDS.filter((c) => c !== first)].slice(0, n).map((cls, i) => ({ cls, bot: i > 0 }));
// Game constructor's tank-buster retarget (game.js:58-63)
function retarget(groups, members) {
  const n = members.length, guardIdx = members.findIndex((m) => m.cls === 'guard');
  if (guardIdx >= 0 && n > 1) for (const g of groups) for (const m of g.mechs) {
    if (m.kind !== 'buster') continue;
    if (g.t < PHASE2_AT) m.target = guardIdx, m.tank = true;
    else if (m.target === guardIdx) m.target = (guardIdx + 1 + (g.idx % (n - 1))) % n;
  }
  return groups;
}
const ctxOf = (members, pos, extra = {}) => ({ members, pos, alive: members.map(() => true), coverUntil: members.map(() => -99), t: 50, ...extra });

// ---------------- schedule invariants ----------------
test('schedule: ordered, on the beat, unique ids, fixed anchors (n=1..4, all diffs, 10 seeds)', () => {
  for (const diff of DIFF_IDS) for (let n = 1; n <= 4; n++) for (const seed of SEEDS) {
    const G = buildSchedule(seed, n, diff);
    const ids = new Set();
    for (let k = 0; k < G.length; k++) {
      const g = G[k];
      assert.equal(g.idx, k);
      assert.equal(Math.abs(g.t / BEAT - Math.round(g.t / BEAT)) < 1e-9, true, `off-beat ${g.t}`);
      if (k) assert.ok(g.t > G[k - 1].t, `${diff} n=${n} ${seed}: groups not strictly increasing at ${g.t}`);
      for (const m of g.mechs) {
        assert.ok(!ids.has(m.id)); ids.add(m.id);
        assert.equal(m.t, g.t);
        if (m.target != null) assert.ok(m.target >= 0 && m.target < n, `target ${m.target} out of range n=${n}`);
        if (m.kind === 'towers') { assert.ok(m.towers.length >= 1); for (const w of m.towers) assert.ok(Math.hypot(w.x, w.z) < ARENA_R); }
      }
    }
    assert.equal(G.filter((g) => g.mechs.some((m) => m.kind === 'shatter')).map((g) => g.t).join(), String(PHASE2_AT));
    assert.equal(G.filter((g) => g.mechs.some((m) => m.kind === 'toll12')).map((g) => g.t).join(), String(TOLL12_AT));
    assert.equal(G.at(-1).mechs[0].kind, 'enrage'); assert.equal(G.at(-1).t, ENRAGE_AT);
    assert.equal(G.filter((g) => g.mechs.some((m) => m.kind === 'adds')).length, 3);
    // deterministic: every client builds the same fight
    assert.deepEqual(JSON.stringify(buildSchedule(seed, n, diff)), JSON.stringify(G));
  }
});

test('schedule: attack ORDER is fixed per (n, diff) across seeds', () => {
  for (const diff of DIFF_IDS) for (let n = 1; n <= 4; n++) {
    const sig = (s) => buildSchedule(s, n, diff).map((g) => g.t + ':' + g.mechs.map((m) => m.kind).join('+')).join(' ');
    const base = sig(SEEDS[0]);
    for (const s of SEEDS) assert.equal(sig(s), base);
  }
});

// a cast window (telegraph + cast bar) must not open before the previous group has resolved
const castOverlaps = (diff, n, seed = 'test') => {
  const G = buildSchedule(seed, n, diff), out = [];
  for (let k = 1; k < G.length; k++) { const start = G[k].t - castLead(G[k], diff); if (start < G[k - 1].t) out.push(`${G[k - 1].t}(${G[k - 1].mechs.map((m) => m.kind)}) vs ${G[k].t}(${G[k].mechs.map((m) => m.kind)}) cast opens ${start.toFixed(2)}`); }
  return out;
};
test('schedule: the Twelfth Toll cast window is clear of every other group', () => {
  for (const diff of DIFF_IDS) for (let n = 1; n <= 4; n++) {
    const G = buildSchedule('test', n, diff), k = G.findIndex((g) => g.mechs[0].kind === 'toll12');
    assert.ok(G[k].t - castLead(G[k], diff) > G[k - 1].t, `${diff} n=${n}: toll cast opens ${G[k].t - castLead(G[k], diff)} before prev ${G[k - 1].t}`);
    assert.ok(G[k + 1].t - castLead(G[k + 1], diff) > G[k].t);
  }
});
test('schedule: no cast window opens before the previous group resolves', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (let n = 1; n <= 4; n++) for (const o of castOverlaps(diff, n)) bad.push(`${diff} n=${n}: ${o}`);
  assert.deepEqual(bad, [], bad.join('\n'));
});

// every tower must be soakable by someone the Caller/bots are allowed to send (towerExclude)
test('schedule: towers never outnumber the eligible soakers (with the Game buster retarget)', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (let n = 1; n <= 4; n++) for (const first of CLASS_IDS) {
    const members = partyOf(n, first);
    const G = retarget(buildSchedule('test', n, diff), members);
    for (const g of G) {
      const tw = g.mechs.find((m) => m.kind === 'towers'); if (!tw) continue;
      const eligible = n - towerExclude(g, members).length;
      if (tw.towers.length > eligible) bad.push(`${diff} n=${n} [${members.map((m) => m.cls)}] t=${g.t}: ${tw.towers.length} tower(s), ${eligible} eligible`);
    }
  }
  assert.deepEqual(bad, [], `${bad.length} unsoakable tower groups, e.g.\n${[...new Set(bad.map((b) => b.replace(/^\w+ /, '')))].slice(0, 8).join('\n')}`);
});

// ---------------- resolveMech edges ----------------
const M4 = partyOf(4);
const far = [{ x: 0, z: 9 }, { x: 9, z: 0 }, { x: 0, z: -9 }, { x: -9, z: 0 }];
test('resolve cleave: the centre line +0.25 is safe, just past it is hit', () => {
  for (const [dir, ax] of [['E', 'x'], ['W', 'x'], ['N', 'z'], ['S', 'z']]) {
    const sg = dir === 'E' || dir === 'S' ? 1 : -1;
    const P = [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }];
    P[0][ax] = 0.25 * sg; P[1][ax] = 0.2501 * sg; P[2][ax] = -5 * sg; P[3][ax] = 8 * sg;
    const { dmg } = resolveMech({ kind: 'cleave', dir, t: 50 }, ctxOf(M4, P));
    assert.deepEqual(dmg, [0, DMG.cleave, 0, DMG.cleave], dir);
  }
});
test('resolve inout: OUT safe at r>=5.6, IN safe at r<=4.3', () => {
  const P = [{ x: 5.6, z: 0 }, { x: 5.599, z: 0 }, { x: 0, z: 4.3 }, { x: 0, z: 4.301 }];
  assert.deepEqual(resolveMech({ kind: 'inout', out: true, t: 1 }, ctxOf(M4, P)).dmg, [0, DMG.inout, DMG.inout, DMG.inout]);
  assert.deepEqual(resolveMech({ kind: 'inout', out: false, t: 1 }, ctxOf(M4, P)).dmg, [DMG.inout, DMG.inout, 0, DMG.inout]);
});
test('resolve spread: 3 m apart is clean, 2.99 overlaps; the dead are not counted', () => {
  const P = [{ x: 0, z: 6 }, { x: 3, z: 6 }, { x: -2.99, z: 6 }, { x: 0, z: -8 }];
  const r = resolveMech({ kind: 'spread', t: 1 }, ctxOf(M4, P));
  assert.deepEqual(r.dmg, [DMG.spreadBase + DMG.spreadOverlap, DMG.spreadBase, DMG.spreadBase + DMG.spreadOverlap, DMG.spreadBase]);
  assert.match(r.why[1], /clean/);
  const r2 = resolveMech({ kind: 'spread', t: 1 }, ctxOf(M4, P, { alive: [true, true, false, true] }));
  assert.deepEqual(r2.dmg, [DMG.spreadBase, DMG.spreadBase, 0, DMG.spreadBase]);
});
test('resolve stack: shared within 2.8 m, alone takes it all, dead target = no hit', () => {
  const P = [{ x: 6, z: 0 }, { x: 6, z: 2.79 }, { x: 6, z: -2.8 }, { x: -8, z: 0 }];
  assert.deepEqual(resolveMech({ kind: 'stack', target: 0, t: 1 }, ctxOf(M4, P)).dmg, [75, 75, 0, 0]);
  assert.deepEqual(resolveMech({ kind: 'stack', target: 3, t: 1 }, ctxOf(M4, P)).dmg, [0, 0, 0, 150]);
  assert.deepEqual(resolveMech({ kind: 'stack', target: 0, t: 1 }, ctxOf(M4, P, { alive: [false, true, true, true] })).dmg, [0, 0, 0, 0]);
  const solo = partyOf(1);
  assert.deepEqual(resolveMech({ kind: 'stack', target: 0, t: 1 }, ctxOf(solo, [{ x: 6, z: 0 }])).dmg, [75]);   // a lone survivor halves it (fight.js)
});
test('resolve towers: 1.7 m soak radius, empty tower penalty capped at 2', () => {
  const towers = [{ x: 7, z: 0 }, { x: -7, z: 0 }, { x: 0, z: 7 }];
  const P = [{ x: 7, z: 1.69 }, { x: -7, z: 1.7 }, { x: 0, z: -8 }, { x: 0, z: -9 }];
  const r = resolveMech({ kind: 'towers', towers, t: 1 }, ctxOf(M4, P));
  assert.deepEqual(r.dmg, [DMG.towerSoak + 2 * DMG.towerMiss, 2 * DMG.towerMiss, 2 * DMG.towerMiss, 2 * DMG.towerMiss]);
});
test('resolve buster: Cover counts at coverUntil == t and < 3.6 m; splash < 3 m; dead target = no hit', () => {
  // members: 0 guard, 1 medic, 2 striker, 3 ranger; target 2
  const P = [{ x: 9, z: 3.59 }, { x: 9, z: -2.99 }, { x: 9, z: 0 }, { x: -9, z: 0 }];
  const m = { kind: 'buster', target: 2, t: 100 };
  let r = resolveMech(m, ctxOf(M4, P, { coverUntil: [100, -99, -99, -99] }));
  assert.deepEqual(r.dmg, [DMG.busterCovered, 40, 0, 0]);
  r = resolveMech(m, ctxOf(M4, P, { coverUntil: [99.99, -99, -99, -99] }));
  assert.deepEqual(r.dmg, [0, 40, DMG.buster, 0], 'expired Cover -> target eats it and the guard eats splash? guard at 3.59 m is outside 3 m');
  r = resolveMech(m, ctxOf(M4, [{ x: 9, z: 3.6 }, ...P.slice(1)], { coverUntil: [100, -99, -99, -99] }));
  assert.deepEqual(r.dmg, [0, 40, DMG.buster, 0]);
  r = resolveMech(m, ctxOf(M4, P, { alive: [true, true, false, true] }));
  assert.deepEqual(r.dmg, [0, 0, 0, 0]);
  // phase 1 tank buster on the Guard: no one can cover the Guard
  r = resolveMech({ kind: 'buster', target: 0, t: 30 }, ctxOf(M4, [{ x: 9, z: 0 }, { x: -9, z: 0 }, { x: 0, z: 9 }, { x: 0, z: -9 }], { coverUntil: [99, 99, 99, 99] }));
  assert.deepEqual(r.dmg, [DMG.buster, 0, 0, 0]);
});
test('resolve raidwides: shatter 25, toll12 135, enrage 9999, nothing to the dead', () => {
  const P = far, alive = [true, false, true, true];
  assert.deepEqual(resolveMech({ kind: 'shatter', t: 84 }, ctxOf(M4, P, { alive })).dmg, [25, 0, 25, 25]);
  assert.deepEqual(resolveMech({ kind: 'toll12', t: 198 }, ctxOf(M4, P, { alive })).dmg, [135, 0, 135, 135]);
  assert.deepEqual(resolveMech({ kind: 'enrage', t: 240 }, ctxOf(M4, P, { alive })).dmg, [9999, 0, 9999, 9999]);
  assert.deepEqual(resolveMech({ kind: 'adds', t: 50, adds: [] }, ctxOf(M4, P)).dmg, [0, 0, 0, 0]);
});

// ---------------- bots: does solveSpot satisfy the rules? ----------------
// Every member goes to solveSpot (iterated so followers settle), the Guard pre-casts Cover, towers are
// assigned like Game._mechanics, then resolveMech is checked two ways:
//  - realFail: a positioning mistake (what a player could have avoided). Intended outcomes are NOT
//    failures: the phase-1 tankbuster on the Guard (m.tank), a stack shared by everyone alive, a lone
//    player taking a stack/buster alone, a buster with no Guard in the party.
//  - gameFail: Game._resolve's rule (game.js:602), which decides Vulnerability, hits and LB.
const gameFail = (m, i, w, d, scale, members, alive) => d * scale >= 12 && !correctHit(m, i, w, members, alive);
function realFail(m, i, w, d, members, alive) {
  if (d <= 0) return false;
  const nAlive = alive.filter(Boolean).length, hasGuard = members.some((mm, j) => mm.cls === 'guard' && j !== m.target);
  if (/clean|soaked|covered/.test(w)) return false;
  if (m.kind === 'buster' && i === m.target && (m.tank || !hasGuard)) return false;
  const sh = /shared by (\d)/.exec(w); if (sh && (+sh[1] >= 3 || +sh[1] === nAlive)) return false;
  if (/taken alone/.test(w) && nAlive === 1) return false;
  return true;
}
function botRun(n, diff, first, seed = 'test') {
  const members = partyOf(n, first);
  const G = retarget(buildSchedule(seed, n, diff), members);
  const real = [], game = [];
  for (const g0 of G) {
    if (g0.mechs.some((m) => ['adds', 'shatter', 'toll12', 'enrage'].includes(m.kind))) continue;
    let P = members.map((_, i) => ({ x: Math.cos(1.57 + (i - (n - 1) / 2) * 0.5) * 6.5, z: Math.sin(1.57 + (i - (n - 1) / 2) * 0.5) * 6.5 }));
    const tw = g0.mechs.find((m) => m.kind === 'towers');
    const g = tw ? withOwners(g0, assignTowers(tw, P, P.map(() => true), towerExclude(g0, members))) : g0;
    for (let it = 0; it < 6; it++) P = members.map((_, i) => solveSpot(g, i, members, P, P[i]));
    const coverUntil = members.map((m) => (m.cls === 'guard' ? g.t + 1 : -99)), alive = members.map(() => true);
    for (const m of g.mechs) {
      const { dmg, why } = resolveMech(m, ctxOf(members, P, { coverUntil, t: g.t, alive }));
      dmg.forEach((d, i) => {
        const r = realFail(m, i, why[i], d, members, alive), gf = gameFail(m, i, why[i], d, DIFFS[diff].dmg, members, alive);
        if (r) real.push(`t=${g.t} ${m.kind}: ${members[i].cls} <- ${why[i]}`);
        if (gf !== r) game.push(`${m.kind}${m.tank ? '(tank)' : ''}: "${why[i]}" game=${gf ? 'FAILED' : 'ok'} expected=${r ? 'FAILED' : 'ok'}`);
      });
    }
  }
  return { real, game };
}
const uniq = (a) => [...new Set(a)];
test('bots: solveSpot keeps a 4-player party out of every avoidable hit (all diffs, 10 seeds, every class order)', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (const seed of SEEDS) for (const first of CLASS_IDS) for (const f of botRun(4, diff, first, seed).real) bad.push(`${diff} ${seed}: ${f}`);
  assert.deepEqual(bad, [], `${bad.length} failures, e.g.\n${uniq(bad).slice(0, 8).join('\n')}`);
});
test('bots: solveSpot keeps n=1..3 parties out of every avoidable hit (online rooms without fill-bots)', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (let n = 1; n <= 3; n++) for (const first of CLASS_IDS) for (const seed of SEEDS.slice(0, 3)) for (const f of botRun(n, diff, first, seed).real) bad.push(`${diff} n=${n}: ${f}`);
  const u = uniq(bad.map((b) => b.replace(/: (guard|medic|striker|ranger) <-/, ': <-')));
  assert.deepEqual(u, [], `${bad.length} failures, e.g.\n${u.slice(0, 8).join('\n')}`);
});
test('game rule: Game._resolve flags exactly the avoidable hits as failed (Vulnerability +30%, hits, no LB)', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (let n = 1; n <= 4; n++) for (const first of CLASS_IDS) for (const f of botRun(n, diff, first, 'test').game) bad.push(`n=${n} ${f}`);
  const u = uniq(bad);
  assert.deepEqual(u, [], u.join('\n'));
});
test('lone player (n=1): a stack taken alone is survivable from full HP', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (const cls of CLASS_IDS) {
    const d = Math.round(resolveMech({ kind: 'stack', target: 0, t: 1 }, ctxOf(partyOf(1, cls), [{ x: 6, z: 0 }])).dmg[0] * DIFFS[diff].dmg * (cls === 'guard' ? 0.85 : 1));
    if (d >= CLASSES[cls].hp) bad.push(`${diff} ${cls}: ${d} vs ${CLASSES[cls].hp} HP`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

// ---------------- the Twelfth Toll vs mitigation (replicates Game._mitigation + _damage) ----------------
function tollHit(cls, diff, { solo = false, rampart = false, wall = false, rally = false, ward = false, vuln = false } = {}) {
  let a = DMG.toll12 * (solo ? 0.7 : 1) * DIFFS[diff].dmg;
  let k = 1;
  if (cls === 'guard') k *= 0.85;
  if (rampart && cls === 'guard') k *= 0.5;
  if (wall) k *= 0.3;
  if (rally) k *= 0.8;
  a *= k;
  if (ward) a -= Math.min(40, a);
  if (vuln) a *= 1.3;
  return Math.round(a);
}
const OPTS = ['rampart', 'wall', 'rally', 'ward', 'vuln'];
function tollTable() {
  const rows = [];
  for (const diff of DIFF_IDS) for (const cls of CLASS_IDS) {
    const hp = CLASSES[cls].hp;
    for (let mask = 0; mask < 32; mask++) {
      const o = Object.fromEntries(OPTS.map((k, b) => [k, !!(mask & (1 << b))]));
      if (o.rampart && cls !== 'guard') continue;
      rows.push({ diff, cls, hp, ...o, dmg: tollHit(cls, diff, o) });
    }
  }
  return rows;
}
test('toll12: survivable with the intended tools, lethal raw on Normal/Savage for 100-HP roles', () => {
  const T = tollTable(), get = (diff, cls, o = {}) => T.find((r) => r.diff === diff && r.cls === cls && OPTS.every((k) => r[k] === !!o[k])).dmg;
  // unmitigated
  assert.equal(get('story', 'ranger'), 81); assert.equal(get('normal', 'ranger'), 108); assert.equal(get('savage', 'ranger'), 135);
  // Bronze Wall alone always saves everyone from full HP, even with Vulnerability
  for (const diff of DIFF_IDS) for (const cls of CLASS_IDS) assert.ok(get(diff, cls, { wall: true, vuln: true }) < CLASSES[cls].hp);
  // Ward + Rally (no LB) saves a full-HP 100-HP role on every difficulty
  for (const diff of DIFF_IDS) assert.ok(get(diff, 'ranger', { ward: true, rally: true }) < 100, diff);
});
test('toll12: report table (minimum HP needed to live)', () => {
  const T = tollTable();
  const lines = [];
  for (const diff of DIFF_IDS) for (const cls of CLASS_IDS) {
    const r = T.filter((x) => x.diff === diff && x.cls === cls && !x.vuln);
    const raw = r.find((x) => !x.rampart && !x.wall && !x.rally && !x.ward).dmg;
    const ward = r.find((x) => x.ward && !x.rampart && !x.wall && !x.rally).dmg;
    const rally = r.find((x) => x.rally && !x.rampart && !x.wall && !x.ward).dmg;
    const wr = r.find((x) => x.rally && x.ward && !x.rampart && !x.wall).dmg;
    lines.push(`${diff.padEnd(6)} ${cls.padEnd(7)} hp=${CLASSES[cls].hp} raw=${raw} ward=${ward} rally=${rally} ward+rally=${wr}`);
  }
  console.log(lines.join('\n'));
});
// solo n=1 (online room alone): only the player's own kit is available (+ Second Wind before the hit)
test('toll12: a lone player (n=1) can survive it from full HP on every difficulty with their own kit', () => {
  const bad = [];
  for (const diff of DIFF_IDS) for (const cls of CLASS_IDS) {
    const own = cls === 'guard' ? { rampart: true, rally: true } : cls === 'medic' ? { ward: true } : {};
    // a lone player's LB gauge can fill; Guard's Bronze Wall is the only LB that mitigates
    const d = tollHit(cls, diff, { ...own, solo: true });
    if (d >= CLASSES[cls].hp) bad.push(`${diff} ${cls}: takes ${d} vs ${CLASSES[cls].hp} HP`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});
