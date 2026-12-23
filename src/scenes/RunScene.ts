import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import {
  applyGate,
  generateLevel,
  levelScale,
  START_COUNT,
  type EnemyDef,
  type GateDef,
  type GateRowDef,
  type BlackHoleDef,
  type BossDef,
  type EnemyType,
  type CoinDef,
  type HoleDef,
  type IceDef,
  type LaserDef,
  type LavaDef,
  type LevelDef,
  type MeteorDef,
  type PowerDef,
  type PowerType,
  type SawDef,
  type SpinnerDef,
  type WeaponDef,
} from '../run/levelGen';
import {
  BOSS_DMG,
  DROPS,
  ELITE_DROP,
  MAX_WEAPON_LV,
  MIGHT_MAX,
  MIGHT_STEP,
  RECRUIT_MAX,
  RECRUIT_STEP,
  SWIFT_MAX,
  SWIFT_STEP,
  WEAPONS,
  weaponStats,
  type DropType,
  type WeaponType,
} from '../run/loadout';
import { biomeOf, EVENTS } from '../run/biomes';
import { BiomeView } from '../run/BiomeView';
import {
  chestCoins,
  coinMultiplier,
  critChance,
  critPower,
  lossCoins,
  lossXp,
  playerLevelOf,
  roadCoinValue,
  rollMystery,
  skinById,
  startCrowd,
  type SkinDef,
  winCoins,
  winXp,
} from '../meta/economy';
import { fmt, fmtMult } from '../util/format';
import { SaveManager } from '../save/SaveManager';
import { Sfx } from '../audio/Sfx';
import { makeMuteButton } from '../ui/MuteButton';
import { BOSS_ART, bossKey, enemyKey, heroBack, RUN_ART, runPose } from '../ui/characters';
import { fitView } from '../ui/view';
import { Platform } from '../platform/Platform';
import { addBloom, batchText, glow, gradText, setGradient } from '../ui/Fx';
import { Quality } from '../ui/quality';
import { biomeTitle } from '../ui/BiomeTitle';
import { css, shade } from '../ui/fxTextures';

/**
 * One level: drag left/right to steer the crowd through math gates, past saws
 * and holes, through red crowds that cancel out one for one, and up the
 * multiplier ladder at the end.
 *
 * The crowd stays near the bottom and the world scrolls toward it. Positions
 * along the track are in "track y" (distance ahead of the start); a thing is
 * reached when `distance >= trackY`.
 *
 * Every sprite is created in create(); nothing is created or destroyed while
 * the run is going.
 */

export interface RunResult {
  /** Crowd size at the finish line (0 on a loss). */
  count: number;
  level: number;
  won: boolean;
  /** Highest ladder step reached (1 when the crowd only crossed the finish). */
  multiplier: number;
  /** Coins earned, with the coin upgrade applied (consolation coins on a loss). */
  coins: number;
  /** Player XP earned. */
  xp: number;
  /** Biggest crowd during the run. */
  peak: number;
  crits: number;
  jackpots: number;
  /** Coins picked up on the road (GOLD RUSH), already included in `coins`. */
  roadCoins: number;
  /** Boss chest coins, already included in `coins` (0 if no boss beaten). */
  chest: number;
}

const ROAD_LEFT = 50;
const ROAD_RIGHT = GAME_WIDTH - 50;
const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
const PLAYER_Y = GAME_HEIGHT - 220;
const SPEED = 320; // px / s
const FRENZY_SPEED = 1.3;
const METEOR_LEAD = 560; // track px before impact that a meteor starts falling
const METEOR_R = 58;
const BOSS_SLAM_MS = 1300;

/** Power-up look and duration. */
const POWERS: Record<PowerType, { name: string; color: number; css: string; ms: number }> = {
  shield: { name: 'SHIELD', color: 0x5ce1ff, css: '#5ce1ff', ms: 4500 },
  clone: { name: 'CLONE x2', color: 0x2ee59d, css: '#2ee59d', ms: 6500 },
  flame: { name: 'FLAMETHROWER', color: 0xff7a1a, css: '#ff9a3c', ms: 5000 },
  giant: { name: 'GIANT', color: 0xffd23f, css: '#ffd23f', ms: 4500 },
};
const BULLETS = 14;
const BOLTS = 24;
const ELITE_GOLD = 0xffd23f;

const LADDER_SPEED = 240;
const MAX_VISIBLE = 150;
const SPACING = 9;
const FLATTEN = 0.6; // squash y for the fake top-down perspective
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/**
 * Jelly crowd. The crowd's own sideways speed squashes it into a tall oval
 * (tips at the front and back): barely visible on a nudge, full on a swipe
 * across the road, with a soft wobble when it stops. The speed comes from the
 * spring that moves the crowd, not from raw touch events, so it is smooth.
 * A squashed crowd is narrower, so a fast swipe lets it slip past a central
 * hole that the full formation can't clear. Hazards test the squashed spots.
 */
const STEER_OMEGA = 22; // how tightly the crowd follows the finger (rad/s, no overshoot)
const STEER_OMEGA_ICE = 5;
const TAP_MS = 250; // held longer than this is a drag, not a tap
const TAP_SLOP = 14; // px the finger may wander during a tap
const JELLY_MAX = 0.54; // width lost at full speed
const JELLY_FULL_SPEED = 1200; // crowd px/s that gives the full squash
const JELLY_OMEGA = 17; // wobble speed (rad/s)
const JELLY_DAMP = 0.55; // under 1 so it overshoots a little, like gelatin
const JELLY_DEPTH = 0.95; // how much longer it gets, front to back, per width lost
const GHOSTS = 40;
const STEP_H = 120;
const LADDER_GAP = 60;
const STAYERS_PER_STEP = 7;
const BATTLE_TICK_MS = 45;
/**
 * Every fight lasts the same time whatever the numbers: an enemy crowd takes
 * BATTLE_MS, a boss BOSS_FIGHT_MS. The drain speeds up toward the end
 * (ease-in), so a big number never crawls through its last few thousand.
 */
const BATTLE_MS = 1000;
const BOSS_FIGHT_MS = 2300;
const SLASHES = 12;
const RINGS = 6;
/** How each enemy type looks and moves. `unit`: people per visible sprite. */
const ENEMY_STYLE: Record<EnemyType, { color: number; unit: number; spacing: number; max: number; chaseFrom: number; chaseRate: number; label: string }> = {
  soldier: { color: COLORS.bad, unit: 1, spacing: SPACING, max: 60, chaseFrom: 420, chaseRate: 3, label: '#ffd0dc' },
  brute: { color: 0xb3243f, unit: 5, spacing: 24, max: 24, chaseFrom: 0, chaseRate: 0, label: '#ff9fb4' },
  runner: { color: 0xff9a3c, unit: 1, spacing: SPACING, max: 60, chaseFrom: 760, chaseRate: 5.5, label: '#ffd2a0' },
  shooter: { color: 0xc04bff, unit: 1, spacing: SPACING + 2, max: 30, chaseFrom: 0, chaseRate: 0, label: '#e6b8ff' },
};

const FONT = 'Arial Black, Arial, sans-serif';
const FLOATERS = 16;
const LOSS_FLUSH_S = 0.16;
const MILESTONES = [50, 100, 250, 500, 1e3, 2.5e3, 5e3, 1e4, 2.5e4, 5e4, 1e5, 2.5e5, 5e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12];
const MYSTERY_TINT = 0xa24bff;
const GOLD = 0xffd23f;
const STREAK_WORDS = ['', '', 'NICE!', 'GREAT!', 'AWESOME!', 'INSANE!', 'UNSTOPPABLE!'];

interface Scroller {
  obj: Phaser.GameObjects.Components.Transform;
  trackY: number;
}

interface GateRow {
  def: GateRowDef;
  /** Mystery panels (cycle colors until reached). */
  mystery: Phaser.GameObjects.Image[];
  used: boolean;
  panels: Phaser.GameObjects.Image[];
  labels: Phaser.GameObjects.Text[];
  glows: Phaser.GameObjects.Image[];
}

interface Saw {
  def: SawDef;
  sprite: Phaser.GameObjects.Image;
  x: number;
}

interface Laser {
  def: LaserDef;
  gapX: number;
  left: Phaser.GameObjects.Rectangle;
  right: Phaser.GameObjects.Rectangle;
  posts: Phaser.GameObjects.Image[];
}

interface Spinner {
  def: SpinnerDef;
  sprite: Phaser.GameObjects.Image;
}

interface BlackHole {
  def: BlackHoleDef;
  sprite: Phaser.GameObjects.Image;
}

interface RoadCoin {
  def: CoinDef;
  sprite: Phaser.GameObjects.Image;
  done: boolean;
}

interface Meteor {
  def: MeteorDef;
  rock: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  done: boolean;
}

interface Enemy {
  def: EnemyDef;
  count: number;
  x: number;
  sprites: Phaser.GameObjects.Image[];
  label: Phaser.GameObjects.Text;
  done: boolean;
  /** Shooters: ms until the next shot. */
  reload: number;
  elite: boolean;
  /** Fractional weapon damage not applied yet (laser ticks). */
  acc: number;
  /** Elite only: gold ring under the group and the "drops X" tag. */
  ring: Phaser.GameObjects.Image | null;
  tag: Phaser.GameObjects.Text | null;
}

interface Crate {
  def: WeaponDef;
  sprite: Phaser.GameObjects.Image;
  halo: Phaser.GameObjects.Image;
  tag: Phaser.GameObjects.Text;
  done: boolean;
}

/** Pooled projectile: blaster bolt or homing rocket. */
interface Bolt {
  img: Phaser.GameObjects.Image;
  live: boolean;
  rocket: boolean;
  target: Enemy | null;
  boss: boolean;
  vx: number;
  vy: number;
  dmg: number;
}

/** Tesla arc: a chain of points that flickers for a moment. */
interface Arc {
  pts: number[];
  life: number;
}

interface Power {
  def: PowerDef;
  sprite: Phaser.GameObjects.Image;
  done: boolean;
}

interface Bullet {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  live: boolean;
}

interface Boss {
  def: BossDef;
  hp: number;
  sprite: Phaser.GameObjects.Image;
  barBg: Phaser.GameObjects.Rectangle;
  bar: Phaser.GameObjects.Rectangle;
  /** White trail that lags behind the bar as it drops. */
  lag: Phaser.GameObjects.Rectangle;
  barGlow: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  shock: Phaser.GameObjects.Image;
  slamClock: number;
  done: boolean;
  /** Fractional weapon damage not applied yet. */
  acc: number;
}

interface Step {
  trackY: number;
  mult: number;
  cost: number;
  stayers: Phaser.GameObjects.Image[];
  band: Phaser.GameObjects.Rectangle;
}

type Phase = 'run' | 'battle' | 'boss' | 'ladder' | 'over';
type KillHow = 'pop' | 'fall' | 'burn' | 'zap';

export class RunScene extends Phaser.Scene {
  private level!: LevelDef;
  private count = START_COUNT;
  /** World y of the top of the window (0 or less). */
  private viewTop = 0;
  private crowdX = GAME_WIDTH / 2;
  private targetX = GAME_WIDTH / 2;
  private cx = GAME_WIDTH / 2;
  /** Sideways speed of the crowd (px/s). */
  private crowdVel = 0;
  /** Share of the width squashed away; dips just below 0 when it wobbles. */
  private squash = 0;
  private squashVel = 0;
  private easeRates = new Float32Array(9);
  private distance = 0;
  private elapsed = 0;
  private phase: Phase = 'run';
  private crowdColor: number = COLORS.crowd;
  private skin: SkinDef = skinById('classic');
  private trail: Phaser.GameObjects.Particles.ParticleEmitter | null = null;

  // Crowd: pooled sprites; each one eases from its current offset to its slot.
  private runners: Phaser.GameObjects.Image[] = [];
  private curX = new Float32Array(MAX_VISIBLE);
  private curY = new Float32Array(MAX_VISIBLE);
  private tgtX = new Float32Array(MAX_VISIBLE);
  private tgtY = new Float32Array(MAX_VISIBLE);
  /**
   * Last hazard that took the runners in each slot. A hazard takes a slot once:
   * the runner who steps in to refill it is safe from that same hazard, so a
   * slot sitting over a hole can't be drained frame after frame.
   */
  private slotHitBy: (object | null)[] = new Array(MAX_VISIBLE).fill(null);
  private counterText!: Phaser.GameObjects.Text;

  private scrollers: Scroller[] = [];
  private gateRows: GateRow[] = [];
  private saws: Saw[] = [];
  private holes: (HoleDef | LavaDef)[] = [];
  private lasers: Laser[] = [];
  private ices: IceDef[] = [];
  private spinners: Spinner[] = [];
  private blackHoles: BlackHole[] = [];
  private roadCoins: RoadCoin[] = [];
  private meteors: Meteor[] = [];
  private view!: BiomeView;
  private speed = SPEED;
  /** Sideways slide while on ice (px/s), 0 off ice. */
  private slide = 0;
  private coinsPicked = 0;
  private coinValue = 1;
  private bullets: Bullet[] = [];
  private boss: Boss | null = null;
  private chest = 0;
  private powers: Power[] = [];
  /** Active power-up and ms left. */
  private power: PowerType | null = null;
  private powerLeft = 0;
  private powerIcon!: Phaser.GameObjects.Image;
  private powerText!: Phaser.GameObjects.Text;
  private powerBar!: Phaser.GameObjects.Rectangle;
  private bubble!: Phaser.GameObjects.Image;
  private flames!: Phaser.GameObjects.Particles.ParticleEmitter;
  private blockClock = 0;
  private enemies: Enemy[] = [];

  // In-run loadout: weapon (levels up through crates and drops) and elite perks.
  private weapon: WeaponType | null = null;
  private weaponLv = 0;
  private weaponClock = 0;
  /** Damage per runner (MIGHT), share of beaten foes that join (RECRUIT), dodge chance (SWIFT). */
  private might = 1;
  private recruit = 0;
  private dodge = 0;
  private dodgeClock = 0;
  private crates: Crate[] = [];
  private bolts: Bolt[] = [];
  private arcs: Arc[] = [];
  private zaps!: Phaser.GameObjects.Graphics;
  private beam!: Phaser.GameObjects.Rectangle;
  private beamCore!: Phaser.GameObjects.Rectangle;
  private beamHit!: Phaser.GameObjects.Image;
  private weaponIcon!: Phaser.GameObjects.Image;
  private weaponText!: Phaser.GameObjects.Text;
  private weaponPips!: Phaser.GameObjects.Text;
  private perkText!: Phaser.GameObjects.Text;

  // Battle state.
  private battle: Enemy | null = null;
  private battleClock = 0;
  /** Fixed-time fight: total to drain, drained so far, ticks taken, length. */
  private fightTotal = 0;
  private fightDrained = 0;
  private fightTicks = 0;
  private fightMs = BATTLE_MS;
  private hitAcc = 0;
  // Battle and glow effects (pooled).
  private clashGlow!: Phaser.GameObjects.Image;
  private crowdGlow!: Phaser.GameObjects.Image;
  private slashes: Phaser.GameObjects.Image[] = [];
  private slashIdx = 0;
  private rings: Phaser.GameObjects.Image[] = [];
  private ringIdx = 0;
  private rays!: Phaser.GameObjects.Image;
  private enemyGlows = new Map<Enemy, Phaser.GameObjects.Image>();

  // Finish and ladder.
  private arrived = 0;
  private steps: Step[] = [];
  private nextStep = 0;
  private multiplier = 1;

