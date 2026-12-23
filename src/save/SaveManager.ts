import { DEFAULT_SKIN, SKINS, UPGRADES, UPGRADE_IDS, type UpgradeId } from '../meta/economy';
import { Platform } from '../platform/Platform';

/**
 * Versioned save data. Every stored blob carries a `version` field so older
 * saves can always be migrated forward (Playables requires the game to accept
 * any previous save version). Bump SAVE_VERSION and add a step to `migrate`
 * whenever the shape changes. Keep the JSON well under 500 KiB.
 */

export const SAVE_VERSION = 5;

export interface SaveData {
  version: number;
  coins: number;
  bestScore: number;
  level: number;
  /** Lifetime XP; the player level is derived from it (see playerLevelOf). */
  xp: number;
  /** Bought level of each upgrade. */
  upgrades: Record<UpgradeId, number>;
  /** Owned skin ids. */
  skins: string[];
  /** Equipped skin id. */
  skin: string;
  /** Rewarded ads watched so far toward each ad-unlocked skin. */
  skinAds: Record<string, number>;
  /** Player turned the sound off with the in-game button. */
  muted: boolean;
  /** Levels won since the last interstitial ad. */
  winsSinceAd: number;
}

function defaults(): SaveData {
  return {
    version: SAVE_VERSION,
    coins: 0,
    bestScore: 0,
    level: 1,
    xp: 0,
    upgrades: { start: 0, coins: 0, critChance: 0, critPower: 0, luck: 0 },
    skins: [DEFAULT_SKIN],
    skin: DEFAULT_SKIN,
    skinAds: {},
    muted: false,
    winsSinceAd: 0,
  };
}

type AnySave = Record<string, unknown> & { version?: number };

function migrate(raw: AnySave): SaveData {
  const data: AnySave = { ...raw };
  const from = typeof data.version === 'number' ? data.version : 0;

  // v0 -> v1: unversioned blob from early builds.
  if (from < 1) {
    data.version = 1;
  }
  // v1 -> v2: upgrades and skins. Defaults below fill the new fields.
  if (from < 2) {
    data.version = 2;
  }
  // v2 -> v3: player XP and the crit / luck perks. Old START CROWD and COIN
  // BONUS levels carry over as-is (the new curves only give more per level);
  // XP starts from what the reached level would have earned.
  if (from < 3) {
    const lvl = typeof data.level === 'number' ? data.level : 1;
    let xp = 0;
    for (let l = 1; l < lvl; l++) xp += 20 + 4 * l;
    data.xp = xp;
    data.version = 3;
  }
  // v3 -> v4: mute button. The default below fills it.
  // v4 -> v5: wins since the last interstitial. The default below fills it.
  // Future: if (from < 6) { ...; data.version = 6; }

  return sanitize({ ...defaults(), ...data, version: SAVE_VERSION } as SaveData);
}

const num = (v: unknown, min: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : fallback;

/** Clamps every field to something the game can use, whatever was stored. */
function sanitize(d: SaveData): SaveData {
  const known = new Set(SKINS.map((s) => s.id));
  const up = (d.upgrades ?? {}) as Partial<Record<UpgradeId, unknown>>;
  const skins = Array.isArray(d.skins) ? d.skins.filter((id) => known.has(id)) : [];
  if (!skins.includes(DEFAULT_SKIN)) skins.unshift(DEFAULT_SKIN);
  const skinAds: Record<string, number> = {};
  if (d.skinAds && typeof d.skinAds === 'object') {
    for (const [id, n] of Object.entries(d.skinAds)) if (known.has(id)) skinAds[id] = num(n, 0, 0);
  }
  return {
    version: SAVE_VERSION,
    coins: num(d.coins, 0, 0),
    bestScore: num(d.bestScore, 0, 0),
    level: num(d.level, 1, 1),
    xp: num(d.xp, 0, 0),
    upgrades: Object.fromEntries(
      UPGRADE_IDS.map((id) => [id, Math.min(UPGRADES[id].maxLevel, num(up[id], 0, 0))]),
    ) as Record<UpgradeId, number>,
    skins: [...new Set(skins)],
    skin: skins.includes(d.skin) ? d.skin : DEFAULT_SKIN,
    skinAds,
    muted: d.muted === true,
    winsSinceAd: num(d.winsSinceAd, 0, 0),
  };
}

class SaveManagerImpl {
  private data: SaveData = defaults();
  private ready = false;
  private saveChain: Promise<void> = Promise.resolve();

  get state(): Readonly<SaveData> {
    return this.data;
  }

  /** Must complete before any save. Called from BootScene. */
  async load(): Promise<void> {
    const raw = await Platform.loadData();
    if (raw) {
      try {
        this.data = migrate(JSON.parse(raw) as AnySave);
      } catch (err) {
        console.warn('[save] corrupt save, starting fresh', err);
        this.data = defaults();
      }
    }
    this.ready = true;
  }

  /** Applies a change and persists it. Saves are serialized. */
  update(patch: Partial<Omit<SaveData, 'version'>>): Promise<void> {
    this.data = { ...this.data, ...patch, version: SAVE_VERSION };
    if (!this.ready) return Promise.resolve();
    const snapshot = JSON.stringify(this.data);
    this.saveChain = this.saveChain.then(() => Platform.saveData(snapshot));
    return this.saveChain;
  }
}

export const SaveManager = new SaveManagerImpl();
