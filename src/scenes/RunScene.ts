import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { SaveManager } from '../save/SaveManager';
import { createRng } from '../util/rng';

/**
 * Core loop prototype: drag left/right to steer the crowd through math gates.
 * The road scrolls toward the player; the crowd stays near the bottom.
 */

type Op = '+' | 'x' | '-' | '÷';
interface GateDef {
  op: Op;
  value: number;
}
interface GateRow {
  y: number;
  left: GateDef;
  right: GateDef;
  objects: Phaser.GameObjects.GameObject[];
  used: boolean;
}

export interface RunResult {
  count: number;
  level: number;
  won: boolean;
}

const ROAD_LEFT = 50;
const ROAD_RIGHT = GAME_WIDTH - 50;
const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
const PLAYER_Y = GAME_HEIGHT - 220;
const SPEED = 320; // px / s
const ROWS = 8;
const ROW_SPACING = 520;
const MAX_VISIBLE = 150;
const START_COUNT = 10;

function apply(count: number, g: GateDef): number {
  switch (g.op) {
    case '+':
      return count + g.value;
    case '-':
      return count - g.value;
    case 'x':
      return count * g.value;
    case '÷':
      return Math.floor(count / g.value);
  }
}

export class RunScene extends Phaser.Scene {
  private count = START_COUNT;
  private crowdX = GAME_WIDTH / 2;
  private targetX = GAME_WIDTH / 2;
  private runners: Phaser.GameObjects.Image[] = [];
  private counterText!: Phaser.GameObjects.Text;
  private rows: GateRow[] = [];
  private distance = 0;
  private finishY = 0;
  private finished = false;
  private stripes: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super(SCENES.run);
  }

  create(): void {
    this.count = START_COUNT;
    this.crowdX = this.targetX = GAME_WIDTH / 2;
    this.distance = 0;
    this.finished = false;
    this.rows = [];
    this.runners = [];
    this.stripes = [];

    this.drawRoad();
    this.buildLevel(SaveManager.state.level);
    this.buildCrowd();

    this.counterText = this.add
      .text(0, 0, '', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '40px',
        color: COLORS.text,
        stroke: '#000000',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.targetX = Phaser.Math.Clamp(p.x, ROAD_LEFT + 30, ROAD_RIGHT - 30);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.targetX = Phaser.Math.Clamp(p.x, ROAD_LEFT + 30, ROAD_RIGHT - 30);
    });

    this.refreshCrowd();
  }

  private drawRoad(): void {
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, ROAD_W, GAME_HEIGHT, COLORS.road);
    this.add.rectangle(ROAD_LEFT, GAME_HEIGHT / 2, 6, GAME_HEIGHT, COLORS.roadEdge);
    this.add.rectangle(ROAD_RIGHT, GAME_HEIGHT / 2, 6, GAME_HEIGHT, COLORS.roadEdge);
    for (let y = 0; y < GAME_HEIGHT + 120; y += 120) {
      this.stripes.push(this.add.rectangle(GAME_WIDTH / 2, y, 8, 60, 0xffffff, 0.15).setData('base', y));
    }
  }

  private buildLevel(level: number): void {
    const rng = createRng(level * 9973 + 17);
    const pick = (good: boolean): GateDef => {
      if (good) {
        return rng() < 0.35
          ? { op: 'x', value: 2 + Math.floor(rng() * 2) }
          : { op: '+', value: 5 + Math.floor(rng() * (10 + level * 2)) };
      }
      return rng() < 0.3
        ? { op: '÷', value: 2 }
        : { op: '-', value: 3 + Math.floor(rng() * (6 + level * 2)) };
    };

    for (let i = 0; i < ROWS; i++) {
      const y = PLAYER_Y - 600 - i * ROW_SPACING;
      // Usually one good and one bad gate; sometimes both good so the choice is "how good".
      const bothGood = rng() < 0.25;
      const goodLeft = rng() < 0.5;
      const a = pick(true);
      const b = pick(bothGood);
      const left = goodLeft ? a : b;
      const right = goodLeft ? b : a;
      this.rows.push({ y, left, right, objects: this.makeGateRow(y, left, right), used: false });
    }
    this.finishY = PLAYER_Y - 600 - ROWS * ROW_SPACING;
    const finish = this.add.rectangle(GAME_WIDTH / 2, this.finishY, ROAD_W, 24, 0xffffff);
    finish.setData('worldY', this.finishY);
    this.rows.push({ y: this.finishY, left: { op: '+', value: 0 }, right: { op: '+', value: 0 }, objects: [finish], used: true });
  }

  private makeGateRow(y: number, left: GateDef, right: GateDef): Phaser.GameObjects.GameObject[] {
    const half = ROAD_W / 2;
    const out: Phaser.GameObjects.GameObject[] = [];
    [left, right].forEach((g, i) => {
      const x = ROAD_LEFT + half * i + half / 2;
      const good = g.op === '+' || g.op === 'x';
      const panel = this.add.image(x, y, 'gate').setDisplaySize(half - 16, 90).setTint(good ? COLORS.good : COLORS.bad);
      panel.setAlpha(0.75);
      const label = this.add
        .text(x, y, `${g.op}${g.value}`, {
          fontFamily: 'Arial Black, Arial, sans-serif',
          fontSize: '44px',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 6,
        })
        .setOrigin(0.5);
      panel.setData('worldY', y);
      label.setData('worldY', y);
      out.push(panel, label);
    });
    return out;
  }

  private buildCrowd(): void {
    for (let i = 0; i < MAX_VISIBLE; i++) {
      this.runners.push(this.add.image(0, 0, 'runner').setTint(COLORS.crowd).setVisible(false).setDepth(5));
    }
  }

  /** Sunflower (golden-angle) layout keeps any crowd size compact and round. */
  private refreshCrowd(): void {
    const visible = Math.min(this.count, MAX_VISIBLE);
    const golden = Math.PI * (3 - Math.sqrt(5));
    const spacing = 9;
    for (let i = 0; i < MAX_VISIBLE; i++) {
      const r = this.runners[i];
      if (i >= visible) {
        r.setVisible(false);
        continue;
      }
      const rad = spacing * Math.sqrt(i);
      const a = i * golden;
      r.setData('ox', Math.cos(a) * rad);
      r.setData('oy', Math.sin(a) * rad * 0.6);
      r.setVisible(true);
    }
    this.counterText.setText(String(Math.max(0, this.count)));
  }

  update(time: number, deltaMs: number): void {
    if (this.finished) return;
    const dt = Math.min(deltaMs, 50) / 1000;

    this.distance += SPEED * dt;
    this.crowdX = Phaser.Math.Linear(this.crowdX, this.targetX, 1 - Math.exp(-12 * dt));

    // Scroll world objects toward the player.
    for (const row of this.rows) {
      for (const o of row.objects) {
        const obj = o as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
        obj.y = (obj.getData('worldY') as number) + this.distance;
      }
    }
    for (const s of this.stripes) {
      s.y = ((s.getData('base') as number) + this.distance) % (GAME_HEIGHT + 120);
    }

    // Position the crowd with a little bob.
    const crowdHalf = Math.min(ROAD_W / 2 - 20, 9 * Math.sqrt(Math.min(this.count, MAX_VISIBLE)));
    const cx = Phaser.Math.Clamp(this.crowdX, ROAD_LEFT + crowdHalf, ROAD_RIGHT - crowdHalf);
    this.runners.forEach((r, i) => {
      if (!r.visible) return;
      r.x = cx + (r.getData('ox') as number);
      r.y = PLAYER_Y + (r.getData('oy') as number) + Math.sin(time / 90 + i) * 2;
    });
    this.counterText.setPosition(cx, PLAYER_Y - crowdHalf * 0.6 - 50);

    // Gate collisions.
    for (const row of this.rows) {
      if (row.used) continue;
      if (row.y + this.distance >= PLAYER_Y) {
        row.used = true;
        const gate = cx < GAME_WIDTH / 2 ? row.left : row.right;
        this.count = Math.max(0, apply(this.count, gate));
        this.cameras.main.shake(80, 0.004);
        this.refreshCrowd();
        if (this.count <= 0) return this.endRun(false);
      }
    }

    if (this.finishY + this.distance >= PLAYER_Y) this.endRun(true);
  }

  private endRun(won: boolean): void {
    this.finished = true;
    const result: RunResult = { count: this.count, level: SaveManager.state.level, won };
    this.time.delayedCall(400, () => this.scene.start(SCENES.result, result));
  }
}
