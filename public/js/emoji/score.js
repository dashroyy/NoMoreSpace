// The Emojii Game 2: the adaptive soundtrack. A little band made of Web Audio synths that plays live and follows the
// game. Every stage has its own style (bubbly pop, funk, 8-bit chiptune, dark synths, a breakbeat, spacey ambient,
// a rock band) in its own key; every boss has its own theme (a circus for the clown, a chiptune march for the bug
// queen, a distorted guitar for the dragon...). Layers (drums, bass, chords, arpeggios, a melody, a harmony) come in as
// the action heats up, the drummer throws in fills, the music ducks under big explosions, slows right down in a Time
// Warp, and goes muffled over a heartbeat when you are on your last heart.
//
// It is a step sequencer: 16 steps a bar, scheduled a moment ahead on the audio clock so the timing never wobbles.

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  surf: [0, 1, 4, 5, 7, 8, 10], // (phrygian dominant: the twangy, exotic scale of surf guitar)
};

// Each style: tempo, scale, chord progression (scale degrees, one chord per bar), drum kit, bass and lead
// instruments, and a little swing. `chill` styles keep it soft.
const STYLES = {
  intro: { bpm: 104, scale: 'major', prog: [0, 3], drums: 'none', bass: 'saw', bassEvery: 8, lead: 'triangle' },
  wave: { bpm: 112, scale: 'major', prog: [0, 4, 5, 3], drums: 'pop', bass: 'saw', bassEvery: 2, lead: 'triangle' },
  funk: { bpm: 104, scale: 'dorian', prog: [0, 3, 0, 4], drums: 'funk', bass: 'slap', bassEvery: 1, lead: 'square', swing: 0.14 },
  chip: { bpm: 140, scale: 'mixolydian', prog: [0, 5, 3, 4], drums: 'chip', bass: 'pulse', bassEvery: 1, lead: 'chip' },
  dark: { bpm: 118, scale: 'minor', prog: [0, 5, 2, 6], drums: 'pop', bass: 'saw', bassEvery: 2, lead: 'triangle' },
  chaos: { bpm: 160, scale: 'harmonic', prog: [0, 5, 4, 0], drums: 'break', bass: 'saw', bassEvery: 1, lead: 'saw' },
  space: { bpm: 92, scale: 'minor', prog: [0, 5, 3, 6], drums: 'sparse', bass: 'sub', bassEvery: 8, lead: 'sine' },
  rock: { bpm: 150, scale: 'minor', prog: [0, 6, 5, 6], drums: 'rock', bass: 'octave', bassEvery: 1, lead: 'dist' },
  // the deep: slow, swaying dub, the drop on the third beat, a round sub bass and soft bell-like notes
  sea: { bpm: 94, scale: 'dorian', prog: [0, 3, 5, 3], drums: 'dub', bass: 'sub', bassEvery: 2, lead: 'sine', swing: 0.1, echo: true },
  // the snow: a bouncy winter tune, sleigh bells on every eighth, a music-box lead ringing out
  snow: { bpm: 128, scale: 'major', prog: [0, 5, 3, 4], drums: 'jingle', bass: 'sub', bassEvery: 2, lead: 'sine', bells: true, swing: 0.08 },
  boss: { bpm: 132, scale: 'minor', prog: [0, 0, 5, 6], drums: 'four', bass: 'saw', bassEvery: 1, lead: 'saw' },
  final: { bpm: 140, scale: 'phrygian', prog: [0, 1, 0, 6], drums: 'four', bass: 'wobble', bassEvery: 1, lead: 'saw' },
  break: { bpm: 86, scale: 'major', prog: [0, 3, 5, 4], drums: 'soft', bass: 'sub', bassEvery: 4, lead: 'triangle', chill: true },
  // Classic mode: all 8-bit, like the old arcade machines (a chiptune for the waves, a faster one for the bosses)
  chipboss: { bpm: 152, scale: 'minor', prog: [0, 5, 6, 4], drums: 'chip', bass: 'pulse', bassEvery: 1, lead: 'chip' },
  chipfinal: { bpm: 160, scale: 'phrygian', prog: [0, 1, 0, 6], drums: 'chip', bass: 'pulse', bassEvery: 1, lead: 'chip' },
  chipbreak: { bpm: 100, scale: 'major', prog: [0, 3, 4, 0], drums: 'none', bass: 'pulse', bassEvery: 4, lead: 'chip', chill: true },
  // Nightmare mode: the same 8-bit band, in a darker key and in a hurry
  nightwave: { bpm: 150, scale: 'harmonic', prog: [0, 5, 4, 0], drums: 'chip', bass: 'pulse', bassEvery: 1, lead: 'chip' },
  nightboss: { bpm: 164, scale: 'phrygian', prog: [0, 1, 6, 1], drums: 'chip', bass: 'pulse', bassEvery: 1, lead: 'chip' },
  // the lucky power-ups' own music: a Rainbow Rush races along, bright and happy; a Mega Burger stomps, huge and heavy
  rush: { bpm: 184, scale: 'major', prog: [0, 4, 5, 3], drums: 'break', bass: 'octave', bassEvery: 1, lead: 'square' },
  mega: { bpm: 90, scale: 'mixolydian', prog: [0, 6, 3, 0], drums: 'rock', bass: 'octave', bassEvery: 1, lead: 'dist' },
};
// every boss its own theme (changes made to the boss style)
const BOSS_STYLES = {
  meownicide: { bpm: 128, scale: 'mixolydian', lead: 'square', drums: 'four' },
  megabomb: { bpm: 134, scale: 'minor', drums: 'rock', bass: 'octave' },
  clown: { bpm: 144, scale: 'mixolydian', prog: [0, 4, 0, 4], drums: 'oompah', bass: 'pulse', lead: 'chip' },
  mothership: { bpm: 126, scale: 'minor', drums: 'four', bass: 'sub', lead: 'sine' },
  octo: { bpm: 138, scale: 'harmonic', prog: [0, 3, 4, 0], drums: 'four', lead: 'saw' },
  bugzilla: { bpm: 148, scale: 'mixolydian', prog: [0, 3, 4, 3], drums: 'chip', bass: 'pulse', lead: 'chip' },
  watcher: { bpm: 120, scale: 'phrygian', prog: [0, 1, 0, 5], drums: 'sparse', bass: 'sub', lead: 'saw' },
  dragoon: { bpm: 158, scale: 'harmonic', prog: [0, 5, 6, 4], drums: 'rock', bass: 'octave', lead: 'dist' },
  shark: { bpm: 172, scale: 'surf', prog: [0, 1, 0, 6], drums: 'rock', bass: 'octave', lead: 'dist' }, // (fast twangy surf rock)
  mammoth: { bpm: 92, scale: 'harmonic', prog: [0, 5, 4, 0], drums: 'stomp', bass: 'octave', lead: 'dist', bells: true }, // (a heavy stomp, with sleigh bells)
};
const DRUMS = {
  none: { kick: '', snare: '', hat: '' },
  soft: { kick: 'x.........x.....', snare: '....o.......o...', hat: '..o...o...o...o.' },
  pop: { kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
  four: { kick: 'x...x...x...x...', snare: '....x.......x..o', hat: 'xoxoxoxoxoxoxoxo' },
  funk: { kick: 'x..x..x...x..x..', snare: '....x..o.o..x..o', hat: 'xoxoxoxoxoxoxoxo' },
  chip: { kick: 'x...x...x...x...', snare: '....x.......x.x.', hat: 'x.x.x.x.x.x.x.x.', chip: true },
  break: { kick: 'x.........x.x...', snare: '....x..o.o..x...', hat: 'xxxxxxxxxxxxxxxx' },
  sparse: { kick: 'x...............', snare: '........o.......', hat: '....o.......o...' },
  rock: { kick: 'x.x.....x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: true },
  oompah: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
  dub: { kick: '........x.......', snare: '........x.......', hat: '..o...o...o...o.' }, // (a one-drop: everything lands on three)
  jingle: { kick: 'x.......x.......', snare: '....x.......x...', hat: '' }, // (the sleigh bells play the hats)
  stomp: { kick: 'x...x...x...x...', snare: '........x.......', hat: '..x...x...x...x.', crash: true }, // (big, slow, heavy feet)
};
// a key for every stage (MIDI note of the root, low): it climbs as the game goes on
const KEYS = [48, 50, 52, 53, 55, 51, 49, 46, 54, 47, 53];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createScore(ac, out) {
  // ---- the mixing desk ----
  const bus = ac.createGain(); // everything musical
  bus.gain.value = 0;
  const duckGain = ac.createGain(); // dips under big explosions
  const tone = ac.createBiquadFilter(); // muffles the whole band (last heart, time warp)
  tone.type = 'lowpass';
  tone.frequency.value = 18000;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.ratio.value = 6;
  comp.attack.value = 0.004;
  bus.connect(duckGain).connect(tone).connect(comp).connect(out);
  // an echo for the lead and the arpeggios
  // (a dotted-eighth echo that follows the tempo, each repeat a little darker, like tape)
  const delay = ac.createDelay(1);
  delay.delayTime.value = 0.43;
  const fb = ac.createGain();
  fb.gain.value = 0.32;
  const fbTone = ac.createBiquadFilter();
  fbTone.type = 'lowpass';
  fbTone.frequency.value = 3000;
  const wet = ac.createGain();
  wet.gain.value = 0.28;
  delay.connect(fbTone).connect(fb).connect(delay);
  delay.connect(wet).connect(bus);
  // a hall (reverb) made from a burst of decaying noise
  const verb = ac.createConvolver();
  verb.buffer = impulse(ac, 2.4);
  const verbSend = ac.createGain();
  verbSend.gain.value = 0.22;
  verbSend.connect(verb).connect(duckGain);
  // a short noise buffer for drums
  const noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  // a little distortion for the rock guitar
  const shaper = ac.createWaveShaper();
  shaper.curve = distortionCurve(60);
  const shaperOut = ac.createGain();
  shaperOut.gain.value = 0.5;
  shaper.connect(shaperOut).connect(bus);

  const st = {
    on: false,
    style: STYLES.intro,
    styleId: 'intro',
    key: KEYS[0],
    pending: null, // a change of style waiting for the next bar (or beat)
    step: 0,
    bar: 0,
    next: 0,
    bpm: 104,
    intensity: 0.2,
    target: 0.2,
    danger: false,
    warpUntil: 0, // a Time Warp slows the band down
    motif: [],
    seed: 1,
    timer: null,
  };

  // ---- instruments (each schedules itself at time t) ----
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function osc(type, f, t, dur, peak, dest, { a = 0.005, detune = 0, to = null } = {}) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.detune.value = detune;
    env(g, t, a, peak, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + a + dur + 0.05);
    return o;
  }
  function noise(t, dur, peak, type, freq, dest = bus) {
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ac.createGain();
    env(g, t, 0.002, peak, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }
  const chipKit = () => DRUMS[st.style.drums]?.chip;
  const kick = (t, v = 1) => (chipKit() ? osc('square', 120, t, 0.1, 0.35 * v, bus, { to: 50 }) : osc('sine', 150, t, 0.28, 0.9 * v, bus, { to: 42 }));
  const snare = (t, v = 1) => {
    if (chipKit()) return noise(t, 0.08, 0.3 * v, 'highpass', 2500);
    noise(t, 0.16, 0.38 * v, 'bandpass', 1900);
    if (st.style.echo) noise(t, 0.12, 0.32 * v, 'bandpass', 2200, delay); // (dub: the snare echoes away)
    osc('triangle', 190, t, 0.09, 0.25 * v, bus, { to: 140 });
  };
  const hat = (t, v = 1) => noise(t, chipKit() ? 0.02 : 0.035, 0.13 * v, 'highpass', 8000);
  const clap = (t, v = 1) => [0, 0.012, 0.024].forEach((d) => noise(t + d, 0.07, 0.22 * v, 'bandpass', 1300));
  const crash = (t, v = 1) => {
    noise(t, 1.2, 0.16 * v, 'highpass', 5000);
    noise(t, 1.2, 0.05 * v, 'highpass', 5000, verbSend);
  };
  // sleigh bells: a shake of tiny high jingles
  const jingle = (t, v = 1) => [0, 0.016, 0.031].forEach((d, j) => noise(t + d, 0.05, 0.08 * v, 'bandpass', 5600 + j * 900));
  const tom = (t, f, v = 1) => osc('sine', f, t, 0.18, 0.5 * v, bus, { to: f * 0.6 });
  function bass(t, m, dur, v) {
    const kind = st.style.bass;
    if (kind === 'sub') return osc('sine', mtof(m), t, dur, 0.45 * v, bus, { a: 0.02 });
    const o = ac.createOscillator();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    o.type = kind === 'pulse' ? 'square' : 'sawtooth';
    o.frequency.value = mtof(m);
    f.type = 'lowpass';
    f.Q.value = kind === 'slap' ? 10 : 6;
    const open = 300 + st.intensity * 1400;
    if (kind === 'wobble') {
      // the Sweaty Aubergine's wobble: the filter opens and shuts in time
      const beat = 60 / st.bpm;
      for (let i = 0; i <= 4; i++) f.frequency.setValueAtTime(i % 2 ? 2200 : 260, t + (i * beat) / 4);
    } else if (kind === 'slap') {
      f.frequency.setValueAtTime(3200, t);
      f.frequency.exponentialRampToValueAtTime(300, t + 0.12);
    } else {
      f.frequency.setValueAtTime(open * 1.8, t);
      f.frequency.exponentialRampToValueAtTime(open * 0.5, t + dur);
    }
    env(g, t, 0.01, (kind === 'pulse' ? 0.18 : 0.34) * v, kind === 'slap' ? Math.min(dur, 0.16) : dur);
    o.connect(f).connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
  function pad(t, notes, dur, v) {
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = st.style.chill || st.styleId === 'space' ? 1400 : 900 + st.intensity * 1600;
    f.connect(bus);
    f.connect(verbSend);
    for (const m of notes) {
      for (const d of [-7, 7]) {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = st.styleId === 'chip' ? 'square' : 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = d;
        const lvl = (st.styleId === 'chip' ? 0.025 : 0.045) * v;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(lvl, t + Math.min(0.5, dur * 0.3));
        g.gain.setValueAtTime(lvl, t + dur * 0.8);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }
  function pluck(t, m, v, type = 'square') {
    const g = ac.createGain();
    const o = ac.createOscillator();
    const f = ac.createBiquadFilter();
    o.type = type;
    o.frequency.value = mtof(m);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.15);
    env(g, t, 0.003, 0.07 * v, 0.16);
    o.connect(f).connect(g);
    g.connect(bus);
    g.connect(delay);
    o.start(t);
    o.stop(t + 0.25);
  }
  function lead(t, m, dur, v, gain = 0.11) {
    const kind = st.style.lead;
    const g = ac.createGain();
    const o = ac.createOscillator();
    const vib = ac.createOscillator();
    const vg = ac.createGain();
    o.type = { saw: 'sawtooth', dist: 'sawtooth', square: 'square', chip: 'square', sine: 'sine' }[kind] || 'triangle';
    o.frequency.value = mtof(m);
    vib.frequency.value = kind === 'chip' ? 12 : 5.5;
    vg.gain.value = kind === 'chip' ? 8 : 4;
    vib.connect(vg).connect(o.frequency);
    const lvl = gain * v * (kind === 'square' || kind === 'chip' ? 0.55 : 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(lvl, t + 0.02);
    g.gain.setValueAtTime(lvl, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = kind === 'dist' ? 2600 : 3200;
    o.connect(f).connect(g);
    if (kind === 'dist') g.connect(shaper);
    else g.connect(bus);
    g.connect(delay);
    if (kind === 'sine') g.connect(verbSend);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.05);
    vib.stop(t + dur + 0.05);
  }

  // ---- harmony ----
  function scale() {
    return SCALES[st.style.scale] || SCALES.major;
  }
  // a note of the scale: degree (any integer, wraps into octaves) above the key's root
  function deg(d, octave = 0) {
    const sc = scale();
    const o = Math.floor(d / sc.length);
    const i = ((d % sc.length) + sc.length) % sc.length;
    return st.key + 12 * (octave + o) + sc[i];
  }
  function chordDegree() {
    const prog = st.style.prog;
    return prog[st.bar % prog.length];
  }
  function chordNotes(octave = 1) {
    const r = chordDegree();
    return [deg(r, octave), deg(r + 2, octave), deg(r + 4, octave), ...(st.intensity > 0.5 ? [deg(r + 6, octave)] : [])];
  }

  // a fresh melody (a motif of 16 steps) whenever the style or key changes: chord tones on the strong beats
  function rand() {
    st.seed = (st.seed * 16807) % 2147483647;
    return st.seed / 2147483647;
  }
  function newMotif() {
    const m = [];
    let d = 4;
    for (let i = 0; i < 16; i++) {
      const strong = i % 4 === 0;
      if (!strong && rand() < 0.45) {
        m.push(null);
        continue;
      }
      d += strong ? [0, 2, -2, 4][Math.floor(rand() * 4)] : [1, -1, 2, -1][Math.floor(rand() * 4)];
      d = Math.max(0, Math.min(10, d));
      m.push({ d, len: strong ? 2 : 1 });
    }
    st.motif = m;
  }

  // ---- the sequencer ----
  function apply(p) {
    st.styleId = p.style;
    const base = STYLES[p.style] || STYLES.wave;
    st.style = p.style === 'boss' && BOSS_STYLES[p.boss] ? { ...base, ...BOSS_STYLES[p.boss] } : base;
    // every game shifts it a little: another key, another tempo, the chords in another order, new melodies
    const v = p.variant || {};
    if (v.prog) {
      const pr = st.style.prog;
      st.style = { ...st.style, prog: pr.slice(v.prog % pr.length).concat(pr.slice(0, v.prog % pr.length)) };
    }
    st.key = KEYS[(p.round || 0) % KEYS.length] + (p.style === 'boss' ? -3 : 0) + (v.key || 0);
    // (the tempo climbs through the game: the pop and dark waves, and every Classic stage)
    st.bpm = st.style.bpm + (p.style === 'wave' || p.style === 'dark' ? (p.roundIdx || 0) * 6 : p.climb ? (p.roundIdx || 0) * 4 : 0) + (v.bpm || 0);
    delay.delayTime.setTargetAtTime(Math.min(0.95, (60 / st.bpm) * 0.75), ac.currentTime, 0.05);
    fb.gain.setTargetAtTime(st.style.echo ? 0.5 : 0.32, ac.currentTime, 0.1);
    st.seed = 7 + (p.round || 0) * 31 + p.style.length * 13 + (p.boss ? p.boss.length * 7 : 0) + (v.seed || 0);
    st.bar = 0;
    st.lastRound = p.round;
    st.lastBoss = p.boss;
    newMotif();
  }

  function layer(threshold) {
    // how loud a layer is at the current intensity: it fades in over a short range above its threshold
    return clamp01((st.intensity - threshold) / 0.12);
  }

  function schedule(step, t) {
    const s = st.style;
    const dr = DRUMS[s.drums] || DRUMS.pop;
    const sixteenth = 60 / st.bpm / 4;
    const i = step % 16;
    // a swing: every other sixteenth comes a touch late
    if (s.swing && i % 2 === 1) t += sixteenth * s.swing;
    const fillBar = st.bar % 4 === 3 && st.intensity > 0.5 && !s.chill && s.drums !== 'none';
    // drums come in with the intensity
    const kv = s.drums === 'soft' ? 0.6 : layer(0.12);
    if (dr.kick[i] === 'x' && kv) kick(t, kv);
    if (st.intensity > 0.85 && (s.drums === 'pop' || s.drums === 'rock') && i === 14) kick(t, 0.7);
    if (dr.crash && i === 0 && st.bar % 4 === 0 && layer(0.3)) crash(t, layer(0.3));
    const sv = layer(0.4) || (s.drums === 'soft' ? 0.5 : 0);
    if (fillBar && i >= 12) {
      // a drum fill to lead into the next phrase
      if (dr.chip) snare(t, 0.7);
      else tom(t, [220, 180, 150, 120][i - 12], 0.8);
    } else if (dr.snare[i] !== '.' && dr.snare[i] && sv) (s.chill ? snare : st.intensity > 0.75 && i % 8 === 4 ? clap : snare)(t, (dr.snare[i] === 'o' ? 0.5 : 1) * sv);
    const hv = layer(0.28) || (s.drums === 'soft' ? 0.6 : 0);
    if (dr.hat[i] !== '.' && dr.hat[i] && hv) hat(t, (dr.hat[i] === 'o' ? 0.5 : 1) * hv);
    if (st.intensity > 0.8 && i % 2 === 1 && s.drums !== 'soft' && s.drums !== 'break') hat(t, 0.35);
    // (winter: sleigh bells on every eighth, a little louder on the beat)
    if (s.bells && i % 2 === 0) jingle(t, (i % 4 === 0 ? 1 : 0.6) * (0.5 + 0.5 * (layer(0.15) || 0.4)));
    // the low heartbeat when you are on your last heart
    if (st.danger && (i === 0 || i === 3)) osc('sine', 70, t, 0.18, i ? 0.5 : 0.8, out, { to: 45 });
    // chords: a pad every bar
    if (i === 0) pad(t, chordNotes(1), sixteenth * 16, s.chill ? 1 : 0.6 + 0.4 * (1 - st.intensity));
    // bass
    const r = chordDegree();
    if (s.bass === 'octave') {
      // rock: driving eighths, root and octave
      if (i % 2 === 0) bass(t, deg(r, 0) + (i % 4 === 2 ? 12 : 0), sixteenth * 1.8, 0.8 + st.intensity * 0.2);
    } else if (s.bass === 'slap') {
      // funk: syncopated slaps that pop up an octave
      if ('x..x..x.x..x.x..'[i] === 'x') bass(t, deg(r, 0) + (i === 6 || i === 13 ? 12 : 0), sixteenth * 1.5, 0.9);
    } else {
      const every = st.intensity > 0.6 && s.bassEvery > 1 ? s.bassEvery / 2 : s.bassEvery;
      if (i % Math.max(1, every * 2) === 0) {
        const octaveJump = st.intensity > 0.7 && i % 8 === 6 ? 12 : 0;
        bass(t, deg(r, 0) + octaveJump, sixteenth * Math.max(1, every * 2) * 0.9, 0.7 + st.intensity * 0.3);
      }
    }
    // arpeggio (fast and bubbly in the chiptune styles)
    const av = layer(s.chill ? 0 : s.lead === 'chip' ? 0.35 : 0.55);
    if (av && (s.chill || s.drums === 'sparse' ? i % 4 === 2 : true)) {
      const notes = chordNotes(2);
      const pattern = s.lead === 'chip' ? [0, 1, 2, 3, 2, 1, 0, 1] : [0, 1, 2, 1, 2, 3, 2, 1];
      pluck(t, notes[pattern[i % 8] % notes.length], av * (i % 4 === 0 ? 1 : 0.7), s.chill || s.lead === 'sine' ? 'triangle' : 'square');
    }
    // melody (an octave up every other phrase), and a harmony a third above when it is really going
    const lv = layer(s.chill ? 0.1 : 0.7);
    const n = st.motif[i];
    if (lv && n && (st.bar % 4 !== 3 || i < 8)) {
      const oct = 2;
      const lift = st.bar % 4 === 2 && n.d <= 7 ? 1 : 0; // the third bar of each phrase answers an octave up
      lead(t, deg(n.d, oct + lift), sixteenth * n.len * 1.6, lv);
      const hv2 = layer(0.88);
      if (hv2) lead(t, deg(n.d + 2, oct), sixteenth * n.len * 1.6, hv2, 0.06);
    }
  }

  function tick() {
    if (!st.on) return;
    const now = ac.currentTime;
    if (st.next < now - 0.25) st.next = now + 0.05; // we fell behind (a hidden tab): pick up from here
    scheduleUntil(now + 0.12);
  }

  function scheduleUntil(until) {
    while (st.next < until) {
      const i = st.step % 16;
      // style changes land on a bar line (or the next beat if urgent)
      if (st.pending && (i === 0 || (st.pending.urgent && i % 4 === 0))) {
        apply(st.pending);
        st.pending = null;
        st.step = 0;
      }
      // the intensity drifts towards where the game wants it
      st.intensity += (st.target - st.intensity) * 0.08;
      const warping = st.next < st.warpUntil;
      tone.frequency.setTargetAtTime(st.danger ? 700 : warping ? 2200 : 18000, st.next, 0.15);
      schedule(st.step, st.next);
      st.step += 1;
      if (st.step % 16 === 0) {
        st.bar += 1;
        if (st.bar % 8 === 0) newMotif(); // a new tune every eight bars, so it never loops for too long
      }
      st.next += (60 / st.bpm / 4) * (warping ? 1.7 : 1); // (a Time Warp drags the band right down)
    }
  }

  return {
    // { style, boss, round, roundIdx, urgent } or null to stop
    set(p) {
      if (!p) {
        if (!st.on) return;
        st.on = false;
        bus.gain.setTargetAtTime(0, ac.currentTime, 0.4);
        clearInterval(st.timer);
        st.timer = null;
        return;
      }
      if (!st.on) {
        st.on = true;
        apply(p);
        st.step = 0;
        st.next = ac.currentTime + 0.08;
        bus.gain.cancelScheduledValues(ac.currentTime);
        bus.gain.setTargetAtTime(0.42, ac.currentTime, 0.3);
        st.timer = setInterval(tick, 25);
        return;
      }
      if (st.styleId === p.style && st.lastRound === p.round && st.lastBoss === p.boss) return;
      st.pending = p;
      st.lastRound = p.round;
      st.lastBoss = p.boss;
    },
    intensity(v) {
      st.target = clamp01(v);
    },
    danger(on) {
      st.danger = !!on;
    },
    // the music dips for a moment (a big explosion), then comes back (`hold`: seconds it stays down first)
    duck(amount = 0.6, hold = 0.15) {
      const t = ac.currentTime;
      duckGain.gain.cancelScheduledValues(t);
      duckGain.gain.setValueAtTime(duckGain.gain.value, t);
      duckGain.gain.linearRampToValueAtTime(Math.max(0.05, 1 - amount), t + 0.03);
      duckGain.gain.setTargetAtTime(1, t + hold, 0.35);
    },
    // a Time Warp: slow and muffled for a few seconds
    warp(seconds = 4) {
      st.warpUntil = ac.currentTime + seconds;
    },
    playing: () => st.on,
    // (for recording a demo offline: schedule everything up to a time on the audio clock, without waiting)
    pump(until) {
      if (st.on) scheduleUntil(until);
    },
    now: () => st.next,
    // a note that fits the music right now (so kill pops play in key)
    note(octave = 3) {
      if (!st.on) return null;
      const r = chordDegree();
      return mtof(deg(r + [0, 2, 4, 7][Math.floor(Math.random() * 4)], octave));
    },
    // the step-th note of the scale (kills climb it as your streak grows)
    scaleNote(octave, step) {
      if (!st.on) return null;
      return mtof(deg(chordDegree() + (step % 15), octave));
    },
    // short musical moments, in the current key
    stinger(kind) {
      const t = ac.currentTime + 0.02;
      const root = st.on ? st.key : 60;
      const up = (ms, type, v = 0.12, gap = 0.08, len = 0.3) =>
        ms.forEach((m, i) => {
          osc(type, mtof(m), t + i * gap, len, v, out);
          osc(type, mtof(m), t + i * gap, len, v * 0.35, verbSend);
        });
      if (kind === 'round') up([root + 24, root + 28, root + 31, root + 36], 'triangle', 0.1, 0.07, 0.35);
      if (kind === 'boss') {
        [0, 0.5].forEach((d) => [root - 12, root - 9, root - 5].forEach((m) => osc('sawtooth', mtof(m + 12), t + d, 0.45, 0.07, out)));
        osc('sine', 70, t, 1.2, 0.6, out, { to: 35 });
      }
      if (kind === 'victory') up([root + 24, root + 28, root + 31, root + 36, root + 40, root + 43], 'square', 0.06, 0.09, 0.4);
      if (kind === 'ko') up([root + 31, root + 27, root + 24, root + 19], 'triangle', 0.1, 0.16, 0.4);
      if (kind === 'ascend') [0, 4, 7, 11, 14].forEach((m, i) => osc('triangle', mtof(root + 24 + m), t + i * 0.1, 2.2, 0.08, out));
      if (kind === 'level') up([root + 31, root + 36, root + 40], 'triangle', 0.08, 0.05, 0.25);
    },
  };
}

// a stereo hall: decaying noise, a little different in each ear
export function impulse(ac, seconds) {
  const len = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

function distortionCurve(amount) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}
