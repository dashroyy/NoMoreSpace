# Star Critters

`/critters` — a creature autobattler for 2–8 trainers (robots fill empty seats), in the spirit of Teamfight Tactics
with Hearthstone Battlegrounds-style trainers and roguelite treats. All creatures are original, built on Kenney's
**Cube Pets** (CC0): 24 animated pets (idle, walk, run, eat, dance, gestures). The meadow is KayKit's Medieval Hexagon
pack (CC0). Licences sit next to the files in `public/assets/critters/`.

## How it plays
- **Shop** (30 s): 5 critters, priced by tier (1–5 gold). Reroll 2, buy 4 XP for 4 gold, freeze the shop. Your level
  is how many critters fit on the field and sets the shop's odds. Interest: +1 per 10 gold saved (max 5), streak pay.
- **Evolution**: 3 of the same critter (same stars) merge into its evolved form (⭐⭐: new name, ×1.85 stats, bigger,
  glowing aura); 3 of those make the final form (⭐⭐⭐: ×3.4 stats, gold crown and sparkles). E.g. Ember Chick → Blaze
  Hen → Phoenix Rooster.
- **Fights**: on a 7×8 hex field, worked out on the server (`server/critters/combat.js`, deterministic) and replayed
  in the browser. Critters walk, attack, fill energy and use their power (bolt, nova, heal, shield, rally, stun,
  chain, rain, leap). Losers lose health: 1 + round/6, plus a little for every enemy left standing.
- **Elements** 🔥 Blaze ▶ 🌿 Sprout ▶ 🪨 Rock ▶ ⚡ Zap ▶ 💧 Splash ▶ 🔥 (×1.5 / ×0.75) and **jobs** 🛡️ Guard, 🥊 Brawler,
  🎯 Shooter, 🔮 Mystic. 2 or 4 different critters of one give a team bonus.
- **Trainers** (pick 1 of 3 at the start): passive or once-a-round powers. **Treats** (rounds 4, 8, 14, 20, 26): pick
  1 of 3 (gold, buffs, charms, Twin Egg…). **Wild critters** rounds 1–3, **Gym Leaders** rounds 7, 13, 19, 25.
- **Items** (12, e.g. 🍓 Power Berry, 🧣 Lucky Scarf, 🌵 Cactus Coat): wild rounds always drop one, Gym Leaders two.
  Drag one from the bag onto a critter (2 each); they come back when it is sold, and an evolution keeps two.
- Last trainer standing wins. Robot matches last about 16–19 rounds.

## Code
- `server/critters/`: `data.js` (all numbers), `combat.js` (the fight), `engine.js` (the match), `bots.js`, `index.js`
  (namespace `/critters`). `SCR_TEST_PACE` speeds the clock up.
- `public/js/critters/`: `scene.js` (three.js meadow, pets, evolution looks, effects, portraits), `game.js` (HUD,
  drag and drop, fight replay), `main.js` (screens), `net.js`, `sound.js`.
- Testing: `/critters?test` exposes `window.__critters.run(secs)` / `.frame()` (a hidden browser pane gets no
  animation frames) and `.at({c,r}|{bench})` for screen positions; launch configs `critters` (3007) and
  `critters-fast` (pace 4, 3008).
