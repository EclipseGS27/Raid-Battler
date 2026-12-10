// The Bell Warden fight: a deterministic timeline built from a seed, plus the rules
// that resolve each mechanic. Every client builds the same schedule; each client only
// applies damage to the members it owns (itself, plus bots if it is the host).
import { rng } from '../util/rng.js';
import { ARENA_R, BOSS_R, BEAT, PHASE2_AT, ENRAGE_AT, TOLL12_AT, DMG, CLASSES } from '../config.js';
import { DIR4, OPPOSITE, compass, compassLong, dist } from '../util/math.js';

const q = (t) => Math.round(t / BEAT) * BEAT;
const TAU = Math.PI * 2;

// How long before a resolve the TEAM (non-Callers) sees a warning.
// Cast time: how long before a resolve the telegraph (and cast bar) appears, at Normal.
export const TEAM_LEAD = { cleave: 3.0, inout: 2.6, spread: 3.0, stack: 3.0, towers: 4.0, buster: 3.0, adds: 3.0, shatter: 3.5, toll12: 9, enrage: 4 };
export const mechName = (m) => (m.kind === 'inout' ? (m.out ? 'Bronze Slam' : 'Edge Peal') : m.kind === 'cleave' && m.rev ? 'Backswing' : MECH_NAMES[m.kind]);
export const MECH_NAMES = {
  cleave: 'Clapper Sweep', inout: 'Peal', spread: 'Discord', stack: 'Concord', towers: 'Belfry Pillars',
  buster: 'Stonefist', adds: 'Call to the Ropes', shatter: 'Cracked Bronze', toll12: 'The Twelfth Toll', enrage: 'Final Toll',
};

// ---------- generation ----------
function genInout(R) { return { kind: 'inout', out: R() < 0.5 }; }
function genSpread() { return { kind: 'spread' }; }
function genStack(R, n) { return { kind: 'stack', target: R.int(n) }; }
function genBuster(R, n, avoid = -1) { let k = R.int(n); if (n > 1 && k === avoid) k = (k + 1) % n; return { kind: 'buster', target: k }; }
function genTowers(R, n, constraint) {
  const count = Math.max(1, n);
  let base, spreadA, radius = 7.2;
  if (constraint?.safeDir) { const d = DIR4[constraint.safeDir]; base = Math.atan2(d.z, d.x); spreadA = Math.PI * 0.75; }
  else { base = R() * TAU; spreadA = TAU; }
  if (constraint?.inout === true) radius = 8.2;   // OUT: towers far
  if (constraint?.inout === false) radius = 3.4;  // IN: towers close
  const towers = [];
  for (let i = 0; i < count; i++) {
    const a = spreadA >= TAU - 0.01 ? base + (i * TAU) / count : base + (i - (count - 1) / 2) * (spreadA / Math.max(1, count - 1));
    towers.push({ x: Math.cos(a) * radius, z: Math.sin(a) * radius, owner: -1 });
  }
  return { kind: 'towers', towers };
}
function genAdds(R, n, seedT) {
  const count = n <= 2 ? 2 : 3;
  const base = R() * TAU;
  const adds = [];
  for (let i = 0; i < count; i++) {
    const a = base + (i * TAU) / count + R.range(-0.3, 0.3);
    adds.push({ id: `a${Math.round(seedT * 10)}_${i}`, x: Math.cos(a) * 10.3, z: Math.sin(a) * 10.3, hp: 35 + 12 * n, walk: 15, kind: seedT > 100 && i === 0 ? 'skeleton_warrior' : 'skeleton' });
  }
  return { kind: 'adds', adds };
}

