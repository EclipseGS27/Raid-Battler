// Strips unused animations from the CC0 KayKit packs and copies the props the arena uses.
// Run: node tools/optimize-assets.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, weld, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
await MeshoptEncoder.ready;
import fs from 'node:fs';
import path from 'node:path';

const SRC = '/home/claude/assets-src';
const OUT = path.resolve('public/models');
fs.mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const HERO_ANIMS = ['Idle', 'Running_A', 'Walking_A', 'Death_A', 'Death_A_Pose', 'Hit_A', 'Cheer', 'Dodge_Forward',
  'Spellcasting', 'Spellcast_Shoot', '1H_Melee_Attack_Chop', '2H_Melee_Attack_Chop', '1H_Ranged_Shoot', 'Block',
  'Lie_StandUp', 'Interact', '2H_Melee_Idle', 'Jump_Full_Short'];
const SKEL_ANIMS = ['Walking_D_Skeletons', 'Spawn_Ground_Skeletons', 'Death_C_Skeletons', 'Idle', 'Hit_A', 'Taunt'];

function dropStaticChannels(doc) {
  let n = 0;
  for (const a of doc.getRoot().listAnimations()) for (const ch of a.listChannels()) {
    const node = ch.getTargetNode(), path = ch.getTargetPath(), out = ch.getSampler().getOutput().getArray();
    const base = path === 'rotation' ? node.getRotation() : path === 'translation' ? node.getTranslation() : path === 'scale' ? node.getScale() : null;
    if (!base) continue;
    const k = base.length; let same = true;
    for (let i = 0; i < out.length && same; i++) if (Math.abs(out[i] - base[i % k]) > 1e-3) same = false;
    if (same) { const sm = ch.getSampler(); const i = sm.getInput(), o = sm.getOutput(); ch.dispose(); sm.dispose(); if (!o.listParents().some(p => p.propertyType === 'AnimationSampler')) o.dispose(); if (!i.listParents().some(p => p.propertyType === 'AnimationSampler')) i.dispose(); n++; }
  }
  for (const acc of doc.getRoot().listAccessors()) if (acc.listParents().every(pp => pp.propertyType === 'Root')) acc.dispose();
  return n;
}
async function character(src, name, keep) {
  const doc = await io.read(src);
  for (const a of doc.getRoot().listAnimations()) if (!keep.includes(a.getName())) { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(sm => { const i = sm.getInput(), o = sm.getOutput(); sm.dispose(); if (i && !i.listParents().some(p => p.propertyType === 'AnimationSampler')) i.dispose(); if (o && !o.listParents().some(p => p.propertyType === 'AnimationSampler')) o.dispose(); }); a.dispose(); }
  await doc.transform(resample({tolerance:0.002}));
  dropStaticChannels(doc);
  await doc.transform(dedup(), prune());
  for (const acc of doc.getRoot().listAccessors()) if (acc.listParents().every(pp => pp.propertyType === 'Root')) acc.dispose();
  const out = path.join(OUT, name + '.glb');
  await io.write(out, doc);
  console.log(name, Math.round(fs.statSync(out).size / 1024) + ' KB', doc.getRoot().listAnimations().map(a => a.getName()).length + ' anims');
}

const ADV = SRC + '/kaykit-adv/addons/kaykit_character_pack_adventures/Characters/gltf/';
for (const c of ['Knight', 'Mage', 'Barbarian', 'Rogue']) await character(ADV + c + '.glb', c.toLowerCase(), HERO_ANIMS);
await character(SRC + '/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons/Characters/gltf/Skeleton_Minion.glb', 'skeleton', SKEL_ANIMS);

// props
const PROPS = ['pillar_decorated', 'column', 'torch_lit', 'torch_mounted', 'banner_patternA_red', 'banner_patternB_yellow', 'barrel_large', 'crates_stacked',
  'rubble_large', 'rubble_half', 'candle_triple', 'chest_gold', 'barrier_column', 'sword_shield_broken', 'coin_stack_large', 'keg_decorated'];
const findFile = (dir, base) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { const r = findFile(p, base); if (r) return r; }
    else if (f.name === base + '.gltf.glb' || f.name === base + '.glb') return p;
  }
  return null;
};
for (const p of PROPS) {
  const f = findFile(SRC + '/KayKit-Dungeon-Remastered-1.0', p);
  if (!f) { console.log('missing', p); continue; }
  const doc = await io.read(f);
  await doc.transform(dedup(), weld(), prune());
  await io.write(path.join(OUT, 'prop_' + p + '.glb'), doc);
}
console.log('props done');

// The artifact host serves scripts but not .glb: wrap each model as an ES module.
for (const f of fs.readdirSync(OUT)) {
  if (!f.endsWith('.glb')) continue;
  const b64 = fs.readFileSync(path.join(OUT, f)).toString('base64');
  fs.writeFileSync(path.join(OUT, f.replace(/\.glb$/, '.js')), `export default "${b64}";\n`);
  fs.unlinkSync(path.join(OUT, f));
}
console.log('wrapped as js');
