import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { makeButton } from '../ui/Button';

let announcedReady = false;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENES.menu);
  }

  create(): void {
    const { level, bestScore, coins } = SaveManager.state;
    const cx = GAME_WIDTH / 2;

    this.add
      .text(cx, 260, 'CROWD\nRUNNER', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '84px',
        color: COLORS.text,
        align: 'center',
        stroke: '#7a5cff',
        strokeThickness: 10,
      })
      .setOrigin(0.5);

    this.add
      .text(cx, 440, `Level ${level}   ·   Best ${bestScore}   ·   Coins ${coins}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '24px',
        color: COLORS.accent,
      })
      .setOrigin(0.5);

    const play = makeButton(this, cx, GAME_HEIGHT - 260, 'PLAY', 0x2ee59d, () => this.scene.start(SCENES.run));
    this.tweens.add({ targets: play, scale: 1.06, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    if (!announcedReady) {
      announcedReady = true;
      Platform.gameReady();
    }
  }
}
