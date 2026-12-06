// Star Critters: sound, made on the fly (no files): coin clinks, pops, boings, little fanfares, and a gentle
// marimba tune that loops while you shop.
let ac = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let muted = false;
try {
  muted = localStorage.getItem('critters.muted') === '1';
} catch {
  /* fine */
}
const last = {};

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  try {
    localStorage.setItem('critters.muted', m ? '1' : '0');
  } catch {
    /* fine */
  }
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.05);
}

export function unlock() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ac.destination);
    sfxBus = ac.createGain();
    sfxBus.gain.value = 0.8;
    sfxBus.connect(master);
    musicBus = ac.createGain();
    musicBus.gain.value = 0.22;
    musicBus.connect(master);
  }
  if (ac.state === 'suspended') ac.resume();
}

function tone(f0, f1, dur, type = 'sine', v = 0.2, delay = 0, bus = sfxBus) {
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, v = 0.2, lp = 1500, delay = 0, type = 'lowpass', q = 0.7, sweepTo = null) {
  const b = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * dur)), ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = type;
  f.Q.value = q;
  const t0 = ac.currentTime + delay;
  f.frequency.setValueAtTime(lp, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  g.gain.value = v;
  s.buffer = b;
  s.connect(f).connect(g).connect(sfxBus);
  s.start(t0);
}

const SFX = {
  click: () => tone(900, 700, 0.05, 'triangle', 0.12),
  coin: () => {
    tone(1318, 1318, 0.06, 'square', 0.05);
    tone(1975, 1975, 0.16, 'square', 0.05, 0.06);
  },
  buy: () => [660, 880, 1320].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.14, i * 0.05)),
  sell: () => [1320, 880].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.12, i * 0.06)),
  reroll: () => {
    noise(0.18, 0.12, 3000);
    tone(400, 1200, 0.18, 'sine', 0.1);
  },
  place: () => tone(300, 180, 0.09, 'sine', 0.22),
  lift: () => tone(240, 420, 0.08, 'sine', 0.15),
  evolve: () => [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, f * 1.01, 0.4, 'sine', 0.12, i * 0.07)),
  levelup: () => [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.16, i * 0.08)),
  bite: () => {
    tone(320, 120, 0.08, 'square', 0.06);
    noise(0.05, 0.08, 2000);
  },
  pew: () => tone(1400, 500, 0.08, 'triangle', 0.05),
  cast: () => {
    tone(500, 1600, 0.3, 'sine', 0.14);
    tone(750, 2400, 0.3, 'triangle', 0.06, 0.05);
  },
  boom: () => {
    noise(0.4, 0.3, 800);
    tone(140, 40, 0.35, 'triangle', 0.25);
  },
  heal: () => [880, 1108, 1318].forEach((f, i) => tone(f, f, 0.25, 'sine', 0.08, i * 0.05)),
  pop: () => tone(600, 1500, 0.1, 'sine', 0.18),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, i === 3 ? 0.6 : 0.16, 'triangle', 0.16, i * 0.12)),
  lose: () => [440, 415, 392, 330].forEach((f, i) => tone(f, f * 0.98, 0.3, 'triangle', 0.13, i * 0.18)),
  tick: () => tone(1200, 1200, 0.04, 'square', 0.05),
  go: () => [523, 784, 1046].forEach((f) => tone(f, f, 0.45, 'triangle', 0.12)),
  treat: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, 0.3, 'sine', 0.12, i * 0.06)),
  nope: () => tone(200, 150, 0.18, 'square', 0.08),
  shield: () => {
    tone(600, 1500, 0.3, 'sine', 0.1);
    tone(900, 2200, 0.3, 'triangle', 0.05, 0.05);
  },
  // when an element hits
  hit_blaze: () => {
    noise(0.25, 0.14, 2500, 0, 'highpass', 0.7);
    tone(180, 70, 0.18, 'triangle', 0.14);
  },
  hit_sprout: () => {
    noise(0.22, 0.14, 2200, 0, 'bandpass', 1.4, 4200);
    tone(500, 800, 0.08, 'sine', 0.06);
  },
  hit_rock: () => {
    tone(150, 50, 0.22, 'triangle', 0.24);
    noise(0.2, 0.2, 700);
  },
  hit_zap: () => {
    tone(1400, 200, 0.12, 'sawtooth', 0.08);
    tone(2200, 500, 0.1, 'square', 0.05, 0.02);
    noise(0.1, 0.1, 5000, 0, 'highpass');
  },
  hit_splash: () => {
    noise(0.28, 0.16, 900, 0, 'bandpass', 1.2, 3200);
    tone(700, 300, 0.1, 'sine', 0.08);
  },
  // when an element is shot
  shot_blaze: () => noise(0.3, 0.1, 400, 0, 'bandpass', 1.5, 2400),
  shot_sprout: () => noise(0.18, 0.08, 3000, 0, 'bandpass', 1.5, 6000),
  shot_rock: () => noise(0.25, 0.1, 300, 0, 'bandpass', 1.2, 900),
  shot_zap: () => {
    tone(2400, 500, 0.14, 'sawtooth', 0.06);
    tone(1500, 300, 0.1, 'square', 0.04, 0.03);
  },
  shot_splash: () => {
    tone(400, 900, 0.12, 'sine', 0.1);
    noise(0.12, 0.06, 2000, 0, 'bandpass', 1, 4000);
  },
};
const GAP2 = { hit_blaze: 0.05, hit_sprout: 0.05, hit_rock: 0.05, hit_zap: 0.05, hit_splash: 0.05, shot_blaze: 0.06, shot_sprout: 0.06, shot_rock: 0.06, shot_zap: 0.06, shot_splash: 0.06 };
const GAP = { bite: 0.05, pew: 0.05, pop: 0.04, ...GAP2 };

