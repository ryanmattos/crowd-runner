import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { Sfx } from '../audio/Sfx';
import { applyMute } from '../audio/mute';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { fitView } from '../ui/view';
import { makeFxTextures, shade } from '../ui/fxTextures';

/**
 * Shows the loading screen, tells the SDK the first frame is up, builds the
 * placeholder textures, loads the save and then hands over to the menu.
 * All art is generated at runtime, so only the audio files are downloaded.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.boot);
  }

  create(): void {
    fitView(this);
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
    makeFxTextures(this);
    await this.loadAudio((f) => {
      bar.width = 240 * f;
      Platform.loadingProgress(Math.round(f * 80));
    });
    await SaveManager.load();
    applyMute(this.game);
    bar.width = 300;
    Platform.loadingProgress(100);
    this.scene.start(SCENES.menu);
  }

  /** Loaded from here, not preload(), so the bar is already on screen. */
  private loadAudio(progress: (f: number) => void): Promise<void> {
    Sfx.preload(this.load);
    this.load.on(Phaser.Loader.Events.PROGRESS, progress);
    return new Promise((resolve) => {
      // Also fires when some files failed; missing sounds are skipped.
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
  }

  private makeTextures(): void {
    const g = this.make.graphics({}, false);

    // Runner: a head + body blob, tinted at runtime.
    g.clear().fillStyle(0xffffff).fillCircle(12, 8, 7).fillRoundedRect(4, 14, 16, 18, 6);
    g.generateTexture('runner', 24, 32);

    // Skin shapes: white bodies (tinted at runtime) with dark details.
    const body = () => g.clear().fillStyle(0xffffff).fillCircle(12, 8, 7).fillRoundedRect(4, 14, 16, 18, 6);
    body().fillStyle(0x000000, 0.75).fillRect(4, 5, 16, 4).fillStyle(0xff3355).fillRect(18, 4, 6, 2);
    g.generateTexture('runner_ninja', 24, 32);
    g.clear().fillStyle(0xffffff).fillRect(5, 2, 14, 12).fillRoundedRect(4, 15, 16, 17, 3).fillRect(11, 0, 2, 3);
    g.fillStyle(0x000000, 0.7).fillRect(7, 6, 4, 3).fillRect(13, 6, 4, 3).fillStyle(0x5ce1ff).fillCircle(12, 1, 2);
    g.generateTexture('runner_robot', 24, 32);
    body().fillRect(0, 15, 6, 4).fillRect(18, 13, 6, 4).fillStyle(0x000000, 0.6).fillCircle(9, 7, 2).fillCircle(15, 8, 1.5).fillRect(8, 22, 8, 2);
    g.generateTexture('runner_zombie', 24, 32);
    g.clear().fillStyle(0xffffff).fillCircle(12, 10, 9).fillRect(3, 10, 18, 16);
    g.fillTriangle(3, 26, 9, 26, 6, 32).fillTriangle(9, 26, 15, 26, 12, 32).fillTriangle(15, 26, 21, 26, 18, 32);
    g.fillStyle(0x000000, 0.7).fillCircle(9, 10, 2).fillCircle(15, 10, 2);
    g.generateTexture('runner_ghost', 24, 32);
    g.clear().fillStyle(0xffffff).fillCircle(12, 12, 7).fillRoundedRect(4, 18, 16, 14, 6);
    g.fillStyle(0xffd23f).fillRect(5, 3, 14, 4).fillTriangle(5, 3, 8, 3, 5, -2).fillTriangle(10, 3, 14, 3, 12, -2).fillTriangle(16, 3, 19, 3, 19, -2);
    g.fillRect(5, 0, 2, 4).fillRect(11, 0, 2, 4).fillRect(17, 0, 2, 4);
    g.generateTexture('runner_king', 24, 32);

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

    this.makeBiomeTextures(g);

    // Confetti scrap.
    g.clear().fillStyle(0xffffff).fillRect(0, 0, 10, 6);
    g.generateTexture('confetti', 10, 6);

    g.destroy();
  }

  /** Side decorations and biome hazards. Colors are baked in (not tinted). */
  private makeBiomeTextures(g: Phaser.GameObjects.Graphics): void {
    // Neon city: a tower with lit windows.
    g.clear().fillStyle(0x2a1a5e).fillRect(0, 10, 44, 110).fillStyle(0x3b2780).fillRect(6, 0, 32, 12);
    for (let y = 18; y < 112; y += 14) {
      for (let x = 6; x < 40; x += 12) {
        const lit = (x * 7 + y * 3) % 5 !== 0;
        g.fillStyle(lit ? ((x + y) % 3 ? 0x5cf3ff : 0xff5cf0) : 0x1a1040).fillRect(x, y, 7, 8);
      }
    }
    g.generateTexture('deco_neon', 44, 120);

    // Lava desert: cactus on a rock.
    g.clear().fillStyle(0x7a3a1c).fillEllipse(22, 58, 40, 14);
    g.fillStyle(0x3f8a3a).fillRoundedRect(17, 6, 10, 50, 5).fillRoundedRect(5, 20, 8, 20, 4).fillRoundedRect(31, 14, 8, 22, 4);
    g.fillRect(9, 34, 10, 6).fillRect(25, 30, 10, 6);
    g.generateTexture('deco_lava', 44, 66);

    // Ice: a cluster of crystals.
    g.clear();
    const shard = (x: number, w: number, h: number, c: number) => g.fillStyle(c).fillTriangle(x - w / 2, 70, x + w / 2, 70, x, 70 - h);
    shard(12, 14, 40, 0x7fd8ff);
    shard(30, 16, 52, 0xbff3ff);
    shard(22, 18, 66, 0xe6fdff);
    g.generateTexture('deco_ice', 44, 72);

    // Toxic forest: glowing mushroom.
    g.clear().fillStyle(0xd9ffb0).fillRoundedRect(17, 26, 10, 30, 4);
    g.fillStyle(0x7dff3a).fillEllipse(22, 24, 44, 26).fillStyle(0xc2ff6a).fillCircle(12, 20, 4).fillCircle(28, 16, 5).fillCircle(32, 27, 3);
    g.generateTexture('deco_toxic', 44, 58);

    // Space: ringed planet.
    g.clear().fillStyle(0x8f6bff).fillCircle(22, 22, 14).fillStyle(0xb39cff).fillCircle(17, 17, 5);
    g.lineStyle(3, 0x5ce1ff, 0.9).strokeEllipse(22, 22, 44, 12);
    g.generateTexture('deco_space', 44, 44);

    // Meteor: hot rock.
    g.clear().fillStyle(0xff7a1a).fillCircle(20, 20, 18).fillStyle(0x6b3a22).fillCircle(20, 20, 14);
    g.fillStyle(0x3d2015).fillCircle(14, 16, 4).fillCircle(25, 24, 3).fillCircle(24, 13, 2);
    g.generateTexture('meteor', 40, 40);

    // Target ring for meteor shadows.
    g.clear().lineStyle(4, 0xffffff, 1).strokeCircle(32, 32, 28).lineStyle(2, 0xffffff, 0.6).strokeCircle(32, 32, 16);
    g.generateTexture('ring', 64, 64);

    // Black hole: dark core inside a purple accretion glow.
    g.clear();
    for (let r = 64; r > 20; r -= 4) g.fillStyle(0x7a3cff, 0.06 + (64 - r) * 0.004).fillCircle(64, 64, r);
    g.lineStyle(3, 0xc9a6ff, 0.8).strokeEllipse(64, 64, 110, 34);
    g.fillStyle(0x000000).fillCircle(64, 64, 22);
    g.generateTexture('blackhole', 128, 128);

    // Spinner arm with a hub.
    g.clear().fillStyle(0x3d4a2a).fillRoundedRect(0, 4, 200, 16, 8).fillStyle(0xb6ff5c).fillRoundedRect(2, 6, 196, 6, 3);
    g.fillStyle(0x222b18).fillCircle(100, 12, 12).fillStyle(0x7dff3a).fillCircle(100, 12, 5);
    g.generateTexture('spinner', 200, 24);

    // Brute: a wide, heavy body (tinted at runtime).
    g.clear().fillStyle(0xffffff).fillCircle(18, 9, 8).fillRoundedRect(2, 16, 32, 26, 9);
    g.fillStyle(0x000000, 0.35).fillRect(10, 22, 16, 4);
    g.generateTexture('brute', 36, 44);

    // Boss: big horned monster, white so the biome color tints it; face stays dark.
    g.clear().fillStyle(0xffffff);
    g.fillTriangle(30, 40, 46, 40, 22, 0).fillTriangle(110, 40, 94, 40, 118, 0);
    g.fillEllipse(70, 92, 124, 110).fillRoundedRect(20, 120, 26, 40, 10).fillRoundedRect(94, 120, 26, 40, 10);
    g.fillStyle(0x14081f).fillEllipse(48, 78, 22, 16).fillEllipse(92, 78, 22, 16);
    g.fillStyle(0xff3355).fillCircle(50, 79, 5).fillCircle(90, 79, 5);
    g.fillStyle(0x14081f).fillTriangle(34, 62, 62, 70, 36, 68).fillTriangle(106, 62, 78, 70, 104, 68);
    g.fillRoundedRect(44, 104, 52, 20, 8).fillStyle(0xffffff);
    for (let x = 50; x < 92; x += 10) g.fillTriangle(x, 104, x + 8, 104, x + 4, 113);
    g.generateTexture('boss', 140, 162);

    // Treasure chest.
    g.clear().fillStyle(0x8a4b1c).fillRoundedRect(0, 14, 52, 28, 5).fillStyle(0xa8612a).fillRoundedRect(0, 2, 52, 16, 7);
    g.fillStyle(0xffd23f).fillRect(0, 16, 52, 4).fillRect(22, 10, 8, 16).fillStyle(0x3a1f0b).fillRect(24, 18, 4, 5);
    g.generateTexture('chest', 52, 42);

    // Power-up orbs: colored glow + white glyph.
    const orb = (key: string, color: number, glyph: () => void) => {
      g.clear();
      for (let r = 26; r > 18; r -= 2) g.fillStyle(color, 0.12).fillCircle(28, 28, r);
      g.fillStyle(color).fillCircle(28, 28, 18).lineStyle(3, 0xffffff, 0.9).strokeCircle(28, 28, 18);
      g.fillStyle(0xffffff);
      glyph();
      g.generateTexture(key, 56, 56);
    };
    orb('power_shield', 0x2a9fd6, () => {
      g.fillRoundedRect(20, 17, 16, 12, 3).fillTriangle(20, 27, 36, 27, 28, 39);
    });
    orb('power_clone', 0x1fb377, () => {
      g.fillCircle(22, 22, 4).fillRoundedRect(18, 27, 8, 10, 3).fillCircle(34, 22, 4).fillRoundedRect(30, 27, 8, 10, 3);
    });
    orb('power_flame', 0xe0520f, () => {
      g.fillCircle(28, 32, 7).fillTriangle(21, 31, 35, 31, 28, 15).fillStyle(0xffd23f).fillCircle(28, 33, 3);
    });
    orb('power_giant', 0xd9a800, () => {
      g.fillCircle(28, 18, 5).fillRoundedRect(21, 24, 14, 16, 4);
    });

    // Weapon glyphs, shared by road crates, drops and the HUD.
    const glyphs: Record<string, () => void> = {
      blaster: () => {
        g.fillRoundedRect(15, 21, 26, 9, 3).fillRect(38, 23, 5, 5).fillRoundedRect(17, 27, 8, 12, 2);
      },
      laser: () => {
        g.fillRect(25, 11, 6, 26).fillCircle(28, 40, 6).fillStyle(0x3ef2ff).fillRect(27, 11, 2, 26);
      },
      rockets: () => {
        g.fillTriangle(28, 10, 21, 22, 35, 22).fillRect(21, 22, 14, 14).fillTriangle(21, 28, 14, 40, 21, 36).fillTriangle(35, 28, 42, 40, 35, 36);
        g.fillStyle(0xffd23f).fillTriangle(23, 37, 33, 37, 28, 46);
      },
      tesla: () => {
        g.fillTriangle(32, 9, 17, 31, 29, 29).fillTriangle(25, 27, 40, 26, 23, 47);
      },
      might: () => {
        g.fillRect(26, 9, 5, 24).fillTriangle(26, 9, 31, 9, 28.5, 5).fillRect(19, 32, 19, 4).fillRect(26, 36, 5, 9).fillCircle(28.5, 46, 3);
      },
      recruit: () => {
        g.fillCircle(23, 20, 5).fillRoundedRect(17, 27, 12, 14, 4).fillRect(32, 27, 12, 4).fillRect(36, 23, 4, 12);
      },
      swift: () => {
        g.fillTriangle(14, 16, 26, 28, 14, 40).fillTriangle(26, 16, 38, 28, 26, 40).fillRect(10, 26, 6, 4);
      },
    };
    // Road crates: rounded squares, so they read differently from power-up orbs.
    const crate = (key: string, color: number, glyph: () => void) => {
      g.clear();
      for (let r = 0; r < 4; r++) g.fillStyle(color, 0.12).fillRoundedRect(r * 2, r * 2, 56 - r * 4, 56 - r * 4, 14);
      g.fillStyle(shade(color, -0.35)).fillRoundedRect(8, 10, 40, 40, 9);
      g.fillStyle(color).fillRoundedRect(8, 7, 40, 40, 9).lineStyle(3, 0xffffff, 0.95).strokeRoundedRect(8, 7, 40, 40, 9);
      g.fillStyle(0xffffff);
      glyph();
      g.generateTexture(key, 56, 56);
    };
    crate('weapon_blaster', 0xc42fb8, glyphs.blaster);
    crate('weapon_laser', 0x1a9fb8, glyphs.laser);
    crate('weapon_rockets', 0xd9620f, glyphs.rockets);
    crate('weapon_tesla', 0x6fb51a, glyphs.tesla);
    orb('drop_blaster', 0xc42fb8, glyphs.blaster);
    orb('drop_might', 0xd42a55, glyphs.might);
    orb('drop_recruit', 0x1fb377, glyphs.recruit);
    orb('drop_swift', 0xd9a800, glyphs.swift);

    // White UI icons.
    const icon = (key: string, draw: () => void) => {
      g.clear().fillStyle(0xffffff).lineStyle(4, 0xffffff);
      draw();
      g.generateTexture(key, 36, 36);
    };
    const speaker = () => g.fillRect(4, 13, 7, 10).fillTriangle(8, 18, 19, 7, 19, 29);
    icon('icon_sound', () => {
      speaker();
      g.beginPath().arc(19, 18, 6, -0.9, 0.9).strokePath().beginPath().arc(19, 18, 12, -0.9, 0.9).strokePath();
    });
    icon('icon_muted', () => {
      speaker();
      g.lineBetween(23, 13, 32, 23).lineBetween(32, 13, 23, 23);
    });
    // A video screen with a play mark: "this button shows an ad".
    icon('icon_ad', () => {
      g.strokeRoundedRect(3, 6, 30, 24, 5).fillTriangle(14, 12, 14, 24, 25, 18);
    });
    icon('icon_next', () => g.fillTriangle(8, 6, 8, 30, 29, 18));
    icon('icon_retry', () => {
      g.beginPath().arc(18, 19, 11, -0.6, 4.4).strokePath().fillTriangle(20, 13, 32, 15, 29, 4);
    });

    // Tutorial hand (index finger up).
    g.clear().fillStyle(0xffffff).lineStyle(4, 0x1a0633);
    g.fillRoundedRect(18, 4, 14, 44, 7).strokeRoundedRect(18, 4, 14, 44, 7);
    g.fillRoundedRect(4, 34, 50, 38, 14).strokeRoundedRect(4, 34, 50, 38, 14);
    g.fillRect(20, 28, 10, 14);
    g.generateTexture('hand', 58, 76);

    // Rocket projectile (points up).
    g.clear().fillStyle(0xffffff).fillTriangle(6, 0, 0, 8, 12, 8).fillRect(1, 8, 10, 12).fillStyle(0xff8a1f).fillTriangle(0, 14, -1, 22, 4, 18).fillTriangle(12, 14, 13, 22, 8, 18);
    g.generateTexture('rocket', 13, 22);

    // Laser emitter post.
    g.clear().fillStyle(0x3a2a70).fillRoundedRect(0, 0, 18, 34, 5).fillStyle(0xff5cf0).fillCircle(9, 12, 5);
    g.generateTexture('laser_post', 18, 34);
  }
}
