// Animated characters: party members (KayKit adventurers) and skeleton adds.
import * as THREE from 'three';
import { makeHero, makeSkeleton } from './assets.js';
import { makeLabel } from './fx.js';
import { CLASSES } from '../config.js';

const HERO_SCALE = 0.74;
const ringGeo = (() => { const g = new THREE.RingGeometry(0.42, 0.55, 32); g.rotateX(-Math.PI / 2); return g; })();
const shadowGeo = (() => { const g = new THREE.CircleGeometry(0.5, 24); g.rotateX(-Math.PI / 2); return g; })();
const bubbleGeo = new THREE.IcosahedronGeometry(0.95, 2);

function crownMesh() {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: 0xffd04d });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12, 1, true), m);
  g.add(band);
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 4), m);
    const a = (i / 5) * Math.PI * 2; s.position.set(Math.cos(a) * 0.28, 0.15, Math.sin(a) * 0.28); g.add(s);
  }
  return g;
}

export class Hero {
  constructor(scene, member) {
    this.scene = scene;
    this.member = member;
    this.cls = member.cls;
    this.group = new THREE.Group();
    const h = makeHero(member.cls);
    this.model = h?.root ?? new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9), new THREE.MeshStandardMaterial({ color: CLASSES[member.cls].color }));
    this.model.scale.setScalar(HERO_SCALE);
    this.mixer = h?.mixer;
    this.clips = h?.clips ?? {};
    this.actions = {};
    this.current = null;
    this.group.add(this.model);
    const col = new THREE.Color(CLASSES[member.cls].color);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthWrite: false }));
    this.ring.position.y = 0.06;
    this.group.add(this.ring);
    const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    sh.position.y = 0.04; this.group.add(sh);
    this.tag = makeLabel(member.name, { color: CLASSES[member.cls].color, scale: 0.75 });
    this.tag.position.y = 2.3;
    this.group.add(this.tag);
    this.crown = crownMesh(); this.crown.position.y = 2.85; this.crown.visible = false;
    this.group.add(this.crown);
    this.bubble = new THREE.Mesh(bubbleGeo, new THREE.MeshBasicMaterial({ color: 0x7dffc4, transparent: true, opacity: 0.22, depthWrite: false }));
    this.bubble.position.y = 0.8; this.bubble.visible = false;
    this.group.add(this.bubble);
    this.shield = null;
    this.pos = new THREE.Vector3(member.x ?? 0, 0, member.z ?? 6);
    this.target = this.pos.clone();
    this.rot = 0;
    this.targetRot = 0;
    this.down = false;
    this.flash = 0;
    this.attackT = 0;
    this.lockAnim = 0;
    this.speed = 0;
    this.group.position.copy(this.pos);
    scene.add(this.group);
    this.hopT = 0; this.hopDur = 0; this.hopH = 0;
    this._findWeapon(CLASSES[member.cls].keep[0]);
    this.play('Idle');
  }

  // the held weapon: its grip and tip in the model, for sword trails and projectile origins
  _findWeapon(name) {
    let w = null;
    this.model.traverse((o) => { if (!w && o.name === name) w = o; });
    this.weapon = w;
    this.tipL = new THREE.Vector3(); this.baseL = new THREE.Vector3();
    if (!w) return;
    const box = new THREE.Box3();
    w.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
    const size = box.getSize(new THREE.Vector3());
    const ax = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
    // the tip is the end of the long axis farthest from the grip (the node origin)
    const far = Math.abs(box.max[ax]) > Math.abs(box.min[ax]) ? box.max[ax] : box.min[ax];
    const c = box.getCenter(new THREE.Vector3());
    this.tipL.copy(c); this.tipL[ax] = far;
    this.baseL.copy(c); this.baseL[ax] = far * 0.25;
  }
  weaponTip(out = new THREE.Vector3()) {
    if (!this.weapon) return out.set(this.pos.x, 1.3, this.pos.z);
    this.weapon.updateWorldMatrix(true, false);
    return this.weapon.localToWorld(out.copy(this.tipL));
  }
  weaponBase(out = new THREE.Vector3()) {
    if (!this.weapon) return out.set(this.pos.x, 1, this.pos.z);
    return this.weapon.localToWorld(out.copy(this.baseL));
  }
  attachTrail(vfx, color) { this.trail = vfx.trail({ color, len: 14, life: 0.2 }); this.vfx = vfx; }
  swing(dur = 0.35) { this.trail?.start(dur); }
  // a procedural jump on top of the clip (leap attacks)
  hop(height, dur) { this.hopH = height; this.hopDur = dur; this.hopT = 0; }
  face(x, z, dur = 0.7) { this.faceRot = this.targetRot = Math.atan2(x - this.pos.x, z - this.pos.z); this.faceT = dur; }

  setCaller(on) { this.crown.visible = on; }
  setMe(on) {
    this.isMe = on;
    if (!on) return;
    this.ring.scale.setScalar(1.25);
  }
  // coloured ground aura for buffs (Rampart, Fury, ...); null hides it
  setAura(color) {
    if (!this.aura) {
      this.aura = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.aura.position.y = 0.08; this.group.add(this.aura);
    }
    this.aura.visible = color != null && !this.down;
    if (color != null) { this.aura.material.color.setHex(color); this.aura.scale.setScalar(1.7 + Math.sin(performance.now() / 160) * 0.12); }
  }
  // k: 1 right on the beat, falling to 0 just before the next one
  pulse(k) {
    if (!this.beatRing) return;
    const a = 1 - k; // 0 on the beat
    this.beatRing.scale.setScalar(1.25 + a * a * 1.6);
    this.beatRing.material.opacity = this.down ? 0 : 0.15 + 0.6 * (1 - a);
    this.ring.scale.setScalar(1.25 + (k > 0.85 ? (k - 0.85) * 1.4 : 0));
  }
  _collectMats() {
    if (this.mats) return this.mats;
    this.mats = [];
    this.model.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) { o.material = o.material.clone(); this.mats.push(o.material); } });
    return this.mats;
  }

  play(name, { fade = 0.18, once = false, lock = 0, speed = 1 } = {}) {
    if (!this.mixer) return;
    const clip = this.clips[name];
    if (!clip) return;
    if (this.current === name && !once) return;
    let a = this.actions[name];
    if (!a) { a = this.mixer.clipAction(clip); this.actions[name] = a; }
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.enabled = true;
    a.timeScale = speed;
    a.fadeIn(fade).play();
    const prev = this.current && this.actions[this.current];
    if (prev && prev !== a) prev.fadeOut(fade);
    this.current = name;
    if (lock) this.lockAnim = lock;
  }

  attack(targetPos, anim = null) {
    if (this.down || (this.lockAnim > 0.25 && !anim)) return;
    const def = CLASSES[this.cls];
    this.face(targetPos.x, targetPos.z);
    this.play(anim && this.clips[anim] ? anim : def.attack, { once: true, lock: 0.5, fade: 0.06 });
  }

  setDown(down) {
    if (down === this.down) return;
    this.down = down;
    if (down) this.play('Death_A', { once: true, fade: 0.1 });
    else this.play('Lie_StandUp', { once: true, lock: 0.9 });
  }

  hit(blocking = false) { this.flash = 1; if (!this.down && this.lockAnim <= 0) this.play(blocking && this.clips.Block_Hit ? 'Block_Hit' : Math.random() < 0.5 ? 'Hit_A' : 'Hit_B', { once: true, lock: 0.35, fade: 0.05 }); }
  cheer() { if (!this.down) this.play('Cheer', { fade: 0.2 }); }

  // local = driven directly; remote = smoothed towards target
  update(dt, { remote = false, moving = null } = {}) {
    if (remote) {
      const d = this.target.distanceTo(this.pos);
      if (d > 4) this.pos.copy(this.target);
      else this.pos.lerp(this.target, 1 - Math.exp(-14 * dt));
      this.speed = d / Math.max(dt, 1e-3);
    }
    this.group.position.copy(this.pos);
    if (this.faceT > 0) { this.faceT -= dt; if (!this.down) this.targetRot = this.faceRot; }
    let dr = ((this.targetRot - this.rot + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.rot += dr * (1 - Math.exp(-14 * dt));
    this.model.rotation.y = this.rot;
    this.lockAnim -= dt;
    const isMoving = moving ?? (this.speed > 0.6);
    if (!this.down && this.lockAnim <= 0) this.play(isMoving ? 'Running_A' : (this.cls === 'striker' ? '2H_Melee_Idle' : 'Idle'));
    this.mixer?.update(dt);
    if (this.hopDur > 0) {
      this.hopT += dt; const k = Math.min(1, this.hopT / this.hopDur);
      this.model.position.y = Math.sin(k * Math.PI) ** 0.8 * this.hopH;
      if (k >= 1) { this.hopDur = 0; this.model.position.y = 0; }
    }
    if (this.trail && (this.trail.on || this.trail.samples.length)) {
      this.group.updateMatrixWorld(true);
      this.trail.push(this.weaponBase(this._tb ||= new THREE.Vector3()), this.weaponTip(this._tt ||= new THREE.Vector3()));
    }
    if (this.flash > 0 || this.flashOn) {
      const mats = this._collectMats();
      for (const m of mats) { m.emissive.setRGB(1, 0.35, 0.3); m.emissiveIntensity = this.flash * 0.9; }
      this.flashOn = this.flash > 0;
    }
    this.flash = Math.max(0, this.flash - dt * 8);
    this.ring.material.opacity = this.down ? 0.3 : 0.95;
    this.tag.material.opacity = this.down ? 0.5 : 1;
    this.crown.rotation.y += dt * 1.5;
  }

  dispose() {
    this.scene.remove(this.group);
    this.tag.userData.dispose?.();
    if (this.trail) this.vfx.dropTrail(this.trail);
  }
}

export class Add {
  constructor(scene, add) {
    this.scene = scene;
    this.add = add;
    const s = makeSkeleton(add.kind);
    this.group = new THREE.Group();
    this.model = s?.root ?? new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.6), new THREE.MeshStandardMaterial({ color: 0xddd6c8 }));
    this.model.scale.setScalar(add.kind === 'skeleton_warrior' ? 1.05 : 0.85);
    this.mixer = s?.mixer; this.clips = s?.clips ?? {};
    this.group.add(this.model);
    const rg = new THREE.RingGeometry(0.5, 0.66, 28); rg.rotateX(-Math.PI / 2);
    this.ringMesh = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xb07dff, transparent: true, opacity: 0.9, depthWrite: false }));
    this.ringMesh.position.y = 0.05; this.group.add(this.ringMesh);
    this.flashK = 0;
    // hp bar
    this.bar = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.14), new THREE.MeshBasicMaterial({ color: 0x1e0f22, depthTest: false }));
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.1), new THREE.MeshBasicMaterial({ color: 0xb07dff, depthTest: false }));
    this.fill.position.z = 0.001; bg.renderOrder = 9; this.fill.renderOrder = 10;
    bg.scale.set(1.2, 1.6, 1); this.fill.scale.y = 1.6;
    this.bar.add(bg, this.fill); this.bar.position.y = 2.1;
    this.group.add(this.bar);
    scene.add(this.group);
    this.state = 'spawn';
    this.dead = false;
    this.deadT = 0;
    this.playClip(add.kind === 'skeleton_warrior' && this.clips.Skeletons_Awaken_Floor ? 'Skeletons_Awaken_Floor' : 'Spawn_Ground_Skeletons', true);
  }

  playClip(name, once = false) {
    if (!this.mixer || !this.clips[name]) return;
    this.mixer.stopAllAction();
    const a = this.mixer.clipAction(this.clips[name]);
    a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.play();
  }

  update(dt, pos, hpFrac, camera) {
    if (this.dead) { this.deadT += dt; this.mixer?.update(dt); if (this.deadT > 1.6) this.group.visible = false; return; }
    this.group.position.set(pos.x, 0, pos.z);
    this.model.rotation.y = Math.atan2(-pos.x, -pos.z);
    if (this.state === 'spawn' && pos.k > 0) { this.state = 'walk'; this.playClip('Walking_D_Skeletons'); }
    this.fill.scale.x = Math.max(0.001, hpFrac); this.fill.position.x = -0.53 * (1 - hpFrac);
    this.flashK = Math.max(0, this.flashK - dt * 10);
    this.ringMesh.material.color.setHex(this.flashK > 0 ? 0xffffff : 0xb07dff);
    this.ringMesh.scale.setScalar(1 + this.flashK * 0.4);
    this.bar.quaternion.copy(camera.quaternion);
    this.mixer?.update(dt);
  }

  flash() { this.flashK = 1; }
  die() { if (this.dead) return; this.ringMesh.visible = false; this.dead = true; this.bar.visible = false; this.playClip('Death_C_Skeletons', true); }
  dispose() { this.scene.remove(this.group); }
}
