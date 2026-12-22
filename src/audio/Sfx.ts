import Phaser from 'phaser';
import { Platform } from '../platform/Platform';

/**
 * Sound effects and the background music. Everything is a recorded file in
 * public/audio (all CC0, see CREDITS.txt there): Playgama rejects sound that
 * is synthesized in code. One file covers many moments by changing its pitch
 * (`rate`) and volume.
 *
 * It all plays through Phaser's sound manager, so `game.sound.mute` and the
 * pauseAll / resumeAll in main.ts cover it.
 */

const FILES = [
  'gate', 'gate_big', 'gate_bad', 'ding', 'crit', 'hit', 'jackpot', 'coins', 'shimmer', 'power', 'level_up', 'pop', 'fall', 'clash', 'win',
  'slam', 'fanfare', 'fanfare_big', 'confetti', 'lose', 'coin', 'tap', 'whoosh', 'shoot', 'zap', 'boom', 'laser', 'knock', 'riser',
] as const;
type FileKey = (typeof FILES)[number];

const MUSIC_VOLUME = 0.22;
const SFX_VOLUME = 0.6;

const semitones = (n: number) => Math.pow(2, n / 12);

const MIN_GAP_MS: Record<string, number> = {
  pop: 35,
  fall: 45,
  clash: 40,
  tick: 30,
  coin: 45,
  shoot: 70,
  zap: 60,
  boom: 60,
  laser: 110,
  chestTap: 40,
};

class SfxImpl {
  private game: Phaser.Game | null = null;
  private last: Record<string, number> = {};
  private music: Phaser.Sound.BaseSound | null = null;

  /** Call once the game exists (after READY). */
  init(game: Phaser.Game): void {
    this.game = game;
  }

  /** Queue every file on the boot scene's loader. */
  preload(load: Phaser.Loader.LoaderPlugin): void {
    for (const key of [...FILES, 'music']) load.audio(key, `audio/${key}.mp3`);
  }

  /** Starts the looping music once; Phaser holds it until the first touch. */
  startMusic(): void {
    if (this.music || !this.game?.cache.audio.exists('music')) return;
    this.music = this.game.sound.add('music', { loop: true, volume: MUSIC_VOLUME });
    this.music.play();
  }

  // ---- the sound palette ---------------------------------------------------

  /** Good gate. `power` 0..1 raises the pitch; big gains get their own sound. */
  gateGood(power: number): void {
    if (!this.ready('gate')) return;
    this.play(power > 0.6 ? 'gate_big' : 'gate', 0.8, 1 + power * 0.3);
  }

  /** Bad gate: a short, sad falling sound. */
  gateBad(): void {
    if (!this.ready('gate')) return;
    this.play('gate_bad', 0.7);
  }

  /** Streak of good gates: a sparkle that climbs with the streak. */
  combo(streak: number): void {
    if (!this.ready('combo')) return;
    this.play('ding', 0.45, semitones(Math.min(streak, 10)), 0.12);
  }

  /** Gate crit: a hit with a bright sparkle. `power` 0..1. */
  crit(power: number): void {
    if (!this.ready('crit')) return;
    this.play('hit', 0.6);
    this.play('crit', 0.8, 1 + power * 0.25, 0.03);
  }

  /** JACKPOT: a fanfare, pouring coins and a long shimmer. */
  jackpot(): void {
    if (!this.ready('jackpot')) return;
    this.play('jackpot', 0.9);
    this.play('coins', 0.7, 1, 0.3);
    this.play('shimmer', 0.7, 1, 0.45);
  }

  /** Power-up picked up: a quick rising zap. */
  powerUp(): void {
    if (!this.ready('power')) return;
    this.play('power', 0.7, 1.25);
  }

  /** Player level up on the result screen. */
  levelUp(): void {
    if (!this.ready('levelup')) return;
    this.play('level_up', 0.9);
    this.play('shimmer', 0.5, 1.1, 0.35);
  }

  /** A runner hit by a saw. Throttled, so a big hit is a crunch, not a wall. */
  pop(): void {
    if (!this.ready('pop')) return;
    this.play('pop', 0.35, Phaser.Math.FloatBetween(0.85, 1.25));
  }

