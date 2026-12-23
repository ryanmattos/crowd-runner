import type PlaygamaBridge from '@playgama/bridge';
import { EVENT_NAME, INTERSTITIAL_STATE, PLATFORM_MESSAGE, REWARDED_STATE } from '@playgama/bridge/constants';
import { PlatformImpl } from './PlatformImpl';

const SAVE_KEY = 'crowd-runner-save';
/** Give up on an ad that never opens, so the player can't get stuck. */
const AD_OPEN_TIMEOUT_MS = 12000;

type Bridge = typeof PlaygamaBridge;

/**
 * Playgama backend (Bridge SDK v2). index.html loads the SDK before the game;
 * nothing here may run before `bridge.initialize()` resolves.
 *
 * The Bridge merges every reason to pause or go silent (ad open, tab hidden,
 * host request) into one pause event and one audio event, so the game only
 * follows those two. Save data may only go through `bridge.storage`.
 */
export class PlaygamaPlatform extends PlatformImpl {
  private get bridge(): Bridge {
    return (window as unknown as { bridge: Bridge }).bridge;
  }

  override get wantsMuteButton(): boolean {
    return true;
  }

  override get rewardedSupported(): boolean {
    return this.bridge.advertisement.isRewardedSupported;
  }

  override async init(): Promise<void> {
    const b = this.bridge;
    b.engine = 'phaser';
    await b.initialize();
    this.setAudioEnabled(b.platform.isAudioEnabled);
    b.platform.on(EVENT_NAME.AUDIO_STATE_CHANGED, (enabled: unknown) => this.setAudioEnabled(enabled === true));
    b.platform.on(EVENT_NAME.PAUSE_STATE_CHANGED, (paused: unknown) => this.setPaused(paused === true));
  }

  // ---- lifecycle -----------------------------------------------------------

  override loadingProgress(percent: number): void {
    this.bridge.setGameLoadingProgress(percent);
  }

  override gameReady(): void {
    this.send(PLATFORM_MESSAGE.GAME_READY);
  }

  override levelStarted(level: number): void {
    this.send(PLATFORM_MESSAGE.LEVEL_STARTED, level);
  }

  override levelEnded(level: number, won: boolean): void {
    this.send(won ? PLATFORM_MESSAGE.LEVEL_COMPLETED : PLATFORM_MESSAGE.LEVEL_FAILED, level);
  }

  private send(message: string, level?: number): void {
    // Hosts that don't support a message may reject; the game doesn't care.
    void this.bridge.platform.sendMessage(message, level === undefined ? undefined : { level: String(level) }).catch(() => {});
  }

  // ---- save data -----------------------------------------------------------

  protected override async writeRaw(data: string): Promise<void> {
    await this.bridge.storage.set(SAVE_KEY, data);
  }

  protected override async readRaw(): Promise<string> {
    const raw = await this.bridge.storage.get(SAVE_KEY, false);
    if (raw === null || raw === undefined) return '';
    // Some hosts hand back stored JSON already parsed.
    return typeof raw === 'string' ? raw : JSON.stringify(raw);
  }

  // ---- ads -----------------------------------------------------------------

  /** Resolves once the ad is over; true only if it was watched to the end. */
  override requestRewardedAd(rewardId: string): Promise<boolean> {
    const ads = this.bridge.advertisement;
    if (!ads.isRewardedSupported) return Promise.resolve(false);
    let earned = false;
    return this.runAd(
      EVENT_NAME.REWARDED_STATE_CHANGED,
      () => ads.showRewarded(rewardId),
      () => ads.rewardedState,
      (state) => {
        if (state === REWARDED_STATE.REWARDED) earned = true;
      },
    ).then(() => earned);
  }

  override async requestInterstitialAd(): Promise<boolean> {
    const ads = this.bridge.advertisement;
    if (!ads.isInterstitialSupported) return false;
    let opened = false;
    await this.runAd(
      EVENT_NAME.INTERSTITIAL_STATE_CHANGED,
      () => ads.showInterstitial('level_end'),
      () => ads.interstitialState,
      (state) => {
        if (state === INTERSTITIAL_STATE.OPENED) opened = true;
      },
    );
    return opened;
  }

  // Both ad types share the loading/opened/closed/failed state names.
  private runAd(event: string, show: () => void, state: () => string, onState?: (state: string) => void): Promise<void> {
    const ads = this.bridge.advertisement;
    return new Promise((resolve) => {
      let timer = 0;
      const done = () => {
        clearTimeout(timer);
        ads.off(event, listen);
        resolve();
      };
      const listen = (s: unknown) => {
        onState?.(String(s));
        if (s === INTERSTITIAL_STATE.OPENED) clearTimeout(timer);
        if (s === INTERSTITIAL_STATE.CLOSED || s === INTERSTITIAL_STATE.FAILED) done();
      };
      ads.on(event, listen);
      timer = window.setTimeout(done, AD_OPEN_TIMEOUT_MS);
      show();
      // Refused on the spot (too soon after the last ad): no event will come.
      const now = state();
      if (now !== INTERSTITIAL_STATE.LOADING && now !== INTERSTITIAL_STATE.OPENED && now !== REWARDED_STATE.REWARDED) done();
    });
  }
}
