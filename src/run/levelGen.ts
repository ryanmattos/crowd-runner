import { createRng } from '../util/rng';
import { biomeOf, eventOf, type BiomeId, type EventId } from './biomes';
import { WEAPON_TYPES, type WeaponType } from './loadout';

/**
 * Seeded level generator. Pure data, no Phaser: the same level number always
 * builds the same run, and the numbers can be checked without a browser.
 *
 * Coordinates are in "track space": x is screen x, y is distance ahead of the
 * crowd at the start (bigger = further away). The scene turns that into
 * screen space as the world scrolls.
 */

/** '?' is a mystery gate: it rolls its real effect when the crowd walks through. */
export type Op = '+' | 'x' | '-' | '÷' | '?';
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
/**
 * soldier: the classic red crowd, swarms toward you when close.
 * brute: big and slow, never moves, so a quick player can steer around it.
 * runner: small and fast, charges from far away; you can't dodge it.
 * shooter: stands on the shoulder and fires at your crowd until you crush it or pass.
 */
export type EnemyType = 'soldier' | 'brute' | 'runner' | 'shooter';

export interface EnemyDef {
  kind: 'enemy';
  type: EnemyType;
  y: number;
  x: number;
  count: number;
  /** Elite: bigger, glows gold, drops a run perk when beaten (see run/loadout). */
  elite?: boolean;
}

/** Laser fence across the road with one sliding gap: aim for the gap. */
export interface LaserDef {
  kind: 'laser';
  y: number;
  /** Centre of the gap's swing, half the swing, radians/s, phase. */
  x: number;
  amp: number;
  speed: number;
  phase: number;
  gapW: number;
}

/** Lava pool: like a hole, but it burns. */
export interface LavaDef {
  kind: 'lava';
  y: number;
  x: number;
  w: number;
  h: number;
}

/** Full-width ice patch: steering goes sluggish and the crowd slides sideways. */
export interface IceDef {
  kind: 'ice';
  y: number;
  h: number;
  /** Slide direction (-1 left, 1 right) and speed in px/s. */
  push: number;
}

/** Rotating bar (windmill) in the middle of the road. */
export interface SpinnerDef {
  kind: 'spinner';
  y: number;
  x: number;
  len: number;
  /** Radians per second; sign is the direction. */
  speed: number;
  phase: number;
}

/** Black hole: pulls the crowd toward it, eats runners in its core. */
export interface BlackHoleDef {
  kind: 'blackhole';
  y: number;
  x: number;
  core: number;
  pull: number;
}

/**
 * Power-up on the road, active for a few seconds after pickup:
 * shield: hazards, shots and slams can't touch the crowd.
 * clone: good gates give double.
 * flame: a flamethrower that melts enemies (and bosses) in front of you.
 * giant: big runners that shrug off hazards and win fights cheaply.
 */
export type PowerType = 'shield' | 'clone' | 'flame' | 'giant';

export interface PowerDef {
  kind: 'power';
  type: PowerType;
  y: number;
  x: number;
}

/** Weapon crate: equips that weapon, or levels up the one you carry. */
export interface WeaponDef {
  kind: 'weapon';
  type: WeaponType;
  y: number;
  x: number;
}

/** Gold rush coin on the road. */
export interface CoinDef {
  kind: 'coin';
  y: number;
  x: number;
}

export type Hazard = SawDef | HoleDef | EnemyDef | LaserDef | LavaDef | IceDef | SpinnerDef | BlackHoleDef;
export type Segment = GateRowDef | Hazard | CoinDef | PowerDef | WeaponDef;

/** Giant boss at the end of HARD levels. Beat it to get a chest. */
export interface BossDef {
  y: number;
  hp: number;
}

/** Meteor that lands at track (x, y) during a METEOR SHOWER. */
export interface MeteorDef {
  y: number;
  x: number;
}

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
  /** Crowd size a good player should reach the finish with (from START_COUNT). */
  par: number;
  /** 0..1.2, see `difficultyOf`. */
  difficulty: number;
  /** Every 5th level is a spike; the level after it is a breather. */
  hard: boolean;
  biome: BiomeId;
  event: EventId;
  meteors: MeteorDef[];
  boss: BossDef | null;
}

