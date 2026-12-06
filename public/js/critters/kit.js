// Star Critters: the building kit for creature designs. Every critter is put together from soft ellipsoids, cones,
// flat cut-out shapes (leaves, flames, bolts, feathers...), swept tubes (tails, horns, trunks) and a few glowing
// bits. Shared geometry and materials, a little ink outline on the big shapes, and named parts the animation system
// moves (head, ears, tail, legs, wings...). No DOM in here, so the designs can be built and checked in Node too.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bakeGeometry } from './bake.js';

// the tests (and a page opened with ?plain) can turn the baking at the end of Kit.finish off, to compare against it
export const SKIN = { on: !/[?&]plain\b/.test(globalThis.location?.search || '') };

export const INK = 0x2a1d3d;
export const lighten = (hex, a) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), a).getHex();
export const darken = (hex, a) => new THREE.Color(hex).lerp(new THREE.Color(0x000000), a).getHex();
export const mix = (h1, h2, a) => new THREE.Color(h1).lerp(new THREE.Color(h2), a).getHex();

const r3 = (n) => Math.round(n * 1000) / 1000;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Geometry: shared, and shaded (lighter on top, darker underneath) so every part looks soft and rounded
// ---------------------------------------------------------------------------
const geos = new Map();
function shade(g, lo = 0.7) {
  g.computeBoundingBox();
  const b = g.boundingBox;
  const pos = g.attributes.position;
  const h = Math.max(1e-6, b.max.y - b.min.y);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = lo + (1 - lo) * ((pos.getY(i) - b.min.y) / h);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
export function geo(key, make, lo) {
  let g = geos.get(key);
  if (!g) {
    g = shade(make(), lo);
    geos.set(key, g);
  }
  return g;
}

// Spheres come in four levels of detail, picked by how big the piece ends up in the world (see Kit.finish): the big
// parts of a body stay smooth, while eyes, spots and toes are built from far fewer triangles, which nobody can tell
// apart. A fight has up to sixteen critters on screen, so it adds up (about half the triangles of a critter).
const SPHERE_LODS = [
  { min: 0.3, w: 22, h: 16 },
  { min: 0.14, w: 16, h: 11 },
  { min: 0.045, w: 12, h: 8 },
  { min: 0, w: 8, h: 6 },
];
const sphereGeo = (lod) => geo(lod === SPHERE_LODS[0] ? 'sphere' : `sphere:${lod.w}x${lod.h}`, () => new THREE.SphereGeometry(1, lod.w, lod.h));

// flat cut-out shapes in a 1 x 1 box, base at the origin, pointing up (+y)
export const SHAPES = {
  leaf: () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.58, 0.12, 0.52, 0.78, 0, 1);
    s.bezierCurveTo(-0.52, 0.78, -0.58, 0.12, 0, 0);
    return s;
  },
  petal: () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.55, 0.15, 0.55, 0.95, 0, 1);
    s.bezierCurveTo(-0.55, 0.95, -0.55, 0.15, 0, 0);
    return s;
  },
  flame: () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.52, 0, 0.62, 0.45, 0.3, 0.72);
    s.bezierCurveTo(0.36, 0.86, 0.2, 0.97, 0.05, 1.12);
    s.bezierCurveTo(0.02, 0.92, -0.12, 0.86, -0.22, 0.74);
    s.bezierCurveTo(-0.64, 0.46, -0.52, 0, 0, 0);
    return s;
  },
  bolt: () => {
    const s = new THREE.Shape();
    const p = [[0.2, 1], [-0.3, 0.42], [0.03, 0.42], [-0.22, 0], [0.36, 0.6], [0.06, 0.6], [0.36, 1]];
    s.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) s.lineTo(p[i][0], p[i][1]);
    s.closePath();
    return s;
  },
  star: () => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + Math.PI / 2;
      const r = i % 2 ? 0.22 : 0.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r + 0.5;
      if (i) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
    s.closePath();
    return s;
  },
  feather: () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.34, 0.3, 0.14, 1);
    s.quadraticCurveTo(-0.06, 0.9, -0.24, 0.5);
    s.quadraticCurveTo(-0.3, 0.18, 0, 0);
    return s;
  },
  fin: () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.05, 0.5, 0.45, 0.85, 0.95, 1);
    s.bezierCurveTo(0.7, 0.55, 0.5, 0.25, 0.42, 0);
    s.closePath();
    return s;
  },
  crown: () => {
    const s = new THREE.Shape();
    const p = [[-0.5, 0], [-0.5, 0.7], [-0.25, 0.4], [0, 1], [0.25, 0.4], [0.5, 0.7], [0.5, 0]];
    s.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) s.lineTo(p[i][0], p[i][1]);
    s.closePath();
    return s;
  },
  spike: () => {
    const s = new THREE.Shape();
    s.moveTo(-0.5, 0);
    s.quadraticCurveTo(-0.15, 0.4, 0, 1);
    s.quadraticCurveTo(0.15, 0.4, 0.5, 0);
    s.closePath();
    return s;
  },
  cloud: () => {
    const s = new THREE.Shape();
    s.moveTo(0.1, 0.05);
    s.bezierCurveTo(-0.15, 0.05, -0.15, 0.5, 0.1, 0.5);
    s.bezierCurveTo(0.1, 0.9, 0.55, 0.95, 0.6, 0.6);
    s.bezierCurveTo(0.95, 0.65, 1.0, 0.1, 0.7, 0.05);
    s.closePath();
    return s;
  },
  zig: () => {
    // a lightning-shaped squiggle for fur marks
    const s = new THREE.Shape();
    const p = [[-0.5, 0.15], [-0.1, 0.55], [-0.05, 0.3], [0.4, 0.85], [0.1, 0.4], [0.05, 0.62], [-0.4, 0]];
    s.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) s.lineTo(p[i][0], p[i][1]);
    s.closePath();
    return s;
  },
  stripe: () => {
    // a tapering bar, used for tiger stripes and the like
    const s = new THREE.Shape();
    s.moveTo(-0.5, 0);
    s.quadraticCurveTo(-0.3, 0.5, -0.12, 1);
    s.lineTo(0.12, 1);
    s.quadraticCurveTo(0.3, 0.5, 0.5, 0);
    s.closePath();
    return s;
  },
  heart: () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(-0.7, 0.45, -0.45, 1.05, 0, 0.75);
    s.bezierCurveTo(0.45, 1.05, 0.7, 0.45, 0, 0);
    return s;
  },
};

