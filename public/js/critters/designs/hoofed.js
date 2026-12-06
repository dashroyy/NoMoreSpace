// Hoofed and heavy: Mud Pig, Boulder Hog, Moss Deer, Rod Giraffe, Milky Way Cow (and their evolutions).
import { Kit } from '../kit.js';
import { PI, lighten, darken, mix, sz, legs4, pair, jaw } from './common.js';

// ---------------------------------------------------------------------------
// Mud Pig -> Mud Boar -> Swamp Behemoth
// ---------------------------------------------------------------------------
export const pig = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const SKIN = [0xffaaa8, 0xd98e82, 0xa3b57c][S - 1];
    const MUD = [0x8b5a3c, 0x5c3a24, 0x4a5a2e][S - 1];
    const H = 0.3;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.44, 0.4, 0.5];
    legs4(k, { x: 0.2, zf: 0.28, zb: -0.28, len: H, r: 0.1, color: SKIN, paw: 0x5a3a30 });
    k.ell(sq, B, [0, 0.1, 0], SKIN, { out: true, cast: true });
    k.ell(sq, [0.3, 0.2, 0.38], [0, -0.05, 0.04], lighten(SKIN, 0.25));
    const head = k.grp(sq, 'head', [0, 0.2, 0.48]);
    const HR = [0.34, 0.31, 0.3];
    k.ell(head, HR, [0, 0, 0], SKIN, { out: true, cast: true });
    k.cyl(head, 0.15, 0.17, 0.13, [0, -0.06, 0.24], lighten(SKIN, 0.18), { rot: [PI / 2, 0, 0], seg: 12 });
    for (const x of [0.05, -0.05]) k.ell(head, [0.03, 0.04, 0.02], [x, -0.06, 0.375], 0x5a2a30);
    jaw(k, head, [0, -0.17, 0.1], [0.1, 0.035, 0.1], lighten(SKIN, 0.2));
    k.eyes(head, { x: 0.15, y: 0.08, z: sz(HR, 0.15, 0.08), r: 0.058, toe: 0.4, color: S === 3 ? 0xffe14d : 0x2a1520, glow: S === 3 });
    if (S >= 2) k.brows(head, { x: 0.15, y: 0.16, z: sz(HR, 0.15, 0.16), w: 0.09, angle: 0.5 });
    k.name(k.grp(head, null, [0, -0.06, 0.42]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.2, 0.2, -0.02], (g, side) => k.cone(g, 0.15, 0.22, [0, 0, 0], darken(SKIN, 0.08), { rz: 0.06, seg: 4, out: true }), [0.5, 0, 1.0]);
    const tail = k.grp(sq, 'tail', [0, 0.18, -0.5]);
    k.torus(tail, 0.07, 0.022, [0, 0.03, -0.03], SKIN, { arc: 4.8, rot: [0, PI / 2, 0] });
    // mud splashed on
    for (const [az, el, s] of [[1.3, 0.3, 0.14], [-1.2, 0.5, 0.12], [0.3, 1.1, 0.13], [2.5, 0.6, 0.12], [-2.4, 0.2, 0.13], [0.9, 0.8, 0.09]].slice(0, 3 + S * 1)) k.surf(sq, [0, 0.1, 0], B, az, el, [s, s * 0.8], MUD, { rough: 0.9 });
    k.surf(head, [0, 0, 0], HR, 0.7, 0.2, [0.08, 0.07], MUD, { rough: 0.9 });
    if (S >= 2) {
      for (const side of [1, -1]) k.cone(head, 0.035, 0.2 + 0.1 * (S - 2), [side * 0.13, -0.1, 0.28], 0xfff3e0, { rot: [-0.7, 0, side * 0.35], seg: 6 });
      for (let i = 0; i < 6; i++) {
        const z = B[2] * (0.5 - i * 0.18);
        k.cone(sq, 0.05, 0.16 + 0.06 * (S - 2), [0, 0.1 + B[1] * Math.sqrt(1 - Math.pow(z / B[2], 2)) - 0.03, z], MUD, { seg: 5 });
      }
    }
    if (S === 3) {
      k.ell(sq, [0.22, 0.07, 0.2], [-0.15, 0.5, 0.0], 0x5fa84a, { rough: 0.9 });
      k.ell(sq, [0.18, 0.06, 0.16], [0.2, 0.46, -0.2], 0x4f9a3f, { rough: 0.9 });
      for (const [x, z, h] of [[-0.12, 0.05, 0.28], [0.2, -0.2, 0.22], [0.0, -0.32, 0.18]]) {
        k.cyl(sq, 0.035, 0.05, h, [x, 0.5, z], 0xfff0d0, { seg: 6 });
        k.ell(sq, [0.12, 0.07, 0.12], [x, 0.5 + h, z], 0xe84a3a, { out: false });
        for (const [dx, dz] of [[0.04, 0.03], [-0.05, 0.0], [0.0, -0.05]]) k.ell(sq, 0.018, [x + dx, 0.5 + h + 0.05, z + dz], 0xffffff);
      }
      for (const [r, y, sp, ph] of [[0.7, 0.4, 1.3, 0], [0.7, 0.55, 1.3, 2.1], [0.7, 0.3, 1.3, 4.2]]) k.circle(sq, k.ell(null, 0.08, [0, 0, 0], 0x9fe07a, { opacity: 0.55, rough: 0.2 }), r, y, sp, ph);
    }
    return k.finish({ gait: 'trot', attack: 'ram', rate: 9, wag: 4, size: 1.0, stageScale: [1, 1.16, 1.34], voice: ['oink', 0.9] });
  },
};

