# The Emojii Game 2

`/emoji` — a 1–12 player emoji shooter battle royale, grown out of *The Emoji Game: Remastered* (same emoji, the
purple-and-blue party look, its two tunes and its laugh).

## Three modes: 🎉 Party, 🕹️ Classic and 💀 Nightmare
Picked on the home screen (Play vs robots) and by the host in the lobby (`settings.mode`; `engine.MODES`).
**Party** is everything below. **Classic** is the simple old arcade game (`R.CLASSIC`, `arena.classic`):
- **Everybody is Smiley** 😀 (`Arena` forces the hero; `engine.heroOf` shows Smiley in the match and the results,
  and everybody's own pick is kept for the next Party match). No hero picker in Classic, at home or in the lobby.
- **One gun** that powers up: catch a **🆙** and it goes up a level, one more beam each time, fanning out wider
  (`CLASSIC_GUN`, levels 1-5), and level 6 is the 😁 **Mega Grin** (five piercing lasers). 🆙 come from a **kill
  bar** (`upNeed()`: 20 kills, then 20 more every level), now and then a golden elite (20%), and every boss (a 🆙 and
  a ❤️ fly straight to you). A 🆙 at full power is +500. **A hit costs a heart and a level, but the 🆙 pops out** and
  you can catch it again.
- **More upgrades past the Mega Grin** (user, 2026-12-06: "in classic can you do alot more up grades to eapons, and
  implement in the other game modes too"): the gun goes on to **12** (`CLASSIC.gunMax`, `arena.gunLv`,
  `gunTop()`). Levels 7-12 keep the Mega Grin and add more guns, like the old shooters' options (`CLASSIC_EXTRAS`):
  🌟 Star Fan, 🛩️ Wingman, a wider fan, two wingmen, three, and **MAX POWER** (a fan of 7 and four wingmen). Each
  🆙 past the Mega Grin says what it brought ("POWER 8! 🛩️ Wingman"); the POWER meter has twelve bars (pink from the
  Mega Grin on). Past 6 every level takes `upLate` (30) more kills, and the extra guns hit at `extraDmg` (25%) of
  Party's: robot runs showed that what really helps is not their damage but the **buffer** (with levels above the
  Mega Grin, a hit no longer knocks you off it; even at 0% damage robots went from 3.1 to 5.1 of 8 ascending in Full).
  Robots now: Full ~6.3 of 8 (was 3.1; Party ~5.3), Quick ~6.1, Extended ~5.3. **Nightmare** stops at level 8
  (`NIGHTMARE.gunMax`: Star Fan and one Wingman), so a hit there still costs you the Mega Grin sooner: robots ~1.2
  of 8 (was 0.33).
- **★ Power stars** (Party and Big Screen, the same request): a weapon at level 5 (or evolved) keeps going on the
  upgrade cards: a gold **★ POWER n** card, ★1 to ★5 (`R.STARS`, `arena.stars`), each +20% damage
  (`starMult()`, applied in `damage()` and `hurtBoss()` by `arena.src`) and 6% faster firing (in `fire()`'s
  `cd`) for that weapon only. The side panel shows ★n by the weapon, the results "5+3". Robots rate them just
  under a level-up of a weapon they have (brain.js). Robot runs: Party Full 5.3, Big Screen 5.0 (no real change for
  robots).
- **Five hearts, three bombs** a stage; **every button is the bomb** (click, Space, X, right-click; 0.6 s between
  two). No XP, cards, coins, shop, gifts, specials, relics, chests, deals, synergies, shrines or twists; no dock at
  the bottom (the whole field is yours). High-fives still heal (every second one).
- **The hand-made stages in their usual order** (`classicPlan`, no surprise events or boss twists), and 5-second
  breaks. Enemies get 12% tougher a stage and bosses a little, both only up to the last stage of a Full game
  (`tierMax`), so Extended is longer, not crueller. The Sweaty Aubergine keeps to the top 80% of the screen
  (`bossLow`): your gun only shoots up.
- Classic kills are worth 0.75 of Party's (the spread gun mows down far more), so scores, and the hat tickets they
  win, come out about the same. Beating the final boss ascends you just the same: *you have ascended, you have
  become stone*.
- The look: a CRT (scanlines, a rolling band, a vignette), a green frame, an arcade status bar at the bottom
  (blinking 1UP, six-digit score, POWER, BOMB) in the Press Start 2P pixel font, chiptune music (`chipboss`,
  `chipfinal`, `chipbreak`), and a big simple side panel: hearts, the POWER meter with the next-🆙 bar, the bomb
  button and the streak. Results show the gun's power as six bars.
- Balance (robots, `sim` runs): Full, about half the robots ascend (Party about 40%); Extended about a quarter (as
  Party); median scores about the same as Party.

**Nightmare** 💀 is Classic thrown into a bullet hell, for experts (`R.NIGHTMARE`, `arena.nightmare`, which also
sets `arena.classic`: everything above holds unless said otherwise):
- **Only the dot can be hit**: a glowing dot in the middle of Smiley (`hitR` 4 px; `reachOf()` swaps every hit
  check). Bullets that brush past are **grazes** (+20 each, `grazeR`); every 40 grazes earn a 💣 (up to 3, then
  points). A bar under the bombs in the side panel fills as you graze.
- **Three hearts, one bomb a stage, no healing**: high fives give points only. Beat a boss **without a scratch**
  (`flawless`) and a ❤️ flies to you with +1,000 × stage; get hit once and it is gone (a 🏅 in the side panel shows
  whether this fight is still clean). The no-hit multiplier climbs faster (`NIGHTMARE_NO_HIT`).
- **Fiercer enemies**: bullets fly 10% faster; invaders, UFOs (a fan of three) and butterflies aim at you and shoot
  more often; dying enemies spit a bullet back at you (`revenge`; an elite, a ring), never from right next to you
  and never germs or mines.
- **Fiercer bosses** (`nightmarePlan`): thicker patterns, 22% more often (their helpers at the usual pace), angry at
  60% health, and an extra attack each (`NIGHTMARE_ATTACKS`): a **stream** (shot after shot at wherever you are now)
  or a **bloom** (a ring that stops dead, flashes, then fires at you). Lady Bugzilla and the Dragoon get no extra.
