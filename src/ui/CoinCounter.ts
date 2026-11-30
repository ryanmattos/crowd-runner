import Phaser from 'phaser';
import { fmt } from '../util/format';

/** Coin icon + amount in a pill, right-aligned at (x, y). */
export function makeCoinCounter(scene: Phaser.Scene, x: number, y: number, amount: number): Phaser.GameObjects.Container {
  const text = scene.add
    .text(0, 0, fmt(amount), { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '28px', color: '#ffd23f' })
    .setOrigin(1, 0.5);
  const w = text.width + 64;
  const bg = scene.add.graphics().fillStyle(0x000000, 0.35).fillRoundedRect(-w + 12, -24, w, 48, 24);
  const icon = scene.add.image(-text.width - 22, 0, 'coin');
  return scene.add.container(x - 12, y, [bg, icon, text]).setDepth(50);
}
