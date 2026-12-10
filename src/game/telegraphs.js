// Floor telegraphs, in the style of FFXIV's "omens": a translucent orange area that glows
// toward a bright rim, fills from where the blow starts to where it ends as the cast runs,
// and flashes white just before the hit snapshots. Player-targeted attacks also put a head
// marker over the target (stack: golden converging arrows; tankbuster: red down-chevrons;
// spread: orange burst with outward arrows), so you can read what is coming at a glance.
//
// The Caller sees every mechanic `callerLead` seconds early, in full detail (names on towers,
// who is targeted). Everyone else sees the standard warning.
import * as THREE from 'three';
import { opts } from '../options.js';
import { ARENA_R, CLASSES } from '../config.js';
import { TEAM_LEAD } from '../sim/fight.js';
import { DIR4 } from '../util/math.js';
import { makeLabel } from './fx.js';
import { TEX } from './vfx.js';

const OMEN = 0xff7a1a, OMEN_RIM = 0xffd9a0, GOLD = 0xffc23a, GOLD_RIM = 0xfff0b0, TOWER = 0xfff4d6, BLUE = 0x3fa8ff, BLUE_RIM = 0xbfe6ff, RED = 0xff2a1a;
const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo; };
const mat = (color, opacity, additive = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2 });

const OMEN_VS = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const OMEN_FS = /* glsl */`
uniform vec3 uColor; uniform vec3 uRim;
uniform float uR, uInner, uHalf, uProg, uAlpha, uTime, uFlash, uInward, uPattern;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0 || r < uInner) discard;
  if (uHalf > 0.5 && p.x < 0.0) discard;
  // distance to the nearest edge, in metres
  float e = (1.0 - r) * uR;
  if (uInner > 0.0) e = min(e, (r - uInner) * uR);
  if (uHalf > 0.5) e = min(e, p.x * uR);
  float rim = smoothstep(0.17, 0.03, e);
  float glow = exp(-e * 0.85);
  // the fill runs from where the blow starts (centre, or the rim for a donut) to where it ends
  float f = uInward > 0.5 ? (1.0 - r) / (1.0 - uInner) : (r - uInner) / (1.0 - uInner);
  float filled = smoothstep(uProg + 0.015, uProg - 0.015, f);
  float front = smoothstep(0.045, 0.0, abs(f - uProg)) * step(0.01, uProg) * step(uProg, 0.995);
  float bands = 0.5 + 0.5 * sin(f * uR * 1.6 - uTime * 2.4);
  vec3 col = mix(uColor, uRim, clamp(rim + front * 0.7 + glow * 0.3, 0.0, 1.0));
  float a = 0.13 + 0.24 * glow + 0.13 * filled + 0.05 * bands * filled + rim * 0.8 + front * 0.4;
  // colour-blind omens: diagonal stripes mark every damage area, whatever its hue
  float stripe = step(0.5, fract((p.x + p.y) * uR * 0.35));
  a += uPattern * stripe * 0.2 * (1.0 - rim);
  a = a * uAlpha + uFlash * (0.3 + 0.45 * glow);
  col = mix(col, vec3(1.0, 0.96, 0.88), uFlash * 0.55);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;
const PLANE = flat(new THREE.PlaneGeometry(2, 2));
const PATTERN = { value: opts.patterns ? 1 : 0 };
export function setOmenPatterns(on) { PATTERN.value = on ? 1 : 0; }
function omen({ R, inner = 0, half = false, inward = false, color = OMEN, rim = OMEN_RIM }) {
  if (opts.patterns && color === RED) { color = 0xff3d7f; rim = 0xffffff; }
  const m = new THREE.ShaderMaterial({
    vertexShader: OMEN_VS, fragmentShader: OMEN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: {
      uPattern: PATTERN,
      uColor: { value: new THREE.Color(color) }, uRim: { value: new THREE.Color(rim) },
      uR: { value: R }, uInner: { value: inner / R }, uHalf: { value: half ? 1 : 0 }, uInward: { value: inward ? 1 : 0 },
      uProg: { value: 0 }, uAlpha: { value: 1 }, uTime: { value: 0 }, uFlash: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(PLANE, m);
  mesh.scale.setScalar(R);
  mesh.renderOrder = 2;
  return mesh;
}
// drive an omen: k = cast progress 0..1, dt = seconds since the hit (negative before)
function driveOmen(mesh, k, since, now) {
  const u = mesh.material.uniforms;
  u.uTime.value = now;
  u.uProg.value = Math.min(1, k * 1.04);
  // flash just before the snapshot, then fade out after the hit
  u.uFlash.value = since < 0 ? Math.max(0, 1 + since / 0.22) * 0.9 : Math.max(0, 1 - since / 0.18);
  u.uAlpha.value = since < 0 ? Math.min(1, k * 6) : Math.max(0, 1 - since / 0.4);
}

// ---- head markers: drawn once on a canvas each, then shown as sprites ----
const markerTex = {};
function markerTexture(kind) {
  if (markerTex[kind]) return markerTex[kind];
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.translate(S / 2, S / 2);
  const glow = (col, blur) => { g.shadowColor = col; g.shadowBlur = blur; };
  const tri = (x, y, a, w, h) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2); g.closePath(); g.fill(); g.stroke(); g.restore(); };
  g.lineJoin = 'round';
  if (kind === 'stack') {
    // a golden ring with four arrows pointing in: "gather here"
    glow('#ffb300', 22); g.strokeStyle = '#fff3c0'; g.lineWidth = 9;
    g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffc23a'; g.beginPath(); g.arc(0, 0, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffd04d'; g.strokeStyle = '#7a4a00'; g.lineWidth = 4;
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; tri(Math.cos(a) * 90, Math.sin(a) * 90, a + Math.PI / 2, 52, 40); }
  } else if (kind === 'buster') {
    // red rings with a downward chevron stack: "big hit on you, mitigate"
    glow('#ff2a1a', 26); g.strokeStyle = '#ff5a3a'; g.lineWidth = 8;
    g.beginPath(); g.arc(0, 0, 98, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 80, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ff3a22'; g.strokeStyle = '#ffe0d0'; g.lineWidth = 5;
    for (let i = 0; i < 3; i++) {
      const y = -42 + i * 34;
      g.beginPath(); g.moveTo(-48, y); g.lineTo(0, y + 30); g.lineTo(48, y); g.lineTo(48, y + 14); g.lineTo(0, y + 44); g.lineTo(-48, y + 14); g.closePath(); g.fill(); g.stroke();
    }
  } else if (kind === 'spread') {
    // an orange burst with three arrows pointing out: "get away from everyone"
    glow('#ff6a00', 24); g.fillStyle = '#ff8a2a'; g.strokeStyle = '#ffe0b0'; g.lineWidth = 5;
    g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 26 : 44; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffd9a0'; g.strokeStyle = '#8a2a00'; g.lineWidth = 4;
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i / 3) * Math.PI * 2; tri(Math.cos(a) * 86, Math.sin(a) * 86, a - Math.PI / 2, 50, 42); }
  } else if (kind === 'tower') {
    glow('#ffffff', 20); g.strokeStyle = '#fff4d6'; g.lineWidth = 8;
    g.strokeRect(-40, -60, 80, 120); g.beginPath(); g.moveTo(-40, -20); g.lineTo(40, -20); g.moveTo(-40, 20); g.lineTo(40, 20); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (markerTex[kind] = t);
}
function headMarker(kind, size = 1.5) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(kind), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  s.renderOrder = 12; s.userData.size = size; s.scale.setScalar(0.01);
  return s;
}
const backOut = (x) => { const c = 2.2; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
function driveMarker(s, age, since, now, y = 3.1) {
  const pop = backOut(Math.min(1, age / 0.28));
  const pulse = since > -1.2 && since < 0 ? 1 + 0.12 * Math.sin(now * 18) : 1;
  const fade = since < 0 ? 1 : Math.max(0, 1 - since / 0.2);
  s.scale.setScalar(Math.max(0.01, s.userData.size * pop * pulse * (since < 0 ? 1 : 1 + since * 2)));
  s.material.opacity = fade;
  s.position.y = y + Math.sin(now * 3) * 0.08;
}

export class Telegraphs {
  constructor(scene) {
    this.scene = scene;
    this.active = new Map(); // mech id -> { group, update(k, after, ctx), dispose }
    this.geo = {
      disc: flat(new THREE.CircleGeometry(1, 40)),
      ring: flat(new THREE.RingGeometry(0.9, 1, 48)),
      thin: flat(new THREE.RingGeometry(0.965, 1, 64)),
      pillar: new THREE.CylinderGeometry(1.7, 1.7, 2.2, 24, 1, true),
      chevron: flat(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.35, 0), new THREE.Vector2(0.35, 0), new THREE.Vector2(0, -0.45)]))),
      glyph: flat(new THREE.PlaneGeometry(2, 2)),
    };
  }

  clear() { for (const [id] of this.active) this._remove(id); }

  _remove(id) {
    const a = this.active.get(id);
    if (!a) return;
    this.scene.remove(a.group);
    a.group.traverse((o) => { if (o.userData.dispose) o.userData.dispose(); }); /* materials are not disposed: keeps the shader program cached (see Vfx._kill) */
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
        if (!a) { const dm = ctx.describe ? ctx.describe(g).mechs.find((x) => x.id === m.id) ?? m : m; a = this._build(dm, ctx); if (!a) continue; a.frozen = !!ctx.towerOwners?.has(g.idx); a.born = ctx.t; this.active.set(m.id, a); this.scene.add(a.group); }
        const k = Math.min(1, (ctx.t - (m.t - lead)) / lead);
        a.update(k, ctx.t >= m.t, ctx, ctx.t - m.t, ctx.t - a.born);
      }
    }
    for (const id of [...this.active.keys()]) if (!seen.has(id)) this._remove(id);
  }

  _glyph(size, color) {
    if (!TEX.magic_01) return null;
    const m = new THREE.MeshBasicMaterial({ map: TEX.magic_01, color, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 });
    const g = new THREE.Mesh(this.geo.glyph, m); g.scale.setScalar(size); g.renderOrder = 3;
    return g;
  }

  _build(m, ctx) {
    const G = new THREE.Group();
    const caller = ctx.isCaller;
    const name = (i) => ctx.members[i]?.name ?? `P${i + 1}`;
    const color = (i) => new THREE.Color(CLASSES[ctx.members[i]?.cls]?.color ?? '#ffffff');
    const now = () => performance.now() / 1000;
    switch (m.kind) {
      case 'cleave': {
        // Savage "reversed peal": the Caller sees a BLUE half, and the OTHER half is the one hit.
        // In the last 0.6 s the blue half flips over to the true side and turns orange.
        const shownDir = m.rev && caller ? { N: 'S', S: 'N', E: 'W', W: 'E' }[m.dir] : m.dir;
        const d = DIR4[shownDir];
        G.rotation.y = Math.atan2(-d.z, d.x);
        const o = omen({ R: ARENA_R + 0.6, half: true, ...(m.rev && caller ? { color: BLUE, rim: BLUE_RIM } : {}) });
        G.add(o); G.position.y = 0.04;
        let flipped = false;
        return { group: G, update: (k, after, c, since) => {
          if (m.rev && caller && !flipped && c.t >= m.t - 0.6) { flipped = true; G.rotation.y += Math.PI; o.material.uniforms.uColor.value.setHex(OMEN); o.material.uniforms.uRim.value.setHex(OMEN_RIM); }
          driveOmen(o, k, since, now());
        } };
      }
      case 'inout': {
        // out: the area around the bell; in: everything but a safe circle under it (fills inward)
        const o = m.out ? omen({ R: 5.6 }) : omen({ R: ARENA_R + 0.6, inner: 4.3, inward: true });
        G.add(o); G.position.y = 0.045;
        return { group: G, update: (k, after, c, since) => driveOmen(o, k, since, now()) };
      }
      case 'spread': {
        const parts = ctx.members.map((_, i) => {
          const s = new THREE.Group();
          const o = omen({ R: 3 });
          const mk = headMarker('spread', 1.7);
          s.add(o); G.add(s, mk);
          return { s, o, mk, i };
        });
        G.position.y = 0.05;
        return { group: G, update: (k, after, c, since, age) => {
          for (const p of parts) {
            const P = c.pos(p.i); p.s.position.set(P.x, 0, P.z); p.mk.position.x = P.x; p.mk.position.z = P.z;
            p.s.visible = p.mk.visible = c.alive[p.i];
            driveOmen(p.o, k, since, now()); driveMarker(p.mk, age, since, now(), 3.7);
          }
        } };
      }
      case 'stack': {
        const s = new THREE.Group();
        const o = omen({ R: 2.8, color: GOLD, rim: GOLD_RIM, inward: true });
        s.add(o);
        const chev = [];
        for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(this.geo.chevron, mat(GOLD_RIM, 0.95, true)); c.renderOrder = 3; s.add(c); chev.push(c); }
        const mk = headMarker('stack', 2);
        G.add(s, mk);
        if (caller) { const l = makeLabel(`ALL ON ${name(m.target)}`, { color: '#2e1a33', bg: '#ffd04d', scale: 0.9 }); l.position.set(0, 5.3, 0); s.add(l); }
        G.position.y = 0.05;
        return { group: G, update: (k, after, c, since, age) => {
          const P = c.pos(m.target); s.position.set(P.x, 0, P.z); mk.position.x = P.x; mk.position.z = P.z;
          s.visible = mk.visible = c.alive[m.target];
          const ph = (performance.now() / 600) % 1;
          chev.forEach((cv, i) => { const a = (i / 4) * Math.PI * 2 + performance.now() / 900; const r = 2.6 - ph * 1.2; cv.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r); cv.rotation.y = -a + Math.PI / 2; cv.material.opacity = (1 - ph) * (since < 0 ? 1 : 0); });
          driveOmen(o, k, since, now()); driveMarker(mk, age, since, now(), 3.9);
        } };
      }
      case 'towers': {
        const items = m.towers.map((w) => {
          const t = new THREE.Group(); t.position.set(w.x, 0, w.z);
          const mine = ctx.showMine && w.owner === ctx.me && ctx.towerOwners;
          const c = mine ? color(w.owner) : new THREE.Color(TOWER);
          const pillar = new THREE.Mesh(this.geo.pillar, mat(c, 0.22, true)); pillar.position.y = 1.1;
          const o = omen({ R: 1.7, color: c.getHex(), rim: 0xffffff, inward: true });
          o.position.y = 0.05;
          const glyph = this._glyph(2.1, c.getHex()); if (glyph) { glyph.position.y = 0.07; t.add(glyph); }
          t.add(pillar, o);
          if (mine) { const l = makeLabel('YOUR TOWER', { color: '#1e0f22', bg: '#ffd04d', scale: 0.95 }); l.position.set(0, 2.9, 0); t.add(l); }
          G.add(t);
          return { pillar, o, glyph };
        });
        return { group: G, update: (k, after, c, since) => {
          for (const it of items) {
            const h = Math.max(0.05, k);
            it.pillar.scale.set(1, h, 1); it.pillar.position.y = 1.1 * h;
            it.pillar.material.opacity = since < 0 ? 0.14 + 0.16 * k : Math.max(0, 0.6 * (1 - since / 0.3));
            driveOmen(it.o, k, since, now());
            if (it.glyph) { it.glyph.rotation.y += 0.02; it.glyph.material.opacity = (since < 0 ? 0.35 + 0.5 * k : Math.max(0, 1 - since / 0.3)); }
          }
        } };
      }
      case 'buster': {
        const s = new THREE.Group();
        const o = omen({ R: 3, color: RED, rim: 0xffb0a0 });
        const ring = new THREE.Mesh(this.geo.ring, mat(RED, 0.95, true)); ring.scale.setScalar(1.25); ring.renderOrder = 3;
        s.add(o, ring);
        const mk = headMarker('buster', 2);
        if (caller) { const l = makeLabel(m.tank ? `TANKBUSTER · ${name(m.target)}` : `${name(m.target)} RUN OUT`, { color: '#fff', bg: '#ff5a1f', scale: 0.9 }); l.position.set(0, 5.3, 0); s.add(l); }
        G.add(s, mk); G.position.y = 0.05;
        return { group: G, update: (k, after, c, since, age) => {
          const P = c.pos(m.target); s.position.set(P.x, 0, P.z); mk.position.x = P.x; mk.position.z = P.z;
          s.visible = mk.visible = c.alive[m.target];
          ring.scale.setScalar(1.25 + (1 - k) * 1.5); ring.material.opacity = since < 0 ? 0.9 : 0;
          driveOmen(o, k, since, now()); driveMarker(mk, age, since, now(), 3.9);
        } };
      }
      case 'adds': {
        const items = m.adds.map((ad) => {
          const sg = new THREE.Group(); sg.position.set(ad.x, 0.05, ad.z);
          const ring = new THREE.Mesh(this.geo.ring, mat(0xb07dff, 0.9, true)); ring.scale.setScalar(1.1);
          const disc = new THREE.Mesh(this.geo.disc, mat(0x7a3dff, 0.25)); disc.scale.setScalar(1.1);
          sg.add(ring, disc); G.add(sg);
          return sg;
        });
        return { group: G, update: () => { for (const sg of items) sg.rotation.y += 0.06; } };
      }
      case 'shatter':
      case 'toll12':
      case 'enrage': {
        // raidwide: the whole floor glows red and throbs
        const o = omen({ R: ARENA_R + 0.6, color: RED, rim: 0xff9a6a });
        G.add(o); G.position.y = 0.04;
        return { group: G, update: (k, after, c, since) => { driveOmen(o, k, since, now()); o.material.uniforms.uAlpha.value *= 0.85 + 0.15 * Math.sin(performance.now() / 160); } };
      }
      default: return null;
    }
  }
}
