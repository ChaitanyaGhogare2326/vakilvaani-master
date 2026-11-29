// VakilVaani service worker: makes the app installable and lets it open with no signal.
// Works offline: every screen, the Marathi/Hindi/English rules, explaining typed or sample documents, the checklist,
// the calendar. Needs the internet: speech recognition (Chrome's speech service), reading photos (OCR downloads its
// language data), and the optional AI assist.
// Rules (review 4):
// - Install caches the full app shell: index.html AND the JS/CSS it references, so the first install opens offline.
// - Pages are network-first with a 4 s timeout; offline, a server error or a timeout falls back to the cached shell.
//   Every successful page load re-caches the shell and its assets, so a new deploy replaces the offline copy.
// - Only built assets (/assets/, hashed names that never change) are cache-first. The manifest and icons are
//   network-first. Nothing else is cached: not /api (private AI answers), not any other path.
// - Fictional demo state and auth metadata may use localStorage; hosted case workspaces stay in memory and sync
//   directly to Supabase. Neither account data nor API responses are put in this cache.
const VERSION = 'vv-v2'
const STATIC = ['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png']
const NAV_TIMEOUT_MS = 4000

/** Fetch index.html and cache it together with every /assets/ file it references. */
async function cacheShell() {
  const cache = await caches.open(VERSION)
  const res = await fetch('/index.html', { cache: 'no-store' })
  if (!res.ok) throw new Error('shell ' + res.status)
  const html = await res.clone().text()
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))]
  await cache.addAll(assets) // all or nothing: never a shell whose code is missing
  await cache.put('/index.html', res)
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([cacheShell(), caches.open(VERSION).then((c) => c.addAll(STATIC))]).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (v) => (clearTimeout(id), resolve(v)),
      (e) => (clearTimeout(id), reject(e)),
    )
  })
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return

  if (req.mode === 'navigate') {
    event.respondWith(
      withTimeout(fetch(req), NAV_TIMEOUT_MS)
        .then((res) => {
          if (!res.ok) throw new Error('status ' + res.status)
          event.waitUntil(cacheShell().catch(() => {})) // refresh the offline copy after a deploy
          return res
        })
        .catch(() => caches.match('/index.html').then((r) => r || Response.error())),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    // hashed file names: the content under a name never changes
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              event.waitUntil(caches.open(VERSION).then((c) => c.put(req, copy)))
            }
            return res
          }),
      ),
    )
    return
  }

  if (STATIC.includes(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            event.waitUntil(caches.open(VERSION).then((c) => c.put(req, copy)))
          }
          return res
        })
        .catch(() => caches.match(req).then((r) => r || Response.error())),
    )
  }
  // anything else: not intercepted, not cached
})
