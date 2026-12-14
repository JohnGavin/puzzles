import { defineConfig } from 'vite';

// Relative asset paths, so the built dist/ works under any sub-path (GitHub Pages serves it below /<repo>/).
export default defineConfig({
  base: './',
});
