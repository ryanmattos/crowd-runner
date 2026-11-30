/**
 * Meta-progression: coin rewards, upgrades and skins. Pure data and math, no
 * Phaser, so `npm run balance` can simulate the economy without a browser.
 */

import { fmt, fmtMult } from '../util/format';

// ---- player level -----------------------------------------------------------

/** XP needed to go from player level `pl` to `pl + 1`. */
export function xpToNext(pl: number): number {
  return Math.round(80 * Math.pow(pl, 1.5));
}

/** Player level for a lifetime XP total, plus progress into the current level. */
export function playerLevelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = Math.max(0, xp);
  while (left >= xpToNext(level) && level < 999) {
    left -= xpToNext(level);
    level++;
  }
  return { level, into: left, need: xpToNext(level) };
}

/** XP for a cleared level; a higher ladder step pays more. */
export function winXp(level: number, ladderMult: number): number {
  return Math.round((20 + 4 * level) * (1 + ladderMult / 5));
}

export function lossXp(level: number, progress: number): number {
  return Math.round((20 + 4 * level) * 0.3 * Math.max(0, Math.min(1, progress)));
}

/** Each player level adds 8% to the starting crowd. */
export function levelCrowdMultiplier(pl: number): number {
  return 1 + 0.08 * (pl - 1);
}

/** Each player level adds 5% to coins. */
export function levelCoinMultiplier(pl: number): number {
  return 1 + 0.05 * (pl - 1);
}

// ---- coins ------------------------------------------------------------------

/** Coins for clearing `level` at x1, before the ladder and upgrades. Grows ~6% a level. */
export function baseCoins(level: number): number {
  return Math.round((10 + 3 * level) * Math.pow(1.06, level - 1));
}

/** Coins for a cleared level: base × ladder multiplier × coin upgrade × player level. */
export function winCoins(level: number, ladderMult: number, coinLevel: number, playerLevel = 1): number {
  return Math.round(baseCoins(level) * ladderMult * coinMultiplier(coinLevel) * levelCoinMultiplier(playerLevel));
}

/** Value of one GOLD RUSH coin picked up on the road (before the coin perk). */
export function roadCoinValue(level: number): number {
  return Math.max(1, Math.round(baseCoins(level) * 0.08));
}

/** Boss chest: 3x to 8x the level's base coins (RNG at open time). */
export function chestCoins(level: number, roll: number): number {
  return Math.round(baseCoins(level) * (3 + roll * 5));
}

/**
 * Small consolation on a loss, scaled by how far the crowd got (0..1), so a
 * bad run still moves the next upgrade a little closer.
 */
export function lossCoins(level: number, progress: number, coinLevel: number, playerLevel = 1): number {
  const p = Math.max(0, Math.min(1, progress));
  return Math.round(baseCoins(level) * 0.4 * p * coinMultiplier(coinLevel) * levelCoinMultiplier(playerLevel));
}

// ---- upgrades (perks) -------------------------------------------------------

export type UpgradeId = 'start' | 'coins' | 'critChance' | 'critPower' | 'luck';
export const UPGRADE_IDS: UpgradeId[] = ['start', 'critChance', 'critPower', 'luck', 'coins'];

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** One-line explanation shown in the shop. */
  blurb: string;
  maxLevel: number;
  baseCost: number;
  costGrowth: number;
  /** Player level needed before the perk shows up in the shop. */
  unlockAt: number;
  /** Short text for the effect at a given level, e.g. "+15". */
  effect: (level: number) => string;
}

/**
 * Perks scale like an idle game: costs grow exponentially, and so do the
 * effects that matter most (starting crowd, coins), so every purchase is a
 * jump you can feel on the next run.
 */
export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  start: {
    id: 'start',
    name: 'START CROWD',
    blurb: 'More runners at the start line',
    maxLevel: 40,
    baseCost: 50,
    costGrowth: 1.4,
    unlockAt: 1,
    effect: (l) => `+${fmt(startBonus(l))}`,
  },
  critChance: {
    id: 'critChance',
    name: 'CRIT CHANCE',
    blurb: 'Good gates can CRIT',
    maxLevel: 15,
    baseCost: 100,
    costGrowth: 1.55,
    unlockAt: 2,
    effect: (l) => `${Math.round(critChance(l) * 100)}%`,
  },
  critPower: {
    id: 'critPower',
    name: 'CRIT POWER',
    blurb: 'Crits multiply the gain',
    maxLevel: 12,
    baseCost: 140,
    costGrowth: 1.55,
    unlockAt: 3,
    effect: (l) => `x${fmtMult(critPower(l))}`,
  },
  luck: {
    id: 'luck',
    name: 'LUCK',
    blurb: 'Better ? gates, more JACKPOTS',
    maxLevel: 20,
    baseCost: 180,
    costGrowth: 1.5,
    unlockAt: 5,
    effect: (l) => `${fmtMult(jackpotChance(l) * 100)}% JP`,
  },
  coins: {
    id: 'coins',
    name: 'COIN BONUS',
    blurb: 'Every coin is worth more',
    maxLevel: 30,
    baseCost: 80,
    costGrowth: 1.45,
    unlockAt: 1,
    effect: (l) => `x${fmtMult(coinMultiplier(l))}`,
  },
};