// ---------------------------------------------------------------------------
// Boulder Hog -> Quake Hog -> Crag Tusker (a boar in a rock shell)
// ---------------------------------------------------------------------------
export const hog = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const SHELL = [0x8a7a6a, 0x756556, 0x4f4040][S - 1];
    const SKIN = [0xb08060, 0xa06a4a, 0x7a4a3a][S - 1];
    const CRY = 0xff9d3c;
    const LAVA = 0xff6a1a;
    const H = 0.26;
    k.hips.position.y = H;
    const sq = k.squash;
    legs4(k, { x: 0.22, zf: 0.3, zb: -0.3, len: H, r: 0.1, color: SKIN, paw: darken(SKIN, 0.4) });
    k.ell(sq, [0.36, 0.24, 0.55], [0, 0.1, 0], SKIN, { out: true, cast: true });
    // the stone shell, in bands like an armadillo's
    const SR = [0.46, 0.32, 0.6];
    k.ell(sq, SR, [0, 0.2, -0.06], SHELL, { out: true, cast: true, flat: false, rough: 0.9 });
    for (const z of [-0.42, -0.24, -0.06, 0.12, 0.3]) {
      const s = Math.sqrt(Math.max(0.1, 1 - Math.pow((z + 0.06) / SR[2], 2)));
      k.ell(sq, [SR[0] * s * 1.03, SR[1] * s * 1.03, 0.07], [0, 0.2, z], darken(SHELL, 0.16), { rough: 0.9 });
    }
    const head = k.grp(sq, 'head', [0, 0.14, 0.56]);
    const HR = [0.27, 0.23, 0.25];
    k.ell(head, HR, [0, 0, 0], SKIN, { out: true, cast: true });
    k.cyl(head, 0.13, 0.15, 0.12, [0, -0.06, 0.2], lighten(SKIN, 0.12), { rot: [PI / 2, 0, 0], seg: 10 });
    for (const x of [0.045, -0.045]) k.ell(head, [0.025, 0.035, 0.02], [x, -0.06, 0.325], 0x3a1a1a);
    jaw(k, head, [0, -0.15, 0.08], [0.09, 0.03, 0.1], lighten(SKIN, 0.1));
    k.eyes(head, { x: 0.13, y: 0.07, z: sz(HR, 0.13, 0.07), r: 0.05, toe: 0.4, color: S === 3 ? LAVA : 0x2a1218, glow: S === 3 });
    k.brows(head, { x: 0.13, y: 0.14, z: sz(HR, 0.13, 0.14), w: 0.09, angle: 0.55 });
    k.name(k.grp(head, null, [0, -0.06, 0.34]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.19, 0.17, -0.03], (g) => k.ell(g, [0.07, 0.09, 0.04], [0, 0.02, 0], darken(SKIN, 0.1)), [0, 0, -0.5]);
    // tusks that curve up
    const tusk = 0.3 + 0.1 * (S - 1);
    for (const side of [1, -1]) {
      const t = k.tube(head, `hog-tusk-${S}`, [[0, 0, 0], [0.06, 0.04, 0.12], [0.1, 0.16, 0.2], [0.08, 0.3 + 0.1 * S, 0.2]], 0.04, 0.012, [side * 0.1, -0.1, 0.2], 0xfff3e0, { seg: 10 });
      t.scale.x = side;
      if (S === 3) k.crystal(head, 0.04, 0.12, [side * 0.18, 0.28 + 0.1 * S - 0.1, 0.4], CRY, {});
    }
    void tusk;
    const tail = k.grp(sq, 'tail', [0, 0.18, -0.55]);
    k.ell(tail, [0.05, 0.05, 0.1], [0, 0, -0.05], SKIN);
    // crystals growing out of the shell
    const gems = [[0.0, 0.44, -0.1, 0.22], [-0.2, 0.38, 0.1, 0.16], [0.2, 0.36, -0.25, 0.18], [-0.18, 0.36, -0.3, 0.14], [0.22, 0.4, 0.15, 0.15], [0, 0.42, 0.2, 0.17], [0.0, 0.4, -0.4, 0.2]];
    gems.slice(0, S === 1 ? 2 : S === 2 ? 4 : 7).forEach(([x, y, z, h], i) => k.crystal(sq, 0.06 + 0.02 * S, h * (1 + 0.5 * (S - 1)), [x, y, z], CRY, { rot: [0.1 * i, 0, (i % 2 ? 1 : -1) * 0.25] }));
    if (S === 3) {
      for (const [az, el, sp] of [[1.4, 0.4, 0.3], [-1.4, 0.4, -0.3], [2.2, 0.2, 0.8], [-2.2, 0.2, -0.8]]) k.surf(sq, [0, 0.2, -0.06], SR, az, el, [0.2, 0.14], LAVA, { shape: 'zig', glow: true, spin: sp });
      for (const side of [1, -1]) for (let i = 0; i < 3; i++) k.cone(sq, 0.07, 0.24, [side * (0.3 + i * 0.03), 0.4, 0.2 - i * 0.22], 0x2e2430, { seg: 5, rot: [0, 0, -side * 0.5] });
      for (const [r, y, sp, ph] of [[0.9, 0.3, 1.4, 0], [0.9, 0.5, 1.4, 2.1], [0.9, 0.2, 1.4, 4.2]]) k.circle(sq, k.rock(null, 0.1, [0, 0, 0], SHELL), r, y, sp, ph);
    }
    return k.finish({ gait: 'stomp', attack: 'ram', rate: 8, size: 1.08, stageScale: [1, 1.15, 1.32], voice: ['grunt', 0.7] });
  },
};