/** Share of the crowd a hazard is planned to take (par multiplier). */
export const HAZARD_KEEP: Record<Hazard['kind'], number> = {
  saw: 0.92,
  hole: 0.95,
  enemy: 1,
  laser: 0.9,
  lava: 0.95,
  ice: 0.97,
  spinner: 0.92,
  blackhole: 0.93,
};

export interface TrackBounds {
  left: number;
  right: number;
}

export const START_COUNT = 10;
export const SEGMENT_SPACING = 400;
export const FIRST_SEGMENT_Y = 600;
export const LADDER_MULTS = [1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 8, 10, 15, 20];
/** Steps up to x5 are tuned to par; the ones above need crits, jackpots or upgrades. */
const BASE_STEPS = 8;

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
    case '?':
      // Unknown until rolled; the generator plans as if it changed nothing.
      return count;
  }
}

/**
 * Difficulty curve: a fast-then-slow ramp with a sawtooth on top. Every 5th
 * level is a spike (bigger enemies, faster saws, fewer free choices) and the
 * level right after it is a breather, so a player who just struggled gets an
 * easy win. Returns 0 at level 1, ~0.55 at 10, ~0.8 at 20 and ~0.95 by 35.
 */
export function difficultyOf(level: number): { diff: number; hard: boolean } {
  const ramp = 1 - Math.exp(-(level - 1) / 12);
  const hard = level >= 5 && level % 5 === 0;
  const breather = level > 5 && level % 5 === 1;
  const diff = ramp + (hard ? 0.2 : 0) - (breather ? 0.12 : 0);
  return { diff: Math.max(0, Math.min(1.2, diff)), hard };
}

/**
 * Crowd size the gates are tuned to deliver at the finish (before hazards).
 * Grows ~13% a level, so numbers keep getting bigger and the START CROWD perk
 * has a curve to keep up with: ~70 at level 1, ~300 at 10, ~2.4K at 30, ~25K at 50.
 */
export function targetCrowd(level: number): number {
  return Math.round(60 * Math.pow(1.13, level - 1) + 12 * level);
}

/** Chance that a row's second gate is a "?" instead of a plain bad gate. */
export function mysteryChance(level: number): number {
  return level < 2 ? 0 : 0.14 + 0.08 * Math.min(1, level / 15);
}

/**
 * How much bigger a level is built for a player who starts with `start`
 * runners instead of START_COUNT. Gates multiply, so a 10x start would mean a
 * 10x finish and every level would be a walkover. Scaling the level by
 * (start/10)^0.85 keeps an edge for a bigger start (a 100x start still
 * arrives with ~2x par) while the numbers on screen keep growing.
 */
export function levelScale(start: number): number {
  return Math.max(1, Math.pow(Math.max(1, start) / START_COUNT, 0.85));
}

/**
 * Builds `level`. `scale` (see levelScale) multiplies every absolute amount:
 * +N / -N gates, enemy crowds, par and ladder costs. x and ÷ stay as they are.
 */
export function generateLevel(level: number, road: TrackBounds, scale = 1): LevelDef {
  const def = generateBase(level, road);
  if (scale === 1) return def;
  const big = (n: number) => Math.max(1, Math.round(n * scale));
  const segments = def.segments.map((s): Segment => {
    if (s.kind === 'enemy') return { ...s, count: big(s.count) };
    if (s.kind !== 'gates') return s;
    const g = (d: GateDef): GateDef => (d.op === '+' || d.op === '-' ? { ...d, value: big(d.value) } : d);
    return { ...s, left: g(s.left), right: g(s.right) };
  });
  const par = big(def.par);
  const boss = def.boss && { ...def.boss, hp: big(def.boss.hp) };
  return { ...def, segments, par, boss, ladder: buildLadder(par) };
}

