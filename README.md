# Crowd Runner

Hyper-casual crowd runner for **YouTube Playables** and **Playgama**, built with **Phaser 4** + **TypeScript** + **Vite**.

## Scripts

```bash
npm install
npm run dev        # local dev server (uses the local SDK fallback)
npm run build      # typecheck + production build + Playables bundle check
npm run build:playgama  # Playgama build in dist-playgama/ (dev:playgama to run it locally)
npm run preview    # serve dist/
npm run balance    # bot-simulated difficulty curve + coin economy (add `-- 50` for more levels)
```

`npm run build` ends with `scripts/check-bundle.mjs`, which fails on bad file
names, files ≥ 30 MiB or absolute asset paths, and warns on files ≥ 512 KiB.

## Layout

```
src/
  main.ts                 Phaser game config, SDK-driven pause/resume and audio
  config.ts               resolution, colors, scene keys, reward ids
  platform/Platform.ts    picks the host backend at build time
  platform/PlatformImpl.ts      YouTube Playables SDK wrapper with local fallback
  platform/PlaygamaPlatform.ts  Playgama Bridge SDK backend
  platform/ytgame.d.ts    SDK typings
  save/SaveManager.ts     versioned save data + migrations
  run/levelGen.ts         seeded level generator: gates, saws, holes, enemy crowds, ladder
  meta/economy.ts         coin rewards, upgrade prices, skins (pure data, used by the balance sim)
  meta/shop.ts            purchase rules as pure save -> patch functions
  scenes/                 Boot → Menu ⇄ Shop, Menu → Run → Result
  ui/CoinCounter.ts       coin pill
  ui/Button.ts            tappable button
  util/rng.ts             seeded PRNG for level generation
  audio/Sfx.ts            synthesized sound effects (Web Audio, no audio files)
```

## Playables rules this base follows

- The SDK script loads in `index.html` before game code. Outside Playables
  (`ytgame.IN_PLAYABLES_ENV` false) the wrapper uses localStorage and fake
  rewarded ads (dev builds only).
- `firstFrameReady()` once the loading screen renders; `gameReady()` once the
  menu is interactive.
- `loadData()` is always awaited before the first `saveData()`. Saves are JSON
  with a `version` field; add a migration step in `SaveManager.migrate` when
  the shape changes.
- Pause/resume and audio come only from the SDK (`onPause`, `onResume`,
  `isAudioEnabled`). Phaser's Page Visibility handlers are removed.
- No network calls other than the SDK. `base: './'` keeps every path relative.
- Rewarded ads can be unavailable, so every reward button must work when the ad returns `false`.

## Playgama build

`npm run build:playgama` swaps the YouTube SDK for the Playgama Bridge
(`@playgama/bridge`); zip the contents of `dist-playgama/` with `index.html` at
the root. The config is `playgama/playgama-bridge-config.json`. Rules it follows
(wiki.playgama.com, Game Requirements):

- The Bridge initializes before the game; `game_ready` goes out on the menu.
- Saves only through `bridge.storage`. Pause and mute follow the Bridge events,
  which also cover ads and a hidden page.
- An interstitial is requested after every run; the Bridge limits how often one
  shows. Rewarded buttons hide where the host has no rewarded ads.
- A mute button (menu and run) that is remembered. YouTube builds don't show it.
- The canvas fills any window shape: scenes keep the 540x960 column centered
  (`ui/view.ts`) and backgrounds reach the edges.
- Still open: Playgama rejects sound synthesized in code and wants background
  music, so `audio/Sfx.ts` needs recorded files (ogg/mp3) before submission.

## A level

Gates in pairs, with a hazard between rows: a saw sliding across the road, a
hole on one side, or a red crowd that swarms your lane and cancels out one for
one. Past the finish line the crowd climbs a ladder from x1.5 to x5, leaving
runners on each step; coins are `arrived × highest step`. Ladder costs come
from the level's `par` (best gate choices), so a perfect run reaches about x4.

### Difficulty curve

`difficultyOf(level)` ramps fast then flattens (0 at level 1, ~0.55 at 10,
~0.8 at 20) with a sawtooth on top: every 5th level is **HARD** (+0.2) and the
one after is a breather (−0.12). Gate values are not random ranges any more:
each good gate pulls the crowd toward a smooth curve that ends at
`targetCrowd(level)`, so levels of the same number feel alike instead of
swinging from 50 to 2,600 runners. Enemy crowds are capped per level.

`npm run balance` plays every level with bots (casual: 80% best gate, good:
92%) and prints win rate and average ladder step, then plays a casual bot
through 50 levels buying the cheapest unlocked perk, with crits, `?` gates
and level scale, to check perk pacing.

### Biomes and events

The biome changes every 5 levels and cycles (`run/biomes.ts`, look in
`run/BiomeView.ts`). Each has its own palette, side decor, ambient particles
and a hazard that replaces some saws/holes from level 2:

| Biome | Hazard |
|---|---|
| NEON CITY | laser fence with a sliding gap (aim for the gap) |
| LAVA DESERT | lava pools (burn) |
| FROZEN PEAKS | ice patch: steering goes mushy and the crowd slides |
| TOXIC FOREST | spinning bar |
| DEEP SPACE | black hole that pulls the crowd and eats its core |

About one level in three (never HARD levels, the breather after them, or
levels 1–2) gets a seeded event: **GOLD RUSH** (coin lines on the road, worth
`roadCoinValue(level)` each), **FRENZY** (30% faster, every gate row is good)
or **METEOR SHOWER** (meteors land on marked shadows). A banner names the
biome and event at the start of each level.

