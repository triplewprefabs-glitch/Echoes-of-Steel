(function (root) {
  'use strict';

  var PROTOCOL = 'mw-campaign-sync';
  var VERSION = 1;

  function validId(value) {
    return typeof value === 'string' && value.trim().length > 0;
  }

  function finiteVector(value) {
    return !!value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
  }

  function copyVector(value) {
    return { x: value.x, y: value.y, z: value.z };
  }

  function normalizePlayer(value, expectedId) {
    if (!value || !validId(value.playerId) || value.playerId !== expectedId || !finiteVector(value.position)) return null;
    return {
      playerId: value.playerId,
      position: copyVector(value.position),
      velocityY: Number.isFinite(value.velocityY) ? value.velocityY : 0,
      facing: value.facing === -1 ? -1 : 1,
      hp: Number.isFinite(value.hp) ? Math.max(0, value.hp) : null,
      maxHp: Number.isFinite(value.maxHp) ? Math.max(0, value.maxHp) : null,
      mode: value.mode === 'pilot' ? 'pilot' : 'mech',
      mechDefinitionId: validId(value.mechDefinitionId) ? value.mechDefinitionId : null,
      loadout: value.loadout && typeof value.loadout === 'object' ? JSON.parse(JSON.stringify(value.loadout)) : null,
      defeated: value.defeated === true
    };
  }

  function normalizeEnemy(value) {
    if (!value || !validId(value.actorId) || !finiteVector(value.position)) return null;
    var normalized = {
      actorId: value.actorId,
      enemyDefinitionId: validId(value.enemyDefinitionId) ? value.enemyDefinitionId : null,
      spawnPosition: finiteVector(value.spawnPosition) ? copyVector(value.spawnPosition) : copyVector(value.position),
      position: copyVector(value.position),
      hp: Number.isFinite(value.hp) ? Math.max(0, value.hp) : null,
      maxHp: Number.isFinite(value.maxHp) ? Math.max(0, value.maxHp) : null,
      facing: value.facing === -1 ? -1 : 1,
      destroyed: value.destroyed === true,
      parts: value.parts && typeof value.parts === 'object' ? Object.keys(value.parts).reduce(function (result, id) {
        var part = value.parts[id];
        if (part && typeof part === 'object') result[id] = {
          hp: Number.isFinite(part.hp) ? Math.max(0, part.hp) : null,
          maxHp: Number.isFinite(part.maxHp) ? Math.max(0, part.maxHp) : null,
          destroyed: part.destroyed === true
        };
        return result;
      }, {}) : {}
    };
    if (value.boss != null) {
      var boss = value.boss;
      var validBossType = boss && ['metal_worm', 'flyer_mech'].indexOf(boss.type) >= 0;
      var validPhase = boss && ['subterranean', 'lava-emergence', 'surface-attack', 'sweep', 'dive', 'volley'].indexOf(boss.phase) >= 0;
      if (!validBossType || !validPhase ||
          !Number.isInteger(boss.phaseIndex) || boss.phaseIndex < 0 ||
          !Number.isInteger(boss.attackIndex) || boss.attackIndex < 0) return null;
      var lastAttack = null;
      if (boss.lastAttack != null) {
        var attack = boss.lastAttack;
        if (!attack || !Number.isInteger(attack.attackIndex) || attack.attackIndex < 1 ||
            !validId(attack.targetId) || !Number.isFinite(attack.damage) || attack.damage <= 0 ||
            ['subterranean', 'lava-emergence', 'surface-attack', 'sweep', 'dive', 'volley'].indexOf(attack.phaseType) < 0 ||
            (attack.attackType != null && ['underground-strike', 'surface-strike'].indexOf(attack.attackType) < 0)) return null;
        lastAttack = {
          attackIndex: attack.attackIndex, targetId: attack.targetId,
          damage: attack.damage, phaseType: attack.phaseType,
          attackType: attack.attackType || null
        };
      }
      normalized.boss = {
        type: boss.type, phase: boss.phase, phaseIndex: boss.phaseIndex,
        attackIndex: boss.attackIndex, lastAttack: lastAttack
      };
    }
    return normalized;
  }

  function normalizeObjectiveSnapshot(value) {
    if (!value || typeof value.complete !== 'boolean' || !Array.isArray(value.objectives) ||
        value.objectives.length > 128) return null;
    var seen = Object.create(null);
    var objectives = [];
    for (var i = 0; i < value.objectives.length; i += 1) {
      var item = value.objectives[i];
      if (!item || !validId(item.id) || seen[item.id] ||
          ['rescue', 'destroy', 'eliminate', 'defend', 'survive'].indexOf(item.type) < 0 ||
          typeof item.description !== 'string' ||
          !(item.targetId == null || typeof item.targetId === 'string') ||
          !Number.isFinite(item.progress) || !Number.isFinite(item.target) ||
          item.target < 1 || item.progress < 0 || item.progress > item.target ||
          typeof item.complete !== 'boolean' || item.complete !== (item.progress >= item.target)) return null;
      seen[item.id] = true;
      objectives.push({
        id: item.id, type: item.type, description: item.description,
        targetId: item.targetId || null, progress: item.progress,
        target: item.target, complete: item.complete
      });
    }
    if (value.complete !== objectives.every(function (item) { return item.complete; })) return null;
    return { complete: value.complete, objectives: objectives };
  }

  function normalizeEncounterSnapshot(value) {
    if (!value || ['ready', 'active', 'intermission', 'victory'].indexOf(value.state) < 0 ||
        !Number.isInteger(value.wave) || value.wave < 0 || value.wave > 1024 ||
        !Number.isInteger(value.totalWaves) || value.totalWaves < 0 || value.totalWaves > 1024 ||
        value.wave > value.totalWaves || !Number.isInteger(value.alive) || value.alive < 0 ||
        !Number.isInteger(value.remainingSpawns) || value.remainingSpawns < 0 ||
        !Number.isInteger(value.spawned) || value.spawned < 0 ||
        !Number.isInteger(value.defeated) || value.defeated < 0 || value.defeated > value.spawned ||
        !Number.isFinite(value.enemyCountMultiplier) || value.enemyCountMultiplier < 1 ||
        !Number.isInteger(value.reinforcementWaves) || value.reinforcementWaves < 0 || value.reinforcementWaves > 7) return null;
    return {
      state: value.state, wave: value.wave, totalWaves: value.totalWaves,
      alive: value.alive, remainingSpawns: value.remainingSpawns,
      spawned: value.spawned, defeated: value.defeated,
      enemyCountMultiplier: value.enemyCountMultiplier,
      reinforcementWaves: value.reinforcementWaves
    };
  }

  function normalizeDefenseSnapshot(value) {
    if (!value || !value.waveDefense || !value.shipDamage ||
        !['ready', 'active', 'intermission', 'victory', 'defeat'].includes(value.waveDefense.state) ||
        !Number.isInteger(value.waveDefense.wave) || value.waveDefense.wave < 0 || value.waveDefense.wave > 1024 ||
        !Number.isInteger(value.waveDefense.totalWaves) || value.waveDefense.totalWaves < 1 || value.waveDefense.totalWaves > 1024 ||
        value.waveDefense.wave > value.waveDefense.totalWaves ||
        !Number.isInteger(value.waveDefense.alive) || value.waveDefense.alive < 0 || value.waveDefense.alive > 10000 ||
        !Number.isInteger(value.waveDefense.remainingSpawns) || value.waveDefense.remainingSpawns < 0 || value.waveDefense.remainingSpawns > 10000 ||
        !Number.isInteger(value.waveDefense.defeated) || value.waveDefense.defeated < 0 || value.waveDefense.defeated > 1000000 ||
        !Number.isFinite(value.waveDefense.baseHealth) || value.waveDefense.baseHealth < 0 ||
        !Number.isFinite(value.waveDefense.maxBaseHealth) || value.waveDefense.maxBaseHealth <= 0 ||
        value.waveDefense.baseHealth > value.waveDefense.maxBaseHealth ||
        !Number.isFinite(value.waveDefense.intermissionRemaining) || value.waveDefense.intermissionRemaining < 0 || value.waveDefense.intermissionRemaining > 3600 ||
        !['intact', 'damaged', 'critical', 'severe', 'destroyed'].includes(value.shipDamage.id) ||
        !Number.isFinite(value.shipDamage.ratio) || value.shipDamage.ratio < 0 || value.shipDamage.ratio > 1 ||
        !Number.isFinite(value.shipDamage.health) || value.shipDamage.health < 0 ||
        !Number.isFinite(value.shipDamage.maxHealth) || value.shipDamage.maxHealth <= 0 ||
        value.shipDamage.health > value.shipDamage.maxHealth ||
        !Array.isArray(value.shipDamage.effects) || value.shipDamage.effects.length > 8 ||
        value.shipDamage.effects.some(function (effect) { return ['impact-marks', 'darkened-hull', 'smoke', 'fire', 'wreckage'].indexOf(effect) < 0; }) ||
        !(value.outcome == null || value.outcome === 'victory' || value.outcome === 'defeat')) return null;
    var sectorSnapshots = value.shipDamage.sectors == null ? [] : value.shipDamage.sectors;
    if (!Array.isArray(sectorSnapshots) || sectorSnapshots.length > 64) return null;
    var sectorIds = new Set();
    for (var sectorIndex = 0; sectorIndex < sectorSnapshots.length; sectorIndex += 1) {
      var sector = sectorSnapshots[sectorIndex];
      if (!sector || !validId(sector.id) || sectorIds.has(sector.id) ||
          !Number.isFinite(sector.health) || sector.health < 0 ||
          !Number.isFinite(sector.maxHealth) || sector.maxHealth <= 0 ||
          sector.health > sector.maxHealth ||
          !Number.isFinite(sector.ratio) || sector.ratio < 0 || sector.ratio > 1 ||
          Math.abs(sector.health / sector.maxHealth - sector.ratio) > 0.0001 ||
          !['intact', 'damaged', 'critical', 'severe', 'destroyed'].includes(sector.stage) ||
          sector.stage !== (sector.ratio <= 0 ? 'destroyed' : sector.ratio <= 0.25 ? 'severe' :
            sector.ratio <= 0.5 ? 'critical' : sector.ratio <= 0.75 ? 'damaged' : 'intact') ||
          (sector.consequences != null && (!Array.isArray(sector.consequences) || sector.consequences.length > 4 ||
            sector.consequences.some(function (effect) {
              return ['disable-command', 'disable-support', 'reduce-mobility', 'critical-core'].indexOf(effect) < 0;
            }) || new Set(sector.consequences).size !== sector.consequences.length))) return null;
      sectorIds.add(sector.id);
    }
    if (value.waveDefense.wave > value.waveDefense.totalWaves ||
        (value.waveDefense.state === 'defeat' && value.waveDefense.baseHealth !== 0) ||
        Math.abs(value.shipDamage.health / value.shipDamage.maxHealth - value.shipDamage.ratio) > 0.0001 ||
        Math.abs(value.shipDamage.health - value.waveDefense.baseHealth) > 0.0001 ||
        Math.abs(value.shipDamage.maxHealth - value.waveDefense.maxBaseHealth) > 0.0001) return null;
    if ((value.outcome === 'victory' && value.waveDefense.state !== 'victory') ||
        (value.outcome === 'defeat' && value.waveDefense.state !== 'defeat') ||
        (value.waveDefense.state === 'victory' && value.outcome !== 'victory') ||
        (value.waveDefense.state === 'defeat' && value.outcome !== 'defeat')) return null;
    return {
      waveDefense: {
        state: value.waveDefense.state, wave: value.waveDefense.wave,
        totalWaves: value.waveDefense.totalWaves, alive: value.waveDefense.alive,
        remainingSpawns: value.waveDefense.remainingSpawns, defeated: value.waveDefense.defeated,
        baseHealth: value.waveDefense.baseHealth, maxBaseHealth: value.waveDefense.maxBaseHealth,
        intermissionRemaining: value.waveDefense.intermissionRemaining
      },
      shipDamage: {
        id: value.shipDamage.id, ratio: value.shipDamage.ratio,
        health: value.shipDamage.health, maxHealth: value.shipDamage.maxHealth,
        sectors: sectorSnapshots.map(function (sector) { return {
          id: sector.id, health: sector.health, maxHealth: sector.maxHealth,
          ratio: sector.ratio, stage: sector.stage,
          consequences: Array.isArray(sector.consequences) ? sector.consequences.slice() : [],
          effects: Array.isArray(sector.effects) ? sector.effects.filter(function (effect) {
            return ['impact-marks', 'darkened-hull', 'smoke', 'fire', 'wreckage'].includes(effect);
          }) : []
        }; }),
        effects: value.shipDamage.effects.filter(function (effect) {
          return ['impact-marks', 'darkened-hull', 'smoke', 'fire', 'wreckage'].includes(effect);
        })
      },
      outcome: value.outcome || null
    };
  }

  function interpolateVector(from, to, alpha) {
    return {
      x: from.x + (to.x - from.x) * alpha,
      y: from.y + (to.y - from.y) * alpha,
      z: from.z + (to.z - from.z) * alpha
    };
  }

  function create(options) {
    options = options || {};
    var role = options.role;
    if (role !== 'host' && role !== 'client') throw new TypeError('Campaign network role must be host or client');
    if (!validId(options.sessionId)) throw new TypeError('Campaign network sessionId is required');
    if (!validId(options.localPlayerId)) throw new TypeError('Campaign network localPlayerId is required');
    if (!Array.isArray(options.playerIds) || options.playerIds.length < 1 || options.playerIds.length > 8) {
      throw new RangeError('Campaign network roster must contain 1 to 8 players');
    }
    var playerIds = options.playerIds.map(function (id) {
      if (!validId(id)) throw new TypeError('Campaign network player IDs must be non-empty');
      return id.trim();
    });
    if (playerIds.indexOf(options.localPlayerId) < 0 || new Set(playerIds).size !== playerIds.length) {
      throw new Error('Campaign network local player must belong to a unique active roster');
    }
    var hostPlayerId = options.hostPlayerId || playerIds[0];
    if (playerIds.indexOf(hostPlayerId) < 0) throw new Error('Campaign network host must belong to the active roster');
    var transport = options.transport;
    if (!transport || typeof transport.subscribe !== 'function' || typeof transport.send !== 'function') {
      throw new TypeError('Campaign transport must provide subscribe(handler) and send(message)');
    }
    if (role === 'host' && typeof transport.broadcast !== 'function') {
      throw new TypeError('Host campaign transport must provide broadcast(message)');
    }
    if (typeof options.getLocalSnapshot !== 'function') throw new TypeError('Campaign local snapshot provider is required');

    var tickInterval = Number.isFinite(options.tickInterval) && options.tickInterval > 0 ? options.tickInterval : 1 / 20;
    var interpolationRate = Number.isFinite(options.interpolationRate) && options.interpolationRate > 0 ? options.interpolationRate : 12;
    var playerTimeout = Number.isFinite(options.playerTimeout) && options.playerTimeout > tickInterval
      ? options.playerTimeout : 8;
    var elapsed = 0;
    var sessionTime = 0;
    var lastSeenAt = Object.create(null);
    var sequence = 0;
    var disposed = false;
    var incomingSequences = Object.create(null);
    var departedPlayers = Object.create(null);
    var remotePlayers = Object.create(null);
    var remoteEnemies = Object.create(null);
    var pickupClaims = Object.create(null);
    var pendingPickupClaims = Object.create(null);
    var unsubscribe = null;
    var onRemotePlayerState = options.onRemotePlayerState;
    var onRemotePlayerDespawn = options.onRemotePlayerDespawn;
    var onEnemyState = options.onEnemyState;
    var onEnemySpawn = options.onEnemySpawn;
    var onEnemyDespawn = options.onEnemyDespawn;
    var onObjectiveState = options.onObjectiveState;
    var onEncounterState = options.onEncounterState;
    var onDefenseState = options.onDefenseState;

    function nextSequence(senderId) {
      incomingSequences[senderId] = (incomingSequences[senderId] || 0) + 1;
      return incomingSequences[senderId];
    }

    function makeEnvelope(type, payload) {
      sequence += 1;
      return {
        protocol: PROTOCOL,
        version: VERSION,
        type: type,
        sessionId: options.sessionId,
        senderId: options.localPlayerId,
        sequence: sequence,
        payload: payload
      };
    }

    function acceptPlayerState(value, expectedId) {
      var player = normalizePlayer(value, expectedId);
      if (!player) return false;
      var current = remotePlayers[expectedId];
      remotePlayers[expectedId] = {
        current: current ? current.current : player,
        target: player
      };
      if (role === 'host') lastSeenAt[expectedId] = sessionTime;
      return true;
    }

    function handleMessage(message) {
      if (disposed || !message || message.protocol !== PROTOCOL || message.version !== VERSION ||
          message.sessionId !== options.sessionId || !validId(message.senderId) ||
          !Number.isInteger(message.sequence) || message.sequence < 1 || !message.payload) return false;
      if (playerIds.indexOf(message.senderId) < 0 || message.senderId === options.localPlayerId) return false;
      if (message.sequence <= (incomingSequences[message.senderId] || 0)) return false;

      if (message.type === 'player-state' && role === 'host') {
        if (message.senderId === hostPlayerId || departedPlayers[message.senderId]) return false;
        var player = normalizePlayer(message.payload.player, message.senderId);
        if (!player) return false;
        incomingSequences[message.senderId] = message.sequence;
        acceptPlayerState(player, message.senderId);
        return true;
      }

      if (message.type === 'combat-intent' && role === 'host') {
        var intent = message.payload;
        if (!intent || !validId(intent.actorId) ||
            (intent.targetType !== 'enemy' && intent.targetType !== 'enemy-part') ||
            !Number.isFinite(intent.damage) || intent.damage <= 0 || intent.damage > 10000 ||
            (intent.targetType === 'enemy-part' && !validId(intent.partId))) return false;
        var hitPosition = finiteVector(intent.hitPosition) ? copyVector(intent.hitPosition) : null;
        var authorizedIntent = {
          playerId: message.senderId,
          targetType: intent.targetType,
          actorId: intent.actorId,
          partId: intent.targetType === 'enemy-part' ? intent.partId : null,
          damage: intent.damage,
          hitPosition: hitPosition
        };
        var authorized = false;
        try { authorized = typeof options.authorizeCombatIntent === 'function' &&
          options.authorizeCombatIntent(authorizedIntent) === true; } catch (_) { authorized = false; }
        if (!authorized) return false;
        incomingSequences[message.senderId] = message.sequence;
        if (typeof options.onCombatIntent === 'function') {
          try { options.onCombatIntent(authorizedIntent); }
          catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
        }
        return true;
      }

      if (message.type === 'pickup-claim' && role === 'host') {
        if (departedPlayers[message.senderId]) return false;
        var incomingClaim = message.payload;
        if (!incomingClaim || !validId(incomingClaim.requestId) ||
            !validId(incomingClaim.stageId) || !validId(incomingClaim.pickupId) ||
            !validId(incomingClaim.rewardId)) return false;
        incomingSequences[message.senderId] = message.sequence;
        var incomingKey = JSON.stringify([incomingClaim.stageId, incomingClaim.pickupId]);
        var priorClaim = pickupClaims[incomingKey] || null;
        var acceptedClaim = false;
        if (priorClaim) {
          acceptedClaim = priorClaim.playerId === message.senderId &&
            priorClaim.rewardId === incomingClaim.rewardId;
        } else {
          var proposedClaim = {
            stageId: incomingClaim.stageId, pickupId: incomingClaim.pickupId,
            playerId: message.senderId, rewardId: incomingClaim.rewardId
          };
          try {
            acceptedClaim = typeof options.authorizePickupClaim === 'function' &&
              options.authorizePickupClaim(proposedClaim) === true;
          } catch (_) { acceptedClaim = false; }
          if (acceptedClaim) {
            priorClaim = Object.freeze(proposedClaim);
            pickupClaims[incomingKey] = priorClaim;
            if (typeof options.onPickupClaim === 'function') {
              try { options.onPickupClaim(priorClaim); }
              catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
            }
          }
        }
        transport.broadcast(makeEnvelope('pickup-result', {
          requestId: incomingClaim.requestId, accepted: acceptedClaim,
          claim: acceptedClaim ? priorClaim : null
        }));
        return true;
      }

      if (message.type === 'pickup-result' && role === 'client' && message.senderId === hostPlayerId) {
        var pickupResult = message.payload;
        if (!pickupResult || !validId(pickupResult.requestId) ||
            typeof pickupResult.accepted !== 'boolean') return false;
        incomingSequences[message.senderId] = message.sequence;
        if (pickupResult.accepted && pickupResult.claim &&
            typeof options.onPickupClaim === 'function') {
          try { options.onPickupClaim(pickupResult.claim); }
          catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
        }
        var pendingClaim = pendingPickupClaims[pickupResult.requestId];
        if (pendingClaim) {
          delete pendingPickupClaims[pickupResult.requestId];
          pendingClaim.resolve(pickupResult.accepted ? pickupResult.claim : false);
        }
        return true;
      }

      if (message.type === 'world-state' && role === 'client' && message.senderId === hostPlayerId) {
        if (!Array.isArray(message.payload.players) || !Array.isArray(message.payload.enemies)) return false;
        var objectiveState = message.payload.objectives == null ? null : normalizeObjectiveSnapshot(message.payload.objectives);
        var encounterState = message.payload.encounter == null ? null : normalizeEncounterSnapshot(message.payload.encounter);
        var defenseState = message.payload.defense == null ? null : normalizeDefenseSnapshot(message.payload.defense);
        if (message.payload.objectives != null && !objectiveState) return false;
        if (message.payload.encounter != null && !encounterState) return false;
        if (message.payload.defense != null && !defenseState) return false;
        var nextPlayers = [];
        var nextEnemies = [];
        for (var i = 0; i < message.payload.players.length; i += 1) {
          var playerId = message.payload.players[i] && message.payload.players[i].playerId;
          if (!validId(playerId) || playerIds.indexOf(playerId) < 0) return false;
          if (playerId === options.localPlayerId) continue;
          var normalizedPlayer = normalizePlayer(message.payload.players[i], playerId);
          if (!normalizedPlayer) return false;
          nextPlayers.push(normalizedPlayer);
        }
        for (var j = 0; j < message.payload.enemies.length; j += 1) {
          var enemy = normalizeEnemy(message.payload.enemies[j]);
          if (!enemy) return false;
          nextEnemies.push(enemy);
        }
        incomingSequences[message.senderId] = message.sequence;
        if (defenseState && typeof onDefenseState === 'function') {
          try { onDefenseState(defenseState); }
          catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
        }
        if (encounterState && typeof onEncounterState === 'function') {
          try { onEncounterState(encounterState); }
          catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
        }
        if (objectiveState && typeof onObjectiveState === 'function') {
          try { onObjectiveState(objectiveState); }
          catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
        }
        var seenPlayerIds = Object.create(null);
        nextPlayers.forEach(function (state) {
          seenPlayerIds[state.playerId] = true;
          acceptPlayerState(state, state.playerId);
        });
        Object.keys(remotePlayers).forEach(function (remoteId) {
          if (seenPlayerIds[remoteId]) return;
          if (typeof onRemotePlayerDespawn === 'function') {
            try { onRemotePlayerDespawn(remoteId); }
            catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
          }
          delete remotePlayers[remoteId];
        });
        var seenEnemyIds = Object.create(null);
        nextEnemies.forEach(function (state) {
          seenEnemyIds[state.actorId] = true;
          var current = remoteEnemies[state.actorId];
          if (!current && typeof onEnemySpawn === 'function') {
            try { onEnemySpawn(state); }
            catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
          }
          remoteEnemies[state.actorId] = {
            current: current ? current.current : state,
            target: state
          };
        });
        Object.keys(remoteEnemies).forEach(function (actorId) {
          if (seenEnemyIds[actorId]) return;
          if (typeof onEnemyDespawn === 'function') {
            try { onEnemyDespawn(actorId); }
            catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
          }
          delete remoteEnemies[actorId];
        });
        return true;
      }
      return false;
    }

    unsubscribe = transport.subscribe(handleMessage);
    if (typeof unsubscribe !== 'function') unsubscribe = function () {};

    function update(dt) {
      if (disposed || !Number.isFinite(dt) || dt < 0) return false;
      elapsed += dt;
      sessionTime += dt;
      if (role === 'host') {
        Object.keys(lastSeenAt).forEach(function (id) {
          if (departedPlayers[id] || sessionTime - lastSeenAt[id] < playerTimeout) return;
          delete remotePlayers[id];
          delete lastSeenAt[id];
          delete incomingSequences[id];
          departedPlayers[id] = true;
          if (typeof onRemotePlayerDespawn === 'function') {
            try { onRemotePlayerDespawn(id); }
            catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
          }
          if (typeof options.onPlayerTimeout === 'function') {
            try { options.onPlayerTimeout(id); }
            catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
          }
        });
      }
      Object.keys(remotePlayers).forEach(function (id) {
        var entry = remotePlayers[id];
        entry.current = Object.assign({}, entry.target, {
          position: interpolateVector(entry.current.position, entry.target.position, Math.min(1, dt * interpolationRate))
        });
        if (typeof onRemotePlayerState === 'function') onRemotePlayerState(entry.current);
      });
      Object.keys(remoteEnemies).forEach(function (id) {
        var entry = remoteEnemies[id];
        entry.current = Object.assign({}, entry.target, {
          position: interpolateVector(entry.current.position, entry.target.position, Math.min(1, dt * interpolationRate))
        });
        if (typeof onEnemyState === 'function') onEnemyState(entry.current);
      });
      if (elapsed < tickInterval) return true;
      elapsed = 0;
      var local = options.getLocalSnapshot();
      if (!local || !local.player) return false;
      var localPlayer = normalizePlayer(local.player, options.localPlayerId);
      if (!localPlayer) return false;
      try {
        if (role === 'client') {
          transport.send(makeEnvelope('player-state', { player: localPlayer }));
        } else {
          var players = [localPlayer];
          Object.keys(remotePlayers).forEach(function (id) { players.push(remotePlayers[id].target); });
          transport.broadcast(makeEnvelope('world-state', {
            players: players,
            enemies: Array.isArray(local.enemies) ? local.enemies.map(normalizeEnemy).filter(Boolean) : [],
            objectives: local.objectives == null ? null : normalizeObjectiveSnapshot(local.objectives),
            encounter: local.encounter == null ? null : normalizeEncounterSnapshot(local.encounter),
            defense: local.defense == null ? null : normalizeDefenseSnapshot(local.defense)
          }));
        }
      } catch (error) {
        if (typeof options.onTransportError === 'function') options.onTransportError(error);
        return false;
      }
      return true;
    }

    function sendCombatIntent(intent) {
      if (disposed || role !== 'client' || !intent || !validId(intent.actorId) ||
          (intent.targetType !== 'enemy' && intent.targetType !== 'enemy-part') ||
          !Number.isFinite(intent.damage) || intent.damage <= 0 || intent.damage > 10000 ||
          (intent.targetType === 'enemy-part' && !validId(intent.partId))) return false;
      var hitPosition = finiteVector(intent.hitPosition) ? copyVector(intent.hitPosition) : null;
      transport.send(makeEnvelope('combat-intent', {
        targetType: intent.targetType,
        actorId: intent.actorId,
        partId: intent.targetType === 'enemy-part' ? intent.partId : null,
        damage: intent.damage,
        hitPosition: hitPosition
      }));
      return true;
    }

    function claimPickup(request) {
      if (disposed || role !== 'host' || !request || !validId(request.stageId) ||
          !validId(request.pickupId) || !validId(request.rewardId) ||
          request.playerId !== options.localPlayerId) return false;
      var key = JSON.stringify([request.stageId, request.pickupId]);
      var existing = pickupClaims[key];
      if (existing) return existing.playerId === request.playerId && existing.rewardId === request.rewardId;
      var proposed = {
        stageId: request.stageId, pickupId: request.pickupId,
        playerId: options.localPlayerId, rewardId: request.rewardId
      };
      var authorized = false;
      try { authorized = typeof options.authorizePickupClaim === 'function' &&
        options.authorizePickupClaim(proposed) === true; } catch (_) { authorized = false; }
      if (!authorized) return false;
      var claim = Object.freeze(proposed);
      pickupClaims[key] = claim;
      if (typeof options.onPickupClaim === 'function') options.onPickupClaim(claim);
      transport.broadcast(makeEnvelope('pickup-result', {
        requestId: 'host:' + sequence, accepted: true, claim: claim
      }));
      return true;
    }

    function removePlayer(playerId) {
      if (disposed || role !== 'host' || !validId(playerId) ||
          playerId === options.localPlayerId || playerIds.indexOf(playerId) < 0 ||
          !remotePlayers[playerId]) return false;
      delete remotePlayers[playerId];
      delete incomingSequences[playerId];
      delete lastSeenAt[playerId];
      departedPlayers[playerId] = true;
      if (typeof onRemotePlayerDespawn === 'function') {
        try { onRemotePlayerDespawn(playerId); }
        catch (error) { if (typeof options.onTransportError === 'function') options.onTransportError(error); }
      }
      return true;
    }

    function sendPickupClaim(request) {
      if (disposed || role !== 'client' || !request || !validId(request.stageId) ||
          !validId(request.pickupId) || !validId(request.rewardId)) return Promise.resolve(false);
      var requestId = options.localPlayerId + ':' + (sequence + 1);
      var envelope = makeEnvelope('pickup-claim', {
        requestId: requestId, stageId: request.stageId,
        pickupId: request.pickupId, rewardId: request.rewardId
      });
      return new Promise(function (resolve) {
        pendingPickupClaims[requestId] = { resolve: resolve };
        try { transport.send(envelope); }
        catch (error) {
          delete pendingPickupClaims[requestId];
          if (typeof options.onTransportError === 'function') options.onTransportError(error);
          resolve(false);
        }
      });
    }

    function getSnapshot() {
      return Object.freeze({
        role: role,
        sessionId: options.sessionId,
        localPlayerId: options.localPlayerId,
        hostPlayerId: hostPlayerId,
        playerCount: playerIds.length,
        sequence: sequence,
        remotePlayerIds: Object.freeze(Object.keys(remotePlayers)),
        remoteEnemyIds: Object.freeze(Object.keys(remoteEnemies)),
        disposed: disposed
      });
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof unsubscribe === 'function') unsubscribe();
      Object.keys(remotePlayers).forEach(function (id) { delete remotePlayers[id]; });
      Object.keys(remoteEnemies).forEach(function (id) { delete remoteEnemies[id]; });
      Object.keys(pendingPickupClaims).forEach(function (id) {
        pendingPickupClaims[id].resolve(false);
        delete pendingPickupClaims[id];
      });
    }

    return Object.freeze({
      update: update,
      handleMessage: handleMessage,
      sendCombatIntent: sendCombatIntent,
      claimPickup: claimPickup,
      removePlayer: removePlayer,
      sendPickupClaim: sendPickupClaim,
      getSnapshot: getSnapshot,
      dispose: dispose
    });
  }

  root.MWCampaignNetworkSync = Object.freeze({
    create: create,
    protocol: PROTOCOL,
    version: VERSION
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
