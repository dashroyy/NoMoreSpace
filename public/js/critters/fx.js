// Star Critters: effects. A soft-sprite particle system (flames, leaves, drops, sparks, hearts, shards...), plus rings,
// domes, jagged lightning, marks on the ground and shield bubbles, and the "look" of each element's hits, shots and
// powers. The scene calls updateFx every frame; everything else is fire-and-forget.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// the sprites in the atlas (a 4 x 4 sheet drawn at start-up)
export const FR = { dot: 0, ring: 1, spark: 2, star: 3, leaf: 4, drop: 5, heart: 6, note: 7, plus: 8, flame: 9, smoke: 10, streak: 11, shard: 12, snow: 13, bubble: 14, petal: 15 };

// what each element looks like
export const THEME = {
  blaze: { c1: 0xff7a3d, c2: 0xffd23f, core: 0xfff2b0, dark: 0x6a2410, name: 'fire' },
  sprout: { c1: 0x5fd068, c2: 0xc8ff7a, core: 0xf4ffe0, dark: 0x2c7a36, name: 'leaves' },
  rock: { c1: 0xb08d6a, c2: 0xe0c9a0, core: 0xfff3dc, dark: 0x5a4632, name: 'stone' },
  zap: { c1: 0xffd23f, c2: 0x7fe0ff, core: 0xffffff, dark: 0x8a6b00, name: 'lightning' },
  splash: { c1: 0x4fb3ff, c2: 0xbfe9ff, core: 0xffffff, dark: 0x1f5fa8, name: 'water' },
};

let root = null;
let camera = null;
let renderer = null;
let atlas = null;
const items = new Set();
let norm = null;
let add = null;
const colorCache = new Map();
const _c = new THREE.Color();

