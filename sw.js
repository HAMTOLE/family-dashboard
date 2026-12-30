/* 햄톨보드 서비스 워커 (2026-12-30 · 겨울방학 목표 카드 v3)
   - 목표: 주소창 없는 설치형 앱(PWA)으로 쓸 수 있게 하면서, 절대 옛 버전에 갇히지 않게.
   - 전략: 같은 출처(same-origin) GET → 네트워크 우선, 오프라인일 때만 캐시 폴백.
   - data.json · cache:"no-store" 요청 · ?t= 캐시 방지 쿼리 · Worker API · 외부 API 는
     가로채지 않고 브라우저가 그대로 네트워크로 보내게 둔다 (항상 최신). */

var CACHE_NAME = "hamtol-board-v3";
var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png"
];

self.addEventListener("install", function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL).catch(function () { /* 일부가 없어도 설치는 계속 */ });
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (event) {
  if (event && event.data === "SKIP_WAITING") self.skipWaiting();
});

function scopePath() {
  try { return new URL("./", self.registration.scope).pathname; } catch (err) { return "/"; }
}

function isBypass(url, request) {
  if (!request || request.method !== "GET") return true;
  if (url.origin !== self.location.origin) return true;            /* Worker API · 외부 API · 스프라이트 */
  var sp = scopePath();
  if (url.pathname.indexOf(sp) !== 0) return true;                /* 이 앱 범위 밖 */
  if (/\/data\.json$/i.test(url.pathname)) return true;           /* 항상 최신 data.json */
  if (request.cache === "no-store") return true;                  /* 앱이 최신을 요구한 요청 */
  if (/(^|[?&])t=/.test(url.search)) return true;                 /* 캐시 방지 쿼리 */
  return false;
}

function cachePut(request, response) {
  try {
    caches.open(CACHE_NAME).then(function (cache) { return cache.put(request, response); }).catch(function () { /* 무시 */ });
  } catch (err) { /* 무시 */ }
}

function offlineFallback(request) {
  return caches.match(request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    if (request.mode === "navigate") {
      return caches.match("./index.html").then(function (shell) {
        if (shell) return shell;
        return new Response("오프라인 상태예요", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      });
    }
    return new Response("", { status: 504, statusText: "Offline" });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (!request) return;
  var url;
  try { url = new URL(request.url); } catch (err) { return; }
  if (isBypass(url, request)) return;   /* respondWith 안 함 → 브라우저가 네트워크로 직접 */

  if (request.mode === "navigate") {
    /* 화면 문서는 네트워크 우선(서버에 재검증), 오프라인일 때만 캐시 */
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then(function (res) {
          if (res && res.ok) cachePut(request, res.clone());
          return res;
        })
        .catch(function () { return offlineFallback(request); })
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then(function (res) {
        if (res && res.ok && res.type === "basic") cachePut(request, res.clone());
        return res;
      })
      .catch(function () { return offlineFallback(request); })
  );
});
