// The four-legged predators: Static Pup, Comet Fox, Blaze Tiger, Thunder Lion (and what they grow into).
import { Kit } from '../kit.js';
import { PI, lighten, darken, mix, sz, legs4, pair, jaw } from './common.js';

// ---------------------------------------------------------------------------
// Static Pup -> Spark Hound -> Thunder Wolf
// ---------------------------------------------------------------------------
export const dog = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xe8b563, 0xdca648, 0x7d90bc][S - 1];
    const BEL = [0xf8e3b0, 0xf6d99c, 0xdde5f6][S - 1];
    const EAR = [0xa86f34, 0x9a5a22, 0x45577f][S - 1];
    const BOLT = 0xffe14d;
    const SPARK = 0x7fe0ff;
    const H = [0.34, 0.4, 0.5][S - 1];
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [[0.3, 0.27, 0.4], [0.32, 0.28, 0.46], [0.34, 0.31, 0.58]][S - 1];
    legs4(k, { x: 0.17, zf: B[2] * 0.6, zb: -B[2] * 0.6, len: H, r: 0.075 + 0.006 * S, color: FUR, paw: BEL });
    k.ell(sq, B, [0, 0.07, 0], FUR, { out: true, cast: true });
    k.ell(sq, [B[0] * 0.72, B[1] * 0.55, B[2] * 0.8], [0, -0.06, 0.04], BEL);
    const head = k.grp(sq, 'head', [0, 0.2 + 0.03 * S, B[2] * 0.88]);
    const HR = S === 3 ? [0.26, 0.24, 0.27] : [0.3, 0.27, 0.28];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    const sn = [0.17, 0.2, 0.3][S - 1];
    k.ell(head, [0.125, 0.095, sn], [0, -0.075, 0.16 + sn * 0.45], S === 3 ? lighten(FUR, 0.25) : BEL);
    k.ell(head, [0.05, 0.04, 0.04], [0, -0.035, 0.18 + sn * 1.35], 0x1a1220);
    jaw(k, head, [0, -0.13, 0.14], [0.085, 0.032, sn * 0.75], BEL);
    k.eyes(head, { x: 0.12, y: 0.08, z: sz(HR, 0.12, 0.08), r: 0.07, toe: 0.25, color: S === 3 ? 0xffe14d : 0x2a1b12, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.07, 0.2 + sn * 1.4]), 'muzzle');
    // ears: floppy, then half-up, then pointed
    pair(k, head, ['earL', 'earR'], [0.2, 0.14, -0.02], (g, side) => {
      if (S === 1) k.ell(g, [0.075, 0.21, 0.1], [side * 0.05, -0.13, 0], EAR, { out: true });
      else {
        k.cone(g, 0.12, 0.26 + 0.1 * (S - 2), [0, 0, 0], EAR, { rz: 0.07, seg: 7, out: true });
        k.cone(g, 0.07, 0.18 + 0.06 * (S - 2), [0, 0, 0.03], S === 3 ? BOLT : lighten(EAR, 0.3), { rz: 0.03, seg: 6, emissive: S === 3 ? BOLT : 0, ei: 0.5 });
      }
    }, [0, 0, S === 1 ? 0.5 : -0.2]);
    for (const side of [1, -1]) k.surf(head, [0, 0, 0], HR, side * 0.95, -0.1, [0.1, 0.12], BOLT, { shape: 'zig', glow: true, spin: side * 0.4 });
    // the tail is a lightning bolt (a bushy one for the wolf)
    const tail = k.grp(sq, 'tail', [0, 0.14, -B[2] * 0.95]);
    if (S < 3) {
      k.ell(tail, [0.06, 0.06, 0.1], [0, 0, -0.04], FUR);
      k.bolt(tail, 0.34 + 0.12 * S, [0, 0.04, -0.1], BOLT, { rot: [-0.35, 0, 0] });
    } else {
      k.tube(tail, 'wolf-tail', [[0, 0, 0], [0, 0.12, -0.25], [0, 0.3, -0.5], [0, 0.3, -0.78]], 0.05, 0.13, [0, 0, 0], FUR, { seg: 12 });
      k.bolt(tail, 0.45, [0, 0.3, -0.8], BOLT, { rot: [-1.2, 0, 0] });
    }
    // static: the fur stands on end along the back
    const n = [0, 3, 5][S - 1];
    for (let i = 0; i < n; i++) {
      const z = B[2] * (0.45 - (i * 0.9) / Math.max(1, n - 1));
      const y = 0.07 + B[1] * Math.sqrt(Math.max(0.1, 1 - Math.pow(z / B[2], 2))) - 0.03;
      k.cone(sq, 0.05, 0.14 + 0.03 * S, [0, y, z], S === 2 ? BOLT : SPARK, { seg: 5, emissive: S === 2 ? BOLT : SPARK, ei: 0.7 });
    }
    if (S >= 2) {
      const mane = k.grp(sq, 'mane', [0, 0.24, B[2] * 0.6]);
      k.around(S === 2 ? 6 : 9, (i, a) => k.bolt(mane, 0.22 + 0.06 * S, [Math.cos(a) * 0.27, Math.sin(a) * 0.22, 0], S === 2 ? BOLT : SPARK, { rot: [0, 0, a - PI / 2], single: true }));
    }
    if (S === 3) {
      k.circle(sq, k.ell(null, 0.07, [0, 0, 0], SPARK, { emissive: SPARK, ei: 1.5 }), 0.8, 0.3, 3.4, 0);
      k.circle(sq, k.ell(null, 0.06, [0, 0, 0], BOLT, { emissive: BOLT, ei: 1.5 }), 0.8, 0.4, 3.4, 2.1);
      k.circle(sq, k.ell(null, 0.06, [0, 0, 0], SPARK, { emissive: SPARK, ei: 1.5 }), 0.8, 0.2, 3.4, 4.2);
    }
    return k.finish({ gait: 'trot', attack: 'lunge', rate: 10, wag: 7, size: 1, stageScale: [1, 1.15, 1.32], voice: ['bark', 1] });
  },
};

