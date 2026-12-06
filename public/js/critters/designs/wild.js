// Birds, bugs and fish: Frost Penguin, Flare Parrot, Leafy Crawler, Bubble Fish (and what they grow into).
import { Kit } from '../kit.js';
import { PI, lighten, darken, mix, sz, pair, jaw } from './common.js';
import { makeShield } from '../fx.js';

// ---------------------------------------------------------------------------
// Frost Penguin -> Frost Emperor -> Blizzard Admiral
// ---------------------------------------------------------------------------
export const penguin = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const NAVY = [0x2a3a6e, 0x24336a, 0x1c2a58][S - 1];
    const WHITE = 0xf6fbff;
    const ORANGE = 0xff9a2a;
    const ICE = 0x7fe6ff;
    const ICE2 = 0xbff4ff;
    const YEL = 0xffd23f;
    k.hips.position.y = 0.22;
    const sq = k.squash;
    for (const side of [1, -1]) k.leg(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.14, 0, 0.02], { len: 0.22, r: 0.05, color: ORANGE, footW: 3, footL: 3.8 });
    const BR = [0.4, 0.5 + 0.03 * (S - 1), 0.34];
    k.ell(sq, BR, [0, 0.5, 0], NAVY, { out: true, cast: true });
    k.ell(sq, [0.3, 0.4 + 0.03 * (S - 1), 0.2], [0, 0.46, 0.17], WHITE);
    const hy = 0.5 + BR[1] + 0.12;
    const head = k.grp(sq, 'head', [0, hy, 0.04]);
    const HR = [0.3, 0.27, 0.28];
    k.ell(head, HR, [0, 0, 0], NAVY, { out: true, cast: true });
    k.ell(head, [0.21, 0.18, 0.1], [0, -0.03, 0.17], WHITE);
    if (S >= 2) k.ell(head, [0.18, 0.1, 0.1], [0, -0.14, 0.15], YEL);
    k.cone(head, 0.07, 0.22, [0, -0.04, 0.27], ORANGE, { rot: [PI / 2, 0, 0], seg: 8 });
    const j = k.grp(head, 'jaw', [0, -0.09, 0.26]);
    k.cone(j, 0.055, 0.14, [0, 0, 0.0], darken(ORANGE, 0.1), { rot: [PI / 2, 0, 0], seg: 8 });
    k.eyes(head, { x: 0.1, y: 0.06, z: 0.24, r: 0.055, toe: 0.3, color: S === 3 ? 0x7fe0ff : 0x1b1424, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.04, 0.5]), 'muzzle');
    for (const side of [1, -1]) {
      const a = k.grp(sq, side > 0 ? 'armL' : 'armR', [side * 0.4, 0.8, 0.0], [0, 0, -side * 0.28]);
      k.ell(a, [0.07, 0.27, 0.16], [side * 0.02, -0.2, 0], NAVY, { out: true });
    }
    const tail = k.grp(sq, 'tail', [0, 0.18, -0.32]);
    k.cone(tail, 0.1, 0.2, [0, 0, 0], NAVY, { rot: [-PI / 2 - 0.3, 0, 0], seg: 6 });
    // a scarf
    k.torus(sq, 0.28, 0.055, [0, hy - 0.2, 0.04], ICE, { rot: [PI / 2 - 0.15, 0, 0] });
    k.box(sq, [0.1, 0.3, 0.04], [0.14, hy - 0.36, 0.26], ICE, { rot: [0.1, 0, 0.15] });
    // ice grows on top of its head
    const cn = [3, 5, 5][S - 1];
    const ch = [0.14, 0.2, 0.18][S - 1];
    for (let i = 0; i < cn; i++) {
      const o = i - (cn - 1) / 2;
      k.crystal(head, 0.045, ch * (1 - Math.abs(o) * 0.18), [o * 0.085, 0.25 - Math.abs(o) * 0.025, -0.02], i % 2 ? ICE : ICE2, { rot: [0, 0, -o * 0.3] });
    }
    if (S === 3) {
      // an admiral: a great ice hat, a cape of snow
      const hat = k.grp(head, 'crest', [0, 0.26, 0.0]);
      k.ell(hat, [0.62, 0.06, 0.44], [0, 0, 0], ICE2, { rough: 0.2, metal: 0.1, emissive: ICE, ei: 0.25, out: true });
      k.cone(hat, 0.48, 0.34, [0, 0.0, 0.0], ICE, { rz: 0.36, seg: 4, rot: [0, PI / 4, 0], rough: 0.2, emissive: ICE, ei: 0.35 });
      k.crystal(hat, 0.07, 0.3, [0, 0.36, 0], 0xffffff, {});
      for (const side of [1, -1]) k.crystal(hat, 0.05, 0.18, [side * 0.5, 0.05, 0], ICE2, { rot: [0, 0, -side * 1.2] });
      k.ell(sq, [0.46, 0.6, 0.08], [0, 0.45, -0.3], 0xe8f6ff, { opacity: 0.8, rough: 0.5 });
      for (const [r, y, ph] of [[0.85, 0.6, 0], [0.85, 0.9, 2.1], [0.85, 0.45, 4.2]]) k.circle(sq, k.shape(null, 'star', 0.18, [0, 0, 0], ICE2, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.5, ph);
    }
    return k.finish({ gait: 'waddle', attack: 'spit', rate: 10, wag: 3, size: 1.0, stageScale: [1, 1.13, 1.28], voice: ['honk', 1.2] });
  },
};

