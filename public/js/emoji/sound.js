// The Emojii Game 2. Sound: the original game's two tunes and its laugh (files), and synth blips made on the
// fly for everything else, in the same spirit as the original's pops, booms and chimes.
import { createScore, impulse } from './score.js';

let ac = null;
let band = null; // the adaptive soundtrack during a match (score.js)
let wantScore = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let verbSend = null; // a hall for the big sounds
let dest = null; // where the sound being made right now goes (panned left/right)
let musicTone = null; // a low-pass on the music: it goes muffled for a moment when you are hit
let noiseBuf = null; // one second of white noise, shared by every noisy sound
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
    // the end of the chain: a fast limiter, so forty kills and a boss exploding at once never clip or crackle
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -6;
    lim.knee.value = 4;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.18;
    master.connect(lim).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    sfxBus = ac.createGain();
    sfxBus.gain.value = vol.sfx;
    sfxBus.connect(master);
    musicBus = ac.createGain();
    musicBus.gain.value = vol.music;
    musicTone = ac.createBiquadFilter();
    musicTone.type = 'lowpass';
    musicTone.frequency.value = 20000;
    musicBus.connect(musicTone).connect(master);
    const verb = ac.createConvolver();
    verb.buffer = impulse(ac, 2);
    verbSend = ac.createGain();
    verbSend.gain.value = 0.35;
    verbSend.connect(verb).connect(sfxBus);
    dest = sfxBus;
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
  if (band) band.set(p && overlaid ? { ...p, ...overlaid } : p);
}
// A power-up's own music over the match's for a while (a Mega Burger, a Rainbow Rush): { style }, or null to bring
// the match's music back
let overlaid = null;
export function overlay(p) {
  overlaid = p ? { style: p.style, urgent: true } : null;
  if (!band || !wantScore) return;
  band.set(overlaid ? { ...wantScore, ...overlaid } : { ...wantScore, urgent: true });
}
export const intensity = (v) => band && band.intensity(v);
export const danger = (on) => band && band.danger(on);
export const stinger = (kind) => band && !vol.muted && band.stinger(kind);
export const duck = (amount) => band && band.duck(amount);
export const warp = (seconds) => band && band.warp(seconds);
// a hit: the music goes muffled for a moment (as if your ears are ringing) while the hit itself stays sharp
export function muffle(seconds = 0.4, to = 700) {
  if (!ac || !musicTone) return;
  const f = musicTone.frequency;
  const now = ac.currentTime;
  f.cancelScheduledValues(now);
  f.setValueAtTime(Math.max(100, f.value), now);
  f.exponentialRampToValueAtTime(to, now + 0.03);
  f.setTargetAtTime(20000, now + seconds, 0.18);
}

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
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + Math.min(0.004, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(dest || sfxBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const NOISE_CURVE = Float32Array.from({ length: 24 }, (_, i) => Math.pow(1 - i / 23, 2)); // (fast at first, then a tail)
function noise(dur, v = 0.4, lp = 1200, delay = 0, type = 'lowpass') {
  const t = ac.currentTime + delay;
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = type; // (lowpass, or highpass for a sharp crack)
  f.frequency.value = lp;
  g.gain.setValueCurveAtTime(NOISE_CURVE.map((x) => x * v), t, Math.max(0.01, dur));
  s.buffer = noiseBuf;
  s.loop = true;
  s.connect(f).connect(g).connect(dest || sfxBus);
  s.start(t, Math.random() * 0.9);
  s.stop(t + dur + 0.02);
}

// a gust of noise through a band-pass that sweeps (a whoosh, a howl of wind, a slide on snow)
function sweep(dur, v, f0, f1, q = 1.2, delay = 0) {
  const t = ac.currentTime + delay;
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + Math.min(0.25, dur * 0.3));
  g.gain.setValueAtTime(v, t + dur * 0.6);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  s.buffer = noiseBuf;
  s.loop = true;
  s.connect(f).connect(g).connect(dest || sfxBus);
  s.start(t, Math.random() * 0.9);
  s.stop(t + dur + 0.02);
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
  kill: (chain = 0) => {
    // in tune with the music, and climbing the scale as your streak grows (like an arcade combo)
    const f = band && (chain > 1 ? band.scaleNote(4 + Math.min(2, Math.floor(chain / 15)), chain) : band.note(5));
    if (f) tone(f, f * 1.5, 0.1, 'sine', 0.14);
    else tone(r(500, 700) * (1 + Math.min(chain, 30) * 0.03), 1400, 0.1, 'sine', 0.16);
    noise(0.025, 0.05, 7000, 0, 'highpass'); // (a crisp tick on top, so it pops)
  },
  pop: () => tone(r(500, 700), 1400, 0.12, 'sine', 0.3),
  hit: () => tone(r(200, 260), 120, 0.05, 'square', 0.05),
  gem: () => tone(r(1500, 1700), 2400, 0.06, 'sine', 0.07),
  coin: () => {
    // (a touch of pitch variation, so a shower of coins sounds like a shower and not a machine)
    const k = r(0.97, 1.03);
    tone(1318 * k, 1318 * k, 0.06, 'square', 0.06);
    tone(1975 * k, 1975 * k, 0.14, 'square', 0.06, 0.06);
  },
  boom: () => {
    // a crack, a body and a sub thump you feel
    noise(0.05, 0.4, 5000, 0, 'highpass');
    noise(0.7, 0.6, 900);
    tone(120, 30, 0.5, 'triangle', 0.4);
    tone(70, 34, 0.45, 'sine', 0.5);
  },
  hurt: () => {
    // a crunch, a dropping buzz and a low thud
    noise(0.06, 0.35, 3500, 0, 'highpass');
    tone(420, 90, 0.3, 'sawtooth', 0.22);
    noise(0.25, 0.3, 1500);
    tone(110, 50, 0.22, 'sine', 0.35);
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
  // the lucky boxes: the reel clicking round, a big win, a Jackpot, growing huge and shrinking back, a squash, and
  // a Thunderbolt (its warning hum, then the crack)
  reel: () => tone(r(1700, 1900), 1500, 0.03, 'square', 0.045),
  bigwin: () => {
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, f * 1.01, 0.22, 'square', 0.06, i * 0.05));
    [1046, 1318, 1568, 2093].forEach((f) => tone(f, f, 0.7, 'triangle', 0.07, 0.32));
  },
  jackpot: () => {
    for (let i = 0; i < 10; i++) tone(r(1300, 2000), 2400, 0.08, 'square', 0.04, i * 0.05);
    [784, 1046, 1318, 1568].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.1, 0.1 + i * 0.07));
  },
  grow: () => {
    tone(110, 440, 0.9, 'sawtooth', 0.12);
    tone(220, 880, 0.9, 'square', 0.05, 0.05);
    [262, 330, 392, 523].forEach((f, i) => tone(f, f, 0.2, 'square', 0.06, 0.2 + i * 0.12));
  },
  rush: () => {
    for (let i = 0; i < 12; i++) tone(523 * Math.pow(2, i / 6), 523 * Math.pow(2, i / 6) * 1.01, 0.12, 'square', 0.05, i * 0.035);
    noise(0.6, 0.1, 6000, 0.1);
  },
  shrink: () => tone(700, 160, 0.6, 'triangle', 0.16),
  stomp: () => {
    tone(150, 45, 0.22, 'sine', 0.38);
    noise(0.15, 0.25, 600);
  },
  boltwarn: () => {
    for (let i = 0; i < 6; i++) tone(i % 2 ? 1500 : 1100, i % 2 ? 1500 : 1100, 0.09, 'square', 0.05, i * 0.22);
  },
  thunder: () => {
    noise(0.12, 0.7, 9000);
    tone(2400, 200, 0.18, 'sawtooth', 0.12);
    noise(1.6, 0.5, 380, 0.08);
    tone(70, 30, 1.4, 'sine', 0.4, 0.08);
  },
  // loot boxes: a twinkle you can't miss when one comes by, a pop when you catch it, the strip clicking past, and a
  // bigger reveal for each rarity
  lootIn: () => {
    [1568, 2093, 2637, 3136, 2637, 3136].forEach((f, i) => tone(f, f * 1.01, 0.14, 'triangle', 0.09, i * 0.06));
    tone(1046, 2093, 0.3, 'sine', 0.06, 0.1);
  },
  lootGrab: () => {
    tone(300, 1200, 0.12, 'square', 0.1);
    noise(0.1, 0.25, 5000);
    [1318, 1760, 2637].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.08, 0.06 + i * 0.05));
  },
  lootTick: () => tone(r(2200, 2400), 1900, 0.025, 'square', 0.04),
  // 📒 a sticker: peeled off the sheet (a quick rising rip)...
  stickerPeel: () => {
    sweep(0.2, 0.07, 1800, 6200, 1.4);
    tone(900, 1500, 0.08, 'triangle', 0.025, 0.08);
  },
  // ...and slapped down: a flat papery thwack, then a little ping (shinier ones ring brighter, gold ones sing)
  sticker: () => {
    noise(0.05, 0.3, 1400);
    noise(0.03, 0.12, 5200, 0, 'highpass');
    tone(240, 110, 0.08, 'triangle', 0.16);
    tone(1568, 1568, 0.18, 'sine', 0.06, 0.06);
  },
  stickerShiny: () => {
    noise(0.05, 0.3, 1400);
    tone(240, 110, 0.08, 'triangle', 0.16);
    [1318, 1760, 2637].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.06, 0.05 + i * 0.05));
  },
  stickerGold: () => {
    noise(0.06, 0.32, 1400);
    tone(240, 100, 0.1, 'triangle', 0.18);
    [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, f * 1.003, 0.3, 'triangle', 0.07, 0.05 + i * 0.06));
    [2093, 2637, 3136].forEach((f) => tone(f, f, 0.9, 'sine', 0.035, 0.32));
  },
  lootRare: () => [784, 988, 1318].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.1, i * 0.07)),
  lootEpic: () => {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f * 1.005, 0.25, 'square', 0.055, i * 0.06));
    [1046, 1318, 1568].forEach((f) => tone(f, f, 0.6, 'triangle', 0.07, 0.32));
  },
  lootLegend: () => {
    tone(110, 55, 0.5, 'sine', 0.35);
    noise(0.4, 0.3, 1800);
    [392, 523, 659, 784, 1046, 1318, 1568, 2093].forEach((f, i) => tone(f, f * 1.01, 0.3, 'square', 0.055, 0.08 + i * 0.06));
    [1046, 1318, 1568, 2093].forEach((f) => tone(f, f, 1.2, 'triangle', 0.08, 0.6));
    for (let i = 0; i < 8; i++) tone(r(2400, 3600), 4000, 0.1, 'sine', 0.035, 0.6 + i * 0.09);
  },
  go: () => [523, 784, 1046].forEach((f) => tone(f, f, 0.5, 'triangle', 0.15)),
  rumble: () => {
    tone(60, 30, 2.5, 'sawtooth', 0.18);
    noise(2.5, 0.25, 200);
  },
  // the original game's laugh (its own recording): loud, with the music ducking under it, so it is never lost
  laugh: () => {
    if (!playBuf('laugh', 1.5)) for (let i = 0; i < 5; i++) tone(220 - i * 10, 160 - i * 10, 0.12, 'sawtooth', 0.12, i * 0.16);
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
  // the arcade arsenal
  graze: () => tone(r(2600, 3000), 3400, 0.03, 'sine', 0.04),
  smartbomb: () => {
    tone(200, 2000, 0.22, 'sine', 0.14);
    noise(1.5, 0.8, 700, 0.18);
    tone(90, 25, 1.3, 'sawtooth', 0.35, 0.18);
    tone(60, 20, 1.6, 'sine', 0.5, 0.18);
  },
  option: () => tone(r(2000, 2200), 1600, 0.03, 'square', 0.012),
  rocket: () => {
    noise(0.25, 0.1, 3000);
    tone(200, 900, 0.2, 'sawtooth', 0.035);
  },
  rocketboom: () => {
    noise(0.35, 0.32, 1500);
    tone(160, 50, 0.3, 'triangle', 0.22);
  },
  // the gun range: each one layered (a sharp front, a body and a tail) so it lands with a punch
  blaster: () => {
    // the blast, a crack on top and a thump in your chest...
    noise(0.16, 0.26, 2600);
    noise(0.04, 0.16, 5000, 0, 'highpass');
    tone(r(150, 170), 42, 0.2, 'sine', 0.28);
    tone(r(420, 460), 90, 0.08, 'square', 0.045);
    // ...then the pump: chk-chk
    tone(2400, 1800, 0.018, 'square', 0.03, 0.2);
    noise(0.03, 0.07, 5000, 0.2);
    tone(1900, 1500, 0.02, 'square', 0.03, 0.29);
    noise(0.035, 0.08, 4000, 0.29);
  },
  // the sniper: three quick beeps as it locks on, then a crack, a laser and a boom that echoes away
  scopeAim: () => [1320, 1660, 1980].forEach((f, i) => tone(f, f, 0.045, 'square', 0.028, i * 0.11)),
  scopeFire: () => {
    noise(0.05, 0.38, 7000, 0, 'highpass');
    tone(r(2900, 3200), 160, 0.32, 'sawtooth', 0.065);
    tone(1600, 90, 0.22, 'square', 0.028, 0.01);
    tone(95, 36, 0.4, 'sine', 0.38);
    noise(0.5, 0.08, 1400, 0.03);
  },
  // the Moon Cannon: a whine climbing as the charge fills, a deep whoomp as it goes, a burst with falling sparkles
  moonCharge: () => {
    tone(220, 1320, 0.6, 'sawtooth', 0.026);
    tone(440, 2640, 0.6, 'sine', 0.03);
    tone(110, 330, 0.6, 'triangle', 0.06);
  },
  moonFire: () => {
    tone(r(300, 330), 60, 0.45, 'square', 0.06);
    tone(150, 38, 0.6, 'sine', 0.42);
    noise(0.35, 0.22, 1600);
    tone(1800, 600, 0.25, 'triangle', 0.045);
  },
  moonBoom: () => {
    noise(0.7, 0.4, 1200);
    tone(120, 28, 0.7, 'sine', 0.4);
    [1760, 1320, 880].forEach((f, i) => tone(f, f * 0.5, 0.5, 'triangle', 0.035, 0.03 + i * 0.05));
  },
  // the Popcorn Gatling: it spins up, rattles off pops, then winds down
  corn: () => {
    noise(0.025, 0.09, r(2500, 4200));
    tone(r(700, 1000), r(1400, 1900), 0.035, 'triangle', 0.035);
  },
  cornSpin: () => {
    tone(70, 260, 0.28, 'sawtooth', 0.045);
    tone(140, 520, 0.28, 'square', 0.014);
  },
  cornStop: () => {
    tone(260, 60, 0.4, 'sawtooth', 0.04);
    noise(0.3, 0.045, 900);
  },
  // the Cowboy's High Noon: a bell tolls twelve and a whistle crosses the plain, then each shot cracks out (and now
  // and then one ricochets away)
  noonDraw: () => {
    [330, 660, 992, 1325].forEach((f, i) => tone(f, f * 0.996, 1.5 - i * 0.28, 'sine', [0.17, 0.08, 0.05, 0.03][i]));
    tone(1480, 1860, 0.16, 'sine', 0.035, 0.12);
    tone(1860, 1240, 0.32, 'sine', 0.035, 0.3);
  },
  noonShot: () => {
    noise(0.06, 0.34, 6000, 0, 'highpass');
    tone(r(180, 220), 48, 0.16, 'sine', 0.32);
    noise(0.14, 0.12, 2200);
    if (Math.random() < 0.4) tone(r(2600, 3400), r(1150, 1450), 0.3, 'sine', 0.03, 0.04);
  },
  // the Astronaut's Moonrise: a deep rumble climbing, and a choir chord swelling as it rises
  moonrise: () => {
    tone(45, 95, 1.7, 'sawtooth', 0.12);
    noise(1.4, 0.12, 420);
    [262, 330, 392, 523].forEach((f, i) => tone(f, f * 1.003, 1.7 - i * 0.1, 'sine', 0.05, 0.08 + i * 0.07));
  },
  // ⚡ the timing game. Hits ring out in tune with the music and climb its scale as your combo grows (a rhythm
  // game's hit sounds): PERFECT a glassy bell with a crisp click and a sparkle on top, GREAT a softer bell, OK a
  // little blip, MISS a dull thunk.
  beatPerfect: (combo = 0) => {
    const f = (band && band.scaleNote(5, combo)) || 880 * 2 ** ((combo % 8) / 12);
    noise(0.03, 0.22, 7000, 0, 'highpass');
    tone(f, f, 0.3, 'triangle', 0.2);
    tone(f * 2, f * 2.002, 0.2, 'sine', 0.07);
    tone(f * 3, f * 3.01, 0.12, 'sine', 0.035);
    tone(f * 4, f * 4.3, 0.09, 'sine', 0.025, 0.03);
  },
  beatGreat: (combo = 0) => {
    const f = (band && band.scaleNote(4, combo)) || 660 * 2 ** ((combo % 8) / 12);
    noise(0.025, 0.16, 6000, 0, 'highpass');
    tone(f, f, 0.2, 'triangle', 0.16);
    tone(f * 2, f * 2, 0.12, 'sine', 0.04);
  },
  beatOk: (combo = 0) => {
    const f = (band && band.scaleNote(4, combo)) || 520;
    noise(0.02, 0.12, 5000, 0, 'highpass');
    tone(f, f * 0.98, 0.1, 'square', 0.05);
  },
  beatMiss: () => {
    tone(170, 85, 0.2, 'sawtooth', 0.07);
    noise(0.09, 0.1, 500);
  },
  // 💗 a parry: a bright metallic "ding!" that slides up, over a thump and a whoosh
  parry: () => {
    tone(140, 60, 0.14, 'sine', 0.35);
    noise(0.14, 0.16, 4200, 0, 'highpass');
    tone(1320, 1980, 0.05, 'square', 0.07);
    [1976, 2960, 3950].forEach((f, i) => tone(f, f * 1.004, 0.7 - i * 0.18, 'sine', 0.11 - i * 0.03, 0.03));
  },
  // the super meter full: a quick climbing arpeggio
  superReady: () => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.1, i * 0.055));
    tone(2637, 2637, 0.4, 'sine', 0.035, 0.3);
  },
  // a SUPER special: a sub drop, a rush of air and a big bright chord
  super: () => {
    tone(90, 38, 0.7, 'sine', 0.42);
    noise(0.6, 0.2, 2600);
    [392, 494, 587, 784, 988].forEach((f, i) => tone(f, f * 1.003, 0.9, 'sawtooth', 0.035, 0.04 + i * 0.015));
  },
  // a FULL COMBO: a little fanfare
  fullCombo: () => {
    [659, 784, 988].forEach((f, i) => tone(f, f, 0.12, 'square', 0.06, i * 0.07));
    [1319, 1568, 1976].forEach((f) => tone(f, f * 1.002, 0.8, 'triangle', 0.07, 0.22));
    noise(0.4, 0.06, 9000, 0.22, 'highpass');
  },
  minepop: () => {
    tone(800, 200, 0.15, 'square', 0.1);
    noise(0.15, 0.2, 3000);
  },
  laserwarn: () => tone(300, 1400, 0.9, 'sawtooth', 0.045),
  laserfire: () => {
    noise(0.45, 0.35, 5000);
    tone(140, 90, 0.45, 'square', 0.16);
    tone(1800, 1200, 0.4, 'sawtooth', 0.05);
  },
  tractor: () => {
    for (let i = 0; i < 14; i++) tone(i % 2 ? 620 : 420, i % 2 ? 640 : 400, 0.1, 'sine', 0.06, 0.7 + i * 0.12);
  },
  wavecannon: () => {
    tone(600, 2400, 0.3, 'sine', 0.15);
    tone(80, 40, 1.6, 'sawtooth', 0.22, 0.1);
    noise(1.6, 0.28, 2500, 0.1);
  },
  warp: () => {
    tone(1600, 120, 1, 'sine', 0.2);
    tone(1200, 90, 1, 'triangle', 0.1, 0.05);
  },
  // treasure: a chest lands, a chest creaks open, a relic, a deal with something nasty, a synergy
  chestdrop: () => [1568, 1318, 1046, 1318].forEach((f, i) => tone(f, f, 0.14, 'sine', 0.09, i * 0.07)),
  chest: () => {
    tone(140, 260, 0.25, 'sawtooth', 0.06);
    noise(0.2, 0.15, 900);
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, f * 1.01, 0.4, 'triangle', 0.1, 0.14 + i * 0.06));
  },
  relic: () => [784, 1175, 1568, 2349].forEach((f, i) => tone(f, f * 1.02, 0.7, 'sine', 0.11, i * 0.08)),
  pact: () => {
    tone(110, 52, 1.3, 'sawtooth', 0.15);
    tone(117, 55, 1.3, 'sawtooth', 0.11);
    tone(233, 110, 1, 'square', 0.04, 0.1);
    noise(0.9, 0.14, 380);
  },
  synergy: () => {
    tone(260, 1400, 0.5, 'sine', 0.13);
    tone(1400, 260, 0.5, 'sine', 0.13);
  },
  // every boss has a voice
  voice_meownicide: () => {
    tone(500, 900, 0.18, 'triangle', 0.22);
    tone(900, 380, 0.5, 'triangle', 0.22, 0.18);
  },
  voice_megabomb: () => {
    noise(1.1, 0.2, 6000);
    [0, 0.3, 0.6].forEach((d) => tone(1400, 1400, 0.04, 'square', 0.08, d));
  },
  voice_clown: () => {
    tone(330, 330, 0.18, 'square', 0.16);
    tone(262, 262, 0.28, 'square', 0.16, 0.22);
  },
  voice_mothership: () => [0, 0.25, 0.5].forEach((d) => tone(300, 620, 0.25, 'sine', 0.14, d)),
  voice_octo: () => {
    for (let i = 0; i < 6; i++) tone(r(200, 500), r(600, 900), 0.08, 'sine', 0.15, i * 0.09);
  },
  voice_aubergine: () => {},
  voice_bugzilla: () => {
    tone(140, 150, 0.9, 'sawtooth', 0.12);
    tone(147, 140, 0.9, 'sawtooth', 0.1);
  },
  voice_watcher: () => {
    tone(880, 440, 1.4, 'sine', 0.12);
    tone(932, 466, 1.4, 'sine', 0.1);
  },
  voice_dragoon: () => {
    noise(1.2, 0.5, 700);
    tone(110, 55, 1.2, 'sawtooth', 0.3);
  },
  // 🦈 a deep growl under a rush of water
  voice_shark: () => {
    noise(1.1, 0.32, 520);
    tone(92, 46, 1.1, 'sawtooth', 0.2);
    tone(97, 48, 1.1, 'square', 0.07);
    noise(0.5, 0.12, 3000, 0.5, 'highpass');
  },
  // ---- the deep ----
  // 🐡 a puffer swelling: a rising whoop through water
  puff: () => {
    tone(170, 560, 0.7, 'sine', 0.13);
    noise(0.6, 0.07, 900);
  },
  // 🐡 ...and bursting: a pop and a spray of spines
  pufferPop: () => {
    tone(1300, 180, 0.09, 'sine', 0.24);
    noise(0.28, 0.2, 2600);
    for (let i = 0; i < 4; i++) tone(r(2200, 3200), r(700, 900), 0.05, 'triangle', 0.04, 0.03 + i * 0.02);
  },
  // 🦑 a squid charging: a detuned buzz climbing
  squidCharge: () => {
    tone(200, 820, 0.8, 'sawtooth', 0.045);
    tone(203, 828, 0.8, 'sawtooth', 0.04);
  },
  // 🦑 its shock: a sharp electric crack
  squidZap: () => {
    noise(0.2, 0.34, 4500, 0, 'highpass');
    tone(1900, 80, 0.22, 'square', 0.08);
  },
  // ❄️ freezing: a crystal shimmer
  freeze: () => {
    [2093, 2637, 3136, 3951, 4699].forEach((f, i) => tone(f, f * 0.985, 0.55, 'sine', 0.05, i * 0.035));
    noise(0.5, 0.07, 7000, 0, 'highpass');
    tone(520, 260, 0.4, 'triangle', 0.08);
  },
  // 🎸 the Power Chord: a pick scrape, then root, fifth and octave, crunchy
  powerChord: () => {
    noise(0.06, 0.22, 2400);
    [82.4, 123.5, 164.8, 329.6].forEach((f, i) => tone(f, f * 0.996, 0.7, 'sawtooth', i === 3 ? 0.05 : 0.09, 0.02));
    tone(164.8, 164.8, 0.7, 'square', 0.04, 0.02);
  },
  // 🦔 a Hedgehog's spines: a flurry of tiny swishes
  spines: () => {
    for (let i = 0; i < 6; i++) tone(r(2000, 3200), r(500, 900), 0.06, 'triangle', 0.05, i * 0.015);
  },
  // 🦈 a lunge: a rush of water, then a snap of teeth
  lunge: () => {
    noise(0.38, 0.34, 1400);
    tone(170, 60, 0.32, 'sawtooth', 0.11);
    tone(480, 130, 0.06, 'square', 0.14, 0.3);
    tone(420, 110, 0.06, 'square', 0.12, 0.37);
  },
  // bubbles rising: a run of bloops
  bubbles: () => {
    for (let i = 0; i < 6; i++) tone(r(280, 480), r(900, 1500), 0.08, 'sine', 0.09, i * 0.06);
  },
  // ---- the snow ----
  // ⛄ a snowball thrown high: a quick rising whoosh
  lobThrow: () => {
    sweep(0.22, 0.09, 700, 2600, 1.5);
    tone(260, 620, 0.14, 'triangle', 0.04);
  },
  // ⛄ ...and landing: a crunchy splat of packed snow
  splat: () => {
    noise(0.05, 0.22, 5200, 0, 'highpass');
    noise(0.16, 0.34, 1900);
    tone(170, 60, 0.14, 'sine', 0.26);
  },
  // 🐧 a penguin honks (twice)...
  squawk: () => {
    tone(820, 560, 0.08, 'square', 0.06);
    tone(860, 600, 0.09, 'square', 0.06, 0.11);
    tone(410, 280, 0.17, 'sawtooth', 0.03);
  },
  // 🐧 ...and belly-slides: a long shhhh on the snow
  slide: () => {
    sweep(0.65, 0.13, 3800, 1400, 0.9);
    tone(300, 200, 0.12, 'triangle', 0.05);
  },
  // ❄️ chilled: two icy tinkles and a shiver
  chill: () => {
    tone(2637, 2600, 0.22, 'sine', 0.05);
    tone(3520, 3490, 0.25, 'sine', 0.04, 0.05);
    noise(0.18, 0.05, 6500, 0, 'highpass');
  },
  // 🦣 an avalanche about to come: a deep rumble... then the roll of it
  rumble: () => {
    noise(0.9, 0.3, 220);
    tone(52, 40, 0.9, 'sine', 0.22);
  },
  avalanche: () => {
    noise(1.1, 0.32, 600);
    noise(0.4, 0.14, 2400, 0.05);
    tone(70, 38, 0.8, 'sine', 0.3);
  },
  // 🌨️ the wind getting up (the warning), then the blizzard howling
  gustWarn: () => sweep(0.95, 0.22, 380, 1300, 2),
  gust: () => {
    sweep(2.6, 0.2, 1100, 420, 1.6);
    sweep(2.4, 0.08, 2600, 1500, 3, 0.15);
    tone(230, 205, 2.2, 'sine', 0.025);
  },
  // 🦣 the mammoth trumpets: a brassy blare that rises and bends
  voice_mammoth: () => {
    tone(196, 294, 0.42, 'sawtooth', 0.17);
    tone(198, 296, 0.42, 'square', 0.06);
    tone(294, 262, 0.62, 'sawtooth', 0.15, 0.36);
    tone(296, 264, 0.62, 'square', 0.05, 0.36);
    noise(0.4, 0.1, 1500, 0.05);
  },
  // 🦣 landing a stomp: a heavy thud through the snow
  stompThud: () => {
    tone(84, 34, 0.32, 'sine', 0.42);
    noise(0.16, 0.24, 700);
  },
  // 🛷 the Sleigh Ride: a shake of sleigh bells as it flies over
  sleigh: () => {
    for (let i = 0; i < 12; i++) {
      noise(0.05, 0.09, 6500, i * 0.085, 'highpass');
      tone(r(2900, 3500), r(2800, 3300), 0.07, 'sine', 0.035, i * 0.085 + 0.01);
    }
  },
  // 🎁 a present lands: a pop and a sparkle
  giftPop: () => {
    tone(620, 1240, 0.08, 'triangle', 0.1);
    noise(0.08, 0.14, 3200);
    tone(2093, 2093, 0.12, 'sine', 0.04, 0.05);
  },
  // ☃️ a buddy's snowball lands: a soft puff
  poof: () => {
    noise(0.1, 0.16, 1700);
    tone(300, 140, 0.08, 'sine', 0.1);
  },
  // 🔔 the Jingle Bell: a bright, ringing ding
  bell: () => {
    tone(1568, 1560, 0.9, 'sine', 0.12);
    tone(3136, 3120, 0.5, 'sine', 0.05);
    tone(2093, 2090, 0.7, 'triangle', 0.04, 0.01);
    for (let i = 0; i < 4; i++) noise(0.04, 0.06, 7000, 0.05 + i * 0.07, 'highpass');
  },
};
// the big ones ring out in the hall, and the music ducks under them
const BIG = new Set(['parry', 'super', 'superReady', 'fullCombo', 'thunder', 'bigwin', 'grow', 'lootEpic', 'lootLegend', 'scopeFire', 'moonFire', 'moonBoom', 'noonDraw', 'moonrise', 'chest', 'relic', 'pact', 'boom', 'bossdown', 'smartbomb', 'roar', 'laserfire', 'wavecannon', 'ko', 'chime', 'warning', 'rocketboom', 'voice_meownicide', 'voice_megabomb', 'voice_clown', 'voice_mothership', 'voice_octo', 'voice_bugzilla', 'voice_watcher', 'voice_dragoon', 'voice_shark', 'powerChord', 'freeze', 'voice_mammoth', 'gust', 'bell', 'avalanche', 'stickerGold']);
// (the music dips under the sounds that matter, so they cut through)
const DUCK = { laugh: 0.6, thunder: 0.55, boom: 0.35, bossdown: 0.6, smartbomb: 0.75, hurt: 0.4, laserfire: 0.3, ko: 0.6, super: 0.5, parry: 0.25, fullCombo: 0.3, powerChord: 0.2, freeze: 0.25, lunge: 0.2, voice_shark: 0.3, voice_mammoth: 0.3, gust: 0.15, avalanche: 0.2 };
const DUCK_HOLD = { laugh: 2.4 }; // (the music stays down this long: the whole of the laugh)
const GAP = { laugh: 4, stickerPeel: 0.15, lobThrow: 0.08, splat: 0.06, squawk: 0.18, slide: 0.15, chill: 0.1, rumble: 0.3, avalanche: 0.3, gustWarn: 0.5, gust: 0.8, stompThud: 0.2, sleigh: 1, giftPop: 0.05, poof: 0.05, bell: 0.3, puff: 0.1, pufferPop: 0.06, squidCharge: 0.12, squidZap: 0.08, spines: 0.1, bubbles: 0.15, lunge: 0.2, beatMiss: 0.05, reel: 0.03, lootTick: 0.025, corn: 0.05, noonShot: 0.04, blaster: 0.1, scopeFire: 0.08, moonBoom: 0.1, stomp: 0.1, graze: 0.05, option: 0.12, rocket: 0.15, rocketboom: 0.06, minepop: 0.08, laserwarn: 0.1, laserfire: 0.08, twinkle: 0.12, boing: 0.12, crit: 0.06, pew: 0.07, zap: 0.08, kill: 0.04, hit: 0.05, gem: 0.03, coin: 0.05, bossfire: 0.12 };

// x: where it happened in the arena (0..640), so it comes from the left or the right; chain: the streak (kills)
export function sfx(name, x = null, chain = 0) {
  if (!ac || vol.muted) return;
  const fn = SFX[name];
  if (!fn) return;
  const now = ac.currentTime;
  if (now - (last[name] || 0) < (GAP[name] || 0.02)) return;
  last[name] = now;
  try {
    let out = sfxBus;
    if (x != null && Number.isFinite(x) && ac.createStereoPanner) {
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.max(-0.8, Math.min(0.8, (x / 640) * 2 - 1)) * 0.75;
      pan.connect(sfxBus);
      out = pan;
    }
    if (BIG.has(name)) {
      const g = ac.createGain();
      g.connect(out);
      g.connect(verbSend);
      out = g;
    }
    dest = out;
    fn(chain);
    if (DUCK[name] && band) band.duck(DUCK[name], DUCK_HOLD[name]);
  } catch {
    /* fine */
  } finally {
    dest = sfxBus;
  }
}
