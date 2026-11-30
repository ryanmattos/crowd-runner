/** Logical resolution (portrait). Scale.FIT letterboxes on other aspect ratios. */
export const GAME_WIDTH = 540;
export const GAME_HEIGHT = 960;

export const COLORS = {
  bg: 0x1b1035,
  road: 0x2b1d55,
  roadEdge: 0x7a5cff,
  crowd: 0x3ee6ff,
  good: 0x2ee59d,
  bad: 0xff4f7b,
  text: '#ffffff',
  accent: '#ffd23f',
} as const;

export const SCENES = {
  boot: 'Boot',
  menu: 'Menu',
  run: 'Run',
  result: 'Result',
  shop: 'Shop',
} as const;

/** Rewarded ad placement ids (one per reward type). */
export const REWARD_IDS = {
  resultMultiplier: 'result_multiplier',
  shopSkin: 'shop_skin',
  shopChest: 'shop_chest',
} as const;
