/* 주식노트 — 서비스 워커 v21 (앱 v5.1 · 위험 스캔·MDD·통합 마스터 테이블)
 * 하는 일: 앱 껍데기(화면·매니페스트·아이콘)만 캐시해서 설치형 앱 조건을 채우고,
 *          오프라인에서도 마지막 화면을 연다. 데이터는 localStorage/구글 시트에만 있다.
 *
 * 원칙
 *  · 화면(문서)은 항상 네트워크 최신 → 실패할 때만 캐시. (새 버전이 바로 반영)
 *  · 같은 출처의 정적 파일만 캐시. 구글 시트(script.google.com) 같은 외부 요청은 손대지 않음.
 *  · 저장(POST) 요청은 그대로 통과. #s=... 해시는 서버로 가지 않으므로 영향 없음.
 *  · 새 버전은 즉시 활성화(skipWaiting + clients.claim).
 */
const CACHE = 'stock-note-v21';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-192-maskable.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL).catch(() => c.addAll(['./', './index.html'])))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting' || (e.data && e.data.type === 'skipWaiting')) self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                 // 저장(POST)은 서비스 워커를 거치지 않습니다.
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;       // 구글 시트 등 외부 요청은 그대로 통과

  // 화면(문서)은 항상 네트워크 최신 → 실패할 때만 캐시로 연다. (HTTP 캐시도 우회)
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'reload', credentials: 'same-origin' }))
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // 코드·매니페스트는 네트워크 우선(빠른 반영), 아이콘 등은 캐시 우선
  const isCode = /\.(html|js|webmanifest|json)$/i.test(url.pathname);
  if (isCode) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => hit))
  );
});
