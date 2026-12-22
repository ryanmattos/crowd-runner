import Phaser from 'phaser';
import type { BiomeId } from '../run/biomes';
import type { EnemyType } from '../run/levelGen';
import { SKINS } from '../meta/economy';
import { shade } from './fxTextures';

/**
 * Every character in the game: glossy "jelly people" for the crowd, the four
 * enemy types and one boss per biome. Drawn once on canvases at boot, in full
 * color (so sprites are not tinted) and larger than shown (so they stay sharp
 * on dense screens and in the shop).
 *
 * The crowd is seen from behind while it runs and from the front in menus.
 * Figures below are laid out in a FRAME_W x FRAME_H box (bosses in BOSS_W x BOSS_H).
 */
const FRAME_W = 44;
const FRAME_H = 52;
/** Room around a figure for its outline, antenna, hair or shoulders. */
const PAD_X = 2;
const PAD_Y = 5;
const RUN_RES = 1.5;
const SHOW_RES = 4;
const BOSS_W = 170;
const BOSS_H = 176;
const BOSS_PAD = 4;
const BOSS_RES = 2;

/** Sprite scales that show each texture at its intended size. */
export const RUN_ART = 0.8 / RUN_RES;
export const SHOW_ART = 0.8 / SHOW_RES;
export const BOSS_ART = 1.45 / BOSS_RES;

/** Poses in a run cycle: left stride, passing, right stride, passing. */
const STRIDE = [1, 0, -1, 0];
export const RUN_FRAMES = STRIDE.length;

export const heroBack = (skinId: string) => `hero_${skinId}`;
export const heroFront = (skinId: string) => `hero_${skinId}_front`;
export const enemyKey = (type: EnemyType) => `foe_${type}`;
export const bossKey = (biome: BiomeId) => `boss_${biome}`;

type Ctx = CanvasRenderingContext2D;
type Fill = string | CanvasGradient;
type Part = [fill: Fill, path: (c: Ctx) => void];

const css = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
const lighter = (n: number, by: number) => css(shade(n, by));
const darker = (n: number, by: number) => css(shade(n, -by));

const disc = (x: number, y: number, rx: number, ry = rx, rot = 0) => (c: Ctx) => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
const box = (x: number, y: number, w: number, h: number, r: number) => (c: Ctx) => c.roundRect(x, y, w, h, r);
const poly = (...p: number[]) => (c: Ctx) => {
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
};

/** Fills shapes with no outline: faces, stripes, highlights. */
function paint(c: Ctx, fill: Fill, ...paths: ((c: Ctx) => void)[]): void {
  c.fillStyle = fill;
  for (const path of paths) {
    c.beginPath();
    path(c);
    c.fill();
  }
}

function stroke(c: Ctx, color: string, width: number, path: (c: Ctx) => void): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  path(c);
  c.stroke();
}

/** Draws overlapping parts with one clean outline around the whole figure. */
function figure(c: Ctx, outline: string, parts: Part[], width = 3.4): void {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (const [, path] of parts) stroke(c, outline, width, path);
  for (const [fill, path] of parts) {
    paint(c, fill, path);
    c.globalAlpha *= 0.35;
    stroke(c, outline, 0.9, path);
    c.globalAlpha /= 0.35;
  }
}

/** Top-lit body shading: light at the top, color in the middle, dark below. */
function lit(c: Ctx, color: number, y0: number, y1: number): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, lighter(color, 0.38));
  g.addColorStop(0.45, css(color));
  g.addColorStop(1, darker(color, 0.32));
  return g;
}

/** Wet highlight that makes the heads look like jelly. */
function gloss(c: Ctx, x: number, y: number, s: number): void {
  paint(c, 'rgba(255,255,255,0.75)', disc(x, y, 2.8 * s, 1.7 * s, -0.5));
  paint(c, 'rgba(255,255,255,0.45)', disc(x + 4 * s, y - 1.2 * s, 1 * s));
}

function eyes(c: Ctx, x: number, y: number, gap: number, rx: number, ry: number): void {
  paint(c, '#ffffff', disc(x - gap, y, rx, ry), disc(x + gap, y, rx, ry));
  paint(c, '#1a0b2e', disc(x - gap + 0.4, y + 0.5, rx * 0.6, ry * 0.62), disc(x + gap + 0.4, y + 0.5, rx * 0.6, ry * 0.62));
  paint(c, '#ffffff', disc(x - gap + 1, y - 0.7, rx * 0.24), disc(x + gap + 1, y - 0.7, rx * 0.24));
}

/** Slanted angry eyes, glowing on a dark socket. */
function glare(c: Ctx, x: number, y: number, gap: number, s: number, color: string): void {
  for (const d of [-1, 1]) {
    paint(c, '#1c0614', poly(x + d * (gap - 3 * s), y + 0.6 * s, x + d * (gap + 3.4 * s), y - 3 * s, x + d * (gap + 3 * s), y + 2.6 * s, x + d * (gap - 1.6 * s), y + 2.8 * s));
    paint(c, color, disc(x + d * gap, y + 0.6 * s, 1.5 * s, 1.3 * s));
  }
}

// ------------------------------------------------------------------ the crowd

interface HeroLook {
  /** Shirt color; the head and arms use the skin's color. */
  shirt: number;
  accent: number;
  shoes: number;
}

