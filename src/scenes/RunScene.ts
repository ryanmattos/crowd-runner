import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import {
  applyGate,
  generateLevel,
  START_COUNT,
  type EnemyDef,
  type GateDef,
  type GateRowDef,
  type HoleDef,
  type LevelDef,
  type SawDef,
} from '../run/levelGen';
import { lossCoins, skinById, startBonus, winCoins } from '../meta/economy';
import { SaveManager } from '../save/SaveManager';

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
}

const ROAD_LEFT = 50;
const ROAD_RIGHT = GAME_WIDTH - 50;
const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
const PLAYER_Y = GAME_HEIGHT - 220;
const SPEED = 320; // px / s
const LADDER_SPEED = 240;
const MAX_VISIBLE = 150;
const ENEMY_MAX_VISIBLE = 60;
const SPACING = 9;
const FLATTEN = 0.6; // squash y for the fake top-down perspective
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const GHOSTS = 40;
const STEP_H = 120;
const LADDER_GAP = 60;
const STAYERS_PER_STEP = 7;
const BATTLE_TICK_MS = 45;
const FONT = 'Arial Black, Arial, sans-serif';

interface Scroller {
  obj: Phaser.GameObjects.Components.Transform;
  trackY: number;
}

interface GateRow {
  def: GateRowDef;
  used: boolean;
}

interface Saw {
  def: SawDef;
  sprite: Phaser.GameObjects.Image;
  x: number;
}

interface Enemy {
  def: EnemyDef;
  count: number;
  x: number;
  sprites: Phaser.GameObjects.Image[];
  label: Phaser.GameObjects.Text;
  done: boolean;
}

interface Step {
  trackY: number;
  mult: number;
  cost: number;
  stayers: Phaser.GameObjects.Image[];
  band: Phaser.GameObjects.Rectangle;
}

type Phase = 'run' | 'battle' | 'ladder' | 'over';

export class RunScene extends Phaser.Scene {
  private level!: LevelDef;
  private count = START_COUNT;
  private crowdX = GAME_WIDTH / 2;
  private targetX = GAME_WIDTH / 2;
  private cx = GAME_WIDTH / 2;
  private distance = 0;
  private elapsed = 0;
  private phase: Phase = 'run';
  private crowdColor: number = COLORS.crowd;

  // Crowd: pooled sprites; each one eases from its current offset to its slot.
  private runners: Phaser.GameObjects.Image[] = [];
  private curX = new Float32Array(MAX_VISIBLE);
  private curY = new Float32Array(MAX_VISIBLE);
  private tgtX = new Float32Array(MAX_VISIBLE);
  private tgtY = new Float32Array(MAX_VISIBLE);
  private counterText!: Phaser.GameObjects.Text;

  private scrollers: Scroller[] = [];
  private stripes: Phaser.GameObjects.Rectangle[] = [];
  private gateRows: GateRow[] = [];
  private saws: Saw[] = [];
  private holes: HoleDef[] = [];
  private enemies: Enemy[] = [];

  // Battle state.
  private battle: Enemy | null = null;
  private battleClock = 0;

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

  constructor() {
    super(SCENES.run);
  }

  create(): void {
    const save = SaveManager.state;
    this.crowdColor = skinById(save.skin).color;
    this.count = START_COUNT + startBonus(save.upgrades.start);
    this.crowdX = this.targetX = this.cx = GAME_WIDTH / 2;
    this.distance = 0;
    this.elapsed = 0;
    this.phase = 'run';
    this.runners = [];
    this.scrollers = [];
    this.stripes = [];
    this.gateRows = [];
    this.saws = [];
    this.holes = [];
    this.enemies = [];
    this.battle = null;
    this.battleClock = 0;
    this.arrived = 0;
    this.steps = [];
    this.nextStep = 0;
    this.multiplier = 1;
    this.ghosts = [];
    this.ghostIdx = 0;

    // Dev-only handle for playtest scripts; stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as { __run: RunScene }).__run = this;

    this.level = generateLevel(save.level, { left: ROAD_LEFT, right: ROAD_RIGHT });

    this.drawRoad();
    this.buildLevel();
    this.buildCrowd();
    this.buildEffects();

    this.counterText = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '40px', color: COLORS.text, stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(20);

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

    const steer = (p: Phaser.Input.Pointer) => {
      this.targetX = Phaser.Math.Clamp(p.x, ROAD_LEFT + 30, ROAD_RIGHT - 30);
    };
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => p.isDown && steer(p));
    this.input.on('pointerdown', steer);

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

