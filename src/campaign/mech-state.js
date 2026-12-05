(function (root) {
  'use strict';
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function validMech(value) {
    return !!value && typeof value === 'object' &&
      typeof value.mechDefinitionId === 'string' && value.mechDefinitionId.trim() &&
      value.loadout && typeof value.loadout === 'object';
  }
  function create(options) {
    options = options || {};
    var storage = options.storage || null;
    var storageKey = options.storageKey || 'metal-warriors.campaign-mech';
    var original = validMech(options.originalMech) ? clone(options.originalMech) : null;
    var current = null;
    function persist() {
      if (storage && typeof storage.setItem === 'function') {
        if (current) storage.setItem(storageKey, JSON.stringify(current));
        else if (typeof storage.removeItem === 'function') storage.removeItem(storageKey);
      }
    }
    function set(mech) {
      if (!validMech(mech)) throw new TypeError('Campaign mech requires mechDefinitionId and loadout');
      current = {
        version: 1,
        mechDefinitionId: mech.mechDefinitionId,
        loadout: clone(mech.loadout),
        source: mech.source === 'abandoned' ? 'abandoned' : 'original',
        sourceActorId: typeof mech.sourceActorId === 'string' ? mech.sourceActorId : null
      };
      persist();
      return get();
    }
    function get() { return clone(current); }
    function begin() {
      if (current) return get();
      if (original) return set({ mechDefinitionId: original.mechDefinitionId, loadout: original.loadout, source: 'original' });
      if (storage && typeof storage.getItem === 'function') {
        try {
          var saved = JSON.parse(storage.getItem(storageKey) || 'null');
          if (saved && saved.version === 1 && validMech(saved)) {
            current = saved; return get();
          }
        } catch (_) {}
      }
      return null;
    }
    function claimAbandoned(actorId, mechDefinitionId, loadout) {
      if (typeof actorId !== 'string' || !actorId.trim()) throw new TypeError('Neutral mech actor ID is required');
      return set({ mechDefinitionId: mechDefinitionId, loadout: loadout, source: 'abandoned', sourceActorId: actorId });
    }
    function reset() { current = null; persist(); return get(); }
    return Object.freeze({ begin: begin, get: get, set: set, claimAbandoned: claimAbandoned, reset: reset,
      get storageKey() { return storageKey; } });
  }
  root.MWCampaignMechState = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
