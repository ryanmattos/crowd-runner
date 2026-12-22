import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { Sfx } from '../audio/Sfx';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { playerLevelOf, SKINS, UPGRADES, skinById, upgradeCost } from '../meta/economy';
import { fmt } from '../util/format';
import { biomeOf } from '../run/biomes';
import { heroFront, SHOW_ART } from '../ui/characters';
import { biomeTitle } from '../ui/BiomeTitle';
import { makeButton } from '../ui/Button';
import { makeCoinCounter } from '../ui/CoinCounter';
import { makeMuteButton } from '../ui/MuteButton';
import { addBloom, backdrop, glow, gradText, NEON, pulse } from '../ui/Fx';

let announcedReady = false;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENES.menu);
  }

  create(): void {
    const { level, bestScore, coins, xp } = SaveManager.state;
    const cx = GAME_WIDTH / 2;

    backdrop(this, 0x2a0b5e, 0x07030f);
    addBloom(this, 0.6);
    const rays = this.add.image(cx, 250, 'rays').setTint(NEON.pink).setAlpha(0.35).setScale(1.2).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: rays, angle: 360, duration: 14000, repeat: -1 });
    glow(this, cx, 250, NEON.purple, 480, 0.45);
    const crowd = gradText(this, cx, 205, 'CROWD', { size: 96, top: '#ffffff', bottom: '#3ef2ff', stroke: '#1a0633', strokeThickness: 14, shadow: '#ff3df2', shadowY: 8 }).setAngle(-4);
    const runner = gradText(this, cx, 315, 'RUNNER', { size: 96, top: '#fff6b0', bottom: '#ff3df2', stroke: '#1a0633', strokeThickness: 14, shadow: '#3ef2ff', shadowY: 8 }).setAngle(-4);
    this.tweens.add({ targets: [crowd, runner], scale: 1.04, angle: -2, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add
      .text(cx, 440, `LEVEL ${level}   ·   BEST ${fmt(bestScore)}`, {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '24px',
        color: '#ffe14d',
        stroke: '#1a0633',
        strokeThickness: 6,
      })
      .setOrigin(0.5);
    const biome = biomeOf(level);
    biomeTitle(this, cx, 480, biome, 26);

    makeCoinCounter(this, GAME_WIDTH - 16, 50, coins);

    makeMuteButton(this, GAME_WIDTH - 46, 118);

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
    pulse(this, glow(this, cx, 572, tint, 10, 0.55).setDisplaySize(340, 150));
    const lineup = [[-104, 556, 1.5], [104, 556, 1.5], [-55, 566, 1.8], [55, 566, 1.8], [0, 576, 2.2]];
    lineup.forEach(([dx, y, size], i) => {
      const runner = this.add.image(cx + dx, y, heroFront(skin.id)).setScale(size * SHOW_ART);
      this.tweens.add({ targets: runner, y: y - 8, duration: 300, yoyo: true, repeat: -1, delay: i * 90, ease: 'Sine.easeOut' });
    });

    const play = makeButton(this, cx, GAME_HEIGHT - 280, 'PLAY', 0x2ee59d, () => this.scene.start(SCENES.run));
    const shop = makeButton(this, cx, GAME_HEIGHT - 165, 'SHOP', 0x7a5cff, () => this.scene.start(SCENES.shop), 240);
    if (this.canBuySomething()) {
      // Red dot: something in the shop is affordable right now.
      const dot = this.add.circle(108, -34, 14, 0xff4f7b).setStrokeStyle(3, 0xffffff);
      shop.add(dot);
      this.tweens.add({ targets: dot, scale: 1.25, duration: 400, yoyo: true, repeat: -1 });
    }
    this.tweens.add({ targets: play, scale: 1.06, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    Sfx.startMusic();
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