  private drawRoad(): void {
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, ROAD_W, GAME_HEIGHT, COLORS.road);
    this.add.rectangle(ROAD_LEFT, GAME_HEIGHT / 2, 6, GAME_HEIGHT, COLORS.roadEdge).setDepth(2);
    this.add.rectangle(ROAD_RIGHT, GAME_HEIGHT / 2, 6, GAME_HEIGHT, COLORS.roadEdge).setDepth(2);
    for (let y = 0; y < GAME_HEIGHT + 120; y += 120) {
      this.stripes.push(this.add.rectangle(GAME_WIDTH / 2, y, 8, 60, 0xffffff, 0.15).setData('base', y));
    }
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
      }
    }
    this.makeLadder();
  }

  private makeGateRow(def: GateRowDef): void {
    const half = ROAD_W / 2;
    [def.left, def.right].forEach((g: GateDef, i) => {
      const x = ROAD_LEFT + half * i + half / 2;
      const good = g.op === '+' || g.op === 'x';
      const panel = this.add
        .image(x, 0, 'gate')
        .setDisplaySize(half - 16, 90)
        .setTint(good ? COLORS.good : COLORS.bad)
        .setAlpha(0.75)
        .setDepth(3);
      const label = this.add
        .text(x, 0, `${g.op}${g.value}`, { fontFamily: FONT, fontSize: '44px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 })
        .setOrigin(0.5)
        .setDepth(4);
      this.scroll(panel, def.y);
      this.scroll(label, def.y);
    });
    this.gateRows.push({ def, used: false });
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

  private makeEnemy(def: EnemyDef): void {
    const sprites: Phaser.GameObjects.Image[] = [];
    const visible = Math.min(def.count, ENEMY_MAX_VISIBLE);
    for (let i = 0; i < visible; i++) {
      sprites.push(this.add.image(0, -100, 'runner').setTint(COLORS.bad).setFlipY(true).setDepth(5));
    }
    const label = this.add
      .text(0, -100, String(def.count), { fontFamily: FONT, fontSize: '32px', color: '#ffd0dc', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(20);
    this.enemies.push({ def, count: def.count, x: def.x, sprites, label, done: false });
  }

  private makeLadder(): void {
    const finishY = this.level.finishY;
    // Checkered finish line at x1.
    for (let i = 0; i < 22; i++) {
      const x = ROAD_LEFT + 10 + i * 20;
      this.scroll(this.add.rectangle(x, 0, 20, 12, i % 2 ? 0x000000 : 0xffffff).setDepth(2), finishY + 6);
      this.scroll(this.add.rectangle(x, 0, 20, 12, i % 2 ? 0xffffff : 0x000000).setDepth(2), finishY - 6);
    }

    const from = Phaser.Display.Color.ValueToColor(COLORS.good);
    const to = Phaser.Display.Color.ValueToColor(0xffd23f);
    const n = this.level.ladder.length;
    this.level.ladder.forEach((step, i) => {
      const trackY = finishY + LADDER_GAP + i * STEP_H;
      const mid = trackY + STEP_H / 2;
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, n - 1, i);
      const color = Phaser.Display.Color.GetColor(c.r, c.g, c.b);
      // Each step is a little narrower than the one before: a staircase seen from above.
      const w = ROAD_W - i * 14;
      const band = this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, w, STEP_H - 8, color, 0.85).setDepth(1), mid);
      this.scroll(this.add.rectangle(GAME_WIDTH / 2, 0, w, 6, 0x000000, 0.3).setDepth(1), trackY + 3);
      this.scroll(
        this.add
          .text(GAME_WIDTH / 2, 0, `x${step.mult}`, { fontFamily: FONT, fontSize: '46px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 })
          .setOrigin(0.5)
          .setDepth(3),
        mid,
      );
      const stayers: Phaser.GameObjects.Image[] = [];
      for (let k = 0; k < STAYERS_PER_STEP; k++) {
        const sx = GAME_WIDTH / 2 + (k - (STAYERS_PER_STEP - 1) / 2) * ((w - 60) / STAYERS_PER_STEP);
        const img = this.add.image(sx, 0, 'runner').setTint(this.crowdColor).setVisible(false).setDepth(4);
        stayers.push(this.scroll(img, mid - 30));
      }
      this.steps.push({ trackY, mult: step.mult, cost: step.cost, stayers, band });
    });
  }

  private buildCrowd(): void {
    for (let i = 0; i < MAX_VISIBLE; i++) {
      this.runners.push(this.add.image(0, 0, 'runner').setTint(this.crowdColor).setVisible(false).setDepth(6));
    }
  }

  private buildEffects(): void {
    for (let i = 0; i < GHOSTS; i++) {
      this.ghosts.push(this.add.image(0, 0, 'runner').setVisible(false).setDepth(7));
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
    this.bigText = this.add
      .text(GAME_WIDTH / 2, 170, '', { fontFamily: FONT, fontSize: '96px', color: COLORS.accent, stroke: '#000000', strokeThickness: 10 })
      .setOrigin(0.5)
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
        r.setVisible(true);
      }
      const rad = SPACING * Math.sqrt(i);
      const a = i * GOLDEN;
      this.tgtX[i] = Math.cos(a) * rad;
      this.tgtY[i] = Math.sin(a) * rad * FLATTEN;
    }
    this.counterText.setText(String(Math.max(0, this.count)));
  }

  private changeCount(next: number): void {
    const before = this.count;
    this.count = Math.max(0, next);
    this.layoutCrowd();
    if (this.count > before) {
      this.tweens.killTweensOf(this.counterText);
      this.counterText.setScale(1);
      this.tweens.add({ targets: this.counterText, scale: 1.5, yoyo: true, duration: 120 });
    }
  }

  /**
   * Remove the runner in slot i. Each visible runner stands for count/visible
   * people, so a big crowd loses more per hit. The outermost runner steps into
   * the empty slot so the crowd closes the gap smoothly.
   */
  private killRunner(i: number, how: 'pop' | 'fall'): void {
    const visible = this.visibleCount();
    if (i >= visible) return;
    const x = this.cx + this.curX[i];
    const y = PLAYER_Y + this.curY[i];
    this.ghost(x, y, how);
    const loss = Math.max(1, Math.round(this.count / visible));
    this.count = Math.max(0, this.count - loss);
    const last = visible - 1;
    this.curX[i] = this.curX[last];
    this.curY[i] = this.curY[last];
  }

  private ghost(x: number, y: number, how: 'pop' | 'fall'): void {
    const g = this.ghosts[this.ghostIdx];
    this.ghostIdx = (this.ghostIdx + 1) % GHOSTS;
    this.tweens.killTweensOf(g);
    g.setPosition(x, y).setVisible(true).setAlpha(1).setScale(1).setAngle(0).setTint(this.crowdColor);
    if (how === 'fall') {
      this.tweens.add({ targets: g, scale: 0.15, alpha: 0.2, angle: 180, duration: 320, ease: 'Quad.In', onComplete: () => g.setVisible(false) });
    } else {
      this.popBlue.explode(6, x, y);
      this.tweens.add({ targets: g, scale: 1.6, alpha: 0, duration: 180, onComplete: () => g.setVisible(false) });
    }
  }

  // ---------------------------------------------------------------- loop

  update(time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.elapsed += dt;

    if (this.phase === 'run') this.distance += SPEED * dt;
    else if (this.phase === 'ladder') this.distance += LADDER_SPEED * dt;

    if (this.phase === 'run' || this.phase === 'ladder') {
      this.crowdX = Phaser.Math.Linear(this.crowdX, this.targetX, 1 - Math.exp(-12 * dt));
    }

    this.updateWorld(dt);
    this.updateCrowd(time, dt);

    switch (this.phase) {
      case 'run':
        this.checkGates();
        this.checkHazards();
        this.checkEnemies();
        if (this.phase === 'run' && this.count <= 0) this.lose();
        else if (this.phase === 'run' && this.distance >= this.level.finishY) this.startLadder();
        break;
      case 'battle':
        this.updateBattle(deltaMs);
        break;
      case 'ladder':
        this.updateLadder();
        break;
    }
  }

  private updateWorld(dt: number): void {
    for (const s of this.scrollers) s.obj.y = this.screenY(s.trackY);
    for (const s of this.stripes) {
      s.y = ((s.getData('base') as number) + this.distance) % (GAME_HEIGHT + 120);
    }
    for (const saw of this.saws) {
      const d = saw.def;
      saw.x = d.x + Math.sin(this.elapsed * d.speed + d.phase) * d.amp;
      saw.sprite.setPosition(saw.x, this.screenY(d.y));
      saw.sprite.rotation += dt * 14;
    }
    for (const e of this.enemies) {
      if (e.done) continue;
      const ey = this.screenY(e.def.y);
      // Enemies notice you when close and swarm toward your lane.
      if (ey > PLAYER_Y - 420 && this.phase === 'run') {
        e.x = Phaser.Math.Linear(e.x, this.cx, 1 - Math.exp(-3 * dt));
      }
      this.layoutEnemy(e, ey);
    }
  }

  private layoutEnemy(e: Enemy, ey: number): void {
    const visible = Math.min(e.count, ENEMY_MAX_VISIBLE);
    const t = this.elapsed;
    for (let i = 0; i < e.sprites.length; i++) {
      const s = e.sprites[i];
      if (i >= visible) {
        s.setVisible(false);
        continue;
      }
      const rad = SPACING * Math.sqrt(i);
      const a = i * GOLDEN;
      s.setVisible(true).setPosition(e.x + Math.cos(a) * rad, ey + Math.sin(a) * rad * FLATTEN + Math.sin(t * 11 + i) * 1.5);
    }
    e.label.setText(String(e.count)).setPosition(e.x, ey - SPACING * Math.sqrt(visible) * FLATTEN - 34);
  }

  private updateCrowd(time: number, dt: number): void {
    const rad = this.crowdRadius();
    const half = Math.min(ROAD_W / 2 - 20, rad);
    this.cx = Phaser.Math.Clamp(this.crowdX, ROAD_LEFT + half, ROAD_RIGHT - half);
    const k = 1 - Math.exp(-14 * dt);
    const visible = this.visibleCount();
    for (let i = 0; i < visible; i++) {
      this.curX[i] += (this.tgtX[i] - this.curX[i]) * k;
      this.curY[i] += (this.tgtY[i] - this.curY[i]) * k;
      const bob = this.phase === 'run' || this.phase === 'ladder' ? Math.sin(time / 90 + i) * 2 : 0;
      this.runners[i].setPosition(this.cx + this.curX[i], PLAYER_Y + this.curY[i] + bob);
    }
    this.counterText.setPosition(this.cx, PLAYER_Y - rad * FLATTEN - 44);
  }

  private checkGates(): void {
    for (const row of this.gateRows) {
      if (row.used || this.distance < row.def.y) continue;
      row.used = true;
      const gate = this.cx < GAME_WIDTH / 2 ? row.def.left : row.def.right;
      this.changeCount(applyGate(this.count, gate));
      this.cameras.main.shake(80, 0.004);
    }
  }

  private checkHazards(): void {
    const visibleBefore = this.visibleCount();
    if (visibleBefore === 0) return;
    const band = this.crowdRadius() * FLATTEN + 16;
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
          this.killRunner(i, 'pop');
          hit = true;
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
          this.killRunner(i, 'fall');
          hit = true;
          if (this.count <= 0) break;
        }
      }
    }

    if (hit) {
      this.layoutCrowd();
      this.cameras.main.shake(60, 0.003);
    }
  }

  private checkEnemies(): void {
    const crowdFront = PLAYER_Y - this.crowdRadius() * FLATTEN;
    for (const e of this.enemies) {
      if (e.done) continue;
      const ey = this.screenY(e.def.y);
      const eRad = SPACING * Math.sqrt(Math.min(e.count, ENEMY_MAX_VISIBLE));
      if (ey + eRad * FLATTEN + 8 < crowdFront) continue;
      if (Math.abs(e.x - this.cx) < this.crowdRadius() + eRad + 12) {
        this.phase = 'battle';
        this.battle = e;
        this.battleClock = 0;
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
      // Big fights still end in about a second: take bigger bites when both sides are large.
      const k = Math.min(this.count, e.count, Math.max(1, Math.ceil(Math.min(this.count, e.count) / 18)));
      e.count -= k;
      this.count -= k;
      const ey = this.screenY(e.def.y);
      const midY = (ey + PLAYER_Y - this.crowdRadius() * FLATTEN) / 2;
      const midX = (e.x + this.cx) / 2;
      this.popBlue.explode(4, midX + Phaser.Math.Between(-20, 20), midY + 8);
      this.popRed.explode(4, midX + Phaser.Math.Between(-20, 20), midY - 8);
      this.layoutCrowd();
      this.cameras.main.shake(40, 0.002);

      if (this.count <= 0) {
        this.lose();
      } else if (e.count <= 0) {
        e.done = true;
        e.label.setVisible(false);
        this.layoutEnemy(e, ey);
        this.battle = null;
        this.phase = 'run';
      }
    }
  }

  // ---------------------------------------------------------------- finish

  private startLadder(): void {
    this.phase = 'ladder';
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
      this.tweens.add({ targets: s, scale: 1, duration: 160, delay: k * 20, ease: 'Back.Out' });
    }
    this.changeCount(this.count - step.cost);
    this.multiplier = step.mult;
    this.nextStep++;
    this.tweens.add({ targets: step.band, alpha: 1, duration: 100, yoyo: true });
    this.flashText(`x${step.mult}`, 0.9);

    if (this.count <= 0 || this.nextStep >= this.steps.length) this.finishLadder();
  }

  private finishLadder(): void {
    this.phase = 'over';
    this.cameras.main.shake(160, 0.006);
    this.flashText(`x${this.multiplier}!`, 1.3);
    const coins = winCoins(this.level.level, this.multiplier, SaveManager.state.upgrades.coins);
    this.endRun({ count: this.arrived, level: this.level.level, won: true, multiplier: this.multiplier, coins }, 1100);
  }

  private lose(): void {
    this.phase = 'over';
    this.count = 0;
    this.layoutCrowd();
    this.cameras.main.shake(200, 0.008);
    const progress = this.distance / this.level.finishY;
    const coins = lossCoins(this.level.level, progress, SaveManager.state.upgrades.coins);
    this.endRun({ count: 0, level: this.level.level, won: false, multiplier: 1, coins }, 700);
  }

  private flashText(text: string, scale: number): void {
    this.tweens.killTweensOf(this.bigText);
    this.bigText.setText(text).setVisible(true).setAlpha(1).setScale(scale * 0.4);
    this.tweens.add({ targets: this.bigText, scale, duration: 160, ease: 'Back.Out' });
    this.tweens.add({ targets: this.bigText, alpha: 0, delay: 500, duration: 250 });
  }

  private endRun(result: RunResult, delay: number): void {
    this.time.delayedCall(delay, () => this.scene.start(SCENES.result, result));
  }
}
