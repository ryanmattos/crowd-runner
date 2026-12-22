import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

/** The visible part of the world, in the scene's 540x960 coordinates. */
export interface View {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

/**
 * The game is laid out in a 540x960 column. Scale.EXPAND makes the canvas
 * fill the whole window, so there is extra space beside the column (desktop,
 * square) or above and below it (tall phones). This keeps the column centered
 * and calls `apply` now and on every resize, for things that must reach the
 * window edges (backgrounds, flashes).
 */
export function fitView(scene: Phaser.Scene, apply?: (v: View) => void): View {
  const v = {} as View;
  const update = () => {
    const { width, height } = scene.scale;
    const left = (GAME_WIDTH - width) / 2;
    const top = (GAME_HEIGHT - height) / 2;
    Object.assign(v, { left, top, width, height, right: left + width, bottom: top + height, cx: GAME_WIDTH / 2, cy: GAME_HEIGHT / 2 });
    scene.cameras.main.setScroll(left, top);
    apply?.(v);
  };
  update();
  scene.scale.on(Phaser.Scale.Events.RESIZE, update);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off(Phaser.Scale.Events.RESIZE, update));
  return v;
}
