// The Emojii Game 2. Sound: the original game's two tunes and its laugh (files), and synth blips made on the
// fly for everything else, in the same spirit as the original's pops, booms and chimes.
import { createScore } from './score.js';

let ac = null;
let band = null; // the adaptive soundtrack during a match (score.js)
let wantScore = null;
let master = null;
let sfxBus = null;
let musicBus = null;
const buffers = {};
let current = null; // { key, src, gain }
let want = null; // the tune we would like to be playing (it may still be downloading)
const last = {}; // name -> time last played (so 40 kills in a frame are not 40 pops)

const vol = { muted: false, music: 0.5, sfx: 0.8 };
try {
  vol.muted = localStorage.getItem('emoji.muted') === '1';
} catch {
  /* fine */
}

export const isMuted = () => vol.muted;

export function setMuted(m) {
  vol.muted = m;
  try {
    localStorage.setItem('emoji.muted', m ? '1' : '0');
  } catch {
    /* fine */
  }
  if (!ac) return;
  master.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.05);
}

export function unlock() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = vol.muted ? 0 : 0.8;
    master.connect(ac.destination);
    sfxBus = ac.createGain();
    sfxBus.gain.value = vol.sfx;
    sfxBus.connect(master);
    musicBus = ac.createGain();
    musicBus.gain.value = vol.music;
    musicBus.connect(master);
    band = createScore(ac, musicBus);
    if (wantScore) band.set(wantScore);
    for (const k of ['m1', 'm2', 'laugh']) load(k);
  }
  if (ac.state === 'suspended') ac.resume();
}

async function load(k) {
  try {
    const data = await fetch(`/assets/emoji/${k}.wav`).then((r) => r.arrayBuffer());
    buffers[k] = await ac.decodeAudioData(data);
    if (want && want.key === k) music(k, want.rate);
  } catch {
    /* no sound then */
  }
}

// The live soundtrack in a match: { style, round, roundIdx, urgent } (see score.js), or null to stop it.
export function score(p) {
  wantScore = p;
  if (p) music(null);
  if (band) band.set(p);
}
export const intensity = (v) => band && band.intensity(v);
export const danger = (on) => band && band.danger(on);
export const stinger = (kind) => band && !vol.muted && band.stinger(kind);

// play a looping tune from a file (the original game's music, on the menus), or keep the one already playing
export function music(key, rate = 1) {
  want = key ? { key, rate } : null;
  if (key) {
    wantScore = null;
    if (band) band.set(null);
  }
  if (!ac) return;
  if (current && current.key === key) {
    current.src.playbackRate.setTargetAtTime(rate, ac.currentTime, 0.3);
    return;
  }
  if (current) {
    const old = current;
    old.gain.gain.setTargetAtTime(0, ac.currentTime, 0.15);
    old.src.stop(ac.currentTime + 0.8);
    current = null;
  }
  if (!key || !buffers[key]) return;
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  src.buffer = buffers[key];
  src.loop = true;
  src.playbackRate.value = rate;
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(0.7, ac.currentTime, 0.2);
  src.connect(gain).connect(musicBus);
  src.start();
  current = { key, src, gain };
}

function tone(f0, f1, dur, type = 'sine', v = 0.25, delay = 0) {
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(sfxBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, v = 0.4, lp = 1200, delay = 0) {
  const b = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * dur)), ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = 'lowpass';
  f.frequency.value = lp;
  g.gain.value = v;
  s.buffer = b;
  s.connect(f).connect(g).connect(sfxBus);
  s.start(ac.currentTime + delay);
}

function playBuf(k, v = 0.9) {
  if (!buffers[k]) return false;
  const s = ac.createBufferSource();
  const g = ac.createGain();
  s.buffer = buffers[k];
  g.gain.value = v;
  s.connect(g).connect(sfxBus);
  s.start();
  return true;
}