// ---------------------------------------------------------------------------
// Moss Deer -> Grove Stag -> Ancient Forest Elk
// ---------------------------------------------------------------------------
export const deer = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xd7a56a, 0xc58d52, 0x9a6b3c][S - 1];
    const LEAF = 0x5fd068;
    const BLOSSOM = 0xffb3d1;
    const GLOW = 0xffe680;
    const H = 0.62;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.25, 0.24, 0.44];
    legs4(k, { x: 0.13, zf: 0.28, zb: -0.28, len: H, r: 0.052, color: FUR, paw: 0x4a3328 });
    k.ell(sq, B, [0, 0.1, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.17, 0.12, 0.34], [0, -0.04, 0.04], 0xfff0d8);
    // a long neck, and a small head on top of it
    const neck = k.grp(sq, 'neck', [0, 0.14, 0.3], [0.5, 0, 0]);
    k.ell(neck, [0.09, 0.24 + 0.03 * S, 0.095], [0, 0.22, 0], FUR, { out: true });
    const head = k.grp(neck, 'head', [0, 0.46 + 0.03 * S, 0.03], [-0.5, 0, 0]);
    const HR = [0.15, 0.14, 0.2];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.09, 0.08, 0.13], [0, -0.04, 0.15], lighten(FUR, 0.25));
    k.ell(head, 0.032, [0, -0.025, 0.28], 0x1a1220);
    jaw(k, head, [0, -0.09, 0.1], [0.06, 0.025, 0.1], lighten(FUR, 0.25));
    k.eyes(head, { x: 0.1, y: 0.05, z: sz(HR, 0.1, 0.05), r: 0.058, toe: 0.5, color: 0x2a1a10 });
    k.name(k.grp(head, null, [0, -0.05, 0.3]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.13, 0.08, -0.06], (g) => k.shape(g, 'leaf', [0.12, 0.26], [0, 0, 0], lighten(FUR, 0.1), { depth: 0.04 }), [0, 0, -1.0]);
    // antlers with leaves (and blossoms and glowing fruit as it grows)
    const sc = [1, 1.35, 1.8][S - 1];
    for (const side of [1, -1]) {
      const a = k.grp(head, null, [side * 0.07, 0.11, -0.05], [0, 0, -side * 0.15]);
      a.scale.setScalar(sc);
      const beam = k.tube(a, 'deer-beam', [[0, 0, 0], [0.04, 0.16, -0.02], [0.1, 0.32, -0.02], [0.14, 0.48, 0]], 0.03, 0.012, [0, 0, 0], 0x7a5a3a, { seg: 10 });
      void beam;
      for (const [y, x] of [[0.2, 0.06], [0.34, 0.11]]) {
        const tine = k.tube(a, 'deer-tine', [[0, 0, 0], [0.07, 0.08, 0.0], [0.16, 0.14, 0.02]], 0.02, 0.008, [x - 0.02, y, 0], 0x7a5a3a, { seg: 6 });
        void tine;
        k.shape(a, 'leaf', [0.1, 0.17], [x + 0.14, y + 0.12, 0], LEAF, { rot: [0, 0, -0.9], depth: 0.03 });
      }
      k.shape(a, 'leaf', [0.11, 0.19], [0.14, 0.48, 0], LEAF, { rot: [0, 0, 0.1], depth: 0.03 });
      k.shape(a, 'leaf', [0.1, 0.17], [0.14, 0.48, 0], lighten(LEAF, 0.2), { rot: [0, 0, -0.7], depth: 0.03 });
      if (S >= 2) k.around(5, (i, ang) => k.shape(a, 'petal', 0.07, [0.14 + Math.cos(ang) * 0.06, 0.52 + Math.sin(ang) * 0.06, 0], BLOSSOM, { rot: [0, 0, ang - PI / 2], depth: 0.02 }));
      if (S === 3) {
        k.ell(a, 0.04, [0.12, 0.3, 0], GLOW, { emissive: GLOW, ei: 1.2 });
        k.ell(a, 0.035, [0.06, 0.16, 0.0], GLOW, { emissive: GLOW, ei: 1.2 });
        k.ell(a, 0.035, [0.2, 0.58, 0.0], GLOW, { emissive: GLOW, ei: 1.2 });
      }
    }
    // white spots, a white scut
    for (const [az, el] of [[1.2, 0.5], [-1.1, 0.6], [0.5, 1.1], [-0.6, 0.9], [2.0, 0.7], [-2.1, 0.4], [1.7, 0.1]].slice(0, 4 + S)) k.surf(sq, [0, 0.1, 0], B, az, el, [0.05, 0.05], 0xfff6e6, {});
    const tail = k.grp(sq, 'tail', [0, 0.18, -0.44]);
    k.ell(tail, [0.07, 0.09, 0.06], [0, 0.02, -0.03], 0xffffff);
    if (S === 3) {
      k.ell(sq, [0.2, 0.06, 0.26], [0, 0.34, -0.05], 0x5fa84a, { rough: 0.9 });
      k.ell(sq, [0.12, 0.05, 0.14], [0.12, 0.38, -0.2], 0x4f9a3f, { rough: 0.9 });
      for (const [r, y, ph] of [[0.65, 0.5, 0], [0.65, 0.7, 2.1], [0.65, 0.35, 4.2]]) k.circle(sq, k.shape(null, 'petal', 0.12, [0, 0, 0], BLOSSOM, { glow: true, depth: 0.02, bevel: 0, double: true }), r, y, 1.6, ph);
    }
    return k.finish({ gait: 'trot', attack: 'spit', rate: 10, wag: 5, size: 1.0, stageScale: [1, 1.14, 1.3], voice: ['bleat', 1] });
  },
};

