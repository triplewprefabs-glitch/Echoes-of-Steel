(function (root) {
  'use strict';
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function validMech(value) {
    return !!value && typeof value === 'object' &&
      typeof value.mechDefinitionId === 'string' && value.mechDefinitionId.trim() &&
      value.loadout && typeof value.loadout === 'object';
  }
  function normalize(value, allowUnversioned) {
    if (!validMech(value) || (!allowUnversioned && value.version !== 1 && value.version !== 2)) return null;
    var result = {
      version: 2,
      mechDefinitionId: value.mechDefinitionId,
      loadout: clone(value.loadout),
      source: value.source === 'abandoned' ? 'abandoned' : 'original',
      sourceActorId: typeof value.sourceActorId === 'string' ? value.sourceActorId : null,
      playerMode: value.playerMode === 'pilot' ? 'pilot' : 'mech'
    };
    if (Number.isFinite(value.hp) && value.hp >= 0) result.hp = value.hp;
    if (Number.isFinite(value.maxHp) && value.maxHp > 0) result.maxHp = value.maxHp;
    if (result.hp !== undefined && result.maxHp !== undefined) result.hp = Math.min(result.hp, result.maxHp);
    return result;
  }
  function create(options) {
    options = options || {};
    var storage = options.storage || null;
    var storageKey = options.storageKey || 'metal-warriors.campaign-mech';
    var original = normalize(options.originalMech, true);
    var current = null;
    function persist() {
      if (storage && typeof storage.setItem === 'function') {
        if (current) storage.setItem(storageKey, JSON.stringify(current));
        else if (typeof storage.removeItem === 'function') storage.removeItem(storageKey);
      }
    }
    function set(mech) {
      var normalized = normalize(Object.assign({ version: 2 }, mech));
      if (!normalized) throw new TypeError('Campaign mech requires mechDefinitionId and loadout');
      current = normalized;
      persist();
      return get();
    }
    function get() { return clone(current); }
    function begin() {
      if (current) return get();
      if (storage && typeof storage.getItem === 'function') {
        try {
          var saved = normalize(JSON.parse(storage.getItem(storageKey) || 'null'));
          if (saved) { current = saved; persist(); return get(); }
        } catch (_) {}
      }
      if (original) return set(original);
      return null;
    }
    function claimAbandoned(actorId, mechDefinitionId, loadout, vitals) {
      if (typeof actorId !== 'string' || !actorId.trim()) throw new TypeError('Neutral mech actor ID is required');
      vitals = vitals || {};
      return set({ mechDefinitionId: mechDefinitionId, loadout: loadout, source: 'abandoned',
        sourceActorId: actorId, hp: vitals.hp, maxHp: vitals.maxHp, playerMode: 'mech' });
    }
    function updateVitals(hp, maxHp) {
      if (!current) throw new Error('Campaign mech state has not been initialized');
      if (!Number.isFinite(hp) || hp < 0) throw new TypeError('Campaign mech HP must be non-negative');
      if (maxHp !== undefined && (!Number.isFinite(maxHp) || maxHp <= 0)) throw new TypeError('Campaign mech max HP must be positive');
      current.hp = maxHp === undefined ? hp : Math.min(hp, maxHp);
      if (maxHp !== undefined) current.maxHp = maxHp;
      persist();
      return get();
    }
    function reset() { current = null; persist(); return get(); }
    return Object.freeze({ begin: begin, get: get, set: set, claimAbandoned: claimAbandoned,
      updateVitals: updateVitals, reset: reset, get storageKey() { return storageKey; } });
  }
  root.MWCampaignMechState = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
