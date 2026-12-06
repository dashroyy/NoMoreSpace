// First batch of critter designs: Ember Chick, Cinder Cat, Buzz Bee, Pebble Crab (each with three evolution stages).
import { Kit, lighten, darken, mix } from '../kit.js';

const PI = Math.PI;

// ---------------------------------------------------------------------------
// Ember Chick -> Blaze Hen -> Phoenix Rooster
// ---------------------------------------------------------------------------
export const chick = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const Y = [0xffc83a, 0xffae2e, 0xff9a24][S - 1];
    const O = 0xff8a1f;
    const RED = 0xff4a1f;
    const GOLD = 0xffd23f;
    k.hips.position.y = 0.26;
    const sq = k.squash;
    k.leg(k.hips, 'legL', [0.14, 0, 0], { len: 0.26, r: 0.04, color: O, footW: 2.4, footL: 3.2 });
    k.leg(k.hips, 'legR', [-0.14, 0, 0], { len: 0.26, r: 0.04, color: O, footW: 2.4, footL: 3.2 });
    k.ell(sq, [0.45, 0.4, 0.43], [0, 0.34, 0], Y, { out: true, cast: true });
    k.ell(sq, [0.3, 0.3, 0.18], [0, 0.28, 0.32], lighten(Y, 0.5));
    const head = k.grp(sq, 'head', [0, 0.8, 0.05]);
    k.ell(head, [0.4, 0.36, 0.38], [0, 0, 0], Y, { out: true, cast: true });
    k.cone(head, 0.08, 0.18, [0, -0.02, 0.33], 0xff9a2a, { rot: [PI / 2, 0, 0], seg: 8 });
    const jaw = k.grp(head, 'jaw', [0, -0.08, 0.3]);
    k.cone(jaw, 0.06, 0.12, [0, 0, 0.02], 0xff7a1a, { rot: [PI / 2, 0, 0], seg: 8 });
    k.eyes(head, { x: 0.15, y: 0.06, z: 0.325, r: 0.065, toe: 0.35 });
    k.cheeks(head, { x: 0.25, y: -0.08, z: 0.24, r: 0.06 });
    k.name(k.grp(head, null, [0, -0.04, 0.52]), 'muzzle');
    // the flame crest grows with every evolution
    const crest = k.grp(head, 'crest', [0, 0.3, -0.02]);
    const n = [3, 3, 5][S - 1];
    const size = [0.3, 0.42, 0.5][S - 1];
    for (let i = 0; i < n; i++) {
      const o = i - (n - 1) / 2;
      k.flame(crest, size * (1 - 0.26 * Math.abs(o)), [o * 0.1, -Math.abs(o) * 0.04, 0], [RED, O, GOLD], { rot: [0, 0, -o * 0.3] });
    }
    // wings: stubby, then feathered, then flaming
    for (const side of [1, -1]) {
      const w = k.grp(sq, side > 0 ? 'wingL' : 'wingR', [side * 0.43, 0.36, 0], [0, 0, -side * 0.15]);
      k.ell(w, [0.08, 0.2, 0.17], [side * 0.04, -0.1, 0], darken(Y, 0.08), { out: true });
      if (S === 2) k.wing(w, null, [side * 0.04, -0.02, 0], { n: 3, len: 0.5, color: O, color2: RED, side, fan: 0.8 });
      if (S === 3) k.wing(w, null, [side * 0.04, 0, 0], { n: 4, len: 0.8, glow: true, colors: [RED, O, GOLD, O], side, fan: 1.1 });
    }
    // tail feathers (flames on the rooster)
    const tail = k.grp(sq, 'tail', [0, 0.3, -0.4]);
    const tn = [3, 3, 5][S - 1];
    for (let i = 0; i < tn; i++) {
      const o = i - (tn - 1) / 2;
      k.shape(tail, 'feather', [0.17, 0.3 + 0.12 * S], [0, 0, 0], i % 2 ? O : Y, { rot: [-0.95, o * 0.42, 0], depth: 0.04 });
    }
    if (S === 3) {
      k.flame(tail, 0.85, [0, 0.0, -0.05], [RED, O, GOLD], { rot: [-1.15, 0, 0], w: 0.3 });
      k.torus(head, 0.58, 0.03, [0, 0.08, -0.2], O, { glow: true, add: true, opacity: 0.75 });
      k.circle(sq, k.drop(null, 0.16, [0, 0, 0], GOLD, { glow: true, add: true, opacity: 0.9 }), 0.78, 0.5, 2.4, 0);
      k.circle(sq, k.drop(null, 0.12, [0, 0, 0], RED, { glow: true, add: true, opacity: 0.9 }), 0.78, 0.4, 2.4, 3.1);
    }
    return k.finish({ gait: 'waddle', attack: 'peck', rate: 12, wag: 5, size: 1, stageScale: [0.9, 1.12, 1.36], voice: ['peep', 1.6] });
  },
};

