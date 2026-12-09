// Floor telegraphs. The Caller sees every mechanic `callerLead` seconds early, in full detail
// (names on towers, who is targeted). Everyone else sees a short, late warning only.
import * as THREE from 'three';
import { ARENA_R, CLASSES } from '../config.js';
import { TEAM_LEAD } from '../sim/fight.js';
import { DIR4, compass } from '../util/math.js';
import { makeLabel } from './fx.js';

const DANGER = 0xff3b2f, GOLD = 0xffd04d, SPREAD = 0xff3b2f, TOWER = 0xfff4d6, BLUE = 0x4dc3ff;
const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo; };
const mat = (color, opacity, additive = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2 });

export class Telegraphs {
  constructor(scene) {
    this.scene = scene;
    this.active = new Map(); // mech id -> { group, update(k, after, ctx), dispose }
    this.geo = {
      half: flat(new THREE.CircleGeometry(ARENA_R + 0.6, 48, -Math.PI / 2, Math.PI)),
      halfEdge: flat(new THREE.RingGeometry(ARENA_R + 0.35, ARENA_R + 0.6, 48, 1, -Math.PI / 2, Math.PI)),
      disc: flat(new THREE.CircleGeometry(1, 40)),
      ring: flat(new THREE.RingGeometry(0.9, 1, 48)),
      thin: flat(new THREE.RingGeometry(0.965, 1, 64)),
      donut: flat(new THREE.RingGeometry(4.3, ARENA_R + 0.6, 64)),
      pillar: new THREE.CylinderGeometry(1.7, 1.7, 2.2, 24, 1, true),
      chevron: flat(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.35, 0), new THREE.Vector2(0.35, 0), new THREE.Vector2(0, -0.45)]))),
      cross: flat(new THREE.PlaneGeometry(0.16, 2.2)),
    };
  }

  clear() { for (const [id] of this.active) this._remove(id); }

  _remove(id) {
    const a = this.active.get(id);
    if (!a) return;
    this.scene.remove(a.group);
    a.group.traverse((o) => { if (o.material) o.material.dispose(); if (o.userData.dispose) o.userData.dispose(); });
    this.active.delete(id);
  }

  // ctx: { t, groups, isCaller, callerLead, members, pos(i)->{x,z}, alive[], myIndex }
  update(ctx) {
    const seen = new Set();
    for (const g of ctx.groups) {
      if (g.t + 0.5 < ctx.t || g.t - 5 > ctx.t) continue;
      for (const m of g.mechs) {
        const teamLead = TEAM_LEAD[m.kind] * (ctx.leadScale ?? 1);
        const lead = ctx.isCaller ? Math.max(ctx.callerLead, teamLead) : teamLead;
        if (ctx.t < m.t - lead || ctx.t > m.t + 0.45) continue;
        seen.add(m.id);
        let a = this.active.get(m.id);
        // rebuild towers once the call freezes their owners (team members then see their own tower)
        if (a && m.kind === 'towers' && !a.frozen && ctx.towerOwners?.has(g.idx)) { this._remove(m.id); a = null; }
        if (!a) { const dm = ctx.describe ? ctx.describe(g).mechs.find((x) => x.id === m.id) ?? m : m; a = this._build(dm, ctx); if (!a) continue; a.frozen = !!ctx.towerOwners?.has(g.idx); this.active.set(m.id, a); this.scene.add(a.group); }
        const k = Math.min(1, (ctx.t - (m.t - lead)) / lead);
        a.update(k, ctx.t >= m.t, ctx);
      }
    }
    for (const id of [...this.active.keys()]) if (!seen.has(id)) this._remove(id);
  }

  _build(m, ctx) {
    const G = new THREE.Group();
    const caller = ctx.isCaller;
    const name = (i) => ctx.members[i]?.name ?? `P${i + 1}`;
    const color = (i) => new THREE.Color(CLASSES[ctx.members[i]?.cls]?.color ?? '#ffffff');
    switch (m.kind) {
      case 'cleave': {
        // Savage "reversed peal": the Caller sees a BLUE half, and the OTHER half is the one hit.
        // The team's late flash is always the true red half.
        const lateTeam = !caller;
        const shownDir = m.rev && caller ? { N: 'S', S: 'N', E: 'W', W: 'E' }[m.dir] : m.dir;
        const col = m.rev && caller ? BLUE : DANGER;
        const d = DIR4[shownDir];
        G.rotation.y = Math.atan2(-d.z, d.x);
        const base = new THREE.Mesh(this.geo.half, mat(col, 0.16));
        const fill = new THREE.Mesh(this.geo.half, mat(col, 0.3));
        const edge = new THREE.Mesh(this.geo.halfEdge, mat(col, 0.9, true));
        G.add(base, fill, edge);
        G.position.y = 0.04;
        let flipped = false;
        return { group: G, update: (k, after, c) => {
          // in the last 0.6 s the Caller's blue half flips to the real red side too
          if (m.rev && caller && !flipped && c.t >= m.t - 0.6) { flipped = true; G.rotation.y += Math.PI; [base, fill, edge].forEach((x) => x.material.color.setHex(DANGER)); }
          fill.scale.setScalar(Math.max(0.01, k)); base.material.opacity = after ? 0.6 : 0.14 + 0.12 * k + (lateTeam ? 0.08 : 0);
          edge.material.opacity = m.t - c.t < 0.18 && !after ? 1 : 0.5 + 0.5 * Math.sin(performance.now() / 70);
        } };
      }
      case 'inout': {
        if (m.out) {
          const base = new THREE.Mesh(this.geo.disc, mat(DANGER, 0.18)); base.scale.setScalar(5.6);
          const fill = new THREE.Mesh(this.geo.disc, mat(DANGER, 0.3));
          const edge = new THREE.Mesh(this.geo.thin, mat(DANGER, 0.95, true)); edge.scale.setScalar(5.6);
          G.add(base, fill, edge); G.position.y = 0.045;
          return { group: G, update: (k, after) => { fill.scale.setScalar(Math.max(0.01, 5.6 * k)); base.material.opacity = after ? 0.6 : 0.18; } };
        }
        const base = new THREE.Mesh(this.geo.donut, mat(DANGER, 0.16));
        const wave = new THREE.Mesh(this.geo.thin, mat(DANGER, 0.95, true));
        const edge = new THREE.Mesh(this.geo.thin, mat(DANGER, 0.9, true)); edge.scale.setScalar(4.3);
        G.add(base, wave, edge); G.position.y = 0.045;
        return { group: G, update: (k, after) => { wave.scale.setScalar(ARENA_R + 0.5 - (ARENA_R + 0.5 - 4.3) * k); base.material.opacity = after ? 0.55 : 0.14 + 0.14 * k; } };
      }
      case 'spread': {
        const parts = [];
        ctx.members.forEach((_, i) => {
          const s = new THREE.Group();
          const disc = new THREE.Mesh(this.geo.disc, mat(SPREAD, 0.16)); disc.scale.setScalar(3);
          const ring = new THREE.Mesh(this.geo.ring, mat(SPREAD, 0.9, true)); ring.scale.setScalar(3);
          s.add(disc, ring); G.add(s); parts.push({ s, disc, i });
        });
        G.position.y = 0.05;
        return { group: G, update: (k, after, c) => {
          for (const p of parts) {
            const P = c.pos(p.i); p.s.position.set(P.x, 0, P.z); p.s.visible = c.alive[p.i];
            p.disc.material.opacity = after ? 0.5 : 0.1 + 0.2 * k; p.s.rotation.y += 0.03;
          }
        } };
      }
      case 'stack': {
        const s = new THREE.Group();
        const ring = new THREE.Mesh(this.geo.ring, mat(GOLD, 0.95, true)); ring.scale.setScalar(2.8);
        const disc = new THREE.Mesh(this.geo.disc, mat(GOLD, 0.14)); disc.scale.setScalar(2.8);
        s.add(ring, disc);
        const chev = [];
        for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(this.geo.chevron, mat(GOLD, 0.95, true)); s.add(c); chev.push(c); }
        G.add(s);
        if (caller) { const l = makeLabel(`ALL ON ${name(m.target)}`, { color: '#2e1a33', bg: '#ffd04d', scale: 0.9 }); l.position.set(0, 3.6, 0); s.add(l); }
        G.position.y = 0.05;
        return { group: G, update: (k, after, c) => {
          const P = c.pos(m.target); s.position.set(P.x, 0, P.z);
          s.visible = c.alive[m.target];
          const ph = (performance.now() / 600) % 1;
          chev.forEach((cv, i) => { const a = (i / 4) * Math.PI * 2 + performance.now() / 900; const r = 2.6 - ph * 1.2; cv.position.set(Math.cos(a) * r, 0.01, Math.sin(a) * r); cv.rotation.y = -a + Math.PI / 2; });
          disc.material.opacity = after ? 0.55 : 0.12 + 0.18 * k;
        } };
      }
      case 'towers': {
        const items = m.towers.map((w) => {
          const t = new THREE.Group(); t.position.set(w.x, 0, w.z);
          const mine = !caller && w.owner === ctx.me && ctx.towerOwners;
          const c = (caller && w.owner >= 0) || mine ? color(w.owner) : new THREE.Color(TOWER);
          const pillar = new THREE.Mesh(this.geo.pillar, mat(c, 0.22, true)); pillar.position.y = 1.1;
          const base = new THREE.Mesh(this.geo.disc, mat(c, 0.28)); base.scale.setScalar(1.7); base.position.y = 0.05;
          const ring = new THREE.Mesh(this.geo.ring, mat(c, 0.95, true)); ring.scale.setScalar(1.7); ring.position.y = 0.06;
          t.add(pillar, base, ring);
          if (caller && w.owner >= 0) { const l = makeLabel(name(w.owner), { color: '#1e0f22', bg: '#' + c.getHexString(), scale: 0.85 }); l.position.set(0, 2.9, 0); t.add(l); }
          else if (mine) { const l = makeLabel('YOUR TOWER', { color: '#1e0f22', bg: '#ffd04d', scale: 0.95 }); l.position.set(0, 2.9, 0); t.add(l); }
          G.add(t);
          return { pillar, base };
        });
        return { group: G, update: (k, after) => { for (const it of items) { it.pillar.scale.set(1, Math.max(0.05, k), 1); it.pillar.position.y = 1.1 * Math.max(0.05, k); it.pillar.material.opacity = after ? 0.6 : 0.16 + 0.15 * k; } } };
      }
      case 'buster': {
        const s = new THREE.Group();
        const ring = new THREE.Mesh(this.geo.ring, mat(DANGER, 0.95, true)); ring.scale.setScalar(1.25);
        const splash = new THREE.Mesh(this.geo.disc, mat(DANGER, 0.12)); splash.scale.setScalar(3);
        const splashEdge = new THREE.Mesh(this.geo.thin, mat(DANGER, 0.55, true)); splashEdge.scale.setScalar(3);
        const c1 = new THREE.Mesh(this.geo.cross, mat(DANGER, 0.9, true)); const c2 = c1.clone(); c2.material = c1.material.clone(); c2.rotation.y = Math.PI / 2;
        s.add(ring, splash, splashEdge, c1, c2);
        if (caller) { const l = makeLabel(`${name(m.target)} RUN OUT`, { color: '#fff', bg: '#ff5a1f', scale: 0.9 }); l.position.set(0, 3.6, 0); s.add(l); }
        G.add(s); G.position.y = 0.05;
        return { group: G, update: (k, after, c) => { const P = c.pos(m.target); s.position.set(P.x, 0, P.z); s.visible = c.alive[m.target]; s.rotation.y += 0.05; ring.scale.setScalar(1.25 + (1 - k) * 1.5); splash.material.opacity = after ? 0.5 : 0.08 + 0.12 * k; } };
      }
      case 'adds': {
        const items = m.adds.map((ad) => {
          const sg = new THREE.Group(); sg.position.set(ad.x, 0.05, ad.z);
          const ring = new THREE.Mesh(this.geo.ring, mat(0xb07dff, 0.9, true)); ring.scale.setScalar(1.1);
          const disc = new THREE.Mesh(this.geo.disc, mat(0x7a3dff, 0.25)); disc.scale.setScalar(1.1);
          sg.add(ring, disc); G.add(sg);
          return sg;
        });
        return { group: G, update: (k) => { for (const sg of items) sg.rotation.y += 0.06; } };
      }
      case 'shatter':
      case 'enrage': {
        const disc = new THREE.Mesh(this.geo.disc, mat(DANGER, 0.1)); disc.scale.setScalar(ARENA_R + 0.6);
        G.add(disc); G.position.y = 0.04;
        return { group: G, update: (k, after) => { disc.material.opacity = after ? 0.5 : 0.05 + 0.2 * k * (0.6 + 0.4 * Math.sin(performance.now() / 90)); } };
      }
      default: return null;
    }
  }
}
