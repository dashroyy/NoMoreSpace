// Star Critters: the 3D world. A floating hex meadow in a sunset sky: your half of the field (front), the other
// half for whoever you fight, your bench of eight pads, trees and rocks round the edge. The critters are built in
// code (creature.js / designs.js) and the effects are in fx.js; this file keeps them all on the table.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Creature } from './creature.js';
import * as FX from './fx.js';
import { bakeStatic } from './bake.js';
import { SKIN } from './kit.js';

export { FX };
export const COLS = 7;
export const ROWS = 8;
const HX = 2; // a hex is 2 wide (pointy top), rows are 1.732 apart
const HZ = 1.732;
const TILE_Y = 0;
const BENCH_Z = (ROWS - 1 - 3.5) * HZ + 2.6;
const TYPE_COLORS = { blaze: 0xff7a3d, sprout: 0x5fd068, rock: 0xb08d6a, zap: 0xffd23f, splash: 0x4fb3ff };

let renderer;
let scene;
let camera;
let clock;
let root; // everything on the island (turned round when you watch from the other side)
let fieldRoot;
let unitsRoot;
let fxRoot;
const loader = new GLTFLoader();
let data = null;
let labels = null;
const listeners = { frame: new Set() };

export function worldOf(c, r) {
  return new THREE.Vector3((c + (r & 1) * 0.5 - (COLS - 1) / 2 - 0.25) * HX, TILE_Y, (r - (ROWS - 1) / 2) * HZ);
}
export function benchOf(i) {
  return new THREE.Vector3((i - 3.5) * 2.05, TILE_Y, BENCH_Z);
}

// ---------------------------------------------------------------------------
// Setting up
// ---------------------------------------------------------------------------
export async function initScene(el, labelLayer, gameData) {
  data = gameData;
  labels = labelLayer;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf6c7d8, 38, 80);
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xfff1e0, 0x6a5acd, 1.25));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.3);
  sun.position.set(-10, 22, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -16;
  sc.right = 16;
  sc.top = 16;
  sc.bottom = -16;
  sc.far = 60;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xb9a6ff, 0.8);
  rim.position.set(8, 6, -14);
  scene.add(rim);

  root = new THREE.Group();
  fieldRoot = new THREE.Group();
  unitsRoot = new THREE.Group();
  fxRoot = new THREE.Group();
  root.add(fieldRoot, unitsRoot, fxRoot);
  scene.add(root);
  FX.initFx(fxRoot, camera, renderer);

  await buildIsland();
  window.addEventListener('resize', resize);
  resize();
  renderer.setAnimationLoop(() => frame());
}

