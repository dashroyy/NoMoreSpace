// Shared little helpers for the critter designs.
import { lighten, darken, mix } from '../kit.js';

export const PI = Math.PI;
export { lighten, darken, mix };

// the z on an ellipsoid's front surface at (x, y), pulled in a touch so things sit in the skin
export const sz = (R, x = 0, y = 0, inset = 0.03) => R[2] * Math.sqrt(Math.max(0.05, 1 - Math.pow(x / R[0], 2) - Math.pow(y / R[1], 2))) - inset;

// four legs hanging from the hips
export function legs4(k, o) {
  const { x = 0.17, zf = 0.3, zb = -0.3, len = 0.4, r = 0.08, color, paw = color, claws, y = -0.02, out = false } = o;
  for (const [n, sx, z] of [['legFL', 1, zf], ['legFR', -1, zf], ['legBL', 1, zb], ['legBR', -1, zb]]) k.leg(k.hips, n, [sx * x, y, z], { len, r, color, paw, claws, out });
}

// make something on each side: fn(group, side), the group named earL/earR (or whatever names you give)
export function pair(k, parent, names, pos, fn, rot = [0, 0, 0]) {
  for (const side of [1, -1]) {
    const g = k.grp(parent, side > 0 ? names[0] : names[1], [pos[0] * side, pos[1], pos[2]], [rot[0], rot[1] * side, rot[2] * side]);
    fn(g, side);
  }
}

// a mouth anchor and a jaw for things that open their mouths
export function jaw(k, head, pos, size, color) {
  const j = k.grp(head, 'jaw', pos);
  k.ell(j, size, [0, 0, size[2] * 0.6], color);
  return j;
}
