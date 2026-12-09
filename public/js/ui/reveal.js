// The end-game cinematic: everyone's suit comes off to reveal their true
// character, then ARIA replays every night and day from the ship's black box.
import * as THREE from 'three';
import { $, el, clear, toast } from '../util.js';
import { store, send, themeInfo } from '../store.js';
import { sfx, setAmbient } from '../audio.js';
import { Avatar, makeTextSprite } from '../world/avatar.js';
import { buildRoleModel, animateRoleModel, poseRole } from '../world/models.js';
import { paintDoom } from '../world/sky.js';
import { seasonTable } from './party.js';
import { openShareCard } from './sharecard.js';

const TEAM_COLOR = { crew: 0x6cf0ff, infiltrators: 0xff3b5c };

export class Reveal {
  constructor(world) {
    this.world = world;
    this.running = false;
    $('reveal-skip').addEventListener('click', () => this.skip());
    $('reveal-speed').addEventListener('click', () => {
      this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
      $('reveal-speed').textContent = `⏩ ${this.speed}×`;
    });
  }

  start(state) {
    this.stop();
    this.state = state;
    this.speed = 1;
    $('reveal-speed').textContent = '⏩ 1×';
    this.running = true;
    this.world.paused = true;
    $('reveal').hidden = false;
    $('reveal-summary').hidden = true;
    $('reveal-bubble').hidden = true;
    this.buildScene();
    this.steps = this.buildTimeline();
    this.stepIndex = -1;
    this.stepTime = 0;
    this.clock = new THREE.Clock();
    this.time = 0;
    setAmbient('night');
    this.nextStep();
    const frame = () => {
      if (!this.running) return;
      requestAnimationFrame(frame);
      this.update(this.clock.getDelta());
    };
    requestAnimationFrame(frame);
  }

  stop() {
    this.running = false;
    this.world.paused = false;
    $('reveal').hidden = true;
    if (this.scene) this.scene.traverse((o) => o.geometry?.dispose?.());
    this.scene = null;
  }

  skip() {
    if (!this.steps) return;
    this.stepIndex = this.steps.length - 2;
    this.nextStep();
  }

  // ---------------------------------------------------------------------------
  // Scene
  // ---------------------------------------------------------------------------

  buildScene() {
    const s = this.state;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02020a);
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
    this.camPos = new THREE.Vector3(0, 9, 18);
    this.camLook = new THREE.Vector3(0, 1, 0);
    this.camWantPos = this.camPos.clone();
    this.camWantLook = this.camLook.clone();

    scene.add(new THREE.HemisphereLight(0x9aa8ff, 0x200a20, 0.9));
    this.key = new THREE.SpotLight(0xffffff, 120, 60, 0.5, 0.5, 1.2);
    this.key.position.set(0, 16, 6);
    scene.add(this.key);
    scene.add(this.key.target);
    this.redLight = new THREE.PointLight(0xff2244, 0, 40);
    this.redLight.position.set(0, 6, -6);
    scene.add(this.redLight);