export function buildSchedule(seed, n, diff = 'normal') {
  // The ORDER of attacks is fixed per difficulty, so a group learns the fight pull after pull
  // (like a raid timeline). Sides, targets and tower spots are random each pull.
  const O = rng(`bell-order|${n}|${diff}`);
  const R = rng(`bell|${seed}|${n}`);
  const twist = diff === 'savage';
  let cleaves = 0;
  const genCleave = () => { const c = { kind: 'cleave', dir: R.pick(['N', 'E', 'S', 'W']) }; cleaves++; if (twist && cleaves > 1 && R() < 0.45) c.rev = true; return c; };
  const groups = [];
  const push = (t, mechs, extra = {}) => groups.push({ t: q(t), mechs: mechs.map((m) => ({ ...m, t: q(t) })), ...extra });

  // Phase 1: one mechanic every 4 bars, always on a downbeat
  const p1 = [...O.shuffle(['cleave', 'inout', 'spread', 'stack', 'towers', 'buster']), ...O.shuffle(['cleave', 'stack', 'spread', 'inout'])];
  let t = 10, i = 0;
  while (t < PHASE2_AT - 6) {
    if (t === 50) { push(t, [genAdds(R, n, t)]); t += 8; continue; }
    const k = p1[i++ % p1.length];
    const m = k === 'cleave' ? genCleave() : k === 'inout' ? genInout(R) : k === 'spread' ? genSpread() : k === 'stack' ? genStack(R, n) : k === 'towers' ? genTowers(R, n) : genBuster(R, n);
    push(t, [m]);
    t += 8;
  }
  push(PHASE2_AT, [{ kind: 'shatter' }], { phase: 2 });

  // Phase 2: two at once, every 5 bars
  const combos = [['cleave', 'stack'], ['inout', 'spread'], ['cleave', 'towers'], ['inout', 'stack'], ['cleave', 'buster'],
    ['cleave', 'spread'], ['inout', 'towers'], ['towers', 'buster'], ['cleave', 'inout']];
  const seq = [...O.shuffle(combos), ...O.shuffle(combos)];
  t = PHASE2_AT + 8; i = 0;
  let addsDone = 0;
  let toll12 = false;
  while (t < ENRAGE_AT - 6) {
    // the climax: the Twelfth Toll (a mitigation check), then the cracked-open core takes +50%
    if (!toll12 && t > TOLL12_AT - 9) { toll12 = true; push(TOLL12_AT, [{ kind: 'toll12' }], { phase: 3 }); t = TOLL12_AT + 9; continue; }
    if ((addsDone === 0 && t > 128) || (addsDone === 1 && t > 182)) {
      addsDone++;
      push(t, [genAdds(R, n, t), genInout(R)]);
      t += 10;
      continue;
    }
    const [a, b] = seq[i++ % seq.length];
    const ms = [];
    const cons = {};
    const hasBuster = a === 'buster' || b === 'buster';
    let buster = null;
    if (hasBuster) buster = genBuster(R, n, -1);
    for (const k of [a, b]) {
      if (k === 'cleave') { const c = genCleave(); ms.push(c); cons.safeDir = OPPOSITE[c.dir]; }
      else if (k === 'inout') { const c = genInout(R); ms.push(c); cons.inout = c.out; }
      else if (k === 'spread') ms.push(genSpread());
      else if (k === 'stack') ms.push(genStack(R, n));
      else if (k === 'towers') { if (!(hasBuster && n <= 2)) ms.push(genTowers(R, hasBuster ? Math.max(1, n - 2) : n, cons)); }
      else if (k === 'buster') ms.push(buster);
    }
    push(t, ms);
    t += 10;
  }
  push(ENRAGE_AT, [{ kind: 'enrage' }]);
  groups.forEach((g, gi) => { g.idx = gi; g.mechs.forEach((m, mi) => { m.id = `${gi}.${mi}`; m.g = gi; }); });
  return groups;
}

