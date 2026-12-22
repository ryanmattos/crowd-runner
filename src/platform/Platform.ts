import { PlatformImpl } from './PlatformImpl';
import { PlaygamaPlatform } from './PlaygamaPlatform';

/** `vite build --mode playgama` swaps in the Playgama Bridge backend. */
export const Platform: PlatformImpl = import.meta.env.MODE === 'playgama' ? new PlaygamaPlatform() : new PlatformImpl();

if (import.meta.env.DEV) {
  // Lets you test pause/resume locally: __platform.setPaused(true)
  (window as unknown as { __platform: PlatformImpl }).__platform = Platform;
}
