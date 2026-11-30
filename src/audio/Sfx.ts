import Phaser from 'phaser';
import { Platform } from '../platform/Platform';

/**
 * Every sound effect is synthesized with Web Audio at play time: no audio
 * files to download, nothing near the Playables size limits.
 *
 * Output goes through Phaser's master mute node, so `game.sound.mute` (driven
 * by the SDK's isAudioEnabled / onAudioEnabledChange in main.ts) silences it.
 * On top of that a local gain drops to 0 while the SDK has the game paused,
 * and nothing new starts while paused or muted.
 *
 * The AudioContext is Phaser's own, which Phaser unlocks on the first touch.
 */

type Wave = OscillatorType;

interface Tone {
  freq: number;
  /** Pitch at the end of the note (glide). Defaults to freq. */
  to?: number;
  dur: number;
  type?: Wave;
  vol?: number;
  /** Seconds from now. */
  at?: number;
  attack?: number;
}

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
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last: Record<string, number> = {};

  /** Call once the game exists (after READY). */
  init(game: Phaser.Game): void {
    this.game = game;
    const ctx = this.ctx();
    if (!ctx) return;
    const mgr = game.sound as Phaser.Sound.WebAudioSoundManager;
    this.out = ctx.createGain();
    this.out.gain.value = 0.55;
    this.out.connect(mgr.destination);

    // One second of white noise, reused for every hit / whoosh.
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    Platform.onPause(() => this.setGain(0));
    Platform.onResume(() => this.setGain(0.55));
  }

  // ---- the sound palette ---------------------------------------------------

  /** Good gate. `power` 0..1 raises the pitch and adds notes for bigger gains. */
  gateGood(power: number): void {
    if (!this.ready('gate')) return;
    const base = 520 + power * 260;
    const notes = power > 0.6 ? [1, 1.25, 1.5, 2] : [1, 1.25, 1.5];
    notes.forEach((m, i) => this.tone({ freq: base * m, dur: 0.12, type: 'triangle', vol: 0.35, at: i * 0.05 }));
    this.tone({ freq: base * 2, dur: 0.25, type: 'sine', vol: 0.15, at: notes.length * 0.05 });
  }

  /** Bad gate: a short, sad downward buzz. */
  gateBad(): void {
    if (!this.ready('gate')) return;
    this.tone({ freq: 330, to: 140, dur: 0.28, type: 'sawtooth', vol: 0.18 });
    this.tone({ freq: 220, to: 110, dur: 0.3, type: 'square', vol: 0.08, at: 0.04 });
  }

  /** Streak of good gates: a sparkle that climbs with the streak. */
  combo(streak: number): void {
    if (!this.ready('combo')) return;
    const base = 880 * Math.pow(1.06, Math.min(streak, 10));
    [1, 1.5, 2].forEach((m, i) => this.tone({ freq: base * m, dur: 0.09, type: 'sine', vol: 0.18, at: 0.12 + i * 0.04 }));
  }

  /** Gate crit: a bright metallic ring with a rising sparkle. `power` 0..1. */
  crit(power: number): void {
    if (!this.ready('crit')) return;
    const base = 990 + power * 330;
    this.noiseBurst(0.12, 3000, 0.2, 6000);
    [1, 1.26, 1.5, 2, 2.52].forEach((m, i) => this.tone({ freq: base * m, dur: 0.1, type: 'square', vol: 0.09, at: i * 0.035 }));
    this.tone({ freq: base * 2, dur: 0.45, type: 'sine', vol: 0.18, at: 0.18 });
  }

  /** JACKPOT: slot-machine arpeggio, then a long shimmering chord. */
  jackpot(): void {
    if (!this.ready('jackpot')) return;
    const notes = [523, 659, 784, 1047, 784, 1047, 1319, 1568, 2093];
    notes.forEach((f, i) => this.tone({ freq: f, dur: 0.09, type: 'square', vol: 0.1, at: i * 0.055 }));
    const end = notes.length * 0.055;
    [1047, 1319, 1568, 2093].forEach((f) => this.tone({ freq: f, dur: 1.1, type: 'triangle', vol: 0.12, at: end }));
    this.noiseBurst(0.5, 4000, 0.15, 9000);
  }

  /** Power-up picked up: a quick rising zap. */
  powerUp(): void {
    if (!this.ready('power')) return;
    this.tone({ freq: 300, to: 1400, dur: 0.22, type: 'sawtooth', vol: 0.12 });
    [880, 1175, 1760].forEach((f, i) => this.tone({ freq: f, dur: 0.1, type: 'triangle', vol: 0.2, at: 0.12 + i * 0.05 }));
  }

  /** Player level up on the result screen. */
  levelUp(): void {
    if (!this.ready('levelup')) return;
    [392, 523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: 0.14, type: 'triangle', vol: 0.25, at: i * 0.07 }));
    this.tone({ freq: 1568, dur: 0.6, type: 'sine', vol: 0.15, at: 0.38 });
  }

  /** A runner hit by a saw. Throttled, so a big hit is a crunch, not a wall. */
  pop(): void {
    if (!this.ready('pop')) return;
    this.noiseBurst(0.06, 2400, 0.22);
    this.tone({ freq: Phaser.Math.Between(500, 800), to: 200, dur: 0.06, type: 'square', vol: 0.08 });
  }

  /** A runner falling into a hole. */
  fall(): void {
    if (!this.ready('fall')) return;
    this.tone({ freq: Phaser.Math.Between(700, 900), to: 160, dur: 0.3, type: 'sine', vol: 0.15 });
  }

  /** One tick of a crowd-vs-crowd fight. */
  clash(): void {
    if (!this.ready('clash')) return;
    this.noiseBurst(0.05, Phaser.Math.Between(900, 1600), 0.25);
    this.tone({ freq: Phaser.Math.Between(120, 180), dur: 0.05, type: 'square', vol: 0.12 });
  }

  /** Our crowd won the fight. */
  battleWin(): void {
    if (!this.ready('win')) return;
    this.noiseBurst(0.18, 600, 0.3);
    [523, 659, 784].forEach((f, i) => this.tone({ freq: f, dur: 0.14, type: 'triangle', vol: 0.3, at: 0.05 + i * 0.06 }));
  }

  /** Ladder step `i`: every step is a semitone-ish higher, so climbing sings. */
  ladderStep(i: number): void {
    if (!this.ready('step')) return;
    const f = 440 * Math.pow(2, (i * 2) / 12);
    this.tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.32 });
    this.tone({ freq: f * 2, dur: 0.12, type: 'sine', vol: 0.12, at: 0.03 });
  }

  /** End of the ladder. Bigger multiplier, longer fanfare. */
  fanfare(mult: number): void {
    if (!this.ready('fanfare')) return;
    const notes = [523, 659, 784, 1047, 1319, 1568].slice(0, 3 + Math.min(3, Math.floor(mult / 2)));
    notes.forEach((f, i) => this.tone({ freq: f, dur: 0.18, type: 'triangle', vol: 0.3, at: i * 0.09 }));
    const end = notes.length * 0.09;
    this.tone({ freq: notes[notes.length - 1], dur: 0.6, type: 'sine', vol: 0.22, at: end });
    this.tone({ freq: notes[notes.length - 1] * 1.5, dur: 0.6, type: 'sine', vol: 0.12, at: end });
  }

  lose(): void {
    if (!this.ready('lose')) return;
    [392, 370, 349, 262].forEach((f, i) =>
      this.tone({ freq: f, to: i === 3 ? 180 : f, dur: i === 3 ? 0.5 : 0.18, type: 'sawtooth', vol: 0.14, at: i * 0.18 }),
    );
  }

  /** Coin counting up on the result screen. */
  coin(pitch = 0): void {
    if (!this.ready('coin')) return;
    const f = 1200 + pitch * 400;
    this.tone({ freq: f, dur: 0.05, type: 'square', vol: 0.07 });
    this.tone({ freq: f * 1.5, dur: 0.12, type: 'sine', vol: 0.12, at: 0.04 });
  }

  tap(): void {
    if (!this.ready('tap')) return;
    this.tone({ freq: 660, to: 880, dur: 0.06, type: 'sine', vol: 0.2 });
  }

  /** Fast filtered noise rising: used for "something big is coming". */
  whoosh(): void {
    if (!this.ready('whoosh')) return;
    this.noiseBurst(0.3, 800, 0.18, 3200);
  }

  /** Blaster bolt: a soft, quick pew. Throttled so a volley stays light. */
  shoot(): void {
    if (!this.ready('shoot')) return;
    this.tone({ freq: Phaser.Math.Between(1300, 1500), to: 500, dur: 0.07, type: 'square', vol: 0.05 });
  }

  /** Tesla chain: crackle. */
  zap(): void {
    if (!this.ready('zap')) return;
    this.noiseBurst(0.09, 4200, 0.16, 1800);
    this.tone({ freq: 90, dur: 0.08, type: 'sawtooth', vol: 0.08 });
  }

  /** Rocket impact: low thump plus noise. */
  boom(): void {
    if (!this.ready('boom')) return;
    this.noiseBurst(0.22, 500, 0.32, 160);
    this.tone({ freq: 140, to: 45, dur: 0.22, type: 'sine', vol: 0.3 });
  }

  /** Laser beam hum while it's hitting something. */
  laser(): void {
    if (!this.ready('laser')) return;
    this.tone({ freq: 220, to: 240, dur: 0.12, type: 'sawtooth', vol: 0.035 });
  }

  /** Chest being tapped open: each tap `i` (0..2) knocks harder and higher. */
  chestTap(i: number): void {
    if (!this.ready('chestTap')) return;
    this.noiseBurst(0.08, 900 + i * 500, 0.3);
    this.tone({ freq: 200 + i * 120, to: 90, dur: 0.12, type: 'square', vol: 0.14 });
    this.tone({ freq: 660 * Math.pow(1.26, i), dur: 0.14, type: 'triangle', vol: 0.2, at: 0.03 });
  }

  /** Rising shimmer before the reveal. */
  riser(): void {
    if (!this.ready('riser')) return;
    this.noiseBurst(0.6, 600, 0.14, 5000);
    this.tone({ freq: 300, to: 1400, dur: 0.6, type: 'sine', vol: 0.12 });
  }

  // ---- plumbing ------------------------------------------------------------

  private ctx(): AudioContext | null {
    const mgr = this.game?.sound as Phaser.Sound.WebAudioSoundManager | undefined;
    return mgr && 'context' in mgr ? (mgr.context as AudioContext) : null;
  }

  /** False when muted, paused, not unlocked yet, or the same sound just played. */
  private ready(key: string): boolean {
    const ctx = this.ctx();
    if (!ctx || !this.out || ctx.state !== 'running') return false;
    if (Platform.isPaused || !Platform.isAudioEnabled() || this.game?.sound.mute) return false;
    const now = performance.now();
    const gap = MIN_GAP_MS[key] ?? 0;
    if (now - (this.last[key] ?? -1e9) < gap) return false;
    this.last[key] = now;
    return true;
  }

  private setGain(v: number): void {
    const ctx = this.ctx();
    if (ctx && this.out) this.out.gain.setTargetAtTime(v, ctx.currentTime, 0.01);
  }

  private tone({ freq, to = freq, dur, type = 'sine', vol = 0.2, at = 0, attack = 0.005 }: Tone): void {
    const ctx = this.ctx()!;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.out!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noiseBurst(dur: number, freq: number, vol: number, toFreq = freq): void {
    const ctx = this.ctx()!;
    if (!this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    if (toFreq !== freq) filter.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    filter.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.out!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
}

export const Sfx = new SfxImpl();

if (import.meta.env.DEV) (window as unknown as { __sfx: SfxImpl }).__sfx = Sfx;