// ---------- resolution ----------
// ctx: { members: [{cls}], pos: [{x,z}], alive: [bool], coverUntil: [t], t }
// returns dmg: number[] per member, reason: string[] per member
export function resolveMech(m, ctx) {
  const n = ctx.members.length;
  const dmg = new Array(n).fill(0);
  const why = new Array(n).fill('');
  const hit = (i, d, r) => { if (!ctx.alive[i] || d <= 0) return; dmg[i] += d; why[i] = why[i] ? `${why[i]} + ${r}` : r; };
  const P = ctx.pos;
  const radius = (i) => Math.hypot(P[i].x, P[i].z);
  switch (m.kind) {
    case 'cleave': {
      const d = DIR4[m.dir];
      // the omen is drawn to the centre line; standing on the line (or a hair over it) is safe
      for (let i = 0; i < n; i++) if (P[i].x * d.x + P[i].z * d.z > 0.25) hit(i, DMG.cleave, `${m.rev ? 'Backswing' : MECH_NAMES.cleave} (${d.name} side)`);
      break;
    }
    case 'inout':
      for (let i = 0; i < n; i++) {
        const r = radius(i);
        if (m.out ? r < 5.6 : r > 4.3) hit(i, DMG.inout, m.out ? 'Bronze Slam (too close)' : 'Edge Peal (too far out)');
      }
      break;
    case 'spread':
      for (let i = 0; i < n; i++) {
        if (!ctx.alive[i]) continue;
        let overlaps = 0;
        for (let j = 0; j < n; j++) if (j !== i && ctx.alive[j] && dist(P[i].x, P[i].z, P[j].x, P[j].z) < 3) overlaps++;
        hit(i, DMG.spreadBase + DMG.spreadOverlap * overlaps, overlaps ? `Discord (too close to ${overlaps})` : 'spread (clean)');
      }
      break;
    case 'stack': {
      const k = m.target;
      const tp = P[k];
      const inStack = [];
      for (let i = 0; i < n; i++) if (ctx.alive[i] && dist(P[i].x, P[i].z, tp.x, tp.z) < 2.8) inStack.push(i);
      if (!ctx.alive[k]) break;
      const share = DMG.stackTotal / Math.max(ctx.alive.filter(Boolean).length === 1 ? 2 : 1, inStack.length);
      for (const i of inStack) hit(i, share, inStack.length < 2 ? 'Concord taken alone' : `stack shared by ${inStack.length}`);
      break;
    }
    case 'towers': {
      let missed = 0;
      for (const w of m.towers) {
        const soak = [];
        for (let i = 0; i < n; i++) if (ctx.alive[i] && dist(P[i].x, P[i].z, w.x, w.z) < 1.7) soak.push(i);
        if (!soak.length) missed++;
        for (const i of soak) hit(i, DMG.towerSoak, 'soaked a tower');
      }
      if (missed) for (let i = 0; i < n; i++) hit(i, DMG.towerMiss * Math.min(2, missed), `Belfry Pillars (${missed} empty)`);
      break;
    }
    case 'buster': {
      const k = m.target;
      if (!ctx.alive[k]) break;
      const tp = P[k];
      const guard = ctx.members.findIndex((mm, i) => i !== k && mm.cls === 'guard' && ctx.alive[i] && (ctx.coverUntil[i] ?? -1) >= m.t && dist(P[i].x, P[i].z, tp.x, tp.z) < 10);   // Cover is a 10 m tether, so the target can still run out
      if (guard >= 0) hit(guard, DMG.busterCovered, 'covered the buster');
      else hit(k, m.tank ? DMG.busterTank : DMG.buster, 'Stonefist');
      for (let i = 0; i < n; i++) if (i !== k && i !== guard && dist(P[i].x, P[i].z, tp.x, tp.z) < 3) hit(i, 40, 'Stonefist splash');
      break;
    }
    case 'shatter':
      for (let i = 0; i < n; i++) hit(i, 25, MECH_NAMES.shatter);
      break;
    case 'toll12':
      for (let i = 0; i < n; i++) hit(i, DMG.toll12 * (n === 1 ? 0.7 : 1), MECH_NAMES.toll12);
      break;
    case 'enrage':
      for (let i = 0; i < n; i++) hit(i, 9999, MECH_NAMES.enrage);
      break;
    default: break;
  }
  return { dmg, why };
}

// Towers have no fixed owners: the Caller assigns them (closest player to each tower) when
// they make the call, and that assignment travels with the call.
export function assignTowers(m, P, alive, exclude = []) {
  const free = new Set(P.map((_, i) => i).filter((i) => alive[i] && !exclude.includes(i)));
  const owners = m.towers.map(() => -1);
  const pairs = [];
  m.towers.forEach((w, ti) => free.forEach((i) => pairs.push([dist(P[i].x, P[i].z, w.x, w.z), ti, i])));
  pairs.sort((a, b) => a[0] - b[0]);
  const usedT = new Set();
  for (const [, ti, i] of pairs) { if (usedT.has(ti) || !free.has(i)) continue; owners[ti] = i; usedT.add(ti); free.delete(i); }
  return owners;
}
export function withOwners(g, owners) {
  if (!owners) return g;
  return { ...g, mechs: g.mechs.map((m) => (m.kind === 'towers' ? { ...m, towers: m.towers.map((w, k) => ({ ...w, owner: owners[k] ?? w.owner })) } : m)) };
}