function generateBase(level: number, road: TrackBounds): LevelDef {
  const rng = createRng(level * 9973 + 17);
  const roadW = road.right - road.left;
  const mid = (road.left + road.right) / 2;
  const between = (min: number, max: number) => min + rng() * (max - min);
  const { diff, hard } = difficultyOf(level);
  const biome = biomeOf(level);
  const event = eventOf(level, hard, rng());
  const frenzy = event === 'frenzy';

  const gateRows = 6 + Math.min(4, Math.floor(level / 4));
  // The gates pull par toward a smooth curve that ends at targetCrowd, plus
  // headroom for what the hazards will take on the way.
  const hazardTax = 1 + 0.12 * (gateRows - 1) * (0.6 + diff);
  const goal = targetCrowd(level) * hazardTax;
  const want = (row: number) => START_COUNT * Math.pow(goal / START_COUNT, (row + 1) / gateRows);

  /** Good gate that takes `par` to roughly `target`. */
  const goodGate = (par: number, target: number): GateDef => {
    const ratio = target / par;
    // Multipliers feel best, so use them whenever they don't overshoot much.
    if (ratio >= 4.6 && rng() < 0.6) return { op: 'x', value: 5 };
    if (ratio >= 3.6 && rng() < 0.65) return { op: 'x', value: 4 };
    if (ratio >= 2.6 && rng() < 0.7) return { op: 'x', value: 3 };
    if (ratio >= 1.7 && rng() < 0.75) return { op: 'x', value: 2 };
    return { op: '+', value: Math.max(4, Math.round((target - par) * between(0.85, 1.15))) };
  };

  /** Weaker good gate, so a "both good" row is a choice of how good. */
  const weakerGate = (par: number, best: GateDef): GateDef => {
    const gain = applyGate(par, best) - par;
    return { op: '+', value: Math.max(2, Math.round(gain * between(0.35, 0.65))) };
  };

  const badGate = (par: number): GateDef => {
    if (par >= 8 && rng() < 0.2 + diff * 0.15) return { op: '÷', value: 2 };
    const bite = 0.2 + diff * 0.2 + rng() * 0.1;
    return { op: '-', value: Math.max(3, Math.round(par * bite)) };
  };

  const segments: Segment[] = [];
  let y = FIRST_SEGMENT_Y;
  let par = START_COUNT;
  let lastEnemy = false;
  // Enemies swing a level the most, so cap them to keep levels of the same
  // difficulty close in feel.
  let enemiesLeft = 1 + Math.round(diff * 2.5);

  for (let i = 0; i < gateRows; i++) {
    const best = goodGate(par, want(i));
    const bothGood = frenzy || rng() < 0.3 - diff * 0.2 - (hard ? 0.1 : 0);
    const mystery = !bothGood && rng() < mysteryChance(level);
    const other: GateDef = bothGood ? weakerGate(par, best) : mystery ? { op: '?', value: 0 } : badGate(par);
    const goodLeft = rng() < 0.5;
    const left = goodLeft ? best : other;
    const right = goodLeft ? other : best;
    segments.push({ kind: 'gates', y, left, right });
    par = applyGate(par, best);
    y += SEGMENT_SPACING;

    // A hazard after every gate row except the last one, which leads into the finish.
    if (i === gateRows - 1) break;
    const roll = rng();
    const enemyChance = (0.2 + diff * 0.2) * (lastEnemy && diff < 0.5 ? 0 : 1);
    lastEnemy = false;
    const biomeRoll = rng();
    if (i >= 1 && enemiesLeft > 0 && roll < enemyChance) {
      enemiesLeft--;
      // Sized from what a good player has by now, so it always bites.
      const size = Math.max(3, Math.round(par * (0.15 + diff * 0.2 + rng() * 0.08)));
      const type = pickEnemy(level, rng());
      if (type === 'brute') {
        // Standing anywhere on the road; dodgeable, so it's planned as 70%.
        segments.push({ kind: 'enemy', type, y, x: road.left + 80 + rng() * (roadW - 160), count: size });
        par -= Math.round(size * 0.7);
      } else if (type === 'shooter') {
        const n = Math.max(3, Math.round(size * 0.4));
        segments.push({ kind: 'enemy', type, y, x: rng() < 0.5 ? road.left + 40 : road.right - 40, count: n });
        par = Math.round(par * 0.93);
      } else {
        const n = type === 'runner' ? Math.max(3, Math.round(size * 0.8)) : size;
        segments.push({ kind: 'enemy', type, y, x: mid + (rng() * 2 - 1) * roadW * 0.125, count: n });
        par -= n;
      }
      lastEnemy = true;
    } else if (level >= 2 && biomeRoll < 0.45) {
      const h = biomeHazard(biome.hazard, y, rng, diff, road);
      segments.push(h);
      par = Math.round(par * HAZARD_KEEP[h.kind]);
    } else if (roll < enemyChance + (1 - enemyChance) / 2) {
      const radius = 30 + Math.round(diff * 8);
      segments.push({
        kind: 'saw',
        y,
        x: mid,
        amp: roadW / 2 - radius - 10,
        speed: 1.5 + diff * 1.8 + rng() * 0.4,
        phase: rng() * Math.PI * 2,
        radius,
      });
      par = Math.round(par * 0.92);
    } else {
      // Hole on one side, or in the middle on later levels.
      const w = Math.round(roadW * (0.34 + diff * 0.12));
      const where = rng();
      let x: number;
      if (diff > 0.3 && where < 0.33) x = mid - w / 2;
      else if (where < 0.66) x = road.left;
      else x = road.right - w;
      segments.push({ kind: 'hole', y, x, w, h: 130 });
      par = Math.round(par * 0.95);
    }
    par = Math.max(1, par);
    y += SEGMENT_SPACING;
  }

  // Power-ups from level 3: one or two per level, halfway between a gate row
  // and the hazard after it, on a random lane. Placed after the main loop so
  // adding them doesn't reshuffle the rest of the level.
  const powerRng = createRng(level * 7919 + 3);
  if (level >= 3) {
    const rows = segments.filter((q): q is GateRowDef => q.kind === 'gates').slice(0, -1);
    const n = Math.min(rows.length, 1 + (level >= 8 ? 1 : 0) + (powerRng() < 0.3 ? 1 : 0));
    const picked = new Set<number>();
    while (picked.size < n) picked.add(Math.floor(powerRng() * rows.length));
    for (const r of picked) {
      segments.push({
        kind: 'power',
        type: pickPower(level, powerRng()),
        y: rows[r].y + SEGMENT_SPACING / 2,
        x: Math.round(road.left + 60 + powerRng() * (roadW - 120)),
      });
    }
  }

  // Weapon crates from level 2, on rows without a power-up (own RNG, so the
  // rest of the level stays the same). Later levels get a second one.
  const weaponRng = createRng(level * 4513 + 29);
  if (level >= 2) {
    const rows = segments.filter((q): q is GateRowDef => q.kind === 'gates').slice(0, -1);
    const taken = new Set(segments.filter((q) => q.kind === 'power').map((q) => q.y - SEGMENT_SPACING / 2));
    const free = rows.filter((r) => !taken.has(r.y));
    const n = Math.min(free.length, level >= 6 ? 2 : 1);
    const picked = new Set<number>();
    while (picked.size < n) picked.add(Math.floor(weaponRng() * free.length));
    for (const r of picked) {
      segments.push({
        kind: 'weapon',
        type: WEAPON_TYPES[Math.floor(weaponRng() * WEAPON_TYPES.length)],
        y: free[r].y + SEGMENT_SPACING / 2,
        x: Math.round(road.left + 60 + weaponRng() * (roadW - 120)),
      });
    }
  }

  // Elites from level 4: about a third of enemy groups are 30% bigger and
  // drop a perk for the rest of the run when beaten.
  const eliteRng = createRng(level * 6007 + 11);
  if (level >= 4) {
    for (const q of segments) {
      if (q.kind === 'enemy' && eliteRng() < 0.28 + Math.min(0.12, level * 0.004)) {
        q.elite = true;
        q.count = Math.round(q.count * 1.3);
      }
    }
  }

  // HARD levels end with a boss in the slot before the finish line.
  let boss: BossDef | null = null;
  if (hard) {
    const hp = Math.max(5, Math.round(par * (0.4 + diff * 0.08)));
    boss = { y, hp };
    // Its HP, plus what its slams take.
    par = Math.max(1, Math.round((par - hp) * 0.88));
    y += SEGMENT_SPACING;
  }
  const finishY = y;

  // Gold rush: a line of coins between every pair of segments, in a lane
  // that drifts across the road, so chasing them is its own little route.
  if (event === 'goldRush') {
    let lane = mid;
    for (let cy = FIRST_SEGMENT_Y - 300; cy < finishY - 100; cy += SEGMENT_SPACING) {
      lane = Math.max(road.left + 50, Math.min(road.right - 50, lane + (rng() * 2 - 1) * 160));
      for (let k = 0; k < 4; k++) segments.push({ kind: 'coin', y: cy + 50 + k * 45, x: lane });
    }
  }

  const meteors: MeteorDef[] = [];
  if (event === 'meteors') {
    for (let my = FIRST_SEGMENT_Y + 200; my < finishY - 200; my += 260 + rng() * 160) {
      meteors.push({ y: Math.round(my), x: Math.round(road.left + 40 + rng() * (roadW - 80)) });
    }
    par = Math.round(par * Math.pow(0.97, meteors.length));
  }

  return {
    level,
    segments,
    finishY,
    ladder: buildLadder(par),
    par,
    difficulty: diff,
    hard,
    biome: biome.id,
    event,
    meteors,
    boss,
  };
}