const HEROES: Record<string, HeroLook> = {
  classic: { shirt: 0x2a6bff, accent: 0xff3df2, shoes: 0xffffff },
  lime: { shirt: 0x7a35e8, accent: 0xffe14d, shoes: 0xffffff },
  bubblegum: { shirt: 0xffffff, accent: 0x8b3dff, shoes: 0x8b3dff },
  sunset: { shirt: 0xd6246e, accent: 0x6a2bd9, shoes: 0xffe14d },
  ninja: { shirt: 0x343a5c, accent: 0xff3355, shoes: 0x1d2036 },
  robot: { shirt: 0x7f8ea8, accent: 0x5ce1ff, shoes: 0x4a5570 },
  zombie: { shirt: 0x6d4a8f, accent: 0xff6a8a, shoes: 0x4a3a2c },
  ghost: { shirt: 0xf2f2ff, accent: 0x9f8cff, shoes: 0xffffff },
  clover: { shirt: 0x0f8f5a, accent: 0xffd23f, shoes: 0x5a3a1c },
  gold: { shirt: 0xffb300, accent: 0xffffff, shoes: 0xfff3b0 },
  king: { shirt: 0xb3143f, accent: 0xffd23f, shoes: 0x5a1230 },
};

const CX = FRAME_W / 2;

function hero(c: Ctx, id: string, color: number, s: number, front: boolean): void {
  if (id === 'ghost') return ghost(c, s, front);
  const look = HEROES[id] ?? HEROES.classic;
  const ink = darker(shade(color, -0.45), 0.45);
  const lift = s === 0 ? -1.6 : 0;
  const headY = 17 + lift;
  const bodyY = 25 + lift;
  const head = lit(c, color, headY - 11, headY + 11);
  const shirt = lit(c, look.shirt, bodyY - 1, bodyY + 15);
  const sway = s * 2;

  // Legs and arms swing in opposite pairs; a raised foot is drawn shorter.
  const foot = (x: number, up: number): Part[] => [
    [darker(look.shirt, 0.35), box(x - 3, bodyY + 11, 6, 9 - up, 3)],
    [css(look.shoes), disc(x, bodyY + 19.5 - up, 4, 3)],
  ];
  const hand = (side: number, up: number): Part[] => {
    // The zombie holds both arms out.
    const y = id === 'zombie' ? bodyY + 1 : bodyY + 9 - up * 1.4;
    const x = CX + side * (id === 'zombie' ? 10.5 : 11);
    return [
      [shirt, (k) => k.ellipse((x + CX + side * 7) / 2, (y + bodyY + 4) / 2, 3.1, 5.4, side * -0.5, 0, Math.PI * 2)],
      [head, disc(x, y, 3.1)],
    ];
  };
  const parts: Part[] = [...foot(CX - 4.4, s > 0 ? 5 : 0), ...foot(CX + 4.4, s < 0 ? 5 : 0), ...hand(-1, -s * 3), ...hand(1, s * 3)];

  // Things behind the head and body.
  if (id === 'bubblegum') parts.push([head, disc(CX - 9, headY - 8, 4.6)], [head, disc(CX + 9, headY - 8, 4.6)]);
  if (id === 'robot') parts.push([css(0x4a5570), box(CX - 0.9, headY - 16, 1.8, 7, 0.9)], [css(look.accent), disc(CX, headY - 16, 2.4)]);
  if (id === 'clover') {
    parts.push([css(0x0b6b3f), box(CX - 0.8, headY - 14, 1.6, 6, 0.8)]);
    for (const [dx, dy] of [[-3, -16], [3, -16], [-3, -11.4], [3, -11.4]]) parts.push([css(0x39ff9c), disc(CX + dx, headY + dy + 1, 3, 2.8)]);
  }
  if (id === 'sunset') for (let k = 0; k < 4; k++) parts.push([css(look.accent), poly(CX - 6 + k * 3, headY - 8, CX - 4 + k * 3 + sway * 0.6, headY - 17 + Math.abs(k - 1.5), CX - 0.5 + k * 3, headY - 8)]);
  if (id === 'king' && front) parts.push([css(0x8f0f35), poly(CX - 9, bodyY, CX + 9, bodyY, CX + 14, bodyY + 18, CX - 14, bodyY + 18)]);

  parts.push([shirt, box(CX - 8, bodyY - 1, 16, 16, 6)]);
  if (id === 'robot') parts.push([lit(c, color, headY - 10, headY + 10), box(CX - 10.5, headY - 9.5, 21, 18.5, 4.5)]);
  else parts.push([head, disc(CX, headY, 10.6, 10)]);
  figure(c, ink, parts);

  if (front) heroFace(c, id, color, look, headY, bodyY);
  else heroBackDetails(c, id, look, headY, bodyY, sway, ink);

  if (id === 'king') {
    const y = headY - 7;
    figure(c, css(0x7a4a00), [[lit(c, look.accent, y - 9, y + 3), poly(CX - 8, y + 2, CX - 9, y - 7, CX - 4, y - 2.5, CX, y - 9.5, CX + 4, y - 2.5, CX + 9, y - 7, CX + 8, y + 2)]], 2.4);
    paint(c, '#ff3d6e', disc(CX, y - 0.6, 1.5));
    paint(c, '#3ef2ff', disc(CX - 5, y - 0.2, 1.1), disc(CX + 5, y - 0.2, 1.1));
  }
  if (id !== 'ninja' && id !== 'robot') gloss(c, CX - 4, headY - (id === 'king' ? 1.5 : 5), id === 'king' ? 0.8 : 1);
}