    // stage
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(12, 12.5, 0.4, 64), new THREE.MeshStandardMaterial({ color: 0x0c0f1e, metalness: 0.6, roughness: 0.4 }));
    stage.position.y = -0.2;
    scene.add(stage);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(12, 0.08, 8, 96), new THREE.MeshStandardMaterial({ color: 0x7f6bff, emissive: 0x7f6bff, emissiveIntensity: 2 }));
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);

    // stars
    const pts = new Float32Array(3000);
    for (let i = 0; i < 1000; i++) {
      const r = 90 + Math.random() * 60;
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * Math.PI - Math.PI / 2;
      pts.set([Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r * 0.6 + 10, Math.sin(a) * Math.cos(b) * r], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.6 })));

    // the black hole looming behind the stage
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    this.holeCanvas = c;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.holeTex = tex;
    this.hole = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    this.hole.position.set(0, -2, -70);
    scene.add(this.hole);
    this.holeSize = 0.5;
    this.paintHole();

    // the cast, in seat order
    const players = s.players;
    const n = players.length;
    const R = Math.max(4.5, n * 0.62);
    this.R = R;
    this.cast = new Map();
    const setup = s.history.find((h) => h.k === 'setup') || { roles: {}, believed: {} };
    players.forEach((p, i) => {
      const a = Math.PI / 2 + (i / n) * Math.PI * 2;
      const pos = new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R * 0.75);
      const avatar = new Avatar({ look: p.cosmetics, name: p.name, suits: store.data.suits, visors: store.data.visors });
      avatar.root.position.copy(pos);
      avatar.root.lookAt(0, 0, 4);
      avatar.addedTo(scene);
      const finalRole = p.role;
      const startRole = setup.roles[p.id] || finalRole;
      const model = buildRoleModel(startRole, store.data.suits[p.cosmetics.suit]);
      model.position.copy(pos);
      model.rotation.copy(avatar.root.rotation);
      model.visible = false;
      scene.add(model);
      const team = store.data.types[store.data.roles[finalRole].type].team;
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 32), new THREE.MeshBasicMaterial({ color: TEAM_COLOR[team], transparent: true, opacity: 0, side: THREE.DoubleSide }));
      halo.rotation.x = -Math.PI / 2;
      halo.position.copy(pos).setY(0.03);
      scene.add(halo);
      this.cast.set(p.id, { p, avatar, model, halo, pos, team, startRole, finalRole, believed: setup.believed?.[p.id], revealed: false, dead: false, flyT: null });
    });
    this.fx = [];
  }

  paintHole() {
    const g = this.holeCanvas.getContext('2d');
    g.clearRect(0, 0, 1024, 1024);
    paintDoom(g, 512, 512, 90 * this.holeSize + 40, this.time || 0, this.state?.script);
    this.holeTex.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // Timeline
  // ---------------------------------------------------------------------------

  buildTimeline() {
    const s = this.state;
    const R = store.data.roles;
    const name = (id) => this.cast.get(id)?.p.name || 'someone';
    const roleName = (id) => R[id]?.name || id;
    const steps = [];
    const say = (text, opts = {}) => steps.push({ dur: opts.dur || 3, caption: text, ...opts });

    steps.push({ dur: 3.2, chapter: 'THE TRUTH', caption: 'Every mask comes off. Here is what really happened aboard…', overview: true, enter: () => sfx('doom') });

    // Unmasking
    for (const [id, c] of this.cast) {
      const r = R[c.startRole];
      const drunkNote = c.startRole === 'drunk' && c.believed ? ` They thought they were the ${roleName(c.believed)}… but they were the Space Drunk the whole time! 🍾` : '';
      // what they told the crew: caught lying, or honest all along
      const claimed = s.claims?.[id]?.role;
      const lied = claimed && claimed !== c.startRole && !(c.startRole === 'drunk' && claimed === c.believed);
      const claimNote = !claimed || drunkNote ? '' : lied ? `  🤥 They claimed ${R[claimed]?.icon || ''} ${roleName(claimed)}!` : '  ✅ Just as they claimed.';
      steps.push({
        dur: lied ? 2.6 : 1.6,
        focus: id,
        caption: `${c.p.name} was ${r.type === 'parasite' ? '' : 'the '}${r.name}! ${r.icon}${drunkNote}${claimNote}`,
        enter: () => { this.unmask(id); if (lied) setTimeout(() => { sfx('buzz'); this.cast.get(id)?.avatar.pop('🤥 LIAR!', '#ff5a7a', 60); }, 700); },
      });
    }

    // Night & day chapters
    for (const ch of s.history) {
      if (ch.k === 'night') {
        steps.push({ dur: 2.2, chapter: `NIGHT ${ch.n}`, caption: '', overview: true, enter: () => { sfx('night'); this.lighting('night'); } });
        for (const e of ch.events) {
          const step = this.nightEvent(e, name, roleName);
          if (step) steps.push(step);
        }
        if (ch.story) steps.push({ dur: 4.2, bubble: ch.story, caption: '', overview: true });
        for (const d of ch.deaths || []) steps.push({ dur: 2.4, focus: d.id, caption: d.cause === 'burst' ? `🦠 ${name(d.id)} burst in a cloud of glowing spores.` : `💀 ${name(d.id)} did not wake up.`, enter: () => this.kill(d.id, d.anim) });
      }
      if (ch.k === 'day') {
        const interesting = ch.events.filter((e) => ['nomination', 'execute', 'shot', 'sentinel', 'become-parasite', 'story', 'system', 'net', 'jam', 'mastermind', 'pie', 'hexed', 'spores', 'shield', 'recruited', 'jackpot', 'poisoned', 'leech-hold', 'star', 'rigged', 'fool', 'showboat', 'heartbreak', 'hero'].includes(e.k) && !(e.k === 'nomination' && e.result === 'safe' && e.votes < 2));
        if (!interesting.length) continue;
        steps.push({ dur: 2, chapter: `DAY ${ch.n}`, caption: '', overview: true, enter: () => { sfx('dawn'); this.lighting('day'); } });
        for (const e of interesting) {
          const step = this.dayEvent(e, name, roleName);
          if (step) steps.push(step);
        }
      }
    }

    // Finale
    const crewWon = s.winner === 'crew';
    steps.push({
      dur: 6,
      chapter: crewWon ? themeInfo(s.script).shareCrew : themeInfo(s.script).shareEvil,
      chapterClass: crewWon ? 'win-crew' : 'win-evil',
      caption: s.winReason || '',
      overview: true,
      finale: true,
      enter: () => this.finale(crewWon),
    });
    steps.push({ dur: 9999, summary: true, overview: true, enter: () => this.showSummary() });
    return steps;
  }

  nightEvent(e, name, roleName) {
    const R = store.data.roles;
    const role = (id) => this.cast.get(id)?.startRole;
    switch (e.k) {
      case 'hallucinate':
        return { dur: 2.8, focus: e.a, beam: [e.a, e.t, 0xff8fd8], caption: `🤡 ${name(e.a)} the Holo-Jester made ${name(e.t)} see things that weren't there${e.works === false ? '… but the projector was glitched.' : '. (Definitely Real Dave says hi.)'}`, enter: () => sfx('pop') };
      case 'hack':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0x39ff6b], caption: `💻 ${name(e.a)} the Hacker glitched ${name(e.t)}'s systems.`, enter: () => sfx('zap') };
      case 'protect': {
        const drunk = role(e.a) === 'drunk';
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0x7dffb0], caption: `💉 ${name(e.a)}${drunk ? ' (the Space Drunk, playing doctor)' : ' the Medic'} watched over ${name(e.t)}${e.works ? '.' : '… but the medicine was fake.'}`, enter: () => sfx('chime') };
      }
      case 'kill': {
        const text = {
          died: `🦑 The Parasite (${name(e.a)}) slithered out of the vents and took ${name(e.t)}.`,
          protected: `🦑 The Parasite (${name(e.a)}) lunged at ${name(e.t)}… but the Medic's shield held!`,
          marine: `🦑 The Parasite (${name(e.a)}) bit the Marine ${name(e.t)}. Far too crunchy.`,
          glitched: `🦑 The Parasite (${name(e.a)}) tried to hunt, but its systems were glitched!`,
          starpass: `🦑 The Parasite (${name(e.a)}) turned on ITSELF… and leapt into ${name(e.to)}!`,
          bounced: `🦑 The Parasite went for First Officer ${name(e.t)}, who dodged. ${name(e.victim)} died instead!`,
          'bounced-safe': `🦑 The Parasite went for First Officer ${name(e.t)}, who dodged it entirely!`,
          tamed: `🦁 The Parasite (${name(e.a)}) crept out to hunt, but ${name(e.by)} the Lion Tamer cracked the whip and stopped it cold!`,
          net: `🦑 The Parasite (${name(e.a)}) struck at ${name(e.t)}... and the Acrobat's safety net caught them! 🤸`,
          shield: `🗡️ The Head Traitor (${name(e.a)}) struck at ${name(e.t)}... but a Shield held!`,
          hop: `🪺 The Cuckoo (${name(e.a)}) laid its egg in ${name(e.to)}, and died in the hatching!`,
          strongman: `🦑 The Parasite (${name(e.a)}) went for ${name(e.t)}... but the Strongman next door would not let it! 🏋️`,
          forged: `🦑 The Parasite (${name(e.a)}) struck at ${name(e.t)}... and the Blacksmith's forged Shield held! ⚒️`,
          charge: `🌀 The Singularity (${name(e.a)}) took nobody tonight... it was CHARGING UP.`,
          latch: `🩸 The Leech (${name(e.a)}) latched onto ${name(e.t)}'s spine.`,
          wheel: `🎰 The Jackpot (${name(e.a)}) put ${(e.picks || []).map(name).join(', ')} on the wheel!`,
          poison: `☠️ The Poisoner (${name(e.a)}) slipped something into ${name(e.t)}'s glass...`,
          bite: `🧛 The Count (${name(e.a)}) sank its fangs into ${name(e.t)}...`,
        }[e.result]?.replace('🦑 The Parasite', R[role(e.a)]?.type === 'parasite' && role(e.a) !== 'parasite' ? `${R[role(e.a)].icon} ${R[role(e.a)].name}` : '🦑 The Parasite');
        if (!text) return null;
        return { dur: 3, focus: e.a, beam: [e.a, e.result === 'starpass' || e.result === 'hop' ? e.to || e.a : e.t, 0xc77dff], caption: text, enter: () => sfx('death') };
      }
      case 'info': {
        const r = R[e.role];
        const who = this.cast.get(e.a);
        const drunk = who?.startRole === 'drunk';
        const mirror = this.state.history.find((h) => h.k === 'setup' && Object.values(h.roles).includes('reflection'));
        const verdict = e.role === 'conspiracy' ? (e.truthful ? '✔ a lucky tip!' : '✘ a wrong tip: that is how it goes') : e.role === 'pickpocket' ? (e.truthful ? '✔ a perfect copy' : '✘ nothing but lint (glitched)') : e.truthful ? '✔ TRUE' : drunk ? '✘ FALSE (they were the Space Drunk)' : mirror && R[who?.startRole]?.type === 'crew' ? '✘ FALSE (the Reflection\'s mirror lies!)' : e.sick ? '✘ FALSE (they were infected)' : '✘ FALSE (glitched by the Hacker)';
        return { dur: 3, focus: e.a, caption: `${r.icon} ${name(e.a)} the ${r.name} learned: “${e.text}” — ${verdict}`, enter: () => sfx(e.truthful ? 'blip' : 'buzz') };
      }
      case 'heartbreak':
        return { dur: 3, focus: e.t, beam: [e.id, e.t, 0xff6bd6], caption: `💘 ${name(e.id)} the Heartthrob died, and ${name(e.t)} was heartbroken: their ability never worked again.`, enter: () => sfx('death') };
      case 'grief':
        return { dur: 3, focus: e.a, beam: [e.t, e.a, 0xb0b8d0], caption: `🧓 ${name(e.t)} died, and ${name(e.a)} the Mentor died of a broken heart.`, enter: () => sfx('death') };
      case 'rig':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0xff7a1a], caption: `🔧 ${name(e.a)} the Airlock Tech rigged the hatch for ${name(e.t)}${e.works ? '.' : '... but fumbled the wires.'}`, enter: () => sfx('zap') };
      case 'mutate':
        return e.works ? { dur: 2.8, focus: e.t, beam: [e.a, e.t, 0x7dff3a], caption: `🧪 ${name(e.a)} the Mutagen made ${name(e.t)}'s fever boil over!`, enter: () => sfx('death') } : null;
      case 'forge':
        return e.works ? { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0xffc233], caption: `⚒️ ${name(e.a)} the Blacksmith forged a Shield for ${name(e.t)}.`, enter: () => sfx('chime') } : null;
      case 'avenge':
        return { dur: 3, focus: e.a, beam: [e.a, e.t, 0xb0102a], caption: `🗡️ ${name(e.a)} the Avenger came for ${name(e.t)}${e.result === 'died' ? '.' : '... but they were protected!'}`, enter: () => sfx(e.result === 'died' ? 'death' : 'chime') };
      case 'spit':
        return { dur: 3, focus: e.t, beam: [e.a, e.t, 0xff7a2a], caption: `🔥 The Fire Eater coughed... and spat ${name(e.t)} back out, ALIVE!`, enter: () => { sfx('fanfare'); this.revive?.(e.t); } };
      case 'husk-rise':
        return { dur: 3.2, focus: e.id, caption: `🧟 ${name(e.id)} the Husk got back up!`, enter: () => { sfx('doom'); this.revive?.(e.id); } };
      case 'recruited':
        return e.bite ? { dur: 3.2, focus: e.t, beam: [e.a, e.t, 0xb0102a], caption: `🧛 ${name(e.t)} rose as a TRAITOR!`, enter: () => { sfx('death'); this.transform(e.t, 'recruit'); } } : null;
      case 'blackbox':
        return { dur: 3, focus: e.a, beam: [e.a, e.t, 0xffb547], caption: `📼 ${name(e.a)}'s Black Box flickered: “${e.text}” ${e.truthful ? '✔' : '✘ (false)'}`, enter: () => sfx('blip') };
      case 'become-parasite':
        return { dur: 3, focus: e.a, caption: e.cause === 'succession' ? `🦇 With the Head Traitor gone, ${name(e.a)} takes the cloak!` : `🥚 ${name(e.a)} became the new ${(e.role && R[e.role]?.name) ? R[e.role].name.replace(/^The /, '') : themeInfo(this.state.script).demonName.replace(/^The /, '')}!`, enter: () => this.transform(e.a) };
      case 'recruit': {
        const text = {
          offered: `✉️ ${name(e.a)} the Recruiter slid a black envelope under ${name(e.t)}'s door.`,
          loyal: `✉️ ${name(e.a)} the Recruiter tried to recruit ${name(e.t)}... a Loyalist, who tore it up!`,
          glitched: `✉️ ${name(e.a)} the Recruiter tried to send an offer, but their systems were glitched.`,
          invalid: `✉️ ${name(e.a)} the Recruiter's offer found nobody to take it.`,
        }[e.result];
        return { dur: 3, focus: e.a, beam: e.t ? [e.a, e.t, 0xd9a0ff] : null, caption: text, enter: () => sfx('whisper') };
      }
      case 'gag':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0xff9a6a], caption: `🤐 ${name(e.a)} the Blackmailer has something on ${name(e.t)}: no nominations tomorrow${e.works === false ? '... but the secret fizzled.' : ', and their vote is ignored.'}`, enter: () => sfx('whisper') };
      case 'unglitch':
        return { dur: 2.4, focus: e.t, caption: `💻 With ${name(e.a)} the Hacker dead, ${name(e.t)}'s systems rebooted.`, enter: () => sfx('blip') };
      case 'tame':
        return e.hit && e.works ? null : { dur: 2.4, focus: e.a, beam: [e.a, e.t, 0xffb547], caption: `🦁 ${name(e.a)} the Lion Tamer eyed ${name(e.t)}${e.works === false ? '... but the whip was glitched.' : '... and guessed wrong.'}`, enter: () => sfx('blip') };
      case 'hex':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0xa05bff], caption: `🧙 ${name(e.a)} the Hexer cursed ${name(e.t)}: nominate tomorrow and vanish!${e.works === false ? ' (...the curse fizzled.)' : ''}`, enter: () => sfx('whisper') };
      case 'knife':
        return { dur: 2.8, focus: e.a, beam: [e.a, e.t, 0xcfd8dc], caption: `🗡️ ${name(e.a)} the Knife Thrower threw their one knife at ${name(e.t)}${e.works === false ? '... and missed completely.' : ', which no protection can stop!'}`, enter: () => sfx('shot') };
      case 'actor':
        return { dur: 2.6, focus: e.a, beam: e.t ? [e.a, e.t, 0xff8fd8] : null, caption: `🎬 ${name(e.a)} the Method Actor${e.t ? ` pointed menacingly at ${name(e.t)}` : ' brooded'}, completely sure they were the Parasite. (They weren't.)`, enter: () => sfx('pop') };
      case 'infect': {
        const who = e.by === 'bio' ? 'the Bioterrorist' : 'the Carrier';
        const text = {
          infected: `🦠 ${who} (${name(e.a)}) breathed on ${name(e.t)}. They are INFECTED!`,
          shielded: `🦠 ${who} (${name(e.a)}) went for ${name(e.t)}... but the Vaccinator's shield held!`,
          hazmat: `🦠 ${who} (${name(e.a)}) tried to infect ${name(e.t)}, but the Hazmat suit kept the spores out!`,
          already: `🦠 ${who} (${name(e.a)}) breathed on ${name(e.t)}, who was already sick.`,
          glitched: `🦠 ${who} (${name(e.a)}) tried to infect someone, but its systems were glitched!`,
          immune: `🦠 ${who} (${name(e.a)}) breathed on ${name(e.t)}, an Antibody, who just shrugged it off.`,
          gone: `🦠 ${who} (${name(e.a)}) found nobody to infect.`,
        }[e.result];
        return { dur: 3, focus: e.a, beam: e.t ? [e.a, e.t, 0x7dff3a] : null, caption: text, enter: () => sfx(e.result === 'infected' ? 'death' : 'buzz') };
      }
      case 'vaccinate':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0x7dffb0], caption: `💉 ${name(e.a)} the Vaccinator jabbed ${name(e.t)}${e.blocked ? '... but the Pharmacist had sold them a fake cure.' : e.works === false ? '... but the needle was jammed.' : '.'}`, enter: () => sfx('chime') };
      case 'cure':
        return { dur: 2.6, focus: e.t, caption: `✨ ${name(e.t)}'s fever broke: CURED!`, enter: () => sfx('fanfare') };
      case 'donate':
        return { dur: 3, focus: e.a, beam: [e.a, e.t, 0xff6b8b], caption: e.works ? `🩸 ${name(e.a)} the Blood Donor gave their blood to ${name(e.t)}... and caught the sickness in return!` : `🩸 ${name(e.a)} the Blood Donor offered blood to ${name(e.t)}... but it did nothing.`, enter: () => sfx('chime') };
      case 'fever':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0xd9a0ff], caption: `🎭 ${name(e.a)} the Quack Doctor told ${name(e.t)} they had a fever${e.works === false ? '... but the thermometer was glitched.' : '. (They did not. They are very worried now.)'}`, enter: () => sfx('whisper') };
      case 'frame':
        return { dur: 2.8, focus: e.a, beam: [e.a, e.t, 0xff8fd8], caption: `🖼️ ${name(e.a)} the Framer made ${name(e.t)} look exactly like the Parasite${e.works === false ? '... but the frame was glitched.' : '. (They are going to have a very bad day.)'}`, enter: () => sfx('whisper') };
      case 'sell':
        return { dur: 2.6, focus: e.a, beam: [e.a, e.t, 0xd9a0ff], caption: `💊 ${name(e.a)} the Black-Market Pharmacist sold ${name(e.t)} a very convincing placebo${e.works === false ? '... but the shop was glitched.' : ': no vaccine will work on them tonight.'}`, enter: () => sfx('whisper') };
      case 'daredevil':
        return { dur: 2.8, focus: e.a, caption: `🎢 ${name(e.a)} the Daredevil said "watch this!" at 03:00. Nobody was awake to watch it.`, enter: () => sfx('death') };
      case 'revive':
        return { dur: 3, focus: e.t || e.id, beam: e.t ? [e.a, e.t, 0xfff3b0] : null, caption: e.t ? `🎩 ${name(e.a)} the Magician waved a wand over ${name(e.t)}${e.works ? '... and they came BACK from the dead!' : '... but nothing happened.'}` : `🎩 ${name(e.id)} came back from the dead!`, enter: () => { sfx(e.works === false ? 'buzz' : 'fanfare'); if (e.works) this.revive(e.t); } };
      default:
        return null;
    }
  }

  dayEvent(e, name, roleName) {
    const R = store.data.roles;
    switch (e.k) {
      case 'nomination': {
        const result = { block: ` — heading for ${themeInfo(this.state.script).banishPlace}!`, tie: ' — a tie!', safe: '' }[e.result];
        return { dur: 2.4, focus: e.t, beam: [e.a, e.t, 0xffb547], caption: `☝️ ${name(e.a)} nominated ${name(e.t)}: ${e.votes} vote${e.votes === 1 ? '' : 's'}${result}`, enter: () => sfx('gavel') };
      }
      case 'execute': {
        const c = this.cast.get(e.id);
        const r = R[c?.finalRole || c?.startRole];
        return { dur: 3.6, focus: e.id, caption: `🚪 ${name(e.id)} was ${themeInfo(this.state.script).banishedVerb}. They were ${r ? `the ${r.name} ${r.icon}` : 'mysterious'}.${e.story ? ` ${e.story}` : ''}`, enter: () => { sfx('airlock'); this.kill(e.id, 'airlock'); } };
      }
      case 'shot': {
        // a Stowaway can register as the Parasite and get hit by mistake
        const hitWhat = this.cast.get(e.t)?.startRole === 'stowaway' ? 'and vaporised… the Stowaway, who looked just like the Parasite!' : 'and vaporised the Parasite!';
        return { dur: 3, focus: e.a, beam: [e.a, e.t, 0xff7a3a], caption: `🔫 ${name(e.a)} fired at ${name(e.t)}… ${e.hit ? hitWhat : 'nothing happened.'}`, enter: () => { sfx('shot'); if (e.hit) this.kill(e.t, 'shot'); } };
      }
      case 'sentinel':
        return { dur: 3, focus: e.a, beam: [e.t, e.a, 0xffe14f], caption: `⚡ ${name(e.a)} nominated the Sentinel ${name(e.t)} and got fried!`, enter: () => { sfx('zap'); this.kill(e.a, 'airlock'); } };
      case 'become-parasite':
        return { dur: 3, focus: e.a, caption: `🥚 With the Parasite dead, ${name(e.a)} the Incubator hatched a new one!`, enter: () => this.transform(e.a) };
      case 'shield':
        return { dur: 2.4, focus: e.id, caption: `🛡️ ${name(e.id)} won the day's Shield for their missions.`, enter: () => sfx('chime') };
      case 'recruited':
        return { dur: 3.2, focus: e.t, beam: [e.a, e.t, 0xd9a0ff], caption: e.accepted ? `🐍 ${name(e.t)} accepted the offer and became a Traitor!` : `✋ ${name(e.t)} refused the offer.`, enter: () => { sfx(e.accepted ? 'death' : 'chime'); if (e.accepted) this.transform(e.t, 'recruit'); } };
      case 'hero':
        return { dur: 3, focus: e.id, caption: `🏅 ${name(e.id)} did the most tasks today (${e.n}), and ARIA whispered a secret${e.t ? `: ${name(e.t)} is not the Demon` : ''}.`, enter: () => sfx('chime') };
      case 'star':
        return { dur: 3.2, focus: e.t, beam: [e.a, e.t, 0x9ad8ff], caption: `🌠 ${name(e.a)} the Stargazer pointed at ${name(e.t)}${e.good ? '... a good player, who fell down dead.' : '... evil! Nothing happened.'}`, enter: () => { sfx(e.good ? 'death' : 'chime'); if (e.good) this.kill(e.t); } };
      case 'rigged':
        return { dur: 3.2, focus: e.id, caption: `🔧 ${e.story}`, enter: () => sfx('buzz') };
      case 'fool':
        return { dur: 3, focus: e.id, caption: `🃏 ${name(e.id)} was the Court Fool. The Traitors laughed all the way to their double murder.`, enter: () => sfx('doom') };
      case 'showboat':
        return { dur: 3.4, focus: e.id, caption: `🎤 ${name(e.id)} said they were the Showboat... and the crew airlocked them anyway. Evil wins!`, enter: () => sfx('doom') };
      case 'heartbreak':
        return { dur: 3, focus: e.t, beam: [e.id, e.t, 0xff6bd6], caption: `💘 ${name(e.id)} the Heartthrob died, and ${name(e.t)} was heartbroken: their ability never worked again.`, enter: () => sfx('death') };
      case 'jackpot':
        return { dur: 3.6, focus: e.dying[0] || e.ids[0], caption: e.story, enter: () => { sfx('doom'); for (const id of e.dying) this.kill(id, 'confetti'); } };
      case 'poisoned':
        return { dur: 3.2, focus: e.id, beam: [e.by, e.id, 0x7dff3a], caption: `☠️ ${name(e.id)} collapsed at the dinner table: POISONED by ${name(e.by)}!`, enter: () => { sfx('death'); this.kill(e.id); } };
      case 'leech-hold':
        return e.story ? { dur: 3.4, focus: e.id, caption: `🩸 ${e.story}`, enter: () => sfx('doom') } : null;
      case 'spores':
        return { dur: 3, focus: e.id, beam: [e.id, e.t, 0x7dff3a], caption: `🍄 As ${name(e.id)} the Spore Host went out of the airlock, a cloud of spores caught ${name(e.t)}!`, enter: () => sfx('death') };
      case 'jam':
        return { dur: 3.4, focus: e.id, beam: e.by ? [e.by, e.id, 0x9ad8ff] : null, caption: `🤝 ${name(e.id)} was airlocked... and the Peacekeeper's hatch JAMMED! They were good, and they are still here.`, enter: () => sfx('fanfare') };
      case 'mastermind':
        return { dur: 3.6, focus: e.a, caption: `🧠 The Parasite went out of the airlock... and ${name(e.a)} the Mastermind smiled. One more day, and the crew had to pick a Saboteur.`, enter: () => sfx('doom') };
      case 'net':
        return { dur: 3.4, focus: e.id, caption: `🤸 ${name(e.id)} was airlocked... and the Acrobat's safety net bounced them right back!`, enter: () => sfx('fanfare') };
      case 'hexed':
        return { dur: 3, focus: e.id, beam: [e.by, e.id, 0xa05bff], caption: `🧙 ${name(e.id)} was hexed, nominated anyway, and vanished in a puff of purple smoke!`, enter: () => { sfx('zap'); this.kill(e.id, 'confetti'); } };
      case 'pie':
        return { dur: 3.6, focus: e.a, beam: [e.a, e.t, e.evil ? 0xff3b5c : 0xfff3b0], caption: `🥧 ${name(e.a)} the Clown threw their last pie at ${name(e.t)}${e.random ? ' (blindly!)' : ''}: ${e.evil ? 'an infiltrator! The crew loses!' : 'a good player. Phew.'}`, enter: () => sfx(e.evil ? 'doom' : 'pop') };
      case 'story':
        return { dur: 3.6, bubble: e.text, caption: '', overview: true };
      case 'system': {
        // ⚡ ship systems, shown in the replay so everyone learns what really happened
        const ROOM = (id) => themeInfo(this.state.script).rooms[id] || ({ bridge: 'the Bridge', observation: 'the Observation Deck', navigation: 'Navigation', comms: 'Comms', medbay: 'the Medbay', galley: 'the Galley', reactor: 'the Reactor', engine: 'the Engine Room', hydroponics: 'Hydroponics', airlock: 'the Airlock', quarters: 'Crew Quarters', cargo: 'the Cargo Bay' })[id] || 'a room';
        const dud = e.works === false ? ' …but it was a dud!' : '';
        const text = {
          intercept: `🎧 ${name(e.a)} secretly listened in on ${ROOM(e.room)}.${dud}`,
          accesslog: `🗂️ ${name(e.a)} read the door log of ${ROOM(e.room)}.${dud}`,
          lockdown: `🔐 ${name(e.a)} sealed ${ROOM(e.room)} for a private chat.${dud}`,
          sweep: `📶 ${name(e.a)} swept ${ROOM(e.room)} for evil.${dud}`,
          medscan: `🩺 ${name(e.a)} med-scanned ${name(e.t)}.${dud}`,
          spoof: `👾 ${name(e.a)} sent a fake message pretending to be ${name(e.t)}!`,
          disguise: `🎭 ${name(e.a)} disguised themself as ${name(e.t)}!`,
          blackout: `🌑 ${name(e.a)} cut the lights!`,
          jam: `📻 ${name(e.a)} jammed ${name(e.t)}'s chat with static: they talked, and nobody heard a word.${dud}`,
        }[e.sys];
        return text ? { dur: 2.6, focus: e.a, beam: e.t ? [e.a, e.t, 0xc77dff] : null, caption: text, enter: () => sfx('chime') } : null;
      }
      default:
        return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------------

  unmask(id) {
    const c = this.cast.get(id);
    if (!c || c.revealed) return;
    c.revealed = true;
    sfx('reveal');
    c.avatar.burst(30, null, 3);
    c.avatar.body.visible = false;
    c.avatar.label.visible = false;
    c.model.visible = true;
    c.model.scale.setScalar(0.01);
    c.popT = 0;
    c.halo.material.opacity = 0.85;
    // the unmasked character greets everyone: crew wave, evil taunt, then back to the idle loop
    if (!this.finaleMode && poseRole(c.model, c.team === 'crew' ? 'wave' : 'taunt')) {
      c.poseTimer = setTimeout(() => poseRole(c.model, 'idle'), 2400);
    }
    const r = store.data.roles[c.startRole];
    const label = makeTextSprite(`${r.icon} ${c.p.name}`, { color: c.team === 'crew' ? '#bff8ff' : '#ffb3c1', size: 30, scale: 0.012 });
    label.position.copy(c.pos).setY(2.9);
    this.scene.add(label);
    c.label = label;
  }

  // whichever Demon this game has (the Parasite, the Carrier, the Head Traitor...)
  demonRole() {
    const setup = this.state.history.find((h) => h.k === 'setup');
    return Object.values(setup?.roles || {}).find((r) => store.data.roles[r]?.type === 'parasite') || 'parasite';
  }

  transform(id, role = this.demonRole()) {
    const c = this.cast.get(id);
    if (!c) return;
    sfx('doom');
    c.model.removeFromParent();
    c.model = buildRoleModel(role, store.data.suits[c.p.cosmetics.suit]);
    c.model.position.copy(c.pos);
    c.model.rotation.copy(c.avatar.root.rotation);
    this.scene.add(c.model);
    c.popT = 0;
    c.model.scale.setScalar(0.01);
  }

  kill(id, anim) {
    const c = this.cast.get(id);
    if (!c || c.dead) return;
    c.dead = true;
    c.deathAnim = anim;
    c.deathT = 0;
    c.avatar.burst(20, anim === 'airlock' ? 0xffffff : 0xc77dff, 3);
  }

  // The Magician's trick: someone who died stands up again.
  revive(id) {
    const c = this.cast.get(id);
    if (!c || !c.dead) return;
    c.dead = false;
    c.deathAnim = null;
    if (c.diePosed) {
      c.diePosed = false;
      poseRole(c.model, 'idle'); // back on their feet
    }
    const obj = c.revealed ? c.model : c.avatar.body;
    obj.position.copy(c.pos);
    obj.rotation.x = 0;
    obj.traverse((o) => {
      if (o.material?.userData.ghosted) {
        o.material.opacity = 1;
        o.material.transparent = false;
        o.material.userData.ghosted = false;
      }
    });
    c.avatar.burst(60, null, 3.5);
  }

  beam(fromId, toId, color) {
    const a = this.cast.get(fromId)?.pos;
    const b = this.cast.get(toId)?.pos;
    if (!a || !b) return;
    const start = a.clone().setY(1.4);
    const end = b.clone().setY(1.2);
    const mid = start.clone().lerp(end, 0.5).setY(4 + start.distanceTo(end) * 0.25);
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }));
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color }));
    this.scene.add(tube, orb);
    this.fx.push({ tube, orb, curve, t: 0, dur: 1.2, color, toId });
  }

  lighting(mode) {
    this.lightMode = mode;
  }

  finale(crewWon) {
    this.finaleMode = crewWon ? 'crew' : 'evil';
    sfx(crewWon ? 'fanfare' : 'doom');
    setAmbient(crewWon ? 'victory' : 'doom');
    for (const c of this.cast.values()) if (!c.revealed) this.unmask(c.p.id);
    if (crewWon) for (const c of this.cast.values()) c.avatar.burst(25, null, 4, 2);
    // the winners celebrate in their own way (cheering, flexing, taunting); the losers who are still standing fall down
    for (const c of this.cast.values()) {
      clearTimeout(c.poseTimer);
      if (c.dead || !c.p.alive) continue;
      const won = (c.team === 'crew') === crewWon;
      const pose = won ? (crewWon ? 'cheer' : 'taunt') : 'die';
      setTimeout(() => poseRole(c.model, pose), Math.random() * (won ? 600 : 1800));
    }
  }

  showSummary() {
    const s = this.state;
    const R = store.data.roles;
    const box = $('reveal-summary');
    box.hidden = false;
    $('reveal-caption').textContent = '';
    const crewWon = s.winner === 'crew';
    const cast = [...this.cast.values()];
    const winners = cast.filter((c) => (c.team === 'crew') === crewWon);
    const awardsOf = (id) => (s.awards || []).filter((a) => a.id === id);
    clear(box,
      // the winners' role icons in a row say who won before any words do
      el('div', { className: `rs-head ${crewWon ? 'crew' : 'evil'}` },
        el('div', { className: 'rs-winners' }, ...winners.map((c) => el('span', { title: c.p.name }, R[c.finalRole].icon))),
        el('h2', {}, crewWon ? themeInfo(s.script).crewWinTitle : themeInfo(s.script).evilWinTitle),
        s.winReason ? el('p', { className: 'rs-why' }, s.winReason) : null,
      ),
      el('div', { className: 'summary-grid' }, ...cast.map((c) => {
        const r = R[c.finalRole];
        const won = (c.team === 'crew') === crewWon;
        const changed = c.startRole !== c.finalRole;
        return el('div', { className: `summary-card ${c.team} ${c.p.alive ? '' : 'dead'} ${won ? 'won' : ''} ${c.p.id === store.me ? 'me' : ''}`, title: `${r.name}${changed ? ` (was ${R[c.startRole].name})` : ''}` },
          el('span', { className: 'ico' }, r.icon, c.p.alive ? null : el('i', { className: 'rip' }, '👻')),
          el('b', {}, c.p.name),
          el('span', { className: 'role' }, r.name),
          changed ? el('span', { className: 'was' }, `${R[c.startRole].icon} ➜ ${r.icon}`) : null,
          c.startRole === 'drunk' && c.believed ? el('span', { className: 'was' }, `💭 ${R[c.believed].icon}`) : null,
          awardsOf(c.p.id).length ? el('span', { className: 'medals' }, ...awardsOf(c.p.id).map((a) => el('span', { title: a.title }, a.icon))) : null,
        );
      })),
      awardsBox(s),
      suspicionWeb(s),
      betsBox(s),
      lastWordsBox(s),
      this.unlocked?.length ? el('div', { className: 'unlocked' }, `🎁 New for your spacesuit: ${this.unlocked.join(', ')}!`) : null,
      seasonTable(s.season),
      el('div', { className: 'row rs-actions' },
        s.isReplay
          ? el('button', { className: 'primary', onclick: () => (location.href = '/nms') }, '🚀 Play No More Space')
          : el('button', { className: 'primary', onclick: () => send('rematch').catch(() => {}) }, '🔁 Rematch (same crew)'),
        el('button', { title: 'Share card', onclick: () => openShareCard(s) }, '📸', el('span', { className: 'lbl' }, ' Share card')),
        s.replayId ? el('button', { title: 'Copy replay link', onclick: () => copyReplayLink(s.replayId) }, '🔗', el('span', { className: 'lbl' }, ' Copy replay link')) : null,
        el('button', { title: 'Watch again', onclick: () => this.start(this.state) }, '🎬', el('span', { className: 'lbl' }, ' Watch again')),
        el('button', { className: 'ghost', title: 'Close', onclick: () => (s.isReplay ? (location.href = '/') : this.stop()) }, '✖', el('span', { className: 'lbl' }, ' Close')),
      ),
    );
  }

  nextStep() {
    this.stepIndex += 1;
    const step = this.steps[this.stepIndex];
    if (!step) return;
    this.stepTime = 0;
    const chapterBox = $('reveal-chapter');
    if (step.chapter) {
      chapterBox.textContent = step.chapter;
      chapterBox.className = `reveal-chapter ${step.chapterClass || ''}`;
    } else if (!step.bubble) {
      chapterBox.textContent = '';
    }
    $('reveal-caption').textContent = step.caption || '';
    const bubble = $('reveal-bubble');
    bubble.hidden = !step.bubble;
    if (step.bubble) bubble.textContent = step.bubble;
    if (step.focus) {
      const c = this.cast.get(step.focus);
      if (c) {
        // everyone faces the middle, so film them from the middle of the stage: a medium shot, never so close that
        // the camera ends up inside a big character (or one flying out of the airlock)
        const inward = c.pos.clone().setY(0).negate().normalize();
        if (!Number.isFinite(inward.x)) inward.set(0, 0, 1);
        this.camWantPos = c.pos.clone().setY(0).addScaledVector(inward, 5.2).setY(3.0);
        this.camWantLook = c.pos.clone().setY(1.2);
        this.key.target.position.copy(c.pos);
      }
    } else if (step.overview) {
      this.camWantPos = new THREE.Vector3(0, 7 + this.R * 0.5, 9 + this.R * 1.25);
      this.camWantLook = new THREE.Vector3(0, 1, 0);
      this.key.target.position.set(0, 0, 0);
    }
    step.enter?.();
    if (step.beam) this.beam(...step.beam);
  }

  update(raw) {
    if (!this.scene) return;
    // the story keeps real time even on slow computers; animations use a capped step
    const dt = Math.min(0.05, raw);
    const sdt = Math.min(0.5, raw) * this.speed;
    this.time += sdt;
    const step = this.steps[this.stepIndex];
    if (step) {
      this.stepTime += sdt;
      if (this.stepTime >= step.dur) this.nextStep();
    }

    // camera
    const k = 1 - Math.exp(-dt * 2.5);
    this.camPos.lerp(this.camWantPos, k);
    this.camLook.lerp(this.camWantLook, k);
    if (this.finaleMode) {
      const a = this.time * 0.15;
      this.camPos.set(Math.sin(a) * (10 + this.R), 6 + this.R * 0.4, Math.cos(a) * (10 + this.R));
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // lights & black hole
    const night = this.lightMode === 'night';
    this.key.intensity += ((night ? 60 : 140) - this.key.intensity) * k;
    if (this.finaleMode === 'evil') {
      this.holeSize = Math.min(4.5, this.holeSize + sdt * 0.5);
      this.redLight.intensity = 60 + Math.sin(this.time * 6) * 30;
    } else if (this.finaleMode === 'crew') {
      this.holeSize = Math.max(0.05, this.holeSize - sdt * 0.12);
    }
    if (Math.floor(this.time * 8) !== this.lastPaint) {
      this.lastPaint = Math.floor(this.time * 8);
      this.paintHole();
    }

    // cast
    for (const c of this.cast.values()) {
      c.avatar.update(dt, this.time);
      if (c.revealed) {
        if (c.popT != null) {
          c.popT += sdt;
          const p = Math.min(1, c.popT / 0.5);
          c.model.scale.setScalar(p < 1 ? 1.3 * Math.sin((p * Math.PI) / 2) : 1);
          if (p >= 1) c.popT = null;
        }
        animateRoleModel(c.model, this.time, this.camera);
      }
      if (c.dead) {
        c.deathT += sdt;
        const p = Math.min(1, c.deathT / 1.6);
        const obj = c.revealed ? c.model : c.avatar.body;
        // an animated character falls down with its own death clip and stays lying there (the ghost look is just see-through)
        const lies = c.revealed && c.deathAnim !== 'airlock' && c.model.userData.anim?.isCharacter;
        if (lies && !c.diePosed) {
          c.diePosed = true;
          clearTimeout(c.poseTimer);
          poseRole(c.model, 'die');
        }
        if (c.deathAnim === 'airlock') {
          obj.position.copy(c.pos).add(new THREE.Vector3(0, p * 2, -p * 6));
          obj.rotation.x = p * 6;
          if (p >= 1) c.deathAnim = 'ghost';
        } else if (!lies) {
          obj.position.y = -p * 0.3;
        }
        if (p >= 1 || c.deathAnim === 'ghost') {
          if (!lies) {
            obj.position.copy(c.pos).setY(0.4 + Math.sin(this.time * 2) * 0.1);
            obj.rotation.x = 0;
          }
          obj.traverse((o) => {
            if (o.material && !o.material.userData.ghosted) {
              o.material = o.material.clone();
              o.material.transparent = true;
              o.material.opacity = 0.35;
              o.material.userData.ghosted = true;
            }
          });
        }
      }
      if (this.finaleMode === 'crew' && c.team === 'crew' && c.revealed && !c.model.userData.anim?.isCharacter) c.model.position.y = Math.abs(Math.sin(this.time * 5 + c.pos.x)) * 0.8;
      if (this.finaleMode === 'evil' && c.finalRole === 'parasite' && c.revealed) c.model.scale.setScalar(Math.min(2.6, 1 + (this.stepTime || 0) * 0.3));
    }

    // beams
    for (const f of this.fx) {
      f.t += sdt;
      const p = Math.min(1, f.t / f.dur);
      f.orb.position.copy(f.curve.getPoint(p));
      f.tube.material.opacity = Math.max(0, 0.9 - Math.max(0, f.t - f.dur) * 0.6);
      if (p >= 1 && !f.hit) {
        f.hit = true;
        const target = this.cast.get(f.toId);
        target?.avatar.burst(16, f.color, 2.5);
        if (target?.revealed && !target.dead && poseRole(target.model, 'hit')) setTimeout(() => !target.dead && poseRole(target.model, 'idle'), 1300);
        f.orb.visible = false;
      }
      if (f.t > f.dur + 1.6) {
        f.tube.removeFromParent();
        f.orb.removeFromParent();
        f.dead = true;
      }
    }
    this.fx = this.fx.filter((f) => !f.dead);

    this.world.post.setGrade('ended');
    this.world.post.update(1 / 60, this.time || 0);
    this.world.post.render(this.scene, this.camera);
  }
}