const r = (a, b) => a + Math.random() * (b - a);
const SFX = {
  pew: () => tone(r(1300, 1500), 700, 0.05, 'square', 0.025),
  zap: () => {
    tone(r(1800, 2200), 300, 0.12, 'sawtooth', 0.05);
    noise(0.08, 0.08, 4000);
  },
  kill: () => {
    // in tune with the music when it is playing
    const f = band && band.note(5);
    if (f) tone(f, f * 1.5, 0.1, 'sine', 0.14);
    else tone(r(500, 700), 1400, 0.1, 'sine', 0.16);
  },
  pop: () => tone(r(500, 700), 1400, 0.12, 'sine', 0.3),
  hit: () => tone(r(200, 260), 120, 0.05, 'square', 0.05),
  gem: () => tone(r(1500, 1700), 2400, 0.06, 'sine', 0.07),
  coin: () => {
    tone(1318, 1318, 0.06, 'square', 0.06);
    tone(1975, 1975, 0.14, 'square', 0.06, 0.06);
  },
  boom: () => {
    noise(0.7, 0.6, 900);
    tone(120, 30, 0.5, 'triangle', 0.4);
  },
  hurt: () => {
    tone(420, 90, 0.3, 'sawtooth', 0.22);
    noise(0.25, 0.3, 1500);
  },
  shield: () => tone(1200, 300, 0.3, 'triangle', 0.25),
  ko: () => {
    tone(900, 1500, 0.25, 'sawtooth', 0.12);
    tone(1500, 200, 0.8, 'sawtooth', 0.12, 0.25);
  },
  level: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.18, i * 0.09)),
  levelup: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f * 1.01, 0.25, 'sine', 0.14, i * 0.06)),
  chime: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, f * 1.01, 1.2, 'sine', 0.12, i * 0.12)),
  pick: () => [659, 988, 1318].forEach((f, i) => tone(f, f, 0.15, 'triangle', 0.18, i * 0.05)),
  buy: () => {
    tone(1318, 1318, 0.07, 'square', 0.08);
    tone(1760, 1760, 0.07, 'square', 0.08, 0.07);
    tone(2637, 2637, 0.2, 'square', 0.08, 0.14);
  },
  dock: () => tone(300, 600, 0.08, 'triangle', 0.12),
  buzz: () => tone(140, 110, 0.35, 'square', 0.12),
  powerup: () => [523, 784, 1046, 1568].forEach((f, i) => tone(f, f, 0.1, 'square', 0.07, i * 0.05)),
  power: () => tone(300, 1800, 0.35, 'sine', 0.2),
  send: () => {
    tone(200, 1600, 0.25, 'sawtooth', 0.1);
    noise(0.3, 0.15, 3000);
  },
  incoming: () => [880, 660, 880, 660].forEach((f, i) => tone(f, f, 0.1, 'square', 0.09, i * 0.12)),
  warning: () => [0, 0.45, 0.9].forEach((d) => tone(440, 220, 0.38, 'sawtooth', 0.14, d)),
  roar: () => {
    tone(160, 60, 0.9, 'sawtooth', 0.25);
    noise(0.9, 0.3, 500);
  },
  bossfire: () => tone(r(500, 600), 200, 0.1, 'triangle', 0.06),
  bossdown: () => {
    noise(1.2, 0.6, 1200);
    tone(140, 30, 1, 'triangle', 0.4);
    [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, f * 1.01, 1, 'sine', 0.12, 0.6 + i * 0.1));
  },
  special: () => {
    tone(400, 1600, 0.3, 'sine', 0.25);
    tone(600, 2400, 0.3, 'triangle', 0.12, 0.08);
  },
  tick: () => tone(1200, 1200, 0.04, 'square', 0.06),
  go: () => [523, 784, 1046].forEach((f) => tone(f, f, 0.5, 'triangle', 0.15)),
  rumble: () => {
    tone(60, 30, 2.5, 'sawtooth', 0.18);
    noise(2.5, 0.25, 200);
  },
  laugh: () => {
    if (!playBuf('laugh', 1)) for (let i = 0; i < 5; i++) tone(220 - i * 10, 160 - i * 10, 0.12, 'sawtooth', 0.12, i * 0.16);
  },
  click: () => tone(900, 600, 0.05, 'triangle', 0.12),
  heal: () => [659, 880, 1175].forEach((f, i) => tone(f, f * 1.02, 0.18, 'sine', 0.12, i * 0.06)),
  // each weapon has its own voice
  twinkle: () => [r(1800, 2100), r(2400, 2700)].forEach((f, i) => tone(f, f * 1.2, 0.08, 'sine', 0.035, i * 0.03)),
  boing: () => tone(r(300, 340), 900, 0.16, 'sine', 0.08),
  crit: () => {
    tone(2200, 1200, 0.09, 'square', 0.07);
    noise(0.06, 0.12, 6000);
  },
  slash: () => {
    noise(0.18, 0.25, 7000);
    tone(1600, 300, 0.18, 'sawtooth', 0.06);
  },
};
const GAP = { twinkle: 0.12, boing: 0.12, crit: 0.06, pew: 0.07, zap: 0.08, kill: 0.04, hit: 0.05, gem: 0.03, coin: 0.05, bossfire: 0.12 };

export function sfx(name) {
  if (!ac || vol.muted) return;
  const fn = SFX[name];
  if (!fn) return;
  const now = ac.currentTime;
  if (now - (last[name] || 0) < (GAP[name] || 0.02)) return;
  last[name] = now;
  try {
    fn();
  } catch {
    /* fine */
  }
}
