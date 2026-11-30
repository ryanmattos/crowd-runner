import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, REWARD_IDS, SCENES } from '../config';
import { playerLevelOf, SKINS, UPGRADES, UPGRADE_IDS, upgradeCost, type SkinDef, type UpgradeDef } from '../meta/economy';
import { fmt } from '../util/format';
import { buySkin, buyUpgrade, equipSkin, watchedSkinAd, type SavePatch } from '../meta/shop';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';
import { makeButton } from '../ui/Button';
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

    makeButton(this, 70, 60, '‹', 0x7a5cff, () => this.scene.start(SCENES.menu), 90);
    this.add.text(cx, 60, 'SHOP', { fontFamily: FONT, fontSize: '44px', color: COLORS.text }).setOrigin(0.5);
    makeCoinCounter(this, GAME_WIDTH - 16, 60, s.coins);

    this.tabButton('perks', 'PERKS', cx - 118, 145);
    this.tabButton('skins', 'SKINS', cx + 118, 145);

    if (tab === 'perks') {
      const pl = playerLevelOf(s.xp).level;
      UPGRADE_IDS.forEach((id, i) => this.upgradeCard(UPGRADES[id], 270 + i * 135, pl));
    } else {
      SKINS.forEach((skin, i) => this.skinCell(skin, 105 + (i % 3) * 165, 320 + Math.floor(i / 3) * 210));
    }

    this.toast = this.add
      .text(cx, 910, '', { fontFamily: FONT, fontSize: '26px', color: '#ff4f7b', stroke: '#000000', strokeThickness: 5 })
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
    btn.add(this.add.image(-(btn.list[1] as Phaser.GameObjects.Text).width / 2 + 4, 0, 'coin').setScale(0.8));
  }

  private skinCell(skin: SkinDef, x: number, y: number): void {
    const s = SaveManager.state;
    const owned = s.skins.includes(skin.id);
    const equipped = s.skin === skin.id;
    const w = 150;
    const h = 190;

    const bg = this.add.graphics();
    bg.fillStyle(0xffffff, equipped ? 0.18 : 0.08).fillRoundedRect(-w / 2, -h / 2, w, h, 20);
    if (equipped) bg.lineStyle(4, 0x2ee59d).strokeRoundedRect(-w / 2, -h / 2, w, h, 20);

    // Three little runners as the preview.
    const preview = [-26, 0, 26].map((dx, i) =>
      this.add.image(dx, -28 + (i === 1 ? -8 : 0), 'runner').setTint(skin.color).setScale(1.6),
    );
    const name = this.add.text(0, 32, skin.name, { fontFamily: FONT, fontSize: '18px', color: COLORS.text }).setOrigin(0.5);

    let status: string;
    let color = '#ffffff';
    if (equipped) [status, color] = ['EQUIPPED', '#2ee59d'];
    else if (owned) status = 'EQUIP';
    else if (skin.ads) [status, color] = [`▶ AD ${s.skinAds[skin.id] ?? 0}/${skin.ads}`, '#ffb000'];
    else [status, color] = [fmt(skin.price), s.coins >= skin.price ? '#ffd23f' : '#9a94b0'];
    const label = this.add.text(0, 66, status, { fontFamily: FONT, fontSize: '20px', color }).setOrigin(0.5);

    const parts: Phaser.GameObjects.GameObject[] = [bg, ...preview, name, label];
    if (!owned && !skin.ads) parts.push(this.add.image(-label.width / 2 - 16, 66, 'coin').setScale(0.65));

    const cell = this.add.container(x, y, parts).setSize(w, h).setInteractive({ useHandCursor: true });
    cell.on('pointerdown', () => {
      this.tweens.add({ targets: cell, scale: 0.94, duration: 60, yoyo: true });
      if (owned) void this.apply(equipSkin(SaveManager.state, skin.id), null);
      else if (skin.ads) void this.watchForSkin(skin);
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
