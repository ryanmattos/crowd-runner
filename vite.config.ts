import { copyFileSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import playgamaBridge from '@playgama/bridge/vite';

/**
 * Two targets share one codebase:
 *   vite build                  -> dist/           YouTube Playables (ytgame SDK)
 *   vite build --mode playgama  -> dist-playgama/  Playgama (Bridge SDK)
 */
export default defineConfig(({ mode }) => {
  const playgama = mode === 'playgama';
  return {
    // Both hosts serve the bundle from an arbitrary path, so every asset URL
    // must be relative ('./').
    base: './',
    plugins: playgama ? [playgamaBridge(), playgamaPage()] : [],
    build: {
      target: 'es2020',
      outDir: playgama ? 'dist-playgama' : 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      chunkSizeWarningLimit: 2048,
      // Phaser is split into its own chunk so no single file grows past the
      // 512 KiB "SHOULD" limit of Playables more than needed.
      rollupOptions: {
        output: {
          manualChunks: (id: string) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  };
});

/** Drops the YouTube SDK tag and ships the Bridge config next to index.html. */
function playgamaPage(): Plugin {
  const CONFIG = 'playgama-bridge-config.json';
  return {
    name: 'playgama-page',
    transformIndexHtml: (html) => html.replace(/\s*<!-- ytgame -->[\s\S]*?<!-- \/ytgame -->/, ''),
    configureServer(server) {
      server.middlewares.use(`/${CONFIG}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(readFileSync(`playgama/${CONFIG}`));
      });
    },
    writeBundle: (out) => copyFileSync(`playgama/${CONFIG}`, `${out.dir}/${CONFIG}`),
  };
}