function heroFace(c: Ctx, id: string, color: number, look: HeroLook, headY: number, bodyY: number): void {
  const accent = css(look.accent);
  if (id === 'ninja') {
    paint(c, css(0xffd9b8), box(CX - 8.4, headY - 2.6, 16.8, 6, 3));
    eyes(c, CX, headY + 0.4, 3.9, 2, 2.2);
    paint(c, accent, box(CX - 10.4, headY - 6.4, 20.8, 3.4, 1.4));
  } else if (id === 'robot') {
    paint(c, '#0d1730', box(CX - 8, headY - 5.5, 16, 9, 3));
    paint(c, accent, box(CX - 5.6, headY - 3.2, 3.4, 4.2, 1.2), box(CX + 2.2, headY - 3.2, 3.4, 4.2, 1.2));
    stroke(c, accent, 1.1, (k) => { k.moveTo(CX - 3, headY + 6); k.lineTo(CX + 3, headY + 6); });
    paint(c, accent, disc(CX, bodyY + 7, 2.6));
  } else if (id === 'zombie') {
    paint(c, '#fff6b0', disc(CX - 4, headY, 3.4), disc(CX + 4.2, headY + 0.4, 2.5));
    paint(c, '#1a0b2e', disc(CX - 3.6, headY + 0.4, 1.2), disc(CX + 4.4, headY + 0.6, 1));
    stroke(c, '#23401a', 1.2, (k) => { k.moveTo(CX - 4, headY + 6); k.lineTo(CX + 4.5, headY + 5.4); });
    paint(c, '#ffffff', box(CX - 1.5, headY + 4.6, 2, 2, 0.4));
    stroke(c, '#c2ff9a', 0.9, (k) => { k.moveTo(CX + 2, headY - 7); k.lineTo(CX + 7, headY - 4.4); k.moveTo(CX + 3.4, headY - 7.4); k.lineTo(CX + 3, headY - 5); k.moveTo(CX + 6, headY - 6.4); k.lineTo(CX + 5.4, headY - 3.8); });
  } else {
    if (id === 'classic') paint(c, accent, box(CX - 10, headY - 6.6, 20, 3.4, 1.4));
    if (id === 'lime') paint(c, accent, (k) => { k.arc(CX, headY - 3, 10.2, Math.PI, 0); k.closePath(); }, box(CX - 12, headY - 4.4, 24, 2.8, 1.4));
    eyes(c, CX, headY + 0.8, 4, 2.5, 3.1);
    if (id === 'sunset') {
      paint(c, '#1a0b2e', box(CX - 9, headY - 2.4, 8.2, 5.8, 2.2), box(CX + 0.8, headY - 2.4, 8.2, 5.8, 2.2), box(CX - 2, headY - 1.8, 4, 1.4, 0.4));
      paint(c, '#ff5cf0', box(CX - 7.6, headY - 1.4, 3, 1.5, 0.7), box(CX + 2.2, headY - 1.4, 3, 1.5, 0.7));
    }
    paint(c, 'rgba(255,60,120,0.45)', disc(CX - 7.4, headY + 4, 1.7, 1.1), disc(CX + 7.4, headY + 4, 1.7, 1.1));
    paint(c, darker(color, 0.75), (k) => { k.arc(CX, headY + 4.6, 2.8, 0.05, Math.PI - 0.05); k.closePath(); });
  }
  if (id === 'classic' || id === 'lime') paint(c, accent, poly(CX + 1.6, bodyY + 2.4, CX - 3, bodyY + 8, CX - 0.2, bodyY + 8, CX - 1.6, bodyY + 12.4, CX + 3.2, bodyY + 6.4, CX + 0.4, bodyY + 6.4));
  if (id === 'gold') star(c, CX, bodyY + 7, 4.2, '#ffffff');
  if (id === 'clover' || id === 'king') paint(c, accent, box(CX - 8, bodyY + 9, 16, 2.6, 0.6));
  if (id === 'bubblegum') paint(c, accent, box(CX - 8, bodyY + 4, 16, 2.4, 0.4), box(CX - 8, bodyY + 8.4, 16, 2.4, 0.4));
  if (id === 'sunset') paint(c, '#ffe14d', disc(CX, bodyY + 7, 3.4));
}