export function shapeGeo(name, depth = 0.05, bevel = 0.014) {
  return geo(`shape:${name}:${depth}:${bevel}`, () => {
    const g = new THREE.ExtrudeGeometry(SHAPES[name](), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 10 });
    g.translate(0, 0, -depth / 2);
    return g;
  }, 0.82);
}

// a teardrop of revolution: flames, bubbles, drops (base at the origin, tip up)
export function dropGeo(sharp = 0.7, seg = 12) {
  return geo(`drop:${sharp}:${seg}`, () => {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const y = i / 18;
      const r = 0.5 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(y, sharp))), 0.9);
      pts.push(new THREE.Vector2(Math.max(r, 0.0001), y));
    }
    return new THREE.LatheGeometry(pts, seg);
  }, 0.85);
}

// a tube swept along a curve, thick at one end and thin at the other (tails, horns, trunks, antlers, vines)
export function tubeGeo(key, points, r0, r1, seg = 12, radial = 8) {
  return geo(`tube:${key}`, () => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const frames = curve.computeFrenetFrames(seg, false);
    const pos = [];
    const nor = [];
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const P = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const r = r0 + (r1 - r0) * Math.pow(t, 0.9);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU;
        const dx = N.x * Math.cos(a) + B.x * Math.sin(a);
        const dy = N.y * Math.cos(a) + B.y * Math.sin(a);
        const dz = N.z * Math.cos(a) + B.z * Math.sin(a);
        pos.push(P.x + dx * r, P.y + dy * r, P.z + dz * r);
        nor.push(dx, dy, dz);
      }
    }
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    // a rounded tip
    const tipP = curve.getPointAt(1);
    const tan = curve.getTangentAt(1);
    const tip = pos.length / 3;
    pos.push(tipP.x + tan.x * r1 * 0.9, tipP.y + tan.y * r1 * 0.9, tipP.z + tan.z * r1 * 0.9);
    nor.push(tan.x, tan.y, tan.z);
    for (let j = 0; j < radial; j++) idx.push(seg * (radial + 1) + j, tip, seg * (radial + 1) + j + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }, 0.78);
}

