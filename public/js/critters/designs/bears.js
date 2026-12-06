// The sitters and standers: Clover Bunny, Dam Beaver, Volt Monkey, Gum Koala, Bamboo Panda, Glacier Bear, Mountain
// Elephant (and what they grow into).
import { Kit } from '../kit.js';
import { PI, lighten, darken, mix, sz, legs4, pair, jaw } from './common.js';

// a clover: three hearts meeting in the middle
function clover(k, parent, pos, size, color, rot = [0, 0, 0]) {
  const g = k.grp(parent, null, pos, rot);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    k.shape(g, 'heart', size, [0, 0, 0.003 * i], i % 2 ? color : lighten(color, 0.12), { rot: [0, 0, a - Math.PI / 2], depth: 0.03, bevel: 0.008 });
  }
  return g;
}

// ---------------------------------------------------------------------------
// Clover Bunny -> Meadow Hare -> Clover King
// ---------------------------------------------------------------------------
export const bunny = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xf3efe0, 0xe6f0d2, 0xdcf2c4][S - 1];
    const LEAF = 0x5fd068;
    const PINK = 0xffb3c9;
    const GOLD = 0xffd23f;
    const sq = k.squash;
    k.ell(sq, [0.45, 0.45, 0.41], [0, 0.48, -0.02], FUR, { out: true, cast: true });
    k.ell(sq, [0.31, 0.32, 0.22], [0, 0.44, 0.26], lighten(FUR, 0.4));
    for (const side of [1, -1]) {
      const g = k.grp(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.22, 0.14, 0.02]);
      k.ell(g, [0.12, 0.07, 0.22], [0, -0.07, 0.12], FUR, { out: true });
    }
    const head = k.grp(sq, 'head', [0, 0.98, 0.08]);
    const HR = [0.36, 0.32, 0.33];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    for (const side of [1, -1]) k.ell(head, [0.13, 0.11, 0.11], [side * 0.15, -0.11, 0.2], lighten(FUR, 0.3));
    k.ell(head, [0.04, 0.03, 0.03], [0, -0.04, sz(HR, 0, -0.04, 0.0)], 0xff7d9a);
    k.smile(head, [0, -0.1, sz(HR, 0, -0.1, 0.0) - 0.02], 0.06);
    k.eyes(head, { x: 0.14, y: 0.07, z: sz(HR, 0.14, 0.07), r: 0.07, toe: 0.3, color: S === 3 ? 0x7dff9a : 0x2a1a20, glow: S === 3 });
    k.cheeks(head, { x: 0.23, y: -0.06, z: sz(HR, 0.23, -0.06) - 0.02, r: 0.05 });
    k.name(k.grp(head, null, [0, -0.04, 0.34]), 'muzzle');
    const el = [0.27, 0.33, 0.4][S - 1];
    pair(k, head, ['earL', 'earR'], [0.15, 0.22, -0.04], (g, side) => {
      k.ell(g, [0.14, el, 0.06], [0, el, 0], FUR, { out: true });
      k.ell(g, [0.085, el * 0.78, 0.035], [0, el * 0.95, 0.035], PINK);
      clover(k, g, [0, el * 2 - 0.02, 0.03], 0.17, LEAF);
    }, [0, 0, -0.2]);
    // fists: leaf-green mitts for a brawler
    for (const side of [1, -1]) {
      const a = k.grp(sq, side > 0 ? 'armL' : 'armR', [side * 0.34, 0.66, 0.1], [0, 0, -side * 0.15]);
      k.ell(a, [0.07, 0.14, 0.07], [0, -0.1, 0], FUR, { out: true });
      k.ell(a, [0.12 + 0.015 * S, 0.12 + 0.015 * S, 0.12 + 0.015 * S], [0, -0.26, 0.03], LEAF, { out: true });
      if (S >= 2) for (let i = 0; i < 2; i++) k.torus(a, 0.085, 0.022, [0, -0.06 - i * 0.07, 0], 0x3fae52, { rot: [PI / 2, 0, 0] });
      if (S === 3) for (let i = 0; i < 3; i++) k.cone(a, 0.025, 0.1, [(i - 1) * 0.05, -0.28, 0.14], 0x2f8a3e, { rot: [PI / 2, 0, 0], seg: 5 });
    }
    const tail = k.grp(sq, 'tail', [0, 0.24, -0.4]);
    k.puff(tail, 0.13, [0, 0, 0], 0xffffff, 4);
    if (S >= 2) {
      // a scarf of leaves
      k.around(7, (i, a) => k.shape(head, 'leaf', [0.1, 0.2], [Math.cos(a) * 0.27, -0.28, Math.sin(a) * 0.25 - 0.02], i % 2 ? LEAF : 0x3fae52, { rot: [0.2, -a + PI / 2, PI * 0.9], depth: 0.03 }), 0, PI * 2);
    }
    if (S === 3) {
      const crown = k.grp(head, 'crest', [0, 0.3, 0.02]);
      k.shape(crown, 'crown', [0.34, 0.2], [0, 0, 0], GOLD, { glow: true, depth: 0.06, bevel: 0 });
      k.shape(crown, 'crown', [0.34, 0.2], [0, 0, 0], GOLD, { glow: true, depth: 0.06, bevel: 0, rot: [0, PI / 2, 0] });
      clover(k, crown, [0, 0.07, 0.17], 0.13, LEAF, [-0.2, 0, 0]);
      // a cape of big leaves
      for (let i = -1; i <= 1; i++) k.shape(sq, 'leaf', [0.3, 0.7], [i * 0.26, 0.82, -0.34], i === 0 ? 0x4ec25f : 0x3fae52, { rot: [-0.25, i * 0.4, PI + i * 0.2], depth: 0.03 });
      for (const [r, y, ph] of [[0.8, 0.6, 0], [0.8, 0.8, 2.1], [0.8, 0.45, 4.2]]) k.circle(sq, k.shape(null, 'petal', 0.14, [0, 0, 0], 0xffd1e6, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.7, ph);
    }
    return k.finish({ gait: 'hop', attack: 'swipe', hopH: 0.5, rate: 9, wag: 4, size: 0.98, stageScale: [1, 1.14, 1.3], voice: ['squeak', 1.4] });
  },
};

