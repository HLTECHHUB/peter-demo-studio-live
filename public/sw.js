// Network only: generating and editing need the server, and demos must never be served stale.
self.addEventListener('fetch', () => {});