  // Effects.
  private ghosts: Phaser.GameObjects.Image[] = [];
  private ghostIdx = 0;
  private popBlue!: Phaser.GameObjects.Particles.ParticleEmitter;
  private popRed!: Phaser.GameObjects.Particles.ParticleEmitter;
  private bigText!: Phaser.GameObjects.Text;
  private floaters: Phaser.GameObjects.Text[] = [];
  private floaterIdx = 0;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private confetti!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private hurt!: Phaser.GameObjects.Rectangle;
  private dustZone = new Phaser.Geom.Rectangle(-20, 0, 40, 4);
  private comboText!: Phaser.GameObjects.Text;
  /** The counter is showing a color other than its own. */
  private counterPainted = false;
  /** Hit-stop: while > 0 the run is frozen for a beat to sell an impact. */
  private freezeMs = 0;
  /** Good gates in a row. */
  private streak = 0;
  /** People lost to hazards since the last "-N" popup. */
  private pendingLoss = 0;
  private lossClock = 0;
  private nextMilestone = 0;
  // Meta: perks and player level for this run.
  private playerLevel = 1;
  private critLvl = 0;
  private critPowLvl = 0;
  private luckLvl = 0;
  private peak = 0;
  private crits = 0;
  private jackpots = 0;
  private flash!: Phaser.GameObjects.Rectangle;

  constructor() {
    super(SCENES.run);
  }

  create(): void {
    const save = SaveManager.state;
    this.skin = skinById(save.skin);
    this.crowdColor = this.skin.color;
    this.playerLevel = playerLevelOf(save.xp).level;
    this.critLvl = save.upgrades.critChance;
    this.critPowLvl = save.upgrades.critPower;
    this.luckLvl = save.upgrades.luck + (this.skin.ability.luck ?? 0);
    this.count = Math.round(startCrowd(save.upgrades.start, this.playerLevel, START_COUNT) * (this.skin.ability.start ?? 1));
    this.peak = this.count;
    this.crits = 0;
    this.jackpots = 0;
    this.crowdX = this.targetX = this.cx = GAME_WIDTH / 2;
    this.counterPainted = false;
    this.crowdVel = this.squash = this.squashVel = 0;
    this.distance = 0;
    this.elapsed = 0;
    this.phase = 'run';
    this.runners = [];
    this.scrollers = [];
    this.gateRows = [];
    this.saws = [];
    this.holes = [];
    this.slotHitBy.fill(null);
    this.lasers = [];
    this.ices = [];
    this.spinners = [];
    this.blackHoles = [];
    this.roadCoins = [];
    this.meteors = [];
    this.slide = 0;
    this.coinsPicked = 0;
    this.bullets = [];
    this.boss = null;
    this.chest = 0;
    this.powers = [];
    this.power = null;
    this.powerLeft = 0;
    this.blockClock = 0;
    this.enemies = [];
    this.weapon = null;
    this.weaponLv = 0;
    this.weaponClock = 0;
    this.might = 1;
    this.recruit = 0;
    this.dodge = 0;
    this.dodgeClock = 0;
    this.crates = [];
    this.bolts = [];
    this.arcs = [];
    this.battle = null;
    this.battleClock = 0;
    this.slashes = [];
    this.slashIdx = 0;
    this.rings = [];
    this.ringIdx = 0;
    this.enemyGlows = new Map();
    this.arrived = 0;
    this.steps = [];
    this.nextStep = 0;
    this.multiplier = 1;
    this.ghosts = [];
    this.ghostIdx = 0;
    this.floaters = [];
    this.floaterIdx = 0;
    this.freezeMs = 0;
    this.streak = 0;
    this.pendingLoss = 0;
    this.lossClock = 0;
    this.nextMilestone = 0;
    this.cameras.main.setZoom(1);

    // Dev-only handle for playtest scripts; stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as { __run: RunScene }).__run = this;

    this.level = generateLevel(save.level, { left: ROAD_LEFT, right: ROAD_RIGHT }, levelScale(this.count));
    this.speed = this.level.event === 'frenzy' ? SPEED * FRENZY_SPEED : SPEED;
    this.coinValue = roadCoinValue(this.level.level);

    this.view = new BiomeView(this, biomeOf(this.level.level), ROAD_LEFT, ROAD_RIGHT);
    this.buildLevel();
    this.buildCrowd();
    this.buildEffects();

    this.counterText = gradText(this, 0, 0, '0', { size: 42, top: '#ffffff', bottom: '#bdf6ff', strokeThickness: 7 }).setDepth(20);
    // Higher threshold in-game: only the hottest lights bloom, the crowd stays crisp.
    addBloom(this, 0.6, 0.8);
    while (MILESTONES[this.nextMilestone] !== undefined && MILESTONES[this.nextMilestone] <= this.count) this.nextMilestone++;

    this.add
      .text(GAME_WIDTH / 2, 40, `LEVEL ${this.level.level}${this.level.hard ? '  ·  HARD' : ''}`, {
        fontFamily: FONT,
        fontSize: '28px',
        color: this.level.hard ? '#ff4f7b' : COLORS.text,
        stroke: '#000000',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(20);

    makeMuteButton(this, GAME_WIDTH - 34, 40);
    Platform.levelStarted(this.level.level);
    if (this.level.level === 1 && save.xp === 0) this.tutorial();
    else this.introBanner();
    if (this.level.event === 'frenzy') this.speedLines();
    // Skins that start with a power-up get it once the intro banner clears.
    const startPower = this.skin.ability.power;
    if (startPower) {
      const pick: PowerType = startPower === 'random' ? Phaser.Utils.Array.GetRandom(['shield', 'clone', 'flame', 'giant'] as PowerType[]) : startPower;
      this.time.delayedCall(1200, () => this.phase === 'run' && this.activatePower(pick));
    }

    // Not p.worldX: that one also moves with the camera's zoom punches.
    const worldX = (p: Phaser.Input.Pointer) => p.x + this.cameras.main.scrollX;
    // Holding or dragging moves the crowd by as much as the finger moves, from
    // wherever it touched down, so lifting the finger and grabbing again
    // elsewhere never yanks the crowd. A quick tap sends the crowd there.
    let finger = -1;
    let lastX = 0;
    let moved = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length) return; // the sound button
      finger = p.id;
      lastX = worldX(p);
      moved = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || p.id !== finger) return;
      const dx = worldX(p) - lastX;
      lastX += dx;
      moved += Math.abs(dx);
      // Stops where the crowd does, so turning back at a wall answers at once.
      const half = Math.max(30, Math.min(ROAD_W / 2 - 20, this.crowdRadius()));
      this.targetX = Phaser.Math.Clamp(this.targetX + dx, ROAD_LEFT + half, ROAD_RIGHT - half);
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (p.id !== finger) return;
      finger = -1;
      if (moved > TAP_SLOP || p.getDuration() > TAP_MS) return;
      this.targetX = Phaser.Math.Clamp(worldX(p), ROAD_LEFT + 30, ROAD_RIGHT - 30);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);