// ---------------------------------------------------------------------------
// Dam Beaver -> Dam Lord -> River Titan
// ---------------------------------------------------------------------------
export const beaver = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0x9b6a3a, 0x8a5a2e, 0x6f4a28][S - 1];
    const BEL = 0xe8c89a;
    const TAILC = 0x4a3322;
    const WATER = 0x4fb3ff;
    const WOOD = 0xc89a6a;
    k.hips.position.y = 0.26;
    const sq = k.squash;
    for (const side of [1, -1]) k.leg(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.17, 0, 0.02], { len: 0.26, r: 0.09, color: FUR, paw: darken(FUR, 0.2), footW: 1.2, footL: 2.2, out: true });
    k.ell(sq, [0.42, 0.46, 0.4], [0, 0.4, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.3, 0.34, 0.2], [0, 0.36, 0.26], BEL);
    const head = k.grp(sq, 'head', [0, 0.88, 0.06]);
    const HR = [0.34, 0.3, 0.32];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.17, 0.12, 0.14], [0, -0.1, 0.22], BEL);
    k.ell(head, [0.06, 0.045, 0.04], [0, -0.03, 0.34], 0x2a1a1a);
    for (const x of [0.032, -0.032]) k.box(head, [0.05, 0.1, 0.035], [x, -0.2, 0.31], 0xfffaf0, { out: false });
    k.eyes(head, { x: 0.14, y: 0.09, z: sz(HR, 0.14, 0.09), r: 0.06, toe: 0.4, color: S === 3 ? 0x9fe9ff : 0x2a1a10, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.1, 0.36]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.24, 0.2, -0.04], (g) => k.ell(g, [0.08, 0.08, 0.04], [0, 0.02, 0], darken(FUR, 0.2)), [0, 0, -0.4]);
    // a log held across the chest
    k.cyl(sq, 0.11, 0.11, 0.86, [0.43, 0.5, 0.38], WOOD, { rot: [0, 0, PI / 2], out: true });
    k.ell(sq, [0.02, 0.1, 0.1], [-0.435, 0.5, 0.38], 0xe8c89a);
    k.ell(sq, [0.02, 0.1, 0.1], [0.435, 0.5, 0.38], 0xe8c89a);
    for (const side of [1, -1]) {
      const a = k.grp(sq, side > 0 ? 'armL' : 'armR', [side * 0.36, 0.66, 0.1], [0.9, 0, -side * 0.2]);
      k.ell(a, [0.08, 0.15, 0.08], [0, -0.1, 0], FUR, { out: true });
      k.ell(a, 0.09, [0, -0.24, 0], darken(FUR, 0.2));
    }
    // the paddle tail
    const tail = k.grp(sq, 'tail', [0, 0.14, -0.4]);
    k.ell(tail, [0.2 + 0.03 * S, 0.045, 0.34 + 0.05 * S], [0, 0.02, -0.28], TAILC, { rot: [-0.3, 0, 0], out: true });
    for (let i = 0; i < 3; i++) k.ell(tail, [0.13 - i * 0.02, 0.012, 0.03], [0, 0.07 - i * 0.03, -0.18 - i * 0.14], lighten(TAILC, 0.25), { rot: [-0.3, 0, 0] });
    // drops of water that follow it about
    k.circle(sq, k.drop(null, 0.14, [0, 0, 0], WATER, { glow: true, opacity: 0.9 }), 0.7, 0.3, 1.5, 0);
    k.circle(sq, k.drop(null, 0.11, [0, 0, 0], 0xbfe9ff, { glow: true, opacity: 0.9 }), 0.7, 0.55, 1.5, 3.1);
    if (S >= 2) {
      // a woven helmet of sticks, and log shoulder-pads
      k.ell(head, [0.36, 0.2, 0.34], [0, 0.2, -0.02], 0x8a5a2e, { out: true });
      for (const [x, z, r] of [[-0.18, 0.1, 0.4], [0.05, -0.12, -0.3], [0.2, 0.06, 0.2]]) k.cyl(head, 0.025, 0.03, 0.5, [x, 0.14, z], WOOD, { rot: [0.2, r, PI / 2 - 0.2], seg: 6 });
      for (const side of [1, -1]) k.cyl(sq, 0.1, 0.1, 0.3, [side * 0.38, 0.72, 0.0], WOOD, { rot: [PI / 2, 0, side * 0.4], out: true });
    }
    if (S === 3) {
      // a waterfall for a cape and a water-wheel on the back
      k.box(sq, [0.8, 1.0, 0.05], [0, 0.45, -0.42], WATER, { opacity: 0.5, rough: 0.2 });
      k.box(sq, [0.7, 0.9, 0.03], [0, 0.45, -0.46], 0xbfe9ff, { opacity: 0.4, rough: 0.2 });
      const wheel = k.grp(sq, 'crest', [0, 0.62, -0.5]);
      k.torus(wheel, 0.3, 0.035, [0, 0, 0], 0x7a5a3a, {});
      for (let i = 0; i < 6; i++) k.cyl(wheel, 0.02, 0.025, 0.3, [0, 0, 0], 0x7a5a3a, { rot: [0, 0, (i / 6) * PI * 2], seg: 5 });
      k.spin.push({ obj: wheel, axis: 'z', speed: 1.2 });
      for (const side of [1, -1]) k.around(4, (i, a) => k.cone(head, 0.03, 0.2 + (i % 2) * 0.06, [Math.cos(a) * 0.14 + side * 0.0, 0.34, Math.sin(a) * 0.12 - 0.02], i % 2 ? 0x7ac05a : 0x8a7a4a, { seg: 5 }), 0, PI * 2);
    }
    return k.finish({ gait: 'waddle', attack: 'slam', rate: 9, wag: 2.4, size: 1.0, stageScale: [1, 1.15, 1.32], voice: ['chatter', 0.8] });
  },
};

