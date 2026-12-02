# The Emoji Game: Royale

`/emoji` — a 1–12 player emoji shooter battle royale, grown out of *The Emoji Game: Remastered* (same emoji, the
purple-and-blue party look, its two tunes and its laugh).

## How it plays
- **Everybody plays their own arena** (like a falling-block battle royale). Your hero follows the mouse; weapons fire by
  themselves (a vertical shooter with a pinch of Vampire Survivors).
- **Rounds:** wave → **boss** → 14 s break. Full = 6 rounds, Quick = rounds 1, 3 and 6.
  Bosses: **Meownicide** 😼👑, Mega Bomb 💣, Bonkers 🤡, The Mothership 🛸, Octo-Doom 🐙, **The Aubergine** 🍆 (beat it to
  *ascend* 🗿).
- **Roguelite:** gems give XP; each level and each round survived is an upgrade pick (cards in the break). 6 weapons
  (✨🌟🪐⚡🧄💘, up to 4, 5 levels) and 8 passives (up to 4).
- **Heroes** (each with its own weapon, hearts and a right-click / E special): Smiley 👋, Wizard ☄️, Knight 🛡️,
  Archer 🏹, Ninja 💨, Angel ✨.
- **Sabotage:** 🎁 power-ups (click / Space), kill streaks (15 / 30 / 50) and the shop send 💩💣🍆🦠☁️🔄🐢 to your
  target. Target modes 🎲 Random, 👑 Leader, 😤 Revenge, 🩹 Weakest, or click someone's tile. The warm-up wave of a full
  game is a grace period.
- **Shop:** the strip under the field. Fly into it and hover an item to buy (🪙 from kills). Max 5 s docked mid-fight.
- **Knockouts:** whoever attacked a player in the last 12 s when they fall gets a ⭐ badge (+300) and bigger attacks.
- **Score wins:** kills, high-fives 👋, bosses, rounds survived, knockouts, ascending.

## Code
- `public/js/emoji/rules.js` — the shared rules and the `Arena` (browser `<script>` and Node `require`).
- `server/emoji/engine.js` — the match clock, robots' arenas, attacks, knockouts, results. `brain.js` — robot pilots.
- `server/emoji/index.js` — the `/emoji` socket namespace. Clients send arena snapshots (~9/s); the server relays them
  as `minis` (8/s), and delivers `incoming` attacks.
- Client: `net.js`, `game.js` (runs your arena, input, HUD), `render.js` (canvas), `sound.js`, `main.js` (screens).
- Testing: `/emoji?test` exposes `window.__emoji.step(ms)` to drive frames by hand (a hidden browser pane runs no
  animation frames). `EMO_TEST_PACE` speeds up the server clock.
