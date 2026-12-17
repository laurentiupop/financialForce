// Tiny IndexedDB wrapper. All data stays in the browser.
export const STORES = ['transactions', 'budgets', 'holdings', 'notes', 'goals'];
let dbp;

function open() {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('finrag', 2); // v2 adds "goals"
    r.onupgradeneeded = () => {
      for (const s of STORES) {
        if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id', autoIncrement: true });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function all(store) {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function put(store, item) {
  const db = await open();
  return wrap(db.transaction(store, 'readwrite').objectStore(store).put(item));
}

export async function bulkAdd(store, items) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const s = t.objectStore(store);
    for (const it of items) s.add(it);
    t.oncomplete = () => resolve(items.length);
    t.onerror = () => reject(t.error);
  });
}

export async function remove(store, id) {
  const db = await open();
  return wrap(db.transaction(store, 'readwrite').objectStore(store).delete(id));
}

export async function removeWhere(store, pred) {
  let n = 0;
  for (const it of await all(store)) if (pred(it)) { await remove(store, it.id); n++; }
  return n;
}

export async function clearAll() {
  const db = await open();
  return Promise.all(STORES.map((s) => wrap(db.transaction(s, 'readwrite').objectStore(s).clear())));
}

export async function exportAll() {
  const out = {};
  for (const s of STORES) out[s] = await all(s);
  return out;
}

export async function importAll(data) {
  await clearAll();
  for (const s of STORES) if (Array.isArray(data[s])) await bulkAdd(s, data[s]);
}