// ---------------------------------------------------------------------------
// Volt Monkey -> Storm Ape -> Tempest Kong
// ---------------------------------------------------------------------------
export const monkey = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0x35b6c9, 0x2f9fc0, 0x2a7fb8][S - 1];
    const FACE = 0xf6e0b8;
    const BOLT = 0xffe14d;
    const SPARK = 0x7fe0ff;
    k.hips.position.y = 0.3;
    const sq = k.squash;
    sq.rotation.x = 0.04 + 0.05 * (S - 1);
    for (const side of [1, -1]) k.leg(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.15, 0, 0], { len: 0.3, r: 0.07 + 0.02 * S, color: FUR, paw: FACE, footW: 1.4, footL: 2 });
    const BR = [[0.3, 0.38, 0.28], [0.36, 0.42, 0.3], [0.46, 0.46, 0.36]][S - 1];
    k.ell(sq, BR, [0, 0.42, 0], FUR, { out: true, cast: true });
    k.ell(sq, [BR[0] * 0.7, BR[1] * 0.7, 0.14], [0, 0.4, BR[2] * 0.7], lighten(FUR, 0.45));
    const head = k.grp(sq, 'head', [0, 0.42 + BR[1] + 0.12, 0.04]);
    const HR = [0.3, 0.27, 0.27];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.22, 0.18, 0.1], [0, -0.04, 0.17], FACE);
    k.ell(head, [0.13, 0.09, 0.08], [0, -0.1, 0.24], lighten(FACE, 0.1));
    k.ell(head, [0.04, 0.03, 0.03], [0, -0.07, 0.31], 0x3a2030);
    jaw(k, head, [0, -0.16, 0.12], [0.1, 0.035, 0.1], lighten(FACE, 0.1));
    k.eyes(head, { x: 0.1, y: 0.05, z: sz([0.22, 0.18, 0.27], 0.1, 0.05) + 0.02, r: 0.062, toe: 0.3, color: S === 3 ? SPARK : 0x2a1a20, glow: S === 3 });
    if (S >= 2) k.brows(head, { x: 0.1, y: 0.13, z: 0.26, w: 0.09, angle: 0.5 });
    k.name(k.grp(head, null, [0, -0.1, 0.32]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.3, 0.04, -0.02], (g) => {
      k.ell(g, [0.12, 0.12, 0.05], [0.03, 0, 0], FUR, { out: true });
      k.ell(g, [0.075, 0.075, 0.03], [0.03, 0, 0.03], BOLT, { emissive: BOLT, ei: 0.4 });
    });
    for (const side of [1, -1]) k.surf(head, [0, 0, 0], HR, side * 1.05, -0.1, [0.09, 0.12], BOLT, { shape: 'zig', glow: true, spin: side * 0.4 });
    // long arms
    const AL = [0.46, 0.5, 0.58][S - 1];
    for (const side of [1, -1]) {
      const a = k.grp(sq, side > 0 ? 'armL' : 'armR', [side * (BR[0] + 0.02), 0.42 + BR[1] * 0.65, 0.04], [0, 0, -side * 0.12]);
      k.arm(a, null, [0, 0, 0], { len: AL, r: 0.065 + 0.02 * S, color: FUR, paw: FACE, out: true });
      if (S === 3) {
        k.circle(a, k.bolt(null, 0.2, [0, 0, 0], SPARK, { single: true }), 0.18, -AL, 6, side);
        k.circle(a, k.bolt(null, 0.16, [0, 0, 0], BOLT, { single: true }), 0.2, -AL, 6, side + 3);
      }
    }
    // a long curly tail with a bolt on the end
    const tail = k.grp(sq, 'tail', [0, 0.24, -BR[2] * 0.9]);
    k.tube(tail, `monkey-tail-${S}`, [[0, 0, 0], [0, -0.04, -0.28], [0, 0.22, -0.5], [0, 0.5, -0.42], [0, 0.6, -0.22]], 0.05, 0.035, [0, 0, 0], FUR, { seg: 14 });
    k.bolt(tail, 0.32, [0, 0.64, -0.2], BOLT, { rot: [0.5, 0, 0] });
    if (S >= 2) {
      k.surf(sq, [0, 0.42, 0], BR, 0, 0.4, [0.2, 0.3], BOLT, { shape: 'bolt', glow: true });
      const sp = S === 2 ? 5 : 8;
      k.around(sp, (i, a) => k.cone(sq, 0.07, 0.2 + 0.04 * S, [Math.sin(a) * BR[0] * 0.9, 0.42 + BR[1] * 0.85, -0.05 + Math.cos(a) * 0.1], SPARK, { seg: 5, rot: [0, 0, -Math.sin(a) * 0.9], emissive: SPARK, ei: 0.7 }), -1.2, 2.4);
    }
    if (S === 3) {
      const cr = k.grp(head, 'crest', [0, 0.3, -0.02]);
      k.around(5, (i, a) => k.bolt(cr, 0.34 + (i % 2) * 0.1, [(i - 2) * 0.1, 0, 0], i % 2 ? BOLT : SPARK, { single: true, rot: [0, 0, (i - 2) * 0.3] }));
    }
    return k.finish({ gait: 'waddle', attack: 'spit', rate: 11, wag: 4, size: 1.0, stageScale: [1, 1.14, 1.3], voice: ['chatter', 1.3] });
  },
};

