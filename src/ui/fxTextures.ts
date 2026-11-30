import Phaser from 'phaser';

/**
 * Glow, light and shine textures, drawn once on 2D canvases at boot. Canvas
 * gives us real radial/linear gradients and blurred shadows, so the glow is
 * baked into the texture and costs nothing extra per frame.
 */
export function makeFxTextures(scene: Phaser.Scene): void {
  const canvas = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    if (scene.textures.exists(key)) return;
    const tex = scene.textures.createCanvas(key, w, h);
    if (!tex) return;
    draw(tex.getContext());
    tex.refresh();
  };

  // Soft radial glow: tint it and draw it with ADD blend for a light halo.
  canvas('glow', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

  // Light rays fanning out from the middle (spins behind titles and KOs).
  canvas('rays', 512, 512, (ctx) => {
    const n = 16;
    ctx.translate(256, 256);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const g = ctx.createRadialGradient(0, 0, 20, 0, 0, 256);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 256, a - 0.09, a + 0.09);
      ctx.closePath();
      ctx.fill();
    }
  });

  // Four-point sparkle star.
  canvas('sparkle', 48, 48, (ctx) => {
    const g = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.quadraticCurveTo(27, 21, 48, 24);
    ctx.quadraticCurveTo(27, 27, 24, 48);
    ctx.quadraticCurveTo(21, 27, 0, 24);
    ctx.quadraticCurveTo(21, 21, 24, 0);
    ctx.fill();
  });

  // A bright slash streak for battle hits.
  canvas('slash', 96, 16, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 96, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(48, 8, 48, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Shine band that sweeps across buttons and gates.
  canvas('shine', 64, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 128);
  });

  // Gate panel: white glassy gradient with a bright rim and inner glow (tinted at runtime).
  canvas('gate', 200, 96, (ctx) => {
    ctx.shadowColor = 'rgba(255,255,255,0.9)';
    ctx.shadowBlur = 10;
    const g = ctx.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.5, 'rgba(225,225,225,0.8)');
    g.addColorStop(1, 'rgba(170,170,170,0.85)');
    ctx.fillStyle = g;
    roundRect(ctx, 6, 6, 188, 84, 20);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,1)';
    roundRect(ctx, 8, 8, 184, 80, 18);
    ctx.stroke();
    // Gloss on the top half.
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(ctx, 16, 13, 168, 28, 12);
    ctx.fill();
  });

  // Vertical neon tube for road edges.
  canvas('neon_edge', 32, 64, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 32, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 64);
  });

  // Soft ring for shockwaves (a glowing donut).
  canvas('glow_ring', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 34, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

  // Teardrop for dripping titles (lava, slime, melt water). Tip at the top.
  canvas('drip', 24, 36, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.bezierCurveTo(14, 10, 22, 16, 22, 25);
    ctx.arc(12, 25, 10, 0, Math.PI, false);
    ctx.bezierCurveTo(2, 16, 10, 10, 12, 0);
    ctx.fill();
    // Highlight so the drop reads as liquid.
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(8, 24, 2.5, 4, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  });

  // Icicle hanging from the bottom of icy titles. Base at the top.
  canvas('icicle', 16, 40, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 40);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0.55)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(16, 0);
    ctx.lineTo(9, 40);
    ctx.lineTo(7, 40);
    ctx.closePath();
    ctx.fill();
  });

  // Hollow bubble for the toxic title.
  canvas('bubble', 32, 32, (ctx) => {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(16, 16, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(11, 11, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** '#rrggbb' for a 0xrrggbb number. */
export function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** Mix a color toward white (t > 0) or black (t < 0). */
export function shade(color: number, t: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  const to = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  return Phaser.Display.Color.GetColor(
    Math.round(c.red + (to - c.red) * k),
    Math.round(c.green + (to - c.green) * k),
    Math.round(c.blue + (to - c.blue) * k),
  );
}
