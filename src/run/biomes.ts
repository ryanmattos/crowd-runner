/**
 * Biomes and level events. Pure data (no Phaser) so the level generator and
 * the balance sim can use it. The look of each biome lives in BiomeView.ts.
 */

export type BiomeId = 'neon' | 'lava' | 'ice' | 'toxic' | 'space';
/** The hazard each biome adds on top of saws and holes. */
export type BiomeHazard = 'laser' | 'lava' | 'ice' | 'spinner' | 'blackhole';
export type EventId = 'none' | 'goldRush' | 'frenzy' | 'meteors';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  hazard: BiomeHazard;
  bg: number;
  road: number;
  edge: number;
  stripe: number;
  dust: number;
  /** Title color for the intro banner. */
  title: string;
}

export const BIOMES: BiomeDef[] = [
  { id: 'neon', name: 'NEON CITY', hazard: 'laser', bg: 0x1b1035, road: 0x2b1d55, edge: 0x7a5cff, stripe: 0xffffff, dust: 0xb9a8ff, title: '#ff5cf0' },
  { id: 'lava', name: 'LAVA DESERT', hazard: 'lava', bg: 0x2a0d08, road: 0x5a2a17, edge: 0xff7a1a, stripe: 0xffd2a0, dust: 0xffb066, title: '#ff8a2a' },
  { id: 'ice', name: 'FROZEN PEAKS', hazard: 'ice', bg: 0x0c1f33, road: 0x2d5878, edge: 0x9ff3ff, stripe: 0xffffff, dust: 0xe0fbff, title: '#9ff3ff' },
  { id: 'toxic', name: 'TOXIC FOREST', hazard: 'spinner', bg: 0x0b2012, road: 0x23402a, edge: 0x7dff3a, stripe: 0xd9ffb0, dust: 0xa6ff7a, title: '#7dff3a' },
  { id: 'space', name: 'DEEP SPACE', hazard: 'blackhole', bg: 0x05040f, road: 0x1a1838, edge: 0x5ce1ff, stripe: 0x8f8cff, dust: 0x9f9cff, title: '#b8a6ff' },
];

/** The biome changes every 5 levels and cycles. */
export function biomeOf(level: number): BiomeDef {
  return BIOMES[Math.floor((level - 1) / 5) % BIOMES.length];
}

export interface EventDef {
  id: EventId;
  name: string;
  blurb: string;
  color: string;
}

export const EVENTS: Record<EventId, EventDef> = {
  none: { id: 'none', name: '', blurb: '', color: '#ffffff' },
  goldRush: { id: 'goldRush', name: 'GOLD RUSH!', blurb: 'Grab the coins on the road', color: '#ffd23f' },
  frenzy: { id: 'frenzy', name: 'FRENZY!', blurb: 'Faster, and every gate is good', color: '#2ee59d' },
  meteors: { id: 'meteors', name: 'METEOR SHOWER!', blurb: 'Dodge the shadows', color: '#ff7a1a' },
};

/**
 * Roughly one level in three gets an event, never on HARD levels, on the
 * level right after one, or before level 3. Seeded, so a level always has
 * the same event.
 */
export function eventOf(level: number, hard: boolean, roll: number): EventId {
  if (level < 3 || hard || level % 5 === 1) return 'none';
  if (roll < 0.11) return 'goldRush';
  if (roll < 0.22) return 'frenzy';
  if (roll < 0.33) return 'meteors';
  return 'none';
}
