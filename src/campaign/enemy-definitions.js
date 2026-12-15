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
  function validatePartCollisionBounds(value) {
    if (value == null) return {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError('Enemy partCollisionBounds must be an object keyed by part id');
    }
    var normalized = {};
    Object.keys(value).forEach(function (partId) {
      if (!partId.trim()) throw new TypeError('Enemy partCollisionBounds keys must be non-empty');
      var bounds = value[partId];
      if (!bounds || typeof bounds !== 'object' || !bounds.size || typeof bounds.size !== 'object') {
        throw new TypeError('Enemy partCollisionBounds.' + partId + '.size is required');
      }
      ['width', 'height', 'depth'].forEach(function (key) {
        positive(bounds.size[key], 'Enemy partCollisionBounds.' + partId + '.size.' + key);
      });
      var offset = bounds.offset == null ? {} : bounds.offset;
      if (!offset || typeof offset !== 'object' || Array.isArray(offset)) {
        throw new TypeError('Enemy partCollisionBounds.' + partId + '.offset must be an object');
      }
      ['x', 'y', 'z'].forEach(function (key) {
        if (offset[key] != null && !Number.isFinite(offset[key])) {
          throw new TypeError('Enemy partCollisionBounds.' + partId + '.offset.' + key + ' must be finite');
        }
      });
      normalized[partId] = {
        size: { width: bounds.size.width, height: bounds.size.height, depth: bounds.size.depth },
        offset: { x: offset.x || 0, y: offset.y || 0, z: offset.z || 0 }
      };
    });
    return normalized;
  }
  var PART_VISUAL_REFS = ['legL', 'legR', 'kneeL', 'kneeR', 'spiderLegs', 'propellers', 'armR', 'armL', 'drill'];
  var ENEMY_ARCHETYPES = [
    'human_soldier', 'human_bazooka', 'sphere_drone', 'war_tank', 'walker',
    'land_mine', 'air_mine', 'ceiling_rail_turret', 'boss',
    'mech_biped', 'spider_enemy', 'flyer_enemy'
  ];
  var ARCHETYPE_VISUAL_IDS = {
    human_soldier: 'mw.human.soldier',
    human_bazooka: 'mw.human.bazooka',
    sphere_drone: 'mw.drone.sphere',
    war_tank: 'mw.mech.tank',
    walker: 'mw.walker.assault',
    land_mine: 'mw.mine.land',
    air_mine: 'mw.mine.air',
    ceiling_rail_turret: 'mw.turret.ceiling-rail',
    mech_biped: 'mw.mech.biped',
    spider_enemy: 'mw.mech.spider',
    flyer_enemy: 'mw.mech.flyer'
  };
  var BOSS_VISUAL_IDS = {
    enemy_ship: 'mw.boss.enemy-ship',
    ground_cannon: 'mw.boss.ground-cannon',
    flyer_mech: 'mw.boss.flyer-mech',
    metal_worm: 'mw.boss.metal-worm',
    superweapon: 'mw.boss.superweapon'
  };
  function validateVisualConfig(value) {
    if (value == null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError('Enemy visualConfig must be an object');
    }
    if (ENEMY_ARCHETYPES.indexOf(value.archetype) < 0) {
      throw new TypeError('Enemy visualConfig.archetype is not a supported enemy archetype');
    }
    var normalized = clone(value);
    if (value.bodyType != null && ['biped', 'spider', 'tank', 'flyer'].indexOf(value.bodyType) < 0) {
      throw new TypeError('Enemy visualConfig.bodyType must be biped, spider, tank or flyer');
    }
    if (value.archetype === 'boss') {
      if (typeof value.bossType !== 'string' || !BOSS_VISUAL_IDS[value.bossType]) {
        throw new TypeError('Enemy visualConfig.bossType must be enemy_ship, ground_cannon, flyer_mech, metal_worm or superweapon');
      }
      normalized.bossType = value.bossType;
    }
    if (value.archetype.indexOf('mech_') === 0 || value.archetype === 'spider_enemy' || value.archetype === 'flyer_enemy') {
      if (value.bodyType == null) {
        normalized.bodyType = value.archetype === 'spider_enemy' ? 'spider' :
          (value.archetype === 'flyer_enemy' ? 'flyer' : 'biped');
      }
    }
    return normalized;
  }
  function validateParts(value) {
    if (value == null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError('Enemy parts must be an object keyed by stable part id');
    }
    var normalized = {};
    Object.keys(value).forEach(function (partId) {
      if (!partId.trim()) throw new TypeError('Enemy parts keys must be non-empty');
      var part = value[partId];
      if (!part || typeof part !== 'object' || Array.isArray(part)) {
        throw new TypeError('Enemy parts.' + partId + ' must be an object');
      }
      positive(part.maxHp, 'Enemy parts.' + partId + '.maxHp');
      var ref = part.visualRef;
      var visualKey = typeof ref === 'string' ? ref : ref && ref.key;
      var visualIndex = typeof ref === 'object' && ref ? ref.index : null;
      if (typeof visualKey !== 'string' || !visualKey.trim()) {
        throw new TypeError('Enemy parts.' + partId + '.visualRef must be a non-empty visual key');
      }
      var isCollection = visualKey === 'spiderLegs' || visualKey === 'propellers';
      if (isCollection) {
        if (!Number.isInteger(visualIndex) || visualIndex < 0) {
          throw new TypeError('Enemy parts.' + partId + '.visualRef.index is required for collection refs');
        }
      } else if (visualIndex != null) {
        throw new TypeError('Enemy parts.' + partId + '.visualRef.index is only valid for collection refs');
      }
      normalized[partId] = {
        maxHp: part.maxHp,
        visualRef: isCollection ? { key: visualKey, index: visualIndex } : visualKey
      };
    });
    return normalized;
  }
  function validate(definition) {
    if (!definition || typeof definition !== 'object') throw new TypeError('Enemy definition is required');
    ['id', 'name'].forEach(function (key) {
      if (typeof definition[key] !== 'string' || !definition[key].trim()) {
        throw new TypeError('Enemy definition.' + key + ' must be a non-empty string');
      }
    });
    var visualConfig = validateVisualConfig(definition.visualConfig);
    var visualId = typeof definition.visualId === 'string' && definition.visualId.trim()
      ? definition.visualId
      : visualConfig && (visualConfig.archetype === 'boss'
        ? BOSS_VISUAL_IDS[visualConfig.bossType]
        : ARCHETYPE_VISUAL_IDS[visualConfig.archetype]);
    if (typeof visualId !== 'string' || !visualId.trim()) {
      throw new TypeError('Enemy definition.visualId must be a non-empty string or map from visualConfig.archetype');
    }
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
    var parts = validateParts(definition.parts);
    var partCollisionBounds = validatePartCollisionBounds(definition.partCollisionBounds);
    if (parts) Object.keys(partCollisionBounds).forEach(function (partId) {
      if (!parts[partId]) throw new TypeError('Enemy partCollisionBounds.' + partId + ' must reference a registered part');
    });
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
      if (behavior.tactic != null && [
        'intercept', 'standoff-strafe', 'swarm-dive', 'boss-aerial-sweep', 'boss-underground-lava'
      ].indexOf(behavior.tactic) < 0) {
        throw new TypeError('Enemy behavior.tactic is not supported');
      }
      if (behavior.tactic === 'boss-underground-lava') {
        if (!visualConfig || visualConfig.archetype !== 'boss' || visualConfig.bossType !== 'metal_worm') {
          throw new TypeError('boss-underground-lava tactic requires a metallic worm boss');
        }
        if (!Number.isFinite(behavior.bossPhaseDuration) || behavior.bossPhaseDuration <= 0) {
          throw new TypeError('Metal worm boss behavior.bossPhaseDuration must be positive and finite');
        }
        if (behavior.wormAttackSequence != null &&
            (!Array.isArray(behavior.wormAttackSequence) || behavior.wormAttackSequence.length < 2 ||
             behavior.wormAttackSequence.length > 6 ||
             behavior.wormAttackSequence.some(function (phase) {
               return ['subterranean', 'lava-emergence', 'surface-attack'].indexOf(phase) < 0;
             }))) {
          throw new TypeError('Metal worm boss behavior.wormAttackSequence must contain 2 to 6 supported phases');
        }
      }
      if (visualConfig && visualConfig.archetype === 'boss' &&
          visualConfig.bossType === 'flyer_mech' && behavior.tactic != null &&
          behavior.tactic !== 'boss-aerial-sweep') {
        throw new TypeError('Flying mech boss behavior.tactic must be boss-aerial-sweep');
      }
      if (behavior.tactic === 'boss-aerial-sweep') {
        ['sweepDuration', 'bossPhaseDuration', 'diveSpeed'].forEach(function (key) {
          if (behavior[key] != null && (!Number.isFinite(behavior[key]) || behavior[key] <= 0)) {
            throw new TypeError('Enemy behavior.' + key + ' must be positive and finite');
          }
        });
        if (behavior.volleyBurstCount != null &&
            (!Number.isInteger(behavior.volleyBurstCount) || behavior.volleyBurstCount < 1 || behavior.volleyBurstCount > 12)) {
          throw new RangeError('Enemy behavior.volleyBurstCount must be an integer between 1 and 12');
        }
        if (behavior.bossAttackSequence != null &&
            (!Array.isArray(behavior.bossAttackSequence) || behavior.bossAttackSequence.length < 2 ||
             behavior.bossAttackSequence.length > 6 ||
             behavior.bossAttackSequence.some(function (phase) {
               return ['sweep', 'dive', 'volley'].indexOf(phase) < 0;
             }))) {
          throw new TypeError('Enemy behavior.bossAttackSequence must contain 2 to 6 supported phases');
        }
        if (behavior.vulnerablePhases != null &&
            (!Array.isArray(behavior.vulnerablePhases) || behavior.vulnerablePhases.length < 1 ||
             behavior.vulnerablePhases.length > 3 ||
             behavior.vulnerablePhases.some(function (phase, index, phases) {
               return ['sweep', 'dive', 'volley'].indexOf(phase) < 0 || phases.indexOf(phase) !== index;
             }))) {
          throw new TypeError('Enemy behavior.vulnerablePhases must contain 1 to 3 unique supported phases');
        }
      }
    }
    var normalized = clone(definition);
    normalized.visualId = visualId;
    if (visualConfig) normalized.visualConfig = visualConfig;
    else delete normalized.visualConfig;
    if (parts) normalized.parts = parts;
    else delete normalized.parts;
    if (Object.keys(partCollisionBounds).length) normalized.partCollisionBounds = partCollisionBounds;
    else delete normalized.partCollisionBounds;
    return normalized;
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
