(function (root) {
  'use strict';
  var KEY = 'metal-warriors.garage';
  var VERSION = 1;

  function storageAvailable() {
    try {
      return !!root.localStorage;
    } catch (error) {
      return false;
    }
  }

  function save(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.slots) || snapshot.slots.length !== 7 ||
        !snapshot.inventory || !Array.isArray(snapshot.inventory.parts)) return false;
    if (!storageAvailable()) return false;
    try {
      root.localStorage.setItem(KEY, JSON.stringify({
        version: VERSION,
        savedAt: new Date().toISOString(),
        snapshot: snapshot
      }));
      return true;
    } catch (error) {
      return false;
    }
  }

  function load() {
    if (!storageAvailable()) return null;
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return null;
      var record = JSON.parse(raw);
      if (!record || record.version !== VERSION || !record.snapshot ||
          !Array.isArray(record.snapshot.slots) || record.snapshot.slots.length !== 7 ||
          !record.snapshot.inventory || !Array.isArray(record.snapshot.inventory.parts)) return null;
      return record.snapshot;
    } catch (error) {
      return null;
    }
  }

  function clear() {
    if (!storageAvailable()) return false;
    try {
      root.localStorage.removeItem(KEY);
      return true;
    } catch (error) {
      return false;
    }
  }

  root.MWLoadoutStorage = Object.freeze({
    key: KEY,
    version: VERSION,
    save: save,
    load: load,
    clear: clear
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