// ---------------------------------------------------------------------------
// Gum Koala -> Elder Koala -> Great Gum Guardian
// ---------------------------------------------------------------------------
export const koala = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xaab2bd, 0xa0a9b8, 0x8f9aa6][S - 1];
    const BEL = 0xe8ecf0;
    const LEAF = 0x6cc46a;
    const BARK = 0x6a4a34;
    const AMBER = 0xffb52e;
    const sq = k.squash;
    k.ell(sq, [0.42, 0.44, 0.4], [0, 0.46, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.3, 0.32, 0.2], [0, 0.42, 0.26], BEL);
    for (const side of [1, -1]) {
      const g = k.grp(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.24, 0.16, 0.08]);
      k.ell(g, [0.14, 0.1, 0.22], [0, -0.08, 0.12], FUR, { out: true });
    }
    const head = k.grp(sq, 'head', [0, 0.98, 0.05]);
    const HR = [0.36, 0.32, 0.32];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.1, 0.14, 0.08], [0, -0.01, 0.3], 0x2a2430);
    k.smile(head, [0, -0.17, 0.29], 0.07);
    const eyes = k.eyes(head, { x: 0.15, y: 0.08, z: sz(HR, 0.15, 0.08), r: 0.05, toe: 0.4, color: S === 3 ? AMBER : 0x1b1424, glow: S === 3 });
    for (const e of eyes) e.scale.y = 0.6; // always a bit sleepy
    k.name(k.grp(head, null, [0, -0.1, 0.34]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.32, 0.2, -0.04], (g) => {
      k.ell(g, [0.2, 0.2, 0.09], [0.02, 0, 0], FUR, { out: true });
      k.ell(g, [0.13, 0.13, 0.05], [0.02, 0, 0.05], BEL);
    });
    // hugging a gum branch
    for (const side of [1, -1]) {
      const a = k.grp(sq, side > 0 ? 'armL' : 'armR', [side * 0.36, 0.7, 0.12], [1.0, 0, -side * 0.25]);
      k.ell(a, [0.08, 0.16, 0.08], [0, -0.1, 0], FUR, { out: true });
      k.ell(a, 0.09, [0, -0.25, 0], darken(FUR, 0.2));
    }
    k.tube(sq, 'koala-branch', [[-0.4, 0.3, 0.46], [-0.1, 0.4, 0.5], [0.2, 0.46, 0.46], [0.46, 0.6, 0.4]], 0.04, 0.025, [0, 0, 0], BARK, { seg: 8 });
    for (const [x, y, z, r] of [[-0.3, 0.34, 0.5, 0.5], [0.0, 0.44, 0.52, -0.3], [0.3, 0.52, 0.46, 0.6], [0.46, 0.66, 0.42, 0.2]]) k.shape(sq, 'leaf', [0.1, 0.24], [x, y, z], LEAF, { rot: [0.3, r, r * 2], depth: 0.025 });
    const tail = k.grp(sq, 'tail', [0, 0.2, -0.38]);
    k.ell(tail, 0.08, [0, 0, 0], FUR);
    if (S >= 2) {
      for (const [x, y] of [[-0.1, -0.2], [0.0, -0.26], [0.1, -0.2]]) k.ell(head, [0.11, 0.1, 0.09], [x, y, 0.2], 0xf5f7fa);
      k.around(5, (i, a) => k.shape(head, 'leaf', [0.1, 0.22], [Math.cos(a) * 0.16, 0.3, Math.sin(a) * 0.12 - 0.04], i % 2 ? LEAF : 0x4fae52, { rot: [-0.4 * Math.cos(a), 0, -a + 0.2], depth: 0.03 }), 0, PI * 2);
    }
    if (S === 3) {
      // bark armour and a tree growing from its back
      for (const side of [1, -1]) k.rock(sq, [0.18, 0.12, 0.2], [side * 0.34, 0.74, 0.0], BARK, { out: true });
      k.rock(sq, [0.2, 0.2, 0.08], [0, 0.46, 0.34], BARK);
      k.crystal(sq, 0.07, 0.16, [0, 0.46, 0.4], AMBER, {});
      k.cyl(sq, 0.06, 0.1, 0.62, [0.0, 0.7, -0.3], BARK, { seg: 7, rot: [-0.15, 0, 0], out: true });
      for (const [x, y, z, r] of [[0, 1.38, -0.38, 0.3], [-0.2, 1.26, -0.34, 0.2], [0.2, 1.3, -0.4, 0.2]]) k.ell(sq, [r, r * 0.8, r], [x, y, z], 0x4fae52, { out: true });
      for (const [r, y, ph] of [[0.85, 0.5, 0], [0.85, 0.8, 2.1], [0.85, 0.35, 4.2]]) k.circle(sq, k.shape(null, 'leaf', 0.18, [0, 0, 0], 0x7ae07a, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.3, ph);
    }
    return k.finish({ gait: 'waddle', attack: 'slam', rate: 7, wag: 1, size: 1.0, stageScale: [1, 1.14, 1.3], voice: ['grunt', 0.85] });
  },
};