export function sfx(name) {
  if (!ac || muted) return;
  const now = ac.currentTime;
  if (now - (last[name] || 0) < (GAP[name] || 0.02)) return;
  last[name] = now;
  SFX[name]?.();
}

// a soft marimba loop for the shop (pentatonic, made up as it goes)
let musicT = null;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export function music(on) {
  if (!ac) return;
  if (!on) {
    clearInterval(musicT);
    musicT = null;
    return;
  }
  if (musicT) return;
  let step = 0;
  const chords = [0, 5, 9, 7];
  musicT = setInterval(() => {
    if (muted) return;
    const root = 261.6 * Math.pow(2, chords[Math.floor(step / 8) % 4] / 12);
    if (step % 2 === 0) tone(root / 2, root / 2, 0.35, 'sine', 0.35, 0, musicBus);
    if (Math.random() < 0.7) {
      const n = SCALE[Math.floor(Math.random() * SCALE.length)];
      tone(root * Math.pow(2, n / 12), root * Math.pow(2, n / 12), 0.25, 'triangle', 0.25, 0, musicBus);
    }
    step++;
  }, 230);
}

// ---------------------------------------------------------------------------
// Critter voices: every critter has a cry of its own (a made-up one, from a few blips and slides)
// ---------------------------------------------------------------------------
const VOICES = {
  chick: ['peep', 1.7], bunny: ['squeak', 1.4], fish: ['bubble', 1.2], bee: ['buzz', 1.0], crab: ['click', 1.0], caterpillar: ['squeak', 1.1],
  dog: ['bark', 1.0], cat: ['meow', 1.1], pig: ['oink', 0.9], penguin: ['honk', 1.2], parrot: ['squawk', 1.3], beaver: ['chatter', 0.8],
  fox: ['yip', 1.2], deer: ['bleat', 1.0], monkey: ['chatter', 1.3], hog: ['grunt', 0.7], koala: ['grunt', 0.85],
  tiger: ['growl', 0.75], panda: ['bleat', 0.8], polar: ['growl', 0.55], giraffe: ['hum', 0.9],
  lion: ['roar', 0.6], elephant: ['trumpet', 0.6], cow: ['moo', 0.7],
};
const MOODS = {
  hello: { pitch: 1.1, vol: 0.5, chance: 0.5 },
  attack: { pitch: 1.0, vol: 0.45, chance: 0.22 },
  cast: { pitch: 1.2, vol: 0.8, chance: 0.9 },
  taunt: { pitch: 0.92, vol: 0.9, chance: 1 },
  faint: { pitch: 0.7, vol: 0.7, chance: 0.8 },
  win: { pitch: 1.3, vol: 0.7, chance: 0.5 },
};
let lastCry = 0;
const CRY = {
  peep: (f, v) => {
    tone(f * 900, f * 1400, 0.07, 'sine', 0.14 * v);
    tone(f * 1100, f * 1700, 0.08, 'sine', 0.14 * v, 0.1);
  },
  squeak: (f, v) => tone(f * 700, f * 1300, 0.13, 'triangle', 0.15 * v),
  bubble: (f, v) => [0, 0.07, 0.14].forEach((d, i) => tone(f * (500 + i * 220), f * (700 + i * 260), 0.07, 'sine', 0.13 * v, d)),
  buzz: (f, v) => {
    tone(f * 190, f * 170, 0.3, 'sawtooth', 0.06 * v);
    tone(f * 200, f * 175, 0.3, 'square', 0.03 * v, 0.01);
  },
  click: (f, v) => [0, 0.08].forEach((d) => tone(f * 2200, f * 1100, 0.04, 'square', 0.08 * v, d)),
  bark: (f, v) => {
    noise(0.07, 0.12 * v, 1800);
    tone(f * 360, f * 200, 0.13, 'sawtooth', 0.14 * v);
  },
  meow: (f, v) => {
    tone(f * 520, f * 900, 0.16, 'triangle', 0.15 * v);
    tone(f * 900, f * 540, 0.26, 'triangle', 0.15 * v, 0.15);
  },
  oink: (f, v) => {
    tone(f * 240, f * 170, 0.1, 'sawtooth', 0.12 * v);
    tone(f * 200, f * 140, 0.12, 'sawtooth', 0.12 * v, 0.11);
    noise(0.1, 0.05 * v, 900, 0.02);
  },
  honk: (f, v) => [0, 0.2].forEach((d) => tone(f * 430, f * 380, 0.16, 'square', 0.07 * v, d)),
  squawk: (f, v) => {
    tone(f * 900, f * 1500, 0.09, 'sawtooth', 0.09 * v);
    tone(f * 1500, f * 700, 0.2, 'sawtooth', 0.09 * v, 0.09);
  },
  yip: (f, v) => [0, 0.11].forEach((d, i) => tone(f * (700 + i * 150), f * (1100 + i * 150), 0.09, 'triangle', 0.14 * v, d)),
  bleat: (f, v) => {
    tone(f * 400, f * 300, 0.4, 'sawtooth', 0.08 * v);
    tone(f * 410, f * 305, 0.4, 'square', 0.04 * v, 0.02);
  },
  chatter: (f, v) => [0, 0.06, 0.12, 0.18].forEach((d, i) => tone(f * (900 + (i % 2) * 400), f * (1200 + (i % 2) * 300), 0.05, 'square', 0.07 * v, d)),
  grunt: (f, v) => {
    tone(f * 140, f * 90, 0.22, 'sawtooth', 0.13 * v);
    noise(0.15, 0.06 * v, 500);
  },
  growl: (f, v) => {
    tone(f * 120, f * 80, 0.5, 'sawtooth', 0.12 * v);
    tone(f * 128, f * 84, 0.5, 'square', 0.05 * v, 0.02);
    noise(0.45, 0.08 * v, 400);
  },
  hum: (f, v) => {
    tone(f * 320, f * 270, 0.45, 'sine', 0.14 * v);
    tone(f * 640, f * 540, 0.45, 'sine', 0.04 * v);
  },
  roar: (f, v) => {
    tone(f * 170, f * 60, 0.75, 'sawtooth', 0.15 * v);
    tone(f * 250, f * 90, 0.7, 'square', 0.06 * v, 0.03);
    noise(0.7, 0.14 * v, 900, 0, 'lowpass', 0.7, 300);
  },
  trumpet: (f, v) => {
    tone(f * 360, f * 540, 0.16, 'square', 0.09 * v);
    tone(f * 540, f * 400, 0.42, 'sawtooth', 0.1 * v, 0.15);
  },
  moo: (f, v) => {
    tone(f * 210, f * 160, 0.7, 'sawtooth', 0.11 * v);
    tone(f * 216, f * 166, 0.7, 'sine', 0.08 * v, 0.02);
  },
};
export function cry(critter, mood = 'hello') {
  if (!ac || muted || !critter) return;
  const m = MOODS[mood] || MOODS.hello;
  if (Math.random() > m.chance) return;
  const now = ac.currentTime;
  if (now - lastCry < 0.09) return;
  lastCry = now;
  const [kind, pitch] = VOICES[critter.id] || ['squeak', 1];
  // evolved forms are bigger, so deeper
  const deeper = 1 - ((critter.stageHint || 1) - 1) * 0.08;
  CRY[kind]?.(pitch * m.pitch * deeper, m.vol);
}
