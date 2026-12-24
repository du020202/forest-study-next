// 설치 요건만 충족하는 패스스루 서비스워커.
// 캐시를 두지 않는다. Supabase 응답·앱 데이터는 절대 캐싱하지 않는다.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // 쓰기 요청은 건드리지 않는다
  if (new URL(req.url).origin !== self.location.origin) return; // Supabase·CDN 등 외부 요청은 그대로 통과
  event.respondWith(fetch(req)); // 캐시 없이 네트워크로 그대로 넘긴다
});
