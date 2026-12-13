// Eleven little minigames, one per room. Finish one to charge the
// Observation Array (and give your hands something to do while you talk).
// The header is a picture: the task's icon, 2-3 words and a row of pips that light up as you go
// (a ring that fills for the hold tasks). The sentence is the ❔ button and the tooltip.
// A miss shakes the box red and shows ✖ (✖ ↺ when it starts again). Every role sees the same thing.
import { el, clear, replay } from '../util.js';
import { sfx } from '../audio.js';
import { themeInfo } from '../store.js';
import { openModal, closeModal } from './rolecard.js';
import { TASK_LOOK, missText } from './tasklook.js';

export function openTask(taskId, name, onDone) {
  const look = TASK_LOOK[taskId] || TASK_LOOK.vents;
  const tip = look.tip ?? themeInfo().plants;
  const area = el('div', { className: 'task-area' });
  const words = el('b', { className: 'tk-words' }, look.words);
  const pipEls = Array.from({ length: look.pips || 0 }, () => el('i'));
  const pips = pipEls.length ? el('span', { className: 'tk-pips', 'aria-hidden': 'true' }, ...pipEls) : null;
  const ring = look.hold ? el('span', { className: 'tk-ring dial', 'aria-hidden': 'true', style: { '--p': 0 } }) : null;
  const rule = el('p', { className: 'tk-rule', hidden: true }, tip);
  const q = el('button', { type: 'button', className: 'small ghost tk-q', title: tip, 'aria-label': tip, onclick: () => (rule.hidden = !rule.hidden) }, '❔');
  const head = el('h2', { className: 'tk-head', title: `${name}: ${tip}`, 'aria-label': name }, el('span', { className: 'tk-icon' }, look.icon), words, pips, ring, q);
  const box = el('div', { className: 'tk-box' }, head, rule, area);
  openModal(box);
  // what the games call instead of writing sentences (each only touches the page when its value changes)
  let lit = 0;
  let ringAt = '0.00';
  let locked = false; // after ✅: a late key press can't un-light pips or shake the box
  const ui = {
    words: (t) => !locked && (words.textContent = t),
    pips(n) {
      if (n === lit || locked) return;
      lit = n;
      pipEls.forEach((p, i) => p.classList.toggle('on', i < n));
    },
    faces(arr) {
      pips?.classList.add('faces');
      arr.forEach((f, i) => pipEls[i] && (pipEls[i].textContent = f));
    },
    ring(f) {
      const v = Math.max(0, Math.min(1, f)).toFixed(2);
      if (v === ringAt || !ring || locked) return;
      ringAt = v;
      ring.style.setProperty('--p', v);
    },
  };
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    sfx('task');
    ui.pips(pipEls.length);
    ui.ring(1);
    ui.words('✅');
    locked = true;
    const reward = el('div', { className: 'task-reward' });
    clear(area, el('div', { className: 'task-done' }, '✅ Task complete!'), reward);
    // what it did for the Observation Array (the server tells us how full it is now)
    Promise.resolve(onDone()).then((r) => {
      if (!r?.needed || !area.isConnected) return;
      const first = Math.min(1, r.charge / r.needed) * 50;
      const bonus = Math.min(1, Math.max(0, r.charge - r.needed) / r.needed) * 50;
      const bar = el('div', { className: 'task-array' }, el('span'), el('em'), el('b', {}, `${r.charge}/${r.needed}`));
      const line = r.charge >= r.needed * 2
        ? el('div', { className: 'big-line gold' }, '✨ OVERCHARGED! Clue and bonus clue tomorrow')
        : r.charge >= r.needed
          ? el('div', { className: 'big-line' }, '📡 CHARGED! A clue tomorrow, decoded for you')
          : el('div', { className: 'big-line' }, `📡 ${r.needed - r.charge} more for tomorrow's clue`);
      clear(reward, bar, line, r.today >= 2 ? el('div', { className: 'hint' }, `🏅 ${r.today} tasks today: the most gets a secret from ARIA tonight`) : null);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        bar.querySelector('span').style.width = `${first}%`;
        bar.querySelector('em').style.width = `${bonus}%`;
      }));
      if (r.charge >= r.needed) setTimeout(() => sfx('chime'), 500);
    }).catch(() => {});
    setTimeout(() => {
      if (area.isConnected) closeModal();
    }, 2800);
  };
  // a miss: the same buzz as before, the box shakes red, and a ✖ chip (the sentence is its tooltip)
  let badT = 0;
  const fail = (msg, reset = false) => {
    if (finished) return; // (a late press after ✅)
    sfx('buzz');
    replay(box, 'tk-bad');
    clearTimeout(badT);
    badT = setTimeout(() => box.classList.remove('tk-bad'), 600); // (also when reduced motion skips the shake)
    head.querySelector('.tk-miss')?.remove();
    const chip = el('span', { className: 'tk-miss', title: msg, 'aria-label': msg, role: 'status' }, missText(reset));
    words.after(chip);
    setTimeout(() => box.isConnected && chip.remove(), 1200);
  };
  box.addEventListener('animationend', (e) => {
    if (e.target === box && e.animationName === 'tk-shake') box.classList.remove('tk-bad');
  });
  const game = GAMES[taskId] || GAMES.vents;
  const cleanup = game(area, ui, done, fail);
  closeModal.onClose = () => cleanup?.();
}

