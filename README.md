# Crowd Runner

Hyper-casual crowd runner for **YouTube Playables**, built with **Phaser 4** + **TypeScript** + **Vite**.

## Scripts

```bash
npm install
npm run dev        # local dev server (uses the local SDK fallback)
npm run build      # typecheck + production build + Playables bundle check
npm run preview    # serve dist/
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
  scenes/                 Boot → Menu → Run → Result
  ui/Button.ts            tappable button
  util/rng.ts             seeded PRNG for level generation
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

In a dev build `window.__run` is the running `RunScene`, for playtest scripts.

In a dev build you can test pause from the console: `__platform.setPaused(true)`.