// ---------------------------------------------------------------------------
// Flare Parrot -> Blaze Macaw -> Solar Firebird
// ---------------------------------------------------------------------------
export const parrot = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const RED = [0xe8322e, 0xe02a28, 0xff5a1f][S - 1];
    const YEL = 0xffd23f;
    const BLUE = 0x2f8fff;
    const GREEN = 0x4fd06a;
    const BEAK = 0xf1e6cf;
    const ORANGE = 0xff8a1f;
    const GOLD = 0xffe680;
    k.hips.position.y = 0.3;
    const sq = k.squash;
    for (const side of [1, -1]) k.leg(k.hips, side > 0 ? 'legL' : 'legR', [side * 0.1, 0, 0], { len: 0.28, r: 0.04, color: 0xa89a8a, footW: 2.6, footL: 3.4 });
    k.ell(sq, [0.3, 0.42, 0.28], [0, 0.48, -0.02], RED, { out: true, cast: true, rot: [-0.15, 0, 0] });
    k.ell(sq, [0.2, 0.3, 0.14], [0, 0.44, 0.17], mix(RED, ORANGE, 0.5));
    const head = k.grp(sq, 'head', [0, 1.0, 0.06]);
    const HR = [0.27, 0.26, 0.26];
    k.ell(head, HR, [0, 0, 0], RED, { out: true, cast: true });
    k.ell(head, [0.18, 0.15, 0.09], [0, -0.03, 0.19], 0xfff6f0);
    k.eyes(head, { x: 0.1, y: 0.04, z: 0.26, r: 0.052, toe: 0.3, color: S === 3 ? GOLD : 0x1b1424, glow: S === 3, sclera: 0xffffff });
    // a hooked beak
    k.ell(head, [0.1, 0.12, 0.14], [0, -0.08, 0.27], BEAK, { out: true });
    k.cone(head, 0.08, 0.14, [0, -0.15, 0.3], darken(BEAK, 0.15), { rot: [PI * 0.85, 0, 0], seg: 6 });
    const j = k.grp(head, 'jaw', [0, -0.16, 0.24]);
    k.ell(j, [0.07, 0.04, 0.09], [0, 0, 0.04], darken(BEAK, 0.1));
    k.name(k.grp(head, null, [0, -0.1, 0.42]), 'muzzle');
    // a head crest that grows and catches fire
    const crest = k.grp(head, 'crest', [0, 0.22, -0.04]);
    const n = [3, 5, 7][S - 1];
    for (let i = 0; i < n; i++) {
      const o = i - (n - 1) / 2;
      if (S === 3) k.flame(crest, 0.36 - Math.abs(o) * 0.04, [o * 0.06, -Math.abs(o) * 0.02, -0.02], [0xff4a1f, ORANGE, GOLD], { rot: [-0.2, 0, -o * 0.3], w: 0.14 });
      else k.shape(crest, 'feather', [0.09, 0.22 + 0.06 * S], [o * 0.05, -Math.abs(o) * 0.01, -0.02], i % 2 ? YEL : RED, { rot: [-0.3, 0, -o * 0.3], depth: 0.03 });
    }
    // wings
    for (const side of [1, -1]) {
      const w = k.grp(sq, side > 0 ? 'wingL' : 'wingR', [side * 0.3, 0.72, -0.02], [0, 0, side * 0.12]);
      if (S === 3) {
        k.wing(w, null, [0, 0, 0], { n: 5, len: 1.0, glow: true, colors: [0xff4a1f, ORANGE, GOLD, ORANGE, 0xff4a1f], side, fan: 1.5 });
        w.rotation.z = -side * 0.5 + side * 0.12;
      } else {
        k.ell(w, [0.1, 0.34, 0.2], [side * 0.04, -0.26, 0], darken(RED, 0.12), { out: true });
        const cols = [YEL, GREEN, BLUE];
        cols.forEach((c, i) => k.shape(w, 'feather', [0.12, 0.34 + 0.07 * S], [side * 0.04 + (i - 1) * 0.07 * side, -0.46, 0.0], c, { rot: [0, 0, PI + (i - 1) * 0.16 * side], depth: 0.03 }));
      }
    }
    // long tail feathers
    const tail = k.grp(sq, 'tail', [0, 0.24, -0.2]);
    const tl = [0.7, 0.95, 1.2][S - 1];
    [[RED, -0.25], [YEL, 0], [BLUE, 0.25]].forEach(([c, a], i) => {
      if (S === 3) k.flame(tail, tl * 0.95, [0, 0, -0.02 * i], [i === 1 ? GOLD : 0xff4a1f, ORANGE, GOLD], { rot: [PI + 0.55, a, 0], w: 0.16 });
      else k.shape(tail, 'feather', [0.14, tl], [0, 0, -0.02 * i], c, { rot: [PI + 0.5, a, 0], depth: 0.03 });
    });
    if (S === 3) {
      // a sun behind it
      const sun = k.grp(sq, null, [0, 0.9, -0.35]);
      k.torus(sun, 0.62, 0.05, [0, 0, 0], GOLD, { glow: true, add: true, opacity: 0.8 });
      k.around(12, (i, a) => k.cone(sun, 0.06, 0.22 + (i % 2) * 0.1, [Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0], i % 2 ? ORANGE : GOLD, { rot: [0, 0, a - PI / 2], seg: 4, mat: null }));
      k.spin.push({ obj: sun, axis: 'z', speed: 0.5 });
    }
    return k.finish({ gait: 'fly', attack: 'spit', hover: 0.32, flapRate: 11, flapAmp: S === 3 ? 0.35 : 0.5, bob: 0.07, bobRate: 3, rate: 9, wag: 3, size: 1.0, stageScale: [1, 1.15, 1.32], voice: ['squawk', 1.3] });
  },
};

