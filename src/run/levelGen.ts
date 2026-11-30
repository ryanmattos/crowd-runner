import { createRng } from '../util/rng';

/**
 * Seeded level generator. Pure data, no Phaser: the same level number always
 * builds the same run, and the numbers can be checked without a browser.
 *
 * Coordinates are in "track space": x is screen x, y is distance ahead of the
 * crowd at the start (bigger = further away). The scene turns that into
 * screen space as the world scrolls.
 */

export type Op = '+' | 'x' | '-' | '÷';
export interface GateDef {
  op: Op;
  value: number;
}

export interface GateRowDef {
  kind: 'gates';
  y: number;
  left: GateDef;
  right: GateDef;
}

/** Spinning blade that slides side to side across the road. */
export interface SawDef {
  kind: 'saw';
  y: number;
  /** Centre of the swing. */
  x: number;
  /** Half the swing width. */
  amp: number;
  /** Radians per second. */
  speed: number;
  phase: number;
  radius: number;
}

/** Gap in the road. Runners that step on it fall. */
export interface HoleDef {
  kind: 'hole';
  y: number;
  /** Left edge and width in screen x. */
  x: number;
  w: number;
  h: number;
}

/** Red crowd that cancels out one for one with the player's crowd. */
export interface EnemyDef {
  kind: 'enemy';
  y: number;
  x: number;
  count: number;
}

export type Hazard = SawDef | HoleDef | EnemyDef;
export type Segment = GateRowDef | Hazard;

export interface LadderStep {
  mult: number;
  /** Runners the crowd spends to climb onto this step. */
  cost: number;
}

export interface LevelDef {
  level: number;
  segments: Segment[];
  /** Track y of the finish line, where the ladder starts at x1. */
  finishY: number;
  ladder: LadderStep[];
  /** Crowd size a good player should reach the finish with. */
  par: number;
}

export interface TrackBounds {
  left: number;
  right: number;
}

export const START_COUNT = 10;
export const SEGMENT_SPACING = 400;
export const FIRST_SEGMENT_Y = 600;
export const LADDER_MULTS = [1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

export function applyGate(count: number, g: GateDef): number {
  switch (g.op) {
    case '+':
      return count + g.value;
    case '-':
      return count - g.value;
    case 'x':
      return count * g.value;
    case '÷':
      return Math.floor(count / g.value);
  }
}

export function generateLevel(level: number, road: TrackBounds): LevelDef {
  const rng = createRng(level * 9973 + 17);
  const roadW = road.right - road.left;
  const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  // 0 at level 1, 1 around level 15 and later.
  const diff = Math.min(1, (level - 1) / 14);

  const pickGate = (good: boolean): GateDef => {
    if (good) {
      return rng() < 0.35 ? { op: 'x', value: int(2, 3) } : { op: '+', value: int(5, 14 + level * 2) };
    }
    return rng() < 0.3 ? { op: '÷', value: 2 } : { op: '-', value: int(3, 8 + level * 2) };
  };

  const gateRows = 6 + Math.min(4, Math.floor(level / 3));
  const segments: Segment[] = [];
  let y = FIRST_SEGMENT_Y;
  let par = START_COUNT;

  for (let i = 0; i < gateRows; i++) {
    // Usually one good and one bad gate; sometimes both good so the choice is "how good".
    const bothGood = rng() < 0.25;
    const goodLeft = rng() < 0.5;
    const a = pickGate(true);
    const b = pickGate(bothGood);
    const left = goodLeft ? a : b;
    const right = goodLeft ? b : a;
    segments.push({ kind: 'gates', y, left, right });
    par = Math.max(applyGate(par, left), applyGate(par, right));
    y += SEGMENT_SPACING;

    // A hazard after every gate row except the last one, which leads into the finish.
    if (i === gateRows - 1) break;
    const roll = rng();
    // Enemies get more common as levels go up, and never twice in a row early on.
    const enemyChance = 0.25 + diff * 0.2;
    if (i >= 1 && roll < enemyChance) {
      // Sized from what a good player has by now, so it always bites.
      const size = Math.max(3, Math.round(par * (0.25 + diff * 0.35 + rng() * 0.1)));
      const spread = roadW * 0.25;
      segments.push({ kind: 'enemy', y, x: (road.left + road.right) / 2 + (rng() * 2 - 1) * spread * 0.5, count: size });
      par -= size;
    } else if (roll < enemyChance + (1 - enemyChance) / 2) {
      const radius = 30 + Math.round(diff * 8);
      const amp = roadW / 2 - radius - 10;
      segments.push({
        kind: 'saw',
        y,
        x: (road.left + road.right) / 2,
        amp,
        speed: 1.6 + diff * 1.6 + rng() * 0.4,
        phase: rng() * Math.PI * 2,
        radius,
      });
      par = Math.round(par * 0.92);
    } else {
      // Hole on one side, or in the middle on later levels.
      const w = Math.round(roadW * (0.36 + diff * 0.1));
      const where = rng();
      let x: number;
      if (diff > 0.3 && where < 0.33) x = (road.left + road.right) / 2 - w / 2;
      else if (where < 0.66) x = road.left;
      else x = road.right - w;
      segments.push({ kind: 'hole', y, x, w, h: 130 });
      par = Math.round(par * 0.95);
    }
    par = Math.max(1, par);
    y += SEGMENT_SPACING;
  }

  const finishY = y;
  return { level, segments, finishY, ladder: buildLadder(par), par };
}

/**
 * Step costs grow as you climb. Arriving with `par` runners (perfect gate
 * choices) reaches about x4; clearing x5 needs 1.3x par.
 */
export function buildLadder(par: number): LadderStep[] {
  const weights = LADDER_MULTS.map((_, i) => 1 + i * 0.3);
  const sum = weights.reduce((a, b) => a + b, 0);
  const total = par * 1.3;
  return LADDER_MULTS.map((mult, i) => ({ mult, cost: Math.max(1, Math.round((total * weights[i]) / sum)) }));
}

/** Highest multiplier a crowd of `count` reaches, and how many it spends. */
export function climbLadder(count: number, ladder: LadderStep[]): { mult: number; spent: number; steps: number } {
  let mult = 1;
  let spent = 0;
  let steps = 0;
  for (const step of ladder) {
    if (count - spent < step.cost) break;
    spent += step.cost;
    mult = step.mult;
    steps++;
  }
  return { mult, spent, steps };
}
