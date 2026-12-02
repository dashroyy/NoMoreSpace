# The Emojii Game 2

`/emoji` — a 1–12 player emoji shooter battle royale, grown out of *The Emoji Game: Remastered* (same emoji, the
purple-and-blue party look, its two tunes and its laugh).

## Every game is different (procedural)
- The server picks a **seed** for every match (`engine.start`); from it, the same everywhere (clients, server,
  robots), `rules.js` generates:
  - the **stage order** (`stageOrder`): Warm-up first, the Sweaty Aubergine last, the stages in between drawn and
    shuffled (Quick 1, Full 4, Extended all 7);
  - every round's **plan** (`planRound`): its enemy mix and spawn rates (the stage's own enemies plus more as the
    game goes on), its length, 1-3 **surprise events** (`EVENTS`: Germ Storm, Meteor Shower, Golden Hour, Coin Rain,
    Lights Out...), the **boss's version** for this game (attacks re-tuned and re-skinned, often one swapped, and
    **twists** from `BOSS_MODS`: Swift, Giant, Tiny, Spinning, Summoner, Blinking, Shadow, Shielded, Explosive,
    Sniper, Berserk, Regenerating, Frosty, Magnetic; the warm-up boss a gentle one at most, the final boss always
    two or three), and the **look** (colours turned round the colour wheel, weather, scenery) and **music** (key,
    tempo, chord order, melodies).
- Difficulty (`tierFor`) goes by how far into the game a round is, so any stage can turn up anywhere.

## Extended (9 rounds)
- Quick (3), Full (6) or **Extended (9)**. Extended slips three arcade stages in between and keeps the Sweaty
  Aubergine last: Warm-up, Stinky Skies, **Butterfly Swarm** (🐞 Lady Bugzilla), Invasion, **Asteroid Belt**
  (👁️ The Watcher), Aubergine Mode, **Solar Storm** (🐉 Dragoon), Maximum Chaos, The Final Aubergine.
- Difficulty: Quick and Full go by the round as always; Extended climbs one step per round played (`R.tierFor`), so
  enemies get tougher and bosses met later have more health.
- New enemies: 🦋 butterflies (Galaga: swoop into formation, then dive), 🧿 mines (burst into a ring of bullets when
  killed), 🌑 rocks (split in two). New boss moves: telegraphed lasers (a red line first), a tractor beam that hauls
  you up (slide sideways out of it), fire sweeps and meteor rain.

## Arcade abilities
- **Smart bomb (X / middle click):** 2 a round (+1 per Bomb Bag); every bullet vanishes and pays out, everything
  takes a blast, a moment of safety. Also a shop item and a power-up (🎇).
- **Graze:** bullets that only just miss pay out and charge your special.
- **Weapons:** 🛩️ Wingmen (options that trail you; ✈️ Squadron), 🌈 Rainbow Laser (a column straight up; 🦄 Double
  Rainbow), 🧨 Firecrackers (rockets with blasts; 🎆 Fireworks Show). **Upgrades:** 🎒 Bomb Bag, 👟 Zoomies.
  Up to 5 upgrades now. **Heroes:** 🤖 Robo (🔆 Wave Cannon) and 👽 Alien (🌀 Time Warp).

## How it plays
- **Everybody plays their own arena** (like a falling-block battle royale). Your hero follows the mouse; weapons fire by
  themselves (a vertical shooter with a pinch of Vampire Survivors).
- **Rounds:** wave → **boss** → 14 s break. Full = 6 rounds, Quick = rounds 1, 3 and 6.
  Bosses: **Meownicide** 😼👑, Mega Bomb 💣, Bonkers 🤡, The Mothership 🛸, Octo-Doom 🐙, and the final boss **THE SWEATY AUBERGINE** 🍆💦: it dashes about,
  rains sweat drops (with a gap to slip through), spits out sweaty mini-aubergines and goes into SWEATY MODE at half
  health. Beat it to *ascend* 🗿. Every boss adds extra attacks when it is ENRAGED (below half health).
- **Roguelite:** gems give XP; each level and each round survived is an upgrade pick (cards in the break). 6 weapons
  (✨🌟🪐⚡🧄💘, up to 4, 5 levels) and 8 passives (up to 4).
- **Heroes** (each with its own weapon, hearts and a right-click / E special): Smiley 👋, Wizard ☄️, Knight 🛡️,
  Archer 🏹, Ninja 💨, Angel ✨, Vampire 🦇 (a heart back every 45 kills; bat swarm), Super 💥 (garlic + beam; a punch
  straight up the screen).
- **Evolutions:** a weapon at level 5 plus its partner upgrade can evolve: ✨+💪 Mega Grin 😁, 🌟+⏩ Supernova 💫,
  🪐+🧲 Galaxy 🌌, ⚡+🍀 Thunder God 🌩️, 🧄+🛡️ Stink Cloud 🤢, 💘+❤️ Cupid Storm 💞.
- **Enemies:** 💩🦠👻👾🛸🍆💣 plus 🐝 bees (from round 3: hover, aim with a red line, then dive) and golden 👑 elites
  (3× health, score and loot).
- **Health and healing:** heroes have one more heart than before (up to 8 with upgrades) and a longer moment of
  safety after a hit; every second 👋 high-five heals a heart.
- **Upgrades sooner:** early levels need little XP, weapon cards come up more in the first rounds, and a level-up
  mid-fight deals a strip of quick-pick cards at the top: fly into one to take it (or they wait for the break).
