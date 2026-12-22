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
import { heroFront, SHOW_ART } from '../ui/characters';
import { addIcon, makeButton } from '../ui/Button';
import { backdrop, glow, gradText, NEON } from '../ui/Fx';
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
    // Smaller back button with clear space above the tabs.
    makeButton(this, 58, 56, '‹', 0x7a5cff, () => this.scene.start(SCENES.menu), 80).setScale(0.72);
    gradText(this, cx, 60, 'SHOP', { size: 52, top: '#fff6b0', bottom: '#ff8a1f' });
    makeCoinCounter(this, GAME_WIDTH - 16, 60, s.coins);

    this.tabButton('perks', 'PERKS', cx - 118, 170);
    this.tabButton('skins', 'SKINS', cx + 118, 170);

    if (tab === 'perks') {
      const pl = playerLevelOf(s.xp).level;
      UPGRADE_IDS.forEach((id, i) => this.upgradeCard(UPGRADES[id], 292 + i * 132, pl));
    } else {
      this.chestBanner(274);
      SKINS.forEach((skin, i) => this.skinCell(skin, 105 + (i % 3) * 165, 400 + Math.floor(i / 3) * 156));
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
    b.setAlpha(on ? 1 : 0.75).setScale(0.88);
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
    const btn = makeButton(this, GAME_WIDTH - 115, y, fmt(cost), afford ? 0x2ee59d : GREY, () =>
      this.apply(buyUpgrade(SaveManager.state, u.id), 'Not enough coins'), 150);
    addIcon(this, btn, 150);
  }

  /** Mystery chest: coins or a rewarded ad for a random skin, weighted by rarity. */
  private chestBanner(y: number): void {
    const s = SaveManager.state;
    const g = this.add.graphics();
    g.fillStyle(0xffb000, 0.12).fillRoundedRect(30, y - 50, GAME_WIDTH - 60, 100, 20);
    g.lineStyle(3, 0xffb000, 0.7).strokeRoundedRect(30, y - 50, GAME_WIDTH - 60, 100, 20);
    const chest = this.add.image(78, y, 'chest').setScale(1.3);
    this.tweens.add({ targets: chest, angle: { from: -6, to: 6 }, duration: 300, yoyo: true, repeat: -1, repeatDelay: 1200 });
    this.add.text(116, y - 22, 'MYSTERY CHEST', { fontFamily: FONT, fontSize: '20px', color: '#ffd23f' }).setOrigin(0, 0.5);
    const odds = (['common', 'rare', 'epic', 'legendary'] as const).map((r) => RARITY[r]);
    let ox = 116;
    for (const r of odds) {
      const t = this.add.text(ox, y + 14, `${r.weight}%`, { fontFamily: FONT, fontSize: '16px', color: r.css }).setOrigin(0, 0.5);
      ox += t.width + 10;
    }
    const price = chestPrice(s.level);
    const btn = makeButton(this, 374, y, fmt(price), s.coins >= price ? 0x2ee59d : GREY, () => void this.chest(true), 140);
    btn.setScale(0.8);
    addIcon(this, btn, 140);
    if (Platform.rewardedSupported) makeButton(this, 474, y, 'AD', 0xffb000, () => void this.chest(false), 70).setScale(0.8);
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

  /**
   * Full-screen chest opening, gacha style:
   * 1. the chest slams down onto a glowing pad;
   * 2. three knocks (tap, or it knocks itself): each one shakes harder, leaks
   *    more light and can climb a rarity tier (grey > blue > purple > gold),
   *    stopping at the rarity you actually got;
   * 3. the lid blows off, a light pillar and shock rings fire, confetti;
   * 4. the reward rises out of the chest on spinning rays. Tap to close.
   */
  private chestReveal(result: ChestResult): void {
    const cx = GAME_WIDTH / 2;
    const cy = 470;
    const tiers = ['common', 'rare', 'epic', 'legendary'] as const;
    const final = result.kind === 'skin' ? result.skin.rarity : result.rarity;
    const top = tiers.indexOf(final);
    const rarity = RARITY[final];
    const layer = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(cx, 480, 4000, 3000, 0x07030f, 0).setInteractive();
    layer.add(dim);
    this.tweens.add({ targets: dim, fillAlpha: 0.88, duration: 220 });

    // Pad, rays and halo behind the chest; they take the tier color as it climbs.
    const rays = this.add.image(cx, cy, 'rays').setScale(0.9).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    const halo = glow(this, cx, cy, 0xffffff, 260, 0);
    const pad = this.add.image(cx, cy + 70, 'glow_ring').setTint(0x8b3dff).setDisplaySize(260, 90).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    const base = this.add.image(cx, -120, 'chest').setScale(3.4).setCrop(0, 18, 52, 24);
    const lid = this.add.image(cx, -120, 'chest').setScale(3.4).setCrop(0, 0, 52, 18);
    const leak = glow(this, cx, cy - 8, 0xffffff, 120, 0).setDisplaySize(200, 40);
    const hint = gradText(this, cx, 760, 'TAP TO OPEN!', { size: 34, top: '#ffffff', bottom: '#ffd23f' }).setAlpha(0);
    layer.add([rays, halo, pad, base, lid, leak, hint]);
    this.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });

    const sparks = this.add
      .particles(0, 0, 'sparkle', {
        speed: { min: 120, max: 360 },
        scale: { start: 0.7, end: 0 },
        lifespan: 600,
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(101);
    const confetti = this.add
      .particles(cx, cy, 'confetti', {
        speed: { min: 260, max: 720 },
        angle: { min: 200, max: 340 },
        rotate: { start: 0, end: 720 },
        lifespan: 1700,
        gravityY: 700,
        emitting: false,
      })
      .setDepth(101);

    // 1. Slam down.
    Sfx.whoosh();
    this.tweens.add({
      targets: [base, lid],
      y: cy,
      duration: 520,
      ease: 'Bounce.Out',
      onComplete: () => {
        this.cameras.main.shake(160, 0.01);
        Sfx.clash();
        this.tweens.add({ targets: pad, alpha: 0.9, duration: 200 });
        this.tweens.add({ targets: halo, alpha: 0.35, duration: 300 });
        this.tweens.add({ targets: hint, alpha: 1, duration: 200 });
        this.tweens.add({ targets: hint, scale: 1.12, duration: 360, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: [base, lid], angle: { from: -3, to: 3 }, duration: 90, yoyo: true, repeat: -1 });
        armKnocks();
      },
    });

    // 2. Three knocks, by tap or on their own.
    let knocks = 0;
    let auto: Phaser.Time.TimerEvent | null = null;
    const tierColor = (i: number) => RARITY[tiers[Math.min(i, top)]].color;
    const knock = () => {
      if (knocks >= 3) return;
      auto?.remove();
      const i = knocks++;
      const color = tierColor(i);
      Sfx.chestTap(i);
      this.cameras.main.shake(120 + i * 60, 0.006 + i * 0.005);
      this.tweens.add({ targets: [base, lid], scaleY: 2.9, scaleX: 3.9, duration: 70, yoyo: true, ease: 'Quad.Out' });
      sparks.setParticleTint(color);
      sparks.explode(12 + i * 10, cx, cy - 10);
      halo.setTint(color);
      pad.setTint(color);
      leak.setTint(color);
      this.tweens.add({ targets: halo, alpha: 0.5 + i * 0.2, displayWidth: 300 + i * 90, displayHeight: 300 + i * 90, duration: 160 });
      this.tweens.add({ targets: leak, alpha: 0.6 + i * 0.2, displayWidth: 220 + i * 50, duration: 120 });
      // Lid pops up a bit more on each knock.
      this.tweens.add({ targets: lid, y: cy - 10 - i * 8, duration: 80, yoyo: true });
      if (i > 0 && tierColor(i) !== tierColor(i - 1)) {
        // Climbed a tier: little flash in the new color.
        this.cameras.main.flash(140, (color >> 16) & 255, (color >> 8) & 255, color & 255);
        const up = this.text(cx, cy - 150, `${RARITY[tiers[Math.min(i, top)]].name}!`, 30, RARITY[tiers[Math.min(i, top)]].css).setScale(0.3);
        layer.add(up);
        this.tweens.add({ targets: up, scale: 1, duration: 200, ease: 'Back.Out' });
        this.tweens.add({ targets: up, y: up.y - 40, alpha: 0, delay: 300, duration: 300, onComplete: () => up.destroy() });
      }
      if (knocks === 3) {
        hint.setVisible(false);
        Sfx.riser();
        this.tweens.add({ targets: [base, lid], angle: { from: -7, to: 7 }, duration: 45, yoyo: true, repeat: 6 });
        this.time.delayedCall(560, burst);
      } else armKnocks();
    };
    const armKnocks = () => {
      auto = this.time.delayedCall(900, knock);
    };
    dim.on('pointerdown', knock);

    // 3. Burst open.
    const burst = () => {
      dim.off('pointerdown', knock);
      this.tweens.killTweensOf([base, lid, hint]);
      base.setAngle(0);
      this.cameras.main.flash(300, (rarity.color >> 16) & 255, (rarity.color >> 8) & 255, rarity.color & 255);
      this.cameras.main.shake(320, top >= 2 ? 0.02 : 0.012);
      Sfx.jackpot();
      this.tweens.add({ targets: lid, y: cy - 520, angle: Phaser.Math.Between(-260, 260), alpha: 0, duration: 700, ease: 'Quad.Out' });
      this.tweens.add({ targets: base, y: cy + 60, scale: 2.4, alpha: 0, duration: 420, ease: 'Quad.In' });
      this.tweens.add({ targets: pad, alpha: 0, duration: 420 });
      leak.setAlpha(0);
      rays.setTint(rarity.color).setAlpha(top >= 2 ? 0.7 : 0.5).setScale(0.3);
      this.tweens.add({ targets: rays, scale: 2.2, duration: 600, ease: 'Cubic.Out' });
      halo.setTint(rarity.color);
      this.tweens.add({ targets: halo, alpha: 0.55, displayWidth: 520, displayHeight: 520, duration: 400 });
      // Light pillar out of the chest.
      const pillar = glow(this, cx, cy + 40, rarity.color, 10, 0.95).setDisplaySize(90, 40).setOrigin(0.5, 1);
      layer.addAt(pillar, 1);
      this.tweens.add({ targets: pillar, displayHeight: 900, duration: 260, ease: 'Cubic.Out' });
      this.tweens.add({ targets: pillar, alpha: 0.35, displayWidth: 160, delay: 260, duration: 600 });
      [0, 120, 240].forEach((d, k) => {
        const ring = this.add.image(cx, cy + 20, 'glow_ring').setTint(k === 1 ? 0xffffff : rarity.color).setBlendMode(Phaser.BlendModes.ADD).setScale(0.3);
        layer.add(ring);
        this.tweens.add({ targets: ring, scale: 5 + k, alpha: 0, delay: d, duration: 700, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
      });
      confetti.setParticleTint(rarity.color);
      confetti.explode(top >= 3 ? 160 : top >= 2 ? 110 : 70);
      this.time.delayedCall(150, () => {
        confetti.setParticleTint(0xffd23f);
        confetti.explode(40);
      });
      // Legendary: rays cycle through the rainbow and a second wave goes off.
      if (top >= 3) {
        this.tweens.addCounter({
          from: 0,
          to: 1,
          duration: 1600,
          repeat: -1,
          onUpdate: (tw) => {
            const c = Phaser.Display.Color.HSVToRGB(tw.getValue() ?? 0, 0.6, 1) as Phaser.Types.Display.ColorObject;
            rays.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b));
          },
        });
        this.time.delayedCall(450, () => {
          this.cameras.main.shake(260, 0.014);
          confetti.explode(120, GAME_WIDTH * 0.2, cy);
          confetti.explode(120, GAME_WIDTH * 0.8, cy);
        });
      }
      this.time.delayedCall(180, reveal);
    };

    // 4. Reward rises out on the rays.
    const reveal = () => {
      const ambient = this.add
        .particles(cx, cy - 30, 'sparkle', {
          speed: { min: 30, max: 90 },
          scale: { start: 0.6, end: 0 },
          lifespan: 1200,
          frequency: 70,
          tint: [rarity.color, 0xffffff],
          blendMode: 'ADD',
          emitZone: { type: 'random', source: new Phaser.Geom.Circle(0, 0, 120), quantity: 1 } as Phaser.Types.GameObjects.Particles.EmitZoneData,
        })
        .setDepth(101);
      const show: Phaser.GameObjects.GameObject[] = [];
      if (result.kind === 'skin') {
        const k = result.skin;
        [-84, 0, 84].forEach((dx, i) => {
          const img = this.add.image(cx + dx, cy + 120, heroFront(k.id)).setScale(0);
          layer.add(img);
          this.tweens.add({ targets: img, y: cy - 30 - (i === 1 ? 18 : 0), scale: 3.6 * SHOW_ART, duration: 520, delay: i * 90, ease: 'Back.Out' });
          this.tweens.add({ targets: img, y: '-=10', duration: 700, delay: 700 + i * 120, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        });
        show.push(this.rarityChip(cx, cy + 110, rarity.name, rarity.color));
        show.push(gradText(this, cx, cy + 165, k.name, { size: 54, top: '#ffffff', bottom: rarity.css }));
        show.push(this.text(cx, cy + 220, k.perk, 24, '#2ee59d'));
        const sticker = gradText(this, cx + 150, cy - 140, 'NEW!', { size: 34, top: '#fff6b0', bottom: '#ff3df2' }).setAngle(14);
        show.push(sticker);
        show.push(this.text(cx, cy + 256, 'EQUIPPED', 20, '#c9b8ff'));
      } else {
        const coin = this.add.image(cx, cy + 120, 'coin').setScale(0);
        layer.add(coin);
        this.tweens.add({ targets: coin, y: cy - 30, scale: 4, duration: 520, ease: 'Back.Out' });
        this.tweens.add({ targets: coin, scaleX: { from: 4, to: -4 }, duration: 500, delay: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const fountain = this.add
          .particles(cx, cy - 30, 'coin', {
            speed: { min: 260, max: 520 },
            angle: { min: 230, max: 310 },
            gravityY: 900,
            scale: { start: 0.9, end: 0.6 },
            rotate: { start: 0, end: 360 },
            lifespan: 1200,
            emitting: false,
          })
          .setDepth(101);
        fountain.explode(30);
        show.push(this.rarityChip(cx, cy + 110, `${rarity.name} · ALL OWNED`, rarity.color));
        const amount = gradText(this, cx, cy + 170, '+0 COINS', { size: 46, top: '#fff6b0', bottom: '#ffb000' });
        show.push(amount);
        this.tweens.addCounter({
          from: 0,
          to: result.coins,
          duration: 700,
          delay: 300,
          ease: 'Cubic.Out',
          onUpdate: (tw) => amount.setText(`+${fmt(Math.round(tw.getValue() ?? 0))} COINS`),
          onComplete: () => Sfx.coin(2),
        });
      }
      const cont = this.text(cx, 860, 'TAP TO CONTINUE', 22, '#ffffff');
      show.push(cont);
      layer.add(show);
      show.forEach((o, i) => {
        const t = o as Phaser.GameObjects.Image;
        const sc = t.scale;
        t.setScale(0);
        this.tweens.add({ targets: t, scale: sc, duration: 320, delay: 260 + i * 90, ease: 'Back.Out' });
      });
      this.tweens.add({ targets: cont, alpha: 0.4, duration: 600, delay: 1200, yoyo: true, repeat: -1 });
      this.time.delayedCall(900, () => dim.once('pointerdown', () => {
        ambient.destroy();
        this.scene.restart();
      }));
    };
  }

  /** Pill with the rarity name, in its color. */
  private rarityChip(x: number, y: number, label: string, color: number): Phaser.GameObjects.Container {
    const t = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '22px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5);
    const w = t.width + 36;
    const g = this.add.graphics();
    g.fillStyle(color, 0.9).fillRoundedRect(-w / 2, -20, w, 40, 20);
    g.lineStyle(3, 0xffffff, 0.9).strokeRoundedRect(-w / 2, -20, w, 40, 20);
    return this.add.container(x, y, [g, t]);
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
        .image(dx, -38 + (i === 1 ? -6 : 0), heroFront(skin.id))
        .setScale(1.35 * SHOW_ART)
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
    else if (skin.ads) [status, color] = Platform.rewardedSupported ? [`WATCH AD ${s.skinAds[skin.id] ?? 0}/${skin.ads}`, '#ffb000'] : ['LOCKED', '#9a94b0'];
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
