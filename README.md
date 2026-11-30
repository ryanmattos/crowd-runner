# Crowd Runner

Hyper-casual crowd runner for **YouTube Playables**, built with **Phaser 4** + **TypeScript** + **Vite**.

## Scripts

```bash
npm install
npm run dev        # local dev server (uses the local SDK fallback)
npm run build      # typecheck + production build + Playables bundle check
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
  platform/Platform.ts    YouTube Playables SDK wrapper with local fallback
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
through 50 levels buying the cheapest upgrade, to check upgrade pacing.

### Coins and meta-progression

- Win: `(10 + 3 × level) × ladder step × coin bonus`. The result screen's
  rewarded ad triples it.
- Loss: up to 40% of the base, scaled by distance covered, so every run pays something.
- Upgrades: **START CROWD** (+5 runners per level, 10 levels) and **COIN BONUS**
  (+10% per level, 15 levels), with prices growing ~1.5× per level.
- Skins: bought with coins, or **SUNSET**, unlocked by watching 3 rewarded ads.
- Save is v2 (`upgrades`, `skins`, `skin`, `skinAds`); v1 saves migrate and
  every field is clamped on load.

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
