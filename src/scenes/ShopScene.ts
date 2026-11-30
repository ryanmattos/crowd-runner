import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, REWARD_IDS, SCENES } from '../config';
import {
  chestPrice,
  playerLevelOf,
  RARITY,
  SKINS,
  UPGRADES,
  UPGRADE_IDS,
  upgradeCost,
  type ChestResult,
  type SkinDef,
  type UpgradeDef,
} from '../meta/economy';
import { Sfx } from '../audio/Sfx';
import { fmt } from '../util/format';
import { buyChest, buySkin, buyUpgrade, equipSkin, watchedSkinAd, type SavePatch } from '../meta/shop';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { makeButton } from '../ui/Button';
import { backdrop, gradText, NEON } from '../ui/Fx';
import { makeCoinCounter } from '../ui/CoinCounter';

const FONT = 'Arial Black, Arial, sans-serif';
const GREY = 0x55506a;

type Tab = 'perks' | 'skins';
/** Remembered across restarts so buying doesn't bounce you to the other tab. */
let tab: Tab = 'perks';

/**
 * Upgrades and skins. Every purchase saves and then restarts the scene, so
 * the whole screen always reflects the save without per-widget bookkeeping.
 */
export class ShopScene extends Phaser.Scene {
  private busy = false;
  private toast!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.shop);
  }

  create(): void {
    this.busy = false;
    const s = SaveManager.state;
    const cx = GAME_WIDTH / 2;

    backdrop(this, 0x22094d, 0x07030f, [NEON.purple, NEON.yellow, NEON.cyan]);
    makeButton(this, 70, 60, '‹', 0x7a5cff, () => this.scene.start(SCENES.menu), 90);
    gradText(this, cx, 60, 'SHOP', { size: 52, top: '#fff6b0', bottom: '#ff8a1f' });
    makeCoinCounter(this, GAME_WIDTH - 16, 60, s.coins);

    this.tabButton('perks', 'PERKS', cx - 118, 145);
    this.tabButton('skins', 'SKINS', cx + 118, 145);

    if (tab === 'perks') {
      const pl = playerLevelOf(s.xp).level;
      UPGRADE_IDS.forEach((id, i) => this.upgradeCard(UPGRADES[id], 270 + i * 135, pl));
    } else {
      this.chestBanner(250);
      SKINS.forEach((skin, i) => this.skinCell(skin, 105 + (i % 3) * 165, 380 + Math.floor(i / 3) * 156));
    }

    this.toast = this.add
      .text(cx, 940, '', { fontFamily: FONT, fontSize: '22px', color: '#ff4f7b', stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5)
      .setAlpha(0);
  }

  private tabButton(id: Tab, label: string, x: number, y: number): void {
    const on = tab === id;
    const b = makeButton(this, x, y, label, on ? 0x7a5cff : 0x2b1d55, () => {
      if (tab === id) return;
      tab = id;
      this.scene.restart();
    }, 220);
    b.setAlpha(on ? 1 : 0.75);
  }

  private upgradeCard(u: UpgradeDef, y: number, playerLevel: number): void {
    const level = SaveManager.state.upgrades[u.id];
    const cost = upgradeCost(u.id, level);
    const locked = playerLevel < u.unlockAt;
    const g = this.add.graphics();
    g.fillStyle(0xffffff, locked ? 0.04 : 0.08).fillRoundedRect(30, y - 60, GAME_WIDTH - 60, 120, 20);

    this.add.text(54, y - 34, u.name, { fontFamily: FONT, fontSize: '26px', color: COLORS.text }).setOrigin(0, 0.5).setAlpha(locked ? 0.5 : 1);
    this.add.text(54, y - 4, u.blurb, { fontFamily: 'Arial, sans-serif', fontSize: '18px', color: '#c9b8ff' }).setOrigin(0, 0.5).setAlpha(locked ? 0.5 : 1);
    if (locked) {
      this.add.text(54, y + 30, `LOCKED · UNLOCKS AT LV ${u.unlockAt}`, { fontFamily: FONT, fontSize: '20px', color: '#9a94b0' }).setOrigin(0, 0.5);
      return;
    }
    const now = u.effect(level);
    const line = cost === null ? `${now} · MAX` : `${now}  →  ${u.effect(level + 1)}`;
    this.add.text(54, y + 26, line, { fontFamily: FONT, fontSize: '22px', color: '#2ee59d' }).setOrigin(0, 0.5);
    // Level bar.
    const barW = 250;
    this.add.rectangle(54, y + 48, barW, 6, 0xffffff, 0.2).setOrigin(0, 0.5);
    this.add.rectangle(54, y + 48, (barW * level) / u.maxLevel, 6, 0x2ee59d).setOrigin(0, 0.5);
    this.add.text(54 + barW + 8, y + 48, `${level}/${u.maxLevel}`, { fontFamily: 'Arial, sans-serif', fontSize: '14px', color: '#ffffff' }).setOrigin(0, 0.5).setAlpha(0.6);

    if (cost === null) {
      makeButton(this, GAME_WIDTH - 115, y, 'MAX', GREY, () => undefined, 150);
      return;
    }
    const afford = SaveManager.state.coins >= cost;
    const btn = makeButton(this, GAME_WIDTH - 115, y, `   ${fmt(cost)}`, afford ? 0x2ee59d : GREY, () =>
      this.apply(buyUpgrade(SaveManager.state, u.id), 'Not enough coins'), 150);
    btn.add(this.add.image(-(btn.getData('label') as Phaser.GameObjects.Text).width / 2 + 4, 0, 'coin').setScale(0.8));
  }

  /** Mystery chest: coins or a rewarded ad for a random skin, weighted by rarity. */
  private chestBanner(y: number): void {
    const s = SaveManager.state;
    const g = this.add.graphics();
    g.fillStyle(0xffb000, 0.12).fillRoundedRect(30, y - 50, GAME_WIDTH - 60, 100, 20);
    g.lineStyle(3, 0xffb000, 0.7).strokeRoundedRect(30, y - 50, GAME_WIDTH - 60, 100, 20);
    const chest = this.add.image(78, y, 'chest').setScale(1.3);
    this.tweens.add({ targets: chest, angle: { from: -6, to: 6 }, duration: 300, yoyo: true, repeat: -1, repeatDelay: 1200 });
    this.add.text(120, y - 22, 'MYSTERY CHEST', { fontFamily: FONT, fontSize: '22px', color: '#ffd23f' }).setOrigin(0, 0.5);
    const odds = (['common', 'rare', 'epic', 'legendary'] as const).map((r) => RARITY[r]);
    let ox = 120;
    for (const r of odds) {
      const t = this.add.text(ox, y + 14, `${r.weight}%`, { fontFamily: FONT, fontSize: '16px', color: r.css }).setOrigin(0, 0.5);
      ox += t.width + 10;
    }
    const price = chestPrice(s.level);
    const btn = makeButton(this, 380, y, `   ${fmt(price)}`, s.coins >= price ? 0x2ee59d : GREY, () => void this.chest(true), 130);
    btn.setScale(0.8);
    btn.add(this.add.image(-(btn.getData('label') as Phaser.GameObjects.Text).width / 2 + 2, 0, 'coin').setScale(0.8));
    makeButton(this, 470, y, '▶', 0xffb000, () => void this.chest(false), 70).setScale(0.8);
  }

  private async chest(paid: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    if (!paid) {
      const ok = await Platform.requestRewardedAd(REWARD_IDS.shopChest);
      if (!ok) {
        this.busy = false;
        return this.flash('Ad not available, try later');
      }
    }
    const res = buyChest(SaveManager.state, paid, Math.random);
    if (!res) {
      this.busy = false;
      return this.flash('Not enough coins');
    }
    await SaveManager.update(res.patch);
    this.chestReveal(res.result);
  }

  /** Full-screen chest opening: shake, burst in the rarity color, reveal. Tap to close. */
  private chestReveal(result: ChestResult): void {
    const cx = GAME_WIDTH / 2;
    const cy = 440;
    const rarity = RARITY[result.kind === 'skin' ? result.skin.rarity : result.rarity];
    const layer = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(cx, 480, GAME_WIDTH, 960, 0x000000, 0.8).setInteractive();
    layer.add(dim);
    const rays = this.add.graphics().setPosition(cx, cy).setAlpha(0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      rays.fillStyle(rarity.color, 0.25).fillTriangle(0, 0, Math.cos(a - 0.12) * 420, Math.sin(a - 0.12) * 420, Math.cos(a + 0.12) * 420, Math.sin(a + 0.12) * 420);
    }
    const chest = this.add.image(cx, cy, 'chest').setScale(3.2);
    layer.add([rays, chest]);
    this.tweens.add({ targets: chest, angle: { from: -10, to: 10 }, duration: 70, yoyo: true, repeat: 7 });
    this.tweens.add({ targets: chest, scale: 3.8, duration: 1100, ease: 'Quad.In' });

    this.time.delayedCall(1150, () => {
      chest.setVisible(false);
      this.cameras.main.flash(250, (rarity.color >> 16) & 255, (rarity.color >> 8) & 255, rarity.color & 255);
      this.cameras.main.shake(260, 0.012);
      rays.setAlpha(1);
      this.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
      const burst = this.add
        .particles(cx, cy, 'confetti', {
          speed: { min: 200, max: 600 },
          rotate: { start: 0, end: 540 },
          lifespan: 1400,
          gravityY: 500,
          tint: [rarity.color, 0xffffff, 0xffd23f],
          emitting: false,
        })
        .setDepth(101);
      burst.explode(result.kind === 'skin' && result.skin.rarity === 'legendary' ? 140 : 70);
      Sfx.jackpot();

      const show: Phaser.GameObjects.GameObject[] = [];
      if (result.kind === 'skin') {
        const k = result.skin;
        [-60, 0, 60].forEach((dx, i) => show.push(this.add.image(cx + dx, cy - (i === 1 ? 16 : 0), k.shape).setTint(k.color).setScale(4)));
        show.push(this.text(cx, cy + 110, rarity.name, 26, rarity.css));
        show.push(this.text(cx, cy + 150, k.name, 48, '#ffffff'));
        show.push(this.text(cx, cy + 200, k.perk, 24, '#2ee59d'));
        show.push(this.text(cx, cy + 236, 'EQUIPPED', 20, '#c9b8ff'));
      } else {
        show.push(this.add.image(cx, cy, 'coin').setScale(3.5));
        show.push(this.text(cx, cy + 110, `${rarity.name} · ALL OWNED`, 22, rarity.css));
        show.push(this.text(cx, cy + 155, `+${fmt(result.coins)} COINS`, 44, '#ffd23f'));
      }
      show.push(this.text(cx, 860, 'TAP TO CONTINUE', 22, '#ffffff'));
      layer.add(show);
      show.forEach((o, i) => {
        const t = o as Phaser.GameObjects.Image;
        const sc = t.scale;
        t.setScale(0);
        this.tweens.add({ targets: t, scale: sc, duration: 300, delay: i * 70, ease: 'Back.Out' });
      });
      this.time.delayedCall(600, () => dim.once('pointerdown', () => this.scene.restart()));
    });
  }

  private text(x: number, y: number, s: string, size: number, color: string): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5);
  }

  private skinCell(skin: SkinDef, x: number, y: number): void {
    const s = SaveManager.state;
    const owned = s.skins.includes(skin.id);
    const equipped = s.skin === skin.id;
    const rarity = RARITY[skin.rarity];
    const w = 154;
    const h = 148;

    const bg = this.add.graphics();
    bg.fillStyle(rarity.color, equipped ? 0.28 : 0.12).fillRoundedRect(-w / 2, -h / 2, w, h, 18);
    bg.lineStyle(equipped ? 4 : 2, equipped ? 0x2ee59d : rarity.color, equipped ? 1 : 0.7).strokeRoundedRect(-w / 2, -h / 2, w, h, 18);

    // Three little runners as the preview.
    const preview = [-26, 0, 26].map((dx, i) =>
      this.add
        .image(dx, -38 + (i === 1 ? -6 : 0), skin.shape)
        .setTint(skin.color)
        .setScale(1.35)
        .setAlpha(owned || !skin.chestOnly ? 1 : 0.35),
    );
    const name = this.add.text(0, 2, skin.name, { fontFamily: FONT, fontSize: '17px', color: rarity.css }).setOrigin(0.5);
    const perk = this.add
      .text(0, 24, skin.perk, { fontFamily: 'Arial, sans-serif', fontSize: '13px', color: '#ffffff', align: 'center', wordWrap: { width: w - 12 } })
      .setOrigin(0.5)
      .setAlpha(0.85);

    let status: string;
    let color = '#ffffff';
    if (equipped) [status, color] = ['EQUIPPED', '#2ee59d'];
    else if (owned) status = 'EQUIP';
    else if (skin.ads) [status, color] = [`▶ AD ${s.skinAds[skin.id] ?? 0}/${skin.ads}`, '#ffb000'];
    else if (skin.chestOnly) [status, color] = ['CHEST ONLY', '#9a94b0'];
    else [status, color] = [fmt(skin.price), s.coins >= skin.price ? '#ffd23f' : '#9a94b0'];
    const label = this.add.text(0, 54, status, { fontFamily: FONT, fontSize: '18px', color }).setOrigin(0.5);

    const parts: Phaser.GameObjects.GameObject[] = [bg, ...preview, name, perk, label];
    if (!owned && !skin.ads && !skin.chestOnly) parts.push(this.add.image(-label.width / 2 - 14, 54, 'coin').setScale(0.6));

    const cell = this.add.container(x, y, parts).setSize(w, h).setInteractive({ useHandCursor: true });
    cell.on('pointerdown', () => {
      this.tweens.add({ targets: cell, scale: 0.94, duration: 60, yoyo: true });
      if (owned) void this.apply(equipSkin(SaveManager.state, skin.id), null);
      else if (skin.ads) void this.watchForSkin(skin);
      else if (skin.chestOnly) this.flash('Find it in a MYSTERY CHEST');
      else void this.apply(buySkin(SaveManager.state, skin.id), 'Not enough coins');
    });
  }

  private async watchForSkin(skin: SkinDef): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const ok = await Platform.requestRewardedAd(REWARD_IDS.shopSkin);
    this.busy = false;
    if (!ok) return this.flash('Ad not available, try later');
    await this.apply(watchedSkinAd(SaveManager.state, skin.id), null);
  }

  private async apply(patch: SavePatch | null, failMsg: string | null): Promise<void> {
    if (this.busy) return;
    if (!patch) {
      if (failMsg) this.flash(failMsg);
      return;
    }
    this.busy = true;
    await SaveManager.update(patch);
    this.scene.restart();
  }

  private flash(msg: string): void {
    this.tweens.killTweensOf(this.toast);
    this.toast.setText(msg).setAlpha(1);
    this.cameras.main.shake(120, 0.004);
    this.tweens.add({ targets: this.toast, alpha: 0, delay: 900, duration: 300 });
  }
}
