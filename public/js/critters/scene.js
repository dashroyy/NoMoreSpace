// Star Critters: the 3D world. A floating hex meadow in a sunset sky: your half of the field (front), the other
// half for whoever you fight, your bench of eight pads, trees and rocks round the edge. Critters are Kenney's Cube
// Pets (idle, walk, run, eat, dance and gesture animations), grown and haloed as they evolve.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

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
const models = new Map(); // model name -> { scene, animations }
const tiles = []; // field tiles: { mesh, c, r }
const benchPads = [];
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

  await buildIsland();
  window.addEventListener('resize', resize);
  resize();
  renderer.setAnimationLoop(frame);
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
  // the field: 7 x 8 hexes; your half a touch brighter
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = grass.scene.clone(true);
      const p = worldOf(c, r);
      t.position.copy(p);
      t.scale.set(0.985, 0.5, 0.985);
      t.traverse((o) => {
        if (o.isMesh) {
          o.material = o.material.clone();
          // a fresher green than the tile's own, your half a touch brighter
          o.material.color.multiply(new THREE.Color(0.7, 1.0, 0.58)).multiplyScalar(r >= 4 ? 1.08 : 0.9);
        }
      });
      fieldRoot.add(t);
      tiles.push({ mesh: t, c, r });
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
  for (let i = 0; i < 8; i++) {
    const pad = new THREE.Mesh(padGeo, new THREE.MeshStandardMaterial({ color: 0xc89a6a, roughness: 0.8 }));
    pad.position.copy(benchOf(i)).add(new THREE.Vector3(0, -0.1, 0));
    pad.rotation.y = Math.PI / 6;
    pad.receiveShadow = true;
    pad.castShadow = true;
    fieldRoot.add(pad);
    benchPads.push(pad);
  }
  const plank = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.4, 2.6), new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.9 }));
  plank.position.set(0, -0.42, BENCH_Z);
  plank.receiveShadow = true;
  fieldRoot.add(plank);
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
// Critters
// ---------------------------------------------------------------------------
export async function loadPets(list) {
  await Promise.all(
    list.map(async (c) => {
      if (models.has(c.model)) return;
      const g = await gltf(`/assets/critters/pets/${c.model}.glb`);
      g.scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      // every pet is made about the same height
      const box = new THREE.Box3().setFromObject(g.scene);
      const size = box.getSize(new THREE.Vector3());
      const s = 1.55 / Math.max(size.y, size.x * 0.8);
      models.set(c.model, { scene: g.scene, animations: g.animations, scale: s, lift: -box.min.y * s });
    }),
  );
}

const STAR_SCALE = { 1: 1, 2: 1.22, 3: 1.42 };

