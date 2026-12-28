// Storage layer. One interface, two adapters: IndexedDB (browser) and Memory (tests).
// Stores: items (content), texts (exam texts by batch id), progress, settings, meta, answers (own Explaining answers), log.

export const STORES = ['items', 'texts', 'progress', 'settings', 'meta', 'answers', 'log'];
const KEYPATHS = { items: 'id', texts: 'batch_id', progress: 'id', settings: 'key', meta: 'key', answers: 'id', log: 'id' };

export class MemoryAdapter {
  constructor() { this.data = Object.fromEntries(STORES.map((s) => [s, new Map()])); }
  async get(store, key) { const v = this.data[store].get(key); return v === undefined ? undefined : structuredClone(v); }
  async put(store, value) { this.data[store].set(value[KEYPATHS[store]], structuredClone(value)); }
  async putMany(store, values) { for (const v of values) await this.put(store, v); }
  async getAll(store) { return [...this.data[store].values()].map((v) => structuredClone(v)); }
  async delete(store, key) { this.data[store].delete(key); }
  async clear(store) { this.data[store].clear(); }
}

export class IndexedDBAdapter {
  constructor(name = 'c1path', version = 1) { this.name = name; this.version = version; this.db = null; }
  open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.name, this.version);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: KEYPATHS[s] });
      };
      req.onsuccess = () => { this.db = req.result; resolve(this); };
      req.onerror = () => reject(req.error);
    });
  }
  _tx(store, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      result = fn(tx.objectStore(store), (v) => { result = v; });
    });
  }
  get(store, key) {
    return new Promise((resolve, reject) => {
      const r = this.db.transaction(store).objectStore(store).get(key);
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
  }
  put(store, value) { return this._tx(store, 'readwrite', (os) => { os.put(value); }); }
  putMany(store, values) { return this._tx(store, 'readwrite', (os) => { for (const v of values) os.put(v); }); }
  getAll(store) {
    return new Promise((resolve, reject) => {
      const r = this.db.transaction(store).objectStore(store).getAll();
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
  }
  delete(store, key) { return this._tx(store, 'readwrite', (os) => { os.delete(key); }); }
  clear(store) { return this._tx(store, 'readwrite', (os) => { os.clear(); }); }
}

export async function requestPersistence() {
  try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; }
  catch { return false; }
}

// ---- Typed helpers on top of an adapter -------------------------------------
export class Store {
  constructor(adapter) { this.a = adapter; }
  async getSettings(defaults) {
    const rows = await this.a.getAll('settings');
    const out = structuredClone(defaults);
    for (const r of rows) out[r.key] = r.value;
    return out;
  }
  async setSetting(key, value) { await this.a.put('settings', { key, value }); }
  getProgress(id) { return this.a.get('progress', id); }
  putProgress(p) { return this.a.put('progress', p); }
  allProgress() { return this.a.getAll('progress'); }
  allItems() { return this.a.getAll('items'); }
  getMeta(key) { return this.a.get('meta', key).then((r) => (r ? r.value : undefined)); }
  setMeta(key, value) { return this.a.put('meta', { key, value }); }
  async resetProgress() {
    for (const s of ['progress', 'answers', 'log']) await this.a.clear(s);
  }
}
