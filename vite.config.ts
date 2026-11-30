import { defineConfig } from 'vite';

// YouTube Playables serves the bundle from an arbitrary path, so every
// asset URL must be relative ('./'). Phaser is split into its own chunk so
// no single file grows past the 512 KiB "SHOULD" limit more than needed.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 2048,
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
