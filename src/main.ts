import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from './config';
import { Sfx } from './audio/Sfx';
import { Platform } from './platform/Platform';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';
import { RunScene } from './scenes/RunScene';
import { ShopScene } from './scenes/ShopScene';

Platform.init();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: COLORS.bg,
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  // Pausing is driven only by the Playables SDK, never by focus/visibility.
  autoFocus: false,
  input: { activePointers: 2 },
  scene: [BootScene, MenuScene, RunScene, ResultScene, ShopScene],
});

// Phaser pauses itself on the Page Visibility API by default. Playables
// forbids that, so drop those handlers and let the SDK drive pause/resume.
const handlers = game as unknown as { onHidden: () => void; onVisible: () => void };
game.events.off(Phaser.Core.Events.HIDDEN, handlers.onHidden, game);
game.events.off(Phaser.Core.Events.VISIBLE, handlers.onVisible, game);
game.events.once(Phaser.Core.Events.READY, () => {
  game.sound.pauseOnBlur = false;
  game.sound.mute = !Platform.isAudioEnabled();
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
Platform.onAudioEnabledChange((enabled) => {
  game.sound.mute = !enabled;
});

// Dev-only handle for playtest scripts; stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
