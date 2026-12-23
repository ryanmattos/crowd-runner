import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { Quality } from '../ui/quality';
import { fitView } from '../ui/view';
import type { BiomeDef } from './biomes';

const DECOR_GAP = 150;
/** Road length drawn: enough for windows down to about 1:3. */
const TALL = 1700;
/** Decor columns per side: enough for windows up to about 21:9. */
const SIDE_COLUMNS = 9;

/**
 * Background, road and side decorations for a biome, plus its ambient
 * particles. Everything is pooled and wraps as the world scrolls.
 */
export class BiomeView {
  private stripes: Phaser.GameObjects.Rectangle[] = [];
  private decor: { img: Phaser.GameObjects.Image; base: number }[] = [];
  private span = Math.ceil((TALL + 200) / DECOR_GAP) * DECOR_GAP;

  constructor(
    private scene: Phaser.Scene,
    readonly biome: BiomeDef,
    left: number,
    right: number,
  ) {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const roadW = right - left;
    scene.cameras.main.setBackgroundColor(biome.bg);
    scene.add.rectangle(cx, cy, roadW, TALL, biome.road);
    // Road shading: darker toward the shoulders so the middle reads as lit.
    scene.add.image(cx, cy, 'glow').setTint(biome.edge).setAlpha(0.12).setDisplaySize(roadW * 1.3, GAME_HEIGHT * 1.2).setBlendMode(Phaser.BlendModes.ADD);
    // Neon tubes along both road edges, breathing slowly.
    for (const x of [left, right]) {
      const tube = scene.add.image(x, cy, 'neon_edge').setTint(biome.edge).setDisplaySize(34, TALL).setBlendMode(Phaser.BlendModes.ADD).setDepth(2);
      scene.tweens.add({ targets: tube, alpha: 0.55, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      scene.add.rectangle(x, cy, 4, TALL, 0xffffff, 0.85).setDepth(2);
    }
    for (let y = 0; y < TALL + 120; y += 120) {
      this.stripes.push(scene.add.rectangle(cx, y, 8, 60, biome.stripe, 0.22).setData('base', y));
    }

    // Decorations on both shoulders, staggered so the sides don't mirror.
    // Wide windows show more columns, bigger and dimmer away from the road.
    const key = `deco_${biome.id}`;
    const columns: { imgs: Phaser.GameObjects.Image[]; edge: number }[] = [];
    for (let c = 0; c < SIDE_COLUMNS; c++) {
      const out = 22 + c * 105;
      const imgs: Phaser.GameObjects.Image[] = [];
      for (let y = 0; y < this.span; y += DECOR_GAP) {
        const grow = c * 0.22 + (((y / DECOR_GAP + c) % 3) * 0.12);
        const l = scene.add.image(left - out, 0, key).setScale(0.8 + grow);
        const r = scene.add.image(right + out, 0, key).setFlipX(true).setScale(0.9 + grow);
        for (const img of [l, r]) imgs.push(img.setOrigin(0.5, 1).setDepth(1).setAlpha(c === 0 ? 1 : Math.max(0.12, 0.5 - c * 0.06)));
        const shift = (c * 67) % DECOR_GAP;
        this.decor.push({ img: l, base: y + shift }, { img: r, base: y + shift + DECOR_GAP / 2 });
      }
      columns.push({ imgs, edge: right + out - 80 });
    }

    const zone = new Phaser.Geom.Rectangle();
    fitView(scene, (v) => {
      for (const c of columns) for (const img of c.imgs) img.setVisible(c.edge < v.right);
      zone.setTo(v.left, v.top, v.width, v.height);
    });
    this.ambient(zone);
  }

  update(distance: number): void {
    const top = (GAME_HEIGHT - TALL) / 2;
    for (const s of this.stripes) {
      s.y = top + (((s.getData('base') as number) + distance) % (TALL + 120));
    }
    for (const d of this.decor) {
      d.img.y = top + ((d.base + distance) % this.span) - 60;
    }
  }

  /** `view` tracks the window, so particles always span all of it. */
  private ambient(view: Phaser.Geom.Rectangle): void {
    // A band of the window, from `y` down, both as fractions of its height.
    const zone = (y: number, h: number) =>
      ({
        type: 'random',
        source: {
          getRandomPoint: (p: Phaser.Types.Math.Vector2Like) => {
            p.x = view.x + Math.random() * view.width;
            p.y = view.y + (y + Math.random() * h) * view.height;
          },
        },
        quantity: 1,
      }) as Phaser.Types.GameObjects.Particles.EmitZoneData;
    const add = (cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, z: Phaser.Types.GameObjects.Particles.EmitZoneData) => {
      const p = this.scene.add.particles(0, 0, 'dot', { ...cfg, emitZone: z }).setDepth(12);
      Quality.follow(this.scene, (lite) => p.setFrequency((cfg.frequency as number) * (lite ? 3 : 1)));
    };
    switch (this.biome.id) {
      case 'neon': // drifting neon motes
        add({ speedY: { min: 80, max: 200 }, scale: { start: 0.4, end: 0 }, alpha: 0.6, lifespan: 2400, frequency: 140, tint: [0xff5cf0, 0x5cf3ff], blendMode: 'ADD' }, zone(-0.02, 0.01));
        break;
      case 'lava': // embers rising
        add({ speedY: { min: -140, max: -60 }, speedX: { min: -20, max: 20 }, scale: { start: 0.5, end: 0 }, lifespan: 2200, frequency: 70, tint: [0xff7a1a, 0xffd23f], blendMode: 'ADD' }, zone(1, 0.01));
        break;
      case 'ice': // snow
        add({ speedY: { min: 120, max: 240 }, speedX: { min: -40, max: 10 }, scale: { min: 0.2, max: 0.55 }, alpha: 0.8, lifespan: 4500, frequency: 50, tint: 0xffffff }, zone(-0.02, 0.01));
        break;
      case 'toxic': // spores floating up
        add({ speedY: { min: -60, max: -20 }, speedX: { min: -25, max: 25 }, scale: { start: 0.6, end: 0.1 }, alpha: { start: 0.7, end: 0 }, lifespan: 3500, frequency: 110, tint: [0x7dff3a, 0xc2ff6a], blendMode: 'ADD' }, zone(0.3, 0.7));
        break;
      case 'space': // star streaks, the world flying past
        add({ speedY: { min: 500, max: 900 }, scaleX: 0.15, scaleY: { min: 1.2, max: 2.2 }, alpha: 0.7, lifespan: 1500, frequency: 45, tint: [0xffffff, 0x9f9cff, 0x5ce1ff] }, zone(-0.02, 0.01));
        break;
    }
  }
}