// ---------------------------------------------------------------------------
// Bamboo Panda -> Jade Panda -> Celestial Panda
// ---------------------------------------------------------------------------
export const panda = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const WHITE = [0xfdfdfb, 0xf4fff6, 0xf0f0ff][S - 1];
    const BLK = 0x2a2530;
    const JADE = 0x3fd3a0;
    const BAM = 0x7fcf6a;
    const COSMIC = 0xa07bff;
    const sq = k.squash;
    k.ell(sq, [0.46, 0.46, 0.42], [0, 0.5, 0], WHITE, { out: true, cast: true });
    for (const side of [1, -1]) {
      const g = k.grp(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.27, 0.18, 0.1]);
      k.ell(g, [0.16, 0.12, 0.23], [0, -0.1, 0.12], BLK, { out: true });
    }
    const head = k.grp(sq, 'head', [0, 1.08, 0.05]);
    const HR = [0.4, 0.35, 0.34];
    k.ell(head, HR, [0, 0, 0], WHITE, { out: true, cast: true });
    pair(k, head, ['earL', 'earR'], [0.3, 0.3, -0.04], (g) => k.ell(g, [0.13, 0.13, 0.07], [0, 0.03, 0], BLK, { out: true }));
    for (const side of [1, -1]) {
      const p = k.ell(head, [0.1, 0.13, 0.05], [side * 0.16, 0.05, sz(HR, 0.16, 0.05) - 0.01], BLK, { emissive: S === 3 ? COSMIC : 0, ei: 0.5 });
      p.rotation.z = -side * 0.5;
      p.rotation.y = side * 0.3;
    }
    k.eyes(head, { x: 0.16, y: 0.05, z: sz(HR, 0.16, 0.05) + 0.02, r: 0.045, toe: 0.3, color: S === 3 ? 0xffffff : 0xffffff, sclera: null, glow: true, shine: false });
    k.ell(head, [0.14, 0.1, 0.1], [0, -0.1, 0.25], 0xf3efe6);
    k.ell(head, [0.05, 0.035, 0.03], [0, -0.05, 0.34], BLK);
    k.smile(head, [0, -0.13, 0.33], 0.06);
    jaw(k, head, [0, -0.17, 0.12], [0.09, 0.03, 0.1], 0xf3efe6);
    k.name(k.grp(head, null, [0, -0.1, 0.36]), 'muzzle');
    for (const side of [1, -1]) {
      const a = k.grp(sq, side > 0 ? 'armL' : 'armR', [side * 0.4, 0.68, 0.12], [0.7, 0, -side * 0.35]);
      k.ell(a, [0.11, 0.2, 0.11], [0, -0.13, 0], BLK, { out: true });
      if (S >= 2) k.torus(a, 0.11, 0.03, [0, -0.1, 0], JADE, { rot: [PI / 2, 0, 0], emissive: JADE, ei: 0.4 });
    }
    const tail = k.grp(sq, 'tail', [0, 0.2, -0.4]);
    k.ell(tail, 0.07, [0, 0, 0], WHITE);
    // a bamboo staff held in front
    const staff = k.grp(sq, null, [0.46, 0.0, 0.34], [0, 0, 0.05]);
    k.cyl(staff, 0.032, 0.036, 1.3 + 0.1 * S, [0, 0, 0], BAM, { seg: 8, out: true });
    for (const y of [0.3, 0.7, 1.1]) k.torus(staff, 0.04, 0.01, [0, y, 0], 0x5aa84a, { rot: [PI / 2, 0, 0] });
    for (const [y, r, s] of [[1.3 + 0.1 * S, 0.6, 0.12], [1.3 + 0.1 * S, -0.6, 0.12], [1.2 + 0.1 * S, 0.1, 0.1]]) k.shape(staff, 'leaf', [s, s * 2.2], [0, y, 0], 0x5fd068, { rot: [0, 0, r], depth: 0.02 });
    if (S >= 2) {
      k.torus(sq, 0.1, 0.025, [0, 0.62, 0.42], JADE, { emissive: JADE, ei: 0.6 });
      k.cyl(sq, 0.07, 0.07, 0.02, [0, 0.52, 0.43], JADE, { rot: [PI / 2, 0, 0], emissive: JADE, ei: 0.6 });
      for (const [x, h] of [[-0.2, 0.9], [0.0, 1.2], [0.2, 0.8]]) {
        k.cyl(sq, 0.03, 0.034, h, [x, 0.5, -0.46], BAM, { seg: 7 });
        k.shape(sq, 'leaf', [0.1, 0.22], [x, 0.5 + h, -0.46], 0x5fd068, { rot: [0, 0, 0.5], depth: 0.02 });
      }
    }
    if (S === 3) {
      // a halo of yin and yang, and bamboo leaves drifting round
      const halo = k.grp(head, 'crest', [0, 0.1, -0.3]);
      k.torus(halo, 0.62, 0.03, [0, 0, 0], 0xffffff, { glow: true, add: true, opacity: 0.85 });
      k.ell(halo, [0.2, 0.2, 0.03], [0, 0.0, 0], 0xffffff, { emissive: 0xffffff, ei: 1 });
      k.ell(halo, [0.1, 0.1, 0.04], [0, 0.1, 0.01], BLK);
      k.ell(halo, [0.1, 0.1, 0.04], [0, -0.1, 0.01], 0xffffff, { emissive: 0xffffff, ei: 1 });
      k.spin.push({ obj: halo, axis: 'z', speed: 0.5 });
      for (const [r, y, ph] of [[0.9, 0.6, 0], [0.9, 0.9, 2.1], [0.9, 0.45, 4.2]]) k.circle(sq, k.shape(null, 'leaf', 0.2, [0, 0, 0], 0x7ae07a, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.4, ph);
    }
    return k.finish({ gait: S === 3 ? 'float' : 'waddle', attack: 'spit', hover: S === 3 ? 0.35 : 0, bob: 0.06, rate: 8, wag: 1, size: 1.08, stageScale: [1, 1.12, 1.26], voice: ['bleat', 0.8] });
  },
};