// ---------------------------------------------------------------------------
// Cinder Cat -> Flame Lynx -> Inferno Panther
// ---------------------------------------------------------------------------
export const cat = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const FUR = [0x3d3548, 0x4b2c3c, 0x1f1a2b][S - 1];
    const BEL = lighten(FUR, 0.2);
    const EMB = 0xff7a3d;
    const EMB2 = 0xffc23a;
    const H = 0.42;
    k.hips.position.y = H;
    const sq = k.squash;
    for (const [n, x, z] of [['legFL', 0.17, 0.3], ['legFR', -0.17, 0.3], ['legBL', 0.17, -0.3], ['legBR', -0.17, -0.3]]) k.leg(k.hips, n, [x, -0.02, z], { len: H, r: 0.075, color: FUR, paw: lighten(FUR, 0.22) });
    const bodyR = [0.3, 0.27, 0.52];
    k.ell(sq, bodyR, [0, 0.08, 0], FUR, { out: true, cast: true });
    k.ell(sq, [0.2, 0.14, 0.34], [0, -0.03, 0.05], BEL);
    const head = k.grp(sq, 'head', [0, 0.28, 0.5]);
    k.ell(head, [0.3, 0.26, 0.26], [0, 0, 0], FUR, { out: true, cast: true });
    k.ell(head, [0.14, 0.1, 0.12], [0, -0.08, 0.2], BEL);
    k.ell(head, [0.045, 0.03, 0.03], [0, -0.03, 0.31], 0xff7d9a);
    const jaw = k.grp(head, 'jaw', [0, -0.13, 0.14]);
    k.ell(jaw, [0.1, 0.04, 0.1], [0, 0, 0.04], BEL);
    k.eyes(head, { x: 0.135, y: 0.05, z: 0.21, r: 0.07, color: 0xffb52e, slit: true, glow: true, toe: 0.3 });
    k.name(k.grp(head, null, [0, -0.08, 0.34]), 'muzzle');
    // big pointed ears with a glowing inside
    for (const side of [1, -1]) {
      const e = k.grp(head, side > 0 ? 'earL' : 'earR', [side * 0.18, 0.2, -0.02], [0, 0, -side * 0.3]);
      k.cone(e, 0.13, 0.3 + 0.03 * S, [0, 0, 0], FUR, { rz: 0.06, seg: 6, out: true });
      k.cone(e, 0.075, 0.2 + 0.02 * S, [0, 0, 0.035], EMB, { rz: 0.03, seg: 6, emissive: EMB, ei: 0.7 });
      if (S >= 2) k.cone(e, 0.025, 0.2, [0, 0.28, 0], 0x15101e, { seg: 5 });
    }
    // whisker ruff (stage 2+) and a flame collar (stage 3)
    if (S >= 2) {
      for (const side of [1, -1]) for (let i = 0; i < 3; i++) k.cone(head, 0.045, 0.2, [side * 0.26, -0.06 - i * 0.04, 0.02 - i * 0.06], lighten(FUR, 0.3), { rot: [0, 0, side * (-1.2 - i * 0.2)], seg: 5 });
    }
    if (S === 3) {
      const col = k.grp(sq, 'mane', [0, 0.2, 0.36]);
      k.around(6, (i, a) => k.flame(col, 0.34, [Math.cos(a) * 0.26, Math.sin(a) * 0.2 - 0.02, 0], [0xff4a1f, EMB, EMB2], { rot: [0, 0, a - PI / 2], w: 0.17 }), PI * 0.1, PI * 0.9);
    }
    // the tail with a flame on the end (two of them for the panther)
    const tails = S === 3 ? [[-0.12, 'tail'], [0.12, 'tail2']] : [[0, 'tail']];
    for (const [x, name] of tails) {
      const tail = k.grp(sq, name, [x, 0.12, -0.5], [0, x * 2, 0]);
      k.tube(tail, `cat-tail-${S}`, [[0, 0, 0], [0, 0.1, -0.25], [0.08, 0.45, -0.38], [0, 0.78, -0.28]], 0.075, 0.04, [0, 0, 0], FUR, { seg: 14, radial: 8 });
      k.flame(tail, 0.3 + 0.07 * S, [0, 0.76, -0.28], [EMB, EMB2, 0xfff4b0]);
    }
    // glowing cracks in the fur
    const cracks = [[1.35, 0.25, 0.3], [-1.35, 0.25, -0.3], [0.2, 1.15, 0.6], [2.7, 0.9, -0.5], [0.9, 0.7, 0.9]].slice(0, S + 2);
    for (const [az, el, sp] of cracks) k.surf(sq, [0, 0.08, 0], bodyR, az, el, [0.2, 0.14], EMB, { shape: 'zig', glow: true, spin: sp });
    return k.finish({ gait: 'trot', attack: 'swipe', rate: 10, wag: 3.2, size: 1, stageScale: [1, 1.14, 1.3], voice: ['meow', 1.1] });
  },
};