// ---------------------------------------------------------------------------
// Comet Fox -> Nova Fox -> Nine-Comet Kitsune
// ---------------------------------------------------------------------------
export const fox = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xff7f9c, 0xff6b95, 0x8a62ff][S - 1];
    const WHITE = 0xfff2f6;
    const STAR = 0xffe680;
    const COMET = 0x9fe9ff;
    const H = [0.42, 0.46, 0.52][S - 1];
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.25, 0.23, 0.5];
    legs4(k, { x: 0.16, zf: 0.3, zb: -0.3, len: H * 0.9, r: 0.078, color: FUR, paw: darken(FUR, 0.45) });
    k.ell(sq, [0.28, 0.26, 0.5], [0, 0.07, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.19, 0.13, 0.36], [0, -0.04, 0.04], WHITE);
    const head = k.grp(sq, 'head', [0, 0.28, 0.5]);
    const HR = [0.3, 0.27, 0.28];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.cone(head, 0.115, 0.3, [0, -0.06, 0.1], WHITE, { rot: [PI / 2, 0, 0], seg: 8 });
    k.ell(head, 0.04, [0, -0.045, 0.4], 0x1a1220);
    jaw(k, head, [0, -0.1, 0.1], [0.07, 0.028, 0.14], WHITE);
    k.eyes(head, { x: 0.115, y: 0.07, z: sz(HR, 0.115, 0.07), r: 0.065, toe: 0.2, color: S === 3 ? COMET : 0x2a1b3a, glow: S === 3 });
    k.name(k.grp(head, null, [0, -0.06, 0.4]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.15, 0.17, -0.03], (g, side) => {
      k.cone(g, 0.12, 0.34 + 0.04 * S, [0, 0, 0], FUR, { rz: 0.06, seg: 6, out: true });
      k.cone(g, 0.07, 0.24, [0, 0, 0.03], WHITE, { rz: 0.03, seg: 6 });
      k.cone(g, 0.03, 0.14, [0, 0.3 + 0.04 * S, 0], darken(FUR, 0.6), { seg: 5 });
    }, [0, 0, -0.25]);
    for (const side of [1, -1]) for (let i = 0; i < 2; i++) k.cone(head, 0.04, 0.16, [side * 0.22, -0.06 - i * 0.045, 0.0 - i * 0.05], WHITE, { rot: [0, 0, side * (-1.25 - i * 0.2)], seg: 5 });
    k.surf(head, [0, 0, 0], HR, 0, 0.8, [0.12, 0.12], STAR, { shape: 'star', glow: true });
    // the comet tails
    const comet = (name, rotY, up, len) => {
      const t = k.grp(sq, name, [0, 0.1, -0.48], [0, rotY, 0]);
      k.tube(t, `fox-tail-${len}-${up}`, [[0, 0, 0], [0, up * 0.5, -len * 0.4], [0, up, -len * 0.75], [0, up * 0.9, -len]], 0.07, 0.2, [0, 0, 0], FUR, { seg: 12 });
      k.drop(t, [0.26, 0.5, 0.26], [0, up * 0.9, -len - 0.05], COMET, { glow: true, rot: [-PI / 2, 0, 0] });
      k.drop(t, [0.14, 0.34, 0.14], [0, up * 0.9, -len - 0.02], 0xffffff, { glow: true, rot: [-PI / 2, 0, 0] });
      k.ell(t, [0.2, 0.19, 0.2], [0, up * 0.92, -len + 0.04], WHITE);
      return t;
    };
    if (S === 1) comet('tail', 0, 0.5, 0.7);
    else if (S === 2) {
      comet('tail', 0.35, 0.55, 0.78);
      comet('tail2', -0.35, 0.55, 0.78);
    } else {
      comet('tail', 0, 0.62, 0.85);
      comet('tail2', 0.5, 0.5, 0.8);
      comet('tail3', -0.5, 0.5, 0.8);
      comet('tail4', 1.0, 0.4, 0.72);
      comet('tail5', -1.0, 0.4, 0.72);
      // a halo of stars behind it
      const halo = k.grp(sq, 'crest', [0, 0.5, 0.2]);
      k.torus(halo, 0.62, 0.025, [0, 0, 0], STAR, { glow: true, add: true, opacity: 0.8 });
      k.around(5, (i, a) => k.shape(halo, 'star', 0.16, [Math.cos(a + 1) * 0.62, Math.sin(a + 1) * 0.62, 0], STAR, { glow: true, depth: 0.03, bevel: 0 }));
    }
    if (S >= 2) {
      for (const [az, el] of [[1.25, 0.3], [-1.25, 0.2], [0.5, 1.2], [2.6, 0.8]].slice(0, S + 1)) k.surf(sq, [0, 0.07, 0], B, az, el, [0.14, 0.14], 0xffffff, { shape: 'star', glow: true });
    }
    return k.finish({ gait: 'trot', attack: 'lunge', rate: 11, wag: 3, size: 1.05, stageScale: [1, 1.14, 1.28], voice: ['yip', 1.2] });
  },
};

