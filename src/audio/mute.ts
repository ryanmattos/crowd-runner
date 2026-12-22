import type Phaser from 'phaser';
import { Platform } from '../platform/Platform';
import { SaveManager } from '../save/SaveManager';

/** Silent when the host says so or the player muted the game. */
export function applyMute(game: Phaser.Game): void {
  game.sound.mute = !Platform.isAudioEnabled() || SaveManager.state.muted;
}

export function toggleMute(game: Phaser.Game): void {
  void SaveManager.update({ muted: !SaveManager.state.muted });
  applyMute(game);
}
