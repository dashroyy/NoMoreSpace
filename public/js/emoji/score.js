// The Emojii Game 2: the adaptive soundtrack. A little band made of Web Audio synths that plays live and follows the
// game: every round is in a new key and a little faster, layers (drums, bass, chords, arpeggios, a melody) come in as
// the action heats up, bosses get their own darker theme, the Sweaty Aubergine gets a wobbly one, the break is chill,
// and when you are down to your last heart the music goes muffled and a heartbeat thumps underneath.
//
// It is a step sequencer: 16 steps a bar, scheduled a moment ahead on the audio clock so the timing never wobbles.

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};

// Each style: a tempo, a scale, a chord progression (scale degrees, one chord per bar) and how the drums go.
// `kick`/`snare`/`hat` are 16-step patterns (x = hit, o = soft hit).
const STYLES = {
  intro: { bpm: 104, scale: 'major', prog: [0, 3], drums: 'none', bassEvery: 8 },
  wave: { bpm: 112, scale: 'major', prog: [0, 4, 5, 3], drums: 'pop', bassEvery: 2 },
  dark: { bpm: 118, scale: 'minor', prog: [0, 5, 2, 6], drums: 'pop', bassEvery: 2 },
  boss: { bpm: 132, scale: 'minor', prog: [0, 0, 5, 6], drums: 'four', bassEvery: 1 },
  final: { bpm: 140, scale: 'phrygian', prog: [0, 1, 0, 6], drums: 'four', bassEvery: 1, wobble: true },
  break: { bpm: 86, scale: 'major', prog: [0, 3, 5, 4], drums: 'soft', bassEvery: 4, chill: true },
};
const DRUMS = {
  none: { kick: '', snare: '', hat: '' },
  soft: { kick: 'x.........x.....', snare: '....o.......o...', hat: '..o...o...o...o.' },
  pop: { kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
  four: { kick: 'x...x...x...x...', snare: '....x.......x..o', hat: 'xoxoxoxoxoxoxoxo' },
};
// a new key for every round (MIDI note of the root, low): it climbs as the game goes on
const KEYS = [48, 50, 52, 53, 55, 51];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createScore(ac, out) {
  // ---- the mixing desk ----
  const bus = ac.createGain(); // everything musical
  bus.gain.value = 0;
  const tone = ac.createBiquadFilter(); // muffles the whole band when you are nearly dead
  tone.type = 'lowpass';
  tone.frequency.value = 18000;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.ratio.value = 6;
  comp.attack.value = 0.004;
  bus.connect(tone).connect(comp).connect(out);
  // an echo for the lead and the arpeggios
  const delay = ac.createDelay(1);
  const fb = ac.createGain();
  fb.gain.value = 0.32;
  const wet = ac.createGain();
  wet.gain.value = 0.28;
  delay.connect(fb).connect(delay);
  delay.connect(wet).connect(bus);
  // a short noise buffer for drums
  const noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const st = {
    on: false,
    style: STYLES.intro,
    styleId: 'intro',
    key: KEYS[0],
    pending: null, // a change of style waiting for the next bar (or beat)
    step: 0,
    bar: 0,
    next: 0,
    intensity: 0.2,
    target: 0.2,
    danger: false,
    motif: [],
    seed: 1,
    timer: null,
  };

  // ---- instruments (each schedules itself at time t) ----
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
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
  const kick = (t, v = 1) => osc('sine', 150, t, 0.28, 0.9 * v, bus, { to: 42 });
  const snare = (t, v = 1) => {
    noise(t, 0.16, 0.38 * v, 'bandpass', 1900);
    osc('triangle', 190, t, 0.09, 0.25 * v, bus, { to: 140 });
  };
  const hat = (t, v = 1) => noise(t, 0.035, 0.13 * v, 'highpass', 8000);
  const clap = (t, v = 1) => [0, 0.012, 0.024].forEach((d) => noise(t + d, 0.07, 0.22 * v, 'bandpass', 1300));
  function bass(t, m, dur, v) {
    const o = ac.createOscillator();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    o.type = 'sawtooth';
    o.frequency.value = mtof(m);
    f.type = 'lowpass';
    f.Q.value = 6;
    const open = 300 + st.intensity * 1400;
    if (st.style.wobble) {
      // the Sweaty Aubergine's wobble: the filter opens and shuts in time
      const beat = 60 / st.style.bpm;
      for (let i = 0; i <= 4; i++) f.frequency.setValueAtTime(i % 2 ? 2200 : 260, t + (i * beat) / 4);
    } else {
      f.frequency.setValueAtTime(open * 1.8, t);
      f.frequency.exponentialRampToValueAtTime(open * 0.5, t + dur);
    }
    env(g, t, 0.01, 0.34 * v, dur);
    o.connect(f).connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
  function pad(t, notes, dur, v) {
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = st.style.chill ? 1400 : 900 + st.intensity * 1600;
    f.connect(bus);
    for (const m of notes) {
      for (const d of [-7, 7]) {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = d;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.045 * v, t + Math.min(0.5, dur * 0.3));
        g.gain.setValueAtTime(0.045 * v, t + dur * 0.8);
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
  function lead(t, m, dur, v) {
    const g = ac.createGain();
    const o = ac.createOscillator();
    const vib = ac.createOscillator();
    const vg = ac.createGain();
    o.type = st.styleId === 'boss' || st.styleId === 'final' ? 'sawtooth' : 'triangle';
    o.frequency.value = mtof(m);
    vib.frequency.value = 5.5;
    vg.gain.value = 4;
    vib.connect(vg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.11 * v, t + 0.02);
    g.gain.setValueAtTime(0.11 * v, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 3200;
    o.connect(f).connect(g);
    g.connect(bus);
    g.connect(delay);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.05);
    vib.stop(t + dur + 0.05);
  }

  // ---- harmony ----
  function scale() {
    return SCALES[st.style.scale];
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
    st.style = STYLES[p.style] || STYLES.wave;
    st.key = KEYS[(p.round || 0) % KEYS.length] + (p.style === 'boss' ? -3 : 0);
    st.bpm = st.style.bpm + (p.style === 'wave' || p.style === 'dark' ? (p.roundIdx || 0) * 6 : 0);
    st.seed = 7 + (p.round || 0) * 31 + p.style.length * 13;
    st.bar = 0;
    st.lastRound = p.round;
    newMotif();
  }

  function layer(threshold) {
    // how loud a layer is at the current intensity: it fades in over a short range above its threshold
    return clamp01((st.intensity - threshold) / 0.12);
  }

  function schedule(step, t) {
    const s = st.style;
    const dr = DRUMS[s.drums];
    const sixteenth = 60 / st.bpm / 4;
    const i = step % 16;
    // drums come in with the intensity
    const kv = s.drums === 'soft' ? 0.6 : layer(0.12);
    if (dr.kick[i] === 'x' && kv) kick(t, kv);
    if (st.intensity > 0.85 && s.drums === 'pop' && i === 14) kick(t, 0.7);
    const sv = layer(0.4) || (s.drums === 'soft' ? 0.5 : 0);
    if (dr.snare[i] !== '.' && dr.snare[i] && sv) (s.chill ? snare : st.intensity > 0.75 && i % 8 === 4 ? clap : snare)(t, (dr.snare[i] === 'o' ? 0.5 : 1) * sv);
    const hv = layer(0.28) || (s.drums === 'soft' ? 0.6 : 0);
    if (dr.hat[i] !== '.' && dr.hat[i] && hv) hat(t, (dr.hat[i] === 'o' ? 0.5 : 1) * hv);
    if (st.intensity > 0.8 && i % 2 === 1 && s.drums !== 'soft') hat(t, 0.35);
    // the low heartbeat when you are on your last heart
    if (st.danger && (i === 0 || i === 3)) osc('sine', 70, t, 0.18, i ? 0.5 : 0.8, out, { to: 45 });
    // chords: a pad every bar
    if (i === 0) pad(t, chordNotes(1), sixteenth * 16, s.chill ? 1 : 0.6 + 0.4 * (1 - st.intensity));
    // bass
    const r = chordDegree();
    const every = st.intensity > 0.6 && s.bassEvery > 1 ? s.bassEvery / 2 : s.bassEvery;
    if (i % Math.max(1, every * 2) === 0) {
      const octaveJump = st.intensity > 0.7 && i % 8 === 6 ? 12 : 0;
      bass(t, deg(r, 0) + octaveJump, sixteenth * Math.max(1, every * 2) * 0.9, 0.7 + st.intensity * 0.3);
    }
    // arpeggio
    const av = layer(s.chill ? 0 : 0.55);
    if (av && (s.chill ? i % 4 === 2 : true)) {
      const notes = chordNotes(2);
      const pattern = [0, 1, 2, 1, 2, 3, 2, 1];
      pluck(t, notes[pattern[i % 8] % notes.length], av * (i % 4 === 0 ? 1 : 0.7), s.chill ? 'triangle' : 'square');
    }
    // melody
    const lv = layer(s.chill ? 0.1 : 0.7);
    const n = st.motif[i];
    if (lv && n && (st.bar % 4 !== 3 || i < 8)) lead(t, deg(n.d + (st.bar % 2 ? 0 : 0), 2), sixteenth * n.len * 1.6, lv);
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
      tone.frequency.setTargetAtTime(st.danger ? 700 : 18000, st.next, 0.15);
      schedule(st.step, st.next);
      st.step += 1;
      if (st.step % 16 === 0) {
        st.bar += 1;
        if (st.bar % 8 === 0) newMotif(); // a new tune every eight bars, so it never loops for too long
      }
      st.next += 60 / st.bpm / 4;
    }
  }

  return {
    // { style: intro|wave|dark|boss|final|break, round, roundIdx, urgent } or null to stop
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
      if (st.styleId === p.style && st.lastRound === p.round) return;
      st.pending = p;
      st.lastRound = p.round;
    },
    intensity(v) {
      st.target = clamp01(v);
    },
    danger(on) {
      st.danger = !!on;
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
    // short musical moments, in the current key
    stinger(kind) {
      const t = ac.currentTime + 0.02;
      const root = st.on ? st.key : 60;
      const up = (ms, type, v = 0.12, gap = 0.08, len = 0.3) => ms.forEach((m, i) => osc(type, mtof(m), t + i * gap, len, v, out));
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
