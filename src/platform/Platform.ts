/**
 * Single entry point to the YouTube Playables SDK.
 *
 * Inside Playables every call goes to `window.ytgame`. Anywhere else (vite dev
 * server, local preview) a fallback keeps the game playable:
 *   - save data lives in localStorage
 *   - audio is always enabled
 *   - rewarded ads are granted after a short fake delay (dev only)
 *
 * Rules enforced here (from the Playables certification requirements):
 *   - loadData() must finish before the first saveData().
 *   - Pause / resume come only from the SDK. The game never listens to the
 *     Page Visibility API for this.
 *   - No network calls other than the SDK itself.
 */

type Listener<T extends unknown[] = []> = (...args: T) => void;

const LOCAL_SAVE_KEY = 'crowd-runner-save';

function sdk(): typeof ytgame | undefined {
  const yt = window.ytgame;
  return yt && yt.IN_PLAYABLES_ENV ? yt : undefined;
}

class PlatformImpl {
  private loaded = false;
  private loadPromise: Promise<string> | null = null;
  private pauseListeners: Listener[] = [];
  private resumeListeners: Listener[] = [];
  private audioListeners: Listener<[boolean]>[] = [];
  private audioEnabled = true;
  private paused = false;

  /** True when running inside YouTube Playables. */
  get inPlayables(): boolean {
    return sdk() !== undefined;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Call once, before the Phaser game is created. */
  init(): void {
    const yt = sdk();
    if (!yt) return;

    this.audioEnabled = yt.system.isAudioEnabled();
    yt.system.onAudioEnabledChange((enabled) => {
      this.audioEnabled = enabled;
      this.audioListeners.forEach((cb) => cb(enabled));
    });
    yt.system.onPause(() => this.setPaused(true));
    yt.system.onResume(() => this.setPaused(false));
  }

  // ---- lifecycle -----------------------------------------------------------

  /** First frame is on screen (loading screen visible). */
  firstFrameReady(): void {
    sdk()?.game.firstFrameReady();
  }

  /** Game is interactive. Call exactly once. */
  gameReady(): void {
    sdk()?.game.gameReady();
  }

  // ---- pause / resume ------------------------------------------------------

  onPause(cb: Listener): void {
    this.pauseListeners.push(cb);
  }

  onResume(cb: Listener): void {
    this.resumeListeners.push(cb);
  }

  /** Exposed for local testing (e.g. from the dev console). */
  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    (paused ? this.pauseListeners : this.resumeListeners).forEach((cb) => cb());
  }

  // ---- audio ---------------------------------------------------------------

  isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  onAudioEnabledChange(cb: Listener<[boolean]>): void {
    this.audioListeners.push(cb);
  }

  // ---- save data -----------------------------------------------------------

  /** Loads the raw save string. Safe to call more than once. */
  loadData(): Promise<string> {
    if (!this.loadPromise) {
      this.loadPromise = this.readRaw()
        .catch((err) => {
          console.warn('[platform] loadData failed', err);
          return '';
        })
        .then((data) => {
          this.loaded = true;
          return data;
        });
    }
    return this.loadPromise;
  }

  async saveData(data: string): Promise<void> {
    // Playables requirement: never save before the first load completed.
    if (!this.loaded) await this.loadData();

    const yt = sdk();
    try {
      if (yt) {
        await yt.game.saveData(data);
      } else {
        localStorage.setItem(LOCAL_SAVE_KEY, data);
      }
    } catch (err) {
      console.warn('[platform] saveData failed', err);
    }
  }

  private async readRaw(): Promise<string> {
    const yt = sdk();
    if (yt) return (await yt.game.loadData()) ?? '';
    try {
      return localStorage.getItem(LOCAL_SAVE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  // ---- engagement ----------------------------------------------------------

  sendScore(value: number): void {
    sdk()?.engagement.sendScore({ value: Math.floor(value) }).catch(() => {});
  }

  // ---- ads -----------------------------------------------------------------

  /**
   * Shows a rewarded ad. Resolves true only if the reward should be granted.
   * Ads reach only a subset of Playables users, so callers must handle false.
   */
  async requestRewardedAd(rewardId: string): Promise<boolean> {
    const yt = sdk();
    if (yt) {
      try {
        return await yt.ads.requestRewardedAd(rewardId);
      } catch {
        return false;
      }
    }
    if (import.meta.env.DEV) {
      console.info(`[platform] fake rewarded ad: ${rewardId}`);
      await new Promise((r) => setTimeout(r, 500));
      return true;
    }
    return false;
  }

  async requestInterstitialAd(): Promise<void> {
    const yt = sdk();
    if (!yt) return;
    try {
      await yt.ads.requestInterstitialAd();
    } catch {
      /* no ad available */
    }
  }

  logError(): void {
    sdk()?.health.logError();
  }
}

export const Platform = new PlatformImpl();

if (import.meta.env.DEV) {
  // Lets you test pause/resume locally: __platform.setPaused(true)
  (window as unknown as { __platform: PlatformImpl }).__platform = Platform;
}
