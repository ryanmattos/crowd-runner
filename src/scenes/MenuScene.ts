import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { playerLevelOf, SKINS, UPGRADES, skinById, upgradeCost } from '../meta/economy';
import { fmt } from '../util/format';
import { biomeOf } from '../run/biomes';
import { makeButton } from '../ui/Button';
import { makeCoinCounter } from '../ui/CoinCounter';

let announcedReady = false;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENES.menu);
  }

  create(): void {
    const { level, bestScore, coins, xp } = SaveManager.state;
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
      .text(cx, 440, `Level ${level}   ·   Best ${fmt(bestScore)}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '24px',
        color: COLORS.accent,
      })
      .setOrigin(0.5);
    const biome = biomeOf(level);
    this.add
      .text(cx, 474, biome.name, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '22px', color: biome.title })
      .setOrigin(0.5);

    makeCoinCounter(this, GAME_WIDTH - 16, 50, coins);

    // Player level badge + XP bar, top left.
    const pl = playerLevelOf(xp);
    this.add.circle(52, 50, 30, 0x7a5cff).setStrokeStyle(4, 0x7ef0ff);
    this.add.text(52, 50, String(pl.level), { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '26px', color: '#ffffff' }).setOrigin(0.5);
    this.add.rectangle(92, 50, 140, 12, 0xffffff, 0.15).setOrigin(0, 0.5);
    this.add.rectangle(92, 50, (140 * pl.into) / pl.need, 12, 0x7ef0ff).setOrigin(0, 0.5);
    this.add.text(92, 72, 'PLAYER LV', { fontFamily: 'Arial, sans-serif', fontSize: '14px', color: '#c9b8ff' }).setOrigin(0, 0.5);

    // A little crowd in the equipped skin, so a new skin shows up right away.
    const skin = skinById(SaveManager.state.skin);
    const tint = skin.color;
    for (let i = 0; i < 9; i++) {
      const r = 14 * Math.sqrt(i);
      const a = i * 2.39996;
      const runner = this.add.image(cx + Math.cos(a) * r * 1.4, 560 + Math.sin(a) * r * 0.7, skin.shape).setTint(tint).setScale(1.3);
      this.tweens.add({ targets: runner, y: runner.y - 6, duration: 260, yoyo: true, repeat: -1, delay: i * 40 });
    }

    const play = makeButton(this, cx, GAME_HEIGHT - 280, 'PLAY', 0x2ee59d, () => this.scene.start(SCENES.run));
    const shop = makeButton(this, cx, GAME_HEIGHT - 165, 'SHOP', 0x7a5cff, () => this.scene.start(SCENES.shop), 240);
    if (this.canBuySomething()) {
      // Red dot: something in the shop is affordable right now.
      const dot = this.add.circle(108, -34, 14, 0xff4f7b).setStrokeStyle(3, 0xffffff);
      shop.add(dot);
      this.tweens.add({ targets: dot, scale: 1.25, duration: 400, yoyo: true, repeat: -1 });
    }
    this.tweens.add({ targets: play, scale: 1.06, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    if (!announcedReady) {
      announcedReady = true;
      Platform.gameReady();
    }
  }

  private canBuySomething(): boolean {
    const s = SaveManager.state;
    const pl = playerLevelOf(s.xp).level;
    const upgrade = Object.values(UPGRADES).some((u) => {
      if (u.unlockAt > pl) return false;
      const cost = upgradeCost(u.id, s.upgrades[u.id]);
      return cost !== null && cost <= s.coins;
    });
    return upgrade || SKINS.some((k) => !k.ads && !k.chestOnly && !s.skins.includes(k.id) && k.price <= s.coins);
  }
}