// ---------------------------------------------------------------------------
// Leafy Crawler -> Leaf Cocoon -> Storm Moth
// ---------------------------------------------------------------------------
export const caterpillar = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const LIME = 0x8be04e;
    const BELLY = 0xe2f7a8;
    const SPOT = 0xff9d3c;
    const LEAF = 0x3fae52;
    const sq = k.squash;
    if (S === 1) {
      const R = [0.34, 0.32, 0.29, 0.25, 0.2];
      const Z = [0.34, -0.06, -0.42, -0.74, -1.0];
      R.forEach((r, i) => {
        const g = k.grp(sq, `seg${i}`, [0, r, Z[i]]);
        k.ell(g, [r, r * 0.95, r * 1.05], [0, 0, 0], i % 2 ? mix(LIME, 0x6bc43a, 0.4) : LIME, { out: true, cast: true });
        k.ell(g, [r * 0.8, r * 0.5, r * 0.7], [0, -r * 0.45, 0.02], BELLY);
        k.ell(g, [r * 0.18, r * 0.15, r * 0.1], [r * 0.5, r * 0.5, r * 0.5], SPOT);
        k.ell(g, [r * 0.18, r * 0.15, r * 0.1], [-r * 0.5, r * 0.5, r * 0.5], SPOT);
        for (const side of [1, -1]) k.ell(g, [r * 0.12, r * 0.22, r * 0.12], [side * r * 0.55, -r * 0.8, r * 0.1], 0xffe0a0);
      });
      const head = k.grp(sq, 'head', [0, 0.42, 0.84]);
      const HR = [0.34, 0.31, 0.3];
      k.ell(head, HR, [0, 0, 0], LIME, { out: true, cast: true });
      k.eyes(head, { x: 0.14, y: 0.06, z: sz(HR, 0.14, 0.06), r: 0.08, toe: 0.3, sclera: 0xffffff, color: 0x1b1424 });
      k.smile(head, [0, -0.1, sz(HR, 0, -0.1) - 0.03], 0.08);
      k.cheeks(head, { x: 0.22, y: -0.06, z: sz(HR, 0.22, -0.06) - 0.02, r: 0.05 });
      k.name(k.grp(head, null, [0, -0.06, 0.36]), 'muzzle');
      for (const side of [1, -1]) {
        const a = k.grp(head, side > 0 ? 'antL' : 'antR', [side * 0.1, 0.27, 0.08], [-0.3, 0, -side * 0.35]);
        k.cyl(a, 0.012, 0.02, 0.22, [0, 0, 0], 0x4a9a3a, { seg: 5 });
        k.shape(a, 'leaf', [0.08, 0.14], [0, 0.22, 0], LEAF, { rot: [0, 0, side * 0.3], depth: 0.02 });
      }
      // a leaf for a sail
      k.shape(sq, 'leaf', [0.4, 0.62], [0, 0.55, -0.1], LEAF, { rot: [0, PI / 2, 0], depth: 0.04 });
      k.shape(sq, 'leaf', [0.3, 0.46], [0, 0.45, -0.52], 0x56c46a, { rot: [0, PI / 2, 0.1], depth: 0.04 });
      return k.finish({ gait: 'slither', attack: 'spit', rate: 8, size: 0.95, stageScale: [1, 1, 1], voice: ['squeak', 1.1] });
    }
    if (S === 2) {
      // a cocoon standing up, wrapped in leaves, peeking out
      const GOLD = 0xe8d868;
      k.ell(sq, [0.36, 0.58, 0.34], [0, 0.62, 0], mix(LIME, GOLD, 0.4), { out: true, cast: true });
      for (const [y, r] of [[0.34, 0.3], [0.52, 0.355], [0.72, 0.355], [0.9, 0.31]]) k.torus(sq, r, 0.028, [0, y, 0], 0xb9c84a, { rot: [PI / 2, 0, 0] });
      const head = k.grp(sq, 'head', [0, 0.88, 0.2]);
      const HR = [0.26, 0.24, 0.2];
      k.ell(head, HR, [0, 0, 0], LIME, { out: true });
      k.eyes(head, { x: 0.1, y: 0.04, z: sz(HR, 0.1, 0.04), r: 0.065, toe: 0.3, sclera: 0xffffff, color: 0x1b1424 });
      k.smile(head, [0, -0.08, sz(HR, 0, -0.08) - 0.02], 0.06);
      k.name(k.grp(head, null, [0, -0.04, 0.24]), 'muzzle');
      for (const side of [1, -1]) {
        const a = k.grp(head, side > 0 ? 'antL' : 'antR', [side * 0.08, 0.2, 0.0], [-0.3, 0, -side * 0.4]);
        k.cyl(a, 0.012, 0.02, 0.2, [0, 0, 0], 0x4a9a3a, { seg: 5 });
        k.shape(a, 'leaf', [0.08, 0.13], [0, 0.2, 0], LEAF, { rot: [0, 0, side * 0.3], depth: 0.02 });
        const w = k.grp(sq, side > 0 ? 'wingL' : 'wingR', [side * 0.26, 1.0, -0.02], [0, 0, side * 0.1]);
        k.shape(w, 'leaf', [0.3, 0.8], [0, 0, 0], LEAF, { rot: [0, side * 0.3, PI + side * 0.15], depth: 0.04 });
        k.shape(w, 'leaf', [0.24, 0.62], [side * 0.08, 0.02, 0.04], 0x56c46a, { rot: [0, side * 0.3, PI + side * 0.5], depth: 0.04 });
      }
      k.surf(sq, [0, 0.62, 0], [0.36, 0.58, 0.34], 0, -0.4, [0.2, 0.3], 0xfff3a0, { shape: 'leaf', glow: true, spin: PI });
      for (const [r, y, ph] of [[0.7, 0.7, 0], [0.7, 0.95, 2.4], [0.7, 0.5, 4.5]]) k.circle(sq, k.shape(null, 'leaf', 0.14, [0, 0, 0], 0x7ae07a, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.4, ph);
      return k.finish({ gait: 'hop', attack: 'spit', hopH: 0.35, rate: 8, size: 0.95, stageScale: [1, 1, 1], voice: ['squeak', 1.0] });
    }
    // Storm Moth: a furry, glowing moth
    const LAV = 0xbca8ff;
    const VIO = 0x7a55ff;
    const PINK = 0xff7ad9;
    const SPARK = 0x7fe0ff;
    const BOLT = 0xffe14d;
    k.ell(sq, [0.22, 0.34, 0.2], [0, 0.55, 0], LAV, { out: true, cast: true });
    for (const y of [0.45, 0.6]) k.ell(sq, [0.19, 0.06, 0.17], [0, y, 0.03], 0xfff0ff);
    const head = k.grp(sq, 'head', [0, 0.95, 0.06]);
    const HR = [0.22, 0.2, 0.2];
    k.ell(head, HR, [0, 0, 0], LAV, { out: true });
    k.eyes(head, { x: 0.09, y: 0.03, z: sz(HR, 0.09, 0.03) + 0.01, r: 0.07, toe: 0.4, color: SPARK, glow: true });
    k.smile(head, [0, -0.08, sz(HR, 0, -0.08) - 0.02], 0.05);
    k.name(k.grp(head, null, [0, -0.04, 0.22]), 'muzzle');
    for (const side of [1, -1]) {
      const a = k.grp(head, side > 0 ? 'antL' : 'antR', [side * 0.07, 0.18, 0.0], [-0.2, 0, -side * 0.5]);
      k.tube(a, 'moth-ant', [[0, 0, 0], [0.02, 0.14, 0.0], [0.08, 0.28, 0.0]], 0.014, 0.008, [0, 0, 0], 0x6a55c8, { seg: 6 });
      for (let i = 0; i < 4; i++) k.shape(a, 'leaf', [0.05, 0.1], [0.02 + i * 0.016, 0.06 + i * 0.06, 0], VIO, { rot: [0, 0, side * 1.3], depth: 0.015 });
    }
    // four great wings with glowing eye-spots and little bolts
    for (const side of [1, -1]) {
      const w = k.grp(sq, side > 0 ? 'wingL' : 'wingR', [side * 0.14, 0.7, -0.02], [0, 0.0, -side * 0.4]);
      k.shape(w, 'petal', [0.62, 0.9], [0, 0, 0], VIO, { rot: [0, 0, -side * 1.2], depth: 0.025, double: true, glow: false });
      k.shape(w, 'petal', [0.5, 0.74], [0, -0.04, 0.012], PINK, { rot: [0, 0, -side * 1.2], depth: 0.02 });
      k.shape(w, 'petal', [0.46, 0.6], [0, -0.1, -0.012], LAV, { rot: [0, 0, -side * 2.1], depth: 0.02 });
      k.ell(w, [0.1, 0.1, 0.03], [side * 0.5, 0.2, 0.03], SPARK, { emissive: SPARK, ei: 1.2 });
      k.ell(w, [0.055, 0.055, 0.03], [side * 0.5, 0.2, 0.05], 0xffffff, { emissive: 0xffffff, ei: 1.2 });
      k.bolt(w, 0.28, [side * 0.32, 0.12, 0.05], BOLT, { single: true, rot: [0, 0, -side * 0.9] });
      k.bolt(w, 0.22, [side * 0.28, -0.12, 0.05], SPARK, { single: true, rot: [0, 0, -side * 1.9] });
    }
    for (const [r, y, ph] of [[0.8, 0.5, 0], [0.8, 0.8, 2.1], [0.8, 0.3, 4.2]]) k.circle(sq, k.bolt(null, 0.2, [0, 0, 0], SPARK, { single: true }), r, y, 2.2, ph);
    return k.finish({ gait: 'fly', attack: 'spit', hover: 0.4, flapRate: 7, flapAmp: 0.55, bob: 0.08, bobRate: 2.6, rate: 8, size: 0.95, stageScale: [1, 1, 1.0], voice: ['squeak', 1.0] });
  },
};