  /** A runner falling into a hole. */
  fall(): void {
    if (!this.ready('fall')) return;
    this.play('fall', 0.45, Phaser.Math.FloatBetween(0.6, 0.9));
  }

  /** One tick of a crowd-vs-crowd fight. */
  clash(): void {
    if (!this.ready('clash')) return;
    this.play('clash', 0.6, Phaser.Math.FloatBetween(0.8, 1.2));
  }

  /** Our crowd won the fight. */
  battleWin(): void {
    if (!this.ready('win')) return;
    this.play('slam', 0.7);
    this.play('win', 0.8, 1, 0.05);
  }

  /** Ladder step `i`: every step is a semitone-ish higher, so climbing sings. */
  ladderStep(i: number): void {
    if (!this.ready('step')) return;
    this.play('gate', 0.75, semitones(i * 2));
  }

  /** End of the ladder. Bigger multiplier, longer fanfare. */
  fanfare(mult: number): void {
    if (!this.ready('fanfare')) return;
    this.play(mult >= 5 ? 'fanfare_big' : 'fanfare', 1);
    this.play('confetti', 0.6, 1, 0.1);
  }

  lose(): void {
    if (!this.ready('lose')) return;
    this.play('lose', 0.9);
  }

  /** Coin counting up on the result screen. */
  coin(pitch = 0): void {
    if (!this.ready('coin')) return;
    this.play('coin', 0.35, 1 + pitch * 0.4);
  }

  tap(): void {
    if (!this.ready('tap')) return;
    this.play('tap', 0.7);
  }

  /** Fast filtered noise rising: used for "something big is coming". */
  whoosh(): void {
    if (!this.ready('whoosh')) return;
    this.play('whoosh', 0.6);
  }

  /** Blaster bolt: a soft, quick pew. Throttled so a volley stays light. */
  shoot(): void {
    if (!this.ready('shoot')) return;
    this.play('shoot', 0.12, Phaser.Math.FloatBetween(0.95, 1.15));
  }

  /** Tesla chain: crackle. */
  zap(): void {
    if (!this.ready('zap')) return;
    this.play('zap', 0.4, Phaser.Math.FloatBetween(0.9, 1.2));
  }

  /** Rocket impact: low thump plus noise. */
  boom(): void {
    if (!this.ready('boom')) return;
    this.play('boom', 0.7, Phaser.Math.FloatBetween(0.95, 1.1));
  }

  /** Laser beam hum while it's hitting something. */
  laser(): void {
    if (!this.ready('laser')) return;
    this.play('laser', 0.12);
  }

  /** Chest being tapped open: each tap `i` (0..2) knocks harder and higher. */
  chestTap(i: number): void {
    if (!this.ready('chestTap')) return;
    this.play('knock', 0.9, 1 + i * 0.12);
    this.play('ding', 0.4, semitones(i * 4), 0.03);
  }

  /** Rising shimmer before the reveal. */
  riser(): void {
    if (!this.ready('riser')) return;
    this.play('riser', 0.8, 1.6);
  }

  // ---- plumbing ------------------------------------------------------------

  /** False when muted, paused, not unlocked yet, or the same sound just played. */
  private ready(key: string): boolean {
    const sound = this.game?.sound;
    if (!sound || sound.locked || sound.mute || Platform.isPaused || !Platform.isAudioEnabled()) return false;
    const now = performance.now();
    const gap = MIN_GAP_MS[key] ?? 0;
    if (now - (this.last[key] ?? -1e9) < gap) return false;
    this.last[key] = now;
    return true;
  }

  /** `rate` changes pitch and speed together; `delay` is in seconds. */
  private play(key: FileKey, volume: number, rate = 1, delay = 0): void {
    // A file that failed to load must never break the game.
    if (this.game?.cache.audio.exists(key)) this.game.sound.play(key, { volume: volume * SFX_VOLUME, rate, delay });
  }
}

export const Sfx = new SfxImpl();

if (import.meta.env.DEV) (window as unknown as { __sfx: SfxImpl }).__sfx = Sfx;
