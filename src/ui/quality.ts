import type Phaser from 'phaser';

/**
 * Picks between full and light visuals from the real frame rate.
 *
 * iPhones in Low Power Mode run web pages at 30 fps with a slowed-down chip,
 * and no page can (or should) lift that. So below about 48 fps the game drops
 * the decoration that costs the most to draw and never the gameplay. When the
 * frame rate is back it returns to full visuals, waiting longer each time in
 * case the light visuals are what made it fast.
 */

const SLOW_MS = 1000 / 48;
const FAST_MS = 1000 / 57;
const WINDOW_MS = 1000;
/** A gap this long is a pause, an ad or a hidden tab, not a slow frame. */
const GAP_MS = 250;
/** Skipped after a gap or a scene change, which are slow for other reasons. */
const SETTLE_MS = 700;

class QualityImpl {
  lite = false;
  private listeners = new Set<(lite: boolean) => void>();
  private settle = SETTLE_MS;
  private sum = 0;
  private frames = 0;
  private fastFor = 0;
  private fastNeeded = 5;

  init(game: Phaser.Game): void {
    game.events.on('prestep', () => this.frame(game.loop.rawDelta));
  }

  /** Calls `apply` now and on every change, until the scene shuts down. */
  follow(scene: Phaser.Scene, apply: (lite: boolean) => void): void {
    apply(this.lite);
    this.listeners.add(apply);
    this.settle = SETTLE_MS;
    scene.events.once('shutdown', () => this.listeners.delete(apply));
  }

  private frame(ms: number): void {
    if (ms > GAP_MS) this.settle = SETTLE_MS;
    if (this.settle > 0) {
      this.settle -= Math.min(ms, GAP_MS);
      this.sum = this.frames = 0;
      return;
    }
    this.sum += ms;
    this.frames++;
    if (this.sum < WINDOW_MS) return;
    const avg = this.sum / this.frames;
    this.sum = this.frames = 0;
    if (!this.lite) {
      if (avg > SLOW_MS) this.set(true);
      return;
    }
    this.fastFor = avg < FAST_MS ? this.fastFor + 1 : 0;
    if (this.fastFor < this.fastNeeded) return;
    this.fastNeeded *= 4;
    this.set(false);
  }

  private set(lite: boolean): void {
    this.lite = lite;
    this.fastFor = 0;
    this.listeners.forEach((cb) => cb(lite));
  }
}

export const Quality = new QualityImpl();