/** Price of buying level `current + 1`, or null when maxed. */
export function upgradeCost(id: UpgradeId, current: number): number | null {
  const u = UPGRADES[id];
  if (current >= u.maxLevel) return null;
  const raw = u.baseCost * Math.pow(u.costGrowth, current);
  // Round to a "nice" number: steps of 5 below 100, else 2 significant digits.
  const step = raw < 100 ? 5 : Math.pow(10, Math.floor(Math.log10(raw)) - 1);
  return Math.round(raw / step) * step;
}

/** Extra starting runners. Exponential, so late levels start in the thousands. */
export function startBonus(level: number): number {
  return level <= 0 ? 0 : Math.round(5 * level * Math.pow(1.16, level));
}

/** Starting crowd for a run, with the START CROWD perk and the player level. */
export function startCrowd(startLevel: number, playerLevel: number, base = 10): number {
  return Math.round((base + startBonus(startLevel)) * levelCrowdMultiplier(playerLevel));
}

export function coinMultiplier(level: number): number {
  return Math.round(Math.pow(1.08, level) * 100) / 100;
}

/** Chance that a good gate crits. 5% even before buying the perk. */
export function critChance(level: number): number {
  return 0.05 + 0.02 * level;
}

/** How much a crit multiplies the gate's gain. */
export function critPower(level: number): number {
  return 2 + 0.25 * level;
}

/** Chance a "?" gate turns into the JACKPOT. */
export function jackpotChance(luck: number): number {
  return 0.01 + 0.005 * luck;
}

export const JACKPOT_MULT = 50;

export interface MysteryOutcome {
  op: 'x' | '÷';
  value: number;
  jackpot: boolean;
}

/**
 * What a "?" gate turns into. Mostly good, sometimes cruel; LUCK shifts the
 * odds toward the big multipliers and raises the JACKPOT chance.
 */
export function rollMystery(rng: () => number, luck: number): MysteryOutcome {
  if (rng() < jackpotChance(luck)) return { op: 'x', value: JACKPOT_MULT, jackpot: true };
  const table: [MysteryOutcome['op'], number, number][] = [
    ['÷', 3, Math.max(2, 10 - 0.4 * luck)],
    ['÷', 2, Math.max(3, 14 - 0.5 * luck)],
    ['x', 2, 26],
    ['x', 3, 20 + 0.5 * luck],
    ['x', 5, 10 + 0.5 * luck],
    ['x', 10, 4 + 0.4 * luck],
  ];
  const total = table.reduce((a, t) => a + t[2], 0);
  let r = rng() * total;
  for (const [op, value, w] of table) {
    r -= w;
    if (r < 0) return { op, value, jackpot: false };
  }
  return { op: 'x', value: 2, jackpot: false };
}

// ---- skins ------------------------------------------------------------------

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RARITY: Record<Rarity, { name: string; color: number; css: string; weight: number }> = {
  common: { name: 'COMMON', color: 0x9aa4b8, css: '#c3cad8', weight: 55 },
  rare: { name: 'RARE', color: 0x3ea6ff, css: '#5cb8ff', weight: 30 },
  epic: { name: 'EPIC', color: 0xb44bff, css: '#cf8aff', weight: 12 },
  legendary: { name: 'LEGENDARY', color: 0xffb000, css: '#ffd23f', weight: 3 },
};

/** Passive bonuses a skin gives during a run. All optional. */
export interface SkinAbility {
  /** Starting crowd multiplier. */
  start?: number;
  /** XP multiplier. */
  xp?: number;
  /** Coin multiplier. */
  coins?: number;
  /** Added crit chance (0.1 = +10%). */
  crit?: number;
  /** Added LUCK perk levels. */
  luck?: number;
  /** Share of a beaten enemy group that joins your crowd. */
  convert?: number;
  /** Chance a runner survives a hole or lava. */
  holeSafe?: number;
  /** Power-up active at the start of every run ('random' picks one). */
  power?: 'shield' | 'clone' | 'random';
}