function heroBackDetails(c: Ctx, id: string, look: HeroLook, headY: number, bodyY: number, sway: number, ink: string): void {
  const accent = css(look.accent);
  if (id === 'classic' || id === 'ninja') {
    // Headband with loose ends that whip side to side.
    paint(c, accent, box(CX - 10.4, headY - 3.4, 20.8, 4, 1.4));
    figure(c, ink, [
      [accent, poly(CX - 1, headY - 1, CX - 7 + sway, headY + 9, CX - 3 + sway, headY + 10)],
      [accent, poly(CX + 1, headY - 1, CX + 3 + sway, headY + 11, CX + 7 + sway, headY + 9)],
      [accent, disc(CX, headY - 1.4, 2.4)],
    ], 1.6);
  }
  if (id === 'ninja') figure(c, '#0d1020', [['#c9d4ea', poly(CX - 9, bodyY + 14, CX - 7, bodyY + 15.6, CX + 8, bodyY + 1.6, CX + 6.6, bodyY)], [accent, poly(CX + 6, bodyY + 0.6, CX + 8.6, bodyY + 3, CX + 12, bodyY - 1, CX + 9.6, bodyY - 3)]], 1.6);
  if (id === 'lime') {
    paint(c, accent, (k) => { k.arc(CX, headY - 1, 10.4, Math.PI, 0); k.closePath(); }, box(CX - 7, headY - 2.4, 14, 5.4, 2.6));
    paint(c, darker(look.accent, 0.3), box(CX - 7, headY - 1.4, 14, 1.2, 0.5));
  }
  if (id === 'bubblegum') paint(c, accent, box(CX - 8, bodyY + 4, 16, 2.4, 0.4), box(CX - 8, bodyY + 8.4, 16, 2.4, 0.4), box(CX - 12, headY - 5.4, 5, 1.8, 0.8), box(CX + 7, headY - 5.4, 5, 1.8, 0.8));
  if (id === 'sunset') for (let k = 0; k < 4; k++) paint(c, accent, disc(CX, headY - 8 + k * 4, 2.6 - k * 0.3, 3));
  if (id === 'robot') {
    paint(c, '#2b3550', box(CX - 6, headY - 4.6, 12, 8, 2));
    for (let k = 0; k < 3; k++) paint(c, accent, box(CX - 4.6, headY - 3 + k * 2.2, 9.2, 1, 0.5));
    paint(c, '#2b3550', box(CX - 5, bodyY + 3, 10, 8.6, 2));
    paint(c, '#ff5c7a', disc(CX - 2, bodyY + 7.2, 1.6));
    paint(c, '#7dff3a', disc(CX + 2.4, bodyY + 7.2, 1.6));
  }
  if (id === 'zombie') {
    for (let k = 0; k < 5; k++) paint(c, '#33260f', poly(CX - 9 + k * 3.6, headY - 5, CX - 8 + k * 3.6, headY - 12 + (k % 2) * 2, CX - 4.4 + k * 3.6, headY - 4 + (k % 2) * 3));
    paint(c, '#7fc65a', poly(CX - 5, bodyY + 6, CX + 1, bodyY + 4.6, CX + 3, bodyY + 9, CX - 2, bodyY + 10.4));
    paint(c, '#33204a', poly(CX - 8, bodyY + 15, CX - 5, bodyY + 11.4, CX - 2, bodyY + 15), poly(CX + 1, bodyY + 15, CX + 4, bodyY + 11.8, CX + 7, bodyY + 15));
  }
  if (id === 'clover') paint(c, accent, box(CX - 8, bodyY + 9, 16, 2.6, 0.6));
  if (id === 'gold') star(c, CX, bodyY + 7, 4.8, '#ffffff');
  if (id === 'king') {
    // Cape with a fur collar covers the back.
    figure(c, ink, [[lit(c, 0xe01f55, bodyY, bodyY + 19), poly(CX - 8, bodyY + 1, CX + 8, bodyY + 1, CX + 12 + sway, bodyY + 17, CX + sway, bodyY + 19, CX - 12 + sway, bodyY + 17)]], 1.8);
    for (let k = -2; k <= 2; k++) paint(c, '#ffffff', disc(CX + k * 3.8, bodyY + 1.4, 2.8));
    paint(c, accent, disc(CX + sway * 0.5, bodyY + 10, 2.6));
  }
}

