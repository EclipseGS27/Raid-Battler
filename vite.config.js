import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    assetsDir: 'js',
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
  },
});
