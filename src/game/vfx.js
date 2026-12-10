// Textured effects: GPU point particles, weapon/fist ribbon trails, ground decals, light beams,
// flashes, rock debris, homing projectiles and pooled flash lights. Textures are the Kenney
// Particle Pack (CC0), shipped as grayscale masks in public/tex/vfx.js and tinted here.
// Everything runs on "effect time", so the game's hit-stop (freeze) slows it too.
import * as THREE from 'three';

export const TEX = {};
let texReady = null;
export function loadVfx() {
  if (texReady) return texReady;
  texReady = (async () => {
    try {
      const mod = await import(/* @vite-ignore */ new URL('./tex/vfx.js', document.baseURI).href);
      await Promise.all(Object.entries(mod.default).map(([k, b64]) => new Promise((res) => {
        const img = new Image();
        img.onload = () => { const t = new THREE.Texture(img); t.needsUpdate = true; t.colorSpace = THREE.NoColorSpace; TEX[k] = t; res(); };
        img.onerror = res;
        img.src = 'data:image/png;base64,' + b64;
      })));
    } catch (e) { console.warn('vfx textures failed', String(e)); }
    // procedural extras: soft dot fallback and floor cracks
    TEX.dot ||= softDot();
    TEX.cracks = crackTexture(1); TEX.cracks2 = crackTexture(2);
    TEX.gradUp = gradTexture('up'); TEX.bar = gradTexture('bar');
    window.__vfxLoaded = Object.keys(TEX).length;
  })();
  return texReady;
}
function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
// gradients: 'up' bright at the bottom fading upward (light walls), 'bar' bright along the middle (blades)
function gradTexture(kind) {
  const c = document.createElement('canvas'); c.width = 8; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  if (kind === 'up') { gr.addColorStop(0, '#000'); gr.addColorStop(0.7, '#555'); gr.addColorStop(1, '#fff'); }
  else { gr.addColorStop(0, '#000'); gr.addColorStop(0.45, '#fff'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(1, '#000'); }
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
// jagged radial cracks, white on black (used as a mask)
function crackTexture(seed) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  let s = seed * 9301 + 49297; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  const branch = (x, y, a, len, w, depth) => {
    g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
    const steps = 6 + Math.floor(R() * 4);
    for (let i = 0; i < steps; i++) { a += (R() - 0.5) * 0.9; x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps; g.lineTo(x, y); if (depth < 2 && R() < 0.25) { g.stroke(); branch(x, y, a + (R() < 0.5 ? 0.8 : -0.8), len * 0.45, w * 0.6, depth + 1); g.beginPath(); g.moveTo(x, y); g.lineWidth = w; } }
    g.stroke();
  };
  const n = 9 + seed * 2;
  for (let k = 0; k < n; k++) branch(S / 2, S / 2, (k / n) * Math.PI * 2 + R() * 0.4, S * (0.3 + R() * 0.17), 7 - R() * 3, 0);
  // central crater
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.12); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
const tex = (name) => TEX[name] || TEX.dot || null;

// ---------- point particles ----------
const PVERT = `
attribute float size; attribute vec4 pcolor; attribute float rot;
varying vec4 vColor; varying float vRot;
uniform float scale;
void main(){ vColor = pcolor; vRot = rot; vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(size * scale / max(0.5, -mv.z), 900.0); gl_Position = projectionMatrix * mv; }`;
const PFRAG = `
uniform sampler2D map; varying vec4 vColor; varying float vRot;
void main(){ vec2 c = gl_PointCoord - 0.5; float s = sin(vRot), co = cos(vRot);
  c = vec2(co * c.x - s * c.y, s * c.x + co * c.y) + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) discard;
  float m = texture2D(map, c).r; float a = vColor.a * m; if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, a); }`;

class Pool {
  constructor(scene, texName, blend, cap = 700) {
    this.cap = cap; this.n = 0; this.texName = texName;
    this.p = []; // particle objects
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap); this.rot = new Float32Array(cap);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('rot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex(texName) }, scale: { value: 800 } }, vertexShader: PVERT, fragmentShader: PFRAG,
      transparent: true, depthWrite: false, blending: blend === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = blend === 'normal' ? 4 : 6;
    scene.add(this.points);
  }
  add(o) { if (this.p.length >= this.cap) this.p.shift(); this.p.push(o); }
  update(dt, scale) {
    if (!this.mat.uniforms.map.value || this.mat.uniforms.map.value === TEX.dot) this.mat.uniforms.map.value = tex(this.texName);
    this.mat.uniforms.scale.value = scale;
    const P = this.p; let w = 0;
    for (let i = 0; i < P.length; i++) {
      const o = P[i];
      o.t += dt;
      if (o.t >= o.life) continue;
      const k = o.t / o.life;
      o.vy -= o.g * dt;
      const dr = Math.exp(-o.drag * dt); o.vx *= dr; o.vy *= dr; o.vz *= dr;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (o.floor && o.y < 0.05) { o.y = 0.05; o.vy *= -0.3; o.vx *= 0.7; o.vz *= 0.7; }
      o.r += o.spin * dt;
      P[w++] = o;
      const j = w - 1;
      this.pos[j * 3] = o.x; this.pos[j * 3 + 1] = o.y; this.pos[j * 3 + 2] = o.z;
      const fadeIn = o.fin ? Math.min(1, k / o.fin) : 1;
      const a = o.a * fadeIn * (k < o.hold ? 1 : 1 - (k - o.hold) / (1 - o.hold));
      const ck = Math.min(1, k * o.cs);
      this.col[j * 4] = o.c0.r + (o.c1.r - o.c0.r) * ck; this.col[j * 4 + 1] = o.c0.g + (o.c1.g - o.c0.g) * ck; this.col[j * 4 + 2] = o.c0.b + (o.c1.b - o.c0.b) * ck;
      this.col[j * 4 + 3] = Math.max(0, a);
      this.size[j] = o.s0 + (o.s1 - o.s0) * (o.ease ? 1 - (1 - k) * (1 - k) : k);
      this.rot[j] = o.r;
    }
    P.length = w;
    const g = this.points.geometry;
    g.setDrawRange(0, w);
    if (w) for (const k of ['position', 'pcolor', 'size', 'rot']) g.attributes[k].needsUpdate = true;
  }
  clear() { this.p.length = 0; this.points.geometry.setDrawRange(0, 0); }
}

const C = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (v) => (Array.isArray(v) ? rnd(v[0], v[1]) : v);

// ---------- ribbon trail (sword arcs, fist sweeps) ----------
export class Trail {
  constructor(vfx, { color = 0xffffff, len = 14, width = 1, life = 0.22, tex: tname = 'trace_01' } = {}) {
    this.vfx = vfx; this.len = len; this.life = life;
    this.samples = []; // {a: Vector3, b: Vector3, t}
    this.on = false; this.fade = 0;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(len * 2 * 3); this.uv = new Float32Array(len * 2 * 2); this.al = new Float32Array(len * 2);
    const idx = [];
    for (let i = 0; i < len - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: C(color) }, inten: { value: 1 } },
      vertexShader: 'attribute float alpha; varying float vA; varying vec2 vUv; void main(){ vA = alpha; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; uniform float inten; varying float vA; varying vec2 vUv; void main(){ float edge = smoothstep(0.0, 0.35, vUv.y) * (0.35 + 0.65 * vUv.y); float core = pow(vUv.y, 6.0); vec3 c = mix(color, vec3(1.0), core * 0.8); gl_FragColor = vec4(c * inten, vA * edge); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
    vfx.scene.add(this.mesh);
  }
  setColor(c) { this.mat.uniforms.color.value.set(c); }
  start(dur = 0.4) { this.on = true; this.until = this.vfx.time + dur; this.samples.length = 0; }
  // a = base (hand), b = tip, world space
  push(a, b) {
    if (!this.on && !this.samples.length) return;
    if (this.on && this.vfx.time > this.until) this.on = false;
    if (this.on) { this.samples.unshift({ a: a.clone(), b: b.clone(), t: this.vfx.time }); if (this.samples.length > this.len) this.samples.pop(); }
  }
  update() {
    const now = this.vfx.time; const S = this.samples;
    while (S.length && now - S[S.length - 1].t > this.life) S.pop();
    const n = S.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    for (let i = 0; i < this.len; i++) {
      const s = S[Math.min(i, n - 1)];
      const k = 1 - Math.min(1, (now - s.t) / this.life);
      const f = i < n ? k * (1 - i / Math.max(1, n - 1)) : 0;
      this.pos.set([s.a.x, s.a.y, s.a.z], i * 6); this.pos.set([s.b.x, s.b.y, s.b.z], i * 6 + 3);
      this.uv.set([i / (this.len - 1), 0, i / (this.len - 1), 1], i * 4);
      this.al[i * 2] = f; this.al[i * 2 + 1] = f;
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.uv.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
  }
  dispose() { this.vfx.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ---------- the effect manager ----------
export class Vfx {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.time = 0;
    this.pools = new Map();
    this.items = [];   // timed meshes { obj, t, dur, update(k, dt) }
    this.timers = [];  // { at, fn }
    this.trails = new Set();
    this.plane = new THREE.PlaneGeometry(1, 1);
    this.floorPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.rock = new THREE.DodecahedronGeometry(0.22, 0);
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x6d6178, roughness: 1, flatShading: true });
    this.bronzeMat = new THREE.MeshStandardMaterial({ color: 0xc18a2c, metalness: 0.8, roughness: 0.35, flatShading: true, emissive: 0x3a1a04 });
    // three flash lights, always in the scene (changing the light count would recompile every material)
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 12, 1.8); l.position.set(0, -50, 0); scene.add(l); return { l, t: 1, dur: 1, i0: 0 }; });
    this.li = 0;
  }

  pool(texName, blend = 'add') {
    const key = texName + '|' + blend;
    let p = this.pools.get(key);
    if (!p) { p = new Pool(this.scene, texName, blend); this.pools.set(key, p); }
    return p;
  }
  after(delay, fn) { this.timers.push({ at: this.time + delay, fn }); }

  // ----- particles -----
  // o: { tex, blend, n, pos, radius, shape: sphere|ring|disc|up, speed, up, dir(Vector3), spread, life, size [s0,s1], color, color2,
  //      alpha, gravity, drag, spin, floor, hold, fin }
  burst(o) {
    const pool = this.pool(o.tex || 'dot', o.blend);
    const n = Math.round(o.n ?? 12) * (this.world.quality === 0 ? 0.5 : 1);
    const c0 = C(o.color ?? 0xffffff), c1 = C(o.color2 ?? o.color ?? 0xffffff);
    const P = o.pos;
    for (let i = 0; i < n; i++) {
      let dx, dy, dz;
      const a = Math.random() * Math.PI * 2;
      if (o.shape === 'ring' || o.shape === 'disc') { dx = Math.cos(a); dz = Math.sin(a); dy = 0; }
      else if (o.dir) {
        const sp = o.spread ?? 0.4;
        dx = o.dir.x + (Math.random() - 0.5) * 2 * sp; dy = o.dir.y + (Math.random() - 0.5) * 2 * sp; dz = o.dir.z + (Math.random() - 0.5) * 2 * sp;
        const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      } else { const u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u); dx = Math.cos(a) * r; dy = u; dz = Math.sin(a) * r; }
      const rad = o.radius ? (o.shape === 'disc' ? Math.sqrt(Math.random()) : 1) * pick(o.radius) : 0;
      const sp = pick(o.speed ?? 2);
      const life = pick(o.life ?? 0.6);
      const s0 = pick(o.size?.[0] ?? o.size ?? 0.5), s1 = o.size?.[1] != null ? pick(o.size[1]) * (s0 / pick(o.size[0])) : s0;
      pool.add({
        x: P.x + dx * rad, y: (P.y ?? 0) + (o.shape === 'ring' || o.shape === 'disc' ? 0 : dy * rad), z: P.z + dz * rad,
        vx: dx * sp, vy: dy * sp + pick(o.up ?? 0), vz: dz * sp,
        g: o.gravity ?? 0, drag: o.drag ?? 1.5, t: 0, life, s0, s1, ease: o.ease !== false,
        c0, c1, cs: o.cspeed ?? 1, a: pick(o.alpha ?? 1), hold: o.hold ?? 0.3, fin: o.fin ?? 0,
        r: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 2 * (o.spin ?? 2), floor: o.floor,
      });
    }
  }
  // one particle with full control (projectile heads, trail puffs)
  one(texName, o) {
    const pool = this.pool(texName, o.blend);
    const c0 = C(o.color ?? 0xffffff);
    pool.add({ x: o.pos.x, y: o.pos.y, z: o.pos.z, vx: o.v?.x ?? 0, vy: o.v?.y ?? 0, vz: o.v?.z ?? 0, g: o.gravity ?? 0, drag: o.drag ?? 0, t: 0, life: o.life ?? 0.3,
      s0: o.size?.[0] ?? o.size ?? 0.5, s1: o.size?.[1] ?? o.size?.[0] ?? o.size ?? 0.5, ease: true, c0, c1: C(o.color2 ?? c0), cs: 1, a: o.alpha ?? 1, hold: o.hold ?? 0, fin: 0, r: o.rot ?? Math.random() * 6.28, spin: o.spin ?? 0 });
  }

  // ----- meshes -----
  add(obj, dur, update) { this.scene.add(obj); this.items.push({ obj, t: 0, dur, update }); return obj; }
  _mat(tname, color, opacity = 1, blend = 'add', extra = {}) {
    const m = new THREE.MeshBasicMaterial({ color: C(color), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -4, ...extra });
    const t = tex(tname);
    if (blend === 'add') m.map = t; else m.alphaMap = t;
    return m;
  }
  // camera-facing flash
  flash(pos, { size = 3, color = 0xffffff, dur = 0.25, tname = 'star_09', grow = 1.4, alpha = 1 } = {}) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(tname), color: C(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: alpha }));
    sp.position.copy(pos); sp.scale.setScalar(size); sp.renderOrder = 8;
    sp.material.rotation = Math.random() * 6.28;
    return this.add(sp, dur, (k) => { sp.scale.setScalar(size * (1 + (grow - 1) * Math.sqrt(k))); sp.material.opacity = alpha * (1 - k) * (1 - k); });
  }
  // flat textured ring that expands (shockwave)
  ring(pos, { r0 = 0.5, r1 = 4, dur = 0.5, color = 0xffd27a, tname = 'circle_02', y = 0.09, alpha = 1, power = 2 } = {}) {
    const m = new THREE.Mesh(this.floorPlane, this._mat(tname, color, alpha));
    m.position.set(pos.x, y, pos.z); m.renderOrder = 6;
    return this.add(m, dur, (k) => { const e = 1 - (1 - k) ** power; const r = r0 + (r1 - r0) * e; m.scale.set(r * 2, 1, r * 2); m.material.opacity = alpha * (1 - k); });
  }
  // floor decal: scorch marks, cracks, rune circles. blend 'normal' darkens, 'add' glows
  decal(pos, { tname = 'scorch_01', size = 3, color = 0x000000, dur = 4, alpha = 0.7, blend = 'normal', rot = Math.random() * 6.28, spin = 0, fadeIn = 0.05, y = 0.025, grow = 0 } = {}) {
    const m = new THREE.Mesh(this.floorPlane, this._mat(tname, color, alpha, blend));
    m.position.set(pos.x, y, pos.z); m.rotation.y = rot; m.scale.set(size, 1, size); m.renderOrder = blend === 'add' ? 5 : 3;
    return this.add(m, dur, (k, dt) => {
      const fi = Math.min(1, k * dur / Math.max(0.001, fadeIn));
      m.material.opacity = alpha * fi * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
      if (spin) m.rotation.y += spin * dt;
      if (grow) { const s = size * (1 + grow * k); m.scale.set(s, 1, s); }
    });
  }
  // glowing floor fissures that cool from orange to dark: chunky faceted wedges (no hairlines), matching
  // the low-poly world. A dark wedge per ray with a narrower molten core inside it.
  cracks(pos, { size = 5, dur = 5, hot = 0xff7a2a, variant = 0 } = {}) {
    const g = new THREE.Group(); g.position.set(pos.x, 0.024, pos.z); g.renderOrder = 3;
    const n = (variant ? 7 : 5) + Math.floor(Math.random() * 3), rot = Math.random() * 6.28, R = size / 2;
    const dark = new THREE.MeshBasicMaterial({ color: 0x1a0c10, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const glow = new THREE.MeshBasicMaterial({ color: C(hot), transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -5 });
    const wedge = (a, len, w0, inner) => {
      // a zig-zag ray of 3 segments, tapering to a point
      const pts = []; let x = 0, z = 0, ang = a;
      const segs = 3, wl = [];
      for (let k = 0; k <= segs; k++) { pts.push([x, z]); wl.push(w0 * (1 - k / segs) * inner); ang += (Math.random() - 0.5) * 0.7; x += Math.cos(ang) * len / segs; z += Math.sin(ang) * len / segs; }
      const v = [];
      for (let k = 0; k < segs; k++) {
        const [x0, z0] = pts[k], [x1, z1] = pts[k + 1];
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
        const a0 = [x0 + nx * wl[k], z0 + nz * wl[k]], b0 = [x0 - nx * wl[k], z0 - nz * wl[k]];
        const a1 = [x1 + nx * wl[k + 1], z1 + nz * wl[k + 1]], b1 = [x1 - nx * wl[k + 1], z1 - nz * wl[k + 1]];
        v.push(a0[0], 0, a0[1], b0[0], 0, b0[1], a1[0], 0, a1[1], b0[0], 0, b0[1], b1[0], 0, b1[1], a1[0], 0, a1[1]);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      return geo;
    };
    for (let k = 0; k < n; k++) {
      const a = rot + (k / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5, len = R * (0.55 + Math.random() * 0.45), w = R * (0.07 + Math.random() * 0.04);
      const md = new THREE.Mesh(wedge(a, len, w, 1), dark); g.add(md);
      const mg = new THREE.Mesh(md.geometry.clone().scale(0.55, 1, 0.55), glow); mg.position.y = 0.003;
      // the glow core is the same ray, shrunk toward the centre and thinner
      g.add(mg);
    }
    // the crater: a faceted hexagon
    const hex = new THREE.Mesh(new THREE.CircleGeometry(R * 0.16, 6).rotateX(-Math.PI / 2), dark); g.add(hex);
    const hexG = new THREE.Mesh(new THREE.CircleGeometry(R * 0.1, 6).rotateX(-Math.PI / 2), glow); hexG.position.y = 0.004; g.add(hexG);
    g.traverse((o) => { if (o.isMesh) o.userData.ownGeo = true; });
    this.add(g, dur, (k) => {
      dark.opacity = 0.85 * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
      glow.opacity = Math.max(0, 1 - k * 2.2);
    });
    return g;
  }
  // a column/beam between two points: two crossed planes with a scrolling trace texture
  beam(from, to, { width = 1, color = 0xfff4d6, dur = 0.5, tname = 'trace_01', alpha = 1, grow = 0.2, shrinkW = true } = {}) {
    const g = new THREE.Group();
    const len = from.distanceTo(to);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(this.plane, this._mat(tname, color, alpha));
      m.rotation.y = i * Math.PI / 2; m.scale.set(width, len, 1); m.renderOrder = 7; g.add(m);
    }
    g.position.copy(from).add(to).multiplyScalar(0.5);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    return this.add(g, dur, (k) => {
      const w = width * (shrinkW ? (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85 * 0.9) : 1) * (1 + grow * k);
      g.children.forEach((m) => { m.scale.x = Math.max(0.01, w); m.material.opacity = alpha * (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3); });
    });
  }
  // a swept arc (melee slash): a textured quad spun around a pivot in a tilted plane
  arc(pos, { facing = 0, radius = 2, color = 0xffffff, dur = 0.22, tname = 'slash_03', tilt = 0, roll = 0, sweep = 1.6, y = 1, alpha = 1, flip = false } = {}) {
    const pivot = new THREE.Group();
    pivot.position.set(pos.x, y, pos.z);
    pivot.rotation.set(0, facing, 0, 'YXZ');
    const holder = new THREE.Group(); holder.rotation.set(tilt, 0, roll); pivot.add(holder);
    const m = new THREE.Mesh(this.floorPlane, this._mat(tname, color, alpha));
    m.scale.set(radius * 2, 1, radius * 2); m.renderOrder = 7;
    holder.add(m);
    const s = flip ? -1 : 1;
    return this.add(pivot, dur, (k) => {
      m.rotation.y = s * (-sweep / 2 + sweep * (1 - (1 - k) ** 3));
      m.material.opacity = alpha * (k < 0.2 ? 1 : 1 - (k - 0.2) / 0.8);
      const sc = radius * 2 * (1 + 0.25 * k); m.scale.set(sc, 1, sc);
    });
  }
  // pooled point light flash
  light(pos, { color = 0xffc46b, intensity = 30, dur = 0.35, dist = 12 } = {}) {
    const L = this.lights[this.li++ % this.lights.length];
    L.l.color.set(color); L.l.distance = dist; L.l.position.set(pos.x, pos.y ?? 1.5, pos.z); L.t = 0; L.dur = dur; L.i0 = intensity;
    if (this.world.quality === 0) L.i0 *= 0.6;
  }
  // rock / bronze chunks that bounce and settle
  debris(pos, { n = 10, speed = [3, 7], up = [4, 8], size = [0.6, 1.4], bronze = false, life = 3 } = {}) {
    for (let i = 0; i < n * (this.world.quality === 0 ? 0.5 : 1); i++) {
      const m = new THREE.Mesh(this.rock, bronze ? this.bronzeMat : this.rockMat);
      const a = Math.random() * Math.PI * 2, sp = pick(speed);
      const v = new THREE.Vector3(Math.cos(a) * sp, pick(up), Math.sin(a) * sp);
      m.position.set(pos.x, (pos.y ?? 0) + 0.3, pos.z); m.scale.setScalar(pick(size)); m.castShadow = this.world.quality >= 2;
      const s0 = m.scale.x;
      this.add(m, life + Math.random(), (k, dt) => {
        if (m.position.y > 0.1 || v.y > 0) { m.position.addScaledVector(v, dt); v.y -= 20 * dt; m.rotation.x += dt * 7; m.rotation.z += dt * 5; }
        if (m.position.y <= 0.1 && v.y < 0) { m.position.y = 0.1; if (Math.abs(v.y) > 2) { v.y *= -0.35; v.x *= 0.6; v.z *= 0.6; } else v.set(0, 0, 0); }
        if (k > 0.75) m.scale.setScalar(s0 * (1 - (k - 0.75) / 0.25));
      });
    }
  }
  // a glowing projectile that flies from -> to (optionally homing on a getter), leaving a particle trail
  // o: { dur, color, size, head, trail, trailSize, arc, onHit, target: () => Vector3 }
  projectile(from, to, o = {}) {
    const dur = o.dur ?? 0.3, col = C(o.color ?? 0xfff1b0);
    const a = from.clone(), b = to.clone(), p = new THREE.Vector3(), prev = from.clone();
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(o.head ?? 'star_06'), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    head.scale.setScalar(o.size ?? 0.9); head.renderOrder = 8;
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex('circle_05'), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    core.scale.setScalar((o.size ?? 0.9) * 0.45); head.add(core); core.scale.divideScalar(head.scale.x);
    let hit = false;
    this.add(head, dur, (k, dt) => {
      if (o.target) b.copy(o.target());
      const e = o.ease === 'in' ? k * k : k;
      p.lerpVectors(a, b, e); p.y += Math.sin(k * Math.PI) * (o.arc ?? 0.6);
      head.position.copy(p); head.material.rotation += dt * 12;
      // trail: a puff per frame along the path
      const steps = 2;
      for (let s = 0; s < steps; s++) {
        const q = prev.clone().lerp(p, s / steps);
        this.one(o.trail ?? 'circle_05', { pos: q, size: [o.trailSize ?? 0.45, 0.05], life: o.trailLife ?? 0.25, color: col, alpha: 0.8 });
      }
      prev.copy(p);
      if (k >= 1 && !hit) { hit = true; o.onHit?.(p.clone()); }
    });
    // safety: guarantee the hit callback even if the item is cleared at k<1
    this.after(dur + 0.02, () => { if (!hit) { hit = true; o.onHit?.(b.clone()); } });
  }

  trail(opts) { const t = new Trail(this, opts); this.trails.add(t); return t; }
  dropTrail(t) { if (!t) return; t.dispose(); this.trails.delete(t); }

  update(dt) {
    this.time += dt;
    // timers
    if (this.timers.length) {
      const due = this.timers.filter((x) => x.at <= this.time);
      if (due.length) { this.timers = this.timers.filter((x) => x.at > this.time); for (const d of due) { try { d.fn(); } catch (e) { console.error(e); } } }
    }
    const cam = this.world.camera, h = this.world.renderer.domElement.height || 800;
    const scale = h / (2 * Math.tan((cam.fov * Math.PI) / 360));
    for (const p of this.pools.values()) p.update(dt, scale);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.update?.(k, dt);
      if (k >= 1) { this._kill(it.obj); this.items.splice(i, 1); }
    }
    for (const t of this.trails) t.update();
    for (const L of this.lights) {
      if (L.t >= L.dur) { if (L.l.intensity) L.l.intensity = 0; continue; }
      L.t += dt; const k = Math.min(1, L.t / L.dur); L.l.intensity = L.i0 * (1 - k) * (1 - k);
    }
  }
  _kill(obj) {
    this.scene.remove(obj);
    // the material is left to GC, not disposed: disposing the last material of a shader variant makes
    // three.js delete its GL program, and the next effect recompiles it mid-fight (a hitch twice a second)
    obj.traverse((o) => { if (o.userData.ownGeo) o.geometry.dispose(); });
  }
  clear() {
    for (const it of this.items) this._kill(it.obj);
    this.items = []; this.timers = [];
    for (const p of this.pools.values()) p.clear();
    for (const t of [...this.trails]) this.dropTrail(t);
    for (const L of this.lights) { L.t = L.dur; L.l.intensity = 0; }
  }
  dispose() {
    this.clear();
    for (const p of this.pools.values()) { this.scene.remove(p.points); p.points.geometry.dispose(); p.mat.dispose(); }
    this.pools.clear();
    for (const L of this.lights) this.scene.remove(L.l);
  }
}

// ready-made recipes shared by the boss and the skills
export const FX = {
  // a heavy ground impact: flash, light, dust ring, sparks, rocks, cracks
  slam(v, p, { color = 0xffb347, size = 1, cracks = true, rocks = 8, dust = 0xb7a9c2 } = {}) {
    const P = new THREE.Vector3(p.x, 0.2, p.z);
    v.flash(new THREE.Vector3(p.x, 0.8, p.z), { size: 6 * size, color, dur: 0.3, tname: 'star_09' });
    v.light(P, { color, intensity: 60 * size, dur: 0.5, dist: 14 * size });
    v.ring(P, { r0: 0.4, r1: 5.5 * size, dur: 0.55, color, alpha: 0.9 });
    v.ring(P, { r0: 0.2, r1: 3.5 * size, dur: 0.8, color: 0xffffff, tname: 'light_02', alpha: 0.5 });
    v.burst({ tex: 'smoke_07', blend: 'normal', n: 16 * size, pos: P, shape: 'ring', radius: 0.8 * size, speed: [4 * size, 9 * size], up: [0.3, 1.2], drag: 3, life: [0.8, 1.4], size: [[1.4, 2.2], [3.2, 4.2]], color: dust, alpha: 0.55, hold: 0.1 });
    v.burst({ tex: 'spark_05', n: 14 * size, pos: P, speed: [6, 13], up: [2, 6], gravity: 14, drag: 1, life: [0.3, 0.6], size: [[0.4, 0.7], 0.1], color: 0xffe0a0, color2: color });
    if (rocks) v.debris(P, { n: rocks * size, speed: [2, 6 * size], up: [3, 7] });
    if (cracks) v.cracks(p, { size: 5 * size, dur: 6 });
  },
  // magic impact: spinning glyph flash + sparkle
  magicHit(v, p, color, size = 1) {
    v.flash(p, { size: 2.2 * size, color, dur: 0.28, tname: 'magic_05' });
    v.flash(p, { size: 1.4 * size, color: 0xffffff, dur: 0.15, tname: 'circle_05' });
    v.burst({ tex: 'star_06', n: 10 * size, pos: p, speed: [2, 6], life: [0.3, 0.55], size: [[0.35, 0.6], 0.05], color: 0xffffff, color2: color, drag: 3 });
  },
  // physical hit: sparks + slash flash
  hit(v, p, color, size = 1, dir = null) {
    v.flash(p, { size: 1.8 * size, color, dur: 0.16, tname: 'star_08' });
    v.burst({ tex: 'spark_05', n: 8 * size, pos: p, dir, spread: 0.7, speed: [5, 11], life: [0.15, 0.35], size: [[0.35, 0.55], 0.05], color: 0xffffff, color2: color, gravity: 10, drag: 2 });
  },
};