export class Actor {
  constructor(critter, star = 1, { label = true } = {}) {
    this.critter = critter;
    this.star = star;
    const m = models.get(critter.model);
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.model = SkeletonUtils.clone(m.scene);
    this.model.scale.setScalar(m.scale);
    this.model.position.y = m.lift;
    // each critter has its own materials, so an evolved one can glow without the others
    this.mats = [];
    this.model.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        this.mats.push(o.material);
      }
    });
    this.body.add(this.model);
    this.group.add(this.body);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const clip of m.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
    this.current = null;
    this.play('idle');
    // a coloured disc under it for its element, and a halo once it evolves
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshBasicMaterial({ color: TYPE_COLORS[critter.type], transparent: true, opacity: 0.55 }));
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.y = 0.02;
    this.group.add(this.disc);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.06;
    this.group.add(this.halo);
    // evolved looks: a soft aura behind it (⭐⭐), and a floating crown with sparkles circling (⭐⭐⭐)
    this.aura = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 14), new THREE.MeshBasicMaterial({ color: TYPE_COLORS[critter.type], transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.aura.position.y = 0.6;
    this.body.add(this.aura);
    this.crown = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa800, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.14, 12, 1, true), gold);
    this.crown.add(band);
    for (let i = 0; i < 5; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), gold);
      const a = (i / 5) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 0.27, 0.14, Math.sin(a) * 0.27);
      this.crown.add(spike);
    }
    this.crown.position.y = 1.45;
    this.body.add(this.crown);
    this.sparkles = [];
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xfff2a8 }));
      this.body.add(sp);
      this.sparkles.push(sp);
    }
    this.evolving = 0;
    this.setStar(star);
    this.pos = new THREE.Vector3();
    this.target = null;
    this.hop = 0;
    this.flash = 0;
    this.dead = false;
    this.facing = 0;
    this.label = label ? makeLabel(critter, star) : null;
    unitsRoot.add(this.group);
    actors.add(this);
  }

  setStar(star) {
    this.star = star;
    this.body.scale.setScalar(STAR_SCALE[star] || 1);
    this.halo.visible = star > 1;
    this.halo.material.color.set(star === 3 ? 0xffd23f : 0xdfe8ff);
    this.halo.scale.setScalar(STAR_SCALE[star] || 1);
    this.aura.visible = star > 1;
    this.aura.material.opacity = star === 3 ? 0.26 : 0.16;
    this.crown.visible = star === 3;
    for (const sp of this.sparkles) sp.visible = star === 3;
    // evolved critters glow in their element's colour (gold-tinged at the top)
    const glow = new THREE.Color(star === 3 ? 0xffc23a : TYPE_COLORS[this.critter.type]);
    for (const m of this.mats) {
      m.emissive = glow;
      m.emissiveIntensity = star === 3 ? 0.28 : star === 2 ? 0.16 : 0;
    }
    if (this.label) this.label.querySelector('.stars').textContent = '★'.repeat(star);
  }

  // the evolution: it glows white and spins, swells, then bursts into its new form
  evolveTo(star) {
    this.evolving = 1.3;
    this.evolveStar = star;
    this.play('dance', { speed: 2 });
  }

  play(name, { once = false, fade = 0.15, speed = 1 } = {}) {
    const a = this.actions[name];
    if (!a) return;
    if (this.current === a && !once) return;
    a.reset();
    a.setEffectiveTimeScale(speed);
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    a.play();
    this.current = a;
    if (once) {
      clearTimeout(this.backT);
      this.backT = setTimeout(() => !this.dead && this.play(this.moving ? 'walk' : 'idle'), (a.getClip().duration / speed) * 1000);
    }
  }

  place(v, { jump = false } = {}) {
    this.pos.copy(v);
    this.group.position.copy(v);
    this.target = null;
    if (jump) this.hop = 1;
  }

  moveTo(v, secs = 0.4) {
    this.target = { from: this.group.position.clone(), to: v.clone(), t: 0, dur: secs };
    this.moving = true;
    this.play('walk', { speed: 1.4 });
  }

  face(v) {
    const d = v.clone().sub(this.group.position);
    if (d.lengthSq() < 0.001) return;
    this.facing = Math.atan2(d.x, d.z);
  }

  update(dt) {
    this.mixer.update(dt);
    if (this.target) {
      const tg = this.target;
      tg.t += dt;
      const k = Math.min(1, tg.t / tg.dur);
      this.group.position.lerpVectors(tg.from, tg.to, k);
      this.group.position.y = Math.sin(k * Math.PI) * 0.25;
      this.face(tg.to);
      if (k >= 1) {
        this.target = null;
        this.moving = false;
        this.group.position.y = 0;
        if (!this.dead) this.play('idle');
      }
    }
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 3);
      this.body.position.y = Math.sin((1 - this.hop) * Math.PI) * 0.8;
    }
    // turn smoothly towards where it faces
    let dr = this.facing - this.body.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.body.rotation.y += dr * Math.min(1, dt * 10);
    if (this.flash > 0) {
      this.flash -= dt;
      const s = (STAR_SCALE[this.star] || 1) * (1 + Math.max(0, this.flash) * 0.6);
      this.body.scale.set(s, (STAR_SCALE[this.star] || 1) * (1 - Math.max(0, this.flash) * 0.4), s);
    }
    this.halo.rotation.z += dt * (this.star === 3 ? 2 : 1);
    if (this.star === 3) {
      this.crown.rotation.y += dt * 1.5;
      this.crown.position.y = 1.45 + Math.sin(performance.now() / 400) * 0.05;
      this.sparkles.forEach((sp, i) => {
        const a = performance.now() / 700 + (i / 4) * Math.PI * 2;
        sp.position.set(Math.cos(a) * 0.8, 0.5 + Math.sin(a * 2) * 0.3, Math.sin(a) * 0.8);
        sp.rotation.y += dt * 4;
      });
    }
    if (this.aura.visible) this.aura.scale.setScalar(1 + Math.sin(performance.now() / 300) * 0.06);
    if (this.evolving > 0) {
      this.evolving -= dt;
      const k = 1 - this.evolving / 1.3;
      const from = STAR_SCALE[this.evolveStar - 1] || 1;
      const to = STAR_SCALE[this.evolveStar] || 1;
      // pulsing white light, faster and faster
      const pulse = 0.5 + 0.5 * Math.sin(k * k * 60);
      for (const m of this.mats) {
        m.emissive = new THREE.Color(0xffffff);
        m.emissiveIntensity = 0.4 + pulse * 0.8;
      }
      this.body.rotation.y += dt * (6 + k * 18);
      this.body.scale.setScalar(from + (to - from) * k + Math.sin(k * Math.PI) * 0.35);
      this.body.position.y = Math.sin(k * Math.PI) * 0.9;
      if (this.evolving <= 0) {
        this.body.position.y = 0;
        this.setStar(this.evolveStar);
        ring(this.group.position, this.evolveStar === 3 ? 0xffd23f : 0xffffff, 3.5);
        puff(this.group.position, this.evolveStar === 3 ? 0xffd23f : TYPE_COLORS[this.critter.type], 30, { speed: 5, up: 5, size: 0.14 });
        this.play('dance', { once: true });
      }
    }
  }

  hit() {
    this.flash = 0.18;
  }

  remove() {
    this.dead = true;
    actors.delete(this);
    unitsRoot.remove(this.group);
    this.label?.remove();
    clearTimeout(this.backT);
  }

  die() {
    this.dead = true;
    this.label?.remove();
    this.label = null;
    const g = this.group;
    const t0 = performance.now();
    const spin = () => {
      const k = (performance.now() - t0) / 450;
      g.scale.setScalar(Math.max(0.001, 1 - k));
      g.rotation.y += 0.3;
      g.position.y = k * 1.2;
      if (k < 1) requestAnimationFrame(spin);
      else this.remove();
    };
    puff(g.position.clone(), TYPE_COLORS[this.critter.type]);
    spin();
  }
}
const actors = new Set();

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
  if (mana != null) m.querySelector('i').style.width = `${Math.min(100, (mana / maxMana) * 100)}%`;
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
// Effects
// ---------------------------------------------------------------------------
const flying = new Set();

