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

function noise(dur, v = 0.2, lp = 1500, delay = 0) {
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
};
const GAP = { bite: 0.05, pew: 0.05, pop: 0.04 };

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