// ---------------------------------------------------------------------------
// Rod Giraffe -> Sky Giraffe -> Storm Spire Giraffe
// ---------------------------------------------------------------------------
export const giraffe = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xf6dc7a, 0xf2d268, 0xe9c457][S - 1];
    const PATCH = [0x7b5cff, 0x6a4cf0, 0x4a2fc2][S - 1];
    const SPARK = 0x7fe0ff;
    const H = 0.72;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.27, 0.25, 0.46];
    legs4(k, { x: 0.14, zf: 0.28, zb: -0.28, len: H, r: 0.056, color: FUR, paw: 0x4a3a2a });
    k.ell(sq, B, [0, 0.1, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.17, 0.12, 0.34], [0, -0.04, 0.05], lighten(FUR, 0.3));
    const NL = [0.85, 1.0, 1.15][S - 1];
    const neck = k.grp(sq, 'neck', [0, 0.16, 0.32], [0.2, 0, 0]);
    const NR = [0.085, NL / 2, 0.095];
    k.ell(neck, NR, [0, NL / 2, 0], FUR, { out: true });
    const head = k.grp(neck, 'head', [0, NL + 0.02, 0.05], [0.1, 0, 0]);
    const HR = [0.13, 0.12, 0.2];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.085, 0.075, 0.12], [0, -0.04, 0.15], lighten(FUR, 0.25));
    k.ell(head, 0.03, [0, -0.02, 0.26], 0x2a1a20);
    jaw(k, head, [0, -0.085, 0.1], [0.055, 0.022, 0.09], lighten(FUR, 0.25));
    k.eyes(head, { x: 0.095, y: 0.05, z: sz(HR, 0.095, 0.05), r: 0.056, toe: 0.5, color: S === 3 ? SPARK : 0x2a1a30, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.04, 0.28]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.13, 0.07, -0.06], (g) => k.ell(g, [0.1, 0.035, 0.05], [0.05, 0, 0], FUR), [0, 0, -0.3]);
    // lightning-rod horns
    const rod = [0.2, 0.3, 0.42][S - 1];
    for (const side of [1, -1]) {
      const g = k.grp(head, null, [side * 0.06, 0.11, -0.04], [0, 0, -side * 0.1]);
      k.cyl(g, 0.016, 0.026, rod, [0, 0, 0], 0xb9c4d8, { seg: 6, metal: 0.6, rough: 0.35 });
      if (S >= 2) for (const y of [0.4, 0.7]) k.torus(g, 0.03, 0.008, [0, rod * y, 0], 0x8fa0bd, { rot: [PI / 2, 0, 0], metal: 0.6 });
      k.ell(g, 0.045, [0, rod + 0.02, 0], SPARK, { emissive: SPARK, ei: 1.4 });
      if (S >= 2) k.bolt(g, 0.2 + 0.05 * S, [0, rod + 0.06, 0], 0xffe14d, { single: true, rot: [0, 0, side * 0.3] });
    }
    // cloud-shaped patches
    for (const [az, el, s, sp] of [[1.3, 0.3, 0.3, 0.3], [-1.2, 0.5, 0.27, -0.4], [2.2, 0.4, 0.25, 0.0], [-2.3, 0.2, 0.24, 0.5], [0.2, 1.1, 0.26, 0.2]])
      k.surf(sq, [0, 0.1, 0], B, az, el, [s, s * 0.8], PATCH, { shape: 'cloud', spin: sp, emissive: S >= 2 ? PATCH : 0, ei: S >= 2 ? 0.45 : 0 });
    for (const [az, el, s] of [[0.0, 0.2, 0.2], [3.14, 0.1, 0.2], [1.57, 0.5, 0.19], [-1.57, 0.7, 0.19]]) k.surf(neck, [0, NL / 2, 0], NR, az, el, [s * 0.7, s], PATCH, { shape: 'cloud', spin: az, emissive: S >= 2 ? PATCH : 0, ei: S >= 2 ? 0.45 : 0 });
    const tail = k.grp(sq, 'tail', [0, 0.16, -0.46]);
    k.tube(tail, 'giraffe-tail', [[0, 0, 0], [0, -0.08, -0.12], [0, -0.28, -0.14], [0, -0.45, -0.1]], 0.025, 0.02, [0, 0, 0], FUR, { seg: 8 });
    k.ell(tail, [0.05, 0.1, 0.05], [0, -0.5, -0.1], 0x4a3a2a);
    if (S === 3) {
      // a storm collar round the neck, crackling
      const col = k.grp(sq, 'mane', [0, 0.3, 0.34]);
      k.around(7, (i, a) => k.ell(col, 0.12, [Math.cos(a) * 0.24, Math.sin(a) * 0.14, Math.sin(a * 2) * 0.05], i % 2 ? 0xe6ecff : 0xbdc6e6, { opacity: 0.92 }));
      k.around(4, (i, a) => k.bolt(col, 0.3, [Math.cos(a + 0.4) * 0.3, Math.sin(a + 0.4) * 0.2, 0.05], SPARK, { single: true, rot: [0, 0, a - PI / 2] }));
    }
    return k.finish({ gait: 'trot', attack: 'spit', rate: 8, wag: 3, size: 0.88, stageScale: [1, 1.1, 1.2], voice: ['hum', 0.9] });
  },
};

