import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';

/**
 * Shows the loading screen, tells the SDK the first frame is up, builds the
 * placeholder textures, loads the save and then hands over to the menu.
 * All art is generated at runtime for now, so there is nothing to download.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.boot);
  }

  create(): void {
    const bar = this.add.rectangle(GAME_WIDTH / 2 - 150, GAME_HEIGHT / 2, 0, 16, COLORS.crowd).setOrigin(0, 0.5);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 304, 20).setStrokeStyle(2, 0xffffff, 0.6);

    // Wait one rendered frame so the loading screen is really on screen.
    this.events.once(Phaser.Scenes.Events.POST_UPDATE, () => {
      Platform.firstFrameReady();
      void this.boot(bar);
    });
  }

  private async boot(bar: Phaser.GameObjects.Rectangle): Promise<void> {
    this.makeTextures();
    bar.width = 150;
    await SaveManager.load();
    bar.width = 300;
    this.scene.start(SCENES.menu);
  }

  private makeTextures(): void {
    const g = this.make.graphics({}, false);

    // Runner: a head + body blob, tinted at runtime.
    g.clear().fillStyle(0xffffff).fillCircle(12, 8, 7).fillRoundedRect(4, 14, 16, 18, 6);
    g.generateTexture('runner', 24, 32);

    // Gate panel.
    g.clear().fillStyle(0xffffff, 0.85).fillRoundedRect(0, 0, 200, 90, 18);
    g.generateTexture('gate', 200, 90);

    // Soft particle.
    g.clear().fillStyle(0xffffff).fillCircle(6, 6, 6);
    g.generateTexture('dot', 12, 12);

    g.destroy();
  }
}