function rgb(hex) {
  let c = colorCache.get(hex);
  if (!c) {
    _c.set(hex);
    c = [_c.r, _c.g, _c.b];
    colorCache.set(hex, c);
  }
  return c;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const R = (v, d) => (Array.isArray(v) ? rnd(v[0], v[1]) : v ?? d);

// ---------------------------------------------------------------------------
// The sprite sheet
// ---------------------------------------------------------------------------
function makeAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const cell = (i, draw) => {
    g.save();
    g.translate((i % 4) * 64 + 32, Math.floor(i / 4) * 64 + 32);
    draw(g);
    g.restore();
  };
  const glowDot = (g, r, a0 = 1) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, `rgba(255,255,255,${a0})`);
    gr.addColorStop(0.4, `rgba(255,255,255,${a0 * 0.6})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
  };
  cell(FR.dot, (g) => glowDot(g, 29));
  cell(FR.ring, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, 24, 0, TAU);
    g.stroke();
    const gr = g.createRadialGradient(0, 0, 16, 0, 0, 31);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-32, -32, 64, 64);
  });
  cell(FR.spark, (g) => {
    glowDot(g, 14, 0.7);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, -30);
    g.quadraticCurveTo(3, -3, 30, 0);
    g.quadraticCurveTo(3, 3, 0, 30);
    g.quadraticCurveTo(-3, 3, -30, 0);
    g.quadraticCurveTo(-3, -3, 0, -30);
    g.fill();
  });
  cell(FR.star, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const r = i % 2 ? 12 : 28;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  });
  cell(FR.leaf, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, -29);
    g.bezierCurveTo(24, -12, 22, 16, 0, 29);
    g.bezierCurveTo(-22, 16, -24, -12, 0, -29);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.22)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(0, -24);
    g.lineTo(0, 27);
    g.stroke();
  });
  cell(FR.drop, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, -29);
    g.bezierCurveTo(12, -10, 22, 2, 22, 12);
    g.arc(0, 12, 22, 0, Math.PI, false);
    g.bezierCurveTo(-22, 2, -12, -10, 0, -29);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.ellipse(-8, 8, 4, 8, 0.4, 0, TAU);
    g.fill();
  });
  cell(FR.heart, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, 24);
    g.bezierCurveTo(-34, 0, -22, -28, 0, -12);
    g.bezierCurveTo(22, -28, 34, 0, 0, 24);
    g.fill();
  });
  cell(FR.note, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(-8, 18, 11, 8, -0.4, 0, TAU);
    g.fill();
    g.fillRect(1, -24, 5, 42);
    g.beginPath();
    g.moveTo(6, -24);
    g.quadraticCurveTo(26, -16, 22, 4);
    g.quadraticCurveTo(18, -8, 6, -10);
    g.fill();
  });
  cell(FR.plus, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(-9, -27, 18, 54, 6);
    g.roundRect(-27, -9, 54, 18, 6);
    g.fill();
  });
  cell(FR.flame, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, 29);
    g.bezierCurveTo(24, 29, 28, 4, 12, -12);
    g.bezierCurveTo(14, -4, 8, -8, 6, -18);
    g.bezierCurveTo(4, -26, 0, -30, 0, -30);
    g.bezierCurveTo(0, -16, -6, -12, -13, -2);
    g.bezierCurveTo(-30, 14, -22, 29, 0, 29);
    g.fill();
  });
  cell(FR.smoke, (g) => {
    for (const [x, y, r] of [[0, 0, 20], [-12, 6, 14], [12, 5, 15], [4, -11, 14], [-8, -8, 11]]) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.85)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  });
  cell(FR.streak, (g) => {
    const gr = g.createLinearGradient(-30, 0, 30, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-30, 0);
    g.quadraticCurveTo(0, -5, 30, 0);
    g.quadraticCurveTo(0, 5, -30, 0);
    g.fill();
  });
  cell(FR.shard, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(-6, -28);
    g.lineTo(18, -6);
    g.lineTo(12, 26);
    g.lineTo(-20, 18);
    g.lineTo(-24, -10);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath();
    g.moveTo(-6, -28);
    g.lineTo(0, 4);
    g.lineTo(-24, -10);
    g.closePath();
    g.fill();
  });
  cell(FR.snow, (g) => {
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      g.save();
      g.rotate((i / 3) * Math.PI);
      g.beginPath();
      g.moveTo(0, -26);
      g.lineTo(0, 26);
      g.moveTo(-8, -17);
      g.lineTo(0, -9);
      g.lineTo(8, -17);
      g.moveTo(-8, 17);
      g.lineTo(0, 9);
      g.lineTo(8, 17);
      g.stroke();
      g.restore();
    }
  });
  cell(FR.bubble, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 3.4;
    g.beginPath();
    g.arc(0, 0, 25, 0, TAU);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.ellipse(-9, -9, 6, 4, -0.7, 0, TAU);
    g.fill();
  });
  cell(FR.petal, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, 26);
    g.bezierCurveTo(26, 14, 24, -22, 0, -26);
    g.bezierCurveTo(-24, -22, -26, 14, 0, 26);
    g.fill();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 2;
  return t;
}

// ---------------------------------------------------------------------------
// The particle systems (one with normal blending, one additive), each a single draw
// ---------------------------------------------------------------------------
const VERT = `
attribute float size; attribute float alpha; attribute float frame; attribute float rot; attribute vec3 color;
varying vec3 vColor; varying float vAlpha; varying float vFrame; varying float vRot;
uniform float uScale;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uScale / max(0.01, -mv.z), 0.0, 240.0);
  vColor = color; vAlpha = alpha; vFrame = frame; vRot = rot;
}`;
const FRAG = `
uniform sampler2D map;
varying vec3 vColor; varying float vAlpha; varying float vFrame; varying float vRot;
void main() {
  vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) - 0.5;
  float c = cos(vRot); float s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
  float col = mod(vFrame, 4.0); float row = floor(vFrame / 4.0);
  vec4 tex = texture2D(map, (vec2(col, 3.0 - row) + p) / 4.0);
  float a = tex.a * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}`;

// per particle: x y z  vx vy vz  age life  s0 s1  r0 g0 b0  r1 g1 b1  a0 a1  frame rot spin drag grav
const ST = 23;
class Particles {
  constructor(max, additive) {
    this.max = max;
    this.n = 0;
    this.d = new Float32Array(max * ST);
    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aFrame = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.aPos);
    this.geo.setAttribute('color', this.aCol);
    this.geo.setAttribute('size', this.aSize);
    this.geo.setAttribute('alpha', this.aAlpha);
    this.geo.setAttribute('frame', this.aFrame);
    this.geo.setAttribute('rot', this.aRot);
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas }, uScale: { value: 800 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 10;
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a0, a1, frame, rot, spin, drag, grav) {
    if (this.n >= this.max) return;
    const o = this.n++ * ST;
    const d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z;
    d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = 0; d[o + 7] = life;
    d[o + 8] = s0; d[o + 9] = s1;
    d[o + 10] = c0[0]; d[o + 11] = c0[1]; d[o + 12] = c0[2];
    d[o + 13] = c1[0]; d[o + 14] = c1[1]; d[o + 15] = c1[2];
    d[o + 16] = a0; d[o + 17] = a1;
    d[o + 18] = frame; d[o + 19] = rot; d[o + 20] = spin; d[o + 21] = drag; d[o + 22] = grav;
  }

  update(dt) {
    const d = this.d;
    let i = 0;
    let n = this.n;
    while (i < n) {
      const o = i * ST;
      d[o + 6] += dt;
      if (d[o + 6] >= d[o + 7]) {
        // swap the last one in
        n--;
        if (i !== n) d.copyWithin(o, n * ST, n * ST + ST);
        continue;
      }
      const drag = Math.max(0, 1 - d[o + 21] * dt);
      d[o + 3] *= drag;
      d[o + 4] = d[o + 4] * drag - d[o + 22] * dt;
      d[o + 5] *= drag;
      d[o] += d[o + 3] * dt;
      d[o + 1] += d[o + 4] * dt;
      d[o + 2] += d[o + 5] * dt;
      d[o + 19] += d[o + 20] * dt;
      const k = d[o + 6] / d[o + 7];
      this.aPos.array[i * 3] = d[o];
      this.aPos.array[i * 3 + 1] = d[o + 1];
      this.aPos.array[i * 3 + 2] = d[o + 2];
      this.aCol.array[i * 3] = d[o + 10] + (d[o + 13] - d[o + 10]) * k;
      this.aCol.array[i * 3 + 1] = d[o + 11] + (d[o + 14] - d[o + 11]) * k;
      this.aCol.array[i * 3 + 2] = d[o + 12] + (d[o + 15] - d[o + 12]) * k;
      this.aSize.array[i] = d[o + 8] + (d[o + 9] - d[o + 8]) * k;
      // fade in quickly, fade out over the last part of life
      const fade = Math.min(1, k * 12) * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
      this.aAlpha.array[i] = (d[o + 16] + (d[o + 17] - d[o + 16]) * k) * fade;
      this.aFrame.array[i] = d[o + 18];
      this.aRot.array[i] = d[o + 19];
      i++;
    }
    this.n = n;
    this.geo.setDrawRange(0, n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = this.aFrame.needsUpdate = this.aRot.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Setting up and the frame
// ---------------------------------------------------------------------------
export function initFx(parent, cam, rend) {
  root = parent;
  camera = cam;
  renderer = rend;
  atlas = makeAtlas();
  norm = new Particles(1800, false);
  add = new Particles(2200, true);
  root.add(norm.points, add.points);
}

export function updateFx(dt) {
  if (!norm) return;
  const scale = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
  norm.mat.uniforms.uScale.value = scale;
  add.mat.uniforms.uScale.value = scale;
  norm.update(dt);
  add.update(dt);
  for (const it of items) if (!it.update(dt)) items.delete(it);
}

export const fxCount = () => ({ norm: norm?.n || 0, add: add?.n || 0, items: items.size });

// ---------------------------------------------------------------------------
// Emitting particles
//   pos: where; n: how many; life/size/alpha as [a, b] or number (size [from, to] over the life);
//   speed: outward speed range; dir: 'sphere' | 'up' | 'ring' | 'cone' (with axis + cone); vel: a push on top;
//   grav: pulls down (negative floats up); drag: slows; color: hex or [from, to]; frame: a sprite; spin: turning
// ---------------------------------------------------------------------------
const _d = new THREE.Vector3();
function direction(o) {
  switch (o.dir) {
    case 'up': {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * (o.spreadUp ?? 0.7);
      _d.set(Math.cos(a) * r, rnd(0.45, 1), Math.sin(a) * r);
      break;
    }
    case 'ring': {
      const a = Math.random() * TAU;
      _d.set(Math.cos(a), rnd(-0.05, 0.25), Math.sin(a));
      break;
    }
    case 'cone': {
      const ax = o.axis || new THREE.Vector3(0, 1, 0);
      const a = Math.random() * TAU;
      const c = o.cone ?? 0.5;
      const r = Math.tan(c) * Math.sqrt(Math.random());
      // build a basis round the axis
      const u = Math.abs(ax.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(ax).normalize() : new THREE.Vector3(1, 0, 0).cross(ax).normalize();
      const v = new THREE.Vector3().crossVectors(ax, u);
      _d.copy(ax).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).normalize();
      break;
    }
    default: {
      const a = Math.random() * TAU;
      const z = rnd(-1, 1);
      const r = Math.sqrt(1 - z * z);
      _d.set(Math.cos(a) * r, z, Math.sin(a) * r);
    }
  }
  return _d;
}

export function emit(pos, o = {}) {
  if (!norm) return;
  const sys = o.add ? add : norm;
  const n = o.n ?? 1;
  const c = Array.isArray(o.color) ? o.color : [o.color ?? 0xffffff, o.color ?? 0xffffff];
  const c0 = rgb(c[0]);
  const c1 = rgb(c[1]);
  for (let i = 0; i < n; i++) {
    let x = pos.x;
    let y = pos.y;
    let z = pos.z;
    if (o.radius) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * o.radius;
      x += Math.cos(a) * r;
      z += Math.sin(a) * r;
      if (!o.flat) y += rnd(-o.radius, o.radius) * 0.5;
    }
    const sp = R(o.speed, 0);
    let vx = 0;
    let vy = 0;
    let vz = 0;
    if (sp) {
      const d = direction(o);
      vx = d.x * sp;
      vy = d.y * sp;
      vz = d.z * sp;
    }
    if (o.vel) {
      vx += o.vel.x ?? o.vel[0];
      vy += o.vel.y ?? o.vel[1];
      vz += o.vel.z ?? o.vel[2];
    }
    const size = Array.isArray(o.size) && o.size.length === 2 && !o.sizeRange ? o.size : [R(o.size, 0.2), R(o.size, 0.2) * (o.grow ?? 1)];
    const f = Array.isArray(o.frame) ? o.frame[Math.floor(Math.random() * o.frame.length)] : o.frame ?? FR.dot;
    sys.spawn(
      x, y + (o.lift ?? 0), z, vx, vy, vz,
      R(o.life, 0.6), size[0], size[1], c0, c1,
      R(o.alpha, 1), o.alpha1 ?? 0,
      f, o.rot != null ? o.rot : o.rotRandom === false ? 0 : rnd(0, TAU), R(o.spin, 0), o.drag ?? 0, o.grav ?? 0,
    );
  }
}

// ---------------------------------------------------------------------------
// Mesh effects: rings, domes, lightning, ground marks, bubbles
// ---------------------------------------------------------------------------
const ringGeo = () => ringGeoCache || (ringGeoCache = new THREE.RingGeometry(0.86, 1, 56));
let ringGeoCache = null;
let domeGeoCache = null;

export function ring(pos, color = 0xffffff, radius = 2.5, secs = 0.55, o = {}) {
  if (!root) return;
  const m = new THREE.Mesh(ringGeo(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o.opacity ?? 0.9, blending: o.normal ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(pos.x, o.y ?? 0.07, pos.z);
  m.scale.setScalar(0.01);
  m.renderOrder = 8;
  root.add(m);
  let t = -(o.delay ?? 0);
  items.add({
    update(dt) {
      t += dt;
      if (t < 0) return true;
      const k = Math.min(1, t / secs);
      const e = 1 - Math.pow(1 - k, 3);
      m.scale.setScalar(Math.max(0.01, radius * e));
      m.material.opacity = (o.opacity ?? 0.9) * Math.pow(1 - k, 1.4);
      if (k >= 1) {
        root.remove(m);
        m.material.dispose();
        return false;
      }
      return true;
    },
  });
}

export function dome(pos, color = 0xffffff, radius = 2.5, secs = 0.5, o = {}) {
  if (!root) return;
  domeGeoCache = domeGeoCache || new THREE.SphereGeometry(1, 28, 14, 0, TAU, 0, Math.PI / 2);
  const m = new THREE.Mesh(domeGeoCache, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o.opacity ?? 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.position.set(pos.x, 0.02, pos.z);
  m.scale.setScalar(0.01);
  m.renderOrder = 7;
  root.add(m);
  let t = 0;
  items.add({
    update(dt) {
      t += dt;
      const k = Math.min(1, t / secs);
      const e = 1 - Math.pow(1 - k, 2.5);
      m.scale.set(radius * e, radius * e * (o.tall ?? 0.55), radius * e);
      m.material.opacity = (o.opacity ?? 0.4) * Math.pow(1 - k, 1.6);
      if (k >= 1) {
        root.remove(m);
        m.material.dispose();
        return false;
      }
      return true;
    },
  });
}

// a jagged bolt of lightning (or a wobbling jet) between two points, drawn as camera-facing ribbons
export function bolt(from, to, color = 0xffffff, o = {}) {
  if (!root) return;
  const seg = o.seg ?? 9;
  const width = o.width ?? 0.13;
  const idx = [];
  for (let i = 0; i < seg; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const mk = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((seg + 1) * 6), 3));
    g.setIndex(idx);
    return g;
  };
  const geo = mk();
  const geo2 = mk();
  // the coloured ribbon is solid (so it stays saturated over the bright meadow), the thin white core glows
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const core = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  const mesh2 = new THREE.Mesh(geo2, core);
  mesh.frustumCulled = mesh2.frustumCulled = false;
  mesh.renderOrder = 13;
  mesh2.renderOrder = 14;
  root.add(mesh, mesh2);
  const a = from.clone();
  const dir = to.clone().sub(a);
  const len = dir.length();
  const life = o.life ?? 0.28;
  let t = 0;
  let nextJag = 0;
  const toCam = new THREE.Vector3();
  const side = new THREE.Vector3();
  const p = new THREE.Vector3();
  const fill = (g, thick) => {
    const pos = g.attributes.position.array;
    for (let i = 0; i <= seg; i++) {
      const w = thick * (0.4 + 0.6 * Math.sin((i / seg) * Math.PI));
      pos[i * 6] = pts[i * 3] + side.x * w; pos[i * 6 + 1] = pts[i * 3 + 1] + side.y * w; pos[i * 6 + 2] = pts[i * 3 + 2] + side.z * w;
      pos[i * 6 + 3] = pts[i * 3] - side.x * w; pos[i * 6 + 4] = pts[i * 3 + 1] - side.y * w; pos[i * 6 + 5] = pts[i * 3 + 2] - side.z * w;
    }
    g.attributes.position.needsUpdate = true;
  };
  const pts = new Float32Array((seg + 1) * 3);
  const rebuild = (thick) => {
    toCam.copy(camera.position).sub(a).normalize();
    side.crossVectors(dir, toCam).normalize();
    const jag = o.jag ?? 0.32;
    for (let i = 0; i <= seg; i++) {
      const k = i / seg;
      p.copy(a).addScaledVector(dir, k);
      const wob = i === 0 || i === seg ? 0 : (Math.random() - 0.5) * jag * Math.min(1, len * 0.4) * (o.smooth ? 0.5 : 1);
      p.addScaledVector(side, wob);
      if (o.arcH) p.y += Math.sin(k * Math.PI) * o.arcH;
      pts[i * 3] = p.x; pts[i * 3 + 1] = p.y; pts[i * 3 + 2] = p.z;
    }
    fill(geo, thick);
    fill(geo2, thick * 0.4);
  };
  rebuild(width);
  items.add({
    update(dt) {
      t += dt;
      const k = t / life;
      if (t >= nextJag && k < 1) {
        nextJag = t + 0.045;
        rebuild(width * (1 - k * 0.6));
      }
      mat.opacity = Math.pow(1 - Math.min(1, k), 1.2);
      core.opacity = mat.opacity;
      if (k >= 1) {
        root.remove(mesh, mesh2);
        geo.dispose();
        geo2.dispose();
        mat.dispose();
        core.dispose();
        return false;
      }
      return true;
    },
  });
}

// a mark on the ground that fades: scorch, cracks, puddle, leaves
const decalTex = {};
function decalTexture(kind) {
  if (decalTex[kind]) return decalTex[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  if (kind === 'scorch') {
    const gr = g.createRadialGradient(0, 0, 4, 0, 0, 62);
    gr.addColorStop(0, 'rgba(20,10,10,0.9)');
    gr.addColorStop(0.6, 'rgba(40,20,10,0.55)');
    gr.addColorStop(1, 'rgba(40,20,10,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 62, 0, TAU);
    g.fill();
  } else if (kind === 'crack') {
    g.strokeStyle = 'rgba(40,25,15,0.85)';
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + Math.random() * 0.3;
      let x = 0;
      let y = 0;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(0, 0);
      for (let s = 0; s < 4; s++) {
        x += Math.cos(a + (Math.random() - 0.5) * 0.7) * 15;
        y += Math.sin(a + (Math.random() - 0.5) * 0.7) * 15;
        g.lineTo(x, y);
        g.lineWidth = 5 - s;
      }
      g.stroke();
    }
  } else if (kind === 'puddle') {
    const gr = g.createRadialGradient(0, 0, 10, 0, 0, 60);
    gr.addColorStop(0, 'rgba(255,255,255,0.7)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.4)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(0, 0, 60, 52, 0, 0, TAU);
    g.fill();
  } else {
    // vines / leaves
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineCap = 'round';
    g.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(Math.cos(a + 0.5) * 30, Math.sin(a + 0.5) * 30, Math.cos(a) * 56, Math.sin(a) * 56);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  decalTex[kind] = t;
  return t;
}
export function decal(pos, kind, color, radius, secs = 3) {
  if (!root) return;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: decalTexture(kind), color, transparent: true, opacity: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = Math.random() * TAU;
  m.position.set(pos.x, 0.045, pos.z);
  m.scale.setScalar(radius);
  m.renderOrder = 4;
  root.add(m);
  let t = 0;
  items.add({
    update(dt) {
      t += dt;
      const k = t / secs;
      m.material.opacity = Math.min(1, t * 8) * 0.8 * (1 - Math.pow(Math.max(0, k - 0.55) / 0.45, 1.5));
      if (k >= 1) {
        root.remove(m);
        m.geometry.dispose();
        m.material.dispose();
        return false;
      }
      return true;
    },
  });
}

// a shimmering bubble round a critter (it stays until you take it away)
let shieldGeo = null;
export function makeShield(radius, color = 0x7fd8ff) {
  shieldGeo = shieldGeo || new THREE.SphereGeometry(1, 24, 16);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uPop: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPop; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float band = 0.5 + 0.5 * sin(vP.y * 9.0 + uTime * 2.5 + vP.x * 5.0);
        float a = (0.1 + f * 0.75 + band * 0.07) * (1.0 - uPop);
        gl_FragColor = vec4(uColor * (1.0 + f), a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const m = new THREE.Mesh(shieldGeo, mat);
  m.scale.setScalar(radius);
  m.renderOrder = 9;
  m.frustumCulled = false;
  m.userData.tick = (t) => {
    mat.uniforms.uTime.value = t;
  };
  return m;
}

// ---------------------------------------------------------------------------
// What the elements look like
// ---------------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// when something is hit by an element
export function hitFx(type, pos, power = 1) {
  const th = THEME[type] || THEME.splash;
  const p = pos.clone();
  p.y += 0.7;
  emit(p, { add: true, n: 1, life: 0.16, size: [0.9 * power, 1.7 * power], color: th.core, frame: FR.dot, alpha: 0.9, rotRandom: false });
  emit(p, { add: true, n: 1, life: 0.28, size: [0.2, 1.5 * power], color: th.c2, frame: FR.ring, alpha: 0.9 });
  switch (type) {
    case 'blaze':
      emit(p, { n: 7 * power, life: [0.4, 0.7], size: [0.42, 0.12], color: [0xffb52e, 0xd9301a], frame: FR.flame, speed: [1.4, 3], dir: 'up', grav: -1.5, alpha: 0.98, rotRandom: false, spin: [-1, 1] });
      emit(p, { add: true, n: 8 * power, life: [0.5, 1.0], size: 0.08, color: [th.c2, th.c1], frame: FR.dot, speed: [1.5, 3.8], dir: 'sphere', grav: 2.5, drag: 1, alpha: 1 });
      emit(p, { n: 3, life: [0.6, 0.9], size: [0.3, 0.8], color: [0x553322, 0x222222], frame: FR.smoke, speed: [0.4, 1], dir: 'up', grav: -0.8, alpha: 0.5 });
      break;
    case 'sprout':
      emit(p, { n: 9 * power, life: [0.7, 1.1], size: [0.26, 0.2], color: [th.c1, th.c2], frame: FR.leaf, speed: [2, 4.4], dir: 'sphere', grav: 3, drag: 1.4, alpha: 1, spin: [-9, 9] });
      emit(p, { add: true, n: 6, life: [0.5, 0.9], size: 0.1, color: [th.c2, th.core], frame: FR.spark, speed: [1, 2.4], dir: 'up', grav: -0.4, alpha: 0.9 });
      break;
    case 'rock':
      emit(p, { n: 8 * power, life: [0.55, 0.9], size: [0.22, 0.16], color: [0x9a8168, 0x6a5440], frame: FR.shard, speed: [2.2, 5], dir: 'sphere', grav: 11, drag: 0.8, alpha: 1, spin: [-12, 12] });
      emit(p, { n: 4, life: [0.5, 0.8], size: [0.3, 0.95], color: [0xd8c3a0, 0x9a8168], frame: FR.smoke, speed: [0.8, 2], dir: 'ring', grav: -0.4, alpha: 0.6 });
      break;
    case 'zap':
      emit(p, { add: true, n: 9 * power, life: [0.2, 0.42], size: [0.5, 0.1], color: [th.core, th.c2], frame: FR.streak, speed: [4, 8], dir: 'sphere', drag: 2.2, alpha: 1, rotRandom: true });
      emit(p, { add: true, n: 4, life: [0.18, 0.3], size: [0.7, 0.2], color: [th.core, th.c1], frame: FR.spark, speed: [0.5, 1.5], dir: 'sphere', alpha: 1 });
      break;
    default:
      emit(p, { n: 11 * power, life: [0.55, 0.95], size: [0.2, 0.12], color: [th.c2, th.c1], frame: FR.drop, speed: [2, 4.6], dir: 'sphere', grav: 9, drag: 0.5, alpha: 0.95, spin: 0 });
      emit(p, { n: 3, life: [0.6, 1.0], size: [0.18, 0.28], color: th.core, frame: FR.bubble, speed: [0.5, 1.3], dir: 'up', grav: -1.2, alpha: 0.9 });
  }
}

// a creature's own flavour of ambient sparkle: called every frame with how much to emit (particles this frame)
export function aura(type, pos, radius, amount) {
  const th = THEME[type] || THEME.splash;
  const n = Math.floor(amount) + (Math.random() < amount % 1 ? 1 : 0);
  if (!n) return;
  const p = pos.clone();
  switch (type) {
    case 'blaze':
      emit(p, { add: true, n, life: [0.7, 1.2], size: [0.1, 0.02], color: [th.c2, th.c1], frame: FR.dot, radius: radius * 0.6, flat: true, lift: rnd(0.2, 1.0), vel: [0, 1.1, 0], alpha: 0.9, drag: 0.3 });
      break;
    case 'sprout':
      emit(p, { n, life: [1.3, 2], size: [0.14, 0.1], color: [th.c1, th.c2], frame: FR.leaf, radius: radius * 0.7, flat: true, lift: rnd(0.4, 1.2), vel: [0, 0.35, 0], grav: 0.25, alpha: 0.9, spin: [-3, 3], speed: [0.1, 0.35], dir: 'ring' });
      break;
    case 'rock':
      emit(p, { n, life: [0.8, 1.4], size: [0.08, 0.05], color: [0xd8c3a0, 0x9a8168], frame: FR.dot, radius: radius * 0.8, flat: true, lift: 0.05, vel: [0, 0.5, 0], grav: 0.5, alpha: 0.8 });
      break;
    case 'zap':
      emit(p, { add: true, n, life: [0.18, 0.35], size: [0.3, 0.08], color: [th.core, th.c2], frame: FR.spark, radius: radius * 0.9, lift: rnd(0.2, 1.2), speed: [0.2, 1], dir: 'sphere', alpha: 1 });
      break;
    default:
      emit(p, { n, life: [1.1, 1.8], size: [0.12, 0.17], color: [th.core, th.c2], frame: FR.bubble, radius: radius * 0.7, flat: true, lift: rnd(0.1, 0.9), vel: [0, 0.8, 0], alpha: 0.8, drag: 0.2 });
  }
}

// a shot: a glowing head that travels from a to b, leaving a trail. calls onHit when it arrives.
export function projectile(from, to, type, o = {}) {
  if (!root) return;
  const th = THEME[type] || THEME.splash;
  const a = from.clone();
  const b = to.clone();
  const dist = a.distanceTo(b);
  const speed = o.speed ?? 15;
  const dur = Math.max(0.12, dist / speed);
  const arc = o.arc ?? Math.min(0.9, dist * 0.12);
  const big = o.big ?? 1;
  let t = 0;
  const p = new THREE.Vector3();
  const prev = new THREE.Vector3();
  prev.copy(a);
  items.add({
    update(dt) {
      t += dt;
      const k = Math.min(1, t / dur);
      p.lerpVectors(a, b, k);
      p.y += Math.sin(k * Math.PI) * arc;
      const dx = p.x - prev.x;
      const dz = p.z - prev.z;
      const ang = Math.atan2(dz, dx);
      switch (type) {
        case 'blaze':
          emit(p, { n: 1, life: 0.09, size: 0.7 * big, color: [0xffb52e, 0xe8441a], frame: FR.flame, alpha: 1, rotRandom: false });
          emit(p, { n: 2, life: [0.25, 0.5], size: [0.34 * big, 0.05], color: [0xffa42a, 0xc92a14], frame: FR.flame, radius: 0.1, grav: -1.4, alpha: 0.95, rotRandom: false, vel: [-dx * 4, 0.3, -dz * 4] });
          emit(p, { add: true, n: 1, life: 0.1, size: 0.26 * big, color: th.core, frame: FR.dot, alpha: 0.9 });
          if (Math.random() < 0.35) emit(p, { n: 1, life: [0.5, 0.8], size: [0.2, 0.5], color: [0x553322, 0x333333], frame: FR.smoke, alpha: 0.4, grav: -0.6 });
          break;
        case 'sprout':
          emit(p, { n: 1, life: 0.09, size: 0.36 * big, color: [th.c1, th.c1], frame: FR.leaf, alpha: 1, rot: 0, spin: 14 });
          emit(p, { add: true, n: 2, life: [0.3, 0.6], size: [0.14, 0.02], color: [th.c2, th.c1], frame: FR.spark, radius: 0.1, alpha: 0.9 });
          if (Math.random() < 0.5) emit(p, { n: 1, life: [0.7, 1.0], size: 0.15, color: [th.c1, th.c2], frame: FR.leaf, radius: 0.1, grav: 2, spin: [-5, 5], alpha: 0.9 });
          break;
        case 'rock':
          emit(p, { n: 1, life: 0.09, size: 0.4 * big, color: [0x9a8168, 0x9a8168], frame: FR.shard, alpha: 1, spin: 9 });
          emit(p, { n: 2, life: [0.3, 0.6], size: [0.12, 0.3], color: [0xd8c3a0, 0x9a8168], frame: FR.smoke, radius: 0.1, alpha: 0.5, vel: [-dx * 2, 0.2, -dz * 2] });
          break;
        case 'zap':
          emit(p, { add: true, n: 1, life: 0.08, size: 0.65 * big, color: [th.core, th.c2], frame: FR.spark, alpha: 1 });
          emit(p, { add: true, n: 1, life: 0.08, size: 0.75 * big, color: th.core, frame: FR.streak, alpha: 1, rot: ang, rotRandom: false });
          emit(p, { add: true, n: 2, life: [0.12, 0.28], size: [0.3, 0.05], color: [th.c2, th.c1], frame: FR.streak, radius: 0.12, alpha: 0.9, speed: [0.5, 2], dir: 'sphere' });
          break;
        default:
          emit(p, { n: 1, life: 0.09, size: 0.42 * big, color: [th.c2, th.c1], frame: FR.drop, alpha: 1, rot: 0, rotRandom: false });
          emit(p, { add: true, n: 1, life: 0.1, size: 0.55 * big, color: th.core, frame: FR.dot, alpha: 0.5 });
          emit(p, { n: 2, life: [0.35, 0.6], size: [0.12, 0.05], color: [th.c2, th.c1], frame: FR.drop, radius: 0.08, grav: 3, alpha: 0.9, vel: [-dx * 3, 0.3, -dz * 3] });
      }
      prev.copy(p);
      if (k >= 1) {
        if (o.onHit) o.onHit(p.clone());
        return false;
      }
      return true;
    },
  });
  return dur;
}

// things fall from the sky onto a spot: comets, boulders, leaves, bolts, droplets
export function rain(at, type, delay = 0, o = {}) {
  if (!root) return;
  const th = THEME[type] || THEME.splash;
  const top = at.clone();
  top.y += 7;
  top.x += rnd(-1, 1);
  top.z += rnd(-1, 1);
  let t = -delay;
  const dur = o.dur ?? 0.38;
  const p = new THREE.Vector3();
  let landed = false;
  items.add({
    update(dt) {
      t += dt;
      if (t < 0) return true;
      const k = Math.min(1, t / dur);
      p.lerpVectors(top, at, k * k);
      switch (type) {
        case 'blaze':
          emit(p, { n: 2, life: 0.12, size: 0.8, color: [0xffb52e, 0xe8441a], frame: FR.flame, alpha: 1, rotRandom: false, rot: Math.PI });
          emit(p, { n: 2, life: [0.25, 0.5], size: [0.4, 0.06], color: [0xffa42a, 0xc92a14], frame: FR.flame, radius: 0.12, vel: [0, 2, 0], alpha: 0.9, rotRandom: false });
          break;
        case 'sprout':
          emit(p, { n: 1, life: 0.1, size: 0.34, color: [th.c1, th.c1], frame: FR.leaf, alpha: 1, spin: 12 });
          break;
        case 'rock':
          emit(p, { n: 1, life: 0.1, size: 0.5, color: [0x9a8168, 0x9a8168], frame: FR.shard, alpha: 1, spin: 6 });
          emit(p, { n: 1, life: [0.3, 0.5], size: [0.15, 0.4], color: [0xd8c3a0, 0x9a8168], frame: FR.smoke, alpha: 0.4 });
          break;
        case 'zap':
          emit(p, { add: true, n: 2, life: 0.1, size: 0.6, color: [th.core, th.c2], frame: FR.streak, rot: Math.PI / 2, rotRandom: false, alpha: 1 });
          break;
        default:
          emit(p, { n: 1, life: 0.1, size: 0.4, color: [th.c2, th.c1], frame: FR.drop, alpha: 1, rotRandom: false, rot: 0 });
      }
      if (k >= 1 && !landed) {
        landed = true;
        hitFx(type, at, 1.1);
        ring(at, th.c1, 1.4, 0.4);
        if (o.onHit) o.onHit(at.clone());
        return false;
      }
      return true;
    },
  });
}

// healing: plusses and hearts float up, a green ring
export function healFx(pos, big = false) {
  const p = pos.clone();
  emit(p, { add: true, n: big ? 10 : 6, life: [0.9, 1.4], size: [0.32, 0.24], color: [0x9bffb0, 0x4be07a], frame: FR.plus, radius: 0.45, flat: true, lift: 0.2, vel: [0, 1.5, 0], alpha: 1, rotRandom: false, drag: 0.2 });
  emit(p, { add: true, n: big ? 6 : 3, life: [1, 1.5], size: [0.26, 0.2], color: [0xffb3d9, 0xff6fb0], frame: FR.heart, radius: 0.4, flat: true, lift: 0.3, vel: [0, 1.1, 0], alpha: 1, rotRandom: false });
  emit(p, { add: true, n: 8, life: [0.6, 1.1], size: 0.09, color: [0xffffff, 0x9bffb0], frame: FR.spark, radius: 0.5, flat: true, lift: 0.1, vel: [0, 1.8, 0], alpha: 1 });
  ring(p, 0x7dffb0, big ? 2.2 : 1.4, 0.7);
}

// the notes of a rally cry
export function rallyFx(pos) {
  const p = pos.clone();
  emit(p, { add: true, n: 6, life: [0.9, 1.3], size: [0.3, 0.22], color: [0xffe680, 0xffb52e], frame: [FR.note, FR.star], radius: 0.5, flat: true, lift: 0.3, vel: [0, 1.4, 0], alpha: 1, rotRandom: false, spin: [-1, 1] });
  ring(p, 0xffd23f, 1.6, 0.6);
}

// stars when something is stunned
export function stunFx(pos) {
  const p = pos.clone();
  p.y += 1.0;
  emit(p, { add: true, n: 8, life: [0.5, 0.9], size: [0.34, 0.1], color: [0xfff3a0, 0xffd23f], frame: FR.star, speed: [1.5, 3.4], dir: 'sphere', drag: 1.4, alpha: 1, spin: [-8, 8] });
}

// confetti for a victory
export function confetti(pos, colors = [0xff7a3d, 0xffd23f, 0x5fd068, 0x4fb3ff, 0xff7ad9]) {
  for (const c of colors) emit(pos, { n: 6, life: [1.4, 2.4], size: [0.17, 0.14], color: [c, c], frame: [FR.petal, FR.star, FR.dot], radius: 0.6, flat: true, lift: 1.4, vel: [0, 2, 0], speed: [0.5, 2.5], dir: 'ring', grav: 4, drag: 0.7, alpha: 1, spin: [-8, 8] });
}

// the light column and the swirl of an evolution
export function evolveSwirl(pos, color, k) {
  const a = k * k * 40;
  for (let i = 0; i < 2; i++) {
    const ang = a + i * Math.PI;
    const r = 0.9 * (1 - k * 0.55);
    emit(V(pos.x + Math.cos(ang) * r, pos.y + 0.1 + k * 1.2, pos.z + Math.sin(ang) * r), { add: true, n: 1, life: 0.5, size: [0.26, 0.04], color: [color, 0xffffff], frame: FR.dot, vel: [0, 1.6, 0], alpha: 1 });
  }
  if (Math.random() < 0.5) emit(pos, { add: true, n: 1, life: 0.6, size: [0.2, 0.04], color: [0xffffff, color], frame: FR.spark, radius: 1.0, flat: true, lift: rnd(0, 1.4), vel: [0, 0.6, 0], alpha: 1 });
}

export function evolveBurst(pos, color, final) {
  const p = pos.clone();
  p.y += 0.7;
  emit(p, { add: true, n: 1, life: 0.35, size: [1.2, 3.4], color: 0xffffff, frame: FR.dot, alpha: 1, rotRandom: false });
  emit(p, { add: true, n: 26, life: [0.7, 1.4], size: [0.3, 0.04], color: [0xffffff, color], frame: [FR.spark, FR.star, FR.dot], speed: [2.5, 7], dir: 'sphere', drag: 1.2, alpha: 1, spin: [-6, 6] });
  if (final) emit(p, { add: true, n: 22, life: [1.2, 2.2], size: [0.22, 0.1], color: [0xffe680, 0xffb52e], frame: [FR.star, FR.spark], speed: [1.5, 4], dir: 'up', grav: 2.5, alpha: 1, spin: [-5, 5] });
  ring(pos, 0xffffff, 3.2, 0.6);
  ring(pos, color, 4.4, 0.8, { delay: 0.08 });
  dome(pos, color, 2.6, 0.55, { opacity: 0.5 });
}

// dust when feet come down hard
export function dust(pos, n = 5, color = 0xe8dcc0) {
  emit(pos, { n, life: [0.4, 0.7], size: [0.2, 0.55], color: [color, color], frame: FR.smoke, radius: 0.3, flat: true, lift: 0.1, speed: [0.5, 1.4], dir: 'ring', grav: -0.3, alpha: 0.45 });
}

// drifting petals, pollen and fireflies over the meadow
let ambientT = 0;
export function ambient(dt, bounds = { x: 11, z: 9 }) {
  ambientT += dt;
  if (ambientT < 0.18) return;
  ambientT = 0;
  const p = V(rnd(-bounds.x, bounds.x), rnd(0.4, 3.5), rnd(-bounds.z, bounds.z));
  if (Math.random() < 0.6) emit(p, { n: 1, life: [4, 7], size: [0.15, 0.13], color: [0xffd1e6, 0xffffff], frame: FR.petal, vel: [rnd(0.2, 0.8), -0.25, rnd(-0.3, 0.3)], alpha: 0.9, spin: [-1.5, 1.5], drag: 0 });
  else emit(p, { add: true, n: 1, life: [3, 5], size: [0.16, 0.16], color: [0xfff3a0, 0xffe680], frame: FR.dot, vel: [rnd(-0.2, 0.2), rnd(0.05, 0.25), rnd(-0.2, 0.2)], alpha: 0.9 });
}