// ---------------------------------------------------------------------------
// Milky Way Cow -> Galaxy Cow -> Cosmic Moo-ther
// ---------------------------------------------------------------------------
export const cow = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const WHITE = [0xfff6ee, 0xf6f0ff, 0xefe8ff][S - 1];
    const GAL = [0x5b3fa8, 0x6a3fc8, 0x4a35b8][S - 1];
    const NEB = [0x8a5fe0, 0xd06aff, 0xff7ad9][S - 1];
    const PINK = 0xffb3c9;
    const STAR = 0xffe9a0;
    const HORN = 0xfff0cf;
    const H = S === 3 ? 0.3 : 0.36;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.4, 0.35, 0.58];
    legs4(k, { x: 0.2, zf: 0.34, zb: -0.34, len: H, r: 0.1, color: WHITE, paw: 0xd98aa8 });
    k.ell(sq, B, [0, 0.1, 0], WHITE, { out: true, cast: true });
    const head = k.grp(sq, 'head', [0, 0.2, 0.6]);
    const HR = [0.28, 0.26, 0.26];
    k.ell(head, HR, [0, 0, 0], WHITE, { out: true, cast: true });
    k.ell(head, [0.2, 0.14, 0.14], [0, -0.1, 0.2], PINK);
    for (const x of [0.07, -0.07]) k.ell(head, [0.03, 0.04, 0.02], [x, -0.09, 0.335], 0xc9607f);
    jaw(k, head, [0, -0.2, 0.1], [0.12, 0.04, 0.1], PINK);
    k.eyes(head, { x: 0.14, y: 0.08, z: sz(HR, 0.14, 0.08), r: 0.065, toe: 0.4, color: S === 3 ? NEB : 0x2a1a30, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.1, 0.36]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.26, 0.1, -0.03], (g) => k.ell(g, [0.16, 0.05, 0.09], [0.1, 0, 0], WHITE, { out: true }), [0, 0, 0.3]);
    for (const side of [1, -1]) {
      const g = k.grp(head, null, [side * 0.13, 0.22, -0.02], [0, 0, -side * 0.35]);
      k.tube(g, `cow-horn-${S}`, [[0, 0, 0], [0.02, 0.08, 0], [0.07, 0.16 + 0.04 * S, 0.0], [0.1, 0.24 + 0.08 * S, 0.0]], 0.035, 0.012, [0, 0, 0], HORN, { seg: 8 });
      k.shape(g, 'star', 0.1 + 0.02 * S, [0.1, 0.28 + 0.08 * S, 0.0], STAR, { glow: true, depth: 0.03, bevel: 0 });
    }
    // galaxy patches with stars in them
    const patches = [[1.3, 0.3, 0.24, 0.3], [-1.2, 0.55, 0.22, -0.4], [0.2, 1.1, 0.22, 0.2], [2.3, 0.5, 0.2, 0.0], [-2.3, 0.2, 0.2, 0.5]].slice(0, 3 + S - 1);
    for (const [az, el, s, sp] of patches) {
      k.surf(sq, [0, 0.1, 0], B, az, el, [s, s * 0.8], GAL, { shape: 'cloud', spin: sp, emissive: S >= 2 ? NEB : 0, ei: S >= 2 ? 0.55 : 0 });
      k.surf(sq, [0, 0.1, 0], B, az + 0.08, el + 0.05, [0.05, 0.05], 0xffffff, { shape: 'star', glow: true, depth: 0.03 });
    }
    k.surf(head, [0, 0, 0], HR, 0.8, 0.5, [0.1, 0.09], GAL, { shape: 'cloud', spin: 0.5, emissive: S >= 2 ? NEB : 0, ei: 0.5 });
    // a bell on a collar
    k.torus(sq, 0.19, 0.03, [0, 0.12, 0.42], 0xd9382a, { rot: [0.7, 0, 0] });
    k.ell(sq, [0.06, 0.07, 0.06], [0, -0.04, 0.58], 0xffd23f, { metal: 0.6, rough: 0.3, emissive: 0xffa800, ei: 0.3 });
    const tail = k.grp(sq, 'tail', [0, 0.2, -0.58]);
    k.tube(tail, 'cow-tail', [[0, 0, 0], [0, -0.1, -0.08], [0, -0.3, -0.1], [0, -0.48, -0.06]], 0.03, 0.025, [0, 0, 0], WHITE, { seg: 8 });
    k.shape(tail, 'star', 0.2, [0, -0.62, -0.06], STAR, { glow: true, depth: 0.04, bevel: 0 });
    if (S >= 2) for (const [r, y, ph] of [[0.85, 0.4, 0], [0.85, 0.6, 2.1], [0.85, 0.25, 4.2]].slice(0, S + 1)) k.circle(sq, k.shape(null, 'star', 0.15, [0, 0, 0], STAR, { glow: true, depth: 0.03, bevel: 0, double: true }), r, y, 1.8, ph);
    if (S === 3) {
      // a ring of cosmic dust round her middle
      const ringG = k.grp(sq, 'crest', [0, 0.18, 0], [0.25, 0, 0.18]);
      k.torus(ringG, 0.78, 0.045, [0, 0, 0], NEB, { glow: true, add: true, opacity: 0.8, rot: [PI / 2, 0, 0] });
      k.torus(ringG, 0.9, 0.025, [0, 0, 0], 0x8fe0ff, { glow: true, add: true, opacity: 0.6, rot: [PI / 2, 0, 0] });
      k.circle(ringG, k.ell(null, 0.09, [0, 0, 0], 0xff9be9, { emissive: 0xff9be9, ei: 1.2 }), 0.85, 0, 1.3, 0);
    }
    return k.finish({ gait: S === 3 ? 'float' : 'stomp', attack: 'ram', rate: 8, wag: 2.4, hover: S === 3 ? 0.35 : 0, bob: 0.07, size: 1.1, stageScale: [1, 1.12, 1.26], voice: ['moo', 0.7] });
  },
};
