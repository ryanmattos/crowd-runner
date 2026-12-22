import Phaser from 'phaser';
import { toggleMute } from '../audio/mute';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';

/** Round sound on/off button. Only on hosts that want one (see Platform). */
export function makeMuteButton(scene: Phaser.Scene, x: number, y: number): void {
  if (!Platform.wantsMuteButton) return;
  const bg = scene.add.circle(0, 0, 25, 0x000000, 0.45).setStrokeStyle(3, 0xffffff, 0.8);
  const icon = scene.add.image(0, 0, iconKey());
  const button = scene.add.container(x, y, [bg, icon]).setDepth(60).setSize(64, 64).setInteractive({ useHandCursor: true });
  button.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation(); // don't steer the crowd
    toggleMute(scene.game);
    icon.setTexture(iconKey());
  });
}

const iconKey = () => (SaveManager.state.muted ? 'icon_muted' : 'icon_sound');