// ---------------------------------------------------------------------------
// Blaze Tiger -> Magma Tiger -> Supernova Tiger
// ---------------------------------------------------------------------------
export const tiger = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xff8c2b, 0xff7a1f, 0xff5a14][S - 1];
    const STR = 0x2a1f2d;
    const WHITE = 0xfff3e0;
    const FLAME = [0xffd23f, 0xff9d2e, 0xffc23a][S - 1];
    const LAVA = 0xff6a1a;
    const H = 0.5;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.36, 0.33, 0.62];
    legs4(k, { x: 0.22, zf: 0.34, zb: -0.34, len: H, r: 0.115, color: FUR, paw: WHITE, claws: 0xfff3e0 });
    k.ell(sq, B, [0, 0.08, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.27, 0.17, 0.42], [0, -0.06, 0.04], WHITE);
    k.ell(sq, [0.34, 0.26, 0.28], [0, 0.17, 0.3], FUR); // shoulders
    const head = k.grp(sq, 'head', [0, 0.28, 0.58]);
    const HR = [0.33, 0.29, 0.29];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.18, 0.12, 0.14], [0, -0.1, 0.2], WHITE);
    k.ell(head, [0.06, 0.04, 0.04], [0, -0.04, 0.32], 0xff7d9a);
    const j = jaw(k, head, [0, -0.15, 0.14], [0.13, 0.04, 0.12], WHITE);
    for (const side of [1, -1]) k.cone(j, 0.025, 0.1, [side * 0.07, 0.02, 0.22], 0xffffff, { rot: [PI, 0, 0], seg: 5 });
    k.eyes(head, { x: 0.15, y: 0.07, z: sz(HR, 0.15, 0.07), r: 0.07, toe: 0.3, color: S === 3 ? 0xffffff : 0xffd23f, slit: true, glow: true });
    k.brows(head, { x: 0.15, y: 0.15, z: sz(HR, 0.15, 0.15) + 0.0, w: 0.1, angle: 0.5 });
    k.name(k.grp(head, null, [0, -0.1, 0.36]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.22, 0.2, -0.04], (g, side) => {
      k.ell(g, [0.1, 0.11, 0.05], [0, 0.04, 0], STR, { out: true });
      k.ell(g, [0.06, 0.07, 0.03], [0, 0.04, 0.03], WHITE);
    }, [0, 0, -0.3]);
    // stripes (they glow once it is a magma tiger)
    const stripe = (az, el, w, h, spin) => k.surf(sq, [0, 0.08, 0], B, az, el, [w, h], STR, { shape: 'stripe', spin, emissive: S >= 2 ? LAVA : 0, ei: S >= 2 ? 0.9 : 0, rough: 0.6 });
    for (const [az, el, sp] of [[1.5, 0.35, 0.1], [1.15, 0.7, 0.3], [1.9, 0.5, -0.2], [2.3, 0.2, 0.0], [0.8, 0.2, 0.2], [-1.5, 0.35, -0.1], [-1.15, 0.7, -0.3], [-1.9, 0.5, 0.2], [-2.3, 0.2, 0.0], [-0.8, 0.2, -0.2], [0.0, 1.1, 0.0], [2.9, 0.9, 0.0]]) stripe(az, el, 0.14, 0.2, sp + PI);
    for (const [az, el] of [[0.0, 0.8], [0.45, 0.62], [-0.45, 0.62]]) k.surf(head, [0, 0, 0], HR, az, el, [0.08, 0.14], STR, { shape: 'stripe', spin: az });
    // the tail: ringed, with a flame at the tip for the hotter tigers
    const tail = k.grp(sq, 'tail', [0, 0.14, -0.6]);
    k.tube(tail, 'tiger-tail', [[0, 0, 0], [0, 0.05, -0.3], [0, 0.2, -0.6], [0, 0.45, -0.75]], 0.09, 0.07, [0, 0, 0], FUR, { seg: 12 });
    for (const [y, z] of [[0.05, -0.3], [0.19, -0.58]]) k.torus(tail, 0.092, 0.03, [0, y, z], STR, { rot: [PI / 2, 0, 0] });
    if (S >= 2) k.flame(tail, 0.4 + 0.15 * (S - 2), [0, 0.45, -0.75], [LAVA, FLAME, 0xfff4b0]);
    if (S >= 2) {
      // spiky shoulder plates and flame cheek tufts
      for (const side of [1, -1]) for (let i = 0; i < 3; i++) k.cone(sq, 0.07, 0.2 + 0.05 * i, [side * (0.2 + i * 0.05), 0.4 + i * 0.01, 0.18 - i * 0.17], 0x3a2f45, { seg: 5, rot: [0, 0, -side * 0.4] });
      for (const side of [1, -1]) k.flame(head, 0.3, [side * 0.3, -0.06, -0.02], [LAVA, FLAME], { rot: [0, 0, -side * 1.3], w: 0.14 });
    }
    if (S === 3) {
      const mane = k.grp(sq, 'mane', [0, 0.3, 0.42]);
      k.around(8, (i, a) => k.flame(mane, 0.42, [Math.cos(a) * 0.36, Math.sin(a) * 0.3, 0], [LAVA, FLAME, 0xfff4b0], { rot: [0, 0, a - PI / 2], w: 0.17 }), PI * 0.05, PI * 0.9);
      k.circle(sq, k.drop(null, 0.16, [0, 0, 0], FLAME, { glow: true, add: true, opacity: 0.9 }), 0.9, 0.35, 2.6, 0);
      k.circle(sq, k.drop(null, 0.13, [0, 0, 0], LAVA, { glow: true, add: true, opacity: 0.9 }), 0.9, 0.5, 2.6, 2.1);
      k.circle(sq, k.drop(null, 0.15, [0, 0, 0], FLAME, { glow: true, add: true, opacity: 0.9 }), 0.9, 0.3, 2.6, 4.2);
    }
    return k.finish({ gait: 'trot', attack: 'swipe', rate: 9, wag: 2, size: 1.12, stageScale: [1, 1.14, 1.28], voice: ['growl', 0.8] });
  },
};