function star(c: Ctx, x: number, y: number, r: number, color: string): void {
  const p: number[] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const q = k % 2 ? r * 0.45 : r;
    p.push(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  paint(c, color, poly(...p));
}

/** A floating sheet: no legs, the hem ripples instead. */
function ghost(c: Ctx, s: number, front: boolean): void {
  const g = c.createLinearGradient(0, 6, 0, 46);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#d9dcff');
  g.addColorStop(1, '#8f8cf5');
  const y = 19 + Math.abs(s) * 1.2;
  const body = (k: Ctx) => {
    k.moveTo(CX - 11, y + 20);
    k.lineTo(CX - 11, y);
    k.arc(CX, y, 11, Math.PI, 0);
    k.lineTo(CX + 11, y + 20);
    for (let i = 0; i < 4; i++) {
      const x = CX + 11 - i * 5.5;
      k.quadraticCurveTo(x - 2.75, y + 20 + (i % 2 ? -5 : 7) + s * (i % 2 ? 2 : -2), x - 5.5, y + 20);
    }
    k.closePath();
  };
  figure(c, '#4a3f9e', [[g, disc(CX - 12, y + 9 - s * 2, 3.4, 4.4)], [g, disc(CX + 12, y + 9 + s * 2, 3.4, 4.4)], [g, body]]);
  if (front) {
    paint(c, '#2a1f5e', disc(CX - 4.2, y, 2.5, 3.7), disc(CX + 4.2, y, 2.5, 3.7), disc(CX, y + 7.4, 2, 2.6));
    paint(c, '#ffffff', disc(CX - 3.5, y - 1.4, 0.9), disc(CX + 4.9, y - 1.4, 0.9));
    paint(c, 'rgba(255,92,240,0.5)', disc(CX - 7.6, y + 4.4, 1.9, 1.2), disc(CX + 7.6, y + 4.4, 1.9, 1.2));
  } else {
    stroke(c, 'rgba(90,80,190,0.45)', 1.2, (k) => { k.moveTo(CX - 4, y + 4); k.quadraticCurveTo(CX - 5, y + 12, CX - 4, y + 17); k.moveTo(CX + 4, y + 2); k.quadraticCurveTo(CX + 5, y + 10, CX + 3.4, y + 17); });
  }
  gloss(c, CX - 4.5, y - 6.6, 1);
}

// ------------------------------------------------------------------ the enemies

/** Enemies run at the player, so they are always seen from the front. */
function foe(c: Ctx, type: EnemyType, s: number): void {
  const lift = s === 0 ? -1.6 : 0;
  const legs = (color: number, shoe: string, y: number, gap: number, w: number): Part[] =>
    [-1, 1].flatMap((d): Part[] => {
      const up = d * s > 0 ? 4.5 : 0;
      return [
        [darker(color, 0.45), box(CX + d * gap - w / 2, y, w, 10 - up, w / 2)],
        [shoe, disc(CX + d * gap, y + 10 - up, w * 0.75, 3)],
      ];
    });

  if (type === 'soldier') {
    // Imp: horns, fangs and a spiked club.
    const col = 0xff4164;
    const hy = 18 + lift;
    const skin = lit(c, col, hy - 11, hy + 22);
    figure(c, '#3d0518', [
      ...legs(col, '#2a0a1c', 33 + lift, 4.4, 5.6),
      ['#8a5a34', poly(CX + 11, 34 + lift - s * 2, CX + 14, 34 + lift - s * 2, CX + 18, 19 + lift - s * 2, CX + 12.5, 18 + lift - s * 2)],
      [skin, disc(CX - 11, 32 + lift + s * 2, 3.4)],
      [skin, disc(CX + 12, 32 + lift - s * 2, 3.4)],
      [lit(c, 0x7a1436, 25, 41), box(CX - 8.4, 25 + lift, 16.8, 15, 6)],
      ['#ffe9c9', poly(CX - 9.6, hy - 4, CX - 14, hy - 14, CX - 4, hy - 8.4)],
      ['#ffe9c9', poly(CX + 9.6, hy - 4, CX + 14, hy - 14, CX + 4, hy - 8.4)],
      [skin, disc(CX, hy, 11, 10)],
    ]);
    glare(c, CX, hy - 0.6, 4.4, 1.05, '#ffe14d');
    paint(c, '#2a0612', box(CX - 5, hy + 3.8, 10, 3.6, 1.6));
    paint(c, '#ffffff', poly(CX - 4, hy + 3.8, CX - 1.6, hy + 3.8, CX - 2.8, hy + 6.8), poly(CX + 1.6, hy + 3.8, CX + 4, hy + 3.8, CX + 2.8, hy + 6.8));
    paint(c, '#ffd23f', box(CX - 8.4, 35 + lift, 16.8, 2.2, 0.6));
    gloss(c, CX - 3, hy - 6.4, 0.8);
  } else if (type === 'runner') {
    // Sprinter: goggles and a flame for hair.
    const col = 0xff9a3c;
    const hy = 21 + lift;
    const skin = lit(c, col, hy - 9, hy + 20);
    const flame = c.createLinearGradient(0, hy - 20, 0, hy - 3);
    flame.addColorStop(0, '#ffe14d');
    flame.addColorStop(1, '#ff3d2e');
    figure(c, '#4a1a02', [
      ...legs(0x9a3b0a, '#ffe14d', 34 + lift, 4, 4.8),
      [skin, disc(CX - 11, 29 + lift + s * 4, 3)],
      [skin, disc(CX + 11, 29 + lift - s * 4, 3)],
      [flame, poly(CX - 9, hy - 3, CX - 9 + s, hy - 14, CX - 4, hy - 10, CX + s * 2, hy - 20, CX + 4, hy - 10, CX + 9 + s, hy - 14, CX + 9, hy - 3)],
      [lit(c, 0x3a2a6e, 27, 41), box(CX - 7, 28 + lift, 14, 13, 5.4)],
      [skin, disc(CX, hy, 10, 9)],
    ]);
    paint(c, '#2a1030', box(CX - 10, hy - 4, 20, 7, 3.4));
    paint(c, '#5cf3ff', box(CX - 8.4, hy - 2.6, 7.2, 4.4, 2), box(CX + 1.2, hy - 2.6, 7.2, 4.4, 2));
    paint(c, '#ffffff', box(CX - 7.4, hy - 2, 2.6, 1.4, 0.6), box(CX + 2.2, hy - 2, 2.6, 1.4, 0.6));
    stroke(c, '#4a1a02', 1.4, (k) => { k.moveTo(CX - 3, hy + 5.6); k.lineTo(CX + 3.4, hy + 4.8); });
    paint(c, '#ffe14d', poly(CX - 4, 32 + lift, CX, 36 + lift, CX + 4, 32 + lift, CX + 4, 35 + lift, CX, 39 + lift, CX - 4, 35 + lift));
  } else if (type === 'shooter') {
    // Hooded gunner: one glowing eye and a blaster held level.
    const col = 0xa03bff;
    const hy = 17 + lift;
    const cloak = lit(c, col, hy - 13, 44);
    figure(c, '#1f0540', [
      ...legs(0x3a1466, '#1a0b2e', 34 + lift, 4, 5),
      [cloak, poly(CX - 8, 24 + lift, CX + 8, 24 + lift, CX + 12, 41 + lift, CX - 12, 41 + lift)],
      [cloak, (k) => { k.moveTo(CX - 11.4, hy + 8); k.quadraticCurveTo(CX - 12, hy - 9, CX, hy - 14); k.quadraticCurveTo(CX + 12, hy - 9, CX + 11.4, hy + 8); k.closePath(); }],
      ['#cfd6ea', box(CX - 5, 29 + lift, 10, 6, 2)],
      ['#59607e', box(CX - 3.4, 30 + lift, 6.8, 10, 3)],
    ]);
    paint(c, '#14051f', disc(CX, hy + 0.6, 7.6, 6.8));
    const eye = c.createRadialGradient(CX, hy, 0, CX, hy, 5);
    eye.addColorStop(0, '#ffffff');
    eye.addColorStop(0.4, '#ff5cf0');
    eye.addColorStop(1, 'rgba(255,92,240,0)');
    paint(c, eye, disc(CX, hy, 5));
    paint(c, '#ff5cf0', disc(CX, 37 + lift, 2));
    paint(c, '#ffffff', disc(CX, 37 + lift, 0.9));
  } else {
    // Brute: all shoulders, tusks and spiked plates.
    const col = 0xd4304e;
    const skin = lit(c, col, 8, 44);
    const plate = lit(c, 0x565d7a, 12, 28);
    figure(c, '#2e0410', [
      ...legs(col, '#23060f', 36 + lift, 6, 7.4),
      [skin, disc(CX - 15.4, 35 + lift + s * 2, 5.4)],
      [skin, disc(CX + 15.4, 35 + lift - s * 2, 5.4)],
      [skin, box(CX - 13.6, 18 + lift, 27.2, 23, 10)],
      ['#e8ecf7', poly(CX - 18, 18 + lift, CX - 16, 8 + lift, CX - 11, 17 + lift)],
      ['#e8ecf7', poly(CX + 18, 18 + lift, CX + 16, 8 + lift, CX + 11, 17 + lift)],
      [plate, disc(CX - 13.4, 21 + lift, 6.4, 5.6)],
      [plate, disc(CX + 13.4, 21 + lift, 6.4, 5.6)],
      [skin, disc(CX, 17 + lift, 9.4, 8.6)],
    ]);
    glare(c, CX, 15.6 + lift, 3.9, 0.95, '#ffe14d');
    paint(c, '#23060f', box(CX - 5.4, 20.4 + lift, 10.8, 3.4, 1.6));
    paint(c, '#fff3d6', poly(CX - 5.4, 23.4 + lift, CX - 2.6, 23.4 + lift, CX - 4.6, 17.6 + lift), poly(CX + 5.4, 23.4 + lift, CX + 2.6, 23.4 + lift, CX + 4.6, 17.6 + lift));
    paint(c, '#3a0a18', box(CX - 12, 34 + lift, 24, 3.6, 1));
    paint(c, '#ffd23f', box(CX - 3.4, 33 + lift, 6.8, 5.6, 1.6));
  }
}

// ------------------------------------------------------------------ the bosses

const BX = BOSS_W / 2;

function boss(c: Ctx, id: BiomeId): void {
  const both = (draw: (d: number) => Part[]): Part[] => [-1, 1].flatMap(draw);
  if (id === 'neon') {
    // Arcade titan: a rogue cabinet with a screen for a face.
    const metal = lit(c, 0x6a3df0, 20, 160);
    const dark = lit(c, 0x2b1a6e, 40, 170);
    figure(c, '#12062e', [
      ...both((d): Part[] => [
        [dark, box(BX + d * 26 - 14, 138, 28, 30, 9)],
        [dark, disc(BX + d * 62, 82, 13, 20, d * -0.35)],
        [metal, box(BX + d * 68 - 15, 96, 30, 36, 11)],
        ['#ff3df2', box(BX + d * 38 - 5, 6, 10, 26, 5)],
      ]),
      [metal, box(BX - 54, 22, 108, 124, 20)],
    ], 8);
    paint(c, '#0b0420', box(BX - 43, 34, 86, 62, 13));
    const glow = c.createLinearGradient(0, 34, 0, 96);
    glow.addColorStop(0, 'rgba(62,242,255,0.35)');
    glow.addColorStop(1, 'rgba(255,61,242,0.25)');
    paint(c, glow, box(BX - 39, 38, 78, 54, 10));
    for (const d of [-1, 1]) paint(c, '#3ef2ff', poly(BX + d * 8, 60, BX + d * 32, 46, BX + d * 32, 64, BX + d * 14, 68));
    paint(c, '#ff3df2', ...[0, 1, 2, 3, 4, 5].map((k) => box(BX - 27 + k * 9, 76 + (k % 2) * 5, 8, 7, 1)));
    paint(c, 'rgba(255,255,255,0.18)', poly(BX - 36, 40, BX - 10, 40, BX - 34, 80, BX - 37, 80));
    paint(c, '#1a0c4a', box(BX - 42, 106, 84, 28, 8));
    paint(c, '#ffe14d', disc(BX + 14, 120, 6.5));
    paint(c, '#ff3d6e', disc(BX + 30, 120, 6.5));
    paint(c, '#3ef2ff', box(BX - 34, 116, 24, 8, 2), box(BX - 26, 108, 8, 24, 2));
  } else if (id === 'lava') {
    // Magma golem: cracked rock over a molten core.
    const rock = lit(c, 0x6e3524, 10, 168);
    const hot = '#ffb52e';
    figure(c, '#240904', [
      ...both((d): Part[] => [
        [rock, box(BX + d * 26 - 17, 130, 34, 38, 10)],
        [rock, disc(BX + d * 60, 76, 18, 25, d * -0.4)],
        [rock, poly(BX + d * 52, 96, BX + d * 80, 98, BX + d * 82, 128, BX + d * 62, 138, BX + d * 48, 122)],
        ['#ff7a1a', poly(BX + d * 20, 24, BX + d * 44, 28, BX + d * 40, 2)],
      ]),
      [rock, poly(BX - 48, 60, BX - 30, 48, BX + 30, 48, BX + 48, 60, BX + 54, 112, BX + 34, 144, BX - 34, 144, BX - 54, 112)],
      [rock, poly(BX - 36, 34, BX - 18, 14, BX + 18, 14, BX + 36, 34, BX + 34, 66, BX + 16, 78, BX - 16, 78, BX - 34, 66)],
    ], 8);
    for (const d of [-1, 1]) paint(c, hot, poly(BX + d * 6, 46, BX + d * 27, 35, BX + d * 26, 50, BX + d * 12, 53));
    paint(c, '#ff5a1a', poly(BX - 20, 60, BX + 20, 60, BX + 13, 70, BX - 13, 70));
    paint(c, '#2e0c06', ...[-2, -1, 0, 1, 2].map((k) => poly(BX + k * 7 - 3, 59, BX + k * 7 + 3, 59, BX + k * 7, 66)));
    const core = c.createRadialGradient(BX, 106, 2, BX, 106, 26);
    core.addColorStop(0, '#fff6b0');
    core.addColorStop(0.45, '#ff9a1a');
    core.addColorStop(1, 'rgba(255,60,20,0)');
    paint(c, core, disc(BX, 106, 26));
    stroke(c, '#ff7a1a', 3.4, (k) => {
      for (const d of [-1, 1]) {
        k.moveTo(BX + d * 16, 104); k.lineTo(BX + d * 30, 94); k.lineTo(BX + d * 38, 102); k.lineTo(BX + d * 48, 92);
        k.moveTo(BX + d * 12, 116); k.lineTo(BX + d * 22, 128); k.lineTo(BX + d * 18, 138);
        k.moveTo(BX + d * 60, 62); k.lineTo(BX + d * 64, 76); k.lineTo(BX + d * 58, 88);
      }
    });
  } else if (id === 'ice') {
    // Yeti: shaggy white fur, blue face, crystal horns.
    const fur = c.createLinearGradient(0, 10, 0, 168);
    fur.addColorStop(0, '#ffffff');
    fur.addColorStop(0.6, '#c4e6ff');
    fur.addColorStop(1, '#6fa8dc');
    const shag = (x: number, y: number, rx: number, ry: number, n: number) => (k: Ctx) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const b = ((i + 0.5) / n) * Math.PI * 2;
        k[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx, y + Math.sin(a) * ry);
        k.lineTo(x + Math.cos(b) * rx * 0.88, y + Math.sin(b) * ry * 0.88);
      }
      k.closePath();
    };
    figure(c, '#143a66', [
      ...both((d): Part[] => [
        [fur, shag(BX + d * 26, 150, 20, 18, 12)],
        [fur, shag(BX + d * 62, 96, 19, 36, 16)],
        ['#5aa9e6', disc(BX + d * 65, 130, 13, 10)],
        ['#8ff0ff', poly(BX + d * 26, 34, BX + d * 44, 40, BX + d * 58, 4)],
      ]),
      [fur, shag(BX, 92, 58, 60, 28)],
      ['#5aa9e6', disc(BX, 66, 33, 28)],
    ], 8);
    glare(c, BX, 60, 14, 3.1, '#e6ffff');
    paint(c, '#0f2c52', box(BX - 20, 76, 40, 13, 6));
    paint(c, '#ffffff', poly(BX - 17, 76, BX - 7, 76, BX - 12, 87), poly(BX + 17, 76, BX + 7, 76, BX + 12, 87), poly(BX - 5, 89, BX + 5, 89, BX, 81));
    paint(c, 'rgba(255,255,255,0.7)', poly(BX - 44, 20, BX - 51, 12, BX - 40, 32), poly(BX + 40, 34, BX + 53, 12, BX + 44, 36));
    stroke(c, 'rgba(60,120,180,0.5)', 3, (k) => { for (const [x, y] of [[-24, 112], [0, 118], [24, 112], [-12, 130], [12, 130]]) { k.moveTo(BX + x - 6, y); k.lineTo(BX + x, y + 7); k.lineTo(BX + x + 6, y); } });
  } else if (id === 'toxic') {
    // Fungus king: a slime body under a poisonous cap.
    const slime = lit(c, 0x74d62a, 60, 170);
    const cap = lit(c, 0xb02be0, 0, 74);
    figure(c, '#122e08', [
      ...both((d): Part[] => [
        [slime, disc(BX + d * 58, 106, 13, 26, d * -0.5)],
        [slime, disc(BX + d * 70, 128, 15, 13)],
      ]),
      [slime, (k) => {
        k.moveTo(BX - 42, 58);
        k.quadraticCurveTo(BX - 50, 120, BX - 66, 160);
        for (let i = 0; i < 6; i++) k.quadraticCurveTo(BX - 55 + i * 22, i % 2 ? 158 : 178, BX - 44 + i * 22, 162);
        k.quadraticCurveTo(BX + 50, 120, BX + 42, 58);
        k.closePath();
      }],
      [cap, (k) => { k.moveTo(BX - 76, 62); k.bezierCurveTo(BX - 78, -14, BX + 78, -14, BX + 76, 62); k.quadraticCurveTo(BX, 80, BX - 76, 62); k.closePath(); }],
    ], 8);
    paint(c, '#d8ff9a', disc(BX - 40, 34, 13, 10, -0.4), disc(BX + 6, 20, 15, 9), disc(BX + 46, 38, 11, 9, 0.4), disc(BX - 12, 50, 8, 5), disc(BX + 24, 54, 6, 4));
    glare(c, BX, 92, 17, 3.3, '#ffe14d');
    paint(c, '#16380b', (k) => { k.moveTo(BX - 28, 112); k.quadraticCurveTo(BX, 122, BX + 28, 112); k.quadraticCurveTo(BX, 154, BX - 28, 112); });
    paint(c, '#eaffc4', poly(BX - 20, 114, BX - 10, 117, BX - 14, 126), poly(BX + 20, 114, BX + 10, 117, BX + 14, 126));
    paint(c, 'rgba(255,255,255,0.4)', disc(BX - 36, 140, 5), disc(BX + 34, 146, 4), disc(BX + 42, 126, 3));
  } else {
    // Star eater: one huge eye on a nest of tentacles.
    const skin = lit(c, 0x5a48d8, 4, 170);
    const arm = (d: number, x: number, y: number, bend: number) => (k: Ctx) => {
      k.moveTo(BX + d * (x - 12), 104);
      k.quadraticCurveTo(BX + d * (x - 4 + bend), y - 18, BX + d * (x + bend * 0.4), y);
      k.quadraticCurveTo(BX + d * (x + 18 + bend), y - 16, BX + d * (x + 12), 96);
      k.closePath();
    };
    figure(c, '#0d0830', [
      ...both((d): Part[] => [
        [skin, arm(d, 54, 146, 22)],
        [skin, arm(d, 34, 166, 8)],
        [skin, arm(d, 12, 172, -4)],
        ['#2fd6ff', disc(BX + d * 46, 12, 8)],
        [skin, poly(BX + d * 26, 32, BX + d * 36, 28, BX + d * 48, 14, BX + d * 42, 12)],
      ]),
      [skin, disc(BX, 72, 60, 54)],
    ], 8);
    paint(c, '#1a0f52', disc(BX, 66, 38, 35));
    paint(c, '#f4f2ff', disc(BX, 66, 34, 31));
    const iris = c.createRadialGradient(BX, 68, 4, BX, 68, 21);
    iris.addColorStop(0, '#ffe14d');
    iris.addColorStop(0.6, '#ff3d6e');
    iris.addColorStop(1, '#7a0f5e');
    paint(c, iris, disc(BX, 68, 21));
    paint(c, '#0a0318', disc(BX, 68, 6.5, 17));
    paint(c, '#ffffff', disc(BX - 9, 56, 5.5, 4));
    paint(c, skin, (k) => { k.moveTo(BX - 42, 56); k.quadraticCurveTo(BX, 28, BX + 42, 56); k.lineTo(BX + 38, 26); k.lineTo(BX - 38, 26); k.closePath(); });
    paint(c, '#0d0830', box(BX - 22, 107, 44, 9, 4));
    paint(c, '#ffffff', ...[-2, -1, 0, 1, 2].map((k) => poly(BX + k * 8 - 3.4, 107, BX + k * 8 + 3.4, 107, BX + k * 8, 114)));
    paint(c, 'rgba(47,214,255,0.8)', disc(BX - 46, 92, 5), disc(BX + 48, 88, 4), disc(BX - 38, 106, 3), disc(BX + 38, 104, 3.4), disc(BX - 50, 72, 3));
  }
}

