# Star Critters

`/critters` — a creature autobattler for 2–8 trainers (robots fill empty seats), in the spirit of Teamfight Tactics
with Hearthstone Battlegrounds-style trainers and roguelite treats. All creatures are original and **built in code**:
24 species, each with three different evolved bodies (72 designs), made from ellipsoids, cones, tubes and glow shapes
by a small building kit, then rigged and animated every frame (no model files). The meadow is KayKit's Medieval
Hexagon pack (CC0), licence next to the files in `public/assets/critters/hex/`.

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

## Critterdex
The home screen's **Critterdex** button shows every critter on the meadow in all three evolution stages, with
practice targets opposite. Buttons play its moves exactly as in a fight: ⚔️ attack, ✨ power, 🚶 walk, 🎉 win, 💥 hit
and ⭐ evolve (the first two stages morph into the next). Arrow keys or the strip at the bottom change critter.

## Looks and moves
- **Designs** (`public/js/critters/designs/*.js`, one function per species): `build(stage)` returns a rig of named
  parts (head, jaw, ears, tail, legs, wings, mane, antennae, orbiters like comets or a mini world…). Stages 2 and 3 are
  new silhouettes, not just a recolour: the chick becomes a flame-crested hen then a phoenix, the pup a hound then a
  lightning wolf, the caterpillar a cocoon then a moth. Sizes are normalised, so a mouse-sized and a mammoth-sized
  critter both fit their hex.
- **Animation** (`creature.js`): layered on top of the rest pose every frame: idle breathing and blinking, one of
  eight gaits (hop, trot, waddle, stomp, scuttle, slither, swim, fly), seven attack styles (lunge, swipe, slam, ram,
  peck, sting, spit), cast, hit, stun, victory dance (four styles), taunt, a sad slump when they lose, squash and
  stretch.
- **Effects** (`fx.js`): two particle systems with a sprite atlas (flames, leaves, drops, hearts, notes, stars,
  shards, snow, bubbles…), rings, domes, ground decals (scorch, vines, cracks, puddles), jagged lightning, a shield
  bubble, burn flames on a burning critter, confetti, evolution bursts. Each element has its own look.
- **Sound** (`sound.js`): hit, shot and shield effects per element and a little voice for each critter.

## Speed on a phone
A phone pays for every mesh it draws, and a fight can have 16 critters on a meadow. So almost everything is baked:
- **The island** (`bake.js`, `bakeStatic`): every tile, rock, tree and bench pad is glued into one mesh per material
  when the scene is built (about 400 draw calls become about 20).
- **Each critter** (`kit.js`, `Kit.skinUp`): when a design is finished, all its little pieces are glued into a few
  skinned meshes (one per kind of material, the colours kept in the vertices) and its joints become the bones, so the
  animation still just moves the joints. About 50 draw calls become about 12. Blinking bolts, orbiters and see-through
  glows stay separate meshes. `fixSkinNormals` turns the normals by the inverse transpose, so a squashed belly keeps
  its light. `Creature.dispose()` frees the baked geometry and the skeleton.
- Small spheres (eyes, spots, toes) use fewer triangles by their size in the world (`Kit.detail`).
- A whole field of 16 critters costs about 190 to 290 draw calls (it was about 1000) and draws the same pictures: the
  baked and plain versions were compared pixel for pixel in every pose. `?plain` (critters) and `?nobake` (island)
  turn the baking off to compare; `window.__critters.info()` reads the draw calls and triangles of the last frame.

## Code
- `server/critters/`: `data.js` (all numbers), `combat.js` (the fight), `engine.js` (the match), `bots.js`, `index.js`
  (namespace `/critters`). `SCR_TEST_PACE` speeds the clock up.
- `public/js/critters/`: `kit.js` (the building kit), `bake.js` (gluing meshes together), `designs.js` + `designs/`
  (the 24 species), `creature.js` (the rig and all its animation), `fx.js` (particles and effects), `scene.js` (three.js
  meadow, actors, portraits), `game.js` (HUD, drag and drop, fight replay), `dex.js` (the Critterdex), `main.js`
  (screens), `net.js`, `sound.js`.
- Testing: `/critters?test` exposes `window.__critters` (`run(secs)` / `step(secs, dt)` / `frame()`, because a hidden
  browser pane gets no animation frames; `.at({c,r}|{bench})` for screen positions; `.sheet3(ids, size, cols)` draws a
  contact sheet of designs, `.film(id, stage, anim, n, secs, size)` a filmstrip of an animation, `.cam(...)` places
  the camera) and `window.__dex` (`open(id)`, `act('attack'|'power'|'walk'|'win'|'hit'|'evolve')`). Launch configs
  `critters` (3007) and `critters-fast` (pace 4, 3008).
