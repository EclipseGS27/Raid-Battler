// Scene, camera, lights and the Belfry arena.
import * as THREE from 'three';
import { opts, flashK } from '../options.js';
import { ARENA_R, WAYMARKS, WAYMARK_R } from '../config.js';
import { makeProp, makeInstanced } from './assets.js';
import { makeLabel } from './fx.js';

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1d1022);
    this.scene.fog = new THREE.Fog(0x1d1022, 26, 52);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.camTarget = new THREE.Vector3();
    this.camOffset = new THREE.Vector3(0, 19, 13.5);
    this.shake = 0;
    this.trauma = 0; this.kick = new THREE.Vector2(); this.fovK = 0; this.baseFov = 42;
    this.tintK = 0; this.tintCol = new THREE.Color();
    this.camera.position.copy(this.camOffset);
    this.camera.lookAt(0, 0, 0);

    this.torches = [];
    this.motes = null;
    this._lights();
    this._sky();
    this._arena();
    this._motes();
    this._waymarks();
    this.resize();
  }

  // FFXIV-style waymarks painted on the floor: A B C D on the cardinals, 1 2 3 4 on the diagonals
  _waymarks() {
    this.waymarks = new THREE.Group();
    for (const w of WAYMARKS.filter((x) => /[A-D]/.test(x.id))) {
      const g = new THREE.Group();
      const col = new THREE.Color(w.color);
      const letter = w.id.length === 1 && /[A-D]/.test(w.id);
      const ring = new THREE.Mesh(letter ? new THREE.RingGeometry(0.62, 0.78, 40) : new THREE.RingGeometry(0.5, 0.64, 4), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; if (!letter) ring.rotation.z = Math.PI / 4;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(letter ? 0.62 : 0.5, letter ? 40 : 4), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2; if (!letter) disc.rotation.z = Math.PI / 4;
      const l = makeLabel(w.id, { color: w.color, bg: 'rgba(20,10,24,.7)', scale: letter ? 1.05 : 0.8 });
      l.position.y = 1.1; l.renderOrder = 5; l.material.depthTest = true;
      g.add(ring, disc, l); ring.position.y = disc.position.y = 0.035;
      g.position.set(Math.cos(w.a) * WAYMARK_R, 0, Math.sin(w.a) * WAYMARK_R);
      g.userData = { id: w.id, ring, disc, ping: 0 };
      this.waymarks.add(g);
    }
    this.scene.add(this.waymarks);
  }

  // a called waymark lights up on everyone's floor
  pingWaymark(id) { for (const g of this.waymarks.children) if (g.userData.id === id) g.userData.ping = 1; }

  // a camera move: { dist, height (multipliers on the normal offset), look (y to aim at), orbit (rad/s), focus {x,z}, dur, in, out }
  cine(shot) {
    if (this.reduceMotion || !opts.camera) return;
    const c = this.cineShot;
    if (c && c.t < c.dur && (c.prio ?? 0) > (shot.prio ?? 0)) return;
    this.cineShot = { t: 0, ...shot };
  }
  addTrauma(v, dx = 0, dz = 0) {
    v *= opts.shake;
    if (v <= 0) return;
    this.trauma = Math.min(1, this.trauma + v);
    const l = Math.hypot(dx, dz); if (l > 0.01) this.kick.set((-dx / l) * v * 0.35, (-dz / l) * v * 0.35);
  }
  // drop every camera move, tint and shake (leaving a fight)
  resetFx() { this.cineShot = null; this.tintK = 0; this.fovK = 0; this.trauma = 0; this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
  fovPunch(k) { if (opts.camera) this.fovK = Math.max(this.fovK, k * Math.max(0.3, opts.shake)); }
  tint(color, k = 1) { this.tintCol.setHex(color); this.tintK = k * (0.3 + 0.7 * flashK()); }

  _lights() {
    const hemi = new THREE.HemisphereLight(0xd8c9ff, 0x3a2140, 1.15);
    this.scene.add(hemi);
    this.hemi = hemi; this.hemiBase = hemi.color.clone();
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.1);
    sun.position.set(-9, 22, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera; s.left = -16; s.right = 16; s.top = 16; s.bottom = -16; s.near = 1; s.far = 60;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.sun = sun;
    // boss glow light (driven by boss)
    this.bossLight = new THREE.PointLight(0xffb347, 0, 14, 1.6);
    this.bossLight.position.set(0, 2.5, 0);
    this.scene.add(this.bossLight);
  }

  _sky() {
    const geo = new THREE.SphereGeometry(90, 32, 16);
    const cols = [];
    const top = new THREE.Color(0x120a18), mid = new THREE.Color(0x3d2347), low = new THREE.Color(0x1d1022);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 90;
      const c = y > 0.1 ? mid.clone().lerp(top, Math.min(1, (y - 0.1) * 1.6)) : low.clone().lerp(mid, Math.max(0, (y + 0.3) / 0.4));
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.scene.add(sky);
  }

  _floorTexture() {
    const S = 2048, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const cx = S / 2, R = S / 2;
    g.fillStyle = '#6e6578'; g.fillRect(0, 0, S, S);
    // concentric stone courses with radial joints
    const rings = [0, 0.16, 0.3, 0.44, 0.58, 0.72, 0.86, 1.0];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < rings.length - 1; r++) {
      const r0 = rings[r] * R, r1 = rings[r + 1] * R;
      const count = Math.max(6, Math.round((Math.PI * 2 * (r0 + r1) / 2) / 150));
      for (let k = 0; k < count; k++) {
        const a0 = (k / count) * Math.PI * 2 + r * 0.37, a1 = ((k + 1) / count) * Math.PI * 2 + r * 0.37;
        const shade = 92 + Math.floor(rnd() * 26);
        g.fillStyle = `rgb(${shade + 6},${shade},${shade + 12})`;
        g.beginPath(); g.arc(cx, cx, r1 - 5, a0 + 0.004, a1 - 0.004); g.arc(cx, cx, Math.max(0, r0 + 5), a1 - 0.004, a0 + 0.004, true); g.closePath(); g.fill();
        // speckle
        for (let s = 0; s < 14; s++) {
          const a = a0 + rnd() * (a1 - a0), rr = r0 + rnd() * (r1 - r0);
          g.fillStyle = `rgba(40,28,48,${0.06 + rnd() * 0.08})`;
          g.beginPath(); g.arc(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr, 3 + rnd() * 10, 0, Math.PI * 2); g.fill();
        }
      }
    }
    // bronze inlay rings at the "Get in" / "Get out" thresholds
    g.strokeStyle = 'rgba(217,169,43,0.55)'; g.lineWidth = 10;
    for (const rr of [4.3, 5.6]) { g.beginPath(); g.arc(cx, cx, (rr / ARENA_R) * R * 0.985, 0, Math.PI * 2); g.stroke(); }
    // compass engravings
    g.font = 'bold 80px "Baloo 2", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const marks = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];
    for (const [l, x, y] of marks) {
      const px = cx + x * R * 0.955, py = cx + y * R * 0.955;
      g.fillStyle = 'rgba(30,15,34,0.45)'; g.fillText(l, px + 3, py + 4);
      g.fillStyle = 'rgba(240,215,150,0.55)'; g.fillText(l, px, py);
    }
    // diagonal guide lines (help callouts like NE / SW)
    g.strokeStyle = 'rgba(40,24,48,0.35)'; g.lineWidth = 6;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.44, cx + Math.sin(a) * R * 0.44); g.lineTo(cx + Math.cos(a) * R * 0.98, cx + Math.sin(a) * R * 0.98); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  _arena() {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 0.5, 96), new THREE.MeshStandardMaterial({ map: this._floorTexture(), roughness: 0.92, metalness: 0.02 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    // rim wall
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 0.75, 0.45, 8, 96), new THREE.MeshStandardMaterial({ color: 0x544a5e, roughness: 1, flatShading: true }));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.05; rim.receiveShadow = true; rim.castShadow = true;
    this.scene.add(rim);
    // drop-off: the arena is a raised tower top
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R + 1.3, ARENA_R + 2.4, 6, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x3f3549, roughness: 1, flatShading: true, side: THREE.DoubleSide }));
    plinth.position.y = -3.05;
    this.scene.add(plinth);
    const below = new THREE.Mesh(new THREE.CircleGeometry(80, 48), new THREE.MeshStandardMaterial({ color: 0x24152b, roughness: 1 }));
    below.rotation.x = -Math.PI / 2; below.position.y = -6;
    this.scene.add(below);
    // outer walkway ring for dressing
    const walk = new THREE.Mesh(new THREE.RingGeometry(ARENA_R + 1.2, ARENA_R + 8.5, 64), new THREE.MeshStandardMaterial({ color: 0x4b4155, roughness: 1 }));
    walk.rotation.x = -Math.PI / 2; walk.position.y = -0.35; walk.receiveShadow = true;
    this.scene.add(walk);
  }

  // called once the models have loaded
  dress() {
    if (this.dressed) return;
    this.dressed = true;
    this._dressing();
    this._walls();
  }

  // a ring of KayKit dungeon walls around the walkway, as instanced meshes (few draw calls)
  _walls() {
    const RW = ARENA_R + 6.6, N = 28;
    const sx = (2 * Math.PI * RW) / N / 4;
    const kinds = { wall_arched: [], wall_archedwindow_open: [], wall_pillar: [], wall_broken: [], wall_cracked: [] };
    const banners = { banner_shield_red: [], banner_triple_red: [], banner_thin_yellow: [] };
    const torches = [];
    const M = (x, z, rot, s = 1, y = -0.35, sxx = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(sxx * s, s, s));
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const x = Math.cos(a) * RW, z = Math.sin(a) * RW, rot = Math.atan2(-Math.cos(a), -Math.sin(a));
      const kind = k % 7 === 3 ? 'wall_broken' : k % 7 === 5 ? 'wall_cracked' : k % 4 === 0 ? 'wall_pillar' : k % 2 ? 'wall_archedwindow_open' : 'wall_arched';
      kinds[kind].push(M(x, z, rot, 1.25, -0.35, sx / 1.25));
      if (kind === 'wall_arched' && k % 6 === 2) banners.banner_shield_red.push(M(x - Math.cos(a) * 0.15, z - Math.sin(a) * 0.15, rot, 1.25));
      if (kind === 'wall_archedwindow_open' && k % 6 === 1) banners.banner_triple_red.push(M(x - Math.cos(a) * 0.15, z - Math.sin(a) * 0.15, rot, 1.25));
      if (kind === 'wall_pillar') torches.push(M(x - Math.cos(a) * 0.9, z - Math.sin(a) * 0.9, rot, 1.4, 2.1));
    }
    for (const [name, mats] of Object.entries({ ...kinds, ...banners })) this.scene.add(makeInstanced(name, mats));
    this.scene.add(makeInstanced('torch_mounted', torches));
    // warm glow sprites on the wall torches (cheap: no extra lights)
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,200,120,1)'); gr.addColorStop(0.4, 'rgba(255,140,50,.45)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.glows = [];
    for (const m of torches) {
      const p = new THREE.Vector3().setFromMatrixPosition(m);
      const sp = new THREE.Sprite(glowMat); sp.position.set(p.x, p.y + 1.1, p.z); sp.scale.setScalar(2.4);
      this.scene.add(sp); this.glows.push(sp);
    }
  }

  _dressing() {
    const R = ARENA_R + 2.8;
    const place = (name, a, r, s = 1, rotY = null, y = -0.35) => {
      const o = makeProp(name);
      o.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      o.scale.setScalar(s);
      o.rotation.y = rotY ?? (-a + Math.PI / 2);
      this.scene.add(o);
      return o;
    };
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      place('pillar_decorated', a, R + 0.6, 1.25);
      const torch = place('torch_lit', a + Math.PI / 8, R - 0.2, 1.3);
      if (k % 2 === 0) {
        const l = new THREE.PointLight(0xff9a3c, 6, 9, 1.8);
        l.position.set(Math.cos(a + Math.PI / 8) * (R - 0.4), 1.6, Math.sin(a + Math.PI / 8) * (R - 0.4));
        this.scene.add(l);
        this.torches.push({ light: l, base: 6, phase: k });
      }
      void torch;
    }
    const clutter = [['barrel_large', 0.4], ['crates_stacked', 1.0], ['rubble_large', 1.7], ['keg_decorated', 2.3], ['rubble_half', 2.9], ['chest_gold', 3.5],
      ['barrier_column', 4.1], ['sword_shield_broken', 4.6], ['coin_stack_large', 5.2], ['candle_triple', 5.7], ['banner_patternA_red', 0.75], ['banner_patternB_yellow', 3.9]];
    for (const [n, a] of clutter) place(n, a, R + (n.startsWith('banner') ? 1.6 : 1.9), n.startsWith('banner') ? 1.4 : 1.1);
  }

  _motes() {
    const n = 220, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, r = Math.random() * 18; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.random() * 9; pos[i * 3 + 2] = Math.sin(a) * r; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.07, transparent: true, opacity: 0.55, depthWrite: false }));
    this.scene.add(this.motes);
  }

  setQuality(level) {
    // 2 = full, 1 = lower resolution + smaller shadows, 0 = no shadows
    this.quality = level;
    const dpr = devicePixelRatio || 1;
    this.dprMax = level >= 2 ? Math.min(dpr, 1.5) : 1;
    this.renderer.setPixelRatio(this.dprMax * (this.resScale ?? 1));
    this.torches?.forEach((tl, i) => { tl.light.visible = level >= 2 || i % 2 === 0; });
    this.renderer.shadowMap.enabled = level >= 1;
    this.sun.castShadow = level >= 1;
    if (level === 1 && this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; this.sun.shadow.mapSize.set(1024, 1024); }
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  // live, no shader recompile: the auto-quality step used during fights
  setResScale(k) { this.resScale = k; this.renderer.setPixelRatio((this.dprMax ?? Math.min(devicePixelRatio || 1, 1.5)) * k); this.resize(); }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // frame the arena: on narrow screens pull the camera back until ~19 m of floor fits across
    const aspect = w / h;
    if (aspect < 1.1) {
      const fov = 55;
      const half = Math.tan((fov * Math.PI) / 360) * aspect;
      const d = Math.min(38, Math.max(20, 7.9 / half));
      this.camera.fov = fov;
      this.camOffset.set(0, d * 0.9, d * 0.42);
      this.followBias = 0.6;
      this.scene.fog.near = d * 1.1; this.scene.fog.far = d * 2.4;
    } else if (h < 500) { // phone landscape: higher and steeper so the south edge stays above the buttons
      this.camera.fov = 44;
      this.camOffset.set(0, 21, 10.5);
      this.followBias = 0.5;
      this.scene.fog.near = 26; this.scene.fog.far = 52;
    } else {
      this.camera.fov = 42;
      this.camOffset.set(0, 19, 13.5);
      this.followBias = 0.45;
      this.scene.fog.near = 26; this.scene.fog.far = 52;
    }
    this.baseFov = this.camera.fov;
    this.camera.updateProjectionMatrix();
  }

  update(dt, t, focus) {
    // camera follows the focus loosely, biased to the arena centre so the whole fight stays readable
    if (focus) this.camTarget.lerp(new THREE.Vector3(focus.x * (this.followBias ?? 0.45), 0, focus.z * (this.followBias ?? 0.45) * 0.9), 1 - Math.exp(-3 * dt));
    // trauma shake: smooth noise, squared falloff, plus a short directional kick
    if (this.shake > 0) { this.trauma = Math.min(1, this.trauma + this.shake * 0.5); this.shake = 0; }
    const tr = this.trauma * this.trauma, ph = t * 25;
    const sx = tr * 0.35 * (Math.sin(ph * 1.3) * 0.6 + Math.sin(ph * 2.9 + 1) * 0.4);
    const sy = tr * 0.35 * (Math.sin(ph * 1.7 + 2) * 0.6 + Math.sin(ph * 3.3) * 0.4);
    const roll = tr * 0.021 * Math.sin(ph * 1.1 + 4);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.kick.multiplyScalar(Math.exp(-10 * dt));
    // cinematic shots (the drop, phase changes, Limit Breaks, the Twelfth Toll, the kill): blend in, hold, blend out
    let ox = this.camOffset.x, oy = this.camOffset.y, oz = this.camOffset.z, lookY = 0, tx = this.camTarget.x, tz = this.camTarget.z;
    const c = this.cineShot;
    if (c) {
      c.t += dt;
      if (c.t >= c.dur) this.cineShot = null;
      else {
        const w = Math.min(1, c.t / (c.in ?? 0.35)) * Math.min(1, (c.dur - c.t) / (c.out ?? 0.6));
        const e = w * w * (3 - 2 * w);
        const ang = (c.orbit ?? 0) * c.t, d = c.dist ?? 1, hh = c.height ?? 1;
        const cx = ox * Math.cos(ang) + oz * Math.sin(ang), cz = -ox * Math.sin(ang) + oz * Math.cos(ang);
        ox += (cx * d - ox) * e; oz += (cz * d - oz) * e; oy += (oy * d * hh - oy) * e;
        lookY = (c.look ?? 1.4) * e;
        if (c.focus) { tx += (c.focus.x * 0.7 - tx) * e; tz += (c.focus.z * 0.7 - tz) * e; }
      }
    }
    this.camera.position.set(tx + ox + sx + this.kick.x, oy + sy, tz + oz + this.kick.y);
    this.camera.lookAt(tx + this.kick.x * 0.5, lookY, tz - 0.5 + this.kick.y * 0.5);
    this.camera.rotation.z += roll;
    if (this.fovK > 0.001 || this.camera.fov !== this.baseFov) { this.camera.fov = this.baseFov * (1 - this.fovK); this.camera.updateProjectionMatrix(); this.fovK *= Math.exp(-8 * dt); if (this.fovK < 0.001) this.fovK = 0; }
    if (this.hemi) {
      this.tintK = Math.max(0, this.tintK - dt * 0.6);
      this.hemi.color.copy(this.hemiBase).lerp(this.tintCol, Math.min(1, this.tintK) * 0.6);
    }
    for (const tl of this.torches) tl.light.intensity = tl.base * (0.85 + 0.15 * Math.sin(t * 9 + tl.phase) * Math.sin(t * 5.3 + tl.phase * 2));
    for (const g of this.waymarks?.children ?? []) {
      const u = g.userData; if (u.ping <= 0 && !u.was) continue;
      u.ping = Math.max(0, u.ping - dt * 0.45); u.was = u.ping > 0;
      const pulse = u.ping > 0 ? 1 + u.ping * (0.6 + 0.25 * Math.sin(t * 18)) : 1;
      u.ring.scale.setScalar(pulse); u.disc.scale.setScalar(pulse); u.disc.material.opacity = 0.18 + u.ping * 0.5;
    }
    if (this.glows) this.glows.forEach((g, i) => g.scale.setScalar(2.2 + 0.25 * Math.sin(t * 9 + i * 1.7) * Math.sin(t * 5.1 + i)));
    if (this.motes) { this.motes.rotation.y += dt * 0.02; this.motes.position.y = Math.sin(t * 0.3) * 0.2; }
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
