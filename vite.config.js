import { defineConfig } from 'vite';

import pwa from './tools/vite_pwa_plugin.mjs';

// Relative asset paths, so the built dist/ works under any sub-path (GitHub Pages serves it below /<repo>/).
// The plugin makes the build an installable, offline web app (manifest and service worker).
export default defineConfig({
  base: './',
  plugins: [pwa()],
});
