// Packs assets-src/audio/{sfx,orch}/*.mp3 into public/audio/{sfx,orch}.js (base64 map),
// because the artifact host only serves script/text files.
import fs from 'node:fs';
import path from 'node:path';
for (const pack of ['sfx', 'orch']) {
  const dir = path.join('assets-src/audio', pack);
  const map = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort()) map[f.replace('.mp3', '')] = fs.readFileSync(path.join(dir, f)).toString('base64');
  fs.writeFileSync(path.join('public/audio', pack + '.js'), 'export default ' + JSON.stringify(map) + ';\n');
  console.log(pack, Object.keys(map).length, 'samples', (fs.statSync(path.join('public/audio', pack + '.js')).size / 1024 | 0) + ' KB');
}

// music: one module per track, loaded only when needed
const mdir = 'assets-src/audio/music';
for (const f of fs.readdirSync(mdir).filter((f) => f.endsWith('.mp3'))) {
  const out = path.join('public/audio', 'music_' + f.replace('.mp3', '.js'));
  fs.writeFileSync(out, 'export default "' + fs.readFileSync(path.join(mdir, f)).toString('base64') + '";\n');
  console.log('music', f, (fs.statSync(out).size / 1024 | 0) + ' KB');
}
