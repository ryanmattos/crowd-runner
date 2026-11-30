import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, REWARD_IDS, SCENES } from '../config';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { makeButton } from '../ui/Button';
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

    this.add
      .text(cx, 220, won ? 'YOU WIN!' : 'CROWD LOST', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '64px',
        color: won ? COLORS.accent : '#ff4f7b',
        stroke: '#000000',
        strokeThickness: 8,
      })
      .setOrigin(0.5);

    if (won) {
      this.add
        .text(cx, 290, `${count} arrived · x${multiplier} ladder`, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '28px', color: COLORS.text })
        .setOrigin(0.5)
        .setAlpha(0.8);
    }

    const coinsText = this.add
      .text(cx, 350, `+${reward} coins`, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '40px', color: COLORS.text })
      .setOrigin(0.5);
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
          coinsText.setText(`+${reward * 3} coins`);
          await finish(3);
        }
      }, 360);
    }

    makeButton(this, cx, 700, won ? 'CONTINUE' : 'TRY AGAIN', 0x7a5cff, () => void finish(1), 360);
  }
}
