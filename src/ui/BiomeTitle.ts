import Phaser from 'phaser';
import type { BiomeDef, BiomeId } from '../run/biomes';
import { FONT } from './Fx';

/**
 * Level title dressed in its biome: molten text dripping lava, frozen text
 * with icicles, bubbling slime, a flickering neon sign, a starry space logo.
 * Everything lives in one container, so moving, scaling, fading or destroying
 * the container takes the effects with it.
 */

interface Style {
  /** Gradient stops for the fill, top to bottom. */
  fill: string[];
  stroke: string;
  /** Soft colored glow around the letters. */
  glow: string;
  /** Tint of the halo image behind the title. */
  halo: number;
}

const STYLES: Record<BiomeId, Style> = {
  neon: { fill: ['#ffffff', '#ffd6fb', '#ff5cf0'], stroke: '#5a0a5a', glow: '#ff3ad6', halo: 0xff3ad6 },
  lava: { fill: ['#fff3a0', '#ffb02e', '#ff4a0a', '#b81a00'], stroke: '#3a0800', glow: '#ff6a00', halo: 0xff5a14 },
  ice: { fill: ['#ffffff', '#d8fbff', '#7fdcff', '#3b8fd9'], stroke: '#0b2a4a', glow: '#9ff3ff', halo: 0x7fe8ff },
  toxic: { fill: ['#f2ffb0', '#a6ff3a', '#3fc21a', '#1d6b12'], stroke: '#0a2a06', glow: '#7dff3a', halo: 0x6dff2a },
  space: { fill: ['#ffffff', '#d4c8ff', '#8f7bff', '#4a2fd9'], stroke: '#120a33', glow: '#a58cff', halo: 0x7a5cff },
};