- **Quick shop:** hovering an item buys it in 0.2 s; prices are lower and coins drop more often.
- **Wiki:** 📖 on the home screen and in the lobby: tabs of big emoji cards (heroes, weapons and evolutions,
  upgrades, shop, enemies, bosses, effects, twists, scoring), one short line each, read from the same descriptions
  the game uses (`desc` / `text` in rules.js). In a match, standing on a shop item or a level-up card shows its line.
- **No-hit multiplier:** every point is multiplied the longer you fight without losing a heart: ×1.5 after 10 s,
  ×2 at 22 s, ×3 at 36 s, ×4 at 52 s, ×5 at 70 s. A lost heart resets it (a shield taking the hit saves it); the
  clock runs only in waves and boss fights. A badge by your score shows it, with a ring filling to the next step.
- **Health you can see:** your hearts sit under your face; a hit flashes the screen red and says what hit you
  (🐝 OUCH!); low health glows red at the screen edges, and on the last heart the arena border throbs red. After a
  hit you get 2 s of safety, the bullets around you vanish and enemies touching you are knocked away. Mirror,
  Sticky and Fog show a label with a countdown over you. A knockout says what got you.
- **Ascending:** beating the Sweaty Aubergine ends with "You have ascended, you have become stone" 🗿.
- **Keyboard:** 1 2 3 take an upgrade card; Q W E R T Y buy the six shop items from anywhere; Space uses the
  power-up; Shift (or F, or right-click) the special; Tab cycles the target. Keys are shown on the cards and slots.
- **Mutators:** one twist per match, chosen by the host or a surprise: 💰 Gold Rush, 🎁 Gift Party, 🩸 Glass Cannon,
  💩 Poo Party, 🐘 Big Bosses, ⏩ Turbo (or 🚫 none).
- **Grace round:** in a full game, nobody can sabotage anybody during round 1 (wave and boss). Sent aubergines are
  slower, last 10 s, and at most two chase you at once.
- **Best score:** kept on your device, shown on the home screen, with a NEW BEST on the results.
- **Feel:** damage numbers and 8% crits (with a tiny hit-stop), knockback, muzzle flash and recoil, shot trails, death
  pops, slow motion and a camera punch on specials and boss kills, a sound per weapon.
- **Sabotage:** 🎁 power-ups (click / Space), kill streaks (15 / 30 / 50) and the shop send 💩💣🍆🦠☁️🔄🐢 to your
  target. Target modes 🎲 Random, 👑 Leader, 😤 Revenge, 🩹 Weakest, or click someone's tile. The warm-up wave of a full
  game is a grace period.
- **Shop:** the strip under the field. Fly into it and hover an item to buy (🪙 from kills). Max 5 s docked mid-fight.
- **Knockouts:** whoever attacked a player in the last 12 s when they fall gets a ⭐ badge (+300) and bigger attacks.
- **Score wins:** kills, high-fives 👋, bosses, rounds survived, knockouts, ascending.

## Look and animation
- Every round has its own sky and drifting scenery (clouds and rainbows, stinky green, a retro Invasion grid, purple
  aubergines, volcanoes, sweat drops); a boss turns the edges red; a new round starts at warp speed.
- Enemies pop in, squash when hit and spin away when they die; a boss enters under a spotlight between cinema bars and
  swells up and bursts into confetti when beaten.
- Your face reacts (Smiley pulls faces; the other heroes get a sign over their head), leaves afterimages when you move
  fast and bobs when idle. The panel's score counts up, a lost heart breaks and falls, coins flip when they change, and
  upgrade cards are dealt in. Level-up cards mid-fight sit at the top, or low during a boss fight.

## Look per stage
- Every stage has its own sky, scenery, accent colour and weather (bubbles, a CRT scanline, sparkles, embers and
  lightning, sweat rain, petals, space dust, solar flares), a stage card in its colour and a sweep of light when it
  starts. Every boss has its own colour (aura of rays, health bar), an arcade "IS APPROACHING FAST!" entrance and
  a voice. Lasers and tractor beams are drawn; your face has a jet flame; enemy bullets leave trails.

## Music
- Every stage has its own style (pop, funk, chiptune, dark, breakbeat, space, rock) and every boss its own theme
  (circus for Bonkers, a chiptune march for Bugzilla, eerie for the Watcher, distorted rock for Dragoon...), with
  swing, drum fills, a harmony line at high intensity, reverb, ducking under explosions, a slow-down in Time Warp.
  Sounds are panned to where they happen and kills climb the scale as your streak grows.
- Menus play the original game's tune. In a match a live band (`public/js/emoji/score.js`, Web Audio synths on a
  16-step sequencer) takes over: each round is in a higher key and a bit faster; drums, bass, chords, arpeggios and a
  melody come in as the intensity rises (later rounds, bosses, a full screen, a long streak); bosses get a minor theme,
  the Sweaty Aubergine a wobble-bass one, the break a chill one. On your last heart the band goes muffled over a
  heartbeat. Stingers for a new round, a boss, a boss down, a level-up, a knockout and ascending; kill pops play in key.

## Code
- `public/js/emoji/rules.js` — the shared rules and the `Arena` (browser `<script>` and Node `require`).
- `server/emoji/engine.js` — the match clock, robots' arenas, attacks, knockouts, results. `brain.js` — robot pilots.
- `server/emoji/index.js` — the `/emoji` socket namespace. Clients send arena snapshots (~9/s); the server relays them
  as `minis` (8/s), and delivers `incoming` attacks.
- Client: `net.js`, `game.js` (runs your arena, input, HUD), `render.js` (canvas), `sound.js`, `main.js` (screens).
- Testing: `/emoji?test` exposes `window.__emoji.step(ms)` to drive frames by hand (a hidden browser pane runs no
  animation frames). `EMO_TEST_PACE` speeds up the server clock.
