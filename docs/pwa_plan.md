# Plan v2: Puzzles as an installable, offline web app (Pixel 8a, free)

## Goal
The owner opens https://johngavin.github.io/puzzles/ once in Chrome on the Pixel 8a and installs it from Chrome's menu. From then on they launch "Puzzles" from the app drawer and play all five games in airplane mode. New versions arrive by themselves. No account, no fee. Owner effort: one "merge" and three taps.

## Facts (checked 2026-12-28; CONFIRMED by Fable round 1 unless marked)
- Vite build (`base: './'`) into `dist/`, which holds `index.html`, one JS and one CSS file. `public/` is copied as-is and not hashed. Deployed by `pages.yml` under `/puzzles/`. GitHub Pages sends `cache-control: max-age=600` and a real 404 for a missing file.
- No runtime network use (pools imported at build time, Three.js bundled). Progress is in `localStorage`.
- Chrome's install criteria: a name, 192 and 512 px icons, `start_url`, `display`, HTTPS. A service worker is not required for install, but we need one for offline.
- Headless Chrome supports service workers, an offline reload, and `Page.getInstallabilityErrors` (which goes red with `no-manifest` on today's site).
- Since Chrome 68 the check for a new `sw.js` bypasses the HTTP cache. Without `skipWaiting`, a new worker takes over only after every window of the app is closed.
- `navigator.storage.persist()` is granted silently by Chrome for installed sites; other browsers prompt.
- `npm test` takes 3 min 34 s of CI's 10-minute limit; Chrome is on the runner image.
- `vite preview` serves at `/` and returns `index.html` for missing files, so it cannot stand in for Pages.

## Steps (one PR on branch feat/cc-20261228-204228)
1. **Icons.** `tools/make_icons.mjs` draws the icon in code (a simple grid-and-loop motif, our own design, no genre branding) and writes `public/icons/icon-192.png`, `icon-512.png` and `icon-maskable-512.png` directly with `node:zlib` (PNG writer, no image library). Its `--check` runs in `npm test`. It regenerates the pixel buffer and compares it, with width and height, against the inflated pixels of the committed PNG, using the decoder already in `tools/phone_check.mjs`. It does not compare file bytes, because the compressed bytes differ between zlib builds.
2. **Build plugin** `tools/vite_pwa_plugin.mjs` (ours), the one place where these values are derived:
   - The app name gets one home: a new `<meta name="application-name" content="Puzzles">` in `index.html`. The `<title>` holds a game name ("Bridges"), so it can't be that home. The plugin reads this meta and the `--bg` colours from the source `index.html` (lines 10 and 37 today), and it errors if either is missing.
   - `transformIndexHtml`: injects `<link rel="manifest" href="manifest.webmanifest">` and `<meta name="theme-color">` from those values.
   - `closeBundle`: writes `dist/manifest.webmanifest` (`name`/`short_name`, `start_url: "./"`, `scope: "./"`, `display: "standalone"`, background and theme colours, the three icons; no `orientation`, since the games support rotation). Then lists every file in `dist/` except `sw.js`, hashes their contents, and writes `dist/sw.js` from `src/sw/sw.js` with the list and the hash filled in.
   - The listing and hashing logic is a pure function with a node unit test: a fixture folder in, an exact list out, a stable hash, and a changed byte gives a new hash.
3. **Service worker** `src/sw/sw.js` (ours, no Workbox):
   - `install`: open cache `puzzles-<hash>` and fetch every listed file with `new Request(url, {cache: 'reload'})`, so it never stores a stale copy from the HTTP cache. Any failure fails the install, so a half-stored version never activates.
   - `activate`: delete every other `puzzles-*` cache; `clients.claim()`.
   - `fetch` (same-origin GET only):
     - Navigation requests to the scope root or `index.html` (query ignored): answer with this version's cached `index.html`, read only from this worker's own cache; use the network only if it is missing. Every other navigation uses the cache, else the network, so a direct link to an icon or a missing page is not swallowed.
     - Other requests: answer from the cache, else the network.
   - No `skipWaiting`. On an online launch the new version installs in the background, and it takes over after the app is fully closed. No mid-game swap.
4. **Registration** in `src/main.js`: if `'serviceWorker' in navigator`, register `./sw.js` (relative, `scope: './'`) after `load`. Only when `matchMedia('(display-mode: standalone)')` matches, call `navigator.storage.persist()`. Errors go to the console only.
5. **Checks:** `tools/offline_check.mjs`. In `ci.yml` and `pages.yml` it runs as its own step after `npm run build`, with its own timeout and `CHROME` set to the runner's `google-chrome`. It can't run inside `npm test`, which runs before the build and doesn't run `tools/*.mjs`. It measured about 20 s. It drives Chrome through the browser-level DevTools socket from `/json/version`, so it survives closing the last page.
   - The plugin also asserts that the built manifest's `name` and `short_name` equal the `application-name` meta.
   - Its own `node:http` server serves `dist/` under `/puzzles/`, returns 404 on a miss and sends `Cache-Control: max-age=600`, copying how Pages behaves.
   - Headless Chrome with a throwaway profile:
     - **Installability:** `Page.getInstallabilityErrors` returns `[]`.
     - **Precache:** the Cache Storage keys equal the precache list.
     - **No network for the page:** an online reload sends no request for the document to the server (counted server-side) and the navigation shows `workerStart > 0`.
     - **Offline:** `server.close()`, reload, then each of the five games draws (a canvas pixel sample is not blank), and a move made before the reload is still there.
     - **Update:** swap the served folder for a rebuild with one changed file (same origin, same port), launch online, close every page, relaunch: the new hash is in use and the old cache is gone.
   - **Falsify each check once:**
     - Drop one file from the list: the offline check fails.
     - Remove the manifest link: the installability check fails.
     - Register `/sw.js` with an absolute path: the checks fail under `/puzzles/`.
     - Make navigation go network-first: the no-request check fails.
     - Skip the old-cache cleanup: the update check fails.
   - Runs in `ci.yml` and before deploy in `pages.yml`.
6. **After deploy** (the session does this; no owner step):
   - `curl` the live `manifest.webmanifest`, `sw.js` and icons, checking for status 200 and the right content types.
   - Run the same checks against the live URL. For the offline reload, use `Network.setCacheDisabled` plus blocking the network, and never `ignoreCache`.
   - Report the result before telling the owner to install.
7. **Docs:**
   - `README.md` gets "Install on your phone": in Chrome, More (⋮) → "Install and create shortcut" → Install. Older Chrome versions call it "Add to home screen".
   - It also gets the "kill switch" steps (see Kill switch below).
   - `docs/phone_checklist.md` gets two lines: install, then an airplane-mode launch.

## Kill switch
One home: the variable `PWA_KILL_SWITCH` (`"1"` = on) in the top-level `env:` of `pages.yml`; the build plugin reads it.
- **Worker:** `src/sw/kill_sw.js`. `install` calls `skipWaiting()` (the normal worker never does, so without it the kill worker would wait behind the old one that holds the page). `activate` deletes every `puzzles-*` cache, claims the pages, unregisters itself and navigates each window to its own URL, so it reloads with no worker.
- **Build:** with the switch on, the plugin writes `kill_sw.js` as `dist/sw.js` (no placeholders, no file list) and defines `__PWA_KILL__`, so `src/main.js` registers nothing. A page that kept registering `./sw.js` would put the kill worker back and reload in a loop. The manifest stays.
- **Check:** every run of `tools/offline_check.mjs` (check 6) installs the normal build in Chrome, serves a real kill-mode build from the same origin and port, and asserts: no registration, no `puzzles-*` cache, not controlled, at most 3 navigations after the switch and no more once settled, the page still draws online, and no registration after one more online reload. With the switch on in the environment (a real kill deploy) it skips checks 1 to 5, says so, and runs only check 6 (a normal build is made on the spot to install first).
- **Falsified:** without the `unregister()` call, and with registration left on in a kill build, check 6 goes red (results in the PR).
- **Limit:** a phone that never opens the app online keeps its old copy. After every phone has been opened online once, set the variable back to `"0"`.

## Owner tasks
1. One "merge" for the PR. It is Class C: it changes the source of a live public site and `.github/workflows/`. The merge ask will carry `pr_merge_ask.sh` output.
2. After the session reports the live checks green: on the Pixel, open the site in Chrome, then More (⋮) → "Install and create shortcut" → Install. Optional: launch once in airplane mode.

## Risks
- The stored copy could be evicted under severe storage pressure. `persist()` (granted for installed apps) guards against this, and one online launch recovers it.
- A broken worker could pin a bad version. Atomic install, `cache: 'reload'`, the update check and the tested kill switch cover this. This is the one failure that would need the owner (Judgement), which is why the update path is tested automatically.
- What the Pixel shows on install, and whether Chrome makes a full app package for it (a "WebAPK"), is UNVERIFIED until the owner installs it. The app's behaviour does not depend on which kind Chrome makes.
- Progress is in Chrome's storage for the site, shared by the browser and the installed app. Clearing Chrome's site data clears it.