// ---------- adds ----------
export function addPosition(add, spawnT, t) {
  const k = Math.min(1, Math.max(0, (t - spawnT - 1.2) / add.walk));
  const r0 = Math.hypot(add.x, add.z), r1 = BOSS_R + 0.6;
  const s = (r0 - (r0 - r1) * k) / r0;
  return { x: add.x * s, z: add.z * s, k };
}

export const bossMaxHp = (members) => Math.round(members.reduce((s, m) => s + CLASSES[m.cls].dps, 0) * 260);

// Where a sensible player stands for a group of mechanics. Used by bots, and by the Caller card hints.
// A hit that comes from doing the mechanic right: no Vulnerability, no 'big hit', and the clean-play LB still counts.
export function correctHit(m, i, why, members, alive) {
  if (/clean|soaked|covered/.test(why)) return true;
  const nAlive = alive.filter(Boolean).length;
  if (m.kind === 'stack') { const k = +(why.match(/shared by (\d)/)?.[1] ?? 1); return k >= Math.min(3, nAlive); }
  if (m.kind === 'buster' && i === m.target && why === 'Stonefist') {
    // the Guard is meant to take phase-1 busters; with no other Guard up, the target has no way out
    const otherGuard = members.some((mm, j) => j !== i && mm.cls === 'guard' && alive[j]);
    return !!m.tank || !otherGuard;
  }
  return false;
}