### Enemies and bosses

Enemy groups come in four types (`EnemyType` in `levelGen.ts`, look in
`ENEMY_STYLE` in `RunScene.ts`), unlocking as levels go up:

| Type | From | Behavior |
|---|---|---|
| soldier | 1 | red crowd, swarms toward your lane when close |
| brute | 4 | big bodies (1 sprite = 5 people) that never move, so you can steer around them |
| runner | 7 | orange, smaller, charges from far away |
| shooter | 10 | purple, stands on the shoulder and fires at your crowd; crush it or run past |

Every HARD level (5, 10, 15...) ends with a **boss** in the slot before the
finish line. Its HP is ~40–50% of par. The crowd throws itself at it, and
every 1.3 s it slams back and takes 8% of the crowd. Beat it for **BOSS DOWN!**
and a chest worth 3x–8x the level's base coins (RNG, with the coin perk), then
the crowd that's left climbs the ladder.

### Power-ups

From level 3, one to three power-up orbs sit on the road between a gate row
and the next hazard (`PowerDef`, placed with their own RNG so the rest of the
level layout doesn't change). Run through one to activate it; a HUD in the top
left shows which one is active and the time left (it blinks in the last second).

| Power-up | From | Effect |
|---|---|---|
| SHIELD | 3 | 4.5 s: hazards, shots, meteors and boss slams can't touch the crowd |
| CLONE x2 | 3 | 6.5 s: good gates give double (stacks with crits) |
| FLAMETHROWER | 6 | 5 s: a fire cone melts enemy groups ahead in your lane, and burns bosses |
| GIANT | 9 | 4.5 s: giant runners ignore hazards and lose 1 for every 3 enemies they stomp |

### Coins and meta-progression

- Win: `baseCoins(level) × ladder step × coin bonus × player level bonus`,
  where `baseCoins` grows ~6% a level. The result screen's rewarded ad triples it.
- Loss: up to 40% of the base, scaled by distance covered, so every run pays something.
- **Player level (XP):** every run gives XP (more for higher ladder steps).
  Each player level adds +8% starting crowd and +5% coins, and some levels
  unlock perks (CRIT CHANCE at 2, CRIT POWER at 3, LUCK at 5). The result
  screen fills the XP bar and shows LEVEL UP / NEW PERK.
- **Perks** scale like an idle game (exponential prices, big effects):
  START CROWD (`5·L·1.16^L` extra runners, 40 levels), CRIT CHANCE (5% → 35%),
  CRIT POWER (x2 → x5), LUCK (better `?` gates, JACKPOT 1% → 11%) and COIN
  BONUS (`1.08^L`, 30 levels).
- **Big numbers and RNG:** good gates can **CRIT** (the gain is multiplied by
  CRIT POWER). `?` gates roll at pickup: ÷3, ÷2, x2, x3, x5, x10 or a rare
  **JACKPOT x50**. The ladder now goes past x5 up to x6, x8, x10, x15, x20;
  those steps cost 1.7x each and are only reached with crits, jackpots or a
  strong START CROWD. Numbers show as K/M/B (`util/format.ts`).
- **Level scale:** gates multiply, so a 10x start would mean a 10x finish.
  `levelScale(start) = (start/10)^0.85` scales every absolute amount in the
  level (±N gates, enemies, par, ladder costs) so a bigger start keeps an edge
  without making levels trivial, and the numbers on screen keep growing.
- **Skins** (`SKINS` in `meta/economy.ts`) have a rarity, a body shape, a
  passive ability and, from epic up, a particle trail: LIME (+15% start),
  BUBBLEGUM (+25% XP), SUNSET (starts with CLONE, 3 rewarded ads), NINJA (+10%
  crit), ROBOT (starts with SHIELD), ZOMBIE (25% of beaten foes join), GHOST
  (half the crowd floats over holes and lava), CLOVER (+5 LUCK), GOLD (+50%
  coins), KING (random starting power-up, +20% crowd). Some are coin buys,
  some are chest only.
- **Mystery chest** in the SKINS tab, for coins (`chestPrice(level)`) or a
  rewarded ad: rolls COMMON 55% / RARE 30% / EPIC 12% / LEGENDARY 3%, then an
  unowned skin of that rarity (equipped right away); if you own them all it pays
  coins. Opening is a full-screen reveal in the rarity color.
- Save is v3 (`xp` plus the new perk levels); v1/v2 saves migrate (XP is
  seeded from the level reached) and every field is clamped on load.

In a dev build `window.__run` is the running `RunScene`, for playtest scripts.

In a dev build you can test pause from the console: `__platform.setPaused(true)`.

## Juice

- **Sound:** every effect is synthesized in `audio/Sfx.ts` with Web Audio on
  Phaser's own context, routed through Phaser's master mute node. So the SDK's
  `isAudioEnabled` / `onAudioEnabledChange` silence it, an SDK pause drops its
  gain to 0, and nothing new plays while paused. There is no in-game mute
  button. Repeating sounds (saw pops, falls, battle ticks, coin ticks) are
  throttled. In a dev build `window.__sfx` exposes it for testing.
- **Run:** gate bursts and floating `+N`/`-N`, a streak word for good gates in
  a row (NICE → UNSTOPPABLE), milestone celebrations at 50/100/250/…, saw
  sparks, dust behind the crowd, red edge flash on damage, zoom-in during
  fights, hit-stop + "CRUSHED!" when a fight is won, a rising note per ladder
  step and a confetti fanfare at the top.
- **Result:** title pop, coins count up with ticks and a coin shower, confetti
  on a win and again when the x3 reward is granted.