// ------------------------------------------------------------------ textures

export function makeCharacterTextures(scene: Phaser.Scene): void {
  /** One row of frames, numbered 0..n-1. */
  const sheet = (key: string, w: number, h: number, padX: number, padY: number, res: number, n: number, draw: (c: Ctx, frame: number) => void) => {
    if (scene.textures.exists(key)) return;
    const fw = (w + padX * 2) * res;
    const fh = (h + padY * 2) * res;
    const tex = scene.textures.createCanvas(key, fw * n, fh);
    if (!tex) return;
    const c = tex.getContext();
    for (let f = 0; f < n; f++) {
      c.save();
      c.setTransform(res, 0, 0, res, f * fw + padX * res, padY * res);
      draw(c, f);
      c.restore();
      tex.add(f, 0, f * fw, 0, fw, fh);
    }
    tex.refresh();
  };
  for (const { id, color } of SKINS) {
    sheet(heroBack(id), FRAME_W, FRAME_H, PAD_X, PAD_Y, RUN_RES, RUN_FRAMES, (c, f) => hero(c, id, color, STRIDE[f], false));
    sheet(heroFront(id), FRAME_W, FRAME_H, PAD_X, PAD_Y, SHOW_RES, 1, (c) => hero(c, id, color, 0, true));
  }
  for (const type of ['soldier', 'brute', 'runner', 'shooter'] as const) {
    sheet(enemyKey(type), FRAME_W, FRAME_H, PAD_X, PAD_Y, RUN_RES, RUN_FRAMES, (c, f) => foe(c, type, STRIDE[f]));
  }
  for (const id of ['neon', 'lava', 'ice', 'toxic', 'space'] as const) sheet(bossKey(id), BOSS_W, BOSS_H, BOSS_PAD, BOSS_PAD, BOSS_RES, 1, (c) => boss(c, id));
}

/** Run cycle: `offset` keeps neighbors out of step. */
export function runPose(sprite: Phaser.GameObjects.Image, seconds: number, offset: number, fps = 11): void {
  const f = Math.floor(seconds * fps + offset) % RUN_FRAMES;
  if (sprite.frame.name !== String(f)) sprite.setFrame(f, false, false);
}
