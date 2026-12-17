/* 大獅之夜網站的離線快取（Service Worker）
   - 網頁本身（index.html、app.html）：先上網抓最新版，抓不到就用上次存的版本 → 斷網也能打開
   - 圖片、字型、程式庫：先用快取，背景再更新
   - 後台 API（script.google.com 的 POST）不經過這裡；斷網時由 app.html 的待補傳佇列處理
   - 講堂影片（sunny/v*）與音樂的分段讀取不快取，避免塞爆手機空間 */
const VER = 'gl-v1';
const CORE = ['./', 'index.html', 'app.html', 'kv.jpg?v=1', 'jsqr.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => Promise.all(CORE.map(u =>
    fetch(u, { cache: 'no-store' }).then(r => { if (r.ok) return c.put(key(new Request(u, { mode: 'same-origin' })), r); }).catch(() => {})
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/* 網頁本身用去掉 ?v= 的網址當快取鍵 */
function key(req) {
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    const p = u.pathname.replace(/\/$/, '/index.html');
    if (/\/(index|app)\.html$/.test(p)) return u.origin + p;
  }
  return req.url;
}
function isPage(req, u) {
  return req.mode === 'navigate' || (u.origin === location.origin && /\/(index|app)\.html$|\/$/.test(u.pathname));
}
async function netFirst(req) {
  const c = await caches.open(VER), k = key(req);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(k, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(k) || await c.match(k, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}
async function cacheFirst(req, e) {
  const c = await caches.open(VER), hit = await c.match(req);
  const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const u = new URL(req.url);
  if (!/^https?:$/.test(u.protocol)) return;
  if (u.origin === location.origin) {
    if (/\/sunny\/v\d+\//.test(u.pathname) || /\.(mp3|mp4|m3u8|ts)$/.test(u.pathname)) return;
    if (isPage(req, u)) { e.respondWith(netFirst(req)); return; }
    e.respondWith(cacheFirst(req, e));
    return;
  }
  /* 外部：Google 字型、QR 產生器、雲端頭像縮圖 */
  if (/(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)$/.test(u.hostname) || (req.destination === 'image' && /(drive\.google\.com|googleusercontent\.com)$/.test(u.hostname))) {
    e.respondWith(cacheFirst(req, e));
  }
});