/** Shield and clone from level 3, flamethrower from 6, giant from 9. */
function pickPower(level: number, roll: number): PowerType {
  const pool: PowerType[] = ['shield', 'clone'];
  if (level >= 6) pool.push('flame');
  if (level >= 9) pool.push('giant');
  return pool[Math.floor(roll * pool.length)];
}

/** Enemy types unlock as levels go up: brutes at 4, runners at 7, shooters at 10. */
function pickEnemy(level: number, roll: number): EnemyType {
  const pool: EnemyType[] = ['soldier'];
  if (level >= 4) pool.push('brute');
  if (level >= 7) pool.push('runner');
  if (level >= 10) pool.push('shooter');
  return pool[Math.floor(roll * pool.length)];
}

function biomeHazard(kind: string, y: number, rng: () => number, diff: number, road: TrackBounds): Hazard {
  const roadW = road.right - road.left;
  const mid = (road.left + road.right) / 2;
  switch (kind) {
    case 'laser': {
      const gapW = Math.round(240 - diff * 50);
      return { kind: 'laser', y, x: mid, amp: roadW / 2 - gapW / 2 - 6, speed: 0.9 + diff * 1.1 + rng() * 0.3, phase: rng() * Math.PI * 2, gapW };
    }
    case 'lava': {
      // One wide pool hugging a side of the road.
      const w = Math.round(roadW * (0.3 + diff * 0.1));
      const x = rng() < 0.5 ? road.left : road.right - w;
      return { kind: 'lava', y, x, w, h: 150 };
    }
    case 'ice':
      return { kind: 'ice', y, h: 320, push: (rng() < 0.5 ? -1 : 1) * Math.round(110 + diff * 90) };
    case 'spinner':
      return { kind: 'spinner', y, x: mid, len: Math.round(roadW * 0.42), speed: (rng() < 0.5 ? -1 : 1) * (1.3 + diff * 1.2), phase: rng() * Math.PI };
    default:
      return { kind: 'blackhole', y, x: Math.round(mid + (rng() * 2 - 1) * roadW * 0.25), core: Math.round(34 + diff * 12), pull: 230 };
  }
}

/**
 * Step costs grow as you climb. Arriving with `par` runners (perfect gate
 * choices) reaches about x4; clearing x5 needs 1.3x par. Above x5 every step
 * costs 1.7x the one before: x20 needs ~9x par, which only crits, jackpots
 * and a strong START CROWD get you.
 */
export function buildLadder(par: number): LadderStep[] {
  const weights = LADDER_MULTS.slice(0, BASE_STEPS).map((_, i) => 1 + i * 0.3);
  const sum = weights.reduce((a, b) => a + b, 0);
  const total = par * 1.3;
  const steps: LadderStep[] = [];
  let last = 0;
  LADDER_MULTS.forEach((mult, i) => {
    const raw = i < BASE_STEPS ? (total * weights[i]) / sum : last * 1.7;
    last = raw;
    steps.push({ mult, cost: Math.max(1, Math.round(raw)) });
  });
  return steps;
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
