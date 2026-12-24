import { defineConfig } from 'vite';

// Relative base so the build works under any path, including GitHub Pages.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