function gltf(url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

async function buildIsland() {
  const H = '/assets/critters/hex/';
  const [grass, bottom, water, treeA, treeB, trees, rockA, rockC, cloudBig, cloudSmall, mountain, hills] = await Promise.all(
    ['hex_grass', 'hex_grass_bottom', 'hex_water', 'tree_single_A', 'tree_single_B', 'trees_A_small', 'rock_single_A', 'rock_single_C', 'cloud_big', 'cloud_small', 'mountain_A_grass_trees', 'hills_A_trees'].map((n) => gltf(H + n + '.gltf')),
  );
  const prep = (g) => {
    g.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return g.scene;
  };
  [grass, bottom, water, treeA, treeB, trees, rockA, rockC, mountain, hills].forEach(prep);
  // a fresher green than the tile's own, your half a touch brighter (one copy for each half, shared by its tiles)
  const tinted = new Map();
  const tint = (m, bright) => {
    const key = `${m.uuid}|${bright}`;
    let c = tinted.get(key);
    if (!c) {
      c = m.clone();
      c.color.multiply(new THREE.Color(0.7, 1.0, 0.58)).multiplyScalar(bright ? 1.08 : 0.9);
      tinted.set(key, c);
    }
    return c;
  };
  // the field: 7 x 8 hexes
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = grass.scene.clone(true);
      const p = worldOf(c, r);
      t.position.copy(p);
      t.scale.set(0.985, 0.5, 0.985);
      t.traverse((o) => {
        if (o.isMesh) o.material = tint(o.material, r >= 4);
      });
      fieldRoot.add(t);
      // the rock under the island
      const b = bottom.scene.clone(true);
      b.position.set(p.x, -0.5, p.z);
      b.scale.set(0.985, 1.3, 0.985);
      fieldRoot.add(b);
    }
  }
  // a ring of meadow round the field, with trees and rocks on it
  const ring = [];
  for (let r = -2; r < ROWS + 2; r++)
    for (let c = -2; c < COLS + 2; c++) {
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) continue;
      const p = worldOf(c, r);
      if (r >= ROWS && Math.abs(p.x) < 9.5) continue; // the bench goes here
      ring.push(p);
    }
  let k = 0;
  for (const p of ring) {
    const edge = water.scene.clone(true);
    const isWater = (k * 7) % 11 === 0;
    const t = isWater ? edge : grass.scene.clone(true);
    t.position.copy(p).add(new THREE.Vector3(0, -0.15, 0));
    t.scale.set(1, 0.5, 1);
    fieldRoot.add(t);
    const b = bottom.scene.clone(true);
    b.position.set(p.x, -0.65, p.z);
    b.scale.set(1, 1.1 + ((k * 13) % 5) * 0.25, 1);
    fieldRoot.add(b);
    if (!isWater && k % 3 === 0) {
      const deco = [treeA, treeB, trees, rockA, rockC][k % 5].scene.clone(true);
      deco.position.set(p.x, -0.15, p.z);
      deco.rotation.y = k * 1.3;
      deco.scale.setScalar(0.8 + (k % 3) * 0.15);
      fieldRoot.add(deco);
    }
    k++;
  }
  // mountains behind the far side, hills to the sides
  const m = mountain.scene.clone(true);
  m.position.set(-6, -0.2, -ROWS * HZ * 0.5 - 3.2);
  m.scale.setScalar(2.2);
  fieldRoot.add(m);
  const m2 = mountain.scene.clone(true);
  m2.position.set(7, -0.2, -ROWS * HZ * 0.5 - 2.8);
  m2.scale.setScalar(1.6);
  m2.rotation.y = 2;
  fieldRoot.add(m2);
  const h = hills.scene.clone(true);
  h.position.set(-10.5, -0.2, 2);
  h.scale.setScalar(1.6);
  fieldRoot.add(h);
  // the bench: eight wooden pads in front of you
  const padGeo = new THREE.CylinderGeometry(0.9, 1, 0.3, 6);
  const padMat = new THREE.MeshStandardMaterial({ color: 0xc89a6a, roughness: 0.8 });
  for (let i = 0; i < 8; i++) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.copy(benchOf(i)).add(new THREE.Vector3(0, -0.1, 0));
    pad.rotation.y = Math.PI / 6;
    pad.receiveShadow = true;
    pad.castShadow = true;
    fieldRoot.add(pad);
  }
  const plank = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.4, 2.6), new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.9 }));
  plank.position.set(0, -0.42, BENCH_Z);
  plank.receiveShadow = true;
  fieldRoot.add(plank);
  // none of the island ever moves, so glue it into one mesh per material (a few dozen draw calls, not hundreds)
  if (!/nobake/.test(location.search)) bakeStatic(fieldRoot);
  // clouds drifting round below the island
  for (let i = 0; i < 9; i++) {
    const c = (i % 2 ? cloudBig : cloudSmall).scene.clone(true);
    c.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.transparent = true;
        o.material.opacity = 0.9;
      }
    });
    const a = (i / 9) * Math.PI * 2;
    c.position.set(Math.cos(a) * 22, -3 - (i % 3) * 1.5, Math.sin(a) * 18);
    c.scale.setScalar(2 + (i % 3));
    c.userData.drift = { a, r: 20 + (i % 4) * 2, s: 0.02 + (i % 3) * 0.01, y: c.position.y };
    scene.add(c);
    clouds.push(c);
  }
  // hover and target markers
  marker = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.98, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  marker.rotation.x = -Math.PI / 2;
  marker.rotation.z = Math.PI / 6;
  marker.visible = false;
  fxRoot.add(marker);
}
const clouds = [];
let marker;

function resize() {
  if (!renderer) return;
  const w = renderer.domElement.parentElement.clientWidth || window.innerWidth;
  const h = renderer.domElement.parentElement.clientHeight || window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  const portrait = h > w;
  // keep the whole field and the bench in view
  camera.fov = portrait ? 50 : 33;
  // two framings: the whole meadow and bench while shopping, closer in on the field for a fight
  views.shop = { pos: new THREE.Vector3(0, portrait ? 31 : 26, portrait ? 27 : 22.5), look: new THREE.Vector3(0, 0, portrait ? 3 : 2.6) };
  views.dex = { pos: new THREE.Vector3(portrait ? 0 : 1.6, portrait ? 11 : 8.4, portrait ? 21 : 17.5), look: new THREE.Vector3(portrait ? 0 : 1.6, 0.8, portrait ? 0.4 : -0.1) };
  views.fight = { pos: new THREE.Vector3(0, portrait ? 27 : 21, portrait ? 22 : 17.5), look: new THREE.Vector3(0, 0, portrait ? 1.6 : 1.2) };
  const v = views[view];
  camPos.copy(v.pos);
  camLook.copy(v.look);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  // the picture is nudged up so the bench clears the shop along the bottom
  camera.setViewOffset(w, h, 0, h * (portrait ? 0.14 : 0.1), w, h);
  camera.updateProjectionMatrix();
  viewShift = portrait ? 0 : 0;
}
let viewShift = 0;
const views = {};
let view = 'shop';
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
export function setView(name) {
  if (views[name]) view = name;
}

