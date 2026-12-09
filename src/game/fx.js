// Small effects: shockwaves, dust, projectiles, floating numbers, text labels.
import * as THREE from 'three';

const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo; };

export function makeLabel(text, { color = '#f6eef7', bg = 'rgba(30,15,34,0.78)', size = 64, scale = 1, stroke = 0 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `800 ${size}px "Baloo 2", system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + size * 0.8;
  c.width = w; c.height = size * 1.5;
  g.font = `800 ${size}px "Baloo 2", system-ui, sans-serif`;
  if (bg) { g.fillStyle = bg; const r = c.height / 2; g.beginPath(); g.roundRect(0, 0, w, c.height, r); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (stroke) { g.lineWidth = stroke; g.lineJoin = 'round'; g.strokeStyle = '#1a0b1e'; g.strokeText(text, w / 2, c.height / 2 + size * 0.05); }
  g.fillStyle = color;
  g.fillText(text, w / 2, c.height / 2 + size * 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const s = new THREE.Sprite(mat);
  const h = 0.55 * scale;
  s.scale.set((h * w) / c.height, h, 1);
  s.renderOrder = 10;
  s.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  return s;
}

export class Fx {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.items = [];
    this.ringGeo = flat(new THREE.RingGeometry(0.92, 1, 64));
    this.discGeo = flat(new THREE.CircleGeometry(1, 32));
    this.dustGeo = new THREE.IcosahedronGeometry(0.12, 0);
    this.ballGeo = new THREE.IcosahedronGeometry(0.16, 1);
    this.slashGeo = flat(new THREE.RingGeometry(0.6, 1.1, 24, 1, 0, Math.PI * 0.9));
    this.sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
    this.shardGeo = new THREE.TetrahedronGeometry(0.22, 0);
  }
  // a column of light (Raise)
  pillar(x, z, color = 0xfff4d6) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 8, 20, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.set(x, 4, z);
    m.userData.dispose = () => { m.geometry.dispose(); m.material.dispose(); };
    this.add(m, 0.9, (k) => { m.material.opacity = 0.6 * (1 - k); m.scale.set(1 - k * 0.6, 1, 1 - k * 0.6); });
  }
  clear() { for (const it of this.items) { this.scene.remove(it.obj); it.obj.userData.dispose?.(); } this.items = []; }

  add(obj, dur, update) { this.scene.add(obj); this.items.push({ obj, t: 0, dur, update }); }

  shockwave(x, z, r0, r1, dur = 0.6, color = 0xffd27a) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, 0.08, z);
    this.add(m, dur, (k) => { const r = r0 + (r1 - r0) * (1 - (1 - k) ** 2); m.scale.setScalar(r); m.material.opacity = 0.9 * (1 - k); });
  }

  flashDisc(x, z, r, color = 0xff5a1f, dur = 0.35) {
    const m = new THREE.Mesh(this.discGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, 0.07, z); m.scale.setScalar(r);
    this.add(m, dur, (k) => { m.material.opacity = 0.6 * (1 - k); });
  }

  dust(x, z, count = 14, color = 0xb7a9c2, power = 1) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true, transparent: true });
    let live = count;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.dustGeo, mat);
      m.userData.dispose = () => { if (--live <= 0) mat.dispose(); };
      const a = Math.random() * Math.PI * 2, sp = (1.5 + Math.random() * 3) * power;
      const vx = Math.cos(a) * sp, vz = Math.sin(a) * sp, vy = (2 + Math.random() * 3) * power;
      m.position.set(x, 0.2, z);
      const s = 0.6 + Math.random() * 1.2; m.scale.setScalar(s);
      this.add(m, 0.9 + Math.random() * 0.4, (k, dt) => {
        m.position.x += vx * dt; m.position.z += vz * dt; m.position.y = Math.max(0.05, m.position.y + (vy - 9 * k * 1.2) * dt);
        m.rotation.x += dt * 4; if (i === 0) mat.opacity = 1 - k;
      });
    }
  }

  spark(x, y, z, color = 0xfff4d6, n = 8) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    let live = n;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat); m.userData.dispose = () => { if (--live <= 0) mat.dispose(); };
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2, sp = 4 + Math.random() * 4;
      const v = new THREE.Vector3(Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp);
      m.position.set(x, y, z);
      this.add(m, 0.35, (k, dt) => { m.position.addScaledVector(v, dt); v.multiplyScalar(0.9); m.scale.setScalar(1 - k); if (i === 0) mat.opacity = 1 - k; });
    }
  }

  // bronze shards that fly off the bell and stay on the floor
  shards(n = 30) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xc18a2c, metalness: 0.8, roughness: 0.35, flatShading: true, emissive: 0x3a1a04 });
    let live = n;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.shardGeo, mat); m.userData.dispose = () => { if (--live <= 0) mat.dispose(); };
      const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 6;
      const v = new THREE.Vector3(Math.cos(a) * sp, 4 + Math.random() * 5, Math.sin(a) * sp);
      m.position.set(Math.cos(a) * 1.5, 2.5, Math.sin(a) * 1.5); m.scale.setScalar(0.6 + Math.random());
      this.add(m, 8, (k, dt) => {
        if (m.position.y > 0.08) { m.position.addScaledVector(v, dt); v.y -= 18 * dt; m.rotation.x += dt * 6; m.rotation.z += dt * 4; }
        else { m.position.y = 0.08; v.set(0, 0, 0); }
        if (k > 0.85) m.scale.multiplyScalar(0.96);
      });
    }
  }

  projectile(from, to, color = 0xfff1b0, dur = 0.28) {
    const m = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color }));
    const a = from.clone(), b = to.clone();
    this.add(m, dur, (k) => { m.position.lerpVectors(a, b, k); m.position.y += Math.sin(k * Math.PI) * 0.8; });
  }

  slash(pos, color = 0xffffff) {
    const m = new THREE.Mesh(this.slashGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.copy(pos); m.position.y = 1;
    m.rotation.y = Math.random() * Math.PI * 2;
    this.add(m, 0.22, (k) => { m.material.opacity = 0.85 * (1 - k); m.scale.setScalar(1 + k * 0.4); });
  }

  // kind: 'me' (big red), 'ally' (small), 'gold' (Limit Break), or a CSS colour
  number(x, y, z, text, kind = 'ally', scale = null) {
    const style = kind === 'me' ? { c: '#ff4a3a', sc: 1.4 } : kind === 'ally' ? { c: '#ffd9cf', sc: 0.9 } : kind === 'gold' ? { c: '#ffd04d', sc: 2.4 } : { c: kind, sc: 1 };
    if (scale) style.sc = scale;
    const s = makeLabel(text, { color: style.c, bg: null, size: 72, scale: style.sc, stroke: 14 });
    const bx = s.scale.x, by = s.scale.y;
    s.position.set(x + (Math.random() - 0.5) * 0.8, y, z);
    this.add(s, 1.1, (k, dt) => {
      s.position.y += dt * 1.4;
      const pop = k < 0.11 ? 1.6 - (k / 0.11) * 0.6 : 1;
      s.scale.set(bx * pop, by * pop, 1);
      s.material.opacity = 1 - k * k;
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.update?.(k, dt);
      if (k >= 1) {
        this.scene.remove(it.obj);
        it.obj.userData.dispose?.();
        if (it.obj.material && !it.obj.userData.dispose) it.obj.material.dispose();
        this.items.splice(i, 1);
      }
    }
  }
}
