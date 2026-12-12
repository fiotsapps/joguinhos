// build 1797114197  (muda a cada montagem, para o navegador atualizar o hub)
const SHELL = 'hub-shell';
const R = p => new URL(p, self.registration.scope).href;
const FIXOS = ["./", "index.html", "hub.js", "catalogo.json", "manifest.webmanifest", "icone-192.png", "icone-512.png", "estilo.css", "midia/logo.png", "midia/fundo.png"].map(R);

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  await c.addAll(FIXOS.map(u => new Request(u, { cache: 'reload' })));
  try {
    const cat = await (await fetch(R('catalogo.json'))).json();
    await c.addAll(cat.filter(j => j.capa).map(j => R(j.capa)));
  } catch (err) {}
  self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  e.respondWith(FIXOS.includes(url.href) ? redeFirst(req) : cacheFirst(req));
});

async function redeFirst(req) {                         // o hub e o catalogo: sempre o mais novo; sem internet, a copia
  try {
    const r = await fetch(req);
    if (r.ok) (await caches.open(SHELL)).put(req, r.clone());
    return r;
  } catch (err) {
    return (await caches.match(req, { ignoreSearch: true })) || Response.error();
  }
}

async function cacheFirst(req) {                        // arquivos dos jogos baixados
  const url = new URL(req.url);
  let r = await caches.match(req, { ignoreSearch: true });
  if (!r && url.pathname.endsWith('/')) r = await caches.match(url.pathname + 'index.html');
  if (!r) return fetch(req);
  const range = req.headers.get('range');               // audio/video pedem trechos (206); o cache so tem o arquivo inteiro
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (!m) return r;
  const buf = await r.arrayBuffer(), t = buf.byteLength;
  const ini = m[1] === '' ? Math.max(0, t - +m[2]) : +m[1];
  const fim = m[1] !== '' && m[2] !== '' ? Math.min(+m[2], t - 1) : t - 1;
  return new Response(buf.slice(ini, fim + 1), { status: 206, headers: {
    'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream',
    'Content-Range': `bytes ${ini}-${fim}/${t}`, 'Content-Length': String(fim - ini + 1) } });
}
