// Player options (comfort, accessibility, graphics), stored in localStorage and read live by the game.
const KEY = 'callit.opts';
const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const OPT_DEFAULTS = {
  graphics: 'auto',      // auto | high | medium | low
  shake: reduce ? 0 : 1, // 0..1 screen shake
  camera: !reduce,       // cinematic camera moves and FOV punches
  hitstop: true,         // the freeze-frame on big hits
  flashes: reduce ? 'reduced' : 'full', // full | reduced | off
  voice: true,           // the Warden's spoken lines (captions always show)
  captionBox: false,     // a dark box behind boss lines
  hud: 1,                // HUD scale: 1 | 1.25 | 1.5
  patterns: false,       // colour-blind omens: stripes on damage areas, magenta-red
};
let stored = {};
try { stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { stored = {}; }
export const opts = { ...OPT_DEFAULTS, ...stored };
export function setOpt(k, v) {
  opts[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) { /* private mode */ }
  for (const fn of listeners) fn(k, v);
}
const listeners = [];
export const onOpt = (fn) => listeners.push(fn);
// how strong a full-screen flash may be
export const flashK = () => (opts.flashes === 'off' ? 0 : opts.flashes === 'reduced' ? 0.45 : 1);
