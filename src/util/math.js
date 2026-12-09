export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const angLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
// Compass: north is -Z. Angle measured from +X towards +Z (atan2(z, x)).
const W8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const W8_LONG = { N: 'North', NE: 'North-east', E: 'East', SE: 'South-east', S: 'South', SW: 'South-west', W: 'West', NW: 'North-west' };
export const compass = (x, z) => {
  const a = Math.atan2(z, x);
  const i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return W8[i];
};
export const compassLong = (x, z) => W8_LONG[compass(x, z)];
export const DIR4 = {
  N: { x: 0, z: -1, name: 'North' }, E: { x: 1, z: 0, name: 'East' },
  S: { x: 0, z: 1, name: 'South' }, W: { x: -1, z: 0, name: 'West' },
};
export const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };
export const fmtTime = (t) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
