import { Platform } from '../platform/Platform';

/**
 * Versioned save data. Every stored blob carries a `version` field so older
 * saves can always be migrated forward (Playables requires the game to accept
 * any previous save version). Bump SAVE_VERSION and add a step to `migrate`
 * whenever the shape changes. Keep the JSON well under 500 KiB.
 */

export const SAVE_VERSION = 1;

export interface SaveData {
  version: number;
  coins: number;
  bestScore: number;
  level: number;
}

const DEFAULTS: SaveData = {
  version: SAVE_VERSION,
  coins: 0,
  bestScore: 0,
  level: 1,
};

type AnySave = Record<string, unknown> & { version?: number };

function migrate(raw: AnySave): SaveData {
  const data: AnySave = { ...raw };
  const from = typeof data.version === 'number' ? data.version : 0;

  // v0 -> v1: unversioned blob from early builds.
  if (from < 1) {
    data.version = 1;
  }
  // Future: if (from < 2) { ...; data.version = 2; }

  return { ...DEFAULTS, ...data, version: SAVE_VERSION } as SaveData;
}

class SaveManagerImpl {
  private data: SaveData = { ...DEFAULTS };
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
        this.data = { ...DEFAULTS };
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
