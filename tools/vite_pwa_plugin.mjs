// Vite plugin (ours, no Workbox) that turns the build into an installable,
// offline web app. It is the one place these values are derived:
//   - the app name: <meta name="application-name"> in the source index.html;
//   - the colours: the two `--bg` values in that file (light first, then dark);
//   - the file list and its hash: every file in dist/ except sw.js.
// At build time it injects the manifest link and theme-color tags, writes
// dist/manifest.webmanifest, and writes dist/sw.js from src/sw/sw.js with the
// list and hash filled in.

import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

export const MANIFEST_FILE = 'manifest.webmanifest';
export const WORKER_FILE = 'sw.js';
export const ICON_FILES = [
  { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

// Every file below `dir`, as sorted posix paths relative to it, except sw.js at the top.
export async function listFiles(dir) {
  const out = [];
  async function walk(rel) {
    const entries = await readdir(join(dir, rel), { withFileTypes: true });
    for (const e of entries) {
      const path = rel ? posix.join(rel, e.name) : e.name;
      if (e.isDirectory()) await walk(path);
      else if (e.isFile() && path !== WORKER_FILE) out.push(path);
    }
  }
  await walk('');
  return out.sort();
}

// A stable hash of the names and contents, so a changed byte or a renamed file gives a new one.
export async function hashFiles(dir, files) {
  const h = createHash('sha256');
  for (const f of files) {
    const body = await readFile(join(dir, f));
    h.update(`${f}\0${body.length}\0`);
    h.update(body);
  }
  return h.digest('hex').slice(0, 16);
}

export async function precache(dir) {
  const files = await listFiles(dir);
  return { files, hash: await hashFiles(dir, files) };
}

// Fills the placeholders of src/sw/sw.js. Throws if one is missing, so a template edit cannot go unnoticed.
export function fillWorker(template, files, hash) {
  const marks = ['/* __FILES__ */ []', "'__HASH__'"];
  for (const m of marks) if (!template.includes(m)) throw new Error(`sw.js template has no placeholder ${m}`);
  return template.replace(marks[0], JSON.stringify(files)).replace(marks[1], JSON.stringify(hash));
}

// The name and colours, read from the source index.html. Throws if one is missing.
export function readIdentity(html) {
  const name = /<meta\s+name="application-name"\s+content="([^"]+)"/.exec(html)?.[1];
  if (!name) throw new Error('index.html has no <meta name="application-name" content="...">');
  const colours = [...html.matchAll(/--bg:\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => m[1]);
  if (colours.length < 2) throw new Error(`index.html needs a light and a dark --bg colour, found ${colours.length}`);
  return { name, light: colours[0], dark: colours[1] };
}

export function manifestFor({ name, light }) {
  return {
    id: './',
    name,
    short_name: name,
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: light,
    theme_color: light,
    icons: ICON_FILES,
  };
}

export default function pwa() {
  let root = process.cwd();
  let outDir = 'dist';
  let identity = null;
  let isBuild = false;
  return {
    name: 'puzzles-pwa',
    apply: 'build',
    configResolved(config) {
      isBuild = config.command === 'build';
      root = config.root;
      outDir = join(config.root, config.build.outDir);
    },
    async buildStart() {
      if (isBuild) identity = readIdentity(await readFile(join(root, 'index.html'), 'utf8'));
    },
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: MANIFEST_FILE }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'theme-color', content: identity.light, media: '(prefers-color-scheme: light)' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'theme-color', content: identity.dark, media: '(prefers-color-scheme: dark)' }, injectTo: 'head' },
      ];
    },
    async closeBundle() {
      if (!identity) return;
      const manifest = manifestFor(identity);
      await writeFile(join(outDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
      const built = JSON.parse(await readFile(join(outDir, MANIFEST_FILE), 'utf8'));
      if (built.name !== identity.name || built.short_name !== identity.name) {
        throw new Error(`manifest name "${built.name}" differs from the application-name "${identity.name}"`);
      }
      const { files, hash } = await precache(outDir);
      for (const icon of ICON_FILES) {
        if (!files.includes(`${icon.src}`)) throw new Error(`the build has no ${icon.src}`);
      }
      const template = await readFile(join(root, 'src/sw/sw.js'), 'utf8');
      await writeFile(join(outDir, WORKER_FILE), fillWorker(template, files, hash));
    },
  };
}