// ---------------------------------------------------------------------------
// Buzz Bee -> Volt Hornet -> Queen Thunderbee
// ---------------------------------------------------------------------------
export const bee = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const YEL = [0xffd23f, 0xffc72a, 0xffd84a][S - 1];
    const BLK = 0x2b2638;
    const SPARK = 0x7fe9ff;
    k.hips.position.y = 0.55;
    const sq = k.squash;
    k.ell(sq, [0.34, 0.32, 0.46], [0, 0, -0.05], YEL, { out: true, cast: true });
    for (const z of [-0.24, -0.02, 0.2]) {
      const r = 0.335 * Math.sqrt(1 - Math.pow((z + 0.05) / 0.46, 2));
      k.torus(sq, r * 1.01, 0.05, [0, 0, z], BLK);
    }
    const head = k.grp(sq, 'head', [0, 0.02, 0.4]);
    k.ell(head, [0.27, 0.25, 0.24], [0, 0, 0], BLK, { out: true });
    k.eyes(head, { x: 0.13, y: 0.04, z: 0.2, r: 0.1, color: 0x55d8ff, toe: 0.5 });
    k.smile(head, [0, -0.1, 0.22], 0.07);
    k.name(k.grp(head, null, [0, -0.02, 0.3]), 'muzzle');
    for (const side of [1, -1]) {
      const a = k.grp(head, side > 0 ? 'antL' : 'antR', [side * 0.09, 0.2, 0.08], [-0.5, 0, -side * 0.35]);
      k.cyl(a, 0.012, 0.02, 0.34, [0, 0, 0], BLK, { seg: 5 });
      k.ell(a, 0.05, [0, 0.36, 0], SPARK, { emissive: SPARK, ei: 1 });
    }
    k.cone(sq, 0.07, 0.22, [0, -0.03, -0.5], 0x3a2f40, { rot: [-PI / 2, 0, 0], seg: 6 });
    // two pairs of see-through wings that blur when they beat
    for (const side of [1, -1]) {
      const w = k.grp(sq, side > 0 ? 'wingL' : 'wingR', [side * 0.14, 0.3, 0], [0, 0, side * 0.8]);
      const big = S >= 2 ? 0.4 : 0.32;
      k.ell(w, [big, 0.016, 0.17], [side * (big * 0.8), 0.03, -0.05], 0xdff7ff, { opacity: 0.62, rough: 0.2 });
      k.ell(w, [big * 0.65, 0.014, 0.12], [side * big * 0.55, 0.0, -0.24], 0xcfeaff, { opacity: 0.5, rough: 0.2 });
      if (S === 3) {
        k.bolt(w, 0.34, [side * 0.35, 0.05, -0.04], SPARK, { single: true, rot: [PI / 2, 0, side * 1.2] });
        k.bolt(w, 0.26, [side * 0.55, 0.05, -0.2], 0xffe14d, { single: true, rot: [PI / 2, 0, side * 1.6] });
      }
    }
    // six tiny legs
    for (const [n, x, z] of [['legFL', 0.12, 0.16], ['legFR', -0.12, 0.16], ['legML', 0.14, -0.04], ['legMR', -0.14, -0.04], ['legBL', 0.12, -0.24], ['legBR', -0.12, -0.24]]) {
      const l = k.leg(sq, n, [x, -0.26, z], { len: 0.2, r: 0.026, color: BLK, footW: 1.4, footL: 1.4 });
      l.rotation.z = x > 0 ? 0.35 : -0.35;
    }
    // stage 2: a sharp electric look; stage 3: a crown and circling sparks
    if (S >= 2) {
      for (const z of [-0.24, -0.02, 0.2]) {
        const r = 0.335 * Math.sqrt(1 - Math.pow((z + 0.05) / 0.46, 2));
        k.torus(sq, r * 1.04, 0.022, [0, 0, z], SPARK, { glow: true, add: true, opacity: 0.9 });
      }
      for (const side of [1, -1]) k.cone(head, 0.045, 0.22, [side * 0.09, -0.12, 0.2], BLK, { rot: [PI / 2 + 0.25, 0, side * 0.35], seg: 5 });
      k.surf(sq, [0, 0, -0.05], [0.34, 0.32, 0.46], 0, 1.35, [0.1, 0.16], SPARK, { shape: 'bolt', glow: true, spin: 0 });
      k.cone(sq, 0.06, 0.2, [0, 0.3, -0.18], BLK, { seg: 5 });
      k.cone(sq, 0.05, 0.16, [0, 0.31, 0.05], BLK, { seg: 5 });
    }
    if (S === 3) {
      const crown = k.grp(head, 'crest', [0, 0.27, -0.02]);
      k.shape(crown, 'crown', [0.3, 0.18], [0, 0, 0], 0xffd23f, { glow: true, depth: 0.06, bevel: 0 });
      k.shape(crown, 'crown', [0.3, 0.18], [0, 0, 0], 0xffd23f, { glow: true, depth: 0.06, bevel: 0, rot: [0, PI / 2, 0] });
      k.circle(sq, k.ell(null, 0.07, [0, 0, 0], SPARK, { emissive: SPARK, ei: 1.5 }), 0.7, 0.2, 3.2, 0);
      k.circle(sq, k.ell(null, 0.06, [0, 0, 0], 0xffe14d, { emissive: 0xffe14d, ei: 1.5 }), 0.7, 0.1, 3.2, 2.1);
      k.circle(sq, k.ell(null, 0.06, [0, 0, 0], SPARK, { emissive: SPARK, ei: 1.5 }), 0.7, 0.3, 3.2, 4.2);
    }
    return k.finish({ gait: 'fly', attack: 'sting', hover: 0.42, flapRate: 26, flapAmp: 0.55, bob: 0.07, bobRate: 3.4, size: 1, stageScale: [0.95, 1.16, 1.36], voice: ['buzz', 1.0] });
  },
};

