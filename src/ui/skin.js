// HUD skin: Kenney "Fantasy UI Borders" frames (CC0), tinted brass at load, and game-icons.net
// skill icons (CC BY 3.0, Lorc / Delapouite / Carl Olsen), drawn as inline SVG.
import { FRAMES, ICONS } from './skin.gen.js';

function tint(uri, hex) {
  return new Promise((res) => {
    if (!uri) { res(null); return; }
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = hex; g.fillRect(0, 0, c.width, c.height);
      res(c.toDataURL());
    };
    img.onerror = () => res(null);
    img.src = uri;
  });
}

export async function applySkin() {
  const root = document.documentElement.style;
  const set = async (name, frame, col) => { const u = await tint(FRAMES[frame], col); if (u) root.setProperty(name, `url("${u}")`); };
  await Promise.all([
    set('--fr-brass', 'panel-border-007', '#d9a92b'),
    set('--fr-gold', 'panel-border-007', '#ffd04d'),
    set('--fr-dim', 'panel-border-030', '#8f6a5a'),
    set('--fr-cast', 'panel-border-014', '#e8a040'),
    set('--fr-party', 'panel-border-018', '#7a5f82'),
    set('--div', 'divider-fade-000', '#d9a92b'),
  ]);
  document.body.classList.add('skinned');
}

export function icon(id) {
  const d = ICONS[id];
  return d ? `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="${d}"/></svg>` : '';
}
