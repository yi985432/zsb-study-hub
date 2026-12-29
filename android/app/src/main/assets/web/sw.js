/* 回炉 Huilu：离线缓存功能已移除。
 * 本文件仅用于让曾安装过旧版 Service Worker 的浏览器自动清理缓存并注销自身。
 * 注意：故意不注册任何 fetch 监听，因此不再提供任何离线拦截或离线缓存能力。
 */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});
