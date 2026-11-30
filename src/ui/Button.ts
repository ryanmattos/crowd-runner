import Phaser from 'phaser';
import { Sfx } from '../audio/Sfx';

/** Rounded, tappable text button with a press bounce. */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  color: number,
  onTap: () => void,
  width = 320,
): Phaser.GameObjects.Container {
  const h = 84;
  const bg = scene.add.graphics();
  bg.fillStyle(0x000000, 0.25).fillRoundedRect(-width / 2, -h / 2 + 6, width, h, 24);
  bg.fillStyle(color, 1).fillRoundedRect(-width / 2, -h / 2, width, h, 24);
  const text = scene.add
    .text(0, 0, label, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '32px', color: '#ffffff' })
    .setOrigin(0.5);
  const c = scene.add.container(x, y, [bg, text]);
  c.setSize(width, h);
  c.setInteractive({ useHandCursor: true });
  c.on('pointerdown', () => {
    Sfx.tap();
    scene.tweens.add({ targets: c, scale: 0.92, duration: 60, yoyo: true, onComplete: onTap });
  });
  return c;
}
