/**
 * Meta-progression: coin rewards, upgrades and skins. Pure data and math, no
 * Phaser, so `npm run balance` can simulate the economy without a browser.
 */

// ---- coins ------------------------------------------------------------------

/** Coins for clearing `level` at x1, before the ladder and upgrades. */
export function baseCoins(level: number): number {
  return 10 + 3 * level;
}

/** Coins for a cleared level: base × ladder multiplier × coin upgrade. */
export function winCoins(level: number, ladderMult: number, coinLevel: number): number {
  return Math.round(baseCoins(level) * ladderMult * coinMultiplier(coinLevel));
}

/**
 * Small consolation on a loss, scaled by how far the crowd got (0..1), so a
 * bad run still moves the next upgrade a little closer.
 */
export function lossCoins(level: number, progress: number, coinLevel: number): number {
  const p = Math.max(0, Math.min(1, progress));
  return Math.round(baseCoins(level) * 0.4 * p * coinMultiplier(coinLevel));
}

// ---- upgrades ---------------------------------------------------------------

export type UpgradeId = 'start' | 'coins';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  maxLevel: number;
  baseCost: number;
  costGrowth: number;
  /** Short text for the effect at a given level, e.g. "+15". */
  effect: (level: number) => string;
}

export const START_PER_LEVEL = 5;
export const COIN_BONUS_PER_LEVEL = 0.1;

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  start: {
    id: 'start',
    name: 'START CROWD',
    maxLevel: 10,
    baseCost: 60,
    costGrowth: 1.55,
    effect: (l) => `+${l * START_PER_LEVEL}`,
  },
  coins: {
    id: 'coins',
    name: 'COIN BONUS',
    maxLevel: 15,
    baseCost: 90,
    costGrowth: 1.45,
    effect: (l) => `+${Math.round(l * COIN_BONUS_PER_LEVEL * 100)}%`,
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

export function startBonus(level: number): number {
  return level * START_PER_LEVEL;
}

export function coinMultiplier(level: number): number {
  return 1 + level * COIN_BONUS_PER_LEVEL;
}

// ---- skins ------------------------------------------------------------------

export interface SkinDef {
  id: string;
  name: string;
  color: number;
  /** Coin price; 0 = free. Ignored when `ads` is set. */
  price: number;
  /** Unlocked by watching this many rewarded ads instead of paying. */
  ads?: number;
}

export const SKINS: SkinDef[] = [
  { id: 'classic', name: 'CLASSIC', color: 0x3ee6ff, price: 0 },
  { id: 'lime', name: 'LIME', color: 0x9dff3e, price: 250 },
  { id: 'bubblegum', name: 'BUBBLEGUM', color: 0xff7ad9, price: 600 },
  { id: 'sunset', name: 'SUNSET', color: 0xff9a3e, ads: 3, price: 0 },
  { id: 'ghost', name: 'GHOST', color: 0xf2f2ff, price: 1500 },
  { id: 'gold', name: 'GOLD', color: 0xffd23f, price: 4000 },
];

export const DEFAULT_SKIN = SKINS[0].id;

export function skinById(id: string): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}
