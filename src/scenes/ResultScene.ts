import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, REWARD_IDS, SCENES } from '../config';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { addIcon, makeButton } from '../ui/Button';
import { Sfx } from '../audio/Sfx';
import { playerLevelOf, UPGRADES, UPGRADE_IDS } from '../meta/economy';
import { fmt, fmtMult } from '../util/format';
import { addBloom, backdrop, glow, gradText, NEON } from '../ui/Fx';
import type { RunResult } from './RunScene';

const FONT = 'Arial Black, Arial, sans-serif';

/** Levels to finish between two interstitials: always more than 5. */
const INTERSTITIAL_EVERY = 6;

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
    const { count, won, multiplier, coins, xp, peak, crits, jackpots, roadCoins, chest } = this.result;
    const cx = GAME_WIDTH / 2;
    const reward = coins;

    backdrop(this, won ? 0x2a0b5e : 0x3a0820, 0x0a0418, won ? [NEON.purple, NEON.cyan, NEON.pink] : [NEON.red, NEON.purple, NEON.orange]);
    addBloom(this, 0.6);
    // Spinning light burst behind the title.
    const rays = this.add.image(cx, 220, 'rays').setTint(won ? NEON.yellow : NEON.red).setAlpha(won ? 0.5 : 0.25).setScale(1.1).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
    glow(this, cx, 220, won ? NEON.yellow : NEON.red, 420, 0.35);
    const title = gradText(this, cx, 220, won ? 'YOU WIN!' : 'WIPED OUT', {
      size: 72,
      top: won ? '#fff7b0' : '#ffd0dc',
      bottom: won ? '#ff8a1f' : '#ff3d6e',
      strokeThickness: 12,
      shadowY: 8,
    }).setScale(0.2);
    this.tweens.add({ targets: title, scale: 1, duration: 380, ease: 'Back.Out' });
    if (won) {
      this.tweens.add({ targets: title, angle: { from: -3, to: 3 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: 380 });
      this.celebrate();
    }

    if (won) {
      this.add
        .text(cx, 290, `${fmt(count)} arrived · x${fmtMult(multiplier)} ladder`, { fontFamily: FONT, fontSize: '28px', color: COLORS.text })
        .setOrigin(0.5)
        .setAlpha(0.8);
    }
    // Run highlights: the numbers worth bragging about.
    const bits = [`PEAK ${fmt(peak)}`];
    if (crits) bits.push(`${crits} CRIT${crits > 1 ? 'S' : ''}`);
    if (chest) bits.push(`BOSS CHEST +${fmt(chest)}`);
    if (roadCoins) bits.push(`${fmt(roadCoins)} ROAD COINS`);
    if (jackpots) bits.push(`${jackpots} JACKPOT${jackpots > 1 ? 'S' : ''}!`);
    this.add
      .text(cx, 430, bits.join('  ·  '), { fontFamily: FONT, fontSize: '21px', color: jackpots ? '#ffd23f' : '#c9b8ff', align: 'center', wordWrap: { width: 500 } })
      .setOrigin(0.5);

    this.xpBar(485, xp);

    const coinsText = this.add
      .text(cx, 350, '+0 coins', { fontFamily: FONT, fontSize: '44px', color: '#ffe14d', stroke: '#3a1a00', strokeThickness: 8 })
      .setShadow(0, 4, '#000000', 0, true, true)
      .setOrigin(0.5);
    this.countUp(coinsText, 0, reward, 300);
    if (!won && reward > 0) {
      this.add
        .text(cx, 395, 'for the distance you made', { fontFamily: 'Arial, sans-serif', fontSize: '22px', color: COLORS.text })
        .setOrigin(0.5)
        .setAlpha(0.7);
    }

    if (won) Platform.sendScore(count);

    // Bank the run right away: closing the page on this screen must not lose it.
    // The XP bar above already read the old XP.
    const before = SaveManager.state;
    const banked = SaveManager.update({
      coins: before.coins + reward,
      xp: before.xp + xp,
      bestScore: Math.max(before.bestScore, count),
      level: won ? before.level + 1 : before.level,
      winsSinceAd: before.winsSinceAd + (won ? 1 : 0),
    });
    let watched = false;

    /** Goes to the next run (`again`) or back to the menu. */
    const leave = async (again: boolean) => {
      if (this.claimed) return;
      this.claimed = true;
      await banked;
      // Never right after a rewarded ad: it waits for the next win instead.
      if (won && !watched && SaveManager.state.winsSinceAd >= INTERSTITIAL_EVERY && (await Platform.requestInterstitialAd())) {
        await SaveManager.update({ winsSinceAd: 0 });
      }
      this.scene.start(again ? SCENES.run : SCENES.menu);
    };

    const hasAd = won && reward > 0 && Platform.rewardedSupported;
    if (hasAd) {
      const ad = makeButton(this, cx, 640, 'WATCH AD: x3', 0xffb000, async () => {
        if (this.claimed) return;
        // Locks the other buttons, so the bonus can't be skipped by accident.
        this.claimed = true;
        if (!(await Platform.requestRewardedAd(REWARD_IDS.resultMultiplier))) {
          this.claimed = false;
          return;
        }
        await banked;
        const saved = SaveManager.update({ coins: SaveManager.state.coins + reward * 2 });
        this.tweens.killTweensOf(coinsText);
        this.countUp(coinsText, reward, reward * 3, 0);
        this.celebrate();
        await saved;
        // The bonus pays once. The player stays here and picks where to go.
        watched = true;
        this.tweens.killTweensOf(ad);
        ad.disableInteractive();
        this.tweens.add({ targets: ad, scale: 0, duration: 200, ease: 'Back.In', onComplete: () => ad.destroy() });
        this.claimed = false;
      }, 360);
      addIcon(this, ad, 360, 'icon_ad', 1.1);
      this.tweens.add({ targets: ad, scale: 1.05, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    // Play again right away (the next level after a win), or go home.
    const again = makeButton(this, cx, hasAd ? 760 : 700, won ? 'NEXT LEVEL' : 'PLAY AGAIN', won ? 0x19d98b : 0xff3d9a, () => void leave(true), 380);
    addIcon(this, again, 380, won ? 'icon_next' : 'icon_retry', 1);
    if (!hasAd) this.tweens.add({ targets: again, scale: 1.06, duration: 560, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    makeButton(this, cx, hasAd ? 875 : 820, 'HOME', 0x7a5cff, () => void leave(false), 220);
  }

  /**
   * Player XP bar that fills with this run's XP. Crossing a level shows a
   * LEVEL UP banner and any perk it unlocks, which is the nudge to open the shop.
   */
  private xpBar(y: number, gained: number): void {
    const cx = GAME_WIDTH / 2;
    const before = playerLevelOf(SaveManager.state.xp);
    const after = playerLevelOf(SaveManager.state.xp + gained);
    const w = 300;
    const left = cx - w / 2 - 20;
    const badge = this.add.text(left - 12, y, `LV ${before.level}`, { fontFamily: FONT, fontSize: '24px', color: '#7ef0ff' }).setOrigin(1, 0.5);
    this.add.rectangle(cx, y, w, 18, 0xffffff, 0.15);
    const fill = this.add.rectangle(left, y, (w * before.into) / before.need, 18, 0x7ef0ff).setOrigin(0, 0.5);
    this.add.text(left + w + 12, y, `+${fmt(gained)} XP`, { fontFamily: FONT, fontSize: '20px', color: '#ffffff' }).setOrigin(0, 0.5).setAlpha(0.8);

    const ups = after.level - before.level;
    const end = ups > 0 ? w : (w * after.into) / after.need;
    this.tweens.add({
      targets: fill,
      width: end,
      delay: 500,
      duration: 600,
      ease: 'Cubic.Out',
      onComplete: () => {
        if (ups <= 0) return;
        badge.setText(`LV ${after.level}`);
        fill.width = (w * after.into) / after.need;
        this.levelUpBanner(before.level, after.level, y);
      },
    });
  }

  private levelUpBanner(from: number, to: number, y: number): void {
    Sfx.levelUp();
    this.celebrate();
    const unlocked = UPGRADE_IDS.filter((id) => UPGRADES[id].unlockAt > from && UPGRADES[id].unlockAt <= to).map((id) => UPGRADES[id].name);
    const lines = [`LEVEL UP! LV ${to}`, '+8% crowd · +5% coins'];
    if (unlocked.length) lines.push(`NEW PERK: ${unlocked.join(', ')}`);
    const t = this.add
      // Three lines have to fit above the first button.
      .text(GAME_WIDTH / 2, y + 16, lines.join('\n'), {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#7ef0ff',
        align: 'center',
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0)
      .setScale(0.2)
      .setDepth(10);
    this.tweens.add({ targets: t, scale: 1, duration: 300, ease: 'Back.Out' });
  }

  /** Ticks the coin total up with a coin sound and a little coin shower. */
  private countUp(text: Phaser.GameObjects.Text, from: number, to: number, delay: number): void {
    if (to <= from) {
      text.setText(`+${fmt(to)} coins`);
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
        text.setText(`+${fmt(v)} coins`);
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