// ---------------------------------------------------------------------------
// Pebble Crab -> Boulder Crab -> Titan Crab
// ---------------------------------------------------------------------------
export const crab = {
  build(stage) {
    const k = new Kit(stage);
    const S = stage;
    const SHELL = [0x8c8fb4, 0x7d7fa8, 0x6a6c9a][S - 1];
    const CLAW = [0xe0674a, 0xd9553b, 0xc8452e][S - 1];
    const MOSS = 0x6fcf6a;
    const CRY = 0x66e0ff;
    k.hips.position.y = 0.2;
    const sq = k.squash;
    k.ell(sq, [0.58, 0.28, 0.44], [0, 0.14, 0], SHELL, { out: true, cast: true });
    k.ell(sq, [0.46, 0.12, 0.34], [0, 0.0, 0.03], lighten(SHELL, 0.4));
    // lumpy rocks and moss on the shell
    k.rock(sq, [0.15, 0.1, 0.13], [-0.22, 0.38, -0.05], darken(SHELL, 0.18));
    k.rock(sq, [0.11, 0.08, 0.1], [0.25, 0.36, 0.02], darken(SHELL, 0.1));
    k.ell(sq, [0.2, 0.05, 0.15], [0.04, 0.4, -0.14], MOSS);
    if (S >= 2) {
      for (const [x, z, h] of [[-0.05, 0.08, 0.34], [0.22, -0.12, 0.26]]) k.crystal(sq, 0.07, h, [x, 0.34, z], CRY);
      k.rock(sq, [0.2, 0.08, 0.16], [-0.3, 0.3, 0.12], darken(SHELL, 0.25));
    }
    if (S === 3) {
      for (const [x, z, h] of [[0.0, -0.2, 0.46], [-0.26, -0.05, 0.38], [0.3, 0.05, 0.4], [-0.12, 0.18, 0.3]]) k.crystal(sq, 0.085, h, [x, 0.32, z], CRY);
      k.circle(sq, k.rock(null, 0.09, [0, 0, 0], darken(SHELL, 0.2)), 0.85, 0.25, 1.6, 0);
      k.circle(sq, k.rock(null, 0.07, [0, 0, 0], darken(SHELL, 0.1)), 0.85, 0.35, 1.6, 2.1);
      k.circle(sq, k.rock(null, 0.08, [0, 0, 0], darken(SHELL, 0.3)), 0.85, 0.2, 1.6, 4.2);
    }
    // eyes on stalks
    const head = k.grp(sq, 'head', [0, 0.26, 0.28]);
    for (const side of [1, -1]) {
      k.cyl(head, 0.022, 0.03, 0.2, [side * 0.14, 0, 0], lighten(SHELL, 0.15), { seg: 6 });
      const g = k.grp(head, side > 0 ? 'eyeL' : 'eyeR', [side * 0.14, 0.24, 0.02]);
      k.ell(g, 0.1, [0, 0, 0], 0xffffff, { rough: 0.3, out: true });
      k.ell(g, [0.055, 0.065, 0.045], [0, 0, 0.075], 0x1b1424, { rough: 0.2 });
      k.ell(g, 0.022, [0.02, 0.03, 0.115], 0xffffff, { emissive: 0xffffff, ei: 0.6 });
    }
    k.smile(sq, [0, 0.12, 0.42], 0.09);
    k.name(k.grp(sq, null, [0, 0.14, 0.5]), 'muzzle');
    // two claws (they open and snap)
    for (const side of [1, -1]) {
      const c = k.grp(sq, side > 0 ? 'clawL' : 'clawR', [side * 0.5, 0.16, 0.26], [0, side * 0.45, 0]);
      k.ell(c, [0.07, 0.07, 0.2], [0, 0, 0.1], SHELL);
      const sc = 0.9 + 0.2 * S;
      k.ell(c, [0.2 * sc, 0.15 * sc, 0.17 * sc], [0, 0, 0.34], CLAW, { out: true });
      k.cone(c, 0.07 * sc, 0.22 * sc, [-0.07 * sc, 0.0, 0.46], darken(CLAW, 0.1), { rot: [PI / 2, 0, 0.1], seg: 6 });
      k.cone(c, 0.07 * sc, 0.22 * sc, [0.07 * sc, 0.0, 0.46], darken(CLAW, 0.1), { rot: [PI / 2, 0, -0.1], seg: 6 });
      if (S === 3) k.cone(c, 0.05, 0.18, [0, 0.14, 0.34], 0xd8c3a0, { seg: 5 });
    }
    // six legs splayed out
    for (const [n, x, z] of [['legFL', 0.4, 0.2], ['legFR', -0.4, 0.2], ['legML', 0.46, 0.0], ['legMR', -0.46, 0.0], ['legBL', 0.4, -0.2], ['legBR', -0.4, -0.2]]) {
      const l = k.leg(k.hips, n, [x, 0.04, z], { len: 0.27, r: 0.04, color: darken(SHELL, 0.1), footW: 1.4, footL: 1.6 });
      l.rotation.z = x > 0 ? 0.95 : -0.95;
      l.rotation.y = z > 0 ? (x > 0 ? -0.3 : 0.3) : z < 0 ? (x > 0 ? 0.3 : -0.3) : 0;
    }
    return k.finish({ gait: 'scuttle', attack: 'swipe', rate: 11, size: 1, stageScale: [0.95, 1.18, 1.42], voice: ['click', 1.0] });
  },
};
