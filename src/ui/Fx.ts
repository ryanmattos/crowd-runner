import Phaser from 'phaser';
import { GAME_WIDTH } from '../config';
import { Quality } from './quality';
import { fitView } from './view';

/**
 * Shared "make it pop" helpers: camera bloom, gradient sticker text, glow
 * halos, shine sweeps and animated neon backdrops.
 *
 * Bloom is the only effect with a real per-frame GPU cost (a few blur passes
 * at 540x960), so it is off while the game runs with light visuals (quality.ts).
 */

export const FONT = 'Arial Black, Arial, sans-serif';

/** Gen Z neon palette. */
export const NEON = {
  pink: 0xff3df2,
  cyan: 0x3ef2ff,
  lime: 0xb6ff3a,
  yellow: 0xffe14d,
  orange: 0xff8a1f,
  purple: 0x8b3dff,
  red: 0xff3d6e,
} as const;

/** Camera bloom: bright things (text, glows, particles) bleed light. */
export function addBloom(scene: Phaser.Scene, strength = 0.8, threshold = 0.62): void {
  if (scene.game.renderer.type !== Phaser.WEBGL) return;
  const fx = Phaser.Actions.AddEffectBloom(scene.cameras.main, {
    threshold,
    blurRadius: 2,
    blurSteps: 3,
    blurQuality: 0,
    blendAmount: strength,
  })[0];
  if (!fx) return;
  Quality.follow(scene, (lite) => (fx.parallelFilters.active = !lite));
}

export interface GradTextOpts {
  size: number;
  top: string;
  bottom: string;
  stroke?: string;
  strokeThickness?: number;
  shadow?: string;
  shadowY?: number;
  align?: 'left' | 'center' | 'right';
}

/** Chunky sticker text: vertical gradient fill, thick outline, hard drop shadow. */
export function gradText(scene: Phaser.Scene, x: number, y: number, text: string, o: GradTextOpts): Phaser.GameObjects.Text {
  const t = scene.add
    .text(x, y, text, {
      fontFamily: FONT,
      fontSize: `${o.size}px`,
      color: '#ffffff',
      align: o.align ?? 'center',
      stroke: o.stroke ?? '#1a0633',
      strokeThickness: o.strokeThickness ?? Math.max(4, Math.round(o.size / 7)),
    })
    .setOrigin(0.5);
  t.setShadow(0, o.shadowY ?? Math.max(3, Math.round(o.size / 12)), o.shadow ?? '#000000', 0, true, true);
  setGradient(t, o.top, o.bottom);
  return t;
}

/** Runs several text changes but draws the text once: each draw is slow on phones. */
export function batchText(t: Phaser.GameObjects.Text, change: () => void): void {
  t.updateText = () => t;
  change();
  // Uncovers the real method again.
  delete (t as { updateText?: unknown }).updateText;
  t.updateText();
}

/** Re-apply a vertical gradient (call again after setText changes the height). */
export function setGradient(t: Phaser.GameObjects.Text, top: string, bottom: string): void {
  const h = t.height || 1;
  const g = t.context.createLinearGradient(0, h * 0.2, 0, h * 0.8);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  t.setFill(g);
}

/** A soft additive light behind something. */
export function glow(scene: Phaser.Scene, x: number, y: number, color: number, size: number, alpha = 0.7): Phaser.GameObjects.Image {
  return scene.add
    .image(x, y, 'glow')
    .setTint(color)
    .setAlpha(alpha)
    .setDisplaySize(size, size)
    .setBlendMode(Phaser.BlendModes.ADD);
}

/** Gentle breathing pulse on a glow. */
export function pulse(scene: Phaser.Scene, target: Phaser.GameObjects.Image, by = 1.15, ms = 700): void {
  scene.tweens.add({ targets: target, scaleX: target.scaleX * by, scaleY: target.scaleY * by, alpha: target.alpha * 0.6, duration: ms, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
}

/**
 * A light band that sweeps across a w x h box every `every` ms.
 * Kept inside the box (fades at the ends), so no mask is needed.
 */
export function shine(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, w: number, h: number, every = 2400, delay = 0): Phaser.GameObjects.Image {
  const s = scene.add
    .image(-w / 2, 0, 'shine')
    .setDisplaySize(Math.min(56, w * 0.25), h * 0.82)
    .setAngle(14)
    .setAlpha(0)
    .setBlendMode(Phaser.BlendModes.ADD);
  parent.add(s);
  const from = -w / 2 + 26;
  const to = w / 2 - 26;
  scene.tweens.add({
    targets: s,
    x: { from, to },
    duration: 560,
    delay,
    repeat: -1,
    repeatDelay: every,
    ease: 'Sine.easeInOut',
    onUpdate: (tw) => s.setAlpha(Math.sin(tw.progress * Math.PI) * 0.8),
  });
  return s;
}

/**
 * Animated menu background: deep gradient, slowly spinning light rays,
 * drifting colored blobs and twinkling sparkles. Fills the whole window.
 */
export function backdrop(scene: Phaser.Scene, top: number, bottom: number, accent: number[] = [NEON.pink, NEON.cyan, NEON.purple]): void {
  const key = `bg_${top.toString(16)}_${bottom.toString(16)}`;
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, 4, 256);
    if (tex) {
      const ctx = tex.getContext();
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, hex(top));
      g.addColorStop(1, hex(bottom));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 256);
      tex.refresh();
    }
  }
  const bg = scene.add.image(0, 0, key).setDepth(-10);
  const twinkle = new Phaser.Geom.Rectangle();
  const view = fitView(scene, (v) => {
    bg.setPosition(v.cx, v.cy).setDisplaySize(v.width, v.height);
    twinkle.setTo(v.left, v.top, v.width, v.height);
  });

  const rays = scene.add
    .image(GAME_WIDTH / 2, 300, 'rays')
    .setScale(2.2)
    .setAlpha(0.09)
    .setTint(accent[0])
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(-9);
  scene.tweens.add({ targets: rays, angle: 360, duration: 40000, repeat: -1 });

  const extras: { setVisible(v: boolean): unknown }[] = [];
  accent.forEach((c, i) => {
    const b = glow(scene, Phaser.Math.Between(view.left + 60, view.right - 60), 200 + i * 260, c, 520, 0.22).setDepth(-9);
    scene.tweens.add({
      targets: b,
      x: { from: b.x, to: GAME_WIDTH - b.x },
      y: { from: b.y, to: b.y + 120 },
      duration: 7000 + i * 1800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    extras.push(b);
  });

  const sparkles = scene.add
    .particles(0, 0, 'sparkle', {
      emitZone: { type: 'random', source: twinkle, quantity: 1 } as Phaser.Types.GameObjects.Particles.EmitZoneData,
      scale: { start: 0, end: 0.6, ease: 'Sine.easeInOut' },
      alpha: { start: 1, end: 0 },
      lifespan: 1400,
      frequency: 160,
      tint: [0xffffff, ...accent],
      blendMode: 'ADD',
    })
    .setDepth(-8);
  extras.push(sparkles);
  Quality.follow(scene, (lite) => {
    extras.forEach((o) => o.setVisible(!lite));
    sparkles.emitting = !lite;
  });
}

function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}