- **Fair warning**: every big attack is wound up first (`tell`, 0.45 s: the boss glows inside a closing yellow ring, its
  bullet's icon above it, a tick sound), and the Aubergine shows a flashing arrow before each dash (`dashTell`).
  The final Aubergine's chasers are slower and give up after 6 s (`chaserLife`), and it has 85% of its health
  (`finalHp`).
- Same hand-made stages in the same order every game (learn them), its own best score on this device
  (`best.nightmare`), a red CRT, darker chiptunes (`nightwave`, `nightboss`), and a 💀 NIGHTMARE results panel with
  🏅 flawless bosses. Its own wiki tab.
- Balance (robots, `sim` runs): Full, about 5% ascend (Classic about half); Quick about 18% (its last round is
  tier 3 since the balance pass below); Extended, a few
  reach the Aubergine and none beat it in the test runs. Robots dodge bullets well (the dot is tiny) and die mostly
  to chasers and crowded waves. Survivors score high: a clean run keeps the faster multiplier at ×5.

**Shields** (both modes): a shield that takes a hit puts out bomb fire and clears bullets around you
(`breathingRoom`) and keeps you safe for 1.5 s, so the no-hit multiplier really survives it.

## Every game is different (procedural)
- The server picks a **seed** for every match (`engine.start`); from it, the same everywhere (clients, server,
  robots), `rules.js` generates:
  - the **stage order** (`stageOrder`): Warm-up first, the Sweaty Aubergine last, the stages in between drawn and
    shuffled (Quick 1 of 9, Full 4 of 9, Extended 7 of 9; Deep Dive and Snow Day are two of the nine, Party only);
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
- Difficulty: Full goes by the round; Extended climbs one step per round played (`R.tierFor`), so enemies get
  tougher and bosses met later have more health; Quick jumps ahead (tiers 0, 2, 3: two rounds of upgrades is not five,
  so its final boss is met at tier 3; robots beat it about as often as Full's, 77% vs 75%).
- New enemies: 🦋 butterflies (Galaga: swoop into formation, then dive), 🧿 mines (burst into a ring of bullets when
  killed), 🌑 rocks (split in two). New boss moves: telegraphed lasers (a yellow line first), a tractor beam that hauls
  you up (slide sideways out of it), fire sweeps and meteor rain.

## Arcade abilities
- **Smart bomb (X / middle click):** 2 a round (+1 per Bomb Bag); every bullet vanishes and pays out, everything
  takes a blast, a moment of safety. Also a shop item and a power-up (🎇).
- **Graze:** bullets that only just miss pay out and charge your special.
- **Weapons:** 🛩️ Wingmen (options that trail you; ✈️ Squadron), 🌈 Rainbow Laser (a column straight up; 🦄 Double
  Rainbow), 🧨 Firecrackers (rockets with blasts; 🎆 Fireworks Show). **Upgrades:** 🎒 Bomb Bag, 👟 Zoomies.
  Up to 5 upgrades now. **Heroes:** 🤖 Robo (🔆 Wave Cannon) and 👽 Alien (🌀 Time Warp).

## The gun range: shotgun, sniper laser, charge cannon, minigun
Four more Party weapons (13 in all). They come up as cards like the others, robots take them too, and each has its own
layered Web Audio sound (`sound.js`) and hit effects (`game.js`: `blasterFire`, `snipe`, `moonFire`, `moonBoom`).
- **🔫 Blaster** (shotgun): a cone of 5 → 9 pellets with a short reach (0.4 s) that shoves what it hits back up the
  screen (`push`); best up close, pierces at level 5. 🌊 **Tidal Blaster** (+👟 Zoomies): 14 piercing pellets that
  shove twice as hard. Sound: a boom with a crack on top and a thump, then the pump (chk-chk).
- **🔭 Sniper Laser** (aim, then fire): a sight locks onto the toughest thing on screen (the boss first) and follows
  it (`arena.snipe`); 0.55 s later (0.4 from level 3) one laser shot goes through everything on that line to the edge
  of the field (`snipeLine`). 💠 **Hyper Scope** (+🍀 Luck): three sights (spare ones double up on the boss), every
  shot a crit. Sound: three lock-on beeps, then a crack, a laser and an echoing boom. The beam is cyan (pink evolved):
  player things are never red or yellow.
- **🌕 Moon Cannon** (charge attack): a moon in front of you fills in 🌒 🌓 🌔 🌕 (`arena.moonF`, about 2 s; paused
  while docked), then rolls up the screen through everything and bursts at the top or on the boss (the boss takes the
  blast ×1.3). 🌞 **Sun Cannon** (+💪 Might): charges twice as fast, a huge sun, a huge blast. Sound: a whine that
  climbs over the last stretch of the charge, a deep whoomp, a burst with falling sparkles.
- **🍿 Popcorn Gatling** (minigun): spins up, rattles off a burst of popcorn, winds down and cools off (`arena.corn`);
  two barrels from level 4, and at level 5 each kernel pops into 3 bits when it hits. 🌽 **Corn Storm** (+🔥 Hot
  Streak): never stops, three barrels, every kernel pops. Sound: a spin-up, quick pops, a wind-down.
- Balance. Bench (damage per second, enemies held in place) on a boss close up at levels 1 / 3 / 5 / evolved:
  Blaster 6 / 9 / 11 / 28, Sniper 3 / 6 / 10 / 38, Moon 4 / 7 / 12 / 26, Popcorn 4 / 6 / 12 / 33 (Smile Beam
  4 / 12 / 18 / 52, Rainbow Laser 4 / 6 / 8 / 22, Firecrackers 2 / 8 / 18 / 31). Robot sims (Party Full, every robot
  handed one gun at the start): the Sniper and the Moon never miss the boss, so they came out on top with Firecrackers
  and were toned down (the Sniper hits softer and slower, the Moon's boss blast ×1.5 → ×1.3); the Blaster came out
  last and got more reach and punch. With all four in the card pool, robots ascend as often as before (3.95 of 8 vs
  3.67 over 8 runs each, within the noise) and bosses fall just as fast.

## The gun heroes and gun synergies
Two more heroes (12 in all), each starting with one of the new guns, and four synergies for the guns.
- **🤠 Cowboy** (🔫 Blaster, 4 hearts). 🕛 **High Noon** (16 s): time slows, a bell rings and six numbered sights
  lock onto the six toughest things on screen (spare sights double up, spread out across the boss), follow them for
  a beat (`NOON.aim`, 0.45 s), then six lavender shots ring out one after another (`NOON.gap`), each going through
  everything on its line (`snipeLine`). With nothing on screen they fan out across the top. Sound: a struck bell and
  a whistle, then six cracks with the odd ricochet.
- **🧑‍🚀 Astronaut** (🌕 Moon Cannon, 4 hearts). 🌝 **Moonrise** (14 s; was 18): a giant moon (`giant`, radius 74) rolls
  up the whole screen from just in front of you, crushing everything and wiping every bullet it touches, then bursts.
  Sound: a deep rumble that rises into a bright major chord.
- **Synergies** (10 now):
  ⚡+🔭 **Railgun** (each enemy a sniper shot goes through zaps the nearest other enemy for half),
  🔫+🛡️ **Riot Shield** (your pellets knock enemy bullets out of the air),
  🌕+🪐 **Eclipse** (a winding violet ring round your moon pulls enemies in as it passes, `ECLIPSE_REACH`),
  🍿+🪙 **Caramel Corn** (popcorn turns gold; popcorn kills drop an extra coin).
- Balance (robot sims, every robot playing one hero, 3 × 8 runs of Party Full; mean robots ascended of 8):
  Knight 5.0, Cowboy 4.0, Archer 3.9, Alien 3.7, Robo 3.3, Smiley 3.2, Wizard 2.9, Astronaut 2.9.
- Phones: the hero picker is four rows of three (big enough to read), and the home screen can no longer be pushed
  wider than the phone.

## ⚡ Perfect timing: beat rings, pink parries and the super meter (Party)
A skill layer on top of the shooting (`R.BEAT`), after the closing circles of rhythm games and the pink parries of
cartoon run-and-gun games. All the names and pictures are our own.
- **Beat rings** (`arena.beats`, `beatTick`): in a boss fight, every 5.5-8.5 s a chain of 3-5 numbered rings lands
  on the boss in a line, an arc or a zigzag; in a wave, every 8-13 s a chain of 1-3 lands on the toughest enemy well
  inside the field. Each ring has a circle closing in on it over 1.05 s, and the rings close 0.42 s apart (a rhythm).
  **Strike** (click, Space or Z; tap on a phone) as the circle meets the ring: within 0.075 s **PERFECT** (1.5% of the
  boss's health, +100 × (tier + 1), half a card), 0.15 s **GREAT** (0.6%, +40, a quarter), 0.23 s **OK** (0.2%,
  +15); later,
  or a strike up to 0.45 s early, is a **MISS** (any earlier does nothing). Rings go in order, ride along on what they
  are on and vanish quietly if it dies. On an enemy, the rings before the last never kill it; a PERFECT on the last
  one finishes it. Every ring of a chain PERFECT is a **FULL COMBO** 💯 (+200 × (tier + 1) and a whole card).
  Points from the timing game are raw (no no-hit bonus on top), but the crown and Chaos multipliers apply.
- **Pink parries** 💗: a boss volley has a pink bullet in it about half the time (fewer in a steady spiral), and 7% of
  enemy shots are pink. A pink bullet hurts like any other, unless you strike as it reaches you (within 34 px of
  touching, or up to 0.14 s before it arrives): a **PARRY** freezes the arena for a beat, gives you a card, 0.35 s of
  safety and +80 × (tier + 1), and the heart flies back at the boss (1% of its health) or the nearest enemy. As one comes
  close, a pink circle closes in on it and turns white when it can be parried. Pink is the fourth colour of the
  danger system: red hurts, yellow warns, **pink means "parry me"**.
- **The super meter** 🃏: five cards in the special box, filled by PERFECTs (½), GREATs (¼), FULL COMBOs (1) and
  parries (1). With all five, the special box turns pink and your next special is a **SUPER**: it goes off even
  while the special is still charging (and leaves the charge as it was), and everything you do hits twice as hard
  for 2.5 s (`superT`).
- **The click is the ring's**: while a ring is showing (or a pink bullet is in reach) a click or Space strikes
  instead of firing your power-up; Z only ever strikes.
- **Feel**: the grades pop up big where the ring was (PERFECT pink, GREAT cyan, OK lavender, MISS grey) with rings
  and sparkles, a combo count from ×3, a tiny freeze on a PERFECT and a longer one on a PARRY. Hits ring out in tune
  with the music and climb its scale as the combo grows (`beatPerfect`, `beatGreat`, `beatOk`); a miss thunks; a
  parry is a bright metallic ding; a full meter plays a climbing arpeggio and a SUPER a sub drop and a big chord.
- **Robots** play it too, about as well as an average player: each ring they strike off the beat by a random amount
  (spread 0.07-0.23 s, tighter the better they are), they skip 15-30% of the rings, and they parry 15-45% of the pink
  bullets that reach them. Classic and Nightmare have none of it (their one button is the bomb).
- The run summary counts timing damage as 💯.
- **Balance** (`sim_classic3`, 4 × 8 Party games of 8 robots, full length): on average 5.1 of the 8 robots reach
  the end against 4.1 without it, boss fights take as long as before, and scores are about a fifth higher. A
  first version paid three times as much and made the game far too easy (6.2 ascents, scores × 2.4).

## Lucky boxes 🎁🍀 (Party)
Inspired by kart racers' item boxes (the odds depend on your place, so the races stay close), Super Mario Bros. 35's
item roulette and the power-ups there that swap the music while they last. All the names and pictures are our own.
- **The roulette:** a 🎁 spins for 1.5 s like a slot machine (a reel in the power-up box, ticking as it slows, and a
  bubble over your head), then lands on what you got. Flying into a box while one spins, or while you hold a
  power-up, pays +2 🪙 instead. Robots spin too.
- **Luck** (`BOX_ODDS`, `boxOdds`, `luckFor`, `standingOf`): by your place among the players still in (on points),
  one better on your last heart: 👑 the leader, 🍀 near the front, 🍀🍀 behind, 🍀🍀🍀 at the back. Players level on
  points share the better place, and everybody level (the start of a game) is plain 🍀. The three clovers in the
  power-up box light up with your luck. The leader mostly gets coins, shields and small attacks; the back gets the
  big three (🍔 🦄 ⚡) about a third of the time. About half of every box is still an attack, as before. Each client keeps
  its own arena's `standing` up to date from the live scores; the server does it for robots.
- **🍔 Mega Burger** (`burger`) and **🦄 Rainbow Rush** (`unicorn`): 6 s of nothing hurting you (sabotage
  bounces off too). Whatever you touch gets squashed (`crushTick`: every 0.2 s, 8 × might to enemies, and 0.4% of a
  boss's health: 2% a second), and bullets that touch you vanish. The Mega Burger makes you 2.6× as big (wobbling as
  you grow and shrink); a Rainbow Rush shoots 1.8× as fast, moves quicker, glows every colour with a rainbow trail and
  rainbow shots. Each has its own music while it lasts (`S.overlay`: the `mega` and `rush` styles in score.js), and
  everybody's tiles show you huge or in a rainbow ring. Robots charge into the boss while it lasts.
- **⚡ Thunderbolt** (`thunder`): an attack that always goes to whoever is in the lead (`EmojiGame.leaderFor`; the
  sender's own target is skipped). After the usual warning, a storm cloud's mark follows the leader for 0.8 s, stops
  and turns hot, and 0.6 s later lightning strikes the whole lane: one heart, unless they moved out of it (or are
  unstoppable). Robots dodge it once the mark stops.
- **💰 Jackpot** (`jackpot`): 20 coins burst out of you and fly back in. Mostly for the leader.
- None of the four is ever in the shop. Classic and Nightmare have no boxes, so no luck either.
- **Balance** (robot simulations, Party): about 3.5 of 8 robots ascend in Full (3.4 before, 60 matches each) and 3.2
  in Extended (3.6 before, a small sample), so the game is as hard as it was; the luck moves *who* gets through. The
  first try (7 s modes, more big ones, a harder stomp, fewer attacks in the boxes) had 4.7 ascending in Full.

## 🌊 Deep Dive: a stage under the sea (Party)
A tenth stage (`ROUNDS[9]`), in Party's shuffled middle only (Classic and Nightmare keep their hand-made stages).
- **The look**: deep blue water, lighter at the top, with shafts of sunlight swaying down, bubbles wobbling up and
  specks drifting down (the `sea` ambient); fish, shells and coral as scenery.
- **🐡 Puffer** (`movePuffer`): drifts down; come within about 200 px (or leave it 7 s) and it puffs up for 0.85 s,
  shivering, with a yellow ring closing in on it, then bursts into 10 spines. Pop it first and it just pops.
- **🦑 Squid** (`moveSquid`, `SQUID`): swims in spurts (squeezed thin as it pushes off); every 3-4.4 s it stops, a
  yellow ring of its reach (92 px) fills up for 0.8 s, and it gives off a shock that hurts inside the ring.
- **🐍 Sea serpent** (`moveSnake`): seven pieces, the head weaving down the screen and every piece 22 px behind the
  one in front. Break a piece in the middle and the piece behind it becomes a head: it swims on as two. Every piece
  hurts to touch (red outline); never a golden elite.
- **🦈 THE FIN-ISHER** (`shark`): sways across the top, spits 🦷 teeth at you, sends **bubbles up from the bottom**
  (`rise`: yellow arrows show the columns first, with a gap to slip through), summons puffers, and once angry
  **lunges** (`lunge`): it turns to face you, a wide yellow lane and a target circle show where it will go (fixed once
  shown: move out of it), then it shoots along it and swims back (at most about 1100 px a second: fast, never a jump).
- **The deep's treasure** (7 relics): 🍩 Sprinkle Donut (+1 heart and room for it), 🧃 Juice Box (a boss you beat heals
  2), 🦔 Hedgehog (losing a heart shoots 16 spines), 🎯 Bullseye (crits triple, `critMult`), 🦷 Shark Tooth (+15%
  damage per missing heart), 🧊 Ice Cube (every 15th kill freezes everything within 170 px for 2 s), 🎸 Power Chord
  (legendary: every 6 s a chord rings out from you, wiping bullets within 150 px and hitting what is there, `CHORD`).
- **⏰ Alarm clock**: golden elites drop one a quarter of the time (Party). Grab it and **everything freezes** for 3 s
  (the boss for 1.5 s): enemies, their bullets, the boss's attacks. Frozen things get an icy shell and a snowflake;
  touching them still hurts.
- **Sound and music**: its own style (`sea`: slow swaying dub in dorian, everything landing on the third beat, a
  round sub bass, soft bell notes) and the shark's theme is fast twangy surf rock (a phrygian dominant `surf` scale);
  a puffer whoops as it swells and pops, a squid buzzes up then cracks, bubbles bloop, a lunge rushes then snaps,
  freezing shimmers, the Power Chord crunches, and the shark growls under a rush of water.
- **Robots** steer clear of a squid's ring, a puffing puffer, the lunge lane and the bubble columns.
- **Balance**: for a player with no upgrades at the same point in a game, about as dangerous as Stinky Skies or
  Butterfly Swarm; in 4 × 8 full Party games of 8 robots, 5.1 robots reach the end, as before it.

## ❄️ Snow Day: a winter stage (Party)
An eleventh stage (`ROUNDS[10]`), in Party's shuffled middle only, like Deep Dive.
- **The look**: a frosty night, the northern lights rippling across the top, snow falling in three layers (blown into
  streaks in a blizzard), drifts along the bottom; pine trees, mountains and a Christmas tree as scenery.
- **⛄ Snowman** (`moveSnowman`, `SNOW`): slides down to a spot near the top and lobs **snowballs** two at a time,
  one at you and one a little ahead of you (`lob`). A snowball sails high over everything (it can't hurt you in the
  air: no red outline), its shadow sliding along the ground, while a **yellow circle** closes in where it will land.
  Be somewhere else: the splat hurts inside the circle, then it bursts into 6 icy shards. After 15 s it slides away.
- **🐧 Penguin** (`movePenguin`, `PENGUIN`): waddles in from the side at about your height, honks, shows a **yellow
  lane** right across the screen (chevrons pointing the way) for 0.75 s, then belly-slides along it, head first.
- **❄️ Snowflake** (`flake`): drifts down, spinning. It **doesn't hurt** (no red outline, an icy glow instead):
  touching one chills you, a bit slower for a moment (`chillBy`, `effects.chill`). Never a golden elite.
- **🦣 THE WOOLLY BULLY** (`mammoth`): stomps from spot to spot (the screen shakes when it lands), throws 🧊, lobs
  big snowballs at you and around you, and starts **avalanches** (`avalanche`: yellow arrows at the top show the
  columns, with a gap to slip through, then snowballs roll down growing as they go). Once angry it trumpets a
  **blizzard** (`gust`): big yellow arrows down one side for 0.9 s, then for 2.6 s the wind blows you up to 110 px off
  your pointer (lean into it) and every bullet drifts with it; it also calls penguins.
- **🌨️ Blizzard** (`EVENTS.blizzard`, `stage: 10`): a surprise only Snow Day has: two long gusts in a row.
- **The snow's treasure** (6 relics): 🧣 Woolly Scarf (a free shield every round), 🧦 Stocking (a lucky box spins for
  you every round), ⛸️ Ice Skates (faster, and nothing slows you: no chill, no 🐢, no frosty shots), 🔔 Jingle Bell
  (every 20th kill, the bullets near you turn into coins), ☃️ Snow Buddy (a little snowman rides beside you and lobs a
  snowball at the nearest enemy every 1.4 s, `BUDDY`), 🛷 Sleigh Ride (legendary: every 8 s a sleigh and two reindeer
  fly across, dropping 5 presents on the enemies below, `SLEIGH`). The run summary counts ☃️ and 🛷 damage.
- **Sound and music**: a bouncy winter tune (`snow`: major key, sleigh bells on every eighth, a music-box lead) and
  the mammoth's slow heavy stomp (`stomp` drums, harmonic minor, sleigh bells still jingling). Snowballs whoosh up and
  land in a crunchy splat, penguins honk twice and slide with a long shhh, a chill tinkles, the wind rises then howls,
  avalanches rumble, the mammoth trumpets, its stomps thud, the sleigh jingles past, presents pop.
- **Robots** keep out of the landing circles (reacting late, as a person does), off a penguin's lane and out of the
  avalanche columns, steer round snowflakes, and lean into the wind.
- **Balance**: a wave of Snow Day hits a robot with no upgrades about 3.7 times (Deep Dive 4.5, Stinky Skies 4.8);
  robots dodge the landing circles better than people will. The mammoth takes about as long as the shark (35 s vs
  37 s in the boss bench). In 4 × 8 full Party games of 8 robots, 5.2 reach the end (5.1 before).

## Treasure, deals and combos (the roguelite layer)
- **Relics** (`RELICS`, 30): treasures that last the whole game, in three rarities (common blue, rare purple,
  legendary gold). Every boss but the last drops a **chest** 🧰 (rarer ones later in the game) that floats down and
  waits: fly into it (or the break opens it) and pick 1 of 3 relics, one as rare as the chest, none rarer. For
  example 🍀 double crits, 🧸 shrug off 1 hit in 7, 🌋 kills erupt, 🏓 a third of incoming sabotage bounces on to
  your target, 🔮 sabotage halved, 👑 points ×1.25, ⛈️ lightning every second, 🌠 every weapon +1, 🐣 one revive.
- **Deals** 😈 (`PACTS`, 6): from round 2, a break may (35%) offer a deal in place of its third card: something big
  at a price (🩸 +50% damage / −1 heart, 💸 double coins / dearer shop, 🎲 points ×1.3 / tougher enemies,
  🔥 faster shooting / faster enemy bullets, 🧟 +2 hearts / no healing high fives, 🕳️ a legendary relic / no-hit
  bonus capped at ×3). At most 3 a game, and never taken for you when time runs out.
- **Synergies** (`SYNERGIES`, 10): two weapons (or a weapon and an upgrade) team up the moment you have both, with an
  animation of the two crashing together: 🧄+🪐 Stinky Planets, ⚡+🌈 Prism, 🛩️+🧨 Air Strike, ✨+🌟 Starlight,
  🪐+🧲 Gravity Well (planets eat bullets), 💘+🧨 Love Bombs; and the gun synergies ⚡+🔭 Railgun, 🔫+🛡️ Riot Shield,
  🌕+🪐 Eclipse, 🍿+🪙 Caramel Corn (see The gun heroes).
- **Shrines** ⛩️: a surprise event from round 2. Hover over one with the coins (10, +3 per tier) to pray: a relic
  (25%), two gifts (40%), a full heal (20%) or nothing. Unvisited ones fade away.
- **Combo counter:** a chain of 5+ kills shows on the right, growing and changing colour, with a timer bar.
- **Run summary:** the results show your build (weapons with levels, ★ evolved, relics by rarity, deals, synergies),
  where your damage came from (the top 5 sources as bars: every hit is tallied by `Arena.src`), your best chain and
  near misses.
- **Hats** 🎩 (`HATS`): only for looks. Every game wins **tickets** 🎟️ (`ticketsFor`: 1 for playing, +1 per 50,000
  points, +3 for a win, +3 for ascending, 10 at most), kept on the device like the best score. Trade them for hats in
  the 🎩 Hats wardrobe on the home screen (Cap at 3 ... Crown at 70); the results say when a game wins you a new one.
  Hats show in the lobby, on the minis and on the podium; the server checks them and some robots wear them too.
- **Loot boxes** 📦 (`LOOT`, `LOOT_RARITY`, `lootRoll`): the only way to get the 13 rare hats. In any mode, a round
  may (25%; 60% until you have opened your first) send a box zipping across your sky 8 to 26 s in, on a wavy line,
  for about 4 s: no magnet pulls it in, so you have to fly into it. Catch it and a strip of hats rolls on a card at
  the side of the screen while you play (over the kill feed; on a tall screen, just under your arena), ticking as it
  slows down onto yours: rare blue 70% (🐸 🌸 🧁 🍉 🪖 🍄), epic purple 25% (🦜 🐙 🎃 🦀), legendary gold 5%
  (🔥 💎 🌈), each with its own fanfare. A new hat flies off the card onto your head (and the server shows it to
  everybody at once: `setHat`); one you have already pays 🎟️ 3 / 6 / 15. Owned loot hats are kept on the device
  (`lootHats`); they glow in their rarity's colour when worn, and legendary ones sparkle. The wardrobe shows them all
  in their rarity's colour with the odds, the missing ones greyed out. Only your own arena gets boxes (the robots'
  arenas on the server never do), and they change nothing in the game.
- **📒 The Sticker Book** (`STICKERS`, `STICKER_PAGES`, `Tally`, `careerAdd`; the page's `book.js`): goals to play
  for, in every mode. 44 stickers on five pages: 👑 Bosses (one for every boss), 🏆 Big wins (win, ten wins, ascend in
  each mode and in Extended, 250,000 in one game, 25 games), 🎯 Skill (a PERFECT, a full combo, 25 parries, a SUPER,
  a 200 combo, ×5, 60 grazes in a game, a boss beaten without losing a heart), 🍀 Luck (each big lucky box prize, a
  loot box, 10 loot boxes, a shrine's relic, a legendary loot hat) and 💪 Builds (evolve, a synergy, 5 relics, 3 deals,
  a 40-bullet bomb, a knockout, 100 high fives, 5,000 kills, all 12 heroes). Your **career** (every game added up:
  totals, bests in one game, one-off feats, bosses beaten and heroes played) is kept on the device; the game being
  played counts as it goes (a `Tally` of the arena's counters and events, added to the career every half second), so
  the moment you reach a goal a sticker **slaps onto a card** at the side (it flies in huge and spinning, lands with a
  papery thwack and squashes flat, shiny ones glow blue, gold ones sparkle and sing) and pays its tickets 🎟️ (1 / 2 /
  5). When the game ends it is added to the career for good (once, by its code and seed; leaving early still counts,
  just not as a game played), and the results show the new stickers slapping down in a row. The book (📒 Stickers on
  the home screen, with a pink dot for new ones) shows the stickers you have stuck in, crooked, with a white die-cut
  edge, and the rest as ghosts with their goal and a progress bar. **A full page wins its hat** (🐲 Boss Slayer, 🏵️
  Rosette, 🎯 Bullseye, 🍀 Lucky Clover, 🪐 Ringed Planet; the whole book: 🦚 Peacock), only ever from the book
  (`BOOK_HAT_IDS`: never for tickets, and robots don't wear them).
- **Tougher later, to match the treasure:** enemy health climbs 42% per tier, bosses get +7% health per tier and
  attack faster from tier 3. In robot simulations about 3.3 of 8 robots ascend in Full (3.4 before relics) and 2.6 in
  Extended (2.25 before).

## How it plays
- **Everybody plays their own arena** (like a falling-block battle royale). Your hero follows the mouse; weapons fire by
  themselves (a vertical shooter with a pinch of Vampire Survivors).
- **Rounds:** wave → **boss** → 14 s break. Full = 6 rounds, Quick = rounds 1, 3 and 6.
  Bosses: **Meownicide** 😼👑, Mega Bomb 💣, Bonkers 🤡, The Mothership 🛸, Octo-Doom 🐙, and the final boss **THE SWEATY AUBERGINE** 🍆💦: it dashes about (a flashing yellow arrow shows the way first),
  rains sweat drops (with a gap to slip through), spits out sweaty mini-aubergines and goes into SWEATY MODE at half
  health. Beat it to *ascend* 🗿. Every boss adds extra attacks when it is ENRAGED (below half health).
- **Roguelite:** gems give XP; each level and each round survived is an upgrade pick (cards in the break). 13 weapons
  (✨🌟🪐⚡🧄💘 and more below, up to 4, 5 levels) and 8 passives (up to 4).
- **Heroes** (each with its own weapon, hearts and a right-click / E special): Smiley 👋, Wizard ☄️, Knight 🛡️,
  Archer 🏹, Ninja 💨, Angel ✨, Vampire 🦇 (a heart back every 45 kills; bat swarm), Super 💥 (garlic + beam; a punch
  straight up the screen), Robo 🔆, Alien 🌀, Cowboy 🕛 (High Noon: six sights, six shots) and Astronaut 🌝 (Moonrise:
  a giant moon).
- **Evolutions:** a weapon at level 5 plus its partner upgrade can evolve: ✨+💪 Mega Grin 😁, 🌟+⏩ Supernova 💫,
  🪐+🧲 Galaxy 🌌, ⚡+🍀 Thunder God 🌩️, 🧄+🛡️ Stink Cloud 🤢, 💘+❤️ Cupid Storm 💞.
- **Enemies:** 💩🦠👻👾🛸🍆💣 plus 🐝 bees (from round 3: hover, aim with a yellow line, then dive) and golden 👑 elites
  (3× health, score and loot).
- **Health and healing:** heroes have one more heart than before (up to 8 with upgrades) and a longer moment of
  safety after a hit; every second 👋 high-five heals a heart.
- **🛟 Nobody is knocked out in the Warm-up** (user: "people are dying too fast" ... "you shouldnt die"): in the first
  round (every mode but Nightmare) a hit that would take your last heart is caught instead: **🛟 SAVED!**, a green
  ring and 2.5 s of safety (it still costs your no-hit multiplier and your streak). When the Warm-up is over, every
  heart comes back ("ROUND CLEARED · ❤️ Every heart is back!"). `R.WARMUP`, `arena.safeRound()`; the hurt event
  carries `saved`, the break a `refill` event. Robots: nobody out in round 1 (it was rare for them anyway: people
  get hit far more than robots), 5.4 of 8 ascend in Full.
- **Upgrades sooner:** early levels need little XP, weapon cards come up more in the first rounds, and a level-up
  mid-fight deals a strip of quick-pick cards at the top: fly into one to take it (or they wait for the break).
- **Quick shop:** hovering an item buys it in 0.2 s; prices are lower and coins drop more often.
- **Wiki:** 📖 on the home screen and in the lobby: tabs of big emoji cards (heroes, weapons and evolutions,
  upgrades, relics, deals, synergies, shop, enemies, bosses, surprises, effects, twists, scoring), one short line each, read from the same descriptions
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

## ⚖️ Balance pass (2026-12-05)
User: "can you do some balancing". Robot games (8 robots of mixed skill and random heroes, about 3,000 simulated games
in all), tallied per stage, boss, hero, mutator and weapon (a mode like `party@giants+zap` forces a mutator and hands
every robot a weapon). What was off, and what changed:
- **⏩ Quick's last boss** was met at full strength (tier 5) after only two rounds of upgrades: robots beat it 16% of
  the time (Full: 68%), 1.2 of 8 ascended. Quick's tiers are now 0, 2, 3 (`tierFor`): 70-77% beat it, 5.3 of 8 ascend.
- **😇 The Angel** won far too often (85% ascended, average place 2.2 of 8; the rest 3.5-5.6). Two causes, found by
  swapping weapons between heroes: 💘 **Love Missiles** home in and never miss, so they picked off the small fry before
  it got near (Smiley with them: place 4.9 → 3.8). Now softer and slower (`LOVE`: 2.4 damage, 3.5 evolved; a volley
  every 1.2 / 1.0 / 0.85 s, 0.72 evolved). And ✨ **Blessing** healed *and* shielded, and robots (rarely hurt) banked
  three shields through the easy rounds to spend at the last boss, each one saving the multiplier. Now a heart back,
  or with every heart a shield, one at a time (and 36 s, was 28). After: place 3.7-3.9 (level with the Knight),
  65-72% ascend.
- **🧙 The Wizard** was last (43% ascend in Full, 3% in Quick): its ⚡ **Zapper** only reached a boss within 300 px, and
  a boss sits at the top while you are at the bottom, so its own weapon did nothing in a boss fight (adding the Zapper
  to a robot changed nothing: 4.7 ascended vs 4.5). Now the lightning arcs up to a boss from you (`ZAP_BOSS_REACH`
  600) and each jump left adds ¾ of a hit there. After: 53-69% ascend.
- **🤖 Robo** scored lowest in every run (place 5.0-5.4): 🛩️ Wingmen did half a beam's damage at level 1. Wingmen
  shots 0.7 → 0.9 (evolved 1.1 → 1.3). After: place 4.8-5.0.
- **Mutators** (vs none 4.5 ascended): 🩸 Glass Cannon 6.6 and ⏩ Turbo 6.3 were the *easiest* games, 🐘 Big Bosses by
  far the hardest (3.0; the last boss lasted long enough for its aubergines to win). Glass Cannon +50% → +30% damage;
  Turbo fire ×1.3 → ×1.2, enemy bullets ×1.15 → ×1.2; Big Bosses health ×1.5 → ×1.2. After: Glass 5.3, Turbo ~6
  (robots dodge faster bullets easily; people won't), Big Bosses 3.8 (still the hard one, as the name says).
- Left alone: the middle stages are all gentle for robots (1-3% knocked out a round; the last boss takes 40%), which
  suits a party game with people in it; Classic's round 2 (Stinky Skies' germs while the gun is weak) knocks out 7%,
  a small bump; the 🔭 Sniper Laser and 💘 Love Missiles were the best extra weapons (+1.8 ascended when every robot
  had one), 🍿 Popcorn and 🧄 Garlic the least (+0.3).
- Scratch tools (outside the repo): `sim_bal.js` (one batch → JSON), `bal_run.js` (batches in parallel, merged),
  `bal_report.js` (tables).

## ⚖️ Balance pass 3 (2026-12-06)
User: "continue development and balancing". Robot Party Full games, 256-512 per setup:
- **The last boss was a wall:** 0-4% of robots were knocked out in each round before it, 44% at it, mostly by its
  mini aubergines and its ram. Its dash now winds up first in every mode, for 0.3 s (`FINALE.dashTell`; Nightmare
  keeps its 0.5 s), showing the flashing yellow arrow Nightmare already had. Final-round knockouts 44% → 33-35%; with
  the hero changes below, robots 5.3 → 5.7-5.9 of 8 ascend (weak robots 4.2 → 4.5-4.7), Big Screen 5.0 → 5.35;
  Classic about as before (6.3-6.4). Tried and left out: slower
  mini aubergines (they helped robots far more than people, who outrun them easily; and Classic jumped to 7.1), and
  robots that dodge the arrow (they stopped shooting and lost more than they saved).
- **😀 Smiley**, everybody's first hero, was last (60% ascend): a 5th heart → 67%. **🥷 Ninja** was next (59%:
  Shadow Step is a dodge for people, but robots get little out of it): fires 15% faster, like the Archer → 70%.
  (Average is about 70%.)
- **🧝 Archer** and **🧑‍🚀 Astronaut** were next (66% when every robot flew one): the Archer fires 20% faster (was
  15%) → 72%; Moonrise every 14 s (was 18) → 70%. Every hero is now within about 63-78% in mixed games (was 60-83%).
- **🖥️ Big Screen's 🐞 Lady Bugzilla** knocked out 9% (4% in Party): her butterflies formed up over the middle of the
  wide sky, robots followed her sideways, and the dives came at them from far off (2.2 butterfly hits a fight, 1.3 in
  Party). A squadron now forms up above you, hers fly along with her, and a dive swings sideways at most 320 px/s
  (`WIDE.dive`; 500 on the usual field) → 4%. Big Screen now 5.6 of 8 ascend, Party 5.6.
- **🐘 Big Bosses** boss health ×1.2 → ×1.1 (4.1 → 4.8 ascended; ~5.5 with no twist): still the hard one.
- Left alone: 🤠 Cowboy and 🧛 Vampire are the strongest (~80%), but a slower High Noon or less lifesteal hardly moved
  them; the weapons are all within 65-77%.
- Tools: `sim_bz.js` (one boss fight, usual field vs Big Screen, hits by cause), `HERO=ninja` (every robot flies one hero), `HEROK='{"classic":{"hearts":5}}'` (change heroes),
  `SIM=sim_bal_head.js` (the last commit's game, for before and after).

## ⚖️ Balance pass 4 (2026-12-06)
User: "continue". Robot Party Full games, 64-96 per setup; "+weapon" means every robot also starts with that weapon:
- **The weakest weapons.** With every robot handed one, 🔭 Sniper Laser 6.6, 🚀 Rockets 6.5, ⚡ Zapper 6.4 and 🌟 Star
  Fan 5.9 of 8 ascended, but 🧄 Garlic 5.6, 🛩️ Wingmen 5.5 and 🍿 Popcorn 5.5:
  - 🧄 Garlic hurts every 0.35 s (was 0.5) over 78 + 16 px a level (was 58 + 13) (`GARLIC`) → 6.2. Either change on
    its own did little (5.8, 5.7).
  - 🍿 a kernel hits for 0.85 (was 0.55; evolved 1, was 0.7) (`CORN`) → 6.1. A shorter spin-up didn't help.
  - 🛩️ a wingman's shot hits for 1.15 (was 0.9; evolved 1.6, was 1.3) (`WING`) → 6.1. Firing faster did about as
    well (6.2), but means more shots and more sound.
- In mixed games the weapons now span 72-80% ascended (was 63-77%). 🦸 Super starts with Garlic and was last (5.4
  when every robot was one); now 6.25, in the middle. 🤖 Robo 5.5 → 5.8. Every hero is within 5.8-6.7.
- Robots pick these weapons up too, so every Party game got a little easier: Full 5.7 → 6.1 of 8 ascend, Quick 6.3 →
  6.6, Extended 4.7 → 5.2, Big Screen 5.6 → 5.8. Classic (6.9) and Nightmare (1.15) are as they were.
- Left alone: the last boss is still where most robots fall (a third of them; its mini aubergines land about 2 hits
  on each), and 🤠 Cowboy is still the strongest hero (6.7).
- Tools: `KNOBS='{"GARLIC":{"tick":0.35},"CORN":{"dmg":0.85}}'` tunes these.

## Look and animation
- Every round has its own sky and drifting scenery (clouds and rainbows, stinky green, a retro Invasion grid, purple
  aubergines, volcanoes, sweat drops); a boss turns the edges red; a new round starts at warp speed.
- Enemies pop in, squash when hit and spin away when they die; a boss enters under a spotlight between cinema bars and
  swells up and bursts into confetti when beaten.
- Your face reacts (Smiley pulls faces; the other heroes get a sign over their head), leaves afterimages when you move
  fast and bobs when idle. The panel's score counts up, a lost heart breaks and falls, coins flip when they change, and
  upgrade cards are dealt in. Level-up cards mid-fight sit at the top, or low during a boss fight.
- A boss's chest floats down in a pillar of its rarity's light and bursts into coins; relic cards glow in their
  rarity's colour and deal cards smoulder red; a relic you take rises in a pillar of light with its name. An ENRAGED
  boss swells up, rings burst off it and the screen flushes red. The panel's treasure row shows your relics (with
  their rarity's glow) and deals, and your synergies sit beside your weapons.
- **Danger colours** (user: "some of the attacks are hard to differentiate"), so you can tell at a glance what
  hurts: 🔴 everything that hurts on touch (enemies, their bullets, a boss, a live laser, a bomb's blast and its fire)
  wears a glowing red outline that hugs its shape (render.js `ringSprite`: made once per emoji, colour and size step,
  then stamped with `emo(..., { ring })`); 🟡 every warning is yellow (a laser's aim line, a bee's dive line, a fizzing
  bomb's blast zone, a boss's wind-up ring and dash arrow, a bloom bullet about to fire, the ⚡ lane). Nothing
  friendly uses either: heart pickups glow green and Nightmare's hit dot is cyan. A fizzing bomb has no red outline,
  as it can't hurt you until it blows (shoot it).
- **The effects kit** (render.js `Fx`): besides the classic dots and emoji, **sparks** (thin streaks of light that shoot
  out and slow hard, drawn additively so they glow where they cross), **smoke** (soft puffs that swell, drift up and
  fade), **flares** (a four-pointed star of light that flashes for a fifth of a second at the moment of impact) and
  **confetti** (paper rectangles that tumble and flutter down, turning over as they go). Every kill flashes, sparks in
  the enemy's colours and puffs smoke (an elite also throws gold confetti); a hit chips sparks off where it landed and
  a crit flares yellow; getting hurt flares red; collecting a coin or gem twinkles; PERFECTs, parries and SUPERs flare
  in their colours; a boss going down is a white-hot flash, a starburst, a cloud of smoke and a confetti storm, and so
  are chests (more paper the rarer), relics and ascending. With a screen full of kills each one gets fewer frills.
- Floating numbers and words pop in (overshooting a little), jump up and settle, and fade at the end.

## 📺 Two views: Party and Big
User: "a bigger screen version which isnt in the tetris 99 style but in the normal game style". The **👥 Party view**
(the default) shows everybody's arena around yours. The **📺 Big view** is the normal game look; it's the same game in
every mode, only drawn differently. Switch with **V** or the 📺/👥 button (in the button row; on a phone in the Party
view, the round button in the corner). The choice is remembered on the device (localStorage `emoji.view`).
- **Your field as big as the screen allows** (render.js `layout(w, h, big)`): on a wide screen it is as tall as the
  screen; on a phone it is as wide as the screen and, on a tall phone, the whole height is used (the virtual screen is
  made taller, `vh` > 1920), so the field is about 20% bigger each way than in the Party view.
- **The stage spread edge to edge** (`drawWideStage`): the stage's sky lines up with the field's, and either side has
  the stage's big drifting scenery, stars and weather. The left is mirrored, a little further along in time, so it
  doesn't copy the field. A boss turns the screen's edges red. The field's edges glow in the stage's colour
  (`drawFieldEdges`).
- **A scoreboard instead of the little arenas** (game.js `drawBoard`): one row each, best first (🥇🥈🥉, face and hat,
  name, hearts, ⭐ knockouts, score). Your row is yellow; the one you're aiming at is red with 🎯. Click a row to aim at
  them, or to watch them once you're out. Attacks fly to their row. On a phone the others are big chips under the
  field, with the button row (emotes, view, sound, leave) drawn under them in place of the page's round buttons.
- **Live scores**: the scoreboard and your **#rank** go by the scores right now (`liveScore`: your arena's, the others'
  from their pictures 8 times a second). The server's list of players only catches up now and then.

## 🖥️ Big Screen: a fourth mode (the whole screen is your battlefield)
User: "a bigger screen mode as a new game mode with not in the tetris 99 style, your pov is the whole screen and all the
info is on the whole screen ... add it as a seperate gamemode so we can try and test it and improve it". A mode of its own
(`settings.mode = 'wide'`, the 4th button on the home screen and in the lobby, "NEW 🖥️ BEST" kept apart in
localStorage `best.wide`), so it can be tuned without touching Party. It is Party (heroes, cards, shop, treasure,
bosses), on a field nearly three times as wide.
- **The field** (rules.js `WIDE_FIELD`: 1744 × 860, the normal one is 640 × 860; `arena.F` / `arena.A` are the field
  and area each arena uses, `arena.wf` how much wider). Everything that spreads across the screen spreads across this
  one: `many(n)` doubles the crowd (`WIDE.spawn`), `fill(n)` scales rows of rain, meteors and coins to the width, and
  `rowXs(n, gap, cx)` centres rows (rockslides, invaders). The enemies that come for you (`HUNTERS`: ghosts,
  aubergines, bees, butterflies, UFOs, snowmen) are not doubled (`WIDE.hunt`): wherever they start, they all end up
  where you are. Bosses sway further, as fast across the screen as usual
  (`WIDE.sway`, `WIDE.swayRate`), and hop sideways (`WIDE.hop`). The shop is a centred bay of wider slots
  (`WIDE.shopW`) and you can fly down beside it. The break's cards are 35% bigger (`WIDE.cards`).
- **Things meant for you stay within reach** (`nearX`: within a normal field's width of you, `nearC` its middle):
  high-five hands, the Smiley's High Five Frenzy, shrines, gift boxes, and the hands and gifts of a surprise. **Nothing moves faster for the wider field**: poos wander to a spot near where
  they are (`roamX`; they used to cross the whole width in the same time, twice as fast), and a butterfly squadron
  swoops in from the sky as far from its formation as on the normal field (it came from the far edge, twice as fast).
  It forms up above you, Lady Bugzilla's squadrons fly along with her, and a dive swings sideways less fast
  (`WIDE.dive`; see Balance pass 3).
  The Sweaty Aubergine comes back your way once it is more than `WIDE.leash` normal fields away.
- **A heart more** to start with (`WIDE.hearts`), and **the Sweaty Aubergine has 85% of its health**
  (`WIDE.finalHp`): your gun fires straight up, and on the wide field you can't keep under it as much.
- **The screen** (render.js `layout(w, h, big, wide)`, `useField(true)`): the field fills the window edge to edge;
  no frame, no stage around it. The HUD floats on glass panels over the field (game.js `drawHudWide`): the stage and
  clock top middle; your score, multiplier, rank and kit top left; hearts, coins and level bottom left; power-up,
  special and streak/bombs bottom right (hidden once you are out). Top right (`drawBoardWide`): the buttons, whom you
  aim at, a slim scoreboard of eight (you always on it) and the latest knockouts; it fades right down while the boss,
  or you, are behind it (`boardAlpha`). The boss bar is centred under the
  stage pill. Loot and sticker cards pop up at the right. On a phone held upright it falls back to the 📺 Big view
  layout. The 📺 view switch is hidden in this mode.
- **Robots** play it the same (brain.js reads `a.F`). Snapshots carry more enemies (`many(26)`, the server allows 160).
- **Balance** (robot runs, Full, 160 games each): at first 2.6 of 8 robots ascended, against 5.1 in Party. Most of it
  was the quirks above (the speeding poos alone knocked out 6% in the Warm-up); then the extra heart. Now 4.1 against
  5.2, with rounds 1-5 the same as Party. The final boss was still harder: robots ran from its chasing aubergines
  across the wide field, away from under it, so its fight lasted longer and more ran out of time. With 85% of its
  health it lasts as long as in Party: now Full 4.9 against 5.2, Quick 5.4 against 5.4. Not doubling the hunters
  took about a fifth off the hits in their waves. Tried and dropped: fencing the Aubergine's dashes into the middle
  of the screen (robots ended up further from it), and earlier: fewer enemies (1.4-1.6×: no better once the quirks were fixed), forming a boss's
  butterflies up around the boss (they dived on you from straight overhead: twice the knockouts; flying along with
  her and diving less fast sideways, it works: see Balance pass 3), the Aubergine
  coming back across the sky rather than at you (no change). `sim_bal.js` takes the mode `wide` and other knobs as
  `wide~spawn:2,hearts:1` (any `R.WIDE` key).

## Look per stage
- Every stage has its own sky, scenery, accent colour and weather (bubbles, a CRT scanline, sparkles, embers and
  lightning, sweat rain, petals, space dust, solar flares, sunlight under the sea, snow and the northern lights), a stage card in its colour and a sweep of light when it
  starts. Every boss has its own colour (aura of rays, health bar), an arcade "IS APPROACHING FAST!" entrance and
  a voice. Lasers and tractor beams are drawn; your face has a jet flame; enemy bullets leave trails.

## Music
- Every stage has its own style (pop, funk, chiptune, dark, breakbeat, space, rock, dub, a winter tune with sleigh bells) and every boss its own theme
  (circus for Bonkers, a chiptune march for Bugzilla, eerie for the Watcher, distorted rock for Dragoon, surf rock
  for the shark, a slow heavy stomp with sleigh bells for the mammoth...), with
  swing, drum fills, a harmony line at high intensity, reverb, ducking under explosions, a slow-down in Time Warp.
  Sounds are panned to where they happen and kills climb the scale as your streak grows.
- Menus play the original game's tune. In a match a live band (`public/js/emoji/score.js`, Web Audio synths on a
  16-step sequencer) takes over: each round is in a higher key and a bit faster; drums, bass, chords, arpeggios and a
  melody come in as the intensity rises (later rounds, bosses, a full screen, a long streak); bosses get a minor theme,
  the Sweaty Aubergine a wobble-bass one, the break a chill one. On your last heart the band goes muffled over a
  heartbeat. Stingers for a new round, a boss, a boss down, a level-up, a knockout and ascending; kill pops play in key.
- The mix (`public/js/emoji/sound.js`): everything ends in a fast limiter, so forty kills and a boss exploding at once
  never clip or crackle. Every synth note fades in over a few milliseconds and the noise bursts share one buffer with
  a smooth tail, so there are no clicks, even with hundreds of sounds a second. The music dips under the sounds that
  matter (a hit, a boom, a parry, a SUPER, a FREEZE!, the shark) and goes muffled for a moment when you are hit, as if
  your ears are ringing, while the hit itself stays sharp. Booms have a crack, a body and a sub thump; a hit has a
  crunch and a low thud; kills have a crisp tick on top; coins vary their pitch a little so a shower sounds like one.
- **The laugh** (the original game's own recording, `public/assets/emoji/laugh.wav`): every time an aubergine turns up
  (in a wave, or sent at you as an attack), when the Sweaty Aubergine arrives (just after its warning) and when it gets
  angry. It plays loud and the music ducks under it for its whole length (`DUCK_HOLD`); at most one every 4 s.
- The band's echo is a dotted-eighth echo that follows the tempo, each repeat a little darker, like tape; Deep Dive's
  dub turns it up and sends the snare into it.

## Code
- `public/js/emoji/rules.js` — the shared rules and the `Arena` (browser `<script>` and Node `require`).
- `server/emoji/engine.js` — the match clock, robots' arenas, attacks, knockouts, results. `brain.js` — robot pilots.
- `server/emoji/index.js` — the `/emoji` socket namespace. Clients send arena snapshots (~9/s); the server relays them
  as `minis` (8/s), and delivers `incoming` attacks. Snapshots also carry the run (relics, deals, synergies, damage
  shares), checked against the tables by `sanitizeSnap`, and the arena's own clock `t` (ms): the tiles and the watch
  view draw each arena ~240 ms late, gliding from one snapshot to the next (`smoothMini` in net.js, with
  `R.pairSnaps` / `R.blendSnap` pairing enemies and bullets up by kind and nearness), so nothing in them jumps.
- Boss movement never jumps: a swaying boss runs its own sway clocks (only while it sways, so swooping in, getting
  angry and a tractor beam's hold are all seamless) and glides onto its path, hoppers ease in and out of each hop,
  the Aubergine whips up to speed and turns round smoothly (`b.face`). Only the Blinking twist teleports, on purpose,
  with a 💨 puff where it was and a 🌀 swirl where it lands. A test steps every boss at 60 fps in all three modes.
- Client: `net.js`, `game.js` (runs your arena, input, HUD), `render.js` (canvas), `sound.js`, `main.js` (screens),
  `book.js` (the Sticker Book: the career and stickers saved on the device).
- Testing: `/emoji?test` exposes `window.__emoji.step(ms)` to drive frames by hand (a hidden browser pane runs no
  animation frames). `EMO_TEST_PACE` speeds up the server clock.
