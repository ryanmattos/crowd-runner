import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from './config';
import { Sfx } from './audio/Sfx';
import { applyMute } from './audio/mute';
import { Platform } from './platform/Platform';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';
import { RunScene } from './scenes/RunScene';
import { ShopScene } from './scenes/ShopScene';
import { Quality } from './ui/quality';

async function start(): Promise<void> {
  await Platform.init();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: COLORS.bg,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    scale: {
      // Fills the window; scenes keep the 540x960 column centered (ui/view.ts).
      mode: Phaser.Scale.EXPAND,
    },
    // Pausing is driven only by the platform SDK, never by focus/visibility.
    autoFocus: false,
    disableContextMenu: true,
    input: { activePointers: 2 },
    // Edge smoothing costs phones a lot and sprites don't need it.
    render: { antialiasGL: false },
    // By default Phaser counts every frame as 1/60 s for two seconds after each
    // start or resume. At 30 fps (iPhone Low Power Mode) that is slow motion.
    fps: { panicMax: 0 },
    scene: [BootScene, MenuScene, RunScene, ResultScene, ShopScene],
  });

  // Phaser pauses itself on the Page Visibility API by default. Playables
  // forbids that, so drop those handlers and let the SDK drive pause/resume
  // (Playgama's SDK reports a hidden page as a pause). Also drop the blur one:
  // without focus, common inside a host page, it brings the slow motion back.
  // Phaser adds them after READY, so this has to wait for the first step.
  const handlers = game as unknown as { onHidden: () => void; onVisible: () => void; onBlur: () => void };
  game.events.once(Phaser.Core.Events.PRE_STEP, () => {
    game.events.off(Phaser.Core.Events.HIDDEN, handlers.onHidden, game);
    game.events.off(Phaser.Core.Events.VISIBLE, handlers.onVisible, game);
    game.events.off(Phaser.Core.Events.BLUR, handlers.onBlur, game);
  });
  Quality.init(game);
  game.events.once(Phaser.Core.Events.READY, () => {
    game.sound.pauseOnBlur = false;
    applyMute(game);
    Sfx.init(game);
  });

  Platform.onPause(() => {
    game.loop.sleep();
    game.sound.pauseAll();
  });
  Platform.onResume(() => {
    game.loop.wake();
    game.sound.resumeAll();
  });
  Platform.onAudioEnabledChange(() => applyMute(game));

  // The host may already want us paused (e.g. an ad before the game).
  if (Platform.isPaused) game.events.once(Phaser.Core.Events.READY, () => game.loop.sleep());

  // Dev-only handle for playtest scripts; stripped from production builds.
  if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
}

void start();