// ---------------------------------------------------------------------------
// Thunder Lion -> Storm King -> Thunderclap Emperor
// ---------------------------------------------------------------------------
export const lion = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0xf2b84b, 0xf0a93a, 0xe9a52c][S - 1];
    const MANE = [0xffe14d, 0xff9d2e, 0xf4f6ff][S - 1];
    const MANE2 = [0xff9d2e, 0xe8741a, 0xbcc7e6][S - 1];
    const SPARK = 0x7fe0ff;
    const GOLD = 0xffd23f;
    const H = 0.5;
    k.hips.position.y = H;
    const sq = k.squash;
    const B = [0.34, 0.31, 0.58];
    legs4(k, { x: 0.2, zf: 0.32, zb: -0.32, len: H, r: 0.105, color: FUR, paw: lighten(FUR, 0.25), claws: 0xfff3e0 });
    k.ell(sq, B, [0, 0.08, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.24, 0.15, 0.4], [0, -0.06, 0.05], lighten(FUR, 0.3));
    const head = k.grp(sq, 'head', [0, 0.3, 0.55]);
    // the mane: a starburst round the face
    const mane = k.grp(head, 'mane', [0, 0, -0.1]);
    k.ell(mane, [0.46, 0.46, 0.2], [0, 0, 0], MANE2, { out: true });
    const spikes = [12, 14, 16][S - 1];
    k.around(spikes, (i, a) => k.cone(mane, 0.11, 0.3 + 0.06 * S + (i % 2) * 0.08, [Math.cos(a) * 0.4, Math.sin(a) * 0.4, -0.04], i % 2 ? MANE : MANE2, { rot: [0, 0, a - PI / 2], seg: 5 }));
    if (S >= 2) k.around(S === 2 ? 6 : 8, (i, a) => k.bolt(mane, 0.5 + 0.1 * S, [Math.cos(a + 0.2) * 0.52, Math.sin(a + 0.2) * 0.52, 0.0], SPARK, { rot: [0, 0, a + 0.2 - PI / 2], single: true }));
    const HR = [0.3, 0.27, 0.27];
    k.ell(head, HR, [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.17, 0.12, 0.13], [0, -0.09, 0.2], lighten(FUR, 0.4));
    k.ell(head, [0.06, 0.04, 0.04], [0, -0.03, 0.31], 0x3a2030);
    jaw(k, head, [0, -0.14, 0.14], [0.11, 0.038, 0.11], lighten(FUR, 0.4));
    k.eyes(head, { x: 0.14, y: 0.07, z: sz(HR, 0.14, 0.07), r: 0.07, toe: 0.3, color: S === 3 ? SPARK : 0x3a2010, glow: S === 3 });
    k.brows(head, { x: 0.14, y: 0.15, z: sz(HR, 0.14, 0.15), w: 0.1, angle: 0.45 });
    k.name(k.grp(head, null, [0, -0.08, 0.36]), 'muzzle');
    pair(k, head, ['earL', 'earR'], [0.22, 0.2, -0.05], (g) => k.ell(g, [0.08, 0.08, 0.05], [0, 0.03, 0], FUR, { out: true }), [0, 0, -0.2]);
    // tail with a lightning tuft
    const tail = k.grp(sq, 'tail', [0, 0.14, -0.58]);
    k.tube(tail, 'lion-tail', [[0, 0, 0], [0, 0.05, -0.28], [0, 0.2, -0.55], [0, 0.3, -0.7]], 0.06, 0.05, [0, 0, 0], FUR, { seg: 10 });
    k.bolt(tail, 0.4 + 0.05 * S, [0, 0.32, -0.74], S === 3 ? SPARK : GOLD, { rot: [-0.9, 0, 0] });
    if (S === 2) for (const side of [1, -1]) k.shape(sq, 'crown', [0.22, 0.2], [side * 0.3, 0.38, 0.22], GOLD, { depth: 0.08, rot: [0, side * 0.5, side * 0.3], metal: 0.5, rough: 0.3 });
    if (S === 3) {
      for (const side of [1, -1]) {
        k.ell(sq, [0.17, 0.12, 0.2], [side * 0.3, 0.36, 0.24], GOLD, { metal: 0.6, rough: 0.3, emissive: 0xffa800, ei: 0.3, out: true });
        for (let i = 0; i < 3; i++) k.cone(sq, 0.04, 0.15, [side * (0.3 + i * 0.03), 0.46 + i * 0.01, 0.34 - i * 0.1], GOLD, { seg: 5, metal: 0.6, rough: 0.3 });
      }
      const crown = k.grp(head, 'crest', [0, 0.36, 0.0]);
      k.shape(crown, 'crown', [0.3, 0.22], [0, 0, 0], GOLD, { glow: true, depth: 0.06, bevel: 0 });
      k.shape(crown, 'crown', [0.3, 0.22], [0, 0, 0], GOLD, { glow: true, depth: 0.06, bevel: 0, rot: [0, PI / 2, 0] });
      for (const [r, y, sp, ph] of [[0.95, 0.5, 2.6, 0], [0.95, 0.65, 2.6, 2.1], [0.95, 0.4, 2.6, 4.2]]) k.circle(sq, k.bolt(null, 0.28, [0, 0, 0], SPARK, { single: true }), r, y, sp, ph);
    }
    return k.finish({ gait: 'trot', attack: 'lunge', rate: 9, wag: 2.2, size: 1.14, stageScale: [1, 1.13, 1.26], voice: ['roar', 0.65] });
  },
};