export function solveSpot(group, i, members, P, myPos) {
  const n = members.length;
  let x = myPos.x, z = myPos.z;
  let want = null;
  const myA = Math.atan2(myPos.z, myPos.x);
  const cleave = group.mechs.find((m) => m.kind === 'cleave');
  const inout = group.mechs.find((m) => m.kind === 'inout');
  const safe = cleave ? DIR4[OPPOSITE[cleave.dir]] : null;
  const safeA = safe ? Math.atan2(safe.z, safe.x) : null;
  const ringR = inout ? (inout.out ? 7.6 : 3.1) : 6.5;
  // keep my side of the arena unless the safe half says otherwise
  const angDiff = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  // if I'm in the hit half, cross to the nearest edge of the safe half (a short run), not its far side
  const signed = (a, b) => ((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const homeA = safeA == null ? myA : angDiff(myA, safeA) < Math.PI * 0.38 ? myA : safeA + Math.sign(signed(myA, safeA) || 1) * Math.PI * 0.36;
  for (const m of group.mechs) {
    if (m.kind === 'stack') {
      if (i === m.target) want = { x: Math.cos(homeA) * ringR, z: Math.sin(homeA) * ringR };
      else want = { x: null, follow: m.target };
    } else if (m.kind === 'spread') {
      // even spacing that keeps everyone's current order around the bell
      const angOf = (k) => Math.atan2(P[k].z, P[k].x);
      const order = members.map((_, k) => k).sort((a, b) => (safeA != null ? signed(angOf(a), safeA) - signed(angOf(b), safeA) : angOf(a) - angOf(b)));
      const rank = order.indexOf(i);
      let a;
      if (safeA != null) { const slots = [-0.4, -0.2, 0.2, 0.4].slice(0, n).map((k) => k * Math.PI); if (n < 4) slots.splice(0, slots.length, ...Array.from({ length: n }, (_, k) => (n === 1 ? 0 : (k / (n - 1) - 0.5) * 0.8 * Math.PI))); a = safeA + slots[rank]; }
      else {
        let off = 0;
        for (let k = 0; k < n; k++) off += Math.atan2(Math.sin(Math.atan2(P[order[k]].z, P[order[k]].x) - (k * Math.PI * 2) / n), Math.cos(Math.atan2(P[order[k]].z, P[order[k]].x) - (k * Math.PI * 2) / n));
        a = off / n + (rank * Math.PI * 2) / n;
      }
      const r = inout ? ringR : safeA != null ? 6.2 : 8;
      want = { x: Math.cos(a) * r, z: Math.sin(a) * r };
    } else if (m.kind === 'towers') {
      const mine = m.towers.find((w) => w.owner === i);
      if (mine) want = { x: mine.x, z: mine.z };
    } else if (m.kind === 'buster') {
      if (i === m.target) {
        // with towers up, take the hit as far from every tower as the safe half allows
        const tw = group.mechs.find((mm) => mm.kind === 'towers');
        let a = homeA;
        if (tw) {
          let best = -1e9;
          for (let k = 0; k < 24; k++) {
            const aa = (k / 24) * Math.PI * 2, px = Math.cos(aa) * 9.5, pz = Math.sin(aa) * 9.5;
            if (cleave && px * DIR4[cleave.dir].x + pz * DIR4[cleave.dir].z > -1.2) continue;
            const d = Math.min(...tw.towers.map((w) => Math.hypot(w.x - px, w.z - pz))) - angDiff(aa, homeA) * 0.4;
            if (d > best) { best = d; a = aa; }
          }
        }
        want = { x: Math.cos(a) * 9.5, z: Math.sin(a) * 9.5, away: true };
      }
      else if (members[i].cls === 'guard') want = { x: null, follow: m.target, guard: true };
      else if (!want) want = { x: null, avoid: m.target };
    }
  }
  if (!want || want.avoid != null) {
    let a = homeA;
    if (want?.avoid != null) { const t = P[want.avoid]; const ta = Math.atan2(t.z, t.x); if (angDiff(a, ta) < 0.7) a = ta + (angDiff(a + 0.01, ta) < angDiff(a, ta) ? 0.9 : -0.9); }
    want = { x: Math.cos(a) * ringR, z: Math.sin(a) * ringR };
  }
  if (want.follow != null) { const t = P[want.follow]; x = t.x; z = t.z; if (want.guard) { x *= 0.9; z *= 0.9; } }
  else { x = want.x; z = want.z; }
  // enforce hard constraints
  if (cleave) { const d = DIR4[cleave.dir]; const dot = x * d.x + z * d.z; if (dot > -1.2) { x -= d.x * (dot + 1.8); z -= d.z * (dot + 1.8); } }
  if (inout) {
    const r = Math.hypot(x, z) || 0.001;
    const tr = inout.out ? Math.max(r, 6.6) : Math.min(r, 3.4);
    x *= tr / r; z *= tr / r;
  }
  const r = Math.hypot(x, z);
  if (r > ARENA_R - 0.4) { x *= (ARENA_R - 0.4) / r; z *= (ARENA_R - 0.4) / r; }
  if (r < BOSS_R + 0.6) { const s = (BOSS_R + 0.7) / (r || 0.01); x *= s; z *= s; }
  return { x, z };
}

// Direction to walk from p to goal without walking through the bell.
export function steer(p, goal) {
  const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz);
  if (d < 1e-3) return { x: 0, z: 0, d: 0 };
  let ux = dx / d, uz = dz / d;
  // closest approach of the straight segment to the bell centre
  const t = Math.max(0, Math.min(d, -(p.x * ux + p.z * uz)));
  const cx = p.x + ux * t, cz = p.z + uz * t;
  const clear = BOSS_R + 1.0;
  if (Math.hypot(cx, cz) < clear && Math.hypot(p.x, p.z) > BOSS_R + 0.3) {
    const r = Math.hypot(p.x, p.z) || 1;
    // tangent around the bell, turning the short way; a goal straight across always goes counter-clockwise
    const cross = p.x * goal.z - p.z * goal.x;
    const sgn = Math.abs(cross) < 0.5 ? 1 : Math.sign(cross);
    const tx = (-p.z / r) * sgn, tz = (p.x / r) * sgn;
    const out = Math.max(0, clear + 0.4 - r);     // push outward if hugging the bell
    ux = tx + (p.x / r) * out * 0.8; uz = tz + (p.z / r) * out * 0.8;
    const l = Math.hypot(ux, uz); ux /= l; uz /= l;
  }
  return { x: ux, z: uz, d };
}

// players who should not take a tower in this group (the buster target and the Guard covering it)
export function towerExclude(g, members) {
  const b = g.mechs.find((m) => m.kind === 'buster');
  if (!b) return [];
  const gd = members.findIndex((m, i) => m.cls === 'guard' && i !== b.target);
  return gd >= 0 ? [b.target, gd] : [b.target];
}
