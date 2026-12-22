// Service worker: guarda uma cópia do app para abrir sem internet.
const CACHE = 'dois-contadores-v1';
const ARQUIVOS = [
  './',
  'index.html',
  'estilo.css',
  'app.js',
  'manifest.webmanifest',
  'icones/icone-32.png',
  'icones/icone-152.png',
  'icones/icone-167.png',
  'icones/icone-180.png',
  'icones/icone-192.png',
  'icones/icone-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ARQUIVOS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes
        .filter((nome) => nome.startsWith('dois-contadores-') && nome !== CACHE)
        .map((nome) => caches.delete(nome))))
      .then(() => self.clients.claim()));
});

// Com internet, busca a versão mais nova e atualiza a cópia. Sem internet, usa a cópia.
async function responder(pedido) {
  const cache = await caches.open(CACHE);
  try {
    const resposta = await fetch(pedido.url, { cache: 'no-cache' });
    if (resposta.ok) {
      await cache.put(pedido, resposta.clone());
      return resposta;
    }
    return (await cache.match(pedido, { ignoreSearch: true })) || resposta;
  } catch (erro) {
    const copia = await cache.match(pedido, { ignoreSearch: true });
    if (copia) return copia;
    throw erro;
  }
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;
  evento.respondWith(responder(pedido));
});
