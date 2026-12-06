(function (root) {
  'use strict';

  var definitions = root.MWCampaignEnemyDefinitions || [];
  var byId = Object.create(null);
  var STORAGE_KEY = 'metal-warriors.campaign-enemies';
  var STORAGE_VERSION = 1;
  var lastSavePersisted = false;

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }
  function positive(value, label) {
    if (!Number.isFinite(value) || value <= 0) throw new TypeError(label + ' must be a positive finite number');
  }
  function optionalPositive(value, label) {
    if (value != null) positive(value, label);
  }
  function validate(definition) {
    if (!definition || typeof definition !== 'object') throw new TypeError('Enemy definition is required');
    ['id', 'name', 'visualId'].forEach(function (key) {
      if (typeof definition[key] !== 'string' || !definition[key].trim()) {
        throw new TypeError('Enemy definition.' + key + ' must be a non-empty string');
      }
    });
    var stats = definition.stats;
    if (!stats || typeof stats !== 'object') throw new TypeError('Enemy definition.stats is required');
    positive(stats.maxHp, 'Enemy stats.maxHp');
    positive(stats.moveSpeed, 'Enemy stats.moveSpeed');
    if (stats.movementType != null && stats.movementType !== 'terrestrial' && stats.movementType !== 'flying') {
      throw new TypeError('Enemy stats.movementType must be terrestrial or flying');
    }
    ['minAltitude', 'maxAltitude'].forEach(function (key) {
      if (stats[key] != null && !Number.isFinite(stats[key])) throw new TypeError('Enemy stats.' + key + ' must be finite');
    });
    if (stats.minAltitude != null && stats.maxAltitude != null && stats.minAltitude >= stats.maxAltitude) {
      throw new RangeError('Enemy stats.minAltitude must be lower than maxAltitude');
    }
    ['gravity', 'colliderHalfWidth', 'colliderHalfHeight', 'colliderHalfDepth'].forEach(function (key) {
      optionalPositive(stats[key], 'Enemy stats.' + key);
    });
    if (stats.gravity != null && stats.gravity < 0) throw new RangeError('Enemy stats.gravity must be non-negative in magnitude');
    var weapons = definition.weapons || {};
    ['right', 'left'].forEach(function (side) {
      if (weapons[side] == null) return;
      var weapon = weapons[side];
      positive(weapon.speed, 'Enemy weapons.' + side + '.speed');
      positive(weapon.damage, 'Enemy weapons.' + side + '.damage');
      positive(weapon.cooldown, 'Enemy weapons.' + side + '.cooldown');
    });
    if (definition.behavior != null) {
      var behavior = definition.behavior;
      ['detectionRange', 'attackRange', 'attackCooldown', 'damage', 'chaseSpeed'].forEach(function (key) {
        positive(behavior[key], 'Enemy behavior.' + key);
      });
      if (behavior.attackRange > behavior.detectionRange) {
        throw new RangeError('Enemy behavior.attackRange cannot exceed detectionRange');
      }
      ['preferredRange', 'retreatRange', 'burstInterval'].forEach(function (key) {
        if (behavior[key] != null && (!Number.isFinite(behavior[key]) || behavior[key] < 0)) {
          throw new TypeError('Enemy behavior.' + key + ' must be finite and non-negative');
        }
      });
      if (behavior.burstCount != null && (!Number.isInteger(behavior.burstCount) || behavior.burstCount < 1 || behavior.burstCount > 12)) {
        throw new RangeError('Enemy behavior.burstCount must be an integer between 1 and 12');
      }
      if (behavior.preferredRange != null && behavior.preferredRange < behavior.attackRange) {
        throw new RangeError('Enemy behavior.preferredRange cannot be lower than attackRange');
      }
      if (behavior.weaponSide != null && behavior.weaponSide !== 'right' && behavior.weaponSide !== 'left') {
        throw new TypeError('Enemy behavior.weaponSide must be right or left');
      }
      if (behavior.weaponSide && !weapons[behavior.weaponSide]) {
        throw new TypeError('Enemy behavior.weaponSide must reference a registered weapon profile');
      }
    }
    return clone(definition);
  }
  function register(definition) {
    var normalized = validate(definition);
    if (byId[normalized.id]) throw new Error('Campaign enemy definition already registered: ' + normalized.id);
    byId[normalized.id] = normalized;
    definitions.push(normalized);
    return clone(normalized);
  }
  function resolve(id) {
    var definition = byId[id] || definitions.find(function (item) { return item && item.id === id; });
    if (!definition) throw new Error('Unknown campaign enemy definition: ' + id);
    return clone(definition);
  }
  function list() { return definitions.map(clone); }

  function storageAvailable() {
    try { return !!root.localStorage; } catch (error) { return false; }
  }
  function persist() {
    if (!storageAvailable()) return false;
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: STORAGE_VERSION,
        savedAt: new Date().toISOString(),
        definitions: list()
      }));
      return true;
    } catch (error) {
      return false;
    }
  }
  function restore() {
    if (!storageAvailable()) return 0;
    try {
      var raw = root.localStorage.getItem(STORAGE_KEY);
      if (!raw) return 0;
      var record = JSON.parse(raw);
      if (!record || record.version !== STORAGE_VERSION || !Array.isArray(record.definitions)) return 0;
      var restored = 0;
      record.definitions.forEach(function (candidate) {
        var normalized = validate(candidate);
        var index = definitions.findIndex(function (item) { return item && item.id === normalized.id; });
        if (index >= 0) definitions[index] = normalized;
        else definitions.push(normalized);
        byId[normalized.id] = normalized;
        restored += 1;
      });
      return restored;
    } catch (error) {
      return 0;
    }
  }

  // Editor drafts stay detached from the runtime registry until saveDraft succeeds.
  function createDraft(source) {
    if (source != null) return clone(source);
    return {
      id: '',
      name: '',
      visualId: '',
      stats: {},
      weapons: {},
      behavior: {}
    };
  }
  function saveDraft(draft, originalId) {
    var normalized = validate(draft);
    if (originalId != null) {
      var current = byId[originalId];
      if (!current) throw new Error('Unknown campaign enemy definition: ' + originalId);
      if (normalized.id !== originalId) throw new Error('Campaign enemy definition id cannot be changed while editing');
      var index = definitions.findIndex(function (item) { return item && item.id === originalId; });
      if (index < 0) throw new Error('Campaign enemy definition registry is inconsistent: ' + originalId);
      definitions[index] = normalized;
      byId[originalId] = normalized;
    } else {
      register(normalized);
    }
    lastSavePersisted = persist();
    return clone(normalized);
  }

  definitions.forEach(function (definition) {
    if (definition && definition.id) byId[definition.id] = validate(definition);
  });
  restore();
  root.MWCampaignEnemyDefinitions = definitions;
  root.MWCampaignEnemyRegistry = Object.freeze({
    register: register,
    resolve: resolve,
    list: list,
    validate: validate,
    createDraft: createDraft,
    saveDraft: saveDraft,
    persist: persist,
    restore: restore,
    lastSavePersisted: function () { return lastSavePersisted; },
    storageKey: STORAGE_KEY
  });
  root.MWRegisterCampaignEnemyDefinition = register;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