function copyReplayLink(id) {
  const url = `${location.origin}/?replay=${id}`;
  navigator.clipboard?.writeText(url).then(() => toast('🔗 Replay link copied! Anyone with it can rewatch this game.'), () => prompt('Copy this link:', url));
}

// Who voted for whom, all game: arrows from each voter to the player they
// voted to airlock. Green arrows hit an evil player; red ones a good one.
function suspicionWeb(s) {
  const votes = new Map();
  for (const ch of s.history || []) {
    for (const e of ch.events || []) {
      if (e.k !== 'nomination') continue;
      for (const v of e.voters || []) votes.set(`${v}>${e.t}`, (votes.get(`${v}>${e.t}`) || 0) + 1);
    }
  }
  if (!votes.size) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    for (const c of kids) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  };
  const players = s.players;
  const W = 420;
  const C = W / 2;
  const R = 150;
  const at = (i) => {
    const a = -Math.PI / 2 + (i / players.length) * Math.PI * 2;
    return [C + Math.cos(a) * R, C + Math.sin(a) * R];
  };
  const where = new Map(players.map((p, i) => [p.id, at(i)]));
  const isEvil = (id) => store.data.types[store.data.roles[players.find((p) => p.id === id)?.role]?.type]?.team === 'infiltrators';
  const root = svg('svg', { viewBox: `0 0 ${W} ${W}`, class: 'web-svg', role: 'img', 'aria-label': 'Who voted for whom during the game' },
    svg('defs', {},
      ...[['good', '#7dffa8'], ['bad', '#ff5a77']].map(([id, color]) => svg('marker', { id: `arrow-${id}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, svg('path', { d: 'M0,0 L10,5 L0,10 z', fill: color }))),
    ),
  );
  for (const [key, count] of votes) {
    const [from, to] = key.split('>');
    const a = where.get(from);
    const b = where.get(to);
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const hit = isEvil(to);
    root.append(svg('line', {
      x1: a[0] + (dx / len) * 18, y1: a[1] + (dz / len) * 18, x2: b[0] - (dx / len) * 20, y2: b[1] - (dz / len) * 20,
      stroke: hit ? '#7dffa8' : '#ff5a77', 'stroke-width': 1 + count * 1.2, opacity: 0.75, 'marker-end': `url(#arrow-${hit ? 'good' : 'bad'})`,
    }));
  }
  players.forEach((p) => {
    const [x, y] = where.get(p.id);
    root.append(svg('circle', { cx: x, cy: y, r: 14, fill: store.data.suits[p.cosmetics?.suit] || '#888', stroke: isEvil(p.id) ? '#ff5a77' : '#6cf0ff', 'stroke-width': 3 }));
    root.append(svg('text', { x, y: y + (y > C ? 30 : -20), 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700, fill: '#e3e8ff' }, `${store.data.roles[p.role]?.icon || ''} ${p.name}`));
  });
  return el('div', { className: 'web' },
    el('h3', {}, '🕸️ The suspicion web'),
    el('div', { className: 'web-legend', title: 'Every YES vote of the game, from voter to nominee' },
      el('span', { className: 'good' }, '➜ Caught evil'), el('span', { className: 'bad' }, '➜ Hit crew')),
    root,
  );
}

// What the ghosts bet on (the server only reveals bets once the game is over).
function betsBox(s) {
  const bets = s.predictions || [];
  if (!bets.length) return null;
  const name = (id) => s.players.find((p) => p.id === id)?.name || '?';
  const isParasite = (id) => s.players.find((p) => p.id === id)?.role === 'parasite';
  return el('div', { className: 'bets' },
    el('h3', {}, '🔮 Ghost bets'),
    el('div', { className: 'bet-chips' }, ...bets.map((b) => el('span', { className: `bet ${isParasite(b.target) ? 'right' : 'wrong'}`, title: `Day ${b.day || 1}` }, `👻 ${name(b.id)} ➜ ${name(b.target)} ${isParasite(b.target) ? '✔' : '✘'}`))),
  );
}

function lastWordsBox(s) {
  const lw = s.bestLastWords;
  if (!lw) return null;
  const name = s.players.find((p) => p.id === lw.id)?.name || '?';
  return el('div', { className: 'famous-last-words' }, el('h3', {}, '🎤 Famous last words'), el('p', {}, `“${lw.text}” — ${name}${lw.laughs ? ` (🤣 ×${lw.laughs})` : ''}`));
}

// The silly end-of-game awards (worked out by the server from what happened).
function awardsBox(s) {
  const list = s.awards || [];
  if (!list.length) return null;
  const name = (id) => s.players.find((p) => p.id === id)?.name || '?';
  return el('div', { className: 'awards' },
    el('h3', {}, '🏅 Awards'),
    // big icon, who, and one number; the full sentence only when tapped
    el('div', { className: 'award-grid' }, ...list.map((a) => el('button', { className: 'award', title: a.why, onclick: (e) => e.currentTarget.classList.toggle('open') },
      el('span', { className: 'ico' }, a.icon),
      el('b', {}, a.title),
      el('span', { className: 'aw-name' }, name(a.id)),
      a.stat ? el('span', { className: 'aw-stat' }, a.stat) : null,
      el('small', { className: 'aw-why' }, a.why),
    ))),
  );
}