    this.layoutCrowd();
    for (let i = 0; i < MAX_VISIBLE; i++) {
      this.curX[i] = this.tgtX[i];
      this.curY[i] = this.tgtY[i];
    }
  }

  // ---------------------------------------------------------------- building

  private screenY(trackY: number): number {
    return PLAYER_Y - trackY + this.distance;
  }

  private scroll<T extends Phaser.GameObjects.Components.Transform>(obj: T, trackY: number): T {
    this.scrollers.push({ obj, trackY });
    return obj;
  }

  /** FRENZY: white streaks rushing past sell the extra speed. */
  private speedLines(): void {
    this.add
      .particles(0, 0, 'dot', {
        speedY: { min: 1100, max: 1600 },
        scaleX: 0.18,
        scaleY: { min: 3, max: 5 },
        alpha: { start: 0.5, end: 0 },
        lifespan: 700,
        frequency: 30,
        tint: 0xffffff,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(0, -40, GAME_WIDTH, 10), quantity: 1 } as Phaser.Types.GameObjects.Particles.EmitZoneData,
      })
      .setDepth(12);
  }

  /** Biome name (and the level's event) slam in at the start, then fade. */
  private introBanner(): void {
    const biome = this.view.biome;
    const ev = EVENTS[this.level.event];
    // The biome name is dressed in its biome (dripping lava, icicles, slime...).
    const lines: (Phaser.GameObjects.Text | Phaser.GameObjects.Container)[] = [biomeTitle(this, GAME_WIDTH / 2, 330, biome, 46).setDepth(30).setScale(0.3).setAlpha(0)];
    const mk = (y: number, text: string, size: number, color: string) => {
      const t = this.add
        .text(GAME_WIDTH / 2, y, text, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: '#000000', strokeThickness: 7 })
        .setOrigin(0.5)
        .setDepth(30)
        .setScale(0.3)
        .setAlpha(0);
      lines.push(t);
    };
    if (ev.id !== 'none') {
      mk(418, ev.name, 40, ev.color);
      mk(462, ev.blurb, 24, '#ffffff');
    }
    lines.forEach((t, i) => {
      this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 260, delay: 120 + i * 140, ease: 'Back.Out' });
      this.tweens.add({ targets: t, alpha: 0, y: t.y - 30, delay: 2300 + i * 80, duration: 300, onComplete: () => t.destroy() });
    });
    if (ev.id !== 'none') this.time.delayedCall(260, () => Sfx.whoosh());
  }

  /**
   * First run ever: a hand shows the drag until the player does it, then an
   * arrow points at the better gate of the first row.
   */
  private tutorial(): void {
    const y = PLAYER_Y + 130;
    const style = { fontFamily: FONT, fontSize: '34px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 };
    const track = this.add.rectangle(GAME_WIDTH / 2, y - 26, 240, 8, 0xffffff, 0.35);
    const hand = this.add.image(GAME_WIDTH / 2 - 110, y, 'hand');
    const label = this.add.text(GAME_WIDTH / 2, y + 62, 'DRAG TO MOVE', style).setOrigin(0.5);
    const drag = [track, hand, label].map((o) => o.setDepth(45));
    this.tweens.add({ targets: hand, x: GAME_WIDTH / 2 + 110, duration: 750, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const row = this.gateRows[0];
    const worth = (g: GateDef) => (g.op === 'x' ? 100 : g.op === '+' ? 50 : g.op === '?' ? 0 : -100) + g.value;
    const best = worth(row.def.left) >= worth(row.def.right) ? ROAD_LEFT + ROAD_W / 4 : ROAD_RIGHT - ROAD_W / 4;
    const arrow = this.scroll(this.add.image(best, 0, 'icon_next').setAngle(90).setScale(1.8).setTint(COLORS.good).setDepth(45), row.def.y + 95);
    this.tweens.add({ targets: arrow, scale: 2.4, duration: 350, yoyo: true, repeat: -1 });

    let moved = 0;
    let last = this.targetX;
    const watch = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        moved += Math.abs(this.targetX - last);
        last = this.targetX;
        if (moved > 80 && hand.active) {
          this.tweens.killTweensOf(hand);
          track.destroy();
          hand.destroy();
          label.setText('GROW YOUR CROWD!');
        }
        if (!row.used) return;
        watch.remove();
        arrow.setVisible(false);
        this.tweens.add({ targets: drag.filter((o) => o.active), alpha: 0, duration: 250 });
      },
    });
  }

  private buildLevel(): void {
    for (const seg of this.level.segments) {
      switch (seg.kind) {
        case 'gates':
          this.makeGateRow(seg);
          break;
        case 'saw':
          this.makeSaw(seg);
          break;
        case 'hole':
          this.makeHole(seg);
          break;
        case 'enemy':
          this.makeEnemy(seg);
          break;
        case 'laser':
          this.makeLaser(seg);
          break;
        case 'lava':
          this.makeLava(seg);
          break;
        case 'ice':
          this.makeIce(seg);
          break;
        case 'spinner':
          this.spinners.push({ def: seg, sprite: this.scroll(this.add.image(seg.x, 0, 'spinner').setDisplaySize(seg.len * 2, 26).setDepth(8), seg.y) });
          break;
        case 'blackhole':
          this.blackHoles.push({ def: seg, sprite: this.scroll(this.add.image(seg.x, 0, 'blackhole').setDepth(1), seg.y) });
          break;
        case 'power': {
          const halo = this.scroll(glow(this, seg.x, 0, POWERS[seg.type].color, 150, 0.8).setDepth(8), seg.y);
          const sprite = this.scroll(this.add.image(seg.x, 0, `power_${seg.type}`).setDepth(9), seg.y);
          this.tweens.add({ targets: sprite, scale: 1.15, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
          this.tweens.add({ targets: halo, alpha: 0.4, scale: halo.scale * 1.3, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
          sprite.setData('halo', halo);
          this.powers.push({ def: seg, sprite, done: false });
          break;
        }
        case 'weapon':
          this.makeCrate(seg);
          break;
        case 'coin':
          this.roadCoins.push({ def: seg, sprite: this.scroll(this.add.image(seg.x, 0, 'coin').setDepth(5), seg.y), done: false });
          break;
      }
    }
    if (this.level.boss) this.makeBoss(this.level.boss);
    for (let i = 0; i < BULLETS; i++) {
      const img = this.add.image(0, 0, 'dot').setTint(0xff5cf0).setScale(1.3).setBlendMode(Phaser.BlendModes.ADD).setDepth(10).setVisible(false);
      this.bullets.push({ img, vx: 0, vy: 0, live: false });
    }
    for (let i = 0; i < BOLTS; i++) {
      const img = this.add.image(0, 0, 'dot').setBlendMode(Phaser.BlendModes.ADD).setDepth(10).setVisible(false);
      this.bolts.push({ img, live: false, rocket: false, target: null, boss: false, vx: 0, vy: 0, dmg: 0 });
    }
    for (const m of this.level.meteors) {
      const ring = this.scroll(this.add.image(m.x, 0, 'ring').setTint(0xff4f2a).setAlpha(0).setScale(METEOR_R / 32, (METEOR_R / 32) * FLATTEN).setDepth(1), m.y);
      const rock = this.add.image(m.x, -100, 'meteor').setVisible(false).setDepth(11).setScale(1.4);
      this.meteors.push({ def: m, rock, ring, done: false });
    }
    this.makeLadder();
  }

  private makeGateRow(def: GateRowDef): void {
    const half = ROAD_W / 2;
    const row: GateRow = { def, used: false, panels: [], labels: [], mystery: [], glows: [] };
    [def.left, def.right].forEach((g: GateDef, i) => {
      const x = ROAD_LEFT + half * i + half / 2;
      const mystery = g.op === '?';
      const good = g.op === '+' || g.op === 'x';
      const tint = mystery ? MYSTERY_TINT : good ? COLORS.good : COLORS.bad;
      const halo = glow(this, x, 0, tint, 10, 0.55).setDisplaySize(half + 60, 190).setDepth(2);
      this.tweens.add({ targets: halo, alpha: 0.25, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: i * 260 });
      row.glows.push(this.scroll(halo, def.y));
      const panel = this.add
        .image(x, 0, 'gate')
        .setDisplaySize(half - 16, 90)
        .setTint(mystery ? MYSTERY_TINT : good ? COLORS.good : COLORS.bad)
        .setAlpha(mystery ? 0.9 : 0.75)
        .setDepth(3);
      if (mystery) row.mystery.push(panel);
      const text = mystery ? '?' : `${g.op}${fmt(g.value)}`;
      const label = this.add
        .text(x, 0, text, { fontFamily: FONT, fontSize: mystery ? '58px' : '46px', color: '#ffffff', stroke: css(shade(tint, -0.6)), strokeThickness: 8 })
        .setShadow(0, 4, '#000000', 0, true, true)
        .setOrigin(0.5)
        .setDepth(4);
      this.scroll(panel, def.y);
      this.scroll(label, def.y);
      row.panels.push(panel);
      row.labels.push(label);
      // Idle shimmer so the gates feel alive before you reach them.
      this.tweens.add({ targets: label, scale: 1.08, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: i * 210 });
    });
    this.gateRows.push(row);
  }

  private makeSaw(def: SawDef): void {
    // Rail the blade slides along.
    this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, ROAD_W - 20, 8, 0x000000, 0.35).setDepth(1), def.y);
    const sprite = this.add
      .image(def.x, 0, 'saw')
      .setDisplaySize(def.radius * 2, def.radius * 2)
      .setDepth(8);
    this.saws.push({ def, sprite, x: def.x });
  }

  private makeHole(def: HoleDef): void {
    const cx = def.x + def.w / 2;
    this.scroll(this.add.rectangle(cx, 0, def.w, def.h, 0x05020c).setStrokeStyle(4, 0x000000, 0.8).setDepth(1), def.y);
    // Lighter rim on the far edge sells the depth.
    this.scroll(this.add.rectangle(cx, 0, def.w, 10, 0x3a2a70).setDepth(1), def.y + def.h / 2 - 5);
    this.holes.push(def);
  }

  private makeLaser(def: LaserDef): void {
    const left = this.add.rectangle(ROAD_LEFT, 0, 10, 10, 0xff3ad6).setOrigin(0, 0.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(8);
    const right = this.add.rectangle(ROAD_RIGHT, 0, 10, 10, 0xff3ad6).setOrigin(1, 0.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(8);
    const posts = [0, 1].map(() => this.add.image(0, 0, 'laser_post').setDepth(9));
    this.lasers.push({ def, gapX: def.x, left, right, posts });
  }

  private makeLava(def: LavaDef): void {
    const cx = def.x + def.w / 2;
    this.scroll(this.add.rectangle(cx, 0, def.w, def.h, 0xff5a14).setStrokeStyle(5, 0x7a1a00).setDepth(1), def.y);
    const glow = this.scroll(this.add.rectangle(cx, 0, def.w - 24, def.h - 24, 0xffd23f, 0.55).setBlendMode(Phaser.BlendModes.ADD).setDepth(1), def.y);
    this.tweens.add({ targets: glow, alpha: 0.15, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.holes.push(def);
  }

  private makeIce(def: IceDef): void {
    const ice = this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, ROAD_W, def.h, 0xc9f6ff, 0.35).setDepth(1), def.y);
    ice.setStrokeStyle(3, 0xffffff, 0.6);
    // Arrows showing which way the ice slides you.
    const arrow = def.push > 0 ? '› › ›' : '‹ ‹ ‹';
    this.scroll(
      this.add.text(GAME_WIDTH / 2, 0, arrow, { fontFamily: FONT, fontSize: '40px', color: '#ffffff' }).setOrigin(0.5).setAlpha(0.6).setDepth(1),
      def.y,
    );
    this.ices.push(def);
  }

  private makeEnemy(def: EnemyDef): void {
    const st = ENEMY_STYLE[def.type];
    const sprites: Phaser.GameObjects.Image[] = [];
    const visible = Math.min(Math.ceil(def.count / st.unit), st.max);
    const elite = !!def.elite;
    const grow = elite ? 1.18 : 1;
    for (let i = 0; i < visible; i++) {
      // Whoever stands lower on the screen is closer, so draw them on top.
      const depth = 5 + Math.sin(i * GOLDEN) * Math.sqrt(i) * 0.02;
      const img = this.add.image(0, -100, enemyKey(def.type), 0).setDepth(depth);
      img.setScale((def.type === 'shooter' ? 1.15 : def.type === 'brute' ? 1.35 : 1) * grow * RUN_ART);
      sprites.push(img);
    }
    const icon = (elite ? '★ ' : '') + (def.type === 'brute' ? '■ ' : def.type === 'runner' ? '» ' : def.type === 'shooter' ? '◎ ' : '');
    const label = this.add
      .text(0, -100, icon + fmt(def.count), { fontFamily: FONT, fontSize: elite ? '34px' : '32px', color: elite ? '#ffe14d' : st.label, stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(20)
      .setData('icon', icon);
    let ring: Phaser.GameObjects.Image | null = null;
    let tag: Phaser.GameObjects.Text | null = null;
    if (elite) {
      // Gold halo ring + "DROPS X" so the reward is obvious before you commit.
      ring = this.add.image(0, -200, 'glow_ring').setTint(ELITE_GOLD).setBlendMode(Phaser.BlendModes.ADD).setDepth(4).setVisible(false);
      this.tweens.add({ targets: ring, alpha: { from: 1, to: 0.45 }, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const drop = DROPS[ELITE_DROP[def.type]];
      tag = this.add
        .text(0, -200, `ELITE · DROPS ${drop.name}`, { fontFamily: FONT, fontSize: '15px', color: drop.css, stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5)
        .setDepth(20)
        .setVisible(false);
    }
    const enemy: Enemy = { def, count: def.count, x: def.x, sprites, label, done: false, reload: 600, elite, acc: 0, ring, tag };
    this.enemies.push(enemy);
    this.enemyGlows.set(enemy, glow(this, 0, -200, elite ? ELITE_GOLD : st.color, 120, 0.45).setDepth(4).setVisible(false));
  }

  private enemyRadius(e: Enemy): number {
    const st = ENEMY_STYLE[e.def.type];
    return st.spacing * (e.elite ? 1.18 : 1) * Math.sqrt(Math.min(Math.ceil(e.count / st.unit), st.max));
  }

  private makeBoss(def: BossDef): void {
    const tint = this.view.biome.edge;
    const aura = this.scroll(glow(this, GAME_WIDTH / 2, 0, tint, 420, 0.5).setDepth(6), def.y + 120);
    this.tweens.add({ targets: aura, scale: aura.scale * 1.12, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const sprite = this.scroll(this.add.image(GAME_WIDTH / 2, 0, bossKey(this.view.biome.id)).setOrigin(0.5, 0.95).setScale(BOSS_ART).setDepth(7), def.y);
    const shock = this.scroll(this.add.image(GAME_WIDTH / 2, 0, 'ring').setTint(0xff4f7b).setAlpha(0).setDepth(6), def.y);
    const barBg = this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, 260, 22, 0x000000, 0.6).setStrokeStyle(3, 0xffffff).setDepth(20), def.y + 290);
    const lag = this.scroll(this.add.rectangle(GAME_WIDTH / 2 - 128, 0, 256, 16, 0xffffff).setOrigin(0, 0.5).setDepth(21), def.y + 290);
    const bar = this.scroll(this.add.rectangle(GAME_WIDTH / 2 - 128, 0, 256, 16, 0xff3d6e).setOrigin(0, 0.5).setDepth(21), def.y + 290);
    const barGlow = this.add.image(0, 0, 'glow').setTint(0xff3d6e).setDisplaySize(60, 60).setBlendMode(Phaser.BlendModes.ADD).setDepth(22).setAlpha(0);
    const label = this.scroll(gradText(this, GAME_WIDTH / 2, 0, `BOSS  ${fmt(def.hp)}`, { size: 30, top: '#ffffff', bottom: '#ff8fb0' }).setDepth(21), def.y + 326);
    this.tweens.add({ targets: sprite, scaleY: BOSS_ART * 1.05, scaleX: BOSS_ART * 0.97, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.boss = { def, hp: def.hp, sprite, barBg, bar, lag, barGlow, aura, label, shock, slamClock: 0, done: false, acc: 0 };
  }

  private makeLadder(): void {
    const finishY = this.level.finishY;
    // Checkered finish line at x1.
    for (let i = 0; i < 22; i++) {
      const x = ROAD_LEFT + 10 + i * 20;
      this.scroll(this.add.rectangle(x, 0, 20, 12, i % 2 ? 0x000000 : 0xffffff).setDepth(2), finishY + 6);
      this.scroll(this.add.rectangle(x, 0, 20, 12, i % 2 ? 0xffffff : 0x000000).setDepth(2), finishY - 6);
    }

    // Green to gold up to x5, then gold to hot pink for the "only with luck" steps.
    const stops = [COLORS.good, GOLD, 0xff4fd8].map((v) => Phaser.Display.Color.ValueToColor(v));
    const base = this.level.ladder.findIndex((s) => s.mult === 5);
    const n = this.level.ladder.length;
    this.level.ladder.forEach((step, i) => {
      const trackY = finishY + LADDER_GAP + i * STEP_H;
      const mid = trackY + STEP_H / 2;
      const c =
        i <= base
          ? Phaser.Display.Color.Interpolate.ColorWithColor(stops[0], stops[1], base, i)
          : Phaser.Display.Color.Interpolate.ColorWithColor(stops[1], stops[2], n - 1 - base, i - base);
      const color = Phaser.Display.Color.GetColor(c.r, c.g, c.b);
      // Each step is a little narrower than the one before: a staircase seen from above.
      const w = ROAD_W - i * 12;
      const band = this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, w, STEP_H - 8, color, 0.85).setDepth(1), mid);
      this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, w, 6, 0x000000, 0.3).setDepth(1), trackY + 3);
      this.scroll(
        this.add
          .text(GAME_WIDTH / 2 - 40, 0, `x${fmtMult(step.mult)}`, { fontFamily: FONT, fontSize: i > base ? '52px' : '46px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 })
          .setOrigin(0.5)
          .setDepth(3),
        mid,
      );
      // Runners it takes to climb this step.
      this.scroll(
        this.add
          .text(GAME_WIDTH / 2 + w / 2 - 20, 0, fmt(step.cost), { fontFamily: FONT, fontSize: '22px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 })
          .setOrigin(1, 0.5)
          .setAlpha(0.85)
          .setDepth(3),
        mid,
      );
      const stayers: Phaser.GameObjects.Image[] = [];
      for (let k = 0; k < STAYERS_PER_STEP; k++) {
        const sx = GAME_WIDTH / 2 + (k - (STAYERS_PER_STEP - 1) / 2) * ((w - 60) / STAYERS_PER_STEP);
        const img = this.add.image(sx, 0, heroBack(this.skin.id), 1).setScale(RUN_ART).setVisible(false).setDepth(4);
        stayers.push(this.scroll(img, mid - 30));
      }
      this.steps.push({ trackY, mult: step.mult, cost: step.cost, stayers, band });
    });
  }

  private buildCrowd(): void {
    for (let i = 0; i < MAX_VISIBLE; i++) {
      // Slots never move, so the draw order (lower on screen = on top) is fixed.
      const depth = 6.5 + Math.sin(i * GOLDEN) * Math.sqrt(i) * 0.02;
      this.runners.push(this.add.image(0, 0, heroBack(this.skin.id), 1).setVisible(false).setDepth(depth));
    }
    if (this.skin.id === 'ghost') this.runners.forEach((r) => r.setAlpha(0.8));
    // Epic and legendary skins leave a glowing trail.
    this.trail = null;
    if (this.skin.trail) {
      this.trail = this.add
        .particles(0, 0, 'dot', {
          speedY: { min: 120, max: 220 },
          speedX: { min: -20, max: 20 },
          scale: { start: 0.9, end: 0 },
          alpha: { start: 0.6, end: 0 },
          lifespan: 600,
          frequency: 25,
          tint: this.skin.trail,
          blendMode: 'ADD',
        })
        .setDepth(5);
    }
  }

  private buildEffects(): void {
    // Soft light pooled under the crowd, sized to it every frame.
    this.crowdGlow = glow(this, 0, 0, this.crowdColor, 100, 0.5).setDepth(4);
    // Battle lights: a hot spot where the crowds meet, slashes, shock rings, KO rays.
    this.clashGlow = glow(this, 0, 0, 0xffffff, 160, 0).setDepth(10).setVisible(false);
    for (let i = 0; i < SLASHES; i++) {
      this.slashes.push(this.add.image(0, 0, 'slash').setBlendMode(Phaser.BlendModes.ADD).setDepth(10).setVisible(false));
    }
    for (let i = 0; i < RINGS; i++) {
      this.rings.push(this.add.image(0, 0, 'glow_ring').setBlendMode(Phaser.BlendModes.ADD).setDepth(10).setVisible(false));
    }
    this.rays = this.add.image(0, 0, 'rays').setBlendMode(Phaser.BlendModes.ADD).setDepth(10).setVisible(false);
    for (let i = 0; i < GHOSTS; i++) {
      this.ghosts.push(this.add.image(0, 0, heroBack(this.skin.id), 1).setVisible(false).setDepth(7));
    }
    const pop = (tint: number) =>
      this.add
        .particles(0, 0, 'dot', {
          speed: { min: 80, max: 260 },
          scale: { start: 0.9, end: 0 },
          lifespan: 380,
          tint,
          emitting: false,
        })
        .setDepth(9);
    this.popBlue = pop(this.crowdColor);
    this.popRed = pop(COLORS.bad);
    // Saw sparks: fast, small, hot.
    this.sparks = this.add
      .particles(0, 0, 'dot', {
        speed: { min: 160, max: 420 },
        scale: { start: 0.5, end: 0 },
        lifespan: 260,
        tint: [0xfff3b0, 0xffd23f, 0xff9a3c],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(9);
    // Generic colored burst (gates, battle wins); tint set per use.
    this.burst = this.add
      .particles(0, 0, 'dot', {
        speed: { min: 120, max: 420 },
        scale: { start: 1.2, end: 0 },
        lifespan: 520,
        gravityY: 300,
        emitting: false,
      })
      .setDepth(9);
    this.confetti = this.add
      .particles(0, 0, 'confetti', {
        speedX: { min: -260, max: 260 },
        speedY: { min: -620, max: -260 },
        gravityY: 700,
        rotate: { start: 0, end: 720 },
        scale: { min: 0.7, max: 1.3 },
        lifespan: 1600,
        tint: [0x3ee6ff, 0x2ee59d, 0xffd23f, 0xff4f7b, 0x7a5cff, 0xffffff],
        emitting: false,
      })
      .setDepth(31);
    // Dust kicked up behind the running crowd: sells the speed.
    this.dust = this.add
      .particles(0, 0, 'dot', {
        speedY: { min: 60, max: 160 },
        speedX: { min: -30, max: 30 },
        scale: { start: 0.6, end: 0 },
        alpha: { start: 0.35, end: 0 },
        lifespan: 420,
        frequency: 40,
        quantity: 1,
        tint: biomeOf(this.level.level).dust,
      })
      .setDepth(5);
    this.dust.addEmitZone({ type: 'random', source: this.dustZone, quantity: 1 } as Phaser.Types.GameObjects.Particles.EmitZoneData);
    for (let i = 0; i < FLOATERS; i++) {
      this.floaters.push(
        this.add
          .text(0, 0, '', { fontFamily: FONT, fontSize: '40px', color: '#ffffff', stroke: '#1a0633', strokeThickness: 8 })
          .setShadow(0, 4, '#000000', 0, true, true)
          .setOrigin(0.5)
          .setDepth(25)
          .setVisible(false),
      );
    }
    this.comboText = gradText(this, GAME_WIDTH / 2, 260, ' ', { size: 58, top: '#ffffff', bottom: '#2ee59d', strokeThickness: 10 })
      .setDepth(30)
      .setVisible(false);
    // Red edge flash when the crowd gets hurt.
    this.hurt = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT)
      .setStrokeStyle(40, COLORS.bad, 1)
      .setDepth(40)
      .setAlpha(0);
    // Power-up HUD (top left), shield bubble and flamethrower.
    this.powerIcon = this.add.image(36, 86, 'power_shield').setScale(0.8).setDepth(41).setVisible(false);
    this.powerText = this.add
      .text(62, 78, '', { fontFamily: FONT, fontSize: '20px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0, 0.5)
      .setDepth(41);
    this.powerBar = this.add.rectangle(62, 98, 140, 8, 0xffffff).setOrigin(0, 0.5).setDepth(41).setVisible(false);
    // Weapon + perk HUD, under the power-up one.
    this.weaponIcon = this.add.image(36, 134, 'weapon_blaster').setScale(0.7).setDepth(41).setVisible(false);
    this.weaponText = this.add
      .text(62, 126, '', { fontFamily: FONT, fontSize: '20px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0, 0.5)
      .setDepth(41);
    this.weaponPips = this.add
      .text(62, 147, '', { fontFamily: FONT, fontSize: '14px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 })
      .setOrigin(0, 0.5)
      .setDepth(41);
    this.perkText = this.add
      .text(14, 170, '', { fontFamily: FONT, fontSize: '15px', color: '#ffffff', stroke: '#000000', strokeThickness: 4, lineSpacing: 2 })
      .setOrigin(0, 0)
      .setDepth(41);
    this.zaps = this.add.graphics().setDepth(11).setBlendMode(Phaser.BlendModes.ADD);
    this.beam = this.add.rectangle(0, 0, 10, 10, 0x3ef2ff, 0.75).setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setDepth(10).setVisible(false);
    this.beamCore = this.add.rectangle(0, 0, 4, 10, 0xffffff, 0.95).setOrigin(0.5, 1).setDepth(10).setVisible(false);
    this.beamHit = glow(this, 0, 0, 0x3ef2ff, 90, 0.9).setDepth(11).setVisible(false);
    this.bubble = this.add.image(0, 0, 'ring').setTint(0x5ce1ff).setBlendMode(Phaser.BlendModes.ADD).setDepth(7).setVisible(false);
    this.flames = this.add
      .particles(0, 0, 'dot', {
        speedY: { min: -620, max: -420 },
        speedX: { min: -150, max: 150 },
        scale: { start: 1.6, end: 0.4 },
        alpha: { start: 1, end: 0 },
        lifespan: 520,
        frequency: 12,
        quantity: 3,
        tint: { start: 0xffe066, end: 0xff3a1a } as unknown as number,
        emitting: false,
      })
      .setDepth(9);

    // Full-screen color flash for crits and jackpots.
    this.flash = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, GOLD)
      .setDepth(39)
      .setAlpha(0);
    // Both reach the window edges, whatever its shape.
    fitView(this, (v) => {
      this.viewTop = v.top;
      this.hurt.setSize(v.width, v.height);
      this.flash.setSize(v.width, v.height);
    });
    Quality.follow(this, (lite) => {
      this.dust.setFrequency(lite ? 110 : 40);
      this.trail?.setFrequency(lite ? 60 : 25);
    });
    this.bigText = gradText(this, GAME_WIDTH / 2, 170, ' ', { size: 96, top: '#fff6b0', bottom: '#ff8a1f', strokeThickness: 12, shadowY: 8 })
      .setDepth(30)
      .setVisible(false);
  }

  // ---------------------------------------------------------------- crowd

  private visibleCount(): number {
    return Math.max(0, Math.min(this.count, MAX_VISIBLE));
  }

  private crowdRadius(): number {
    return SPACING * Math.sqrt(this.visibleCount());
  }

  /** Half the crowd's width right now, never wider than the road. */
  private crowdHalfW(): number {
    return Math.min(ROAD_W / 2 - 20, this.crowdRadius() * (1 - this.squash));
  }

  /** How far the crowd reaches behind PLAYER_Y (and in front of it). */
  private crowdDepth(): number {
    return this.crowdRadius() * FLATTEN * (1 + JELLY_DEPTH * this.squash);
  }

  /** Moves the crowd toward the finger with a critically damped spring. */
  private steerCrowd(dt: number): void {
    // Aim only where the crowd fits: pushing into a wall is not movement, so
    // it must not squash the crowd.
    const half = this.crowdHalfW();
    const goal = Phaser.Math.Clamp(this.targetX, ROAD_LEFT + half, ROAD_RIGHT - half);
    // Exact solution of the spring, so any frame time gives the same motion.
    const w = this.slide ? STEER_OMEGA_ICE : STEER_OMEGA;
    const off = this.crowdX - goal;
    const c = this.crowdVel + w * off;
    const e = Math.exp(-w * dt);
    this.crowdX = goal + (off + c * dt) * e;
    this.crowdVel = (this.crowdVel - w * c * dt) * e;
  }

  /** Springs the squash toward what the current speed asks for. */
  private updateSquash(dt: number): void {
    const steering = this.phase === 'run' || this.phase === 'ladder';
    if (!steering) this.crowdVel = 0;
    // Smoothstep: slow moves hardly show, fast ones ramp up without a kink.
    const want = JELLY_MAX * Phaser.Math.SmoothStep(Math.abs(this.crowdVel), 0, JELLY_FULL_SPEED);
    // Small fixed-size steps keep the spring stable through a slow frame.
    const steps = Math.max(1, Math.ceil(dt * 240));
    const h = dt / steps;
    for (let n = 0; n < steps; n++) {
      this.squashVel += (JELLY_OMEGA * JELLY_OMEGA * (want - this.squash) - 2 * JELLY_DAMP * JELLY_OMEGA * this.squashVel) * h;
      this.squash += this.squashVel * h;
    }
  }

  /** Sunflower (golden-angle) slots keep any crowd size compact and round. */
  private layoutCrowd(): void {
    const visible = this.visibleCount();
    for (let i = 0; i < MAX_VISIBLE; i++) {
      const r = this.runners[i];
      if (i >= visible) {
        r.setVisible(false);
        continue;
      }
      if (!r.visible) {
        // Newcomers pop in from the middle of the crowd.
        this.curX[i] = 0;
        this.curY[i] = 0;
        this.slotHitBy[i] = null;
        r.setVisible(true);
      }
      const rad = SPACING * Math.sqrt(i);
      const a = i * GOLDEN;
      this.tgtX[i] = Math.cos(a) * rad;
      this.tgtY[i] = Math.sin(a) * rad * FLATTEN;
    }
    this.counterText.setText(fmt(Math.max(0, this.count)));
  }

  private changeCount(next: number, quiet = false): void {
    const before = this.count;
    this.count = Math.max(0, next);
    this.layoutCrowd();
    if (this.count > before) {
      this.peak = Math.max(this.peak, this.count);
      this.punchCounter(1.5, '#ffffff');
      this.checkMilestone();
    } else if (this.count < before && !quiet) {
      this.punchCounter(0.8, '#ff4f7b');
    }
  }

  /** Bounce the counter; it briefly takes `color`, then goes back to white. */
  private punchCounter(scale: number, color: string): void {
    this.tweens.killTweensOf(this.counterText);
    this.counterText.setScale(1);
    const paint = color !== '#ffffff';
    // Repaints only on a change: drawing text is slow on phones.
    if (paint) setGradient(this.counterText, '#ffe0e8', color);
    else if (this.counterPainted) setGradient(this.counterText, '#ffffff', '#bdf6ff');
    this.counterPainted = paint;
    this.tweens.add({
      targets: this.counterText,
      scale,
      yoyo: true,
      duration: 120,
      onComplete: () => {
        if (!this.counterPainted) return;
        this.counterPainted = false;
        setGradient(this.counterText, '#ffffff', '#bdf6ff');
      },
    });
  }

  /** Crossing 50, 100, 250... gets its own little celebration. */
  private checkMilestone(): void {
    let hit = 0;
    while (MILESTONES[this.nextMilestone] !== undefined && this.count >= MILESTONES[this.nextMilestone]) {
      hit = MILESTONES[this.nextMilestone++];
    }
    if (!hit) return;
    this.floater(this.cx, PLAYER_Y - this.crowdRadius() * FLATTEN - 190, `${fmt(hit)}!`, COLORS.accent, 56);
    this.confetti.explode(24, this.cx, PLAYER_Y - 40);
    Sfx.combo(6);
  }

  /**
   * Remove the runner in slot i. Each visible runner stands for count/visible
   * people, so a big crowd loses more per hit. The outermost runner steps into
   * the empty slot so the crowd closes the gap smoothly.
   */
  /** True while SHIELD or GIANT keeps hazards off the crowd. */
  private guarded(): boolean {
    return this.power === 'shield' || this.power === 'giant';
  }

  /** Removes runner i, unless a power-up blocks it. Returns whether it died. */
  private killRunner(i: number, how: KillHow, by: object | null = null): boolean {
    const visible = this.visibleCount();
    if (i >= visible) return false;
    const x = this.cx + this.curX[i];
    const y = PLAYER_Y + this.curY[i];
    if (this.guarded()) {
      if (this.blockClock <= 0) {
        this.blockClock = 120;
        this.sparks.explode(8, x, y);
        Sfx.tap();
      }
      return false;
    }
    // SWIFT: some hits just miss.
    if (this.dodge > 0 && Math.random() < this.dodge) {
      if (this.dodgeClock <= 0) {
        this.dodgeClock = 450;
        this.floater(x, y - 30, 'DODGE', '#fff07a', 24);
      }
      return false;
    }
    this.ghost(x, y, how);
    const loss = Math.max(1, Math.round(this.count / visible));
    this.count = Math.max(0, this.count - loss);
    if (this.visibleCount() < visible) {
      // The crowd shrinks: the outermost runner steps into the empty slot.
      const last = visible - 1;
      this.curX[i] = this.curX[last];
      this.curY[i] = this.curY[last];
      this.slotHitBy[last] = null;
    } else {
      // Big crowd: someone from the back fills the slot, so the formation
      // keeps its size. (This used to copy the last slot's position, and that
      // slot sits on one side of the sunflower, so a hazard on that side kept
      // killing the same slots every frame: 1M -> 80 on one side only.)
      this.curX[i] = this.tgtX[i] * 0.5;
      this.curY[i] = this.crowdRadius() * FLATTEN;
    }
    this.slotHitBy[i] = by;
    return true;
  }

  private ghost(x: number, y: number, how: KillHow): void {
    const g = this.ghosts[this.ghostIdx];
    this.ghostIdx = (this.ghostIdx + 1) % GHOSTS;
    this.tweens.killTweensOf(g);
    g.setPosition(x, y).setVisible(true).setAlpha(1).setScale(RUN_ART).setAngle(0).clearTint();
    if (how === 'burn' || how === 'zap') {
      g.setTint(how === 'burn' ? 0xff7a1a : 0xff5cf0);
      this.sparks.explode(how === 'burn' ? 4 : 7, x, y);
      Sfx.pop();
      this.tweens.add({ targets: g, y: y - 26, scaleX: 0.4 * RUN_ART, alpha: 0, duration: 260, onComplete: () => g.setVisible(false) });
    } else if (how === 'fall') {
      Sfx.fall();
      this.tweens.add({ targets: g, scale: 0.15 * RUN_ART, alpha: 0.2, angle: 180, duration: 320, ease: 'Quad.In', onComplete: () => g.setVisible(false) });
    } else {
      this.popBlue.explode(6, x, y);
      this.sparks.explode(5, x, y);
      Sfx.pop();
      this.tweens.add({ targets: g, scale: 1.6 * RUN_ART, alpha: 0, duration: 180, onComplete: () => g.setVisible(false) });
    }
  }

  // ---------------------------------------------------------------- loop

  update(time: number, deltaMs: number): void {
    if (this.freezeMs > 0) {
      this.freezeMs -= deltaMs;
      return;
    }
    const dt = Math.min(deltaMs, 50) / 1000;
    this.elapsed += dt;
    this.blockClock -= deltaMs;
    this.dodgeClock -= deltaMs;
    this.updatePower(deltaMs);
    this.flushLoss(dt);

    if (this.phase === 'run') this.distance += this.speed * dt;
    else if (this.phase === 'ladder') this.distance += LADDER_SPEED * dt;

    if (this.phase === 'run' || this.phase === 'ladder') {
      this.updatePulls(dt);
      this.steerCrowd(dt);
    }

    this.updateWorld(dt);
    this.updateCrowd(time, dt);

    switch (this.phase) {
      case 'run':
        this.checkGates();
        this.checkHazards();
        this.checkBiomeHazards();
        this.checkPowers();
        this.checkCrates();
        this.checkEnemies();
        this.updateShooters(deltaMs);
        this.checkBoss();
        if (this.phase === 'run' && this.count <= 0) this.lose();
        else if (this.phase === 'run' && this.distance >= this.level.finishY) this.startLadder();
        break;
      case 'battle':
        this.updateBattle(deltaMs);
        break;
      case 'boss':
        this.updateBoss(deltaMs);
        break;
      case 'ladder':
        this.updateLadder();
        break;
    }
    this.updateWeapons(deltaMs);
  }

  private updateWorld(dt: number): void {
    for (const s of this.scrollers) s.obj.y = this.screenY(s.trackY);
    this.view.update(this.distance);
    this.updateBiomeHazards(dt);
    // Mystery gates shimmer through colors until you reach them.
    const hue = (this.elapsed * 0.6) % 1;
    const shimmer = Phaser.Display.Color.HSVToRGB(hue, 0.65, 1) as Phaser.Types.Display.ColorObject;
    const shimmerTint = Phaser.Display.Color.GetColor(shimmer.r, shimmer.g, shimmer.b);
    for (const row of this.gateRows) {
      if (row.used) continue;
      for (const p of row.mystery) p.setTint(shimmerTint);
      if (row.mystery.length) row.glows.forEach((g, i) => row.def[i === 0 ? 'left' : 'right'].op === '?' && g.setTint(shimmerTint));
    }
    for (const saw of this.saws) {
      const d = saw.def;
      saw.x = d.x + Math.sin(this.elapsed * d.speed + d.phase) * d.amp;
      saw.sprite.setPosition(saw.x, this.screenY(d.y));
      saw.sprite.rotation += dt * 14;
    }
    for (const e of this.enemies) {
      const ey = this.screenY(e.def.y);
      if (e.done) {
        // Slipped past but still alive: keep scrolling it away with the road.
        // (Skipping it froze it on screen, so it looked like it followed the crowd.)
        if (e.count > 0 && ey < GAME_HEIGHT + 200) this.layoutEnemy(e, ey);
        continue;
      }
      // Enemies notice you when close and swarm toward your lane (brutes and shooters hold still).
      const st = ENEMY_STYLE[e.def.type];
      if (st.chaseRate && ey > PLAYER_Y - st.chaseFrom && this.phase === 'run') {
        e.x = Phaser.Math.Linear(e.x, this.cx, 1 - Math.exp(-st.chaseRate * dt));
      }
      this.layoutEnemy(e, ey);
    }
  }

  private layoutEnemy(e: Enemy, ey: number): void {
    const st = ENEMY_STYLE[e.def.type];
    const visible = Math.min(Math.ceil(e.count / st.unit), st.max);
    const spacing = st.spacing * (e.elite ? 1.18 : 1);
    const t = this.elapsed;
    const jog = e.def.type === 'runner' ? 3 : 1.5;
    for (let i = 0; i < e.sprites.length; i++) {
      const s = e.sprites[i];
      if (i >= visible) {
        s.setVisible(false);
        continue;
      }
      const rad = spacing * Math.sqrt(i);
      const a = i * GOLDEN;
      s.setVisible(true).setPosition(e.x + Math.cos(a) * rad, ey + Math.sin(a) * rad * FLATTEN + Math.sin(t * (e.def.type === 'runner' ? 20 : 11) + i) * jog);
      runPose(s, t, i * 1.7, e.def.type === 'runner' ? 16 : 10);
    }
    const top = ey - spacing * Math.sqrt(visible) * FLATTEN - 34;
    e.label.setText((e.label.getData('icon') as string) + fmt(e.count)).setPosition(e.x, top);
    const onScreen = visible > 0 && ey > this.viewTop - 100 && ey < GAME_HEIGHT - this.viewTop + 100;
    const size = spacing * Math.sqrt(visible) * 2 + 80;
    const g = this.enemyGlows.get(e);
    if (g) g.setVisible(onScreen).setPosition(e.x, ey).setDisplaySize(size, size * FLATTEN);
    if (e.ring) e.ring.setVisible(onScreen).setPosition(e.x, ey).setDisplaySize(size * 0.9, size * 0.9 * FLATTEN);
    if (e.tag) e.tag.setVisible(onScreen && !e.done).setPosition(e.x, top - 26);
  }

  private updateCrowd(time: number, dt: number): void {
    const wasWide = 1 - this.squash;
    const wasDeep = 1 + JELLY_DEPTH * this.squash;
    this.updateSquash(dt);
    const rad = this.crowdRadius();
    const wide = 1 - this.squash;
    const deep = 1 + JELLY_DEPTH * this.squash;
    const half = this.crowdHalfW();
    this.cx = this.crowdX = Phaser.Math.Clamp(this.crowdX, ROAD_LEFT + half, ROAD_RIGHT - half);
    const visible = this.visibleCount();
    const giant = this.power === 'giant' ? 1.7 : 1;
    // Runners ease into their slots at slightly different rates, so a changing
    // formation looks loose. The squash scales the whole crowd at once on top.
    const ks = this.easeRates;
    for (let j = 0; j < ks.length; j++) ks[j] = 1 - Math.exp(-(11 + j) * dt);
    const running = this.phase === 'run' || this.phase === 'ladder';
    for (let i = 0; i < visible; i++) {
      const k = ks[(i * 7) % ks.length];
      const slotX = this.curX[i] / wasWide;
      const slotY = this.curY[i] / wasDeep;
      this.curX[i] = (slotX + (this.tgtX[i] - slotX) * k) * wide;
      this.curY[i] = (slotY + (this.tgtY[i] - slotY) * k) * deep;
      const bob = running ? Math.sin(time / 90 + i) * 2 : 0;
      this.runners[i].setPosition(this.cx + this.curX[i], PLAYER_Y + this.curY[i] + bob).setScale(giant * RUN_ART);
      runPose(this.runners[i], time / 1000, i * 1.7);
    }
    const mid = this.cx;
    this.counterText.setPosition(mid, PLAYER_Y - rad * FLATTEN * deep - (this.power === 'giant' ? 66 : 50));
    const gs = (rad * 2 + 90) * (this.power === 'giant' ? 1.5 : 1);
    this.crowdGlow
      .setVisible(visible > 0)
      .setPosition(mid, PLAYER_Y + 6)
      .setDisplaySize(gs * (1 - this.squash * 0.7), gs * FLATTEN * (1 + this.squash * 0.6))
      .setAlpha(0.42 + Math.sin(time / 160) * 0.08);
    const moving = (this.phase === 'run' || this.phase === 'ladder') && visible > 0;
    this.dust.emitting = moving;
    if (this.trail) {
      this.trail.emitting = moving;
      this.trail.setPosition(mid + Phaser.Math.Between(-1, 1) * rad * wide * 0.6, PLAYER_Y + rad * FLATTEN * deep);
    }
    if (moving) {
      const backY = PLAYER_Y + rad * FLATTEN * deep + 8;
      this.dust.setPosition(mid, backY);
      this.dustZone.setTo(-rad * wide * 0.8, 0, rad * wide * 1.6, 4);
    }
  }

  private checkGates(): void {
    for (const row of this.gateRows) {
      if (row.used || this.distance < row.def.y) continue;
      row.used = true;
      const side = this.cx < GAME_WIDTH / 2 ? 0 : 1;
      const gate = side === 0 ? row.def.left : row.def.right;
      const before = this.count;
      if (gate.op === '?') {
        this.takeMystery(row, side, before);
        continue;
      }
      let after = applyGate(this.count, gate);
      let crit = 0;
      if (after > before && this.power === 'clone') after += after - before;
      if (after > before && Math.random() < critChance(this.critLvl) + (this.skin.ability.crit ?? 0)) {
        crit = critPower(this.critPowLvl);
        after = Math.round(before + (after - before) * crit);
        this.crits++;
      }
      this.changeCount(after);
      this.gateFeedback(row, side, this.count - before, before);
      if (crit) this.critFeedback(crit);
    }
  }

  /** "?" gate: roll it, show what it became, then apply it. */
  private takeMystery(row: GateRow, side: number, before: number): void {
    const m = rollMystery(Math.random, this.luckLvl);
    const label = row.labels[side];
    label.setText(`${m.op}${m.value}`);
    row.panels[side].setTint(m.op === 'x' ? (m.jackpot ? GOLD : COLORS.good) : COLORS.bad);
    const after = m.op === 'x' ? before * m.value : Math.floor(before / m.value);
    this.changeCount(after);
    this.gateFeedback(row, side, this.count - before, before);
    if (m.jackpot) {
      this.jackpots++;
      this.jackpotFeedback();
    } else if (m.op === 'x' && m.value >= 5) {
      this.flashText(`x${m.value}!`, 1);
      this.screenFlash(COLORS.good, 0.35);
      Sfx.crit(0.6);
    }
  }

  private critFeedback(power: number): void {
    this.flashText(`CRIT x${fmtMult(power)}!`, 0.6 + Math.min(0.2, power / 25));
    this.screenFlash(GOLD, 0.3);
    this.cameras.main.shake(160, 0.01);
    this.zoomPunch(1.08, 110);
    this.freezeMs = 70;
    this.sparks.explode(30, this.cx, PLAYER_Y - 40);
    this.burst.setParticleTint(GOLD);
    this.burst.explode(30, this.cx, PLAYER_Y - 40);
    Sfx.crit(Math.min(1, power / 5));
  }

  private jackpotFeedback(): void {
    this.screenFlash(GOLD, 0.8);
    this.flashText('JACKPOT!', 0.85);
    this.freezeMs = 260;
    this.cameras.main.shake(500, 0.02);
    this.zoomPunch(1.15, 200);
    this.confetti.explode(90, GAME_WIDTH / 2, PLAYER_Y - 120);
    this.time.delayedCall(200, () => this.confetti.explode(60, GAME_WIDTH * 0.2, PLAYER_Y - 300));
    this.time.delayedCall(350, () => this.confetti.explode(60, GAME_WIDTH * 0.8, PLAYER_Y - 300));
    this.showCombo('x50!!', '#ffd23f');
    Sfx.jackpot();
  }

  private screenFlash(color: number, alpha: number): void {
    this.tweens.killTweensOf(this.flash);
    this.flash.setFillStyle(color).setAlpha(alpha);
    this.tweens.add({ targets: this.flash, alpha: 0, duration: 380, ease: 'Quad.Out' });
  }

  private gateFeedback(row: GateRow, side: number, delta: number, before: number): void {
    const panel = row.panels[side];
    const label = row.labels[side];
    const other = row.panels[1 - side];
    const good = delta >= 0;
    const color = good ? COLORS.good : COLORS.bad;
    const px = panel.x;
    const py = panel.y;

    // The gate you took bursts; the one you skipped fades away.
    this.tweens.killTweensOf(label);
    this.tweens.add({ targets: [panel, label], scaleX: '*=1.25', scaleY: '*=1.25', alpha: 0, duration: 260, ease: 'Quad.Out' });
    this.tweens.add({ targets: [other, row.labels[1 - side]], alpha: 0.15, duration: 200 });
    this.tweens.killTweensOf(row.glows);
    this.tweens.add({ targets: row.glows, alpha: 0, duration: 200 });
    this.ring(px, py, color, 3.2, 340);
    this.burst.setParticleTint(color);
    this.burst.explode(good ? 26 : 16, px, py);

    const text = good ? `+${fmt(delta)}` : fmt(delta);
    this.floater(this.cx, PLAYER_Y - this.crowdRadius() * FLATTEN - 120, text, good ? '#2ee59d' : '#ff4f7b', good && delta >= before ? 60 : 46);

    if (good) {
      this.streak++;
      // Bigger relative gains sound and feel bigger.
      const power = Phaser.Math.Clamp(delta / Math.max(1, before), 0, 1);
      Sfx.gateGood(power);
      this.cameras.main.shake(70, 0.003 + power * 0.004);
      if (power >= 0.9) this.zoomPunch(1.05, 90);
      const word = STREAK_WORDS[Math.min(this.streak, STREAK_WORDS.length - 1)];
      if (word) {
        Sfx.combo(this.streak);
        this.showCombo(word);
      }
    } else {
      this.streak = 0;
      Sfx.gateBad();
      this.hurtFlash(0.6);
      this.cameras.main.shake(140, 0.008);
      this.freezeMs = 60;
    }
  }

  private checkHazards(): void {
    const visibleBefore = this.visibleCount();
    if (visibleBefore === 0) return;
    const countBefore = this.count;
    const band = this.crowdDepth() + 16;
    let hit = false;

    for (const saw of this.saws) {
      const sy = this.screenY(saw.def.y);
      const r = saw.def.radius + 6;
      if (Math.abs(sy - PLAYER_Y) > r + band) continue;
      // Walk from the outside in so a removed slot is always refilled by one we already checked.
      for (let i = this.visibleCount() - 1; i >= 0; i--) {
        const dx = this.cx + this.curX[i] - saw.x;
        const dy = PLAYER_Y + this.curY[i] - sy;
        if (dx * dx + dy * dy < r * r) {
          if (this.slotHitBy[i] === saw) continue;
          if (this.killRunner(i, 'pop', saw)) hit = true;
          if (this.count <= 0) break;
        }
      }
    }

    for (const hole of this.holes) {
      const sy = this.screenY(hole.y);
      const top = sy - hole.h / 2;
      const bottom = sy + hole.h / 2;
      if (bottom < PLAYER_Y - band || top > PLAYER_Y + band) continue;
      for (let i = this.visibleCount() - 1; i >= 0; i--) {
        const x = this.cx + this.curX[i];
        const y = PLAYER_Y + this.curY[i];
        if (x > hole.x + 4 && x < hole.x + hole.w - 4 && y > top + 6 && y < bottom - 6) {
          // GHOST skin: part of the crowd floats over.
          if (((i * 0.618) % 1) < (this.skin.ability.holeSafe ?? 0)) continue;
          if (this.slotHitBy[i] === hole) continue;
          if (this.killRunner(i, hole.kind === 'lava' ? 'burn' : 'fall', hole)) hit = true;
          if (this.count <= 0) break;
        }
      }
    }

    if (hit) {
      this.pendingLoss += countBefore - this.count;
      this.layoutCrowd();
      this.cameras.main.shake(60, 0.003);
      this.hurtFlash(0.35);
      this.streak = 0;
    }
  }

  // ---------------------------------------------------------------- biome hazards

  private updateBiomeHazards(dt: number): void {
    const t = this.elapsed;
    for (const l of this.lasers) {
      const d = l.def;
      const y = this.screenY(d.y);
      l.gapX = d.x + Math.sin(t * d.speed + d.phase) * d.amp;
      const gl = l.gapX - d.gapW / 2;
      const gr = l.gapX + d.gapW / 2;
      const thick = 8 + Math.sin(t * 40) * 2;
      l.left.setPosition(ROAD_LEFT, y).setSize(gl - ROAD_LEFT, thick);
      l.right.setPosition(ROAD_RIGHT, y).setSize(ROAD_RIGHT - gr, thick);
      l.left.setAlpha(0.75 + Math.sin(t * 31) * 0.25);
      l.right.setAlpha(l.left.alpha);
      l.posts[0].setPosition(gl, y);
      l.posts[1].setPosition(gr, y);
    }
    for (const sp of this.spinners) sp.sprite.rotation = sp.def.phase + t * sp.def.speed;
    for (const b of this.blackHoles) {
      b.sprite.rotation += dt * 2.2;
      b.sprite.setScale(1 + Math.sin(t * 5) * 0.06);
    }
    for (const c of this.roadCoins) {
      if (!c.done) c.sprite.setScale(Math.abs(Math.sin(t * 5 + c.def.y)) * 0.8 + 0.2, 1);
    }
    for (const m of this.meteors) {
      if (m.done) continue;
      const ahead = m.def.y - this.distance;
      if (ahead > METEOR_LEAD + 500) continue;
      // Shadow warms up as impact gets close.
      const near = 1 - Phaser.Math.Clamp(ahead / (METEOR_LEAD + 500), 0, 1);
      const pulse = 1 + Math.sin(t * (6 + near * 14)) * 0.08 * near;
      m.ring.setAlpha(0.25 + near * 0.6).setScale((METEOR_R / 32) * pulse, (METEOR_R / 32) * FLATTEN * pulse);
      if (ahead > METEOR_LEAD) continue;
      const f = Phaser.Math.Clamp(ahead / METEOR_LEAD, 0, 1);
      const gy = this.screenY(m.def.y);
      m.rock.setVisible(true).setPosition(m.def.x + 160 * f, gy - 700 * f).setRotation(t * 6);
      if (Math.random() < 0.6) this.sparks.emitParticleAt(m.rock.x, m.rock.y - 10);
    }
  }

  /** Ice slide and black hole pull nudge where the crowd is heading. */
  private updatePulls(dt: number): void {
    this.slide = 0;
    if (this.phase !== 'run') return;
    for (const ice of this.ices) {
      const y = this.screenY(ice.y);
      if (Math.abs(y - PLAYER_Y) < ice.h / 2) this.slide = ice.push;
    }
    if (this.slide) {
      this.targetX = Phaser.Math.Clamp(this.targetX + this.slide * dt, ROAD_LEFT + 30, ROAD_RIGHT - 30);
      this.crowdX += this.slide * dt * 0.5;
    }
    for (const b of this.blackHoles) {
      const dy = this.screenY(b.def.y) - PLAYER_Y;
      if (Math.abs(dy) > b.def.pull) continue;
      const strength = 1 - Math.abs(dy) / b.def.pull;
      const k = 1 - Math.exp(-2.4 * strength * dt);
      this.targetX = Phaser.Math.Linear(this.targetX, b.def.x, k);
      this.crowdX = Phaser.Math.Linear(this.crowdX, b.def.x, k);
    }
  }

  private checkBiomeHazards(): void {
    if (this.visibleCount() === 0) return;
    const countBefore = this.count;
    const band = this.crowdDepth() + 16;
    let hit = false;
    const sweep = (src: object, test: (x: number, y: number) => boolean, how: KillHow) => {
      for (let i = this.visibleCount() - 1; i >= 0; i--) {
        if (this.slotHitBy[i] === src) continue;
        if (test(this.cx + this.curX[i], PLAYER_Y + this.curY[i])) {
          if (this.killRunner(i, how, src)) hit = true;
          if (this.count <= 0) return;
        }
      }
    };

    for (const l of this.lasers) {
      const ly = this.screenY(l.def.y);
      if (Math.abs(ly - PLAYER_Y) > band) continue;
      const gl = l.gapX - l.def.gapW / 2 + 6;
      const gr = l.gapX + l.def.gapW / 2 - 6;
      sweep(l, (x, y) => Math.abs(y - ly) < 7 && (x < gl || x > gr), 'zap');
    }
    for (const sp of this.spinners) {
      const sy = this.screenY(sp.def.y);
      if (Math.abs(sy - PLAYER_Y) > sp.def.len * FLATTEN + band) continue;
      const a = sp.sprite.rotation;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      sweep(sp, (x, y) => {
        const dx = x - sp.def.x;
        const dy = y - sy;
        const along = dx * ux + dy * uy;
        if (Math.abs(along) > sp.def.len) return false;
        return Math.abs(-dx * uy + dy * ux) < 13;
      }, 'pop');
    }
    for (const b of this.blackHoles) {
      const by = this.screenY(b.def.y);
      if (Math.abs(by - PLAYER_Y) > b.def.core + band) continue;
      const r2 = b.def.core * b.def.core;
      sweep(b, (x, y) => (x - b.def.x) ** 2 + ((y - by) / FLATTEN) ** 2 < r2, 'fall');
    }
    for (const m of this.meteors) {
      if (m.done || this.distance < m.def.y) continue;
      m.done = true;
      m.rock.setVisible(false);
      m.ring.setVisible(false);
      const my = this.screenY(m.def.y);
      this.burst.setParticleTint(0xff7a1a);
      this.burst.explode(30, m.def.x, my);
      this.sparks.explode(20, m.def.x, my);
      this.cameras.main.shake(180, 0.012);
      Sfx.clash();
      sweep(m, (x, y) => (x - m.def.x) ** 2 + ((y - my) / FLATTEN) ** 2 < METEOR_R * METEOR_R, 'burn');
    }
    for (const c of this.roadCoins) {
      if (c.done) continue;
      const cy = this.screenY(c.def.y);
      if (cy > PLAYER_Y + band) {
        c.done = true;
        continue;
      }
      if (Math.abs(cy - PLAYER_Y) < band && Math.abs(c.def.x - this.cx) < this.crowdHalfW() + 18) {
        c.done = true;
        this.coinsPicked++;
        this.tweens.add({ targets: c.sprite, y: '-=60', alpha: 0, scale: 1.6, duration: 260 });
        this.sparks.explode(6, c.def.x, cy);
        Sfx.coin(Math.min(1, this.coinsPicked / 30));
        this.floater(c.def.x, cy - 40, `+${fmt(this.coinValue)}`, '#ffd23f', 28);
      }
    }

    if (hit) {
      this.pendingLoss += countBefore - this.count;
      this.layoutCrowd();
      this.cameras.main.shake(60, 0.003);
      this.hurtFlash(0.35);
      this.streak = 0;
    }
  }

  private checkEnemies(): void {
    const crowdFront = PLAYER_Y - this.crowdRadius() * FLATTEN;
    for (const e of this.enemies) {
      if (e.done) continue;
      const ey = this.screenY(e.def.y);
      const eRad = this.enemyRadius(e);
      if (ey + eRad * FLATTEN + 8 < crowdFront) continue;
      if (Math.abs(e.x - this.cx) < this.crowdHalfW() + eRad + 12) {
        this.phase = 'battle';
        this.battle = e;
        this.battleClock = 0;
        this.startFight(this.power === 'giant' ? e.count : Math.min(this.strength(), e.count), BATTLE_MS);
        Sfx.whoosh();
        this.zoomTo(1.06, 180);
        return;
      }
      // Slipped past it.
      if (ey - eRad * FLATTEN > PLAYER_Y + this.crowdRadius() * FLATTEN) e.done = true;
    }
  }

  /** Both crowds lose the same number each tick until one side is empty. */
  private updateBattle(deltaMs: number): void {
    const e = this.battle;
    if (!e) return;
    this.battleClock += deltaMs;
    while (this.battleClock >= BATTLE_TICK_MS && this.phase === 'battle') {
      this.battleClock -= BATTLE_TICK_MS;
      const giant = this.power === 'giant';
      const k = this.fightBite(e.count, giant ? Infinity : this.strength());
      e.count -= k;
      // Giants stomp: they lose one for every three they take down. MIGHT makes each runner worth more.
      const ours = Math.min(this.count, Math.ceil(k / (giant ? 3 : this.might)));
      this.count -= ours;
      const ey = this.screenY(e.def.y);
      const midY = (ey + PLAYER_Y - this.crowdRadius() * FLATTEN) / 2;
      const midX = (e.x + this.cx) / 2;
      this.popBlue.explode(4, midX + Phaser.Math.Between(-20, 20), midY + 8);
      this.popRed.explode(4, midX + Phaser.Math.Between(-20, 20), midY - 8);
      this.sparks.explode(4, midX + Phaser.Math.Between(-30, 30), midY);
      this.clashFx(midX, midY, ENEMY_STYLE[e.def.type].color);
      this.layoutCrowd();
      this.cameras.main.shake(40, 0.003 + this.fightProgress() * 0.004);
      Sfx.clash();
      // Enemy number jitters while it drains.
      e.label.setScale(1.25 + this.fightProgress() * 0.3).setAngle(Phaser.Math.Between(-8, 8));
      this.tweens.add({ targets: e.label, scale: 1, angle: 0, duration: 80 });
      this.pendingLoss += ours;

      if (this.count <= 0) {
        this.clashGlow.setVisible(false);
        this.lose();
      } else if (e.count <= 0) {
        e.done = true;
        e.label.setVisible(false);
        this.layoutEnemy(e, ey);
        this.battle = null;
        this.phase = 'run';
        // Hit-stop + punch: the satisfying "crunch" of winning a fight.
        this.freezeMs = 90;
        this.cameras.main.setZoom(1.12);
        this.zoomTo(1, 260);
        this.burst.setParticleTint(COLORS.bad);
        this.burst.explode(30, e.x, ey);
        this.koFx(e.x, ey, ENEMY_STYLE[e.def.type].color, 1);
        this.cameras.main.shake(160, 0.008);
        Sfx.battleWin();
        this.showCombo(e.def.type === 'brute' ? 'SMASHED!' : Phaser.Utils.Array.GetRandom(['CRUSHED!', 'K.O.!', 'REKT!', 'EZ!']), '#ff5cf0');
        this.afterEnemyDown(e, ey);
      }
    }
  }

  /** Starts a fixed-length fight that drains `total` from both sides in `ms`. */
  private startFight(total: number, ms: number): void {
    this.fightTotal = Math.max(1, total);
    this.fightDrained = 0;
    this.fightTicks = 0;
    this.fightMs = ms;
  }

  private fightProgress(): number {
    return Math.min(1, (this.fightTicks * BATTLE_TICK_MS) / this.fightMs);
  }

  /**
   * How many to take this tick. Follows an ease-in curve over the fight's
   * fixed length, so 20K and 200 both end on time and the end is the fastest
   * part. Past the deadline it finishes whatever is left at once.
   */
  private fightBite(a: number, b: number): number {
    this.fightTicks++;
    const p = this.fightProgress();
    if (p >= 1) return Math.min(a, b);
    const target = Math.ceil(this.fightTotal * (0.45 * p + 0.55 * p * p));
    const k = Math.max(0, target - this.fightDrained);
    this.fightDrained += k;
    return Math.min(k, a, b);
  }

  /** Per-tick battle light show at the point where the two sides meet. */
  private clashFx(x: number, y: number, foe: number): void {
    const p = this.fightProgress();
    this.clashGlow
      .setVisible(true)
      .setPosition(x + Phaser.Math.Between(-10, 10), y)
      .setTint(Math.random() < 0.5 ? 0xffffff : foe)
      .setAlpha(0.55 + Math.random() * 0.35)
      .setDisplaySize(140 + p * 120 + Math.random() * 60, (140 + p * 120) * 0.8);
    this.slash(x + Phaser.Math.Between(-30, 30), y + Phaser.Math.Between(-16, 16), Math.random() < 0.5 ? this.crowdColor : foe);
    if (Math.random() < 0.5) this.slash(x + Phaser.Math.Between(-30, 30), y + Phaser.Math.Between(-16, 16), 0xffffff);
    if (this.fightTicks % 5 === 0) this.ring(x, y, Math.random() < 0.5 ? foe : this.crowdColor, 1.6 + p * 1.6, 320);
  }

  private slash(x: number, y: number, color: number): void {
    const s = this.slashes[this.slashIdx];
    this.slashIdx = (this.slashIdx + 1) % SLASHES;
    this.tweens.killTweensOf(s);
    s.setPosition(x, y).setTint(color).setAngle(Phaser.Math.Between(0, 180)).setScale(0.3, 1.2).setAlpha(1).setVisible(true);
    this.tweens.add({ targets: s, scaleX: 1.3, scaleY: 0.2, alpha: 0, duration: 170, ease: 'Quad.Out', onComplete: () => s.setVisible(false) });
  }

  private ring(x: number, y: number, color: number, scale: number, ms: number): void {
    const r = this.rings[this.ringIdx];
    this.ringIdx = (this.ringIdx + 1) % RINGS;
    this.tweens.killTweensOf(r);
    r.setPosition(x, y).setTint(color).setScale(0.2, 0.2 * FLATTEN).setAlpha(1).setVisible(true);
    this.tweens.add({ targets: r, scaleX: scale, scaleY: scale * FLATTEN, alpha: 0, duration: ms, ease: 'Quad.Out', onComplete: () => r.setVisible(false) });
  }

  /** Knockout: light rays, double shock ring, sparkle shower. */
  private koFx(x: number, y: number, color: number, size: number): void {
    this.clashGlow.setVisible(false);
    this.tweens.killTweensOf(this.rays);
    this.rays.setPosition(x, y).setTint(color).setScale(0.2 * size).setAlpha(0.9).setAngle(0).setVisible(true);
    this.tweens.add({ targets: this.rays, scale: 1.1 * size, angle: 40, alpha: 0, duration: 650, ease: 'Cubic.Out', onComplete: () => this.rays.setVisible(false) });
    this.ring(x, y, 0xffffff, 4 * size, 380);
    this.time.delayedCall(90, () => this.ring(x, y, color, 6 * size, 520));
    this.sparks.explode(Math.round(24 * size), x, y);
  }

  // ---------------------------------------------------------------- power-ups

  private checkPowers(): void {
    const band = this.crowdDepth() + 16;
    for (const p of this.powers) {
      if (p.done) continue;
      const py = this.screenY(p.def.y);
      if (py > PLAYER_Y + band) {
        p.done = true;
        continue;
      }
      if (Math.abs(py - PLAYER_Y) < band && Math.abs(p.def.x - this.cx) < this.crowdHalfW() + 26) {
        p.done = true;
        const halo = p.sprite.getData('halo') as Phaser.GameObjects.Image;
        this.tweens.killTweensOf([p.sprite, halo]);
        this.tweens.add({ targets: [p.sprite, halo], scale: '*=2.4', alpha: 0, duration: 240 });
        this.ring(p.def.x, py, POWERS[p.def.type].color, 4, 360);
        this.activatePower(p.def.type);
      }
    }
  }

  private activatePower(type: PowerType): void {
    const info = POWERS[type];
    this.setPower(null);
    this.power = type;
    this.powerLeft = info.ms;
    this.powerIcon.setTexture(`power_${type}`).setVisible(true);
    this.powerText.setText(info.name).setColor(info.css);
    this.powerBar.setFillStyle(info.color).setVisible(true);
    this.showCombo(info.name + '!', info.css);
    this.screenFlash(info.color, 0.3);
    this.burst.setParticleTint(info.color);
    this.burst.explode(30, this.cx, PLAYER_Y - 30);
    Sfx.powerUp();
    if (type === 'giant') this.cameras.main.shake(260, 0.012);
  }

  /** Clears the active power-up's visuals (null) before switching. */
  private setPower(type: PowerType | null): void {
    this.power = type;
    if (!type) {
      this.powerLeft = 0;
      this.powerIcon.setVisible(false);
      this.powerText.setText('');
      this.powerBar.setVisible(false);
      this.bubble.setVisible(false);
      this.flames.emitting = false;
    }
  }

  private updatePower(deltaMs: number): void {
    if (!this.power) return;
    if (this.phase === 'over' || this.phase === 'ladder') return this.setPower(null);
    this.powerLeft -= deltaMs;
    if (this.powerLeft <= 0) return this.setPower(null);
    const frac = this.powerLeft / POWERS[this.power].ms;
    this.powerBar.width = 140 * frac;
    // Blink in the last second.
    const blink = this.powerLeft < 1000 && Math.floor(this.powerLeft / 120) % 2 === 0;
    this.powerIcon.setAlpha(blink ? 0.3 : 1);
    const rad = this.crowdRadius();

    if (this.power === 'shield') {
      const sc = (rad + 26) / 28;
      this.bubble
        .setVisible(!blink)
        .setPosition(this.cx, PLAYER_Y)
        .setScale(sc, sc * FLATTEN + 0.1)
        .setAlpha(0.6 + Math.sin(this.elapsed * 10) * 0.2);
    }
    if (this.power === 'flame') this.updateFlame(deltaMs / 1000, rad);
  }

  /** Flamethrower: a fire cone from the crowd's front melts enemies and bosses ahead. */
  private updateFlame(dt: number, rad: number): void {
    const front = PLAYER_Y - rad * FLATTEN - 10;
    this.flames.emitting = this.phase === 'run' || this.phase === 'battle' || this.phase === 'boss';
    this.flames.setPosition(this.cx, front);
    for (const e of this.enemies) {
      if (e.done || e.count <= 0) continue;
      const ey = this.screenY(e.def.y);
      if (ey < front - 360 || ey > PLAYER_Y + 20 || Math.abs(e.x - this.cx) > rad + 70) continue;
      const burn = Math.min(e.count, Math.max(1, Math.round(e.def.count * 1.1 * dt)));
      e.count -= burn;
      if (Math.random() < 0.5) this.sparks.explode(2, e.x + Phaser.Math.Between(-20, 20), ey);
      if (e.count <= 0) this.enemyDown(e, 'TOASTED!', 0xff7a1a);
    }
    const b = this.boss;
    if (b && !b.done && this.phase === 'boss') {
      b.hp = Math.max(0, b.hp - Math.max(1, Math.round(b.def.hp * 0.3 * dt)));
    }
  }

  /** ZOMBIE skin: part of a beaten enemy group joins the crowd. */
  private convertFoes(e: Enemy): void {
    const share = (this.skin.ability.convert ?? 0) + this.recruit;
    if (!share) return;
    const joined = Math.max(1, Math.round(e.def.count * share));
    this.changeCount(this.count + joined);
    this.floater(this.cx, PLAYER_Y - this.crowdRadius() * FLATTEN - 150, `+${fmt(joined)} JOINED`, '#7dff3a', 34);
  }

  // ---------------------------------------------------------------- loadout

  /** Fighting strength: runners × MIGHT. */
  private strength(): number {
    return Math.floor(this.count * this.might);
  }

  private makeCrate(def: WeaponDef): void {
    const w = WEAPONS[def.type];
    const halo = this.scroll(glow(this, def.x, 0, w.color, 160, 0.8).setDepth(8), def.y);
    const sprite = this.scroll(this.add.image(def.x, 0, `weapon_${def.type}`).setDepth(9), def.y);
    const tag = this.scroll(
      this.add.text(def.x, 0, w.name, { fontFamily: FONT, fontSize: '16px', color: w.css, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(9),
      def.y + 46,
    );
    this.tweens.add({ targets: sprite, angle: { from: -8, to: 8 }, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: halo, alpha: 0.35, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.crates.push({ def, sprite, halo, tag, done: false });
  }

  private checkCrates(): void {
    const band = this.crowdRadius() * FLATTEN + 18;
    for (const c of this.crates) {
      if (c.done) continue;
      const cy = this.screenY(c.def.y);
      if (cy > PLAYER_Y + band) {
        c.done = true;
        continue;
      }
      if (Math.abs(cy - PLAYER_Y) < band && Math.abs(c.def.x - this.cx) < this.crowdHalfW() + 30) {
        c.done = true;
        this.tweens.killTweensOf([c.sprite, c.halo]);
        this.tweens.add({ targets: [c.sprite, c.halo, c.tag], scale: '*=2.2', alpha: 0, duration: 240 });
        this.ring(c.def.x, cy, WEAPONS[c.def.type].color, 4, 360);
        this.equipWeapon(c.def.type);
      }
    }
  }

  /**
   * Every weapon pickup is +1 level (up to MAX). A different weapon swaps the
   * gun but keeps the level, so the run only ever gets stronger.
   */
  private equipWeapon(type: WeaponType): void {
    const w = WEAPONS[type];
    const same = this.weapon === type;
    if (same && this.weaponLv >= MAX_WEAPON_LV) {
      this.floater(this.cx, PLAYER_Y - 140, `${w.name} MAX`, w.css, 34);
      Sfx.coin(1);
      return;
    }
    this.weapon = type;
    this.weaponLv = Math.min(MAX_WEAPON_LV, this.weaponLv + 1);
    this.weaponClock = 300;
    this.showCombo(this.weaponLv === 1 ? `${w.name}!` : `${w.name} LV${this.weaponLv}!`, w.css);
    this.screenFlash(w.color, 0.3);
    this.burst.setParticleTint(w.color);
    this.burst.explode(30, this.cx, PLAYER_Y - 30);
    Sfx.powerUp();
    this.refreshLoadoutHud();
  }

  private refreshLoadoutHud(): void {
    if (this.weapon) {
      const w = WEAPONS[this.weapon];
      this.weaponIcon.setTexture(`weapon_${this.weapon}`).setVisible(true);
      this.weaponText.setText(w.name).setColor(w.css);
      this.weaponPips.setText(`LV ${this.weaponLv}  ` + '●'.repeat(this.weaponLv) + '○'.repeat(MAX_WEAPON_LV - this.weaponLv)).setColor(w.css);
      this.tweens.add({ targets: this.weaponIcon, scale: { from: 1.3, to: 0.7 }, duration: 260, ease: 'Back.Out' });
    }
    const lines: string[] = [];
    if (this.might > 1) lines.push(`MIGHT x${fmtMult(this.might)}`);
    if (this.recruit > 0) lines.push(`RECRUIT ${Math.round(this.recruit * 100)}%`);
    if (this.dodge > 0) lines.push(`DODGE ${Math.round(this.dodge * 100)}%`);
    this.perkText.setText(lines.join('\n'));
  }

  /** Shared knockout for kills that aren't a crowd fight (flamethrower, weapons). */
  private enemyDown(e: Enemy, word: string, color: number): void {
    const ey = this.screenY(e.def.y);
    e.done = true;
    e.count = 0;
    e.label.setVisible(false);
    this.layoutEnemy(e, ey);
    if (this.battle === e) {
      this.battle = null;
      this.phase = 'run';
      this.clashGlow.setVisible(false);
      this.zoomTo(1, 200);
    }
    this.burst.setParticleTint(color);
    this.burst.explode(24, e.x, ey);
    this.ring(e.x, ey, color, 3.5, 320);
    Sfx.battleWin();
    this.showCombo(word, css(color));
    this.afterEnemyDown(e, ey);
  }

  /** Whatever happens after any enemy group is beaten: RECRUIT/zombie joins, elite drop. */
  private afterEnemyDown(e: Enemy, ey: number): void {
    e.tag?.setVisible(false);
    e.ring?.setVisible(false);
    this.convertFoes(e);
    if (e.elite) this.dropLoot(ELITE_DROP[e.def.type], e.x, ey);
  }

  /** Elite loot: an orb pops out of the beaten group and flies into the crowd. */
  private dropLoot(type: DropType, x: number, y: number): void {
    const d = DROPS[type];
    const halo = glow(this, x, y, d.color, 150, 0.9).setDepth(25);
    const orb = this.add.image(x, y, `drop_${type}`).setDepth(26).setScale(0.3);
    const name = this.add
      .text(x, y, d.name, { fontFamily: FONT, fontSize: '22px', color: d.css, stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(26)
      .setAlpha(0);
    const upY = Math.max(140, y - 80);
    this.tweens.add({ targets: [orb, halo], y: upY, duration: 300, ease: 'Back.Out' });
    this.tweens.add({ targets: orb, scale: 1.3, angle: 360, duration: 300, ease: 'Back.Out' });
    this.tweens.add({ targets: name, y: upY - 46, alpha: 1, duration: 260, ease: 'Back.Out' });
    this.sparks.explode(16, x, y);
    Sfx.coin(2);
    this.time.delayedCall(560, () => {
      this.tweens.add({ targets: name, alpha: 0, duration: 200 });
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: 420,
        ease: 'Quad.In',
        onUpdate: (tw) => {
          const v = tw.getValue() ?? 0;
          const tx = this.cx;
          const ty = PLAYER_Y - 20;
          orb.setPosition(Phaser.Math.Linear(x, tx, v), Phaser.Math.Linear(upY, ty, v) - Math.sin(v * Math.PI) * 60).setScale(1.3 - v * 0.6);
          halo.setPosition(orb.x, orb.y);
        },
        onComplete: () => {
          orb.destroy();
          halo.destroy();
          name.destroy();
          if (this.phase !== 'over') this.applyDrop(type);
        },
      });
    });
  }

  private applyDrop(type: DropType): void {
    const d = DROPS[type];
    if (type === 'blaster') {
      this.equipWeapon('blaster');
      return;
    }
    let word: string;
    if (type === 'might') {
      this.might = Math.min(MIGHT_MAX, this.might + MIGHT_STEP);
      word = `MIGHT x${fmtMult(this.might)}!`;
    } else if (type === 'recruit') {
      this.recruit = Math.min(RECRUIT_MAX, this.recruit + RECRUIT_STEP);
      word = `RECRUIT ${Math.round(this.recruit * 100)}%!`;
    } else {
      this.dodge = Math.min(SWIFT_MAX, this.dodge + SWIFT_STEP);
      word = `DODGE ${Math.round(this.dodge * 100)}%!`;
    }
    this.showCombo(word, d.css);
    this.screenFlash(d.color, 0.25);
    this.ring(this.cx, PLAYER_Y, d.color, 5, 420);
    this.burst.setParticleTint(d.color);
    this.burst.explode(26, this.cx, PLAYER_Y - 30);
    Sfx.powerUp();
    this.refreshLoadoutHud();
  }

  private crowdFront(): number {
    return PLAYER_Y - this.crowdRadius() * FLATTEN - 6;
  }

  /** Living enemy groups ahead of the crowd within `range`, nearest first. */
  private targetsAhead(range: number): Enemy[] {
    const front = this.crowdFront();
    const out: Enemy[] = [];
    for (const e of this.enemies) {
      if (e.done || e.count <= 0) continue;
      const ey = this.screenY(e.def.y);
      if (ey < 40 || ey > front + 30 || front - ey > range) continue;
      out.push(e);
    }
    return out.sort((a, b) => a.def.y - b.def.y);
  }

  /** Boss is a target once it's on screen ahead, or while you fight it. */
  private bossTarget(range: number): boolean {
    const b = this.boss;
    if (!b || b.done || b.hp <= 0) return false;
    if (this.phase === 'boss') return true;
    const by = this.screenY(b.def.y);
    return by > 60 && this.crowdFront() - by < range && by < this.crowdFront();
  }

  private bossPoint(): { x: number; y: number } {
    return { x: GAME_WIDTH / 2, y: this.screenY(this.boss!.def.y) - 70 };
  }

  private damageEnemy(e: Enemy, amount: number, word: string): void {
    if (e.done || e.count <= 0) return;
    e.acc += amount * this.might;
    const n = Math.floor(e.acc);
    if (n < 1) return;
    e.acc -= n;
    e.count = Math.max(0, e.count - n);
    if (e.count <= 0) this.enemyDown(e, word, this.weapon ? WEAPONS[this.weapon].color : 0xffffff);
  }

  private damageBoss(amount: number): void {
    const b = this.boss;
    if (!b || b.done || b.hp <= 0) return;
    b.acc += amount * this.might;
    const n = Math.floor(b.acc);
    if (n < 1) return;
    b.acc -= n;
    b.hp = Math.max(0, b.hp - n);
    const w = Math.max(0, (256 * b.hp) / b.def.hp);
    b.bar.width = w;
    b.label.setText(`BOSS  ${fmt(b.hp)}`);
    // In the fight, updateBoss calls the knockout; before it, weapons can finish it.
    if (b.hp <= 0 && this.phase !== 'boss') this.bossDown(b, this.screenY(b.def.y));
  }

  /** Fires the carried weapon and moves its projectiles. */
  private updateWeapons(deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    const armed = this.weapon !== null && (this.phase === 'run' || this.phase === 'battle' || this.phase === 'boss');
    if (armed && this.weapon) {
      const stats = weaponStats(this.weapon, this.weaponLv);
      if (this.weapon === 'laser') this.updateLaser(dt, stats.dmg, stats.range, stats.extra);
      else {
        this.weaponClock -= deltaMs;
        if (this.weaponClock <= 0) {
          this.weaponClock = stats.interval;
          this.fireWeapon(this.weapon, stats.dmg, stats.range, stats.extra);
        }
      }
    }
    if (!armed || this.weapon !== 'laser') {
      this.beam.setVisible(false);
      this.beamCore.setVisible(false);
      this.beamHit.setVisible(false);
    }
    this.updateBolts(dt);
    this.updateArcs(deltaMs);
  }

  private fireWeapon(type: WeaponType, dmg: number, range: number, extra: number): void {
    const targets = this.targetsAhead(range);
    const boss = this.bossTarget(range);
    if (!targets.length && !boss) return;
    const front = this.crowdFront();
    if (type === 'blaster') {
      for (let k = 0; k < extra; k++) {
        const t = targets.length ? targets[k % targets.length] : null;
        const dx = (k - (extra - 1) / 2) * 18;
        this.spawnBolt(this.cx + dx, front, t, !t, false, dmg, WEAPONS.blaster.color);
      }
      Sfx.shoot();
    } else if (type === 'rockets') {
      const t = targets[0] ?? null;
      this.spawnBolt(this.cx, front, t, !t, true, dmg, WEAPONS.rockets.color);
      Sfx.whoosh();
    } else if (type === 'tesla') {
      // Chain from the crowd through the nearest groups (and the boss).
      const pts = [this.cx, front];
      for (const e of targets.slice(0, extra)) {
        const ey = this.screenY(e.def.y);
        pts.push(e.x, ey);
        this.sparks.explode(5, e.x, ey);
        this.damageEnemy(e, e.def.count * dmg, 'ZAPPED!');
      }
      if (boss && pts.length / 2 - 1 < extra) {
        const p = this.bossPoint();
        pts.push(p.x, p.y);
        this.damageBoss(this.boss!.def.hp * dmg * BOSS_DMG);
      }
      this.arcs.push({ pts, life: 170 });
      Sfx.zap();
    }
  }

  private spawnBolt(x: number, y: number, target: Enemy | null, boss: boolean, rocket: boolean, dmg: number, color: number): void {
    const b = this.bolts.find((q) => !q.live);
    if (!b) return;
    b.live = true;
    b.rocket = rocket;
    b.target = target;
    b.boss = boss;
    b.dmg = dmg;
    b.vx = (Math.random() - 0.5) * (rocket ? 260 : 40);
    b.vy = rocket ? -380 : -900;
    b.img
      .setTexture(rocket ? 'rocket' : 'dot')
      .setTint(color)
      .setScale(rocket ? 1.3 : 1.6, rocket ? 1.3 : 3)
      .setPosition(x, y)
      .setVisible(true);
  }

  private updateBolts(dt: number): void {
    for (const b of this.bolts) {
      if (!b.live) continue;
      let tx: number | null = null;
      let ty = 0;
      if (b.target && !b.target.done && b.target.count > 0) {
        tx = b.target.x;
        ty = this.screenY(b.target.def.y);
      } else if (b.boss && this.boss && !this.boss.done) {
        const p = this.bossPoint();
        tx = p.x;
        ty = p.y;
      }
      if (tx !== null) {
        const dx = tx - b.img.x;
        const dy = ty - b.img.y;
        const d = Math.hypot(dx, dy) || 1;
        const sp = b.rocket ? 720 : 1000;
        const steer = 1 - Math.exp(-(b.rocket ? 5 : 18) * dt);
        b.vx += ((dx / d) * sp - b.vx) * steer;
        b.vy += ((dy / d) * sp - b.vy) * steer;
        if (d < (b.rocket ? 22 : 16)) {
          this.boltHit(b, tx, ty);
          continue;
        }
      }
      b.img.x += b.vx * dt;
      b.img.y += b.vy * dt;
      b.img.rotation = Math.atan2(b.vy, b.vx) + Math.PI / 2;
      if (b.rocket && Math.random() < 0.5) this.sparks.explode(1, b.img.x, b.img.y + 8);
      if (b.img.y < -40 || b.img.y > GAME_HEIGHT + 40 || b.img.x < -40 || b.img.x > GAME_WIDTH + 40) {
        b.live = false;
        b.img.setVisible(false);
      }
    }
  }

  private boltHit(b: Bolt, x: number, y: number): void {
    b.live = false;
    b.img.setVisible(false);
    if (!b.rocket) {
      this.sparks.explode(3, x, y);
      if (b.target) this.damageEnemy(b.target, b.target.def.count * b.dmg, 'BLASTED!');
      else if (b.boss) this.damageBoss(this.boss!.def.hp * b.dmg * BOSS_DMG);
      return;
    }
    // Rocket: blast hits every group near the impact.
    const blast = weaponStats('rockets', this.weaponLv).extra;
    for (const e of this.enemies) {
      if (e.done || e.count <= 0) continue;
      const ey = this.screenY(e.def.y);
      if (Math.hypot(e.x - x, (ey - y) / FLATTEN) < blast + this.enemyRadius(e)) this.damageEnemy(e, e.def.count * b.dmg, 'BOOM!');
    }
    if (b.boss || (this.boss && !this.boss.done && this.bossTarget(9999) && Math.hypot(GAME_WIDTH / 2 - x, this.bossPoint().y - y) < blast + 80)) {
      this.damageBoss(this.boss!.def.hp * b.dmg * BOSS_DMG);
    }
    this.burst.setParticleTint(WEAPONS.rockets.color);
    this.burst.explode(18, x, y);
    this.ring(x, y, 0xffb15c, blast / 22, 300);
    this.cameras.main.shake(90, 0.004);
    Sfx.boom();
  }

  /** Laser: a continuous beam straight ahead that melts the first thing in it. */
  private updateLaser(dt: number, dps: number, range: number, width: number): void {
    const front = this.crowdFront();
    const ahead = this.targetsAhead(range);
    // Only switched on when there's something to shoot at.
    if (!ahead.length && !this.bossTarget(range)) {
      this.beam.setVisible(false);
      this.beamCore.setVisible(false);
      this.beamHit.setVisible(false);
      return;
    }
    let hit: Enemy | null = null;
    let hitY = Math.max(20, front - range);
    for (const e of ahead) {
      if (Math.abs(e.x - this.cx) > this.enemyRadius(e) + width / 2) continue;
      const ey = this.screenY(e.def.y);
      if (ey > hitY) {
        hit = e;
        hitY = ey;
      }
    }
    let onBoss = false;
    if (!hit && this.bossTarget(range) && Math.abs(this.cx - GAME_WIDTH / 2) < 110) {
      onBoss = true;
      hitY = this.bossPoint().y;
    }
    const len = Math.max(0, front - hitY);
    const flicker = 0.85 + Math.random() * 0.3;
    this.beam.setVisible(true).setPosition(this.cx, front).setSize(width * flicker, len).setAlpha(0.55 + Math.random() * 0.2);
    this.beamCore.setVisible(true).setPosition(this.cx, front).setSize(Math.max(3, width * 0.3), len);
    this.beamHit.setVisible(!!hit || onBoss).setPosition(this.cx, hitY).setDisplaySize(70 + width * 2 * flicker, (70 + width * 2) * 0.7);
    if (hit) {
      this.damageEnemy(hit, hit.def.count * dps * dt, 'MELTED!');
      if (Math.random() < 0.4) this.sparks.explode(1, this.cx + Phaser.Math.Between(-10, 10), hitY);
      Sfx.laser();
    } else if (onBoss) {
      this.damageBoss(this.boss!.def.hp * dps * BOSS_DMG * dt);
      if (Math.random() < 0.4) this.sparks.explode(1, this.cx, hitY);
      Sfx.laser();
    }
  }

  private updateArcs(deltaMs: number): void {
    this.zaps.clear();
    if (!this.arcs.length) return;
    const color = WEAPONS.tesla.color;
    for (const a of this.arcs) {
      a.life -= deltaMs;
      const alpha = Math.max(0, a.life / 170);
      for (let i = 0; i + 3 < a.pts.length; i += 2) {
        const [x0, y0, x1, y1] = [a.pts[i], a.pts[i + 1], a.pts[i + 2], a.pts[i + 3]];
        // Jagged bolt, re-rolled every frame so it crackles.
        const seg = 7;
        const nx = -(y1 - y0);
        const ny = x1 - x0;
        const nl = Math.hypot(nx, ny) || 1;
        let px = x0;
        let py = y0;
        for (let s = 1; s <= seg; s++) {
          const t = s / seg;
          const off = s === seg ? 0 : (Math.random() - 0.5) * 34;
          const qx = x0 + (x1 - x0) * t + (nx / nl) * off;
          const qy = y0 + (y1 - y0) * t + (ny / nl) * off;
          this.zaps.lineStyle(7, color, 0.35 * alpha).lineBetween(px, py, qx, qy);
          this.zaps.lineStyle(3, 0xffffff, alpha).lineBetween(px, py, qx, qy);
          px = qx;
          py = qy;
        }
      }
    }
    this.arcs = this.arcs.filter((a) => a.life > 0);
  }

  // ---------------------------------------------------------------- shooters

  private updateShooters(deltaMs: number): void {
    const dt = deltaMs / 1000;
    for (const e of this.enemies) {
      if (e.done || e.def.type !== 'shooter') continue;
      const ey = this.screenY(e.def.y);
      // Fires while it's ahead of the crowd and on screen.
      if (ey < 80 || ey > PLAYER_Y - 120) continue;
      e.reload -= deltaMs;
      if (e.reload > 0) continue;
      e.reload = 650;
      const b = this.bullets.find((q) => !q.live);
      if (!b) continue;
      const tx = this.cx + Phaser.Math.Between(-20, 20);
      const ty = PLAYER_Y;
      const d = Math.hypot(tx - e.x, ty - ey) || 1;
      const sp = 560;
      b.live = true;
      b.vx = ((tx - e.x) / d) * sp;
      // The world scrolls toward the crowd, so lead the shot a little less.
      b.vy = ((ty - ey) / d) * sp;
      b.img.setPosition(e.x, ey + 10).setVisible(true);
      this.sparks.explode(4, e.x, ey + 10);
      Sfx.tap();
    }
    for (const b of this.bullets) {
      if (!b.live) continue;
      b.img.x += b.vx * dt;
      b.img.y += b.vy * dt;
      const dx = b.img.x - this.cx;
      const dy = (b.img.y - PLAYER_Y) / FLATTEN;
      const r = this.crowdRadius() + 4;
      if (dx * dx + dy * dy < r * r && this.visibleCount() > 0) {
        b.live = false;
        b.img.setVisible(false);
        // Hits the runner nearest the impact.
        let best = 0;
        let bestD = Infinity;
        for (let i = 0; i < this.visibleCount(); i++) {
          const q = (this.cx + this.curX[i] - b.img.x) ** 2 + (PLAYER_Y + this.curY[i] - b.img.y) ** 2;
          if (q < bestD) [best, bestD] = [i, q];
        }
        const before = this.count;
        this.killRunner(best, 'zap');
        this.pendingLoss += before - this.count;
        this.layoutCrowd();
        this.hurtFlash(0.2);
      } else if (b.img.y > GAME_HEIGHT + 20 || b.img.x < 0 || b.img.x > GAME_WIDTH) {
        b.live = false;
        b.img.setVisible(false);
      }
    }
  }

  // ---------------------------------------------------------------- boss

  private checkBoss(): void {
    const b = this.boss;
    if (!b || b.done || this.phase !== 'run') return;
    const by = this.screenY(b.def.y);
    if (by < PLAYER_Y - this.crowdRadius() * FLATTEN - 30) return;
    this.phase = 'boss';
    this.battleClock = 0;
    this.hitAcc = 0;
    this.startFight(Math.min(this.strength(), b.hp), BOSS_FIGHT_MS);
    b.slamClock = BOSS_SLAM_MS * 0.6;
    this.tweens.add({ targets: b.aura, alpha: 0.9, duration: 300 });
    Sfx.whoosh();
    this.zoomTo(1.08, 240);
    this.showCombo('BOSS FIGHT!', '#ff4f7b');
  }

  /** The crowd throws itself at the boss; the boss slams back every so often. */
  private updateBoss(deltaMs: number): void {
    const b = this.boss;
    if (!b) return;
    const by = this.screenY(b.def.y);
    this.battleClock += deltaMs;
    b.slamClock += deltaMs;
    while (this.battleClock >= BATTLE_TICK_MS && this.phase === 'boss') {
      this.battleClock -= BATTLE_TICK_MS;
      const k = this.fightBite(this.strength(), b.hp);
      b.hp -= k;
      const ours = Math.min(this.count, Math.ceil(k / this.might));
      this.count -= ours;
      this.pendingLoss += ours;
      const hx = GAME_WIDTH / 2 + Phaser.Math.Between(-60, 60);
      const hy = by - Phaser.Math.Between(30, 130);
      this.popBlue.explode(3, hx, by - 20);
      this.sparks.explode(4, hx, hy);
      this.clashFx(hx, hy, this.view.biome.edge);
      // A brief brightening, not a white-out: hits land many times a second.
      b.sprite.setTint(0x505050).setTintMode(Phaser.TintModes.ADD);
      this.time.delayedCall(30, () => b.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY));
      // Damage numbers pop off the boss every few hits.
      this.hitAcc += k;
      if (this.fightTicks % 6 === 0) {
        this.floater(hx, hy - 40, `-${fmt(this.hitAcc)}`, '#ffe14d', 30);
        this.hitAcc = 0;
      }
      this.layoutCrowd();
      Sfx.clash();
    }
    const w = Math.max(0, (256 * b.hp) / b.def.hp);
    b.bar.width = w;
    // The white "damage trail" catches up behind the red bar.
    b.lag.width = Math.max(w, b.lag.width - (deltaMs / 1000) * 260);
    b.barGlow.setPosition(b.bar.x + w, b.bar.y).setAlpha(w > 0 ? 0.9 : 0);
    b.label.setText(`BOSS  ${fmt(b.hp)}`);

    if (this.count <= 0) return this.lose();
    if (b.hp <= 0) return this.bossDown(b, by);

    if (b.slamClock >= BOSS_SLAM_MS) {
      b.slamClock = 0;
      // Ground slam: squash, shockwave, a chunk of the crowd goes flying.
      this.tweens.add({ targets: b.sprite, scaleY: BOSS_ART * 0.8, scaleX: BOSS_ART * 1.13, duration: 90, yoyo: true });
      b.shock.setAlpha(1).setScale(1, FLATTEN);
      this.ring(GAME_WIDTH / 2, by, 0xff3d6e, 7, 480);
      this.screenFlash(0xff3d6e, 0.25);
      this.tweens.add({ targets: b.shock, scaleX: 6, scaleY: 6 * FLATTEN, alpha: 0, duration: 420, ease: 'Quad.Out' });
      const lost = this.guarded() ? 0 : Math.max(1, Math.round(this.count * 0.08));
      this.count -= lost;
      this.pendingLoss += lost;
      if (lost) for (let i = 0; i < 6; i++) this.ghost(this.cx + Phaser.Math.Between(-50, 50), PLAYER_Y + Phaser.Math.Between(-20, 20), 'pop');
      this.layoutCrowd();
      this.cameras.main.shake(220, 0.014);
      this.hurtFlash(0.7);
      Sfx.gateBad();
      if (this.count <= 0) this.lose();
    }
  }

  private bossDown(b: Boss, by: number): void {
    b.done = true;
    this.phase = 'run';
    this.freezeMs = 220;
    this.cameras.main.setZoom(1.15);
    this.zoomTo(1, 400);
    this.cameras.main.shake(500, 0.02);
    this.screenFlash(0xffffff, 0.8);
    this.burst.setParticleTint(this.view.biome.edge);
    this.burst.explode(60, GAME_WIDTH / 2, by - 60);
    this.confetti.explode(80, GAME_WIDTH / 2, by - 60);
    this.tweens.add({ targets: [b.sprite, b.bar, b.barBg, b.label, b.lag, b.barGlow, b.aura], alpha: 0, duration: 300 });
    this.koFx(GAME_WIDTH / 2, by - 80, this.view.biome.edge, 1.8);
    this.tweens.killTweensOf(b.sprite);
    this.tweens.add({ targets: b.sprite, scale: BOSS_ART * 1.6, angle: 25, duration: 300 });
    this.flashText('BOSS DOWN!', 0.75);
    Sfx.jackpot();

    // Chest drops where the boss stood and pops open.
    this.chest = Math.round(chestCoins(this.level.level, Math.random()) * coinMultiplier(SaveManager.state.upgrades.coins));
    const chest = this.add.image(GAME_WIDTH / 2, by - 200, 'chest').setDepth(22).setScale(1.6);
    this.tweens.add({
      targets: chest,
      y: by - 60,
      duration: 380,
      ease: 'Bounce.Out',
      onComplete: () => {
        this.sparks.explode(30, chest.x, chest.y);
        this.floater(chest.x, chest.y - 50, `CHEST +${fmt(this.chest)}`, '#ffd23f', 40);
        Sfx.coin(1);
        this.tweens.add({ targets: chest, alpha: 0, y: chest.y - 40, delay: 500, duration: 300, onComplete: () => chest.destroy() });
      },
    });
  }

  // ---------------------------------------------------------------- finish

  private startLadder(): void {
    this.phase = 'ladder';
    this.flushLoss(LOSS_FLUSH_S);
    Sfx.whoosh();
    this.confetti.explode(20, GAME_WIDTH / 2, PLAYER_Y - 60);
    this.arrived = this.count;
    this.multiplier = 1;
    this.nextStep = 0;
    this.targetX = GAME_WIDTH / 2;
  }

  private updateLadder(): void {
    const step = this.steps[this.nextStep];
    if (!step) return this.finishLadder();
    if (this.distance < step.trackY) return;

    if (this.count < step.cost) return this.finishLadder();

    // Pay for the step: some of the crowd stays behind on it.
    const shown = Math.min(STAYERS_PER_STEP, step.cost);
    for (let k = 0; k < shown; k++) {
      const s = step.stayers[k];
      s.setVisible(true).setScale(0);
      this.tweens.add({ targets: s, scale: RUN_ART, duration: 160, delay: k * 20, ease: 'Back.Out' });
    }
    this.changeCount(this.count - step.cost, true);
    this.multiplier = step.mult;
    this.nextStep++;
    this.tweens.add({ targets: step.band, alpha: 1, duration: 100, yoyo: true });
    this.flashText(`x${fmtMult(step.mult)}`, 0.9 + Math.min(0.5, this.nextStep * 0.04));
    Sfx.ladderStep(this.nextStep);
    this.burst.setParticleTint(step.band.fillColor);
    this.burst.explode(14, this.cx, PLAYER_Y - 30);
    this.cameras.main.shake(60, 0.002 + this.nextStep * 0.0006);
    this.floater(this.cx + 90, PLAYER_Y - 60, `-${fmt(step.cost)}`, '#ffffff', 34);

    if (this.count <= 0 || this.nextStep >= this.steps.length) this.finishLadder();
  }

  private finishLadder(): void {
    this.phase = 'over';
    this.dust.emitting = false;
    this.freezeMs = 120;
    this.cameras.main.shake(220, 0.008);
    this.zoomPunch(1.1, 140);
    this.flashText(`x${fmtMult(this.multiplier)}!`, 1.3);
    Sfx.fanfare(this.multiplier);
    this.confetti.explode(60 + this.multiplier * 10, GAME_WIDTH / 2, PLAYER_Y);
    this.time.delayedCall(250, () => this.confetti.explode(40, GAME_WIDTH * 0.25, PLAYER_Y - 100));
    this.time.delayedCall(450, () => this.confetti.explode(40, GAME_WIDTH * 0.75, PLAYER_Y - 100));
    const lvl = this.level.level;
    const coins = this.skinCoins(winCoins(lvl, this.multiplier, SaveManager.state.upgrades.coins, this.playerLevel) + this.roadCoinTotal() + this.chest);
    const xp = Math.round(winXp(lvl, this.multiplier) * (this.skin.ability.xp ?? 1));
    this.endRun({ count: this.arrived, level: lvl, won: true, multiplier: this.multiplier, coins, xp, ...this.stats() }, 1100);
  }

  private lose(): void {
    this.phase = 'over';
    this.clashGlow.setVisible(false);
    this.count = 0;
    this.layoutCrowd();
    this.dust.emitting = false;
    this.cameras.main.shake(260, 0.012);
    this.hurtFlash(1);
    this.zoomTo(1.08, 700);
    this.freezeMs = 120;
    this.showCombo('OUCH!', '#ff4f7b');
    Sfx.lose();
    const progress = this.distance / this.level.finishY;
    const lvl = this.level.level;
    const coins = this.skinCoins(lossCoins(lvl, progress, SaveManager.state.upgrades.coins, this.playerLevel) + this.roadCoinTotal() + this.chest);
    const xp = Math.round(lossXp(lvl, progress) * (this.skin.ability.xp ?? 1));
    this.endRun({ count: 0, level: lvl, won: false, multiplier: 1, coins, xp, ...this.stats() }, 700);
  }

  private stats(): Pick<RunResult, 'peak' | 'crits' | 'jackpots' | 'roadCoins' | 'chest'> {
    return { peak: this.peak, crits: this.crits, jackpots: this.jackpots, roadCoins: this.roadCoinTotal(), chest: this.chest };
  }

  /** GOLD skin bonus on everything the run paid. */
  private skinCoins(n: number): number {
    return Math.round(n * (this.skin.ability.coins ?? 1));
  }

  /** GOLD RUSH coins picked up, with the coin perk applied. */
  private roadCoinTotal(): number {
    return Math.round(this.coinsPicked * this.coinValue * coinMultiplier(SaveManager.state.upgrades.coins));
  }

  // ---------------------------------------------------------------- juice

  /** Floating number / word that rises and fades. Pooled. */
  private floater(x: number, y: number, text: string, color: string, size = 40): void {
    const t = this.floaters[this.floaterIdx];
    this.floaterIdx = (this.floaterIdx + 1) % FLOATERS;
    this.tweens.killTweensOf(t);
    batchText(t, () => t.setText(text).setColor(color).setFontSize(size));
    t.setPosition(x + Phaser.Math.Between(-12, 12), y).setVisible(true).setAlpha(1).setScale(0.3);
    this.tweens.add({ targets: t, scale: 1, duration: 140, ease: 'Back.Out' });
    this.tweens.add({ targets: t, y: y - 90, alpha: 0, delay: 160, duration: 560, ease: 'Quad.In', onComplete: () => t.setVisible(false) });
  }

  /** Shows the hazard losses of the last moment as one "-N". */
  private flushLoss(dt: number): void {
    // A fight shows its total once, when it ends.
    if (this.pendingLoss <= 0 || this.phase === 'battle') return;
    this.lossClock += dt;
    if (this.lossClock < LOSS_FLUSH_S) return;
    this.lossClock = 0;
    this.floater(this.cx, PLAYER_Y - this.crowdRadius() * FLATTEN - 120, `-${fmt(this.pendingLoss)}`, '#ff4f7b', 38);
    this.pendingLoss = 0;
  }

  private showCombo(word: string, color = '#2ee59d'): void {
    const t = this.comboText;
    this.tweens.killTweensOf(t);
    t.setText(word);
    setGradient(t, '#ffffff', color);
    t.setText(word).setVisible(true).setAlpha(1).setScale(0.2).setAngle(Phaser.Math.Between(-10, 10));
    this.tweens.add({ targets: t, scale: 1, angle: 0, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: t, alpha: 0, y: { from: 260, to: 230 }, delay: 520, duration: 260, onComplete: () => t.setVisible(false).setY(260) });
  }

  private hurtFlash(strength: number): void {
    this.tweens.killTweensOf(this.hurt);
    this.hurt.setAlpha(0.55 * strength);
    this.tweens.add({ targets: this.hurt, alpha: 0, duration: 260 + strength * 200 });
  }

  /** Quick zoom in and back: an impact you can feel. */
  private zoomPunch(zoom: number, duration: number): void {
    const cam = this.cameras.main;
    const base = cam.zoom;
    this.tweens.add({ targets: cam, zoom: base * zoom, duration, yoyo: true, ease: 'Quad.Out' });
  }

  private zoomTo(zoom: number, duration: number): void {
    const cam = this.cameras.main;
    this.tweens.killTweensOf(cam);
    this.tweens.add({ targets: cam, zoom, duration, ease: 'Sine.easeInOut' });
  }

  private flashText(text: string, scale: number): void {
    this.tweens.killTweensOf(this.bigText);
    this.bigText.setText(text).setVisible(true).setAlpha(1).setScale(scale * 0.4);
    this.tweens.add({ targets: this.bigText, scale, duration: 160, ease: 'Back.Out' });
    this.tweens.add({ targets: this.bigText, alpha: 0, delay: 500, duration: 250 });
  }

  private endRun(result: RunResult, delay: number): void {
    Platform.levelEnded(result.level, result.won);
    this.time.delayedCall(delay, () => this.scene.start(SCENES.result, result));
  }
}
