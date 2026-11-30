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

    // Saw blade: toothed disc with a hub, so the spin reads.
    // Drawn as a disc plus one triangle per tooth (concave polygons triangulate badly).
    const teeth = 12;
    g.clear().fillStyle(0xd9dde8).fillCircle(32, 32, 25);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const b = a + Math.PI / teeth;
      g.fillTriangle(
        32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22,
        32 + Math.cos(b) * 22, 32 + Math.sin(b) * 22,
        32 + Math.cos(a) * 32, 32 + Math.sin(a) * 32,
      );
    }
    g.fillStyle(0x8a90a6).fillCircle(32, 32, 16).fillStyle(0x3a3f52).fillCircle(32, 32, 6);
    g.generateTexture('saw', 64, 64);

    // Coin: gold disc with a rim and a shine.
    g.clear().fillStyle(0xb8860b).fillCircle(16, 16, 16).fillStyle(0xffd23f).fillCircle(16, 16, 12);
    g.fillStyle(0xfff3b0).fillRoundedRect(10, 8, 5, 12, 2);
    g.generateTexture('coin', 32, 32);

    // Soft particle.
    g.clear().fillStyle(0xffffff).fillCircle(6, 6, 6);
    g.generateTexture('dot', 12, 12);

    // Confetti scrap.
    g.clear().fillStyle(0xffffff).fillRect(0, 0, 10, 6);
    g.generateTexture('confetti', 10, 6);

    g.destroy();
  }
}
