// Star Critters: a living critter. Wraps a design from designs.js and animates it in code: breathing, blinking,
// quirks, a walk to suit its body (trot, waddle, hop, fly, slither, scuttle, stomp, float, swim), attacks that
// match how it fights (bite, swipe, slam, spit, sting, peck, ram), a cast, flinching, dizziness, a happy dance, a
// sad slump, a pop-in. Everything is layered on top of the design's rest pose each frame, so it can never drift.
import * as THREE from 'three';
import { DESIGNS } from './designs.js';
import { glow, fixSkinNormals } from './kit.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const hashStr = (s) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
};
const _v = new THREE.Vector3();

// the walks and the attack moves it knows (a design picks one of each; see gait() and attackPose()). 'trot' and 'lunge' are
// what anything else falls back to.
export const GAITS = ['hop', 'trot', 'waddle', 'stomp', 'scuttle', 'slither', 'swim', 'float', 'fly'];
export const ATTACKS = ['lunge', 'swipe', 'slam', 'ram', 'peck', 'sting', 'spit'];

// how long the one-shot moves take, and the moment in each when the hit lands or the shot leaves
export const TIMING = {
  attack: { dur: 0.58, fire: 0.4 },
  cast: { dur: 1.05, fire: 0.6 },
  hit: { dur: 0.34 },
  pop: { dur: 0.5 },
  taunt: { dur: 0.95 },
};