export interface SkinDef {
  id: string;
  name: string;
  rarity: Rarity;
  color: number;
  /** Runner texture: body shape. */
  shape: 'runner' | 'runner_ninja' | 'runner_robot' | 'runner_zombie' | 'runner_ghost' | 'runner_king';
  /** Particle trail behind the crowd (epic and legendary). */
  trail?: number;
  ability: SkinAbility;
  /** Short ability text for the shop. */
  perk: string;
  /** Coin price; 0 = free. Ignored when `ads` is set or `chestOnly`. */
  price: number;
  /** Unlocked by watching this many rewarded ads instead of paying. */
  ads?: number;
  /** Only found in chests. */
  chestOnly?: boolean;
}

export const SKINS: SkinDef[] = [
  { id: 'classic', name: 'CLASSIC', rarity: 'common', color: 0x3ee6ff, shape: 'runner', ability: {}, perk: 'No bonus', price: 0 },
  { id: 'lime', name: 'LIME', rarity: 'common', color: 0x9dff3e, shape: 'runner', ability: { start: 1.15 }, perk: '+15% start crowd', price: 300 },
  { id: 'bubblegum', name: 'BUBBLEGUM', rarity: 'common', color: 0xff7ad9, shape: 'runner', ability: { xp: 1.25 }, perk: '+25% XP', price: 700 },
  { id: 'sunset', name: 'SUNSET', rarity: 'rare', color: 0xff9a3e, shape: 'runner', ability: { power: 'clone' }, perk: 'Starts with CLONE x2', price: 0, ads: 3 },
  { id: 'ninja', name: 'NINJA', rarity: 'rare', color: 0x6a7095, shape: 'runner_ninja', ability: { crit: 0.1 }, perk: '+10% crit chance', price: 2500 },
  { id: 'robot', name: 'ROBOT', rarity: 'rare', color: 0xb8c4d6, shape: 'runner_robot', ability: { power: 'shield' }, perk: 'Starts with SHIELD', price: 0, chestOnly: true },
  { id: 'zombie', name: 'ZOMBIE', rarity: 'epic', color: 0x7fc65a, shape: 'runner_zombie', trail: 0x7dff3a, ability: { convert: 0.25 }, perk: '25% of beaten foes join', price: 0, chestOnly: true },
  { id: 'ghost', name: 'GHOST', rarity: 'epic', color: 0xf2f2ff, shape: 'runner_ghost', trail: 0xc9d4ff, ability: { holeSafe: 0.5 }, perk: 'Half float over holes', price: 9000 },
  { id: 'clover', name: 'CLOVER', rarity: 'epic', color: 0x2ee59d, shape: 'runner', trail: 0x2ee59d, ability: { luck: 5 }, perk: '+5 LUCK', price: 0, chestOnly: true },
  { id: 'gold', name: 'GOLD', rarity: 'legendary', color: 0xffd23f, shape: 'runner', trail: 0xffd23f, ability: { coins: 1.5 }, perk: '+50% coins', price: 25000 },
  { id: 'king', name: 'KING', rarity: 'legendary', color: 0xff4f7b, shape: 'runner_king', trail: 0xffd23f, ability: { power: 'random', start: 1.2 }, perk: 'Power-up + 20% crowd', price: 0, chestOnly: true },
];

export const DEFAULT_SKIN = SKINS[0].id;

export function skinById(id: string): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}

// ---- chests -------------------------------------------------------------------

/** Coin price of a shop chest; grows with the level you've reached. */
export function chestPrice(level: number): number {
  const raw = 800 * Math.pow(1.08, Math.max(0, level - 1));
  const step = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
  return Math.round(raw / step) * step;
}

export type ChestResult = { kind: 'skin'; skin: SkinDef } | { kind: 'coins'; coins: number; rarity: Rarity };

/**
 * Opens a chest: rolls a rarity (55/30/12/3), then a skin of that rarity you
 * don't own yet. If you own them all, the chest pays coins instead, worth
 * more for rarer rolls.
 */
export function openChest(owned: readonly string[], level: number, rng: () => number): ChestResult {
  const order: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
  const total = order.reduce((a, r) => a + RARITY[r].weight, 0);
  let roll = rng() * total;
  let rarity: Rarity = 'common';
  for (const r of order) {
    roll -= RARITY[r].weight;
    if (roll < 0) {
      rarity = r;
      break;
    }
  }
  const pool = SKINS.filter((k) => k.rarity === rarity && !owned.includes(k.id) && !k.ads);
  if (pool.length) return { kind: 'skin', skin: pool[Math.floor(rng() * pool.length)] };
  const mult = { common: 0.4, rare: 0.8, epic: 1.6, legendary: 4 }[rarity];
  return { kind: 'coins', coins: Math.round(chestPrice(level) * mult), rarity };
}
