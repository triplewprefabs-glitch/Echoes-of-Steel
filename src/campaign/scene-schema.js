(function (root) {
  'use strict';

  var VERSION = 1;
  var PLANE = 'side-2.5d';
  var GEOMETRY_KINDS = ['platform', 'wall', 'ceiling', 'structure', 'decoration', 'hazard', 'elevator'];
  var ACTOR_KINDS = ['enemy', 'neutral-mech', 'pickup', 'checkpoint', 'exit', 'rescue-target'];

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function requireText(value, label) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new TypeError(label + ' must be a non-empty string');
    }
  }

  function validateTransform(transform, label) {
    if (!transform || typeof transform !== 'object') {
      throw new TypeError(label + ' transform is required');
    }
    ['x', 'y', 'z'].forEach(function (key) {
      if (!isFiniteNumber(transform[key])) throw new TypeError(label + ' transform.' + key + ' must be finite');
    });
  }

  function validateChainReaction(value, label) {
    if (value == null) return;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError(label + ' must be an object');
    }
    if (!isFiniteNumber(value.radius) || value.radius <= 0) {
      throw new TypeError(label + '.radius must be a positive finite number');
    }
    if (!isFiniteNumber(value.damage) || value.damage <= 0) {
      throw new TypeError(label + '.damage must be a positive finite number');
    }
    if (value.falloff != null && value.falloff !== 'linear' && value.falloff !== 'constant') {
      throw new TypeError(label + '.falloff must be linear or constant');
    }
    if (value.maxDepth != null && (!Number.isInteger(value.maxDepth) || value.maxDepth < 1 || value.maxDepth > 16)) {
      throw new TypeError(label + '.maxDepth must be an integer from 1 to 16');
    }
  }

  function validateGeometry(item, index) {
    var label = 'geometry[' + index + ']';
    if (!item || typeof item !== 'object') throw new TypeError(label + ' must be an object');
    requireText(item.id, label + '.id');
    if (GEOMETRY_KINDS.indexOf(item.kind) === -1) throw new TypeError(label + '.kind is invalid');
    validateTransform(item.position, label);
    if (!item.size || !['width', 'height', 'depth'].every(function (key) {
      return isFiniteNumber(item.size[key]) && item.size[key] > 0;
    })) throw new TypeError(label + '.size must contain positive width, height and depth');
    if (typeof item.collidable !== 'boolean') throw new TypeError(label + '.collidable must be boolean');
    if (item.lavaVent != null && typeof item.lavaVent !== 'boolean') {
      throw new TypeError(label + '.lavaVent must be boolean');
    }
    if (item.lavaVent === true) {
      if (item.kind !== 'platform' || item.collidable !== true) {
        throw new TypeError(label + '.lavaVent requires a collidable platform');
      }
      if (!isFiniteNumber(item.lavaVentRadius) || item.lavaVentRadius <= 0) {
        throw new TypeError(label + '.lavaVentRadius must be a positive finite number');
      }
      requireText(item.burrowSurfaceId, label + '.burrowSurfaceId');
      if (item.rotation && (item.rotation.x !== 0 || item.rotation.y !== 0 || item.rotation.z !== 0)) {
        throw new TypeError(label + ' lava vent platform cannot be rotated');
      }
    } else if (item.lavaVentRadius != null || item.burrowSurfaceId != null) {
      throw new TypeError(label + '.lavaVentRadius and burrowSurfaceId require lavaVent:true');
    }
    if (item.burrowable != null && typeof item.burrowable !== 'boolean') {
      throw new TypeError(label + '.burrowable must be boolean');
    }
    if (item.burrowable === true) {
      if (item.kind !== 'platform' || item.collidable !== true) {
        throw new TypeError(label + '.burrowable requires a collidable platform');
      }
      if (!isFiniteNumber(item.burrowDepth) || item.burrowDepth <= 0) {
        throw new TypeError(label + '.burrowDepth must be a positive finite number');
      }
      if (item.rotation && (item.rotation.x !== 0 || item.rotation.y !== 0 || item.rotation.z !== 0)) {
        throw new TypeError(label + ' burrowable platform cannot be rotated');
      }
    } else if (item.burrowDepth != null) {
      throw new TypeError(label + '.burrowDepth requires burrowable:true');
    }
    if (item.rotation != null) {
      validateTransform(item.rotation, label + '.rotation');
    }
    if (item.materialId != null) requireText(item.materialId, label + '.materialId');
    validateChainReaction(item.chainReaction, label + '.chainReaction');
    if (item.supportedBy != null) {
      if (!item.collidable) throw new TypeError(label + '.supportedBy requires collidable geometry');
      if (Array.isArray(item.segments)) throw new TypeError(label + '.supportedBy must be configured on individual segments');
      if (!Array.isArray(item.supportedBy) || item.supportedBy.length === 0) {
        throw new TypeError(label + '.supportedBy must be a non-empty array of geometry ids');
      }
      var supportIds = new Set();
      item.supportedBy.forEach(function (supportId) {
        requireText(supportId, label + '.supportedBy entry');
        if (supportIds.has(supportId)) throw new TypeError(label + '.supportedBy cannot contain duplicate ids');
        if (supportId === item.id) throw new TypeError(label + '.supportedBy cannot reference itself');
        supportIds.add(supportId);
      });
    }
    if (item.chainReaction != null && item.destructible == null) {
      throw new TypeError(label + '.chainReaction requires destructible geometry; configure it on individual segments instead');
    }
    if (item.blastResistance != null && (!isFiniteNumber(item.blastResistance) || item.blastResistance < 0 || item.blastResistance > 1)) {
      throw new TypeError(label + '.blastResistance must be between 0 and 1');
    }
    if (item.destructible != null) {
      if (!item.collidable) throw new TypeError(label + ' destructible geometry must be collidable');
      if (item.kind === 'decoration') throw new TypeError(label + ' decoration cannot be destructible');
      if (!item.destructible || typeof item.destructible !== 'object' ||
          !isFiniteNumber(item.destructible.maxHealth) || item.destructible.maxHealth <= 0) {
        throw new TypeError(label + '.destructible.maxHealth must be a positive number');
      }
    }
    if (item.segments != null) {
      if (item.kind !== 'structure') throw new TypeError(label + '.segments are only valid for structure geometry');
      if (!item.collidable) throw new TypeError(label + ' segmented structure must be collidable');
      if (item.destructible != null) throw new TypeError(label + ' segmented structure uses per-segment destructible health');
      if (!Array.isArray(item.segments) || item.segments.length === 0) throw new TypeError(label + '.segments must be a non-empty array');
      var segmentIds = new Set();
      item.segments.forEach(function (segment, segmentIndex) {
        var segmentLabel = label + '.segments[' + segmentIndex + ']';
        if (!segment || typeof segment !== 'object') throw new TypeError(segmentLabel + ' must be an object');
        requireText(segment.id, segmentLabel + '.id');
        if (segmentIds.has(segment.id)) throw new TypeError('duplicate structure segment id: ' + segment.id);
        segmentIds.add(segment.id);
        validateTransform(segment.offset, segmentLabel + '.offset');
        if (!segment.size || !['width', 'height', 'depth'].every(function (key) {
          return isFiniteNumber(segment.size[key]) && segment.size[key] > 0;
        })) throw new TypeError(segmentLabel + '.size must contain positive width, height and depth');
        if (!segment.destructible || typeof segment.destructible !== 'object' ||
            !isFiniteNumber(segment.destructible.maxHealth) || segment.destructible.maxHealth <= 0) {
          throw new TypeError(segmentLabel + '.destructible.maxHealth must be a positive number');
        }
        if (segment.shape != null && ['box', 'sphere', 'cylinder'].indexOf(segment.shape) === -1) {
          throw new TypeError(segmentLabel + '.shape must be box, sphere or cylinder');
        }
        if (segment.detachAtHealth != null &&
            (!isFiniteNumber(segment.detachAtHealth) || segment.detachAtHealth < 0 ||
             segment.detachAtHealth >= segment.destructible.maxHealth)) {
          throw new TypeError(segmentLabel + '.detachAtHealth must be non-negative and below maxHealth');
        }
        if (segment.blastResistance != null && (!isFiniteNumber(segment.blastResistance) || segment.blastResistance < 0 || segment.blastResistance > 1)) {
          throw new TypeError(segmentLabel + '.blastResistance must be between 0 and 1');
        }
        validateChainReaction(segment.chainReaction, segmentLabel + '.chainReaction');
        if (segment.supportedBy != null) {
          if (!Array.isArray(segment.supportedBy) || segment.supportedBy.length === 0) {
            throw new TypeError(segmentLabel + '.supportedBy must be a non-empty array of geometry ids');
          }
          var segmentSupportIds = new Set();
          segment.supportedBy.forEach(function (supportId) {
            requireText(supportId, segmentLabel + '.supportedBy entry');
            if (segmentSupportIds.has(supportId)) throw new TypeError(segmentLabel + '.supportedBy cannot contain duplicate ids');
            if (supportId === item.id + '--' + segment.id) throw new TypeError(segmentLabel + '.supportedBy cannot reference itself');
            segmentSupportIds.add(supportId);
          });
        }
        if (segment.materialId != null) requireText(segment.materialId, segmentLabel + '.materialId');
      });
    }
    if (item.kind === 'elevator') {
      if (!item.collidable) throw new TypeError(label + ' elevator must be collidable');
      if (!item.elevator || typeof item.elevator !== 'object' ||
          !isFiniteNumber(item.elevator.travelY) || item.elevator.travelY <= 0 ||
          !isFiniteNumber(item.elevator.speed) || item.elevator.speed <= 0) {
        throw new TypeError(label + '.elevator must define positive travelY and speed');
      }
    } else if (item.elevator != null) {
      throw new TypeError(label + '.elevator settings are only valid for elevator geometry');
    }
    if (item.prefabId != null) requireText(item.prefabId, label + '.prefabId');
    if (item.kind === 'decoration' && item.collidable) {
      throw new TypeError(label + ' decoration cannot be collidable; use structure or hazard');
    }
  }

  function validateActor(item, index) {
    var label = 'actors[' + index + ']';
    if (!item || typeof item !== 'object') throw new TypeError(label + ' must be an object');
    requireText(item.id, label + '.id');
    if (ACTOR_KINDS.indexOf(item.kind) === -1) throw new TypeError(label + '.kind is invalid');
    validateTransform(item.position, label);
    if (item.collisionBounds != null) {
      if (!item.collisionBounds || typeof item.collisionBounds !== 'object' || Array.isArray(item.collisionBounds)) {
        throw new TypeError(label + '.collisionBounds must be an object');
      }
      if (!item.collisionBounds.size || !['width', 'height', 'depth'].every(function (key) {
        return isFiniteNumber(item.collisionBounds.size[key]) && item.collisionBounds.size[key] > 0;
      })) throw new TypeError(label + '.collisionBounds.size must contain positive width, height and depth');
      if (item.collisionBounds.offset != null) validateTransform(item.collisionBounds.offset, label + '.collisionBounds.offset');
    }
    if (item.kind === 'neutral-mech') {
      requireText(item.mechDefinitionId, label + '.mechDefinitionId');
      if (item.pilotable !== true) throw new TypeError(label + ' neutral mech must be pilotable');
    }
    if (item.kind === 'enemy') requireText(item.enemyDefinitionId, label + '.enemyDefinitionId');
    if (item.kind === 'pickup') requireText(item.rewardId, label + '.rewardId');
    if (item.kind === 'rescue-target' && item.rescuable === false) throw new TypeError(label + ' rescue target cannot be disabled');
  }

  function pointInsideSolidGeometry(point, geometry) {
    return geometry.some(function (item) {
      if (item.collidable !== true || item.kind === 'decoration') return false;
      // Rotation convention is not defined by the campaign schema yet; avoid
      // treating an unrotated AABB as an authoritative rotated collision volume.
      if (item.rotation && (item.rotation.x !== 0 || item.rotation.y !== 0 || item.rotation.z !== 0)) return false;
      var halfWidth = item.size.width / 2;
      var halfHeight = item.size.height / 2;
      var halfDepth = item.size.depth / 2;
      return point.x > item.position.x - halfWidth &&
        point.x < item.position.x + halfWidth &&
        point.y > item.position.y - halfHeight &&
        point.y < item.position.y + halfHeight &&
        point.z > item.position.z - halfDepth &&
        point.z < item.position.z + halfDepth;
    });
  }

  function validateSpawnClearance(point, geometry, label) {
    if (pointInsideSolidGeometry(point, geometry)) {
      throw new RangeError(label + ' is inside collidable stage geometry');
    }
  }

  function validateActorClearance(actor, geometry, label) {
    if (!actor.collisionBounds) return;
    var offset = actor.collisionBounds.offset || { x: 0, y: 0, z: 0 };
    var center = {
      x: actor.position.x + offset.x,
      y: actor.position.y + offset.y,
      z: actor.position.z + offset.z
    };
    var actorHalf = {
      x: actor.collisionBounds.size.width / 2,
      y: actor.collisionBounds.size.height / 2,
      z: actor.collisionBounds.size.depth / 2
    };
    geometry.forEach(function (item) {
      if (item.collidable !== true || item.kind === 'decoration') return;
      if (item.rotation && (item.rotation.x !== 0 || item.rotation.y !== 0 || item.rotation.z !== 0)) return;
      var geometryHalf = {
        x: item.size.width / 2,
        y: item.size.height / 2,
        z: item.size.depth / 2
      };
      var overlaps = Math.abs(center.x - item.position.x) < actorHalf.x + geometryHalf.x &&
        Math.abs(center.y - item.position.y) < actorHalf.y + geometryHalf.y &&
        Math.abs(center.z - item.position.z) < actorHalf.z + geometryHalf.z;
      if (overlaps) throw new RangeError(label + ' collisionBounds overlaps collidable geometry ' + item.id);
    });
  }

  function validateWaveDefense(config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new TypeError('stage.waveDefense must be an object');
    }
    if (!isFiniteNumber(config.baseHealth) || config.baseHealth <= 0) {
      throw new TypeError('stage.waveDefense.baseHealth must be positive');
    }
    requireText(config.targetId, 'stage.waveDefense.targetId');
    if (!Array.isArray(config.sectors) || config.sectors.length === 0) {
      throw new TypeError('stage.waveDefense.sectors must be a non-empty array');
    }
    if (!Array.isArray(config.spawnPoints) || config.spawnPoints.length === 0) {
      throw new TypeError('stage.waveDefense.spawnPoints must be a non-empty array');
    }
    if (!Array.isArray(config.waves) || config.waves.length === 0) {
      throw new TypeError('stage.waveDefense.waves must be a non-empty array');
    }
    var sectorIds = new Set();
    config.sectors.forEach(function (sector, index) {
      var label = 'stage.waveDefense.sectors[' + index + ']';
      if (!sector || typeof sector !== 'object') throw new TypeError(label + ' must be an object');
      requireText(sector.id, label + '.id');
      requireText(sector.targetId, label + '.targetId');
      if (sector.maxHealth != null && (!isFiniteNumber(sector.maxHealth) || sector.maxHealth <= 0)) {
        throw new TypeError(label + '.maxHealth must be positive');
      }
      if (sector.health != null && (!isFiniteNumber(sector.health) || sector.health < 0 ||
          sector.health > (sector.maxHealth == null ? config.baseHealth : sector.maxHealth))) {
        throw new TypeError(label + '.health must be between zero and maxHealth');
      }
      if (sector.offset != null) validateTransform(sector.offset, label + '.offset');
      if (sector.consequences != null) {
        var allowedConsequences = ['disable-command', 'disable-support', 'reduce-mobility', 'critical-core'];
        if (!Array.isArray(sector.consequences) || sector.consequences.length > 4 ||
            sector.consequences.some(function (effect) { return allowedConsequences.indexOf(effect) < 0; }) ||
            new Set(sector.consequences).size !== sector.consequences.length) {
          throw new TypeError(label + '.consequences contains an unsupported or duplicate effect');
        }
      }
      if (sectorIds.has(sector.id)) throw new TypeError('duplicate wave defense sector id: ' + sector.id);
      sectorIds.add(sector.id);
    });
    var spawnPointIds = new Set();
    var spawnLanes = new Set();
    config.spawnPoints.forEach(function (point, index) {
      var label = 'stage.waveDefense.spawnPoints[' + index + ']';
      if (!point || typeof point !== 'object') throw new TypeError(label + ' must be an object');
      requireText(point.id, label + '.id');
      requireText(point.lane, label + '.lane');
      requireText(point.anchorId, label + '.anchorId');
      if (point.offset != null) validateTransform(point.offset, label + '.offset');
      if (spawnPointIds.has(point.id) || spawnLanes.has(point.lane)) {
        throw new TypeError('wave defense spawn point ids and lanes must be unique');
      }
      spawnPointIds.add(point.id);
      spawnLanes.add(point.lane);
    });
    var enemyTypes = ['flying-biped-mech', 'aerial-mech', 'sphere-drone'];
    config.waves.forEach(function (wave, index) {
      var label = 'stage.waveDefense.waves[' + index + ']';
      if (!wave || typeof wave !== 'object') throw new TypeError(label + ' must be an object');
      if (!Array.isArray(wave.units) || wave.units.length === 0) {
        throw new TypeError(label + '.units must be a non-empty array');
      }
      if (wave.spawnInterval != null && (!isFiniteNumber(wave.spawnInterval) || wave.spawnInterval < 0)) {
        throw new TypeError(label + '.spawnInterval must be non-negative');
      }
      if (wave.intermission != null && (!isFiniteNumber(wave.intermission) || wave.intermission < 0)) {
        throw new TypeError(label + '.intermission must be non-negative');
      }
      wave.units.forEach(function (unit, unitIndex) {
        var unitLabel = label + '.units[' + unitIndex + ']';
        if (!unit || typeof unit !== 'object') throw new TypeError(unitLabel + ' must be an object');
        if (enemyTypes.indexOf(unit.type) === -1) throw new TypeError(unitLabel + '.type is not a supported ship attacker');
        if (!Number.isInteger(unit.count) || unit.count < 1) throw new TypeError(unitLabel + '.count must be a positive integer');
        if (unit.spawnLane != null && !spawnLanes.has(unit.spawnLane)) {
          throw new TypeError(unitLabel + '.spawnLane must reference a configured spawn point');
        }
        if (unit.targetSector != null && !sectorIds.has(unit.targetSector)) {
          throw new TypeError(unitLabel + '.targetSector must reference a configured defense sector');
        }
        if (unit.spawnAltitude != null && (!isFiniteNumber(unit.spawnAltitude) || unit.spawnAltitude < 0)) {
          throw new TypeError(unitLabel + '.spawnAltitude must be a non-negative finite number');
        }
      });
    });
  }

  function validateEncounters(config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new TypeError('stage.encounters must be an object');
    }
    if (!Array.isArray(config.spawnPoints) || config.spawnPoints.length === 0) {
      throw new TypeError('stage.encounters.spawnPoints must be a non-empty array');
    }
    if (!Array.isArray(config.waves) || config.waves.length === 0) {
      throw new TypeError('stage.encounters.waves must be a non-empty array');
    }
    var pointIds = new Set();
    config.spawnPoints.forEach(function (point, index) {
      var label = 'stage.encounters.spawnPoints[' + index + ']';
      if (!point || typeof point !== 'object') throw new TypeError(label + ' must be an object');
      requireText(point.id, label + '.id');
      requireText(point.anchorId, label + '.anchorId');
      if (point.offset != null) validateTransform(point.offset, label + '.offset');
      if (pointIds.has(point.id)) throw new TypeError('duplicate encounter spawn point id: ' + point.id);
      pointIds.add(point.id);
    });
    config.waves.forEach(function (wave, index) {
      var label = 'stage.encounters.waves[' + index + ']';
      if (!wave || typeof wave !== 'object') throw new TypeError(label + ' must be an object');
      if (!Array.isArray(wave.units) || wave.units.length === 0) {
        throw new TypeError(label + '.units must be a non-empty array');
      }
      if (wave.spawnInterval != null && (!isFiniteNumber(wave.spawnInterval) || wave.spawnInterval < 0)) {
        throw new TypeError(label + '.spawnInterval must be non-negative');
      }
      if (wave.intermission != null && (!isFiniteNumber(wave.intermission) || wave.intermission < 0)) {
        throw new TypeError(label + '.intermission must be non-negative');
      }
      wave.units.forEach(function (unit, unitIndex) {
        var unitLabel = label + '.units[' + unitIndex + ']';
        if (!unit || typeof unit !== 'object') throw new TypeError(unitLabel + ' must be an object');
        requireText(unit.enemyDefinitionId, unitLabel + '.enemyDefinitionId');
        if (!Number.isInteger(unit.count) || unit.count < 1) {
          throw new TypeError(unitLabel + '.count must be a positive integer');
        }
        if (unit.scaleWithCoop != null && typeof unit.scaleWithCoop !== 'boolean') {
          throw new TypeError(unitLabel + '.scaleWithCoop must be boolean');
        }
        if (unit.enemyDefinitionId === 'giant-metallic-worm' &&
            (unit.count !== 3 || unit.scaleWithCoop !== false)) {
          throw new TypeError(unitLabel + ' giant-metallic-worm group must contain exactly three fixed-count bosses');
        }
        if (!pointIds.has(unit.spawnPointId)) {
          throw new TypeError(unitLabel + '.spawnPointId must reference a configured encounter spawn point');
        }
      });
    });
  }

  function validateStage(stage) {
    if (!stage || typeof stage !== 'object') throw new TypeError('stage must be an object');
    if (stage.version !== VERSION) throw new TypeError('unsupported campaign scene version');
    requireText(stage.id, 'stage.id');
    requireText(stage.title, 'stage.title');
    if (stage.mode !== PLANE) throw new TypeError('campaign stages must use side-2.5d mode');
    if (!Number.isInteger(stage.referenceImage) || stage.referenceImage < 1 || stage.referenceImage > 12) {
      throw new TypeError('stage.referenceImage must be an image index from 1 to 12');
    }
    if (!stage.bounds || !['width', 'height', 'depth'].every(function (key) {
      return isFiniteNumber(stage.bounds[key]) && stage.bounds[key] > 0;
    })) throw new TypeError('stage.bounds must contain positive width, height and depth');
    if (!stage.spawn || !stage.exit) throw new TypeError('stage spawn and exit are required');
    validateTransform(stage.spawn, 'stage.spawn');
    validateTransform(stage.exit, 'stage.exit');
    if (stage.objectives != null) {
      if (!Array.isArray(stage.objectives)) throw new TypeError('stage.objectives must be an array');
      var objectiveIds = new Set();
      var objectiveTypes = ['rescue', 'destroy', 'eliminate', 'defend', 'survive'];
      stage.objectives.forEach(function (objective, index) {
        var label = 'objectives[' + index + ']';
        if (!objective || typeof objective !== 'object') throw new TypeError(label + ' must be an object');
        requireText(objective.id, label + '.id');
        requireText(objective.description, label + '.description');
        if (objectiveIds.has(objective.id)) throw new TypeError('duplicate campaign objective id: ' + objective.id);
        objectiveIds.add(objective.id);
        if (objectiveTypes.indexOf(objective.type) === -1) throw new TypeError(label + '.type is invalid');
        if (objective.targetId != null) requireText(objective.targetId, label + '.targetId');
        if (['rescue', 'destroy', 'eliminate', 'defend'].indexOf(objective.type) !== -1 && objective.targetId == null) {
          throw new TypeError(label + '.targetId is required for ' + objective.type + ' objectives');
        }
        if (objective.count != null && (!Number.isInteger(objective.count) || objective.count < 1)) {
          throw new TypeError(label + '.count must be a positive integer');
        }
      });
    }
    if (stage.bossEncounter != null) {
      var bossEncounter = stage.bossEncounter;
      if (!bossEncounter || typeof bossEncounter !== 'object' || Array.isArray(bossEncounter)) {
        throw new TypeError('stage.bossEncounter must be an object');
      }
      requireText(bossEncounter.triggerObjectiveId, 'stage.bossEncounter.triggerObjectiveId');
      if (!stage.encounters || stage.encounters.autoStart !== false) {
        throw new TypeError('boss encounters require stage.encounters with autoStart:false');
      }
      var triggerObjective = (stage.objectives || []).find(function (objective) {
        return objective.id === bossEncounter.triggerObjectiveId;
      });
      if (!triggerObjective || ['destroy', 'eliminate'].indexOf(triggerObjective.type) < 0) {
        throw new TypeError('bossEncounter.triggerObjectiveId must reference a destroy or eliminate objective');
      }
    }
    if (!Array.isArray(stage.geometry) || !Array.isArray(stage.actors)) {
      throw new TypeError('stage geometry and actors must be arrays');
    }

    var ids = new Set();
    var geometryIds = new Set();
    var supportDependencies = Object.create(null);
    stage.geometry.forEach(function (item, index) {
      validateGeometry(item, index);
      if (ids.has(item.id)) throw new TypeError('duplicate scene object id: ' + item.id);
      ids.add(item.id);
      if (item.collidable) geometryIds.add(item.id);
      if (item.supportedBy) supportDependencies[item.id] = item.supportedBy.slice();
    });
    stage.geometry.forEach(function (item) {
      if (item.lavaVent === true) {
        var burrowSurface = stage.geometry.find(function (candidate) {
          return candidate.id === item.burrowSurfaceId && candidate.burrowable === true &&
            candidate.kind === 'platform' && candidate.collidable === true;
        });
        if (!burrowSurface) {
          throw new TypeError('geometry ' + item.id + '.burrowSurfaceId must reference a collidable burrowable platform');
        }
      }
      if (Array.isArray(item.segments)) item.segments.forEach(function (segment) {
        var segmentSceneId = item.id + '--' + segment.id;
        if (ids.has(segmentSceneId)) throw new TypeError('duplicate scene object id: ' + segmentSceneId);
        ids.add(segmentSceneId);
        geometryIds.add(segmentSceneId);
        if (segment.supportedBy) supportDependencies[segmentSceneId] = segment.supportedBy.slice();
      });
    });
    Object.keys(supportDependencies).forEach(function (dependentId) {
      supportDependencies[dependentId].forEach(function (supportId) {
        if (!geometryIds.has(supportId)) {
          throw new TypeError(dependentId + '.supportedBy references unknown collidable geometry: ' + supportId);
        }
        if (supportId === dependentId) throw new TypeError(dependentId + '.supportedBy cannot reference itself');
      });
    });
    var visitingSupports = new Set();
    var visitedSupports = new Set();
    function visitSupportNode(id) {
      if (visitingSupports.has(id)) throw new TypeError('structural support dependencies cannot contain cycles');
      if (visitedSupports.has(id)) return;
      visitingSupports.add(id);
      (supportDependencies[id] || []).forEach(visitSupportNode);
      visitingSupports.delete(id);
      visitedSupports.add(id);
    }
    Object.keys(supportDependencies).forEach(visitSupportNode);
    stage.actors.forEach(function (item, index) {
      validateActor(item, index);
      if (ids.has(item.id)) throw new TypeError('duplicate scene object id: ' + item.id);
      ids.add(item.id);
    });
    stage.actors.forEach(function (item, index) {
      validateActorClearance(item, stage.geometry, 'actors[' + index + ']');
    });
    validateSpawnClearance(stage.spawn, stage.geometry, 'stage.spawn');
    var actorsById = new Map(stage.actors.map(function (item) { return [item.id, item]; }));
    var geometryById = new Map(stage.geometry.map(function (item) { return [item.id, item]; }));
    if (stage.encounters != null) {
      validateEncounters(stage.encounters);
      stage.encounters.spawnPoints.forEach(function (point) {
        var anchor = geometryById.get(point.anchorId);
        if (!anchor || anchor.collidable !== true || anchor.kind === 'decoration') {
          throw new TypeError('encounter spawn point anchorId must reference collidable stage geometry: ' + point.anchorId);
        }
      });
    }
    var destructibleGeometryIds = new Set();
    stage.geometry.forEach(function (item) {
      if (item.destructible) destructibleGeometryIds.add(item.id);
      (item.segments || []).forEach(function (segment) {
        destructibleGeometryIds.add(item.id + '--' + segment.id);
      });
    });
    (stage.objectives || []).forEach(function (objective) {
      var targetActor = actorsById.get(objective.targetId);
      var targetGeometry = geometryById.get(objective.targetId);
      if (objective.type === 'rescue' && (!targetActor || targetActor.kind !== 'rescue-target')) {
        throw new TypeError('rescue objective targetId must reference a rescue-target actor: ' + objective.targetId);
      }
      if (objective.type === 'eliminate' && (!targetActor || targetActor.kind !== 'enemy')) {
        throw new TypeError('eliminate objective targetId must reference an enemy actor: ' + objective.targetId);
      }
      if (objective.type === 'destroy' && !destructibleGeometryIds.has(objective.targetId)) {
        throw new TypeError('destroy objective targetId must reference destructible geometry or a destructible segment: ' + objective.targetId);
      }
      if (objective.type === 'defend' &&
          !((targetGeometry && targetGeometry.collidable) || targetActor)) {
        throw new TypeError('defend objective targetId must reference a collidable geometry or an actor: ' + objective.targetId);
      }
    });
    if (stage.waveDefense != null) {
      validateWaveDefense(stage.waveDefense);
      stage.waveDefense.spawnPoints.forEach(function (point) {
        if (!ids.has(point.anchorId) || !geometryById.has(point.anchorId)) {
          throw new TypeError('wave defense spawn point anchorId must reference stage geometry: ' + point.anchorId);
        }
      });
      var coreActor = actorsById.get(stage.waveDefense.targetId);
      var coreGeometry = geometryById.get(stage.waveDefense.targetId);
      if (!((coreGeometry && coreGeometry.collidable) || coreActor)) {
        throw new TypeError('stage.waveDefense.targetId must reference collidable geometry or an actor');
      }
      if (!(stage.objectives || []).some(function (objective) {
        return objective.type === 'defend' && objective.targetId === stage.waveDefense.targetId;
      })) {
        throw new TypeError('stage.waveDefense.targetId must match a defend objective');
      }
      stage.waveDefense.sectors.forEach(function (sector) {
        var sectorActor = actorsById.get(sector.targetId);
        var sectorGeometry = geometryById.get(sector.targetId);
        if (!((sectorGeometry && sectorGeometry.collidable) || sectorActor)) {
          throw new TypeError('wave defense sector targetId must reference collidable geometry or an actor: ' + sector.targetId);
        }
      });
    }
    (stage.actors || []).forEach(function (actor) {
      if (actor.kind === 'checkpoint' && actor.activated === true && !actor.id) {
        throw new TypeError('activated checkpoint requires an id');
      }
    });
    return true;
  }

  function validatePlayableStage(stage) {
    validateStage(stage);
    if (stage.geometry.length === 0) {
      throw new TypeError('playable campaign stage must contain calibrated 3D geometry');
    }
    if (!stage.geometry.some(function (item) {
      return item.collidable === true && item.kind !== 'decoration';
    })) {
      throw new TypeError('playable campaign stage must contain at least one solid collidable structure');
    }
    var pickupCount = stage.actors.filter(function (actor) { return actor.kind === 'pickup'; }).length;
    if (pickupCount !== 1) {
      throw new TypeError('playable campaign stage must contain exactly one campaign pickup');
    }
    return true;
  }

  function createStage(input) {
    var stage = JSON.parse(JSON.stringify(input));
    validateStage(stage);
    return Object.freeze(stage);
  }

  root.MWCampaignSceneSchema = Object.freeze({
    version: VERSION,
    mode: PLANE,
    geometryKinds: Object.freeze(GEOMETRY_KINDS.slice()),
    actorKinds: Object.freeze(ACTOR_KINDS.slice()),
    validateStage: validateStage,
    validatePlayableStage: validatePlayableStage,
    createStage: createStage
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
