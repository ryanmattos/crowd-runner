import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, REWARD_IDS, SCENES } from '../config';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { makeButton } from '../ui/Button';
import { Sfx } from '../audio/Sfx';
import type { RunResult } from './RunScene';

const INTERSTITIAL_EVERY = 3;

export class ResultScene extends Phaser.Scene {
  private result!: RunResult;
  private claimed = false;

  constructor() {
    super(SCENES.result);
  }

  init(data: RunResult): void {
    this.result = data;
    this.claimed = false;
  }

  create(): void {
    const { count, won, multiplier, coins } = this.result;
    const cx = GAME_WIDTH / 2;
    const reward = coins;

    const title = this.add
      .text(cx, 220, won ? 'YOU WIN!' : 'CROWD LOST', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '64px',
        color: won ? COLORS.accent : '#ff4f7b',
        stroke: '#000000',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setScale(0.2);
    this.tweens.add({ targets: title, scale: 1, duration: 380, ease: 'Back.Out' });
    if (won) {
      this.tweens.add({ targets: title, angle: { from: -3, to: 3 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: 380 });
      this.celebrate();
    }

    if (won) {
      this.add
        .text(cx, 290, `${count} arrived · x${multiplier} ladder`, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '28px', color: COLORS.text })
        .setOrigin(0.5)
        .setAlpha(0.8);
    }

    const coinsText = this.add
      .text(cx, 350, '+0 coins', { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '40px', color: COLORS.text })
      .setOrigin(0.5);
    this.countUp(coinsText, 0, reward, 300);
    if (!won && reward > 0) {
      this.add
        .text(cx, 400, 'for the distance you made', { fontFamily: 'Arial, sans-serif', fontSize: '22px', color: COLORS.text })
        .setOrigin(0.5)
        .setAlpha(0.7);
    }

    if (won) Platform.sendScore(count);

    const finish = async (multiplier: number) => {
      if (this.claimed) return;
      this.claimed = true;
      const s = SaveManager.state;
      await SaveManager.update({
        coins: s.coins + reward * multiplier,
        bestScore: Math.max(s.bestScore, count),
        level: won ? s.level + 1 : s.level,
      });
      if (won && s.level % INTERSTITIAL_EVERY === 0) await Platform.requestInterstitialAd();
      this.scene.start(SCENES.menu);
    };

    if (won && reward > 0) {
      makeButton(this, cx, 560, '▶ x3 COINS', 0xffb000, async () => {
        if (this.claimed) return;
        const ok = await Platform.requestRewardedAd(REWARD_IDS.resultMultiplier);
        if (ok) {
          this.tweens.killTweensOf(coinsText);
          this.countUp(coinsText, reward, reward * 3, 0);
          this.celebrate();
          await new Promise((r) => this.time.delayedCall(900, r));
          await finish(3);
        }
      }, 360);
    }

    makeButton(this, cx, 700, won ? 'CONTINUE' : 'TRY AGAIN', 0x7a5cff, () => void finish(1), 360);
  }

  /** Ticks the coin total up with a coin sound and a little coin shower. */
  private countUp(text: Phaser.GameObjects.Text, from: number, to: number, delay: number): void {
    if (to <= from) {
      text.setText(`+${to} coins`);
      return;
    }
    const state = { v: from };
    let shown = from;
    this.tweens.add({
      targets: state,
      v: to,
      delay,
      duration: Math.min(1200, 400 + (to - from) * 8),
      ease: 'Cubic.Out',
      onUpdate: () => {
        const v = Math.round(state.v);
        if (v === shown) return;
        shown = v;
        text.setText(`+${v} coins`);
        Sfx.coin((v - from) / (to - from));
        this.flyCoin(text.x + Phaser.Math.Between(-140, 140), text.y);
      },
      onComplete: () => {
        this.tweens.add({ targets: text, scale: 1.25, duration: 120, yoyo: true });
      },
    });
  }

  private flyCoin(x: number, y: number): void {
    // Throttled by the tween's integer steps; a handful of images at most.
    const c = this.add.image(x, y + 30, 'coin').setScale(0.7).setDepth(5);
    this.tweens.add({
      targets: c,
      y: y - 60,
      alpha: 0,
      scale: 0.3,
      duration: 500,
      ease: 'Quad.Out',
      onComplete: () => c.destroy(),
    });
  }

  private celebrate(): void {
    const confetti = this.add
      .particles(0, 0, 'confetti', {
        speedX: { min: -280, max: 280 },
        speedY: { min: -700, max: -300 },
        gravityY: 700,
        rotate: { start: 0, end: 720 },
        scale: { min: 0.7, max: 1.4 },
        lifespan: 1800,
        tint: [0x3ee6ff, 0x2ee59d, 0xffd23f, 0xff4f7b, 0x7a5cff, 0xffffff],
        emitting: false,
      })
      .setDepth(20);
    confetti.explode(70, GAME_WIDTH / 2, 300);
    this.time.delayedCall(1900, () => confetti.destroy());
  }
}