// ---------------------------------------------------------------------------
// Bubble Fish -> Bubble Koi -> Tidal Leviathan
// ---------------------------------------------------------------------------
export const fish = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const BODY = [0x4fb3ff, 0xff9a3c, 0x2f8fe0][S - 1];
    const FIN = [0x8fd4ff, 0xffd0a0, 0x6fe3ff][S - 1];
    const WHITE = 0xf6fbff;
    const PINK = 0xff9bb8;
    const sq = k.squash;
    const BR = [0.36, 0.34, 0.55].map((v, i) => v * [1, 1, 1][i]);
    k.ell(sq, BR, [0, 0, 0], BODY, { out: true, cast: true });
    k.ell(sq, [0.28, 0.2, 0.42], [0, -0.1, 0.05], lighten(BODY, 0.45));
    const head = k.grp(sq, 'head', [0, 0.04, 0.4]);
    k.eyes(head, { x: 0.2, y: 0.1, z: 0.0, r: 0.1, toe: 0.9, sclera: 0xffffff, color: 0x1b1424 });
    k.ell(head, [0.11, 0.07, 0.09], [0, -0.1, 0.13], PINK);
    jaw(k, head, [0, -0.15, 0.12], [0.07, 0.03, 0.07], PINK);
    k.name(k.grp(head, null, [0, -0.08, 0.22]), 'muzzle');
    // tail fin, dorsal fin, side fins
    const tf = k.grp(sq, 'finTail', [0, 0, -0.5]);
    for (const a of [-1.15, -1.57, -2.0]) k.shape(tf, 'leaf', [0.2, 0.55 + 0.1 * S], [0, 0, 0], FIN, { rot: [a, PI / 2, 0], depth: 0.025, double: true });
    k.shape(sq, 'fin', [0.5 + 0.1 * S, 0.34 + 0.06 * S], [0, 0.3, 0.1], FIN, { rot: [0, PI / 2, 0], depth: 0.025 });
    for (const side of [1, -1]) {
      const f = k.grp(sq, side > 0 ? 'finL' : 'finR', [side * 0.34, -0.1, 0.12], [0, 0, 0]);
      k.shape(f, 'leaf', [0.16, 0.34], [0, 0, 0], FIN, { rot: [PI / 2 + 0.3, side * 0.5, -side * 1.2], depth: 0.025, double: true });
    }
    if (S === 1) {
      const bub = makeShield(1, 0xbfe9ff);
      bub.scale.set(0.74, 0.7, 0.92);
      sq.add(bub);
    }
    if (S >= 2) {
      // koi patches and long, drifting whiskers
      for (const [az, el, s] of [[0.8, 0.5, 0.2], [-0.9, 0.3, 0.17], [2.4, 0.6, 0.2], [0.0, 1.2, 0.17], [-2.2, 0.3, 0.16]]) k.surf(sq, [0, 0, 0], BR, az, el, [s, s * 0.8], S === 2 ? WHITE : 0x1f5fb8, {});
      for (const side of [1, -1]) k.tube(head, `fish-whisker-${S}`, [[0, 0, 0], [side * 0.1, -0.05, 0.2], [side * 0.3, -0.12, 0.3], [side * 0.5, -0.04, 0.4]], 0.014, 0.006, [side * 0.05, -0.1, 0.12], FIN, { seg: 10 });
      k.shape(sq, 'fin', [0.3, 0.3], [0, 0.32, -0.25], FIN, { rot: [0, PI / 2, 0], depth: 0.025 });
    }
    if (S === 3) {
      for (let i = 0; i < 5; i++) {
        const z = 0.3 - i * 0.2;
        const s = Math.sqrt(Math.max(0.1, 1 - Math.pow(z / BR[2], 2)));
        k.cone(sq, 0.07, 0.2, [0, BR[1] * s * 0.95, z], 0x6fe3ff, { seg: 4 });
      }
      const cr = k.grp(head, 'crest', [0, 0.27, -0.1]);
      for (let i = 0; i < 5; i++) k.shape(cr, 'spike', [0.08, 0.26 - Math.abs(i - 2) * 0.04], [0, 0, (i - 2) * -0.06], 0xbff4ff, { rot: [(i - 2) * 0.25, PI / 2, 0], depth: 0.02 });
      // a swirl of water going round it
      const ringG = k.grp(sq, null, [0, 0, 0], [0.3, 0, 0.2]);
      k.torus(ringG, 0.85, 0.04, [0, 0, 0], 0x6fe3ff, { glow: true, add: true, opacity: 0.6, rot: [PI / 2, 0, 0] });
      k.circle(ringG, k.drop(null, 0.16, [0, 0, 0], 0xbff4ff, { glow: true, opacity: 0.9 }), 0.85, 0, 1.6, 0);
      k.circle(ringG, k.drop(null, 0.13, [0, 0, 0], 0x6fe3ff, { glow: true, opacity: 0.9 }), 0.85, 0, 1.6, 3.1);
      k.spin.push({ obj: ringG, axis: 'y', speed: 0.6 });
    }
    return k.finish({ gait: 'swim', attack: 'spit', hover: 0.55, bob: 0.08, bobRate: 2.4, rate: 8, size: 1.0, stageScale: [1, 1.15, 1.34], voice: ['bubble', 1.2] });
  },
};