// ---------------------------------------------------------------------------
// Glacier Bear -> Iceberg Bear -> Glacier Colossus
// ---------------------------------------------------------------------------
export const polar = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xeaf6ff, 0xdcefff, 0xd0e6ff][S - 1];
    const ICE = 0x7fe6ff;
    const ICE2 = 0xbff4ff;
    const H = 0.42;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.38, 0.34, 0.66];
    legs4(k, { x: 0.22, zf: 0.38, zb: -0.38, len: H, r: 0.13, color: FUR, paw: lighten(FUR, 0.1), claws: ICE });
    k.ell(sq, B, [0, 0.08, 0], FUR, { out: true, cast: true });
    const head = k.grp(sq, 'head', [0, 0.28, 0.7]);
    const HR = [0.3, 0.26, 0.3];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.15, 0.12, 0.22], [0, -0.07, 0.25], lighten(FUR, 0.1));
    k.ell(head, [0.06, 0.045, 0.04], [0, -0.03, 0.46], 0x1a1a24);
    jaw(k, head, [0, -0.13, 0.18], [0.1, 0.035, 0.18], lighten(FUR, 0.1));
    k.eyes(head, { x: 0.13, y: 0.07, z: sz(HR, 0.13, 0.07), r: 0.05, toe: 0.4, color: S === 3 ? 0xffffff : 0x1b1424, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.06, 0.5]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.2, 0.22, -0.06], (g) => k.ell(g, [0.07, 0.07, 0.04], [0, 0.02, 0], FUR, { out: true }));
    const tail = k.grp(sq, 'tail', [0, 0.14, -0.66]);
    k.ell(tail, 0.07, [0, 0, 0], FUR);
    // ice grows out of its back and shoulders
    const set = [
      [[0.0, 0.4, 0.26, 0.2], [0.2, 0.34, 0.0, 0.14]],
      [[0.0, 0.4, 0.3, 0.3], [-0.2, 0.36, 0.0, 0.22], [0.2, 0.36, -0.2, 0.24], [0.0, 0.38, -0.3, 0.2], [0.18, 0.36, 0.25, 0.18]],
      [[0.0, 0.4, 0.34, 0.44], [-0.22, 0.38, 0.1, 0.34], [0.22, 0.38, 0.1, 0.34], [0.0, 0.4, -0.12, 0.36], [-0.2, 0.36, -0.34, 0.28], [0.2, 0.36, -0.34, 0.28], [0.0, 0.38, -0.5, 0.24]],
    ][S - 1];
    set.forEach(([x, y, z, h], i) => k.crystal(sq, 0.07 + 0.025 * S, h, [x, y, z], i % 2 ? ICE : ICE2, { rot: [0.08 * i, 0, (x >= 0 ? -1 : 1) * 0.2] }));
    if (S >= 2) k.rock(sq, [0.3, 0.1, 0.36], [0, 0.4, 0.0], 0xcfe9ff, { opacity: 1, rough: 0.2 });
    if (S === 3) {
      for (const side of [1, -1]) for (let i = 0; i < 3; i++) k.crystal(sq, 0.07, 0.24 + i * 0.05, [side * (0.34 + i * 0.03), 0.36 + i * 0.01, 0.5 - i * 0.12], ICE, { rot: [0, 0, -side * 0.6] });
      for (let i = 0; i < 5; i++) k.crystal(head, 0.05, 0.2 + (i % 2) * 0.08, [(i - 2) * 0.1, 0.26, -0.04], ICE2, { rot: [0, 0, (i - 2) * 0.2] });
      for (const [r, y, ph] of [[0.95, 0.5, 0], [0.95, 0.75, 2.1], [0.95, 0.35, 4.2]]) k.circle(sq, k.shape(null, 'star', 0.2, [0, 0, 0], ICE2, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.4, ph);
    }
    return k.finish({ gait: 'stomp', attack: 'slam', rate: 8, size: 1.12, stageScale: [1, 1.13, 1.28], voice: ['growl', 0.55] });
  },
};

