import type { SaveData } from '../save/SaveManager';
import { chestPrice, openChest, playerLevelOf, skinById, UPGRADES, upgradeCost, type ChestResult, type UpgradeId } from './economy';

/**
 * Shop rules as pure functions over the save. Each returns the save patch to
 * apply, or null when the purchase isn't allowed (maxed, owned, too poor).
 */

export type SavePatch = Partial<Omit<SaveData, 'version'>>;

export function buyUpgrade(s: Readonly<SaveData>, id: UpgradeId): SavePatch | null {
  if (playerLevelOf(s.xp).level < UPGRADES[id].unlockAt) return null;
  const cost = upgradeCost(id, s.upgrades[id]);
  if (cost === null || s.coins < cost) return null;
  return { coins: s.coins - cost, upgrades: { ...s.upgrades, [id]: s.upgrades[id] + 1 } };
}

/** Buying a skin also equips it. */
export function buySkin(s: Readonly<SaveData>, id: string): SavePatch | null {
  const skin = skinById(id);
  if (skin.id !== id || s.skins.includes(id) || skin.ads || skin.chestOnly) return null;
  if (s.coins < skin.price) return null;
  return { coins: s.coins - skin.price, skins: [...s.skins, id], skin: id };
}

export function equipSkin(s: Readonly<SaveData>, id: string): SavePatch | null {
  return s.skins.includes(id) && s.skin !== id ? { skin: id } : null;
}

/** One rewarded ad watched toward an ad skin; unlocks and equips it on the last one. */
export function watchedSkinAd(s: Readonly<SaveData>, id: string): SavePatch | null {
  const skin = skinById(id);
  if (skin.id !== id || !skin.ads || s.skins.includes(id)) return null;
  const seen = (s.skinAds[id] ?? 0) + 1;
  if (seen < skin.ads) return { skinAds: { ...s.skinAds, [id]: seen } };
  const { [id]: _done, ...rest } = s.skinAds;
  return { skinAds: rest, skins: [...s.skins, id], skin: id };
}

/**
 * Opens a chest, paid with coins (`paid`) or by a rewarded ad. A new skin is
 * added and equipped; a duplicate roll pays coins.
 */
export function buyChest(s: Readonly<SaveData>, paid: boolean, rng: () => number): { patch: SavePatch; result: ChestResult } | null {
  const price = paid ? chestPrice(s.level) : 0;
  if (s.coins < price) return null;
  const result = openChest(s.skins, s.level, rng);
  const coins = s.coins - price + (result.kind === 'coins' ? result.coins : 0);
  const patch: SavePatch = result.kind === 'skin' ? { coins, skins: [...s.skins, result.skin.id], skin: result.skin.id } : { coins };
  return { patch, result };
}