// a little glowing ball from one place to another (a shooter's shot, a power)
export function shoot(from, to, color, { size = 0.16, secs = 0.25, arc = 0.6, icon = null } = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), new THREE.MeshBasicMaterial({ color }));
  m.position.copy(from).add(new THREE.Vector3(0, 0.8, 0));
  fxRoot.add(m);
  flying.add({ m, from: m.position.clone(), to: to.clone().add(new THREE.Vector3(0, 0.7, 0)), t: 0, secs, arc });
  void icon;
}

const puffs = new Set();
export function puff(at, color = 0xffffff, n = 14, { speed = 3, size = 0.12, up = 2 } = {}) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(size * (0.6 + Math.random() * 0.8), 0), new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.copy(at).add(new THREE.Vector3(0, 0.6, 0));
    const a = Math.random() * Math.PI * 2;
    const v = new THREE.Vector3(Math.cos(a) * speed * Math.random(), up * (0.5 + Math.random()), Math.sin(a) * speed * Math.random());
    fxRoot.add(m);
    puffs.add({ m, v, life: 0.7, max: 0.7 });
  }
}

export function ring(at, color = 0xffffff, radius = 2.5) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.45, 32), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.position.copy(at).add(new THREE.Vector3(0, 0.1, 0));
  fxRoot.add(m);
  puffs.add({ m, ring: radius, life: 0.5, max: 0.5 });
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
    const s = screenOf(a.group.position.clone().add(new THREE.Vector3(0, 0.6, 0)));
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

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  for (const fn of listeners.frame) fn(dt, t);
  for (const a of actors) a.update(dt);
  for (const f of flying) {
    f.t += dt;
    const k = Math.min(1, f.t / f.secs);
    f.m.position.lerpVectors(f.from, f.to, k);
    f.m.position.y += Math.sin(k * Math.PI) * f.arc;
    if (k >= 1) {
      fxRoot.remove(f.m);
      f.m.geometry.dispose();
      flying.delete(f);
    }
  }
  for (const p of puffs) {
    p.life -= dt;
    const k = 1 - p.life / p.max;
    if (p.ring) {
      p.m.scale.setScalar(1 + k * p.ring * 4);
      p.m.material.opacity = 1 - k;
    } else {
      p.v.y -= 6 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.material.opacity = Math.max(0, p.life / p.max);
      p.m.rotation.x += dt * 4;
    }
    if (p.life <= 0) {
      fxRoot.remove(p.m);
      p.m.geometry.dispose();
      puffs.delete(p);
    }
  }
  for (const c of clouds) {
    const d = c.userData.drift;
    d.a += d.s * dt;
    c.position.set(Math.cos(d.a) * d.r, d.y + Math.sin(t * 0.5 + d.a) * 0.3, Math.sin(d.a) * d.r * 0.85);
  }
  if (marker.visible) marker.rotation.z += dt;
  // labels follow their critters
  for (const a of actors) {
    if (!a.label) continue;
    const s = screenOf(a.group.position.clone().add(new THREE.Vector3(0, 1.45 * (STAR_SCALE[a.star] || 1) + a.body.position.y, 0)));
    a.label.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
  }
  // the camera glides between its framings
  const v = views[view];
  if (v) {
    const k = Math.min(1, dt * 2.5);
    camPos.lerp(v.pos, k);
    camLook.lerp(v.look, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Portraits for the shop cards: each critter drawn once, in its idle pose
// ---------------------------------------------------------------------------
const portraits = new Map();
export function portrait(critter) {
  if (portraits.has(critter.id)) return portraits.get(critter.id);
  const size = 160;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x8877aa, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 2);
  d.position.set(2, 4, 5);
  s.add(d);
  const m = models.get(critter.model);
  const o = SkeletonUtils.clone(m.scene);
  o.scale.setScalar(m.scale);
  o.position.y = m.lift - 0.55;
  o.rotation.y = -0.5;
  s.add(o);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(0, 0.55, 2.7);
  cam.lookAt(0, 0.02, 0);
  r.render(s, cam);
  const url = r.domElement.toDataURL('image/png');
  r.dispose();
  r.forceContextLoss?.();
  portraits.set(critter.id, url);
  return url;
}

export function makeAllPortraits(list) {
  // one renderer for all of them (browsers limit how many WebGL canvases may exist)
  const size = 160;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x8877aa, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 2);
  d.position.set(2, 4, 5);
  s.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(0, 0.55, 2.7);
  cam.lookAt(0, 0.02, 0);
  for (const c of list) {
    const m = models.get(c.model);
    const o = SkeletonUtils.clone(m.scene);
    o.scale.setScalar(m.scale);
    o.position.y = m.lift - 0.55;
    o.rotation.y = -0.5;
    s.add(o);
    r.render(s, cam);
    portraits.set(c.id, r.domElement.toDataURL('image/png'));
    s.remove(o);
  }
  r.dispose();
  r.forceContextLoss?.();
}

export { THREE, data as sceneData, camera, viewShift };

// tests (and recording the trailer) can draw frames by hand when the page is hidden: /critters?test
if (new URLSearchParams(location.search).has('test')) {
  window.__critters = {
    frame: () => frame(),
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