// ---------------------------------------------------------------------------
// Mountain Elephant -> Tectonic Elephant -> World Mammoth
// ---------------------------------------------------------------------------
export const elephant = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const STONE = [0x8c96a8, 0x7c8698, 0x6b4f3a][S - 1];
    const TUSK = 0xf2e4c8;
    const MOSS = 0x6fcf6a;
    const CRY = 0xff9d3c;
    const LAVA = 0xff6a1a;
    const H = 0.4;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.46, 0.42, 0.6];
    legs4(k, { x: 0.25, zf: 0.34, zb: -0.34, len: H, r: 0.15, color: STONE, paw: darken(STONE, 0.12) });
    k.ell(sq, B, [0, 0.1, 0], STONE, { out: true, cast: true });
    const head = k.grp(sq, 'head', [0, 0.3, 0.6]);
    const HR = [0.37, 0.35, 0.33];
    k.ell(head, HR, [0, 0, 0], STONE, { out: true, cast: true });
    k.eyes(head, { x: 0.2, y: 0.08, z: sz(HR, 0.2, 0.08), r: 0.05, toe: 0.5, color: S === 3 ? 0xffffff : 0x1b1424 });
    k.brows(head, { x: 0.2, y: 0.16, z: sz(HR, 0.2, 0.16) - 0.02, w: 0.08, angle: 0.4 });
    const trunk = k.grp(head, 'trunk', [0, -0.05, 0.28]);
    k.tube(trunk, `ele-trunk-${S}`, [[0, 0, 0], [0, -0.12, 0.14], [0, -0.36, 0.22], [0, -0.55, 0.16]], 0.14, 0.065, [0, 0, 0], STONE, { seg: 12, radial: 9 });
    for (const [y, z, r] of [[-0.14, 0.15, 0.115], [-0.26, 0.2, 0.1]]) k.torus(trunk, r, 0.014, [0, y, z], darken(STONE, 0.18), { rot: [PI / 2 - 0.4, 0, 0] });
    k.name(k.grp(trunk, null, [0, -0.55, 0.2]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.36, 0.06, -0.06], (g, side) => {
      k.ell(g, [0.26, 0.3, 0.05], [side * 0.14, -0.04, 0], STONE, { out: true });
      k.ell(g, [0.19, 0.23, 0.03], [side * 0.14, -0.04, 0.03], mix(STONE, 0xffaaaa, 0.35));
    }, [0, 0.55, 0]);
    // tusks
    for (const side of [1, -1]) {
      const sc = [1, 1.2, 1.7][S - 1];
      const t = k.tube(head, `ele-tusk-${S}`, [[0, 0, 0], [0.04, -0.06, 0.16], [0.1, -0.04, 0.3], [0.14, 0.1 + 0.08 * S, 0.4 + 0.1 * S]], 0.055, 0.014, [side * 0.16 * 1, -0.16, 0.22], TUSK, { seg: 10 });
      t.scale.x = side;
      void sc;
      if (S === 2) k.crystal(head, 0.04, 0.12, [side * 0.3, 0.0, 0.62], CRY, {});
    }
    const tail = k.grp(sq, 'tail', [0, 0.2, -0.6]);
    k.tube(tail, 'ele-tail', [[0, 0, 0], [0, -0.1, -0.06], [0, -0.28, -0.08]], 0.03, 0.02, [0, 0, 0], STONE, { seg: 6 });
    k.ell(tail, [0.05, 0.08, 0.05], [0, -0.32, -0.08], darken(STONE, 0.3));
    // stone plates on the back, with moss
    for (const [x, y, z, r] of [[0, 0.5, 0.15, 0.2], [-0.2, 0.44, -0.2, 0.17], [0.22, 0.44, -0.1, 0.15]].slice(0, S === 3 ? 0 : 3)) k.rock(sq, [r, r * 0.55, r], [x, y, z], darken(STONE, 0.12), { out: true });
    if (S < 3) k.ell(sq, [0.2, 0.05, 0.18], [-0.05, 0.56, 0.0], MOSS);
    if (S === 2) {
      for (const [az, el, sp] of [[1.4, 0.4, 0.3], [-1.4, 0.3, -0.3], [0.3, 1.1, 0.8], [2.3, 0.3, 0.2]]) k.surf(sq, [0, 0.1, 0], B, az, el, [0.2, 0.14], LAVA, { shape: 'zig', glow: true, spin: sp });
      for (const [x, z, h] of [[0.0, 0.0, 0.34], [-0.18, -0.2, 0.26], [0.2, 0.2, 0.28]]) k.crystal(sq, 0.07, h, [x, 0.5, z], CRY, {});
    }
    if (S === 3) {
      // a mammoth: shaggy, with a little world on its back
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * PI * 2;
        k.cone(sq, 0.12, 0.34, [Math.cos(a) * B[0] * 0.95, 0.0, Math.sin(a) * B[2] * 0.9], 0x5a4030, { rot: [Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.4 + PI], seg: 5 });
      }
      k.ell(sq, [0.5, 0.2, 0.62], [0, 0.38, 0.0], 0x5a4030, { out: true });
      k.ell(sq, [0.34, 0.12, 0.38], [0.0, 0.58, 0.0], 0x6fcf6a);
      k.cyl(sq, 0.03, 0.045, 0.2, [0.1, 0.62, 0.08], 0x7a5a3a, { seg: 5 });
      k.cone(sq, 0.12, 0.26, [0.1, 0.8, 0.08], 0x3fae52, { seg: 6 });
      k.cone(sq, 0.2, 0.34, [-0.12, 0.62, -0.1], 0x9aa6bb, { seg: 5, out: true });
      k.cone(sq, 0.08, 0.14, [-0.12, 0.92, -0.1], 0xffffff, { seg: 5 });
      for (const side of [1, -1]) {
        const t2 = k.tube(head, 'ele-tusk-big', [[0, 0, 0], [0.04, -0.12, 0.2], [0.14, -0.16, 0.42], [0.26, 0.0, 0.6], [0.24, 0.22, 0.6]], 0.07, 0.016, [side * 0.16, -0.16, 0.22], TUSK, { seg: 14 });
        t2.scale.x = side;
      }
    }
    return k.finish({ gait: 'stomp', attack: 'slam', rate: 7, size: 1.08, stageScale: [1, 1.12, 1.24], voice: ['trumpet', 0.6] });
  },
};