function canvasGame(area, w, h) {
  const c = el('canvas', { width: w, height: h });
  area.append(c);
  return [c, c.getContext('2d')];
}

function loop(fn) {
  let id;
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (fn(dt, now / 1000) !== false) id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

const GAMES = {
  // Engine: stop the needle in the green zone 3 times. (Friendly: a wide zone,
  // a slow needle, and a miss only costs you one step, not all of them.)
  thrusters(area, ui, done, fail) {
    const [c, g] = canvasGame(area, 420, 140);
    const HALF = 0.13; // the green zone is a quarter of the gauge wide
    let x = 0;
    let dir = 1;
    let hits = 0;
    let zone = 0.6;
    let flash = 0; // >0 flashes the gauge green, <0 red, fading to 0
    const btn = el('button', { className: 'primary big', onclick: press }, 'FIRE ⏎');
    area.append(btn);
    function press() {
      if (Math.abs(x - zone) < HALF) {
        hits++;
        flash = 1;
        sfx('blip');
        // the next zone is somewhere else, so it is never already under the needle
        do zone = 0.2 + Math.random() * 0.6;
        while (Math.abs(zone - x) < 0.25);
        ui.pips(hits);
        if (hits >= 3) done();
      } else {
        hits = Math.max(0, hits - 1);
        flash = -1;
        ui.pips(hits);
        fail(hits ? 'Just missed! Wait for the green and try again.' : 'Missed! Wait for the green and try again.', hits === 0);
      }
    }
    const key = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), press());
    window.addEventListener('keydown', key);
    const stop = loop((dt) => {
      x += dir * dt * (0.4 + hits * 0.08);
      if (x > 1 || x < 0) dir *= -1;
      x = Math.max(0, Math.min(1, x));
      flash -= Math.sign(flash) * dt * 2.5;
      if (Math.abs(flash) < 0.05) flash = 0;
      g.fillStyle = flash > 0 ? `rgb(8, ${16 + 50 * flash | 0}, 32)` : flash < 0 ? `rgb(${16 + 60 * -flash | 0}, 16, 32)` : '#081020';
      g.fillRect(0, 0, 420, 140);
      g.fillStyle = 'rgba(80,255,140,0.45)';
      g.fillRect(20 + (zone - HALF) * 380, 30, HALF * 2 * 380, 80);
      g.strokeStyle = '#6cf0ff';
      g.strokeRect(20, 30, 380, 80);
      g.fillStyle = Math.abs(x - zone) < HALF ? '#ffffff' : '#ff7a3a'; // the needle lights up when it is in the zone
      g.fillRect(20 + x * 380 - 3, 20, 6, 100);
    });
    return () => {
      stop();
      window.removeEventListener('keydown', key);
    };
  },

  // Reactor: repeat the colour sequence.
  core(area, ui, done, fail) {
    const colors = ['#ff3b5c', '#ffd23f', '#6cf0ff', '#7dffa8'];
    const seq = Array.from({ length: 4 }, () => Math.floor(Math.random() * 4));
    let step = 0;
    let showing = true;
    const grid = el('div', { className: 'task-grid', style: { gridTemplateColumns: 'repeat(2, 90px)' } });
    const buttons = colors.map((col, i) => el('button', { className: 'task-btn', style: { background: col, opacity: 0.45 }, onclick: () => press(i) }, ''));
    grid.append(...buttons);
    area.append(grid);
    const flash = (i) => {
      buttons[i].style.opacity = 1;
      sfx('blip');
      setTimeout(() => (buttons[i].style.opacity = 0.45), 350);
    };
    const play = () => {
      showing = true;
      ui.words(TASK_LOOK.core.watch);
      seq.forEach((v, k) => setTimeout(() => flash(v), 600 + k * 650));
      setTimeout(() => {
        showing = false;
        ui.words(TASK_LOOK.core.go);
      }, 600 + seq.length * 650);
    };
    function press(i) {
      if (showing) return;
      flash(i);
      if (seq[step] === i) {
        step++;
        ui.pips(step);
        if (step === seq.length) done();
      } else {
        step = 0;
        ui.pips(0);
        fail('Core destabilising! Watch again.', true);
        setTimeout(play, 700);
      }
    }
    play();
  },

  // Medbay: match pairs of alien samples.
  samples(area, ui, done) {
    const icons = ['🦠', '🧫', '🧬', '👁️'];
    const cards = [...icons, ...icons].sort(() => Math.random() - 0.5);
    const open = [];
    let matched = 0;
    const grid = el('div', { className: 'task-grid', style: { gridTemplateColumns: 'repeat(4, 70px)' } });
    const btns = cards.map((icon, i) => el('button', { className: 'task-btn', onclick: () => flip(i) }, '❔'));
    grid.append(...btns);
    area.append(grid);
    function flip(i) {
      if (open.length === 2 || btns[i].dataset.done || open.includes(i)) return;
      btns[i].textContent = cards[i];
      open.push(i);
      sfx('click');
      if (open.length === 2) {
        const [a, b] = open;
        if (cards[a] === cards[b]) {
          btns[a].dataset.done = btns[b].dataset.done = '1';
          btns[a].classList.add('lit');
          btns[b].classList.add('lit');
          open.length = 0;
          matched++;
          ui.pips(matched);
          sfx('blip');
          if (matched === icons.length) done();
        } else {
          setTimeout(() => {
            btns[a].textContent = btns[b].textContent = '❔';
            open.length = 0;
          }, 700);
        }
      }
    }
  },

  // Hydroponics: water the wilting plants.
  plants(area, ui, done) {
    let watered = 0;
    const grid = el('div', { className: 'task-grid', style: { gridTemplateColumns: 'repeat(3, 80px)' } });
    const btns = Array.from({ length: 6 }, (_, i) => el('button', { className: 'task-btn', onclick: () => water(i) }, '🥀'));
    grid.append(...btns);
    area.append(grid);
    function water(i) {
      if (btns[i].dataset.ok) return;
      btns[i].dataset.ok = '1';
      btns[i].textContent = '🌸';
      sfx('pop');
      watered++;
      ui.pips(watered);
      if (watered === 6) done();
    }
  },

  // Comms: tune the slider until the waves match.
  signal(area, ui, done) {
    const [c, g] = canvasGame(area, 420, 160);
    const target = 0.2 + Math.random() * 0.6;
    const slider = el('input', { type: 'range', min: 0, max: 1, step: 0.001, value: Math.random() < 0.5 ? 0 : 1, style: { width: '400px', maxWidth: '100%' } });
    area.append(slider);
    let held = 0;
    const HOLD = TASK_LOOK.signal.hold;
    return loop((dt, t) => {
      const v = Number(slider.value);
      g.fillStyle = '#050a14';
      g.fillRect(0, 0, 420, 160);
      const wave = (freq, color, offset) => {
        g.strokeStyle = color;
        g.lineWidth = 3;
        g.beginPath();
        for (let x = 0; x <= 420; x += 4) {
          const y = 80 + Math.sin(x * (0.02 + freq * 0.06) + t * 3) * 45 + offset;
          x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
        }
        g.stroke();
      };
      wave(target, 'rgba(255,255,255,0.35)', 0);
      wave(v, '#7dffa8', 0);
      if (Math.abs(v - target) < 0.02) {
        held += dt;
        ui.ring(held / HOLD); // the header ring fills while you hold
        if (held > HOLD) {
          done();
          return false;
        }
      } else {
        held = 0;
        ui.ring(0);
      }
    });
  },

  // Navigation: click the stars in order.
  course(area, ui, done, fail) {
    const [c, g] = canvasGame(area, 420, 260);
    const stars = Array.from({ length: 6 }, () => ({ x: 30 + Math.random() * 360, y: 30 + Math.random() * 200 }));
    let next = 0;
    const draw = () => {
      g.fillStyle = '#050816';
      g.fillRect(0, 0, 420, 260);
      g.strokeStyle = '#58ffd0';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < next; i++) (i === 0 ? g.moveTo : g.lineTo).call(g, stars[i].x, stars[i].y);
      g.stroke();
      stars.forEach((s, i) => {
        g.fillStyle = i < next ? '#58ffd0' : '#fff';
        g.beginPath();
        g.arc(s.x, s.y, 9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#000';
        g.font = '15px VT323, monospace';
        g.textAlign = 'center';
        g.fillText(i + 1, s.x, s.y + 4);
      });
    };
    draw();
    c.addEventListener('pointerdown', (e) => {
      const r = c.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 420;
      const y = ((e.clientY - r.top) / r.height) * 260;
      const hit = stars.findIndex((s) => Math.hypot(s.x - x, s.y - y) < 16);
      if (hit === next) {
        next++;
        ui.pips(next);
        sfx('blip');
        draw();
        if (next === stars.length) done();
      } else if (hit >= 0) {
        next = 0;
        ui.pips(0);
        draw();
        fail('Wrong star! The course resets.', true);
      }
    });
  },

  // Galley: add the ingredients in recipe order.
  noodles(area, ui, done, fail) {
    const all = ['🍜', '🥚', '🌶️', '🧄', '🍄', '🦐'];
    const recipe = [...all].sort(() => Math.random() - 0.5).slice(0, 4);
    let step = 0;
    ui.faces(recipe); // the recipe is the pips: big ingredients, in order (lit ones get a ✅)
    const grid = el('div', { className: 'task-grid', style: { gridTemplateColumns: 'repeat(3, 80px)' } });
    grid.append(...all.map((ing) => el('button', { className: 'task-btn', onclick: () => add(ing) }, ing)));
    area.append(grid);
    function add(ing) {
      if (ing === recipe[step]) {
        step++;
        sfx('pop');
        ui.pips(step);
        if (step === recipe.length) done();
      } else {
        step = 0;
        ui.pips(0);
        fail('Yuck! That\'s not next. Start the pot again.', true);
      }
    }
  },

  // Cargo: catch the hamsters as they pop out of crates.
  hamsters(area, ui, done) {
    let caught = 0;
    const grid = el('div', { className: 'task-grid', style: { gridTemplateColumns: 'repeat(3, 80px)' } });
    const btns = Array.from({ length: 9 }, (_, i) => el('button', { className: 'task-btn', onclick: () => grab(i) }, '📦'));
    grid.append(...btns);
    area.append(grid);
    let active = -1;
    const timer = setInterval(() => {
      if (active >= 0) btns[active].textContent = '📦';
      active = Math.floor(Math.random() * 9);
      btns[active].textContent = '🐹';
    }, 800);
    function grab(i) {
      if (i !== active) return;
      btns[i].textContent = '✅';
      active = -1;
      caught++;
      sfx('pop');
      ui.pips(caught);
      if (caught >= 6) {
        clearInterval(timer);
        done();
      }
    }
    return () => clearInterval(timer);
  },

  // Observation: move the reticle onto the star.
  telescope(area, ui, done) {
    const [c, g] = canvasGame(area, 360, 240);
    const target = { x: 40 + Math.random() * 280, y: 40 + Math.random() * 160 };
    const ret = { x: 180, y: 120 };
    let held = 0;
    const HOLD = TASK_LOOK.telescope.hold;
    const pad = el('div', { className: 'row' }, ...[['⬅️', -1, 0], ['⬆️', 0, -1], ['⬇️', 0, 1], ['➡️', 1, 0]].map(([l, dx, dy]) => el('button', { onclick: () => { ret.x += dx * 12; ret.y += dy * 12; } }, l)));
    area.append(pad);
    let dragging = false;
    c.addEventListener('pointerdown', () => (dragging = true));
    window.addEventListener('pointerup', () => (dragging = false));
    c.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const r = c.getBoundingClientRect();
      ret.x = ((e.clientX - r.left) / r.width) * 360;
      ret.y = ((e.clientY - r.top) / r.height) * 240;
    });
    return loop((dt, t) => {
      g.fillStyle = '#02030a';
      g.fillRect(0, 0, 360, 240);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.fillRect((i * 97) % 360, (i * 61) % 240, 1.5, 1.5);
      }
      g.fillStyle = Math.sin(t * 6) > 0 ? '#ffd27a' : '#806020';
      g.beginPath();
      g.arc(target.x, target.y, 5, 0, Math.PI * 2);
      g.fill();
      const on = Math.hypot(ret.x - target.x, ret.y - target.y) < 10;
      g.strokeStyle = on ? '#7dffa8' : '#6cf0ff'; // the reticle turns green on the star
      g.lineWidth = 2;
      g.beginPath();
      g.arc(ret.x, ret.y, 22, 0, Math.PI * 2);
      g.moveTo(ret.x - 30, ret.y);
      g.lineTo(ret.x + 30, ret.y);
      g.moveTo(ret.x, ret.y - 30);
      g.lineTo(ret.x, ret.y + 30);
      g.stroke();
      if (on) {
        held += dt;
        ui.ring(held / HOLD);
        if (held > HOLD) {
          done();
          return false;
        }
      } else {
        held = 0;
        ui.ring(0);
      }
    });
  },

  // Airlock: mash the purge button.
  vents(area, ui, done) {
    let pressure = 0;
    const bar = el('div', { style: { width: '320px', height: '22px', borderRadius: '11px', background: '#111a2a', overflow: 'hidden', border: '1px solid #345' } });
    const fill = el('div', { style: { height: '100%', width: '0%', background: 'linear-gradient(90deg,#ffb547,#ff3b5c)' } });
    bar.append(fill);
    const btn = el('button', { className: 'danger big', onclick: () => { pressure += 0.08; sfx('click'); } }, '💨 PURGE');
    area.append(bar, btn);
    return loop((dt) => {
      pressure = Math.max(0, pressure - dt * 0.18);
      fill.style.width = `${Math.min(100, pressure * 100)}%`;
      ui.pips(Math.min(5, Math.floor(pressure * 5)));
      if (pressure >= 1) {
        done();
        return false;
      }
    });
  },

  // Quarters: feed the ship cat.
  cat(area, ui, done, fail) {
    let fed = 0;
    const catBtn = el('button', { className: 'task-btn', style: { fontSize: '3rem', width: '120px', height: '120px', position: 'relative' }, onclick: feed }, '😾');
    area.append(catBtn);
    function feed() {
      if (Math.random() < 0.25) {
        catBtn.style.transform = `translateX(${(Math.random() - 0.5) * 120}px)`;
        fail('The cat dodged! Rude.'); // (the same buzz as before, plus the red shake)
        return;
      }
      fed++;
      sfx('pop');
      catBtn.textContent = fed >= 5 ? '😻' : ['😾', '🙀', '😼', '😺', '😸'][fed];
      ui.pips(fed);
      if (fed >= 5) done();
    }
  },
};
