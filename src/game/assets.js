import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CLASSES } from '../config.js';

const BASE = './models/';
const HEROES = ['knight', 'mage', 'barbarian', 'rogue'];
const PROPS = ['pillar_decorated', 'column', 'torch_lit', 'torch_mounted', 'banner_patternA_red', 'banner_patternB_yellow', 'barrel_large',
  'crates_stacked', 'rubble_large', 'rubble_half', 'candle_triple', 'chest_gold', 'barrier_column', 'sword_shield_broken', 'coin_stack_large', 'keg_decorated',
  'wall_arched', 'wall_archedwindow_open', 'wall_pillar', 'wall_broken', 'wall_cracked', 'stairs_wide', 'banner_shield_red', 'banner_triple_red', 'banner_thin_yellow', 'floor_foundation_allsides'];
const ACCESSORIES = {
  knight: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword', 'Knight_Helmet', 'Knight_Cape'],
  mage: ['Spellbook', 'Spellbook_open', '1H_Wand', '2H_Staff', 'Mage_Hat', 'Mage_Cape'],
  barbarian: ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', '2H_Axe', 'Mug', 'Barbarian_Hat', 'Barbarian_Cape'],
  rogue: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable', 'Rogue_Cape'],
};

const store = { gltf: {}, ready: false };

export async function loadAssets(onProgress) {
  const loader = new GLTFLoader();
  const files = [...HEROES, 'skeleton', 'skeleton_warrior', ...PROPS.map((p) => 'prop_' + p)];
  let done = 0;
  await Promise.all(files.map(async (f) => {
    try {
      // models ship as ES modules holding base64 GLB data (the host serves scripts, not .glb)
      const mod = await import(/* @vite-ignore */ new URL(BASE + f + '.js', document.baseURI).href);
      const bin = atob(mod.default);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      store.gltf[f] = await loader.parseAsync(bytes.buffer, '');
    } catch (e) {
      console.error('asset failed', f, String(e));
    }
    done++;
    onProgress?.(done / files.length);
  }));
  store.ready = true;
  window.__modelsLoaded = Object.keys(store.gltf).length + '/' + files.length;
}

function prepare(obj) {
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) { o.material = o.material.clone(); o.material.envMapIntensity = 0.6; }
    }
  });
  return obj;
}

// A fresh animated hero: { root, mixer, clips }
export function makeHero(cls) {
  const def = CLASSES[cls];
  const g = store.gltf[def.model];
  if (!g) return null;
  const root = prepare(SkeletonUtils.clone(g.scene));
  const acc = ACCESSORIES[def.model] || [];
  root.traverse((o) => {
    if (acc.includes(o.name)) o.visible = def.keep.includes(o.name);
  });
  const mixer = new THREE.AnimationMixer(root);
  const clips = {};
  for (const c of g.animations) clips[c.name] = c;
  return { root, mixer, clips };
}

export function makeSkeleton(kind = 'skeleton') {
  const g = store.gltf[kind] ?? store.gltf.skeleton;
  if (!g) return null;
  const root = prepare(SkeletonUtils.clone(g.scene));
  const mixer = new THREE.AnimationMixer(root);
  const clips = {};
  for (const c of g.animations) clips[c.name] = c;
  return { root, mixer, clips };
}

export function makeProp(name) {
  const g = store.gltf['prop_' + name];
  if (!g) return new THREE.Group();
  return prepare(g.scene.clone(true));
}

// Many copies of one prop as InstancedMesh (one draw call per sub-mesh). mats: THREE.Matrix4[]
export function makeInstanced(name, mats, { shadows = false } = {}) {
  const g = store.gltf['prop_' + name];
  const out = new THREE.Group();
  if (!g || !mats.length) return out;
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, mats.length);
    const local = o.matrixWorld.clone(), m = new THREE.Matrix4();
    mats.forEach((M, k) => im.setMatrixAt(k, m.multiplyMatrices(M, local)));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = shadows; im.receiveShadow = true;
    im.computeBoundingSphere();
    out.add(im);
  });
  return out;
}