// ---------------------------------------------------------------------------
// Materials (shared; each critter clones the ones it uses so it can flash and glow on its own)
// ---------------------------------------------------------------------------
const mats = new Map();
export function mat(color, o = {}) {
  const key = ['m', color, o.rough ?? 0.62, o.metal ?? 0, o.flat ? 1 : 0, o.emissive ?? 0, o.ei ?? 0, o.opacity ?? 1].join('|');
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.62, metalness: o.metal ?? 0, flatShading: !!o.flat, vertexColors: true });
    if (o.emissive) {
      m.emissive = new THREE.Color(o.emissive);
      m.emissiveIntensity = o.ei ?? 0.5;
    }
    if (o.opacity != null && o.opacity < 1) {
      m.transparent = true;
      m.opacity = o.opacity;
      m.depthWrite = false;
    }
    m.userData.skin = true;
    mats.set(key, m);
  }
  return m;
}
// unlit bright material (flames, sparks, glows)
export function glow(color, o = {}) {
  const key = ['g', color, o.opacity ?? 1, o.add ? 1 : 0, o.double ? 1 : 0].join('|');
  let m = mats.get(key);
  if (!m) {
    const transparent = !!o.add || (o.opacity != null && o.opacity < 1);
    m = new THREE.MeshBasicMaterial({
      color,
      transparent,
      opacity: o.opacity ?? 1,
      blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !o.add && !transparent,
      side: o.double ? THREE.DoubleSide : THREE.FrontSide,
      toneMapped: false,
    });
    mats.set(key, m);
  }
  return m;
}
const outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
// A skinned mesh turns its normals by the bone matrices, which is only right while the bones are not squashed. These
// critters squash and stretch all the time, so this has the shader turn them the proper way (by the inverse transpose)
// and a squashed belly keeps the light it should. (Every critter's copy of a skin material gets it: see creature.js)
export function fixSkinNormals(m) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinnormal_vertex>',
      `#ifdef USE_SKINNING
        mat4 skinMatrix = mat4( 0.0 );
        skinMatrix += skinWeight.x * boneMatX;
        skinMatrix += skinWeight.y * boneMatY;
        skinMatrix += skinWeight.z * boneMatZ;
        skinMatrix += skinWeight.w * boneMatW;
        skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
        objectNormal = normalize( transpose( inverse( mat3( skinMatrix ) ) ) * objectNormal );
      #endif`,
    );
  };
  m.customProgramCacheKey = () => 'critter-skin-normals';
  return m;
}

// the one material a whole critter's worth of different colours is baked into (the colours live in the vertices)
const skinMats = new Map();
function skinMat(m, key) {
  let c = skinMats.get(key);
  if (!c) {
    c = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: m.roughness, metalness: m.metalness, flatShading: m.flatShading, vertexColors: true });
    c.emissive.copy(m.emissive);
    c.emissiveIntensity = m.emissiveIntensity;
    c.userData.skin = true;
    skinMats.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------------------
// The kit
// ---------------------------------------------------------------------------
const V3 = (a) => (Array.isArray(a) ? new THREE.Vector3(a[0], a[1], a[2]) : new THREE.Vector3(a, a, a));

export class Kit {
  constructor(stage = 1) {
    this.stage = stage;
    this.root = new THREE.Group();
    this.parts = {};
    this.flames = []; // flicker
    this.orbit = []; // things that circle: { obj, r, speed, y, phase, bob }
    this.spin = []; // things that turn slowly: { obj, speed, axis }
    this.sway = []; // things that sway in the wind: { obj, amp, speed, phase }
    this.hips = this.grp(this.root, 'hips', [0, 0, 0]);
    this.squash = this.grp(this.hips, 'squash', [0, 0, 0]);
    this.n = 0;
  }

