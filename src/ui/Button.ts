import Phaser from 'phaser';
import { Sfx } from '../audio/Sfx';
import { roundRect, shade } from './fxTextures';
import { FONT, glow, shine } from './Fx';

const H = 84;
const LIP = 8;
const PAD = 18;

/**
 * Bakes a glossy pill button (gradient body, darker 3D lip, white rim, gloss
 * and an outer glow) for a color and width. Cached, so each look is drawn once.
 */
function buttonTexture(scene: Phaser.Scene, color: number, width: number): string {
  const key = `btn_${color.toString(16)}_${width}`;
  if (scene.textures.exists(key)) return key;
  const w = width + PAD * 2;
  const h = H + LIP + PAD * 2;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return '__WHITE';
  const ctx = tex.getContext();
  const rgb = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
  const r = 28;

  // Outer glow + 3D lip.
  ctx.shadowColor = rgb(shade(color, 0.2));
  ctx.shadowBlur = 16;
  ctx.fillStyle = rgb(shade(color, -0.45));
  roundRect(ctx, PAD, PAD + LIP, width, H, r);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Body gradient.
  const g = ctx.createLinearGradient(0, PAD, 0, PAD + H);
  g.addColorStop(0, rgb(shade(color, 0.35)));
  g.addColorStop(0.55, rgb(color));
  g.addColorStop(1, rgb(shade(color, -0.15)));
  ctx.fillStyle = g;
  roundRect(ctx, PAD, PAD, width, H, r);
  ctx.fill();

  // Rim.
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  roundRect(ctx, PAD + 2, PAD + 2, width - 4, H - 4, r - 2);
  ctx.stroke();

  // Gloss on the top half.
  const gl = ctx.createLinearGradient(0, PAD + 6, 0, PAD + H / 2);
  gl.addColorStop(0, 'rgba(255,255,255,0.55)');
  gl.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = gl;
  roundRect(ctx, PAD + 12, PAD + 7, width - 24, H / 2 - 8, 16);
  ctx.fill();

  tex.refresh();
  return key;
}

/** Glossy, glowing, tappable button with a shine sweep and a press bounce. */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  color: number,
  onTap: () => void,
  width = 320,
): Phaser.GameObjects.Container {
  const halo = glow(scene, 0, 4, color, width * 1.15, 0.35).setDisplaySize(width * 1.25, H * 2.2);
  const bg = scene.add.image(0, LIP / 2, buttonTexture(scene, color, width));
  const text = scene.add
    .text(0, -2, label, {
      fontFamily: FONT,
      fontSize: width < 140 ? '28px' : width < 220 ? '30px' : '34px',
      color: '#ffffff',
      stroke: Phaser.Display.Color.IntegerToColor(shade(color, -0.55)).rgba,
      strokeThickness: 7,
    })
    .setOrigin(0.5);
  text.setShadow(0, 4, 'rgba(0,0,0,0.35)', 0, true, true);
  const c = scene.add.container(x, y, [halo, bg, text]);
  c.setData('label', text);
  if (width >= 140) shine(scene, c, width, H, 2600, Phaser.Math.Between(0, 900));
  c.setSize(width, H);
  c.setInteractive({ useHandCursor: true });
  c.on('pointerdown', () => {
    Sfx.tap();
    scene.tweens.add({ targets: c, scale: 0.9, duration: 60, yoyo: true, onComplete: onTap });
  });
  return c;
}

/**
 * Puts an icon (a coin unless told otherwise) in front of a button's label and centers the pair, shrinking
 * the label if the price is too wide, so the icon never spills off the button.
 */
export function addIcon(scene: Phaser.Scene, btn: Phaser.GameObjects.Container, width: number, key = 'coin', iconScale = 0.8): void {
  const label = btn.getData('label') as Phaser.GameObjects.Text;
  label.setText(label.text.trim());
  const icon = scene.add.image(0, 0, key).setScale(iconScale);
  const gap = 6;
  const room = width - 30;
  const fit = (room - icon.displayWidth - gap) / label.width;
  if (fit < 1) label.setScale(Math.max(0.55, fit));
  const total = icon.displayWidth + gap + label.displayWidth;
  icon.x = -total / 2 + icon.displayWidth / 2;
  label.x = icon.x + icon.displayWidth / 2 + gap + label.displayWidth / 2;
  btn.add(icon);
}
