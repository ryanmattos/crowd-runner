import type { EnemyType } from './levelGen';

/**
 * In-run progression: weapons the crowd fires on its own, and the perks that
 * elite enemies drop. Pure data and math, no Phaser.
 *
 * Damage is a share of the target's starting size (an enemy group's count or
 * a boss's HP), so a weapon stays useful whether the numbers are 30 or 3M.
 */

export type WeaponType = 'blaster' | 'laser' | 'rockets' | 'tesla';
export const WEAPON_TYPES: WeaponType[] = ['blaster', 'laser', 'rockets', 'tesla'];
export const MAX_WEAPON_LV = 5;

export const WEAPONS: Record<WeaponType, { name: string; color: number; css: string }> = {
  blaster: { name: 'BLASTER', color: 0xff5cf0, css: '#ff8af4' },
  laser: { name: 'LASER', color: 0x3ef2ff, css: '#7ff7ff' },
  rockets: { name: 'ROCKETS', color: 0xff8a1f, css: '#ffb15c' },
  tesla: { name: 'TESLA', color: 0xb6ff3a, css: '#d2ff7a' },
};

export interface WeaponStats {
  /** ms between shots (laser: 0, it's a continuous beam). */
  interval: number;
  /** Share of the target's starting size per hit (laser: per second). */
  dmg: number;
  /** How far ahead of the crowd it reaches, in px. */
  range: number;
  /** Bolts per volley (blaster), chain jumps (tesla), beam width (laser), blast radius (rockets). */
  extra: number;
}

/** Bosses are tougher: weapons deal this share of their enemy damage to them. */
export const BOSS_DMG = 0.15;

export function weaponStats(type: WeaponType, lv: number): WeaponStats {
  const up = lv - 1;
  switch (type) {
    case 'blaster':
      return { interval: 420 - 35 * up, dmg: 0.06 * (1 + 0.3 * up), range: 560, extra: lv >= 5 ? 3 : lv >= 3 ? 2 : 1 };
    case 'laser':
      return { interval: 0, dmg: 0.45 * (1 + 0.35 * up), range: 620, extra: 16 + 6 * up };
    case 'rockets':
      return { interval: 1400 - 110 * up, dmg: 0.32 * (1 + 0.3 * up), range: 680, extra: 80 + 12 * up };
    case 'tesla':
      return { interval: 850 - 70 * up, dmg: 0.14 * (1 + 0.3 * up), range: 460, extra: 2 + Math.floor(lv / 2) };
  }
}

/** What an elite drops when it goes down. Shooters drop their own gun. */
export type DropType = 'might' | 'recruit' | 'swift' | 'blaster';
export const ELITE_DROP: Record<EnemyType, DropType> = {
  soldier: 'recruit',
  brute: 'might',
  runner: 'swift',
  shooter: 'blaster',
};

export const DROPS: Record<DropType, { name: string; color: number; css: string }> = {
  might: { name: 'MIGHT', color: 0xff3d6e, css: '#ff7a9a' },
  recruit: { name: 'RECRUIT', color: 0x2ee59d, css: '#6dffc0' },
  swift: { name: 'SWIFT', color: 0xffe14d, css: '#fff07a' },
  blaster: { name: 'BLASTER', color: 0xff5cf0, css: '#ff8af4' },
};

/** Each MIGHT: every runner hits 25% harder (fights and weapons). */
export const MIGHT_STEP = 0.25;
export const MIGHT_MAX = 3;
/** Each RECRUIT: this share of every beaten enemy group joins you. */
export const RECRUIT_STEP = 0.1;
export const RECRUIT_MAX = 0.5;
/** Each SWIFT: chance to dodge a hazard hit. */
export const SWIFT_STEP = 0.15;
export const SWIFT_MAX = 0.45;
