/**
 * SmrutiStorage — IndexedDB wrapper supporting multiple user vaults.
 * Each user's encrypted vault is stored under `user:<username>` (plus legacy `main` fallback).
 */
const SmrutiStorage = (() => {
  const DB_NAME = 'SmrutiPlannerVaultDB';
  const DB_VERSION = 1;
  const STORE = 'vault';
  const LEGACY_KEY = 'main';
  const DIRECTORY_KEY = 'smruti_users_directory';

  function normUser(username) {
    return String(username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  }

  function vaultKeyFor(username) {
    const u = normUser(username);
    return u ? `user:${u}` : LEGACY_KEY;
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function getDirectory() {
    try {
      const raw = localStorage.getItem(DIRECTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveDirectoryEntry({ username, email, hint }) {
    const u = normUser(username);
    if (!u) return;
    const list = getDirectory().filter((item) => item.username !== u);
    list.unshift({
      username: u,
      email: String(email || '').trim(),
      hint: String(hint || '').trim(),
      lastUsedAt: new Date().toISOString(),
    });
    try {
      localStorage.setItem(DIRECTORY_KEY, JSON.stringify(list));
    } catch {}
  }

  function findDirectoryEntry(username) {
    const u = normUser(username);
    return getDirectory().find((item) => item.username === u) || null;
  }

  function removeDirectoryEntry(username) {
    const u = normUser(username);
    const list = getDirectory().filter((item) => item.username !== u);
    try {
      localStorage.setItem(DIRECTORY_KEY, JSON.stringify(list));
    } catch {}
  }

  async function getRawByKey(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function getVaultRecord(username = '') {
    if (username) {
      const rec = await getRawByKey(vaultKeyFor(username));
      if (rec) return rec;
    }
    return getRawByKey(LEGACY_KEY);
  }

  async function saveVaultRecord(record, username = '') {
    const db = await openDB();
    const key = vaultKeyFor(username);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).put(record, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearVault(username = '') {
    const db = await openDB();
    const key = vaultKeyFor(username);
    if (username) removeDirectoryEntry(username);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  return {
    normUser,
    getDirectory,
    saveDirectoryEntry,
    findDirectoryEntry,
    removeDirectoryEntry,
    getVaultRecord,
    saveVaultRecord,
    clearVault,
  };
})();