  // a joint: an empty group other parts hang from, named so the animation can find it
  grp(parent, name, pos = [0, 0, 0], rot = [0, 0, 0]) {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    (parent || this.root).add(g);
    if (name) this.parts[name] = g;
    return g;
  }

  name(obj, name) {
    if (name) this.parts[name] = obj;
    return obj;
  }

  _mesh(parent, geometry, material, pos, o = {}) {
    const m = new THREE.Mesh(geometry, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (o.rot) m.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
    if (o.cast) m.castShadow = true;
    if (o.out) {
      const h = new THREE.Mesh(geometry, outlineMat);
      h.scale.setScalar(o.outScale ?? 1.07);
      m.add(h);
    }
    (parent || this.root).add(m);
    this.n += 1;
    if (o.name) this.parts[o.name] = m;
    return m;
  }

  // an ellipsoid (radii, centre, colour). the workhorse
  ell(parent, r, pos, color, o = {}) {
    const m = this._mesh(parent, sphereGeo(SPHERE_LODS[0]), o.mat || mat(color, o), pos, o);
    m.userData.sph = true;
    const rr = Array.isArray(r) ? r : [r, r, r];
    m.scale.set(rr[0], rr[1], rr[2]);
    return m;
  }

  // a cone (radius, height), base at the centre, pointing up
  cone(parent, r, h, pos, color, o = {}) {
    const seg = o.seg || 10;
    const m = this._mesh(parent, geo(`cone:${seg}`, () => new THREE.ConeGeometry(1, 1, seg).translate(0, 0.5, 0)), o.mat || mat(color, o), pos, o);
    m.scale.set(r, h, o.rz ?? r);
    return m;
  }

  // a cylinder (top radius, bottom radius, height), base at the centre
  cyl(parent, rt, rb, h, pos, color, o = {}) {
    const seg = o.seg || 10;
    const ratio = r3(rt / Math.max(rb, 0.0001));
    const m = this._mesh(parent, geo(`cyl:${ratio}:${seg}`, () => new THREE.CylinderGeometry(ratio, 1, 1, seg).translate(0, 0.5, 0)), o.mat || mat(color, o), pos, o);
    m.scale.set(rb, h, o.rz ?? rb);
    return m;
  }

  box(parent, size, pos, color, o = {}) {
    const m = this._mesh(parent, geo('rbox', () => new RoundedBoxGeometry(1, 1, 1, 2, 0.14)), o.mat || mat(color, o), pos, o);
    m.scale.set(size[0], size[1], size[2]);
    return m;
  }

  // a chunky faceted rock or crystal
  rock(parent, r, pos, color, o = {}) {
    const m = this._mesh(parent, geo('rock', () => new THREE.DodecahedronGeometry(1, 0)), o.mat || mat(color, { flat: true, rough: 0.9, ...o }), pos, o);
    const rr = Array.isArray(r) ? r : [r, r, r];
    m.scale.set(rr[0], rr[1], rr[2]);
    return m;
  }

  crystal(parent, r, h, pos, color, o = {}) {
    const m = this._mesh(parent, geo('crystal', () => new THREE.OctahedronGeometry(1, 0).scale(1, 1, 1)), o.mat || mat(color, { flat: true, rough: 0.25, metal: 0.1, emissive: o.emissive ?? color, ei: o.ei ?? 0.35, ...o }), pos, o);
    m.scale.set(r, h, r);
    return m;
  }

  torus(parent, r, tube, pos, color, o = {}) {
    const arc = o.arc ?? TAU;
    const m = this._mesh(parent, geo(`torus:${r3(tube / r)}:${r3(arc)}`, () => new THREE.TorusGeometry(1, tube / r, 8, 24, arc)), o.mat || (o.glow ? glow(color, o) : mat(color, o)), pos, o);
    m.scale.setScalar(r);
    return m;
  }

  // a flat cut-out (leaf, flame, bolt, feather, fin...): size [w, h] or one number, base at the centre, pointing up
  shape(parent, name, size, pos, color, o = {}) {
    const m = this._mesh(parent, shapeGeo(name, o.depth ?? 0.05, o.bevel ?? 0.014), o.mat || (o.glow ? glow(color, o) : mat(color, { rough: 0.7, ...o })), pos, o);
    const s = Array.isArray(size) ? size : [size, size];
    m.scale.set(s[0], s[1], o.sz ?? 1);
    if (o.glow) m.userData.glow = true;
    return m;
  }

  // a swept tube: the key names it in the cache, points trace the spine, radii taper from r0 to r1
  tube(parent, key, points, r0, r1, pos, color, o = {}) {
    const m = this._mesh(parent, tubeGeo(key, points, r0, r1, o.seg || 12, o.radial || 8), o.mat || mat(color, o), pos, o);
    return m;
  }

  drop(parent, size, pos, color, o = {}) {
    const m = this._mesh(parent, dropGeo(o.sharp ?? 0.7), o.mat || (o.glow !== false && o.glow ? glow(color, o) : mat(color, o)), pos, o);
    const s = Array.isArray(size) ? size : [size, size, size];
    m.scale.set(s[0], s[1], s[2]);
    return m;
  }

  // a living flame: nested teardrops that flicker. colours [outer, inner]
  flame(parent, size, pos, colors = [0xff7a1f, 0xffd23f], o = {}) {
    const g = this.grp(parent, o.name, pos, o.rot || [0, 0, 0]);
    const w = o.w ?? size * 0.55;
    const a = this.drop(g, [w, size, w], [0, 0, 0], colors[0], { glow: true, sharp: 0.62 });
    const b = this.drop(g, [w * 0.62, size * 0.72, w * 0.62], [0, size * 0.03, 0], colors[1], { glow: true, sharp: 0.62 });
    const c = colors[2] != null ? this.drop(g, [w * 0.32, size * 0.42, w * 0.32], [0, size * 0.05, 0], colors[2], { glow: true, sharp: 0.62 }) : null;
    g.userData.rz = o.rot ? o.rot[2] : 0;
    g.userData.flick = { phase: Math.random() * 6, amp: o.amp ?? 0.18, speed: o.speed ?? 13, base: g.scale.clone() };
    g.userData.layers = [a, b, c].filter(Boolean);
    this.flames.push(g);
    return g;
  }

  // a glowing lightning bolt cut-out
  bolt(parent, size, pos, color = 0xffe14d, o = {}) {
    const g = this.grp(parent, o.name, pos, o.rot || [0, 0, 0]);
    this.shape(g, 'bolt', [size * 0.7, size], [0, 0, 0], color, { glow: true, depth: 0.04, bevel: 0 });
    if (!o.single) this.shape(g, 'bolt', [size * 0.7, size], [0, 0, 0], color, { glow: true, depth: 0.04, bevel: 0, rot: [0, Math.PI / 2, 0] });
    g.userData.flick = { phase: Math.random() * 6, amp: 0.22, speed: 21, base: g.scale.clone(), blink: true };
    this.flames.push(g);
    return g;
  }

  // a mark stuck on an ellipsoid's surface. az = angle round from the front, el = angle up from the side
  surf(parent, centre, radii, az, el, size, color, o = {}) {
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const inset = o.inset ?? 0.985;
    const p = new THREE.Vector3(centre[0] + dir.x * radii[0] * inset, centre[1] + dir.y * radii[1] * inset, centre[2] + dir.z * radii[2] * inset);
    const n = new THREE.Vector3(dir.x / radii[0], dir.y / radii[1], dir.z / radii[2]).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), o.spin ?? 0);
    q.multiply(spin);
    const s = Array.isArray(size) ? size : [size, size];
    let m;
    if (o.shape) {
      m = this._mesh(parent, shapeGeo(o.shape, o.depth ?? 0.04, o.bevel ?? 0.01), o.glow ? glow(color, o) : mat(color, { rough: 0.7, ...o }), null, {});
      m.scale.set(s[0], s[1], 1);
    } else {
      m = this._mesh(parent, sphereGeo(SPHERE_LODS[0]), o.glow ? glow(color, o) : mat(color, { rough: 0.7, ...o }), null, {});
      m.userData.sph = true;
      m.scale.set(s[0], s[1], o.thick ?? Math.min(s[0], s[1]) * 0.25);
    }
    m.position.copy(p);
    m.quaternion.copy(q);
    if (o.name) this.parts[o.name] = m;
    return m;
  }

  // two eyes. x/y/z place the left one (+x), the right is mirrored.
  eyes(parent, o = {}) {
    const x = o.x ?? 0.14;
    const y = o.y ?? 0;
    const z = o.z ?? 0.3;
    const r = o.r ?? 0.07;
    const make = (side, name) => {
      const g = this.grp(parent, name, [x * side, y, z], [0, side * (o.toe ?? 0.3), 0]);
      if (o.sclera) this.ell(g, [r * 1.25, r * 1.3, r * 0.6], [0, 0, 0], o.sclera, { rough: 0.3 });
      const iris = o.color ?? 0x1b1424;
      const e = this.ell(g, [r, r * 1.18, r * 0.62], [0, 0, o.sclera ? r * 0.25 : 0], iris, { rough: 0.18, emissive: o.glow ? iris : 0, ei: 0.8 });
      if (o.pupil) this.ell(g, [r * 0.55, r * 0.8, r * 0.3], [0, 0, r * 0.52], o.pupil, { rough: 0.2 });
      if (o.slit) this.ell(g, [r * 0.16, r * 0.95, r * 0.3], [0, 0, r * 0.5], 0x120a18, { rough: 0.2 });
      if (o.shine !== false) {
        this.ell(g, [r * 0.34, r * 0.34, r * 0.2], [r * 0.34, r * 0.42, r * 0.5], 0xffffff, { rough: 0.1, emissive: 0xffffff, ei: 0.6 });
        this.ell(g, [r * 0.17, r * 0.17, r * 0.12], [-r * 0.3, -r * 0.35, r * 0.52], 0xffffff, { rough: 0.1, emissive: 0xffffff, ei: 0.5 });
      }
      g.userData.eye = e;
      return g;
    };
    return [make(1, 'eyeL'), make(-1, 'eyeR')];
  }

  // angry or sleepy eyebrows / eyelids
  brows(parent, o = {}) {
    const x = o.x ?? 0.14;
    for (const side of [1, -1]) {
      const b = this.ell(parent, [o.w ?? 0.1, o.h ?? 0.028, 0.03], [x * side, o.y ?? 0.12, o.z ?? 0.3], o.color ?? INK, { rough: 0.5 });
      b.rotation.z = -side * (o.angle ?? 0.45);
      b.rotation.y = side * 0.3;
    }
  }

  smile(parent, pos, w = 0.1, color = 0x3a1f2f) {
    const m = this._mesh(parent, geo('smile', () => new THREE.TorusGeometry(1, 0.13, 6, 14, Math.PI)), mat(color, { rough: 0.5 }), pos, { rot: [0, 0, Math.PI] });
    m.scale.set(w, w * 0.7, w);
    return m;
  }

  cheeks(parent, o = {}) {
    for (const side of [1, -1]) {
      const c = this.ell(parent, [o.r ?? 0.05, (o.r ?? 0.05) * 0.7, 0.02], [(o.x ?? 0.2) * side, o.y ?? -0.05, o.z ?? 0.28], o.color ?? 0xff8fa8, { rough: 0.7, opacity: 0.75 });
      c.rotation.y = side * 0.5;
    }
  }

  // a leg that hangs from a joint: a tapering ellipsoid and a foot
  leg(parent, name, pos, o = {}) {
    const g = this.grp(parent, name, pos);
    const len = o.len ?? 0.4;
    const r = o.r ?? 0.09;
    this.ell(g, [r, len * 0.56, r], [0, -len * 0.5, 0], o.color ?? 0x888888, { out: o.out });
    this.ell(g, [r * (o.footW ?? 1.25), r * 0.75, r * (o.footL ?? 1.7)], [0, -len + r * 0.5, r * 0.7], o.paw ?? o.color ?? 0x888888, { out: o.out });
    if (o.claws) for (const dx of [-0.5, 0, 0.5]) this.cone(g, r * 0.22, r * 0.55, [dx * r * 1.3, -len + r * 0.45, r * 2.3], o.claws, { seg: 5, rot: [Math.PI / 2, 0, 0] });
    return g;
  }

  // an arm that hangs from a shoulder, with a hand ball
  arm(parent, name, pos, o = {}) {
    const g = this.grp(parent, name, pos, o.rot || [0, 0, 0]);
    const len = o.len ?? 0.32;
    const r = o.r ?? 0.07;
    this.ell(g, [r, len * 0.56, r], [0, -len * 0.5, 0], o.color ?? 0x888888, { out: o.out });
    this.ell(g, [r * 1.15, r * 1.1, r * 1.15], [0, -len, 0], o.paw ?? o.color ?? 0x888888, { out: o.out });
    return g;
  }

  // a feathered wing fanned from a shoulder joint (side +1 = left)
  wing(parent, name, pos, o = {}) {
    const g = this.grp(parent, name, pos);
    const n = o.n ?? 4;
    const len = o.len ?? 0.6;
    const side = o.side ?? 1;
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0.5 : i / (n - 1);
      const a = side * (0.25 + k * (o.fan ?? 1.2));
      const f = this.shape(g, 'feather', [len * 0.34, len * (1 - k * 0.3)], [0, 0, i * 0.004], o.glow ? o.colors[i % o.colors.length] : mix(o.color ?? 0xffffff, o.color2 ?? o.color ?? 0xffffff, k), { glow: o.glow, add: o.add, opacity: o.opacity, depth: 0.03, bevel: 0.01, double: true, rot: [0, 0, -a] });
      void f;
    }
    return g;
  }

  // cluster of fluffy puffs (a pom-pom tail, a cloud, a mane)
  puff(parent, r, pos, color, n = 4, o = {}) {
    const g = this.grp(parent, o.name, pos);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      this.ell(g, r * (i ? 0.72 : 1), [Math.cos(a) * r * 0.55 * (i ? 1 : 0), Math.sin(a * 1.3) * r * 0.45 * (i ? 1 : 0), Math.sin(a) * r * 0.55 * (i ? 1 : 0)], color, { out: o.out });
    }
    return g;
  }

  // call fn(i, angle) n times round a circle (manes, crests, petals, spikes)
  around(n, fn, start = 0, span = TAU) {
    for (let i = 0; i < n; i++) fn(i, start + (i / (span === TAU ? n : Math.max(1, n - 1))) * span);
  }

  // a ring of orbiters circling this joint
  circle(parent, obj, r, y, speed, phase = 0) {
    parent.add(obj);
    this.orbit.push({ obj, r, y, speed, phase, bob: 0.06 });
    return obj;
  }

  // fewer triangles for the small spheres, by their size in the world (an outline shares its sphere's geometry)
  detail() {
    this.root.traverse((m) => {
      if (!m.isMesh || !m.userData.sph) return;
      const lod = SPHERE_LODS.find((l) => m.matrixWorld.getMaxScaleOnAxis() >= l.min);
      const g = sphereGeo(lod);
      const old = m.geometry;
      if (old === g) return;
      m.geometry = g;
      for (const c of m.children) if (c.isMesh && c.geometry === old) c.geometry = g;
    });
  }

  // A critter is dozens of little meshes, and a phone pays for every one it draws. So once it is built, all its pieces
  // are glued into a few skinned meshes (one for each kind of material, the colours kept in the vertices), and the
  // joints become the bones: each piece is stuck to its nearest joint, and the animation carries on moving the joints
  // exactly as before. What moves on its own (orbiters) or hides and shows (blinking bolts), or is see-through, stays
  // a mesh of its own.
  skinUp(rig) {
    const root = this.root;
    rig.root.updateMatrixWorld(true);
    const live = new Set([root]);
    for (const o of Object.values(this.parts)) live.add(o);
    for (const f of this.flames) live.add(f);
    for (const b of this.orbit) live.add(b.obj);
    for (const s of this.spin) live.add(s.obj);
    for (const s of this.sway) live.add(s.obj);
    const hold = new Set();
    for (const f of this.flames) if (f.userData.flick && f.userData.flick.blink) f.traverse((o) => hold.add(o));
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const bones = [];
    const boneOf = new Map();
    const buckets = new Map();
    const done = [];
    root.traverse((o) => {
      if (!o.isMesh || live.has(o) || hold.has(o)) return;
      const m = o.material;
      if (Array.isArray(m) || m.transparent || !o.geometry.attributes.position) return;
      let p = o;
      while (p && !live.has(p)) {
        if (!p.visible) return;
        p = p.parent;
      }
      if (!p) return;
      if (!boneOf.has(p)) {
        boneOf.set(p, bones.length);
        bones.push(p);
      }
      let key = m.uuid;
      let material = m;
      let tint = null;
      if (m.userData.skin) {
        key = ['s', m.roughness, m.metalness, m.flatShading ? 1 : 0, m.emissive.getHex(), m.emissiveIntensity].join('|');
        material = skinMat(m, key);
        tint = m.color;
      }
      key += o.castShadow ? '|c' : '';
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { material, cast: o.castShadow, items: [] }));
      b.items.push({ geometry: o.geometry, matrix: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), bone: boneOf.get(p), tint });
      done.push(o);
    });
    if (!done.length) return;
    const skinned = [];
    for (const b of buckets.values()) {
      const s = new THREE.SkinnedMesh(bakeGeometry(b.items, { color: !!b.material.vertexColors, skin: true }), b.material);
      s.castShadow = b.cast;
      s.frustumCulled = false; // the bones move it far from where it was bound, so it is simply always drawn
      root.add(s);
      skinned.push(s);
    }
    for (const o of done) o.removeFromParent();
    root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    for (const s of skinned) s.bind(skeleton, s.matrixWorld);
    rig.skeleton = skeleton;
    rig.skinned = skinned;
  }

  // done: size the whole thing for its stage, measure it, and hand back a rig
  finish(params = {}) {
    const stageScale = params.stageScale || [1, 1.14, 1.28];
    // size it by its body and head (the pieces that cast shadows), so tails, flames, manes and wings can stick out
    // without making the whole critter small, and a long or tall one is not left huge
    // (the things that circle round it are left out of every measurement)
    const away = this.orbit.map((b) => {
      const p = b.obj.parent;
      if (p) p.remove(b.obj);
      return [p, b.obj];
    });
    this.root.updateMatrixWorld(true);
    const core = new THREE.Box3();
    this.root.traverse((o) => {
      if (o.isMesh && o.castShadow) core.union(new THREE.Box3().setFromObject(o));
    });
    let fit = 1;
    if (!core.isEmpty()) {
      const c = core.getSize(new THREE.Vector3());
      const bulk = Math.cbrt(Math.max(0.01, c.x * c.y * c.z));
      const foot = Math.max(c.x, c.z);
      fit = Math.min(1.4 / bulk, (params.foot ?? 1.8) / Math.max(0.01, foot), (params.tall ?? 2.0) / Math.max(0.01, c.y));
    }
    const s = (params.size ?? 1) * fit * (stageScale[this.stage - 1] ?? 1);
    this.root.scale.setScalar(s);
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3());
    // put the feet on the ground
    for (const [p, o] of away) if (p) p.add(o);
    this.root.updateMatrixWorld(true);
    this.detail();
    const lift = -box.min.y;
    const hover = (params.hover ?? 0) * s;
    this.root.position.y = lift + hover;
    // the root is wrapped so that the lift stays out of the animation's way
    const wrap = new THREE.Group();
    wrap.add(this.root);
    wrap.userData.height = size.y + hover;
    wrap.userData.radius = Math.max(size.x, size.z) * 0.5;
    wrap.userData.scale = s;
    const rig = {
      root: wrap,
      inner: this.root,
      parts: this.parts,
      flames: this.flames,
      orbit: this.orbit,
      spin: this.spin,
      sway: this.sway,
      params: { gait: 'trot', attack: 'lunge', stride: 1, ...params },
      pieces: this.n,
      height: size.y + hover,
      radius: Math.max(size.x, size.z) * 0.5,
      scale: s,
      skinned: [],
      skeleton: null,
    };
    if (SKIN.on) this.skinUp(rig);
    return rig;
  }
}

export { THREE, V3 };
