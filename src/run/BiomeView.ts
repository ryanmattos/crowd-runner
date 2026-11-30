import Phaser from 'phaser';
import type { BiomeDef } from './biomes';

const DECOR_GAP = 150;

/**
 * Background, road and side decorations for a biome, plus its ambient
 * particles. Everything is pooled and wraps as the world scrolls.
 */
export class BiomeView {
  private stripes: Phaser.GameObjects.Rectangle[] = [];
  private decor: { img: Phaser.GameObjects.Image; base: number }[] = [];
  private span: number;

  constructor(
    private scene: Phaser.Scene,
    readonly biome: BiomeDef,
    left: number,
    right: number,
    private height: number,
  ) {
    const width = scene.scale.width;
    const roadW = right - left;
    scene.cameras.main.setBackgroundColor(biome.bg);
    scene.add.rectangle(width / 2, height / 2, roadW, height, biome.road);
    // Road shading: darker toward the shoulders so the middle reads as lit.
    scene.add.image(width / 2, height / 2, 'glow').setTint(biome.edge).setAlpha(0.12).setDisplaySize(roadW * 1.3, height * 1.2).setBlendMode(Phaser.BlendModes.ADD);
    // Neon tubes along both road edges, breathing slowly.
    for (const x of [left, right]) {
      const tube = scene.add.image(x, height / 2, 'neon_edge').setTint(biome.edge).setDisplaySize(34, height).setBlendMode(Phaser.BlendModes.ADD).setDepth(2);
      scene.tweens.add({ targets: tube, alpha: 0.55, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      scene.add.rectangle(x, height / 2, 4, height, 0xffffff, 0.85).setDepth(2);
    }
    for (let y = 0; y < height + 120; y += 120) {
      this.stripes.push(scene.add.rectangle(width / 2, y, 8, 60, biome.stripe, 0.22).setData('base', y));
    }

    // Decorations on both shoulders, staggered so the sides don't mirror.
    this.span = Math.ceil((height + 200) / DECOR_GAP) * DECOR_GAP;
    const key = `deco_${biome.id}`;
    for (let y = 0; y < this.span; y += DECOR_GAP) {
      const l = scene.add.image(left - 22, 0, key).setOrigin(0.5, 1).setDepth(1).setScale(0.8 + ((y / DECOR_GAP) % 3) * 0.12);
      const r = scene.add.image(right + 22, 0, key).setOrigin(0.5, 1).setDepth(1).setFlipX(true).setScale(0.9);
      this.decor.push({ img: l, base: y }, { img: r, base: y + DECOR_GAP / 2 });
    }

    this.ambient(width);
  }

  update(distance: number): void {
    for (const s of this.stripes) {
      s.y = ((s.getData('base') as number) + distance) % (this.height + 120);
    }
    for (const d of this.decor) {
      d.img.y = ((d.base + distance) % this.span) - 60;
    }
  }

  private ambient(width: number): void {
    const zone = (y: number, h: number) =>
      ({ type: 'random', source: new Phaser.Geom.Rectangle(0, y, width, h), quantity: 1 }) as Phaser.Types.GameObjects.Particles.EmitZoneData;
    const add = (cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, z: Phaser.Types.GameObjects.Particles.EmitZoneData) =>
      this.scene.add.particles(0, 0, 'dot', { ...cfg, emitZone: z }).setDepth(12);
    const h = this.height;
    switch (this.biome.id) {
      case 'neon': // drifting neon motes
        add({ speedY: { min: 80, max: 200 }, scale: { start: 0.4, end: 0 }, alpha: 0.6, lifespan: 2400, frequency: 140, tint: [0xff5cf0, 0x5cf3ff], blendMode: 'ADD' }, zone(-20, 10));
        break;
      case 'lava': // embers rising
        add({ speedY: { min: -140, max: -60 }, speedX: { min: -20, max: 20 }, scale: { start: 0.5, end: 0 }, lifespan: 2200, frequency: 70, tint: [0xff7a1a, 0xffd23f], blendMode: 'ADD' }, zone(h, 10));
        break;
      case 'ice': // snow
        add({ speedY: { min: 120, max: 240 }, speedX: { min: -40, max: 10 }, scale: { min: 0.2, max: 0.55 }, alpha: 0.8, lifespan: 4500, frequency: 50, tint: 0xffffff }, zone(-20, 10));
        break;
      case 'toxic': // spores floating up
        add({ speedY: { min: -60, max: -20 }, speedX: { min: -25, max: 25 }, scale: { start: 0.6, end: 0.1 }, alpha: { start: 0.7, end: 0 }, lifespan: 3500, frequency: 110, tint: [0x7dff3a, 0xc2ff6a], blendMode: 'ADD' }, zone(h * 0.3, h * 0.7));
        break;
      case 'space': // star streaks, the world flying past
        add({ speedY: { min: 500, max: 900 }, scaleX: 0.15, scaleY: { min: 1.2, max: 2.2 }, alpha: 0.7, lifespan: 1500, frequency: 45, tint: [0xffffff, 0x9f9cff, 0x5ce1ff] }, zone(-20, 10));
        break;
    }
  }
}
