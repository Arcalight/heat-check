import { defineConfig } from 'vite';

// Relative base so the build works under any path, including GitHub Pages.
// Each published build carries the number of the workflow run that made it.
const version = process.env.GITHUB_RUN_NUMBER ?? 'dev';

export default defineConfig({
  plugins: [{ name: 'version', transformIndexHtml: (html) => html.replaceAll('%VERSION%', version) }],
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