export class Creature {
  constructor(id, stage = 1) {
    this.id = id;
    this.holder = new THREE.Group();
    this.stage = 0;
    this.t = Math.random() * 20;
    this.seed = hashStr(id);
    this.ph = 0; // gait phase
    this.moveAmt = 0; // 0..1, eases in and out
    this.moving = false;
    this.moveSecs = 0.42;
    this.moveT = 0;
    this._lastU = 0;
    this.sq = { x: 0, v: 0 }; // the squash spring
    this.one = {}; // one-shots: attack, cast, hit, pop, taunt, emote
    this.mood = ''; // 'happy' | 'sad'
    this.stun = 0;
    this.held = false;
    this.flash = 0;
    this.glowColor = new THREE.Color(0xffffff);
    this.glowAmt = 0;
    this.blink = { t: 1 + Math.random() * 3, k: 0 };
    this.quirk = { t: 2 + Math.random() * 5, name: '', u: 0, dur: 1 };
    this.A = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, sx: 1, sy: 1, sz: 1 };
    this.onStep = null; // called when a foot comes down (heavy walkers, landings)
    this.onFire = null; // called at the moment an attack or cast lets go: (kind)
    this.onImpact = null; // called when a slam or a landing hits the ground
    this.build(stage);
  }

  build(stage) {
    if (this.rig) {
      this.holder.remove(this.rig.root);
      this.dispose();
    }
    const design = DESIGNS[this.id] || DESIGNS.__blob;
    const rig = design.build(stage);
    this.rig = rig;
    this.stage = stage;
    this.P = rig.params;
    this.parts = rig.parts;
    this.holder.add(rig.root);
    this.height = rig.height;
    this.radius = rig.radius;
    // each critter gets its own copies of the skin materials, so it can flash and glow on its own
    const map = new Map();
    this.skins = [];
    rig.root.traverse((o) => {
      if (o.isMesh && o.material && o.material.userData && o.material.userData.skin) {
        let c = map.get(o.material);
        if (!c) {
          c = o.material.clone();
          if (o.isSkinnedMesh) fixSkinNormals(c);
          map.set(o.material, c);
          this.skins.push(c);
        }
        o.material = c;
      }
    });
    this.baseEmissive = this.skins.map((m) => ({ m, color: m.emissive.clone(), i: m.emissiveIntensity }));
    // rest poses of every named part
    const seen = new Set();
    this.rest = [];
    for (const o of Object.values(this.parts)) {
      if (!o || seen.has(o)) continue;
      seen.add(o);
      o.userData.rest = { p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone() };
      this.rest.push(o);
    }
    this.legs = Object.keys(this.parts).filter((n) => /^leg[FMB][LR]$/.test(n));
    this.hasMid = this.legs.some((n) => n.startsWith('legM'));
    this.segs = Object.keys(this.parts).filter((n) => /^seg\d+$/.test(n)).sort();
    this.eyes = ['eyeL', 'eyeR'].map((n) => this.parts[n]).filter(Boolean);
    this.makeStars();
  }

  // the little stars that circle a dizzy head
  makeStars() {
    if (this.stars) this.stars.parent?.remove(this.stars);
    const g = new THREE.Group();
    const m = glow(0xffe14d);
    const geo = new THREE.OctahedronGeometry(0.07 * Math.max(1, this.rig.scale));
    for (let i = 0; i < 3; i++) g.add(new THREE.Mesh(geo, m));
    g.visible = false;
    this.rig.root.add(g);
    this.stars = g;
  }

  // ---- helpers for layering poses onto parts ----
  rot(n, x = 0, y = 0, z = 0) {
    const o = this.parts[n];
    if (o) {
      o.rotation.x += x;
      o.rotation.y += y;
      o.rotation.z += z;
    }
  }
  pos(n, x = 0, y = 0, z = 0) {
    const o = this.parts[n];
    if (o) {
      o.position.x += x;
      o.position.y += y;
      o.position.z += z;
    }
  }
  scl(n, x = 1, y = 1, z = 1) {
    const o = this.parts[n];
    if (o) {
      o.scale.x *= x;
      o.scale.y *= y;
      o.scale.z *= z;
    }
  }
  has(n) {
    return !!this.parts[n];
  }

  // ---- being told what to do ----
  setStage(stage) {
    if (stage !== this.stage) this.build(stage);
  }
  startMove(secs) {
    this.moving = true;
    this.moveSecs = Math.max(0.1, secs);
    this.moveT = 0;
    this._lastU = 0;
    this.kick(-1.2); // a little push off the ground
  }
  stopMove() {
    this.moving = false;
  }
  kick(v) {
    this.sq.v += v * 10;
  }
  attack(style, opts = {}) {
    this.one.attack = { t: 0, ...TIMING.attack, style: style || this.P.attack || 'lunge', fired: false, ranged: !!opts.ranged };
    return this.one.attack;
  }
  cast() {
    this.one.cast = { t: 0, ...TIMING.cast, fired: false, landed: false };
    return this.one.cast;
  }
  hit(dx = 0, dz = -1) {
    const l = Math.hypot(dx, dz) || 1;
    this.one.hit = { t: 0, ...TIMING.hit, dx: dx / l, dz: dz / l };
    this.flash = 1;
    this.kick(2.2);
  }
  pop() {
    this.one.pop = { t: 0, ...TIMING.pop };
  }
  taunt() {
    this.one.taunt = { t: 0, ...TIMING.taunt };
  }
  setMood(m) {
    this.mood = m || '';
  }
  setStun(sec) {
    this.stun = sec;
  }
  setHeld(h) {
    this.held = h;
  }
  setGlow(color, amt) {
    if (color != null) this.glowColor.set(color);
    this.glowAmt = amt;
  }
  busy() {
    return !!(this.one.attack || this.one.cast || this.one.taunt);
  }

  // where things come out of: the mouth/muzzle, the chest, the top of the head (world space)
  anchor(name, out = new THREE.Vector3()) {
    const o = this.parts[name] || this.parts.head || this.rig.root;
    o.updateWorldMatrix(true, false);
    return o.getWorldPosition(out);
  }
  muzzle(out) {
    return this.anchor(this.parts.muzzle ? 'muzzle' : 'head', out);
  }

  // ---------------------------------------------------------------------------
  // The frame
  // ---------------------------------------------------------------------------
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const t = this.t;
    const P = this.P;
    const A = this.A;
    // back to the rest pose
    for (const o of this.rest) {
      const r = o.userData.rest;
      o.position.copy(r.p);
      o.rotation.copy(r.r);
      o.scale.copy(r.s);
    }
    A.x = A.y = A.z = A.pitch = A.roll = A.yaw = 0;
    A.sx = A.sy = A.sz = 1;

    // squash and stretch spring
    const sq = this.sq;
    sq.v += (-90 * sq.x - 11 * sq.v) * dt;
    sq.x += sq.v * dt;
    sq.x = clamp(sq.x, -0.5, 0.6);

    const m0 = this.moveAmt;
    this.moveAmt += ((this.moving ? 1 : 0) - this.moveAmt) * Math.min(1, dt * 12);
    const m = this.moveAmt;
    if (this.moving) this.moveT += dt;

    const o = this.one;
    const busy = !!(o.attack || o.cast || o.taunt);
    const calm = !busy && !this.stun && !this.held && !this.mood;

    this.idle(dt, t, calm ? 1 : 0.35);
    if (this.held) this.heldPose(t);
    else if (m > 0.02 && !o.cast) this.gait(dt, t, m);
    else this.ph *= 0.9;
    if (calm && m < 0.05) this.quirks(dt, t);
    if (this.mood === 'happy') this.dance(t);
    else if (this.mood === 'sad') this.slump(t);
    if (this.stun > 0) this.dizzy(dt, t);
    if (o.pop) this.popPose(dt);
    if (o.taunt) this.tauntPose(dt);
    if (o.attack) this.attackPose(dt);
    if (o.cast) this.castPose(dt);
    if (o.hit) this.hitPose(dt);

    // eyes
    const bl = this.blink;
    bl.t -= dt;
    if (bl.t <= 0) {
      bl.k = 1;
      bl.t = 2.2 + Math.random() * 3.6;
    }
    if (bl.k > 0) bl.k = Math.max(0, bl.k - dt * 8);
    let closed = bl.k > 0 ? Math.sin(bl.k * Math.PI) : 0;
    if (this.mood === 'happy') closed = Math.max(closed, 0.62);
    if (this.mood === 'sad') closed = Math.max(closed, 0.3);
    if (this.stun > 0) closed = Math.max(closed, 0.55);
    if (o.hit) closed = Math.max(closed, 0.9 * (1 - o.hit.t / o.hit.dur));
    if (o.attack && o.attack.t / o.attack.dur > 0.3 && o.attack.t / o.attack.dur < 0.6) closed = Math.max(closed, 0.35);
    for (const e of this.eyes) this.scl(e === this.parts.eyeL ? 'eyeL' : 'eyeR', 1, 1 - closed * 0.88, 1);

    // anything that flickers, circles, spins or sways on its own
    for (const f of this.rig.flames) {
      const k = f.userData.flick;
      if (!k) continue;
      const w = Math.sin(t * k.speed + k.phase);
      const w2 = Math.sin(t * k.speed * 1.7 + k.phase * 2.1);
      if (k.blink) {
        f.scale.set(k.base.x * (1 + k.amp * w2), k.base.y * (1 + k.amp * w), k.base.z);
        f.visible = Math.sin(t * 31 + k.phase) > -0.55;
      } else {
        f.scale.set(k.base.x * (1 - k.amp * 0.4 * w), k.base.y * (1 + k.amp * (w + 0.5 * w2)), k.base.z * (1 - k.amp * 0.4 * w));
        f.rotation.z = (f.userData.rz ?? 0) + w2 * 0.12;
      }
    }
    for (const b of this.rig.orbit) {
      const a = b.phase + t * b.speed;
      b.obj.position.set(Math.cos(a) * b.r, b.y + Math.sin(t * 2 + b.phase) * b.bob, Math.sin(a) * b.r);
    }
    for (const s of this.rig.spin) s.obj.rotation[s.axis || 'y'] += dt * s.speed;
    for (const s of this.rig.sway) s.obj.rotation.z += Math.sin(t * s.speed + s.phase) * s.amp;
    if (this.rig.tick) this.rig.tick(this, dt, t);

    // the stars of a dizzy critter
    if (this.stars) {
      this.stars.visible = this.stun > 0;
      if (this.stars.visible) {
        const top = this.height / Math.max(0.001, this.rig.scale) * 0.98;
        this.stars.children.forEach((s, i) => {
          const a = t * 4 + (i / 3) * TAU;
          s.position.set(Math.cos(a) * 0.38, top + 0.12 + Math.sin(t * 6 + i) * 0.03, Math.sin(a) * 0.38);
          s.rotation.y += dt * 8;
        });
      }
    }

    // put the accumulated body motion on the hips and the squash joint
    const hips = this.parts.hips;
    const squash = this.parts.squash;
    const s = sq.x;
    A.sy *= 1 - s * 0.55;
    A.sx *= 1 + s * 0.32;
    A.sz *= 1 + s * 0.32;
    hips.position.x += A.x;
    hips.position.y += A.y;
    hips.position.z += A.z;
    hips.rotation.x += A.pitch;
    hips.rotation.z += A.roll;
    hips.rotation.y += A.yaw;
    squash.scale.x *= A.sx;
    squash.scale.y *= A.sy;
    squash.scale.z *= A.sz;

    // the white flash of a hit, the glow of a power
    this.flash = Math.max(0, this.flash - dt * 4.5);
    const f = this.flash;
    const g = this.glowAmt;
    for (const b of this.baseEmissive) {
      if (f > 0.01) {
        b.m.emissive.setRGB(1, 1, 1);
        b.m.emissiveIntensity = f * 0.9;
      } else if (g > 0.01) {
        b.m.emissive.copy(this.glowColor);
        b.m.emissiveIntensity = g * 0.75;
      } else {
        b.m.emissive.copy(b.color);
        b.m.emissiveIntensity = b.i;
      }
    }
    void m0;
  }

  // ---- layers ----

  idle(dt, t, k) {
    const A = this.A;
    const P = this.P;
    const w = Math.sin(t * 2.3 + this.seed);
    A.sy *= 1 + 0.022 * w * k;
    A.sx *= 1 - 0.01 * w * k;
    A.sz *= 1 - 0.01 * w * k;
    this.rot('head', Math.sin(t * 1.3 + this.seed) * 0.035 * k, Math.sin(t * 0.7 + this.seed * 2) * 0.05 * k, 0);
    // tails wag a little, ears and antennae drift
    for (const [n, lag] of [['tail', 0], ['tail2', 0.6], ['tail3', 1.2]]) this.rot(n, 0, Math.sin(t * (P.wag ?? 2.6) - lag + this.seed) * 0.22 * k, 0);
    this.rot('earL', 0, 0, Math.sin(t * 1.9 + 1) * 0.04 * k);
    this.rot('earR', 0, 0, -Math.sin(t * 1.9 + 2) * 0.04 * k);
    this.rot('antL', Math.sin(t * 2.4) * 0.07 * k, 0, 0);
    this.rot('antR', Math.sin(t * 2.4 + 1) * 0.07 * k, 0, 0);
    this.rot('crest', Math.sin(t * 2.2) * 0.05 * k, 0, 0);
    this.rot('trunk', Math.sin(t * 1.6 + this.seed) * 0.06 * k, Math.sin(t * 1.1) * 0.08 * k, 0);
    this.rot('neck', Math.sin(t * 1.2 + this.seed) * 0.03 * k, 0, 0);
    // flyers hover, floaters bob
    if (P.gait === 'fly' || P.gait === 'float' || P.gait === 'swim') {
      A.y += Math.sin(t * (P.bobRate ?? 3) + this.seed) * (P.bob ?? 0.06) * (0.6 + 0.4 * k);
      A.roll += Math.sin(t * 1.7 + this.seed) * 0.04;
    }
    // wings
    if (P.gait === 'fly') {
      const fr = P.flapRate ?? 18;
      const fa = P.flapAmp ?? 0.7;
      const fl = Math.sin(t * fr);
      this.rot('wingL', 0, 0, fl * fa);
      this.rot('wingR', 0, 0, -fl * fa);
    } else {
      // folded wings shiver a little
      this.rot('wingL', 0, 0, Math.sin(t * 2 + this.seed) * 0.03);
      this.rot('wingR', 0, 0, -Math.sin(t * 2 + this.seed) * 0.03);
    }
    // fish fins and tails
    if (P.gait === 'swim') {
      this.rot('finTail', 0, Math.sin(t * 5) * 0.45, 0);
      this.rot('finL', 0, 0, Math.sin(t * 4) * 0.3);
      this.rot('finR', 0, 0, -Math.sin(t * 4) * 0.3);
    }
    // caterpillars breathe in waves
    this.segs.forEach((n, i) => {
      this.pos(n, 0, Math.sin(t * 2.2 - i * 0.7) * 0.025 * k, 0);
    });
    // crabs fidget their claws
    this.rot('clawL', 0, Math.sin(t * 1.8) * 0.12 * k, Math.sin(t * 3.1) * 0.05);
    this.rot('clawR', 0, -Math.sin(t * 1.8 + 1) * 0.12 * k, -Math.sin(t * 3.1 + 1) * 0.05);
    // a heavy leg now and then
    void dt;
  }

  // little things critters do when nobody is watching
  quirks(dt, t) {
    const q = this.quirk;
    const A = this.A;
    if (!q.name) {
      q.t -= dt;
      if (q.t <= 0) {
        const pick = ['look', 'ears', 'stretch', 'hop', 'shake', 'look'][Math.floor(Math.random() * 6)];
        q.name = pick;
        q.u = 0;
        q.dur = { look: 1.6, ears: 0.6, stretch: 1.3, hop: 0.5, shake: 0.7 }[pick];
      }
      return;
    }
    q.u += dt / q.dur;
    const u = clamp(q.u);
    const bell = Math.sin(u * Math.PI);
    switch (q.name) {
      case 'look':
        this.rot('head', 0, Math.sin(u * TAU) * 0.65, 0);
        A.yaw += Math.sin(u * TAU) * 0.2;
        break;
      case 'ears':
        this.rot('earL', 0, 0, Math.sin(u * 30) * 0.3 * bell);
        this.rot('earR', 0, 0, -Math.sin(u * 30 + 1) * 0.3 * bell);
        this.rot('antL', Math.sin(u * 28) * 0.3 * bell, 0, 0);
        this.rot('antR', Math.sin(u * 28 + 1) * 0.3 * bell, 0, 0);
        break;
      case 'stretch':
        A.sy *= 1 + 0.1 * bell;
        A.pitch -= 0.12 * bell;
        this.rot('head', -0.35 * bell, 0, 0);
        this.rot('wingL', 0, 0, 0.6 * bell);
        this.rot('wingR', 0, 0, -0.6 * bell);
        this.rot('armL', -0.9 * bell, 0, 0);
        this.rot('armR', -0.9 * bell, 0, 0);
        break;
      case 'hop':
        A.y += bell * 0.28;
        A.sy *= 1 + 0.1 * bell;
        if (q.u > 0.95 && !q.landed) {
          q.landed = true;
          this.kick(1.5);
        }
        break;
      case 'shake':
        A.yaw += Math.sin(u * 40) * 0.35 * bell;
        this.rot('earL', 0, 0, Math.sin(u * 36) * 0.4 * bell);
        this.rot('earR', 0, 0, Math.sin(u * 36 + 2) * 0.4 * bell);
        this.rot('tail', 0, Math.sin(u * 36) * 0.5 * bell, 0);
        break;
      default:
    }
    if (q.u >= 1) {
      q.name = '';
      q.landed = false;
      q.t = 3 + Math.random() * 6;
    }
  }

  gait(dt, t, m) {
    const P = this.P;
    const A = this.A;
    const speedMul = 0.42 / this.moveSecs;
    const rate = (P.rate ?? 9) * speedMul * (P.stride ?? 1);
    this.ph += dt * rate;
    const ph = this.ph;
    const u = clamp(this.moveT / this.moveSecs);
    switch (P.gait) {
      case 'hop': {
        const h = Math.sin(Math.PI * u);
        const crouch = 1 - smooth(0, 0.16, u);
        const land = smooth(0.8, 0.96, u) * (1 - smooth(0.96, 1, u));
        A.y += h * (P.hopH ?? 0.42) * m;
        A.sy *= 1 - 0.2 * crouch + 0.18 * h - 0.14 * land;
        A.sx *= 1 + 0.1 * crouch - 0.08 * h + 0.1 * land;
        A.sz *= 1 + 0.1 * crouch - 0.08 * h + 0.1 * land;
        A.pitch += (0.12 - 0.3 * h) * m;
        for (const n of this.legs) this.rot(n, -h * 0.9, 0, 0);
        this.rot('earL', 0.5 * h, 0, 0);
        this.rot('earR', 0.5 * h, 0, 0);
        this.rot('tail', -0.3 * h, 0, 0);
        this.rot('armL', 0.7 * h, 0, 0);
        this.rot('armR', 0.7 * h, 0, 0);
        this.rot('wingL', 0, 0, -0.4 * h);
        this.rot('wingR', 0, 0, 0.4 * h);
        if (this._lastU < 0.9 && u >= 0.9) this.step();
        break;
      }
      case 'waddle': {
        const s = Math.sin(ph);
        A.roll += s * 0.17 * m;
        A.y += Math.abs(s) * 0.05 * m;
        A.x += s * 0.015 * m;
        this.rot('legL', s * 0.55 * m, 0, 0);
        this.rot('legR', -s * 0.55 * m, 0, 0);
        this.rot('armL', -s * 0.5 * m, 0, 0.25 * m);
        this.rot('armR', s * 0.5 * m, 0, -0.25 * m);
        this.rot('wingL', 0, 0, (0.35 + s * 0.2) * m);
        this.rot('wingR', 0, 0, -(0.35 - s * 0.2) * m);
        this.rot('head', 0, 0, -s * 0.08 * m);
        this.rot('tail', 0, s * 0.4 * m, 0);
        break;
      }
      case 'fly': {
        A.pitch += 0.28 * m;
        A.y += 0.08 * m;
        this.rot('wingL', 0, 0, Math.sin(t * (P.flapRate ?? 18) * 1.25) * (P.flapAmp ?? 0.7) * 0.4 * m);
        this.rot('wingR', 0, 0, -Math.sin(t * (P.flapRate ?? 18) * 1.25) * (P.flapAmp ?? 0.7) * 0.4 * m);
        for (const n of this.legs) this.rot(n, -0.7 * m, 0, 0);
        this.rot('tail', -0.2 * m, 0, 0);
        break;
      }
      case 'slither': {
        this.segs.forEach((n, i) => {
          this.pos(n, Math.sin(ph * 0.9 - i * 0.9) * 0.05 * m, Math.max(0, Math.sin(ph * 1.2 - i * 0.9)) * 0.16 * m, 0);
          this.scl(n, 1, 1 + Math.max(0, Math.sin(ph * 1.2 - i * 0.9)) * 0.15 * m, 1);
        });
        A.pitch += 0.05 * m;
        for (const n of this.legs) this.rot(n, Math.sin(ph * 2 + (n.endsWith('L') ? 0 : Math.PI)) * 0.5 * m, 0, 0);
        this.rot('antL', 0.2, 0, 0);
        this.rot('antR', 0.2, 0, 0);
        break;
      }
      case 'scuttle': {
        for (const n of this.legs) {
          const phase = this.legPhase(n);
          this.rot(n, 0, 0, Math.sin(ph * 2 + phase) * 0.5 * m);
          this.pos(n, 0, Math.max(0, Math.sin(ph * 2 + phase + 1.5)) * 0.05 * m, 0);
        }
        A.x += Math.sin(ph * 4) * 0.015 * m;
        A.roll += Math.sin(ph * 2) * 0.06 * m;
        this.rot('clawL', 0, 0, 0.4 * m);
        this.rot('clawR', 0, 0, -0.4 * m);
        break;
      }
      case 'stomp': {
        const s = Math.sin(ph * 0.8);
        for (const n of this.legs) this.rot(n, Math.sin(ph * 0.8 + this.legPhase(n)) * 0.5 * m, 0, 0);
        A.y += Math.abs(Math.sin(ph * 0.8)) * 0.06 * m;
        A.roll += s * 0.07 * m;
        A.pitch += Math.sin(ph * 1.6) * 0.03 * m;
        this.rot('trunk', Math.sin(ph * 1.6) * 0.18 * m, 0, 0);
        this.rot('head', Math.sin(ph * 1.6) * 0.06 * m, 0, 0);
        const c = Math.sign(Math.sin(ph * 0.8 * 2 + 0.2));
        if (c !== this._stepSign) {
          if (this._stepSign != null && c < 0) this.step(true);
          this._stepSign = c;
        }
        break;
      }
      case 'float':
      case 'swim': {
        A.pitch += 0.22 * m;
        A.y += Math.sin(t * 6) * 0.04 * m;
        this.rot('finTail', 0, Math.sin(ph * 1.4) * 0.5 * m, 0);
        this.rot('finL', 0, 0, Math.sin(ph) * 0.4 * m);
        this.rot('finR', 0, 0, -Math.sin(ph) * 0.4 * m);
        this.rot('tail', 0, Math.sin(ph) * 0.5 * m, 0);
        break;
      }
      default: {
        // a trot: opposite corners together
        const s = Math.sin(ph) * 0.75 * m;
        for (const n of this.legs) this.rot(n, s * (this.legPhase(n) ? -1 : 1), 0, 0);
        this.rot('legL', s, 0, 0);
        this.rot('legR', -s, 0, 0);
        this.rot('armL', -s * 0.9, 0, 0);
        this.rot('armR', s * 0.9, 0, 0);
        A.y += Math.abs(Math.sin(ph)) * 0.055 * m;
        A.pitch += Math.sin(ph * 2) * 0.035 * m;
        this.rot('head', -Math.sin(ph * 2) * 0.07 * m, 0, 0);
        this.rot('tail', 0, Math.sin(ph) * 0.35 * m, 0);
        this.rot('earL', 0, 0, Math.sin(ph * 2) * 0.12 * m);
        this.rot('earR', 0, 0, -Math.sin(ph * 2) * 0.12 * m);
        A.roll += Math.sin(ph) * 0.03 * m;
      }
    }
    this._lastU = u;
  }

  legPhase(n) {
    // 0 or 1: which half of the stride this leg belongs to (diagonals together; tripods for six legs)
    const left = n.endsWith('L') ? 0 : 1;
    const row = n[3] === 'F' ? 0 : n[3] === 'M' ? 1 : this.hasMid ? 2 : 1;
    return (left + row) % 2;
  }

  step(heavy = false) {
    this.kick(heavy ? 1.2 : 1.8);
    if (this.onStep) this.onStep(this, heavy);
  }

  heldPose(t) {
    const A = this.A;
    A.pitch += Math.sin(t * 9) * 0.06;
    A.roll += Math.sin(t * 6) * 0.14;
    A.sy *= 1.08;
    A.sx *= 0.96;
    for (const n of this.legs) this.rot(n, Math.sin(t * 16 + this.legPhase(n) * Math.PI) * 0.8, 0, 0);
    this.rot('legL', Math.sin(t * 16) * 0.8, 0, 0);
    this.rot('legR', -Math.sin(t * 16) * 0.8, 0, 0);
    this.rot('armL', 0, 0, 0.9 + Math.sin(t * 14) * 0.2);
    this.rot('armR', 0, 0, -0.9 - Math.sin(t * 14) * 0.2);
    this.rot('wingL', 0, 0, Math.sin(t * 24) * 0.7);
    this.rot('wingR', 0, 0, -Math.sin(t * 24) * 0.7);
    this.rot('tail', 0, Math.sin(t * 10) * 0.4, 0);
    this.rot('earL', 0.3, 0, 0.2);
    this.rot('earR', 0.3, 0, -0.2);
  }

  // a victory dance: a different move for each species
  dance(t) {
    const A = this.A;
    const style = this.seed % 4;
    const b = Math.sin(t * 9);
    const beat = Math.abs(b);
    A.y += beat * 0.3;
    A.sy *= 1 + 0.09 * Math.cos(t * 18);
    A.sx *= 1 - 0.04 * Math.cos(t * 18);
    this.rot('tail', 0, Math.sin(t * 16) * 0.6, 0);
    this.rot('earL', 0, 0, 0.3 + Math.sin(t * 9) * 0.2);
    this.rot('earR', 0, 0, -0.3 - Math.sin(t * 9) * 0.2);
    this.rot('wingL', 0, 0, 0.5 + Math.sin(t * 20) * 0.5);
    this.rot('wingR', 0, 0, -0.5 - Math.sin(t * 20) * 0.5);
    this.rot('antL', Math.sin(t * 9) * 0.3, 0, 0);
    this.rot('antR', Math.sin(t * 9 + 1) * 0.3, 0, 0);
    this.rot('finTail', 0, Math.sin(t * 14) * 0.7, 0);
    switch (style) {
      case 0: // arms up and jump
        this.rot('armL', -2.6 + Math.sin(t * 9) * 0.3, 0, 0.3);
        this.rot('armR', -2.6 - Math.sin(t * 9) * 0.3, 0, -0.3);
        this.rot('legFL', -1.4 * (b > 0 ? 1 : 0), 0, 0);
        this.rot('legFR', -1.4 * (b < 0 ? 1 : 0), 0, 0);
        this.rot('clawL', 0, 0, 0.9 + Math.sin(t * 9) * 0.2);
        this.rot('clawR', 0, 0, -0.9 - Math.sin(t * 9) * 0.2);
        break;
      case 1: // spinning hops
        A.yaw += t * 5;
        this.rot('armL', 0, 0, 1.3);
        this.rot('armR', 0, 0, -1.3);
        this.rot('clawL', 0, 0, 0.9);
        this.rot('clawR', 0, 0, -0.9);
        break;
      case 2: // side to side wiggle
        A.roll += Math.sin(t * 9) * 0.3;
        A.x += Math.sin(t * 4.5) * 0.12;
        this.rot('armL', -1.2 * (b > 0 ? 1 : 0.2), 0, 0.5);
        this.rot('armR', -1.2 * (b < 0 ? 1 : 0.2), 0, -0.5);
        this.rot('clawL', 0, 0, 0.5 + b * 0.4);
        this.rot('clawR', 0, 0, -0.5 + b * 0.4);
        break;
      default: // head banging
        this.rot('head', Math.sin(t * 18) * 0.5, 0, 0);
        A.pitch += Math.sin(t * 18) * 0.12;
        this.rot('armL', -0.8, 0, 0.9);
        this.rot('armR', -0.8, 0, -0.9);
        this.rot('clawL', 0, 0, 0.7);
        this.rot('clawR', 0, 0, -0.7);
    }
  }

  slump(t) {
    const A = this.A;
    A.sy *= 0.9;
    A.pitch += 0.12;
    this.rot('head', 0.5 + Math.sin(t * 1.2) * 0.04, 0, 0);
    this.rot('earL', 0.3, 0, 0.9);
    this.rot('earR', 0.3, 0, -0.9);
    this.rot('tail', 0.5, 0, 0);
    this.rot('wingL', 0, 0, 0.5);
    this.rot('wingR', 0, 0, -0.5);
    this.rot('antL', 0.7, 0, 0);
    this.rot('antR', 0.7, 0, 0);
    this.rot('armL', 0.1, 0, 0.2);
    this.rot('armR', 0.1, 0, -0.2);
    this.rot('clawL', 0, 0, -0.4);
    this.rot('clawR', 0, 0, 0.4);
    this.rot('neck', 0.2, 0, 0);
  }

  dizzy(dt, t) {
    const A = this.A;
    this.stun = Math.max(0, this.stun - dt);
    A.roll += Math.sin(t * 8) * 0.14;
    A.yaw += Math.sin(t * 5) * 0.3;
    A.pitch += 0.1;
    this.rot('head', 0.25, Math.sin(t * 4) * 0.4, 0);
    this.rot('earL', 0.2, 0, 0.5);
    this.rot('earR', 0.2, 0, -0.5);
    this.rot('tail', 0.4, 0, 0);
  }

  popPose(dt) {
    const p = this.one.pop;
    p.t += dt;
    const u = clamp(p.t / p.dur);
    const A = this.A;
    const s = Math.max(0.001, easeOutBack(smooth(0, 0.8, u)));
    A.sx *= s;
    A.sy *= s;
    A.sz *= s;
    A.y += Math.sin(Math.PI * smooth(0, 0.7, u)) * 0.3;
    if (u >= 1) delete this.one.pop;
  }

  tauntPose(dt) {
    const p = this.one.taunt;
    p.t += dt;
    const u = clamp(p.t / p.dur);
    const A = this.A;
    const up = smooth(0, 0.35, u) * (1 - smooth(0.7, 1, u));
    const shake = Math.sin(u * 60) * up;
    A.pitch -= 0.4 * up;
    A.y += 0.14 * up;
    A.sy *= 1 + 0.1 * up;
    A.yaw += shake * 0.12;
    this.rot('head', -0.5 * up + shake * 0.05, 0, 0);
    this.rot('jaw', 0.7 * up, 0, 0);
    this.rot('armL', -2 * up, 0, 0.4 * up);
    this.rot('armR', -2 * up, 0, -0.4 * up);
    this.rot('wingL', 0, 0, 0.9 * up);
    this.rot('wingR', 0, 0, -0.9 * up);
    this.rot('legFL', -1.1 * up, 0, 0);
    this.rot('legFR', -1.1 * up, 0, 0);
    this.rot('clawL', 0, 0, 0.8 * up);
    this.rot('clawR', 0, 0, -0.8 * up);
    this.rot('tail', 0.3 * up, shake * 0.4, 0);
    this.glowAmt = Math.max(this.glowAmt, up * 0.5);
    if (u >= 1) {
      delete this.one.taunt;
      this.glowAmt = 0;
    }
  }

  attackPose(dt) {
    const a = this.one.attack;
    a.t += dt;
    const u = clamp(a.t / a.dur);
    const A = this.A;
    const F = TIMING.attack.fire;
    const wind = smooth(0, F, u) * (1 - smooth(F, F + 0.07, u));
    const strike = smooth(F - 0.04, F + 0.08, u) * (1 - smooth(F + 0.12, 1, u));
    if (!a.fired && u >= F) {
      a.fired = true;
      if (this.onFire) this.onFire('attack', a);
      if (a.style === 'slam' && this.onImpact) this.onImpact('slam');
    }
    switch (a.style) {
      case 'swipe': {
        A.z -= 0.1 * wind;
        A.pitch += 0.28 * strike - 0.2 * wind;
        this.rot('armL', -1.9 * wind + 2.5 * strike, 0, 0.3 * wind);
        this.rot('armR', -1.9 * wind + 1.4 * strike, 0, -0.3 * wind);
        this.rot('legFL', -1.4 * wind + 2.0 * strike, 0, 0);
        this.rot('legFR', -1.0 * wind + 1.1 * strike, 0, 0);
        this.rot('clawL', 0, -0.7 * strike, 0.5 * wind);
        this.rot('clawR', 0, 0.7 * strike, -0.5 * wind);
        this.rot('head', -0.2 * wind + 0.3 * strike, 0, 0);
        A.z += 0.32 * strike;
        A.yaw += 0.3 * strike - 0.2 * wind;
        break;
      }
      case 'slam': {
        A.y += 0.42 * wind - 0.02 * strike;
        A.pitch -= 0.4 * wind;
        A.pitch += 0.4 * strike;
        A.sy *= 1 + 0.14 * wind - 0.2 * strike;
        A.sx *= 1 - 0.06 * wind + 0.1 * strike;
        A.z += 0.25 * strike;
        this.rot('armL', -2.6 * wind + 2.8 * strike, 0, 0);
        this.rot('armR', -2.6 * wind + 2.8 * strike, 0, 0);
        this.rot('legFL', -1.6 * wind + 2.2 * strike, 0, 0);
        this.rot('legFR', -1.6 * wind + 2.2 * strike, 0, 0);
        this.rot('clawL', 0, 0, 0.8 * wind - 0.7 * strike);
        this.rot('clawR', 0, 0, -0.8 * wind + 0.7 * strike);
        this.rot('head', -0.4 * wind + 0.6 * strike, 0, 0);
        this.rot('trunk', -0.9 * wind + 1.6 * strike, 0, 0);
        break;
      }
      case 'spit': {
        A.pitch -= 0.3 * wind;
        A.z -= 0.14 * wind;
        A.sy *= 1 + 0.08 * wind;
        A.pitch += 0.4 * strike;
        A.z += 0.12 * strike;
        this.rot('head', -0.55 * wind + 0.4 * strike, 0, 0);
        this.pos('head', 0, 0, 0.12 * strike);
        this.rot('jaw', 0.9 * (wind + strike * 0.5), 0, 0);
        this.rot('wingL', 0, 0, 0.7 * wind);
        this.rot('wingR', 0, 0, -0.7 * wind);
        this.rot('armL', -1.0 * wind + 1.2 * strike, 0, 0.2);
        this.rot('armR', -1.0 * wind + 1.2 * strike, 0, -0.2);
        this.rot('trunk', -0.7 * wind + 1.0 * strike, 0, 0);
        this.rot('tail', 0.4 * wind, 0, 0);
        this.rot('clawL', 0, 0, 0.5 * wind);
        this.rot('clawR', 0, 0, -0.5 * wind);
        this.rot('antL', -0.5 * wind + 0.7 * strike, 0, 0);
        this.rot('antR', -0.5 * wind + 0.7 * strike, 0, 0);
        break;
      }
      case 'sting': {
        A.pitch -= 0.5 * wind;
        A.y += 0.22 * wind;
        A.z -= 0.15 * wind;
        A.pitch += 1.1 * strike;
        A.z += 0.7 * strike;
        A.y -= 0.18 * strike;
        this.rot('wingL', 0, 0, Math.sin(this.t * 40) * 0.5 * (wind + strike));
        this.rot('wingR', 0, 0, -Math.sin(this.t * 40) * 0.5 * (wind + strike));
        this.rot('tail', -0.8 * strike, 0, 0);
        this.rot('antL', 0.5 * strike, 0, 0);
        this.rot('antR', 0.5 * strike, 0, 0);
        break;
      }
      case 'peck': {
        A.pitch -= 0.2 * wind;
        A.pitch += 0.35 * strike;
        A.z += 0.25 * strike - 0.08 * wind;
        this.rot('head', -0.35 * wind + 1.1 * strike, 0, 0);
        this.pos('head', 0, -0.04 * strike, 0.16 * strike);
        this.rot('neck', 0.4 * strike, 0, 0);
        this.rot('jaw', 0.6 * wind, 0, 0);
        this.rot('wingL', 0, 0, 0.8 * wind);
        this.rot('wingR', 0, 0, -0.8 * wind);
        this.rot('armL', -0.5 * wind, 0, 0.4 * wind);
        this.rot('armR', -0.5 * wind, 0, -0.4 * wind);
        break;
      }
      case 'ram': {
        A.z -= 0.3 * wind;
        A.sy *= 1 - 0.1 * wind;
        A.sz *= 1 + 0.06 * wind;
        A.pitch -= 0.12 * wind;
        A.z += 0.85 * strike;
        A.pitch += 0.2 * strike;
        A.sy *= 1 + 0.05 * strike;
        this.rot('head', 0.5 * wind + 0.5 * strike, 0, 0);
        this.rot('trunk', -0.5 * wind + 0.5 * strike, 0, 0);
        for (const n of this.legs) this.rot(n, -0.5 * strike, 0, 0);
        this.rot('legL', 0.6 * strike, 0, 0);
        this.rot('legR', 0.6 * strike, 0, 0);
        break;
      }
      default: {
        // lunge: rear back, then snap forward and bite
        A.z -= 0.2 * wind;
        A.pitch -= 0.25 * wind;
        A.sy *= 1 - 0.1 * wind;
        A.z += 0.55 * strike;
        A.pitch += 0.32 * strike;
        A.sy *= 1 + 0.07 * strike;
        this.rot('head', -0.5 * wind + 0.6 * strike, 0, 0);
        this.rot('jaw', 1.0 * strike + 0.3 * wind, 0, 0);
        this.rot('legFL', -0.7 * strike, 0, 0);
        this.rot('legFR', -0.7 * strike, 0, 0);
        this.rot('armL', -1.0 * wind + 1.6 * strike, 0, 0.2);
        this.rot('armR', -1.0 * wind + 1.6 * strike, 0, -0.2);
        this.rot('tail', 0.3 * strike, 0, 0);
        this.rot('trunk', -0.6 * wind + 0.8 * strike, 0, 0);
        this.rot('clawL', 0, 0, 0.6 * wind - 0.4 * strike);
        this.rot('clawR', 0, 0, -0.6 * wind + 0.4 * strike);
      }
    }
    // the two moments the sprite needs: on the strike, kick the squash spring
    if (!a.kicked && u >= F + 0.04) {
      a.kicked = true;
      this.kick(-1.8);
    }
    if (u >= 1) delete this.one.attack;
  }

  castPose(dt) {
    const c = this.one.cast;
    c.t += dt;
    const u = clamp(c.t / c.dur);
    const A = this.A;
    const gather = smooth(0, 0.28, u) * (1 - smooth(0.28, 0.4, u));
    const rise = smooth(0.28, 0.52, u) * (1 - smooth(0.7, 0.9, u));
    const land = smooth(0.88, 0.94, u) * (1 - smooth(0.94, 1, u));
    const spin = easeIO(smooth(0.3, 0.8, u));
    A.sy *= 1 - 0.22 * gather + 0.16 * rise - 0.22 * land;
    A.sx *= 1 + 0.14 * gather - 0.07 * rise + 0.14 * land;
    A.sz *= 1 + 0.14 * gather - 0.07 * rise + 0.14 * land;
    A.y += rise * 0.8;
    A.yaw += spin * TAU * (this.P.castSpin ?? 1);
    this.rot('armL', -2.5 * rise - 0.8 * gather, 0, 0.3 * rise);
    this.rot('armR', -2.5 * rise - 0.8 * gather, 0, -0.3 * rise);
    this.rot('wingL', 0, 0, 1.0 * rise + 0.3 * gather);
    this.rot('wingR', 0, 0, -1.0 * rise - 0.3 * gather);
    this.rot('head', -0.55 * rise + 0.3 * gather, 0, 0);
    this.rot('jaw', 0.8 * rise, 0, 0);
    this.rot('tail', 0.6 * rise, 0, 0);
    this.rot('earL', 0, 0, 0.5 * rise);
    this.rot('earR', 0, 0, -0.5 * rise);
    this.rot('clawL', 0, 0, 0.9 * rise);
    this.rot('clawR', 0, 0, -0.9 * rise);
    this.rot('trunk', -1.0 * rise, 0, 0);
    this.rot('crest', -0.3 * rise, 0, 0);
    for (const n of this.legs) this.rot(n, -0.9 * rise, 0, 0);
    this.rot('legL', -0.6 * rise, 0, 0);
    this.rot('legR', -0.6 * rise, 0, 0);
    this.glowAmt = Math.max(gather, rise, 0.0) * 1.0;
    if (!c.fired && u >= TIMING.cast.fire) {
      c.fired = true;
      if (this.onFire) this.onFire('cast', c);
    }
    if (!c.landed && u >= 0.92) {
      c.landed = true;
      this.kick(2.4);
      if (this.onImpact) this.onImpact('land');
    }
    if (u >= 1) {
      delete this.one.cast;
      this.glowAmt = 0;
    }
  }

  hitPose(dt) {
    const h = this.one.hit;
    h.t += dt;
    const u = clamp(h.t / h.dur);
    const A = this.A;
    const k = 1 - u;
    const push = Math.sin(Math.min(1, u * 2) * Math.PI) * 0.5 + 0.0;
    A.x += h.dx * 0.16 * push;
    A.z += h.dz * 0.16 * push;
    A.roll += Math.sin(u * TAU * 2) * 0.16 * k * (h.dx >= 0 ? 1 : -1);
    A.pitch += -0.2 * k * (h.dz < 0 ? -1 : 1) * 0.5;
    this.rot('head', 0.3 * k, 0, 0);
    this.rot('earL', 0.4 * k, 0, 0.5 * k);
    this.rot('earR', 0.4 * k, 0, -0.5 * k);
    this.rot('tail', 0.6 * k, 0, 0);
    this.rot('jaw', 0.5 * k, 0, 0);
    if (u >= 1) delete this.one.hit;
  }

  // the skin materials, the baked meshes and the skeleton belong to this critter alone (the shared geometry does not)
  dispose() {
    for (const m of this.skins || []) m.dispose();
    for (const s of this.rig?.skinned || []) s.geometry.dispose();
    this.rig?.skeleton?.dispose();
    this.stars?.children[0]?.geometry.dispose();
  }
}

export { DESIGNS };