export function biomeTitle(scene: Phaser.Scene, x: number, y: number, biome: BiomeDef, size = 46): Phaser.GameObjects.Container {
  const st = STYLES[biome.id];
  const root = scene.add.container(x, y);
  const k = size / 46;

  const halo = scene.add.image(0, 0, 'glow').setTint(st.halo).setAlpha(0.45).setBlendMode(Phaser.BlendModes.ADD);
  root.add(halo);

  const text = scene.add
    .text(0, 0, biome.name, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color: '#ffffff',
      stroke: st.stroke,
      strokeThickness: Math.max(4, Math.round(size / 6)),
    })
    .setOrigin(0.5);
  // Room on the canvas for the blurred glow, or it gets clipped into a box.
  text.setPadding(Math.round(24 * k));
  text.setShadow(0, 0, st.glow, Math.round(18 * k), true, false);
  // Gradient coordinates are relative to the text, inside the padding.
  const pad = Math.round(24 * k);
  const inner = text.height - pad * 2;
  const g = text.context.createLinearGradient(0, inner * 0.18, 0, inner * 0.82);
  st.fill.forEach((c, i) => g.addColorStop(i / (st.fill.length - 1), c));
  text.setFill(g);
  halo.setDisplaySize((text.width - 48 * k) * 1.35, size * 2.4);
  root.add(text);

  // Letters' real footprint (the canvas has padding for stroke and shadow).
  const w = text.width - 72 * k;
  const bottom = size * 0.36;
  const top = -size * 0.38;
  const rnd = Phaser.Math.FloatBetween;

  const timers: Phaser.Time.TimerEvent[] = [];
  const every = (ms: number, fn: () => void) => timers.push(scene.time.addEvent({ delay: ms, loop: true, callback: fn }));
  const add = <T extends Phaser.GameObjects.GameObject>(o: T, front = true): T => {
    if (front) root.add(o);
    else root.addAt(o, 1);
    return o;
  };

  /** A drop swells under the letters, stretches, lets go and falls. */
  const drip = (tint: number, fall: number, slow: number) => {
    const d = add(scene.add.image(rnd(-w / 2, w / 2), bottom, 'drip').setTint(tint).setOrigin(0.5, 0).setScale(0.2 * k, 0.05 * k), false);
    scene.tweens.chain({
      targets: d,
      tweens: [
        { scaleX: 0.42 * k, scaleY: 0.5 * k, duration: 380 * slow, ease: 'Sine.easeOut' },
        { scaleY: 0.75 * k, y: bottom + 6 * k, duration: 220 * slow, ease: 'Sine.easeIn' },
        { y: bottom + fall * k, scaleY: 0.55 * k, alpha: 0, duration: 520 * slow, ease: 'Quad.easeIn' },
      ],
      onComplete: () => d.destroy(),
    });
  };

  switch (biome.id) {
    case 'lava': {
      // Molten drips plus embers floating up, and a slow heat pulse.
      for (let i = 0; i < Math.round(w / (40 * k)); i++) {
        // Blobs of lava sagging off the letters, stretching and shrinking.
        const blob = add(scene.add.image(rnd(-w / 2, w / 2), bottom - 6 * k, 'drip').setTint(0xff5a0a).setOrigin(0.5, 0).setScale(0.45 * k, rnd(0.3, 0.6) * k), false);
        scene.tweens.add({ targets: blob, scaleY: rnd(0.7, 1) * k, duration: rnd(500, 900), yoyo: true, repeat: -1, delay: rnd(0, 500), ease: 'Sine.easeInOut' });
      }
      every(110, () => drip(Phaser.Utils.Array.GetRandom([0xff4a0a, 0xff7a1a, 0xffb02e]), 70, 1));
      every(90, () => {
        const e = add(scene.add.image(rnd(-w / 2, w / 2), rnd(top, bottom), 'dot').setTint(0xffb02e).setScale(rnd(0.25, 0.5) * k).setBlendMode(Phaser.BlendModes.ADD));
        scene.tweens.add({ targets: e, y: e.y - rnd(40, 80) * k, x: e.x + rnd(-14, 14), alpha: 0, duration: rnd(600, 1000), onComplete: () => e.destroy() });
      });
      scene.tweens.add({ targets: halo, alpha: 0.75, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      break;
    }
    case 'ice': {
      // Icicles hang off the letters; a cold sparkle glints across them.
      const n = Math.round(w / (22 * k));
      for (let i = 0; i < n; i++) {
        const ix = -w / 2 + (i + 0.5) * (w / n) + rnd(-5, 5) * k;
        const ic = add(scene.add.image(ix, bottom - 4 * k, 'icicle').setTint(0xcff8ff).setOrigin(0.5, 0).setScale(rnd(0.45, 0.8) * k, rnd(0.35, 0.9) * k), false);
        if (Math.random() < 0.4) {
          every(rnd(900, 1600), () => {
            const d = add(scene.add.image(ic.x, ic.y + ic.displayHeight, 'drip').setTint(0xbff6ff).setScale(0.22 * k).setOrigin(0.5, 0));
            scene.tweens.add({ targets: d, y: d.y + 50 * k, alpha: 0, duration: 520, ease: 'Quad.easeIn', onComplete: () => d.destroy() });
          });
        }
      }
      every(140, () => {
        const s = add(scene.add.image(rnd(-w / 2, w / 2), rnd(top, bottom), 'sparkle').setTint(0xffffff).setScale(0).setBlendMode(Phaser.BlendModes.ADD));
        scene.tweens.add({ targets: s, scale: rnd(0.25, 0.45) * k, angle: 90, duration: 260, yoyo: true, onComplete: () => s.destroy() });
      });
      break;
    }
    case 'toxic': {
      // Thick green slime drips slower; bubbles rise and pop.
      every(150, () => drip(Phaser.Utils.Array.GetRandom([0x7dff3a, 0x3fc21a, 0xa6ff3a]), 55, 1.6));
      every(120, () => {
        const b = add(scene.add.image(rnd(-w / 2, w / 2), rnd(0, bottom), 'bubble').setTint(0xb6ff5a).setScale(rnd(0.2, 0.45) * k).setAlpha(0.85));
        scene.tweens.add({
          targets: b,
          y: b.y - rnd(40, 70) * k,
          x: b.x + rnd(-10, 10),
          duration: rnd(700, 1100),
          ease: 'Sine.easeOut',
          onComplete: () => scene.tweens.add({ targets: b, scale: b.scale * 1.6, alpha: 0, duration: 120, onComplete: () => b.destroy() }),
        });
      });
      // Gooey wobble.
      scene.tweens.add({ targets: text, scaleY: 1.06, scaleX: 0.97, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      break;
    }
    case 'space': {
      // Stars twinkle around the title, a ring of light orbits it.
      for (let i = 0; i < 16; i++) {
        const s = add(scene.add.image(rnd(-w * 0.65, w * 0.65), rnd(-size * 0.9, size * 0.9), 'sparkle').setTint(Phaser.Utils.Array.GetRandom([0xffffff, 0xb8a6ff, 0x5ce1ff])).setScale(rnd(0.12, 0.28) * k).setBlendMode(Phaser.BlendModes.ADD), false);
        scene.tweens.add({ targets: s, alpha: 0.1, duration: rnd(400, 900), yoyo: true, repeat: -1, delay: rnd(0, 600), ease: 'Sine.easeInOut' });
      }
      const ring = add(scene.add.image(0, 0, 'glow_ring').setTint(0x8f7bff).setAlpha(0.55).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(w * 1.15, size * 0.7), false);
      scene.tweens.add({ targets: ring, alpha: 0.2, scaleX: ring.scaleX * 1.08, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const comet = add(scene.add.image(-w / 2, 0, 'glow').setTint(0x5ce1ff).setDisplaySize(26 * k, 26 * k).setBlendMode(Phaser.BlendModes.ADD));
      let t = 0;
      every(16, () => {
        t += 0.045;
        comet.setPosition(Math.cos(t) * w * 0.58, Math.sin(t) * size * 0.5);
        comet.setAlpha(Math.sin(t) > 0 ? 1 : 0.35);
      });
      break;
    }
    case 'neon':
    default: {
      // Neon sign: a cyan ghost twitches behind it and the tube flickers.
      const ghost = add(
        scene.add
          .text(0, 0, biome.name, { fontFamily: FONT, fontSize: `${size}px`, color: '#5ce1ff', stroke: '#003a4a', strokeThickness: Math.max(4, Math.round(size / 6)) })
          .setOrigin(0.5)
          .setAlpha(0.55)
          .setBlendMode(Phaser.BlendModes.ADD),
        false,
      );
      every(70, () => {
        const glitch = Math.random() < 0.12;
        ghost.setPosition(glitch ? rnd(-6, 6) * k : -3 * k, glitch ? rnd(-3, 3) * k : 2 * k);
        const off = Math.random() < 0.05;
        text.setAlpha(off ? 0.45 : 1);
        halo.setAlpha(off ? 0.15 : 0.5 + Math.random() * 0.1);
      });
      break;
    }
  }

  root.setSize(text.width, text.height);
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    timers.forEach((tm) => tm.remove());
    scene.tweens.killTweensOf(root.list);
  });
  return root;
}