// in a fight where you are the second team, every position is turned round, so your critters are always nearest
export function setFlipped(f) {
  flipped = f;
}
let flipped = false;
export const isFlipped = () => flipped;
export function fieldPos(c, r) {
  const p = worldOf(c, r);
  return flipped ? new THREE.Vector3(-p.x, p.y, -p.z) : p;
}

// ---------------------------------------------------------------------------
// Timers that run on the frame clock (so they behave when the tab is in the background too)
// ---------------------------------------------------------------------------
let timers = [];
export function later(sec, fn) {
  timers.push({ t: sec, fn });
}
export function clearTimers() {
  timers = [];
}

let shakeAmt = 0;
export function shake(a = 0.3) {
  shakeAmt = Math.max(shakeAmt, a);
}

// ---------------------------------------------------------------------------
// Critters
// ---------------------------------------------------------------------------
const easeIn = (t) => t * t;
const _p = new THREE.Vector3();

export class Actor {
  constructor(critter, star = 1, { label = true } = {}) {
    this.critter = critter;
    this.star = star;
    this.creature = new Creature(critter.id, star);
    this.creature.glowColor.set(TYPE_COLORS[critter.type]); // its powers glow in its own colour
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.add(this.creature.holder);
    this.group.add(this.body);
    this.pos = new THREE.Vector3();
    this.target = null;
    this.moving = false;
    this.facing = 0;
    this.faceY = 0;
    this.spinY = 0;
    this.evolving = 0;
    this.dead = false;
    this.dying = null;
    this.burning = 0;
    this.rallied = 0;
    this.shieldMesh = null;
    this.fireCb = null;
    this.t = Math.random() * 10;
    // a coloured disc under it for its element, and a ring once it evolves
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ color: TYPE_COLORS[critter.type], transparent: true, opacity: 0.5, depthWrite: false }));
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.y = 0.02;
    this.group.add(this.disc);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.06;
    this.group.add(this.halo);
    this.creature.onFire = (kind, a) => this.fireCb && this.fireCb(kind, a);
    this.creature.onStep = (c, heavy) => {
      this.group.getWorldPosition(_p);
      FX.dust(_p, heavy ? 6 : 3, critter.type === 'rock' ? 0xc9b79a : 0xe8dcc0);
      if (heavy) shake(0.06);
    };
    this.creature.onImpact = (kind) => {
      this.group.getWorldPosition(_p);
      if (kind === 'slam') {
        _p.add(new THREE.Vector3(Math.sin(this.faceY), 0, Math.cos(this.faceY)).multiplyScalar(0.8));
        FX.dust(_p, 8);
        shake(0.14);
      } else if (kind === 'land') {
        FX.dust(_p, 6);
        FX.ring(_p, TYPE_COLORS[critter.type], 2.0, 0.4);
      }
    };
    this.label = label ? makeLabel(critter, star) : null;
    this.styleRings();
    unitsRoot.add(this.group);
    actors.add(this);
  }

  get height() {
    return this.creature.height;
  }

  styleRings() {
    const r = Math.max(0.55, this.creature.radius * 1.08);
    this.disc.scale.setScalar(r);
    this.halo.visible = this.star > 1;
    this.halo.material.color.set(this.star === 3 ? 0xffd23f : 0xdfe8ff);
    this.halo.scale.setScalar(r * 1.18);
  }

  setStar(star) {
    this.star = star;
    this.creature.setStage(star);
    this.styleRings();
    if (this.label) this.label.querySelector('.stars').textContent = '★'.repeat(star);
  }

  // the evolution: it glows white and spins, swells, then bursts into its new form
  evolveTo(star) {
    this.evolving = 1.35;
    this.evolveStar = star;
    this.evolveFrom = this.star;
    this.creature.setMood('');
  }

  // compatibility with the old clip names
  play(name) {
    const c = this.creature;
    if (name === 'dance') c.setMood('happy');
    else if (name === 'gesture-negative') c.setMood('sad');
    else if (name === 'idle') c.setMood('');
    else if (name === 'gesture-positive') c.pop();
  }

  place(v, { jump = false } = {}) {
    this.pos.copy(v);
    this.group.position.copy(v);
    this.target = null;
    if (jump) this.creature.pop();
  }

  moveTo(v, secs = 0.4) {
    this.target = { from: this.group.position.clone(), to: v.clone(), t: 0, dur: secs };
    this.moving = true;
    this.creature.startMove(secs);
  }

  // a jump to a new spot (a leap): up and over, landing with a thump
  leapTo(v, secs = 0.5) {
    this.target = { from: this.group.position.clone(), to: v.clone(), t: 0, dur: secs, leap: true };
    this.moving = true;
    this.creature.startMove(secs);
  }

  face(v) {
    const dx = v.x - this.group.position.x;
    const dz = v.z - this.group.position.z;
    if (dx * dx + dz * dz < 0.001) return;
    this.facing = Math.atan2(dx, dz);
  }

  // attack something: turn, play the move, and (at the moment it lets go) call fireCb
  attack(targetPos, ranged) {
    this.face(targetPos);
    this.faceY = this.facing; // snap round: no time to turn in a fight
    return this.creature.attack(null, { ranged });
  }

  cast() {
    return this.creature.cast();
  }

  hit(fromPos) {
    const c = this.creature;
    if (fromPos) {
      const dx = this.group.position.x - fromPos.x;
      const dz = this.group.position.z - fromPos.z;
      const cs = Math.cos(-this.faceY);
      const sn = Math.sin(-this.faceY);
      c.hit(dx * cs + dz * sn, -dx * sn + dz * cs);
    } else c.hit();
  }

  stun(sec) {
    this.creature.setStun(sec);
  }
  burn(sec) {
    this.burning = sec;
  }
  rally(sec) {
    this.rallied = sec;
  }
  setShield(on) {
    if (on && !this.shieldMesh) {
      this.shieldMesh = FX.makeShield(Math.max(0.8, this.creature.radius * 1.15), 0x7fd8ff);
      this.shieldMesh.position.y = this.height * 0.5;
      this.group.add(this.shieldMesh);
    } else if (!on && this.shieldMesh) {
      this.group.remove(this.shieldMesh);
      this.shieldMesh.material.dispose();
      this.shieldMesh = null;
      this.group.getWorldPosition(_p);
      FX.ring(_p, 0x7fd8ff, 1.8, 0.35);
    }
  }

  update(dt) {
    this.t += dt;
    const c = this.creature;
    if (this.target) {
      const tg = this.target;
      tg.t += dt;
      const k = Math.min(1, tg.t / tg.dur);
      this.group.position.lerpVectors(tg.from, tg.to, tg.leap ? easeInOutQ(k) : k);
      this.group.position.y = tg.leap ? Math.sin(k * Math.PI) * 2.4 : 0;
      this.face(tg.to);
      if (k >= 1) {
        this.target = null;
        this.moving = false;
        this.group.position.y = 0;
        c.stopMove();
        if (tg.leap) c.onImpact && c.onImpact('land');
      }
    }
    // turn smoothly towards where it faces
    let dr = this.facing - this.faceY;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.faceY += dr * Math.min(1, dt * 12);
    this.body.rotation.y = this.faceY + this.spinY;
    c.update(dt);

    if (this.evolving > 0) this.evolveStep(dt);
    if (this.dying) this.dieStep(dt);
    this.statusStep(dt);

    // the rings under it
    this.halo.rotation.z += dt * (this.star === 3 ? 2 : 1);
    if (this.shieldMesh) this.shieldMesh.userData.tick(this.t);
  }

  evolveStep(dt) {
    const c = this.creature;
    this.evolving -= dt;
    const k = 1 - Math.max(0, this.evolving) / 1.35;
    const col = this.evolveStar === 3 ? 0xffd23f : TYPE_COLORS[this.critter.type];
    c.setGlow(0xffffff, 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(k * k * 70)));
    this.spinY += dt * (5 + k * 22);
    this.body.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.3);
    this.body.position.y = Math.sin(Math.min(1, k * 1.1) * Math.PI) * 0.9;
    this.group.getWorldPosition(_p);
    FX.evolveSwirl(_p, col, k);
    if (this.evolving <= 0) {
      this.spinY = 0;
      this.body.scale.setScalar(1);
      this.body.position.y = 0;
      c.setGlow(null, 0);
      this.setStar(this.evolveStar);
      c.pop();
      c.kick(3);
      FX.evolveBurst(_p, col, this.evolveStar === 3);
      shake(this.evolveStar === 3 ? 0.35 : 0.2);
    }
  }

  statusStep(dt) {
    const c = this.creature;
    this.group.getWorldPosition(_p);
    // an element's own sparkle, stronger for evolved critters
    const rate = [1.0, 2.6, 5.5][this.star - 1] || 1;
    if (!this.dying) FX.aura(this.critter.type, _p, c.radius, rate * dt);
    if (this.burning > 0) {
      this.burning -= dt;
      _p.y += 0.5;
      FX.emit(_p, { n: 1, life: [0.35, 0.6], size: [0.36, 0.06], color: [0xffb52e, 0xd9301a], frame: FX.FR.flame, radius: c.radius * 0.6, flat: true, vel: [0, 1.3, 0], alpha: 0.98, rotRandom: false });
      if (Math.random() < 0.3) FX.emit(_p, { n: 1, life: [0.6, 0.9], size: [0.2, 0.5], color: [0x553322, 0x222222], frame: FX.FR.smoke, vel: [0, 1.2, 0], alpha: 0.4, radius: 0.3 });
    }
    if (this.rallied > 0) {
      this.rallied -= dt;
      if (Math.random() < 0.18) FX.emit(_p, { add: true, n: 1, life: [0.6, 0.9], size: [0.18, 0.1], color: [0xffe680, 0xffb52e], frame: FX.FR.star, radius: c.radius * 0.7, flat: true, lift: 0.3, vel: [0, 1, 0], alpha: 1, spin: [-3, 3] });
    }
    if (c.stun > 0 && Math.random() < 0.05) FX.emit(_p, { add: true, n: 1, life: 0.5, size: [0.2, 0.05], color: 0xfff3a0, frame: FX.FR.spark, radius: 0.3, lift: this.height, alpha: 1 });
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.label?.remove();
    this.label = null;
    this.setShield(false);
    this.dying = { t: 0 };
    this.creature.flash = 1;
    this.creature.setMood('');
    this.group.getWorldPosition(_p);
    const th = FX.THEME[this.critter.type];
    FX.hitFx(this.critter.type, _p, 1.2);
    FX.emit(_p, { add: true, n: 1, life: 1.1, size: [0.5, 0.5], color: [th.c2, 0xffffff], frame: FX.FR.star, vel: [0, 2.2, 0], lift: this.height, alpha: 1, spin: 4 });
  }

  dieStep(dt) {
    const d = this.dying;
    d.t += dt;
    const k = Math.min(1, d.t / 0.55);
    this.body.scale.setScalar(Math.max(0.001, 1 - easeIn(k)));
    this.spinY += dt * (10 + k * 22);
    this.body.position.y = Math.sin(k * Math.PI * 0.5) * 1.1;
    if (k >= 1) this.remove();
  }

  remove() {
    this.dead = true;
    actors.delete(this);
    unitsRoot.remove(this.group);
    this.label?.remove();
    this.creature.dispose();
    for (const m of [this.disc, this.halo]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
const actors = new Set();
const easeInOutQ = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function makeLabel(critter, star) {
  const el = document.createElement('div');
  el.className = 'unit-label';
  el.innerHTML = `<div class="items"></div><div class="stars">${'★'.repeat(star)}</div><div class="bar hp"><i></i><b></b></div><div class="bar mana"><i></i></div>`;
  labels.appendChild(el);
  return el;
}

export function setBars(actor, { hp, maxHp, shield = 0, mana = null, maxMana = 100, show = true }) {
  const el = actor.label;
  if (!el) return;
  el.classList.toggle('hidden', !show);
  const total = Math.max(maxHp, hp + shield);
  el.querySelector('.hp i').style.width = `${Math.max(0, (hp / total) * 100)}%`;
  el.querySelector('.hp b').style.width = `${Math.max(0, (shield / total) * 100)}%`;
  el.querySelector('.hp b').style.left = `${Math.max(0, (hp / total) * 100)}%`;
  const m = el.querySelector('.mana');
  m.style.display = mana == null ? 'none' : '';
  if (mana != null) {
    m.querySelector('i').style.width = `${Math.min(100, (mana / maxMana) * 100)}%`;
    m.classList.toggle('full', mana >= maxMana * 0.92);
  }
  actor.setShield(shield > 0);
}

// the little item icons over a critter
export function setItems(actor, items = [], defs = {}) {
  const el = actor.label?.querySelector('.items');
  if (!el) return;
  const key = items.join(',');
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.innerHTML = items.map((i) => `<span>${defs[i]?.icon || ''}</span>`).join('');
}

export function setSide(actor, enemy) {
  actor.label?.classList.toggle('enemy', enemy);
}

// ---------------------------------------------------------------------------
// Effects (the real ones are in fx.js; these are the short names the game uses)
// ---------------------------------------------------------------------------
export function puff(at, color = 0xffffff, n = 14, { speed = 3, size = 0.12, up = 2 } = {}) {
  FX.emit(at.clone().add(new THREE.Vector3(0, 0.6, 0)), { add: true, n, life: [0.4, 0.8], size: [size * 3, size], color: [color, 0xffffff], frame: FX.FR.dot, speed: [speed * 0.3, speed], dir: 'sphere', vel: [0, up * 0.4, 0], grav: 3, drag: 1, alpha: 1 });
}

export function ring(at, color = 0xffffff, radius = 2.5) {
  FX.ring(at, color, radius, 0.5);
}

// a hex lit up (where a dragged critter would land)
export function showMarker(v, color = 0xffffff) {
  if (!v) {
    marker.visible = false;
    return;
  }
  marker.visible = true;
  marker.material.color.set(color);
  marker.position.set(v.x, 0.08, v.z);
}

// ---------------------------------------------------------------------------
// Pointing: which field hex (your half) or bench pad is under the pointer
// ---------------------------------------------------------------------------
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
export function groundAt(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, hit)) return null;
  return hit;
}
export function slotAt(clientX, clientY) {
  const p = groundAt(clientX, clientY);
  if (!p) return null;
  for (let i = 0; i < 8; i++) if (p.distanceTo(benchOf(i)) < 1.05) return { bench: i, pos: benchOf(i) };
  let best = null;
  let bd = 1.15;
  for (let r = 4; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const w = worldOf(c, r);
      const d = Math.hypot(w.x - p.x, w.z - p.z);
      if (d < bd) {
        bd = d;
        best = { c, r: r - 4, pos: w };
      }
    }
  return best;
}
export function screenOf(v) {
  const p = v.clone().project(camera);
  const rect = renderer.domElement.getBoundingClientRect();
  return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
}
// where an actor is on screen (for picking it up)
export function actorAt(clientX, clientY, list) {
  let best = null;
  let bd = 46;
  for (const a of list) {
    const s = screenOf(a.group.position.clone().add(new THREE.Vector3(0, a.height * 0.5, 0)));
    const d = Math.hypot(s.x - clientX, s.y - clientY);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// The frame
// ---------------------------------------------------------------------------
export function onFrame(fn) {
  listeners.frame.add(fn);
}

function frame(dtOverride = null, doRender = true) {
  const dt = dtOverride != null ? dtOverride : Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  for (const fn of listeners.frame) fn(dt, t);
  if (timers.length) {
    const due = [];
    for (const tm of timers) tm.t -= dt;
    timers = timers.filter((tm) => (tm.t <= 0 ? (due.push(tm), false) : true));
    for (const tm of due) {
      try {
        tm.fn();
      } catch (err) {
        console.error(err);
      }
    }
  }
  for (const a of actors) a.update(dt);
  FX.ambient(dt);
  FX.updateFx(dt);
  for (const c of clouds) {
    const d = c.userData.drift;
    d.a += d.s * dt;
    c.position.set(Math.cos(d.a) * d.r, d.y + Math.sin(t * 0.5 + d.a) * 0.3, Math.sin(d.a) * d.r * 0.85);
  }
  if (marker.visible) marker.rotation.z += dt;
  // labels follow their critters
  for (const a of actors) {
    if (!a.label) continue;
    const s = screenOf(a.group.position.clone().add(new THREE.Vector3(0, a.height + 0.12 + a.body.position.y, 0)));
    a.label.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
  }
  // the camera glides between its framings
  const v = views[view];
  if (v) {
    const k = Math.min(1, dt * 2.5);
    camPos.lerp(v.pos, k);
    camLook.lerp(v.look, k);
    camera.position.copy(camPos);
    if (shakeAmt > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shakeAmt;
      camera.position.y += (Math.random() - 0.5) * shakeAmt;
      shakeAmt *= Math.exp(-dt * 7);
    }
    camera.lookAt(camLook);
  }
  if (doRender) renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Portraits: each critter drawn once (per evolution stage), in its idle pose
// ---------------------------------------------------------------------------
const portraits = new Map();
let pr = null; // { renderer, scene, cam }
function portraitRig() {
  if (pr) return pr;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(160, 160);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xfff1e0, 0x8877aa, 1.5));
  const d = new THREE.DirectionalLight(0xfff0d6, 2.2);
  d.position.set(2.5, 4, 5);
  sc.add(d);
  const rim = new THREE.DirectionalLight(0xb9a6ff, 0.7);
  rim.position.set(-3, 2, -4);
  sc.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  pr = { renderer, scene: sc, cam };
  return pr;
}

// the box (in pixels) round everything that was drawn on a transparent canvas, or null if nothing was
function alphaBox(canvas) {
  const S = canvas.width;
  const t = document.createElement('canvas');
  t.width = t.height = S;
  const g = t.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  const d = g.getImageData(0, 0, S, S).data;
  let x0 = S;
  let y0 = S;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (d[(y * S + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export function portrait(critter, stage = 1) {
  const key = `${critter.id}:${stage}`;
  if (portraits.has(key)) return portraits.get(key);
  const { renderer: r, scene: sc, cam } = portraitRig();
  const c = new Creature(critter.id, stage);
  c.holder.rotation.y = -0.55;
  for (let i = 0; i < 4; i++) c.update(0.016);
  sc.add(c.holder);
  // frame it: the whole critter, a little above centre...
  const h = c.height;
  const w = c.radius * 2;
  const dist = (Math.max(h * 1.06, w * 0.95) / 2) / Math.tan((cam.fov * Math.PI) / 360) + c.radius * 0.6;
  cam.position.set(0, h * 0.5 + h * 0.3, dist);
  cam.lookAt(0, h * 0.46, 0);
  // ...then look at where the body really is in that picture (the things that circle it do not count) and zoom to
  // fill the card, so a long wolf or a small fish is as big on its card as a round chick
  for (const b of c.rig.orbit || []) b.obj.visible = false;
  r.render(sc, cam);
  const box = alphaBox(r.domElement);
  for (const b of c.rig.orbit || []) b.obj.visible = true;
  if (box) {
    const S = r.domElement.width;
    const half = Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2 + S * 0.06;
    cam.setViewOffset(S, S, (box.x0 + box.x1) / 2 - half, (box.y0 + box.y1) / 2 - half, half * 2, half * 2);
  }
  r.render(sc, cam);
  cam.clearViewOffset();
  const url = r.domElement.toDataURL('image/png');
  sc.remove(c.holder);
  c.dispose();
  portraits.set(key, url);
  return url;
}

export function makeAllPortraits(list, stage = 1) {
  for (const c of list) portrait(c, stage);
}

export { THREE, data as sceneData, camera, viewShift, Creature };

// tests (and recording the trailer) can draw frames by hand when the page is hidden: /critters?test
if (new URLSearchParams(location.search).has('test')) {
  window.__critters = {
    frame: () => frame(),
    // run the clock by hand: exactly `secs` seconds in steps of dt, drawing only the last frame
    step(secs, dt = 1 / 60) {
      const n = Math.max(1, Math.round(secs / dt));
      for (let i = 0; i < n; i++) frame(dt, i === n - 1);
    },
    // a contact sheet of every critter (at a stage) to look at
    sheet(stage = 1, ids = null, cols = 8, size = 150) {
      document.getElementById('sheet')?.remove();
      const box = document.createElement('div');
      box.id = 'sheet';
      box.style.cssText = `position:fixed;inset:0;z-index:99;background:#fff7e8;display:grid;grid-template-columns:repeat(${cols},1fr);gap:2px;padding:6px;align-content:start;font:700 12px sans-serif;overflow:auto`;
      for (const c of (data.critters || []).filter((x) => !ids || ids.includes(x.id))) {
        const d = document.createElement('div');
        d.style.cssText = 'text-align:center';
        d.innerHTML = `<img src="${portrait(c, stage)}" width=${size} height=${size}><br>${c.evo ? c.evo[stage - 1] : c.name}`;
        box.append(d);
      }
      document.body.append(box);
      return box.children.length;
    },
    // a filmstrip of an animation: [id, stage, anim, frames, seconds]
    film(id, stage = 1, anim = 'attack', n = 8, secs = 0.6, size = 140) {
      const { renderer: r, scene: sc, cam } = portraitRig();
      const c = new Creature(id, stage);
      c.holder.rotation.y = -0.55;
      for (let i = 0; i < 3; i++) c.update(0.016);
      sc.add(c.holder);
      const h = c.height;
      const dist = (Math.max(h * 1.35, c.radius * 2.6) / 2) / Math.tan((cam.fov * Math.PI) / 360) + c.radius;
      cam.position.set(0, h * 0.6, dist);
      cam.lookAt(0, h * 0.45, 0);
      if (anim === 'attack') c.attack(null, { ranged: false });
      if (anim === 'spit') c.attack('spit', { ranged: true });
      if (anim === 'cast') c.cast();
      if (anim === 'hit') c.hit(0.3, -1);
      if (anim === 'walk') c.startMove(0.42);
      if (anim === 'dance') c.setMood('happy');
      if (anim === 'sad') c.setMood('sad');
      if (anim === 'stun') c.setStun(5);
      if (anim === 'pop') c.pop();
      if (anim === 'taunt') c.taunt();
      const urls = [];
      const dt = secs / n;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 4; k++) c.update(dt / 4);
        r.render(sc, cam);
        urls.push(r.domElement.toDataURL('image/png'));
      }
      sc.remove(c.holder);
      c.dispose();
      document.getElementById('sheet')?.remove();
      const box = document.createElement('div');
      box.id = 'sheet';
      box.style.cssText = `position:fixed;inset:0;z-index:99;background:#fff7e8;display:grid;grid-template-columns:repeat(${Math.min(n, 8)},1fr);gap:2px;padding:6px;align-content:start;font:700 12px sans-serif`;
      urls.forEach((u, i) => {
        const d = document.createElement('div');
        d.style.cssText = 'text-align:center';
        d.innerHTML = `<img src="${u}" width=${size * 1.5} height=${size * 1.5}><br>${(i * dt).toFixed(2)}s`;
        box.append(d);
      });
      document.body.append(box);
      return urls.length;
    },
    closeSheet: () => document.getElementById('sheet')?.remove(),
    // species down the side, the three stages across
    sheet3(ids, size = 250, cols = 3) {
      document.getElementById('sheet')?.remove();
      const box = document.createElement('div');
      box.id = 'sheet';
      box.style.cssText = `position:fixed;inset:0;z-index:99;background:#fff7e8;display:grid;grid-template-columns:repeat(${cols},1fr);gap:0;padding:2px;align-content:start;font:700 11px sans-serif;overflow:auto`;
      for (const id of ids) for (const st of [1, 2, 3]) {
        const c = data.byId[id];
        const d = document.createElement('div');
        d.style.cssText = 'text-align:center';
        d.innerHTML = `<img src="${portrait(c, st)}" width=${size} height=${size}><br>${c.evo[st - 1]}`;
        box.append(d);
      }
      document.body.append(box);
      return box.children.length;
    },
    // put critters on the real field to judge size and look: [[id, stage, col, row], ...]
    lineup(list, face = 0) {
      for (const a of [...actors]) a.remove();
      const out = [];
      for (const [id, stage, c, r] of list) {
        const crit = data.byId[id];
        const a = new Actor(crit, stage, { label: false });
        a.place(worldOf(c, r), { jump: false });
        a.facing = face;
        a.faceY = face;
        out.push(a);
      }
      return out.length;
    },
    // park the camera anywhere (to look closely at an effect)
    cam(px, py, pz, lx, ly, lz) {
      views.test = { pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(lx, ly, lz) };
      view = 'test';
      camPos.copy(views.test.pos);
      camLook.copy(views.test.look);
    },
    actors: () => [...actors],
    // what the last frame cost the graphics card: draw calls, triangles
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries }),
    // critters built from now on are baked into a few skinned meshes (true) or left as dozens of plain ones (false)
    skin: (on) => (SKIN.on = !!on),
    view: (name) => setView(name),
    // where a field hex (your half: r 0-3) or a bench pad is on screen
    at: (where) => screenOf((where.bench != null ? benchOf(where.bench) : worldOf(where.c, where.r + 4)).clone().add(new THREE.Vector3(0, 0.6, 0))),
    run(secs) {
      // draw frames for `secs` seconds as fast as messages allow (a hidden page gets no animation frames)
      return new Promise((resolve) => {
        const ch = new MessageChannel();
        const end = performance.now() + secs * 1000;
        let last = 0;
        ch.port1.onmessage = () => {
          const now = performance.now();
          if (now - last >= 16) {
            last = now;
            frame();
          }
          if (now < end) ch.port2.postMessage(0);
          else resolve('done');
        };
        ch.port2.postMessage(0);
      });
    },
  };
}
