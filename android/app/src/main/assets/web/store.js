/*
 * 回炉 · 本地存储适配层
 * 网页 / PWA → IndexedDB（huilu-db）
 * Android WebView → 原生 SQLite 桥（AndroidDB，huilu.db）
 * 无账号、无后端、无默认云同步。
 */
(function (global) {
  'use strict';

  const DB_NAME = 'huilu-db';
  const DB_VERSION = 1;
  const KV = 'kv';
  const REVLOG = 'revlog';
  const CARDS = 'cards';
  const LS_PREFIX = 'huilu:';

  const bridge = (typeof global.AndroidDB !== 'undefined' && global.AndroidDB) ? global.AndroidDB : null;
  let mode = bridge ? 'sqlite' : (('indexedDB' in global) ? 'indexeddb' : 'localstorage');
  let dbPromise = null;
  // Serialize all revlog mutations so async appends never race with undo/delete/replace.
  let revlogQueue = Promise.resolve();
  function enqueueRevlog(fn) {
    const next = revlogQueue.then(fn, fn);
    revlogQueue = next.catch(() => {});
    return next;
  }

  function openIdb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
        if (!db.objectStoreNames.contains(CARDS)) db.createObjectStore(CARDS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(REVLOG)) {
          const store = db.createObjectStore(REVLOG, { keyPath: 'id', autoIncrement: true });
          store.createIndex('ts', 'ts', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      req.onblocked = () => reject(new Error('IndexedDB blocked'));
    }).catch((err) => {
      // 极少数隐私模式或 file:// 环境下 IndexedDB 不可用，退回 localStorage。
      mode = 'localstorage';
      throw err;
    });
    return dbPromise;
  }

  function lsKey(key) { return LS_PREFIX + key; }

  function withStore(storeName, type, fn) {
    return openIdb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, type);
      const store = tx.objectStore(storeName);
      let result;
      try {
        result = fn(store);
      } catch (err) {
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve(result && typeof result === 'object' && 'result' in result ? result.result : result);
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    }));
  }

  function reqResult(request) {
    const holder = { result: undefined };
    request.onsuccess = () => { holder.result = request.result; };
    return holder;
  }

  const Store = {
    get engine() { return mode; },
    get isAndroid() { return !!bridge; },
    get engineLabel() {
      if (mode === 'sqlite') return 'SQLite · huilu.db';
      if (mode === 'indexeddb') return 'IndexedDB · huilu-db';
      return 'localStorage · 降级模式';
    },

    async init() {
      if (mode === 'sqlite') return 'sqlite';
      try {
        await openIdb();
        return 'indexeddb';
      } catch (err) {
        mode = 'localstorage';
        return 'localstorage';
      }
    },

    async get(key, fallback = null) {
      try {
        if (mode === 'sqlite') {
          const raw = bridge.getItem(String(key));
          if (raw === null || raw === undefined || raw === '') return fallback;
          return JSON.parse(raw);
        }
        if (mode === 'indexeddb') {
          const value = await withStore(KV, 'readonly', (store) => reqResult(store.get(String(key))));
          return value === undefined ? fallback : value;
        }
        const raw = global.localStorage.getItem(lsKey(key));
        return raw === null ? fallback : JSON.parse(raw);
      } catch (err) {
        console.warn('[HuiluStore] get failed:', key, err);
        return fallback;
      }
    },

    async set(key, value) {
      try {
        if (mode === 'sqlite') {
          return !!bridge.setItem(String(key), JSON.stringify(value));
        }
        if (mode === 'indexeddb') {
          await withStore(KV, 'readwrite', (store) => reqResult(store.put(value, String(key))));
          return true;
        }
        global.localStorage.setItem(lsKey(key), JSON.stringify(value));
        return true;
      } catch (err) {
        console.warn('[HuiluStore] set failed:', key, err);
        return false;
      }
    },

    async del(key) {
      try {
        if (mode === 'sqlite') {
          bridge.removeItem(String(key));
          return true;
        }
        if (mode === 'indexeddb') {
          await withStore(KV, 'readwrite', (store) => reqResult(store.delete(String(key))));
          return true;
        }
        global.localStorage.removeItem(lsKey(key));
        return true;
      } catch (err) {
        console.warn('[HuiluStore] del failed:', key, err);
        return false;
      }
    },

    async appendRevlog(event) {
      const payload = Object.assign({ ts: Date.now() }, event || {});
      return enqueueRevlog(async () => {
        try {
          if (mode === 'sqlite') {
            return Number(bridge.appendRevlog(JSON.stringify(payload))) || 0;
          }
          if (mode === 'indexeddb') {
            const copy = Object.assign({}, payload);
            const newId = await withStore(REVLOG, 'readwrite', (store) => reqResult(store.add(copy)));
            return Number(newId) || 0;
          }
          const key = LS_PREFIX + 'revlog';
          const list = JSON.parse(global.localStorage.getItem(key) || '[]');
          payload.id = list.length ? (Number(list[list.length - 1].id) || 0) + 1 : 1;
          list.push(payload);
          global.localStorage.setItem(key, JSON.stringify(list));
          return payload.id;
        } catch (err) {
          console.warn('[HuiluStore] appendRevlog failed:', err);
          return 0;
        }
      });
    },

    /* limit <= 0 表示返回全部事件（启动与备份用，绝不因截断丢历史）；limit > 0 返回最近 N 条。 */
    async getRevlog(limit = 0) {
      try {
        const max = Number(limit) || 0;
        if (mode === 'sqlite') {
          const raw = bridge.getRevlog(max);
          return raw ? JSON.parse(raw) : [];
        }
        if (mode === 'indexeddb') {
          const list = await withStore(REVLOG, 'readonly', (store) => {
            const out = { result: [] };
            const req = store.getAll();
            req.onsuccess = () => {
              out.result = (req.result || []).map((v, i) => ({ v, i }))
                .sort((a, b) => ((a.v.ts || 0) - (b.v.ts || 0)) || ((a.v.id || 0) - (b.v.id || 0)) || (a.i - b.i))
                .map((x) => x.v);
            };
            return out;
          });
          if (!Array.isArray(list)) return [];
          return max > 0 ? list.slice(-max) : list;
        }
        const list = JSON.parse(global.localStorage.getItem(LS_PREFIX + 'revlog') || '[]');
        return max > 0 ? list.slice(-max) : list;
      } catch (err) {
        console.warn('[HuiluStore] getRevlog failed:', err);
        return [];
      }
    },

    async countRevlog() {
      try {
        if (mode === 'sqlite') return Number(bridge.countRevlog()) || 0;
        if (mode === 'indexeddb') {
          const count = await withStore(REVLOG, 'readonly', (store) => reqResult(store.count()));
          return Number(count) || 0;
        }
        return JSON.parse(global.localStorage.getItem(LS_PREFIX + 'revlog') || '[]').length;
      } catch (err) {
        return 0;
      }
    },

    /* 多端合并后整体替换事件日志（保留传入的事件内容，本地自增 id 重新生成）。 */
    async replaceRevlog(events) {
      const list = Array.isArray(events) ? events.slice() : [];
      return enqueueRevlog(async () => {
        try {
          if (mode === 'sqlite') {
            return bridge.replaceRevlog ? !!bridge.replaceRevlog(JSON.stringify(list)) : false;
          }
          if (mode === 'indexeddb') {
            await withStore(REVLOG, 'readwrite', (store) => {
              const out = { result: true };
              store.clear();
              list.forEach((event) => {
                const copy = Object.assign({}, event);
                delete copy.id;
                store.add(copy);
              });
              return out;
            });
            return true;
          }
          const key = LS_PREFIX + 'revlog';
          global.localStorage.setItem(key, JSON.stringify(list));
          return true;
        } catch (err) {
          console.warn('[HuiluStore] replaceRevlog failed:', err);
          return false;
        }
      });
    },

    /* 撤销上一次评分时，回滚刚刚追加的那条 revlog（单机单写者，最后一条即本次）。 */
    async popRevlog() {
      return enqueueRevlog(async () => {
        try {
          if (mode === 'sqlite') {
            return Number(bridge.popRevlog ? bridge.popRevlog() : 0) || 0;
          }
          if (mode === 'indexeddb') {
            return await withStore(REVLOG, 'readwrite', (store) => {
              const out = { result: 0 };
              const req = store.openCursor(null, 'prev');
              req.onsuccess = () => {
                const cursor = req.result;
                if (cursor) {
                  out.result = Number(cursor.value && cursor.value.id) || 1;
                  cursor.delete();
                }
              };
              return out;
            });
          }
          const key = LS_PREFIX + 'revlog';
          const list = JSON.parse(global.localStorage.getItem(key) || '[]');
          const last = list.pop();
          global.localStorage.setItem(key, JSON.stringify(list));
          return last ? Number(last.id) || 1 : 0;
        } catch (err) {
          console.warn('[HuiluStore] popRevlog failed:', err);
          return 0;
        }
      });
    },

    /* 按 eventId 精准删除指定事件（撤销评分用），不影响其他任何记录。 */
    async deleteRevlogByEventIds(eventIds) {
      const ids = Array.from(new Set((Array.isArray(eventIds) ? eventIds : []).filter(Boolean).map(String)));
      if (!ids.length) return 0;
      return enqueueRevlog(async () => {
        try {
          if (mode === 'sqlite') {
            return bridge.deleteRevlogByEventIds ? (Number(bridge.deleteRevlogByEventIds(JSON.stringify(ids))) || 0) : 0;
          }
          if (mode === 'indexeddb') {
            return await withStore(REVLOG, 'readwrite', (store) => {
              const out = { result: 0 };
              const remaining = new Set(ids);
              const req = store.openCursor(null, 'prev');
              req.onsuccess = () => {
                const cursor = req.result;
                if (!cursor || !remaining.size) return;
                const val = cursor.value || {};
                const eid = val.eventId != null ? String(val.eventId) : '';
                if (eid && remaining.has(eid)) {
                  cursor.delete();
                  remaining.delete(eid);
                  out.result += 1;
                }
                cursor.continue();
              };
              return out;
            });
          }
          const key = LS_PREFIX + 'revlog';
          const list = JSON.parse(global.localStorage.getItem(key) || '[]');
          const keepSet = new Set(ids);
          const next = list.filter((e) => !(e && e.eventId && keepSet.has(String(e.eventId))));
          global.localStorage.setItem(key, JSON.stringify(next));
          return list.length - next.length;
        } catch (err) {
          console.warn('[HuiluStore] deleteRevlogByEventIds failed:', err);
          return 0;
        }
      });
    },

    /* 自定义 / 导入卡片的持久化读写（启动与恢复时由 app.js 合并进卡池）。 */
    async putCard(card) {
      if (!card || !card.id) throw new Error('card.id required');
      try {
        if (mode === 'sqlite') {
          const key = LS_PREFIX + 'card:' + card.id;
          return !!bridge.setItem(key, JSON.stringify(card));
        }
        if (mode === 'indexeddb') {
          await withStore(CARDS, 'readwrite', (store) => reqResult(store.put(card)));
          return true;
        }
        global.localStorage.setItem(LS_PREFIX + 'card:' + card.id, JSON.stringify(card));
        return true;
      } catch (err) {
        console.warn('[HuiluStore] putCard failed:', err);
        return false;
      }
    },

    async listCards() {
      try {
        if (mode === 'sqlite') {
          if (bridge.getItemsByPrefix) {
            const obj = JSON.parse(bridge.getItemsByPrefix(LS_PREFIX + 'card:') || '{}');
            return Object.keys(obj).map((k) => obj[k]).filter((c) => c && typeof c === 'object' && c.id);
          }
          return [];
        }
        if (mode === 'indexeddb') {
          const list = await withStore(CARDS, 'readonly', (store) => reqResult(store.getAll()));
          return Array.isArray(list) ? list.filter((c) => c && c.id) : [];
        }
        const out = [];
        Object.keys(global.localStorage).forEach((k) => {
          if (k.indexOf(LS_PREFIX + 'card:') === 0) {
            try {
              const c = JSON.parse(global.localStorage.getItem(k));
              if (c && c.id) out.push(c);
            } catch (e) { /* skip malformed */ }
          }
        });
        return out;
      } catch (err) {
        console.warn('[HuiluStore] listCards failed:', err);
        return [];
      }
    },

    async deleteCard(id) {
      if (!id) return false;
      try {
        if (mode === 'sqlite') {
          bridge.removeItem(LS_PREFIX + 'card:' + id);
          return true;
        }
        if (mode === 'indexeddb') {
          await withStore(CARDS, 'readwrite', (store) => reqResult(store.delete(String(id))));
          return true;
        }
        global.localStorage.removeItem(LS_PREFIX + 'card:' + id);
        return true;
      } catch (err) {
        console.warn('[HuiluStore] deleteCard failed:', err);
        return false;
      }
    },

    async clearAll() {
      try {
        await revlogQueue.catch(() => {});
        if (mode === 'sqlite') {
          bridge.clearAll();
          return true;
        }
        if (mode === 'indexeddb') {
          await withStore(KV, 'readwrite', (store) => reqResult(store.clear()));
          await withStore(CARDS, 'readwrite', (store) => reqResult(store.clear()));
          await withStore(REVLOG, 'readwrite', (store) => reqResult(store.clear()));
          return true;
        }
        Object.keys(global.localStorage)
          .filter((k) => k.indexOf(LS_PREFIX) === 0)
          .forEach((k) => global.localStorage.removeItem(k));
        return true;
      } catch (err) {
        console.warn('[HuiluStore] clearAll failed:', err);
        return false;
      }
    }
  };

  global.HuiluStore = Store;
})(window);
