(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var B = options.BABYLON || root.BABYLON;
    var scene = options.scene;
    var stage = options.stage;
    if (!B || !scene) throw new TypeError('Babylon engine and campaign scene are required');
    if (!stage || !root.MWCampaignSceneSchema || !root.MWCampaignRuntime) {
      throw new TypeError('Campaign stage schema and runtime are required');
    }
    if (!root.MWCampaignVisualAdapter || !root.MWCampaignGameplay || !root.MWCampaignMechState) {
      throw new TypeError('Campaign actor, state and gameplay modules are required');
    }
    if (!options.originalMech || !options.originalMech.mechDefinitionId || !options.originalMech.loadout) {
      throw new TypeError('Original campaign mech definition is required');
    }
    if (typeof options.resolveMechStats !== 'function') {
      throw new TypeError('resolveMechStats adapter is required');
    }

    var storage = options.storage || null;
    if (!storage) {
      try { storage = root.localStorage || null; } catch (_) { storage = null; }
    }
    function countConfiguredEnemies() {
      var total = (Array.isArray(stage.actors) ? stage.actors : []).filter(function (actor) { return actor.kind === 'enemy'; }).length;
      var encounters = stage.encounters;
      if (encounters && Array.isArray(encounters.waves)) {
        encounters.waves.forEach(function (wave) {
          (wave.units || []).forEach(function (unit) {
            if (unit.scaleWithCoop !== false) total += Number(unit.count) || 0;
          });
        });
      }
      var defense = options.waveDefense || stage.waveDefense;
      if (defense && Array.isArray(defense.waves)) {
        defense.waves.forEach(function (wave) {
          if (Array.isArray(wave.units)) {
            wave.units.forEach(function (unit) { total += Number(unit.count) || 0; });
          } else total += Number(wave.count) || 0;
        });
      }
      return total;
    }
    var cooperative = root.MWCampaignCoop ? root.MWCampaignCoop.create({
      playerIds: options.cooperativePlayerIds || ['local-player']
    }) : null;
    var cooperativeScaling = cooperative ? cooperative.getScaling({
      baseEnemyCount: countConfiguredEnemies()
    }) : null;
    var mechState = options.mechState || root.MWCampaignMechState.create({
      storage: storage,
      originalMech: options.originalMech
    });
    var actorFactory = null;
    var runtime = null;
    var gameplay = null;
    var waveDefense = null;
    var encounterDirector = null;
    var networkSync = null;
    var spawnedEncounterEnemyIds = [];
    var spawnedEncounterActorHandles = Object.create(null);
    var spawnedNetworkEnemyActorHandles = Object.create(null);
    var encounterActorSequence = 0;
    var shipDamageAdapter = null;
    var shipDamageVisuals = null;
    var missionResultScreen = null;
    var spawnedWaveEnemyIds = [];
    var waveEnemySectorById = Object.create(null);
    var activeDefenseConsequences = Object.create(null);
    var loadedStage = null;
    var disposed = false;
    var exitReached = false;
    var stageCompleted = false;
    var defenseOutcome = null;
    var missionResultView = null;
    var objectives = root.MWCampaignObjectives ? root.MWCampaignObjectives.create(stage.objectives || [], {
      survivalDurationMultiplier: cooperativeScaling ? cooperativeScaling.phaseLengthMultiplier : 1
    }) : null;
    var defenseConfig = options.waveDefense || stage.waveDefense || null;
    var checkpointStorageKey = 'metal-warriors.campaign.checkpoint.' + stage.id;
    var checkpoint = null;
    var bossEncounterStarted = false;
    function tryStartBossEncounter() {
      if (!stage.bossEncounter || bossEncounterStarted || disposed || !encounterDirector ||
          (networkSync && options.network.role !== 'host')) return false;
      var snapshot = objectives && objectives.getSnapshot();
      var trigger = snapshot && snapshot.objectives.find(function (item) {
        return item.id === stage.bossEncounter.triggerObjectiveId;
      });
      if (!trigger || !trigger.complete) return false;
      var started = encounterDirector.start();
      if (started) {
        bossEncounterStarted = true;
        if (typeof options.onBossEncounterStarted === 'function') {
          options.onBossEncounterStarted({ stageId: stage.id, triggerObjectiveId: trigger.id });
        }
      }
      return started;
    }
    function spawnRuntimeEncounterEnemy(enemyDefinitionId, meta) {
      if (!actorFactory || typeof actorFactory.create !== 'function' || !gameplay ||
          typeof gameplay.createEnemyBehavior !== 'function') {
        throw new Error('Campaign runtime does not support dynamic encounter actors');
      }
      encounterActorSequence += 1;
      var actorId = stage.id + ':encounter:' + encounterActorSequence;
      var handle = actorFactory.create({
        id: actorId,
        kind: 'enemy',
        enemyDefinitionId: enemyDefinitionId,
        position: { x: meta.spawnPosition.x, y: meta.spawnPosition.y, z: meta.spawnPosition.z }
      }, {
        scene: scene,
        parent: loadedStage.root,
        stageId: loadedStage.stageId,
        stageNumber: stage.referenceImage,
        stage: stage,
        generation: loadedStage.generation
      });
      try {
        var actor = handle && handle.instance;
        var behaviorConfig = actor && actor.campaignBehaviorConfig;
        if (!actor || !behaviorConfig) {
          throw new Error('Encounter enemy definition requires a registered AI behavior profile: ' + enemyDefinitionId);
        }
        gameplay.createEnemyBehavior(actorId, behaviorConfig, actor.campaignBehaviorCallbacks || {});
        if (typeof gameplay.refreshBossHealthBar === 'function') gameplay.refreshBossHealthBar(actorId);
        spawnedEncounterActorHandles[actorId] = handle;
        return actorId;
      } catch (error) {
        if (handle && typeof handle.dispose === 'function') handle.dispose();
        throw error;
      }
    }
    function despawnEncounterEnemyRuntime(actorId) {
      var handle = spawnedEncounterActorHandles[actorId];
      if (handle) {
        if (gameplay && typeof gameplay.removeEnemyActor === 'function') gameplay.removeEnemyActor(actorId);
        delete spawnedEncounterActorHandles[actorId];
        if (typeof handle.dispose === 'function') handle.dispose();
        return true;
      }
      if (typeof options.despawnEncounterEnemy === 'function') {
        options.despawnEncounterEnemy(actorId);
        return true;
      }
      return false;
    }
    function spawnRemoteNetworkEnemy(state) {
      if (!state || typeof state.actorId !== 'string' || !state.actorId.trim() ||
          typeof state.enemyDefinitionId !== 'string' || !state.enemyDefinitionId.trim() ||
          !state.spawnPosition || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(state.spawnPosition[key]); }) ||
          !actorFactory || typeof actorFactory.create !== 'function' || !loadedStage) return false;
      if (actorFactory.getActor(state.actorId)) return true;
      var handle = actorFactory.create({
        id: state.actorId,
        kind: 'enemy',
        enemyDefinitionId: state.enemyDefinitionId,
        position: {
          x: state.spawnPosition.x,
          y: state.spawnPosition.y,
          z: state.spawnPosition.z
        }
      }, {
        scene: scene,
        parent: loadedStage.root,
        stageId: loadedStage.stageId,
        stageNumber: stage.referenceImage,
        stage: stage,
        generation: loadedStage.generation
      });
      if (!handle || !handle.instance) {
        if (handle && typeof handle.dispose === 'function') handle.dispose();
        return false;
      }
      spawnedNetworkEnemyActorHandles[state.actorId] = handle;
      return true;
    }
    function despawnRemoteNetworkEnemy(actorId) {
      var handle = spawnedNetworkEnemyActorHandles[actorId];
      if (!handle) return false;
      if (gameplay && typeof gameplay.removeEnemyActor === 'function') gameplay.removeEnemyActor(actorId);
      delete spawnedNetworkEnemyActorHandles[actorId];
      if (typeof handle.dispose === 'function') handle.dispose();
      return true;
    }
    function forgetEncounterEnemy(actorId) {
      var index = spawnedEncounterEnemyIds.indexOf(actorId);
      if (index >= 0) spawnedEncounterEnemyIds.splice(index, 1);
    }
    function claimCampaignPickup(event) {
      if (!event || typeof event.rewardId !== 'string' || !event.rewardId.trim() ||
          typeof event.actorId !== 'string' || !event.actorId.trim()) return false;
      var defaultPlayerId = networkSync ? options.network.localPlayerId :
        (cooperative ? cooperative.getSnapshot().playerIds[0] : 'local-player');
      var playerId = typeof event.playerId === 'string' && event.playerId.trim() ?
        event.playerId.trim() : defaultPlayerId;
      var request = Object.freeze({
        stageId: stage.id, pickupId: event.actorId, playerId: playerId, rewardId: event.rewardId
      });
      function finalizeAuthorityClaim(result) {
        if (disposed || result === false || result == null) return false;
        var claim = result === true ? request :
          (result.claim && typeof result.claim === 'object' ? result.claim : result);
        if (!claim) return false;
        var claimantId = claim.playerId || claim.firstPlayerId;
        if (claim.stageId !== request.stageId || claim.pickupId !== request.pickupId ||
            claimantId !== request.playerId || claim.rewardId !== request.rewardId) return false;
        var accepted;
        try { accepted = cooperative ? cooperative.applyPickupClaim({
          stageId: claim.stageId, pickupId: claim.pickupId,
          playerId: claimantId, rewardId: claim.rewardId
        }) : { claimed: true }; }
        catch (_) { return false; }
        if (!accepted.claimed) return false;
        if (typeof options.onPickup === 'function') options.onPickup({
          stageId: stage.id, actorId: event.actorId, rewardId: event.rewardId,
          playerId: claimantId, shared: !!cooperative, authoritative: true
        });
        return true;
      }
      if (networkSync) {
        if (options.network.role === 'client') {
          if (playerId !== options.network.localPlayerId) return false;
          return networkSync.sendPickupClaim(request).then(function (claim) {
            if (disposed || !claim || claim.stageId !== request.stageId ||
                claim.pickupId !== request.pickupId || claim.playerId !== request.playerId ||
                claim.rewardId !== request.rewardId) return false;
            return true;
          });
        }
        var hostAccepted = networkSync.claimPickup(request);
        return hostAccepted === true;
      }
      if (typeof options.claimPickupAuthority === 'function') {
        var authorityResult;
        try { authorityResult = options.claimPickupAuthority(request); }
        catch (_) { return false; }
        if (authorityResult && typeof authorityResult.then === 'function') {
          return authorityResult.then(finalizeAuthorityClaim, function () { return false; });
        }
        return finalizeAuthorityClaim(authorityResult);
      }
      var localClaim;
      try { localClaim = cooperative ? cooperative.claimPickup(stage.id, event.actorId, playerId, event.rewardId) :
        { claimed: true, alreadyClaimed: false }; }
      catch (_) { return false; }
      if (!localClaim.claimed) return false;
      if (typeof options.onPickup === 'function') options.onPickup({
        stageId: stage.id, actorId: event.actorId, rewardId: event.rewardId,
        playerId: playerId, shared: !!cooperative, authoritative: false
      });
      return true;
    }
    if (storage && typeof storage.getItem === 'function') {
      try {
        var savedCheckpoint = JSON.parse(storage.getItem(checkpointStorageKey) || 'null');
        if (savedCheckpoint && savedCheckpoint.stageId === stage.id &&
            typeof savedCheckpoint.actorId === 'string' && savedCheckpoint.position &&
            ['x', 'y', 'z'].every(function (key) { return Number.isFinite(savedCheckpoint.position[key]); })) {
          checkpoint = savedCheckpoint;
          if (objectives && savedCheckpoint.objectives) objectives.restore(savedCheckpoint.objectives);
        }
      } catch (_) {}
    }

    try {
      actorFactory = root.MWCampaignVisualAdapter.create({
        mechState: mechState,
        spawnEnemy: options.spawnEnemy,
        spawnOther: options.spawnOther,
        resolveMechLoadout: options.resolveMechLoadout,
        transferControl: options.transferControl
      });
      runtime = root.MWCampaignRuntime.create({
        BABYLON: B,
        scene: scene,
        resolveMaterial: options.resolveMaterial,
        actorFactory: function (descriptor, context) {
          return actorFactory.create(descriptor, context);
        },
        onStructureDestroyed: function (event) {
          if (objectives && event && typeof event.id === 'string') {
            objectives.reportMatching('destroy', event.id);
            tryStartBossEncounter();
          }
          if (typeof options.onStructureDestroyed === 'function') options.onStructureDestroyed(event);
        },
        onStructureImpact: options.onStructureImpact,
        onImpact: options.onImpact,
        parent: options.parent
      });
      loadedStage = runtime.load(stage);
      gameplay = root.MWCampaignGameplay.create({
        BABYLON: B,
        scene: scene,
        camera: options.camera,
        actorFactory: actorFactory,
        mechState: mechState,
        originalMech: options.originalMech,
        spawn: loadedStage.spawn,
        stageId: loadedStage.stageId,
        stageNumber: stage.referenceImage,
        campaignRuntime: runtime,
        resolveMechStats: options.resolveMechStats,
        resolveWeaponProfile: options.resolveWeaponProfile,
        spawnMechVisual: options.spawnMechVisual,
        animateRig: options.animateRig,
        onProjectileHit: options.onProjectileHit,
        onActorDestroyed: function (event) {
          if (objectives && event) objectives.reportMatching('destroy', event.actorId);
          if (typeof options.onActorDestroyed === 'function') options.onActorDestroyed(event);
        },
        canDamageEnemy: function (record, enemy) {
          var definition = record && (record.enemyDefinition || (record.instance && record.instance.campaignEnemyDefinition)) || {};
          var visualConfig = definition.visualConfig || {};
          var isCampaignBoss = visualConfig.archetype === 'boss';
          if (!isCampaignBoss) return true;
          if (!bossEncounterStarted) return false;
          var bossRoot = enemy && enemy.root;
          var bossPhysicsRoot = enemy && enemy.physicsRoot;
          var bossMetadata = bossRoot && bossRoot.metadata || bossPhysicsRoot && bossPhysicsRoot.metadata || {};
          return bossMetadata.campaignBossVulnerable !== false;
        },
        onEnemyDamageRequest: function (intent) {
          return !!(networkSync && networkSync.sendCombatIntent(intent));
        },
        onEnemyDestroyed: function (event) {
          if (objectives && event) {
            objectives.reportMatching('eliminate', event.actorId);
            tryStartBossEncounter();
          }
          if (encounterDirector && event && encounterDirector.reportEnemyDefeated(event.actorId)) {
            forgetEncounterEnemy(event.actorId);
            despawnEncounterEnemyRuntime(event.actorId);
          }
          if (typeof options.onEnemyDestroyed === 'function') options.onEnemyDestroyed(event);
        },
        resolvePlayerId: options.resolvePlayerId,
        onPickup: claimCampaignPickup,
        onRescue: function (event) {
          if (objectives && event) objectives.reportMatching('rescue', event.actorId);
          if (typeof options.onRescue === 'function') options.onRescue(event);
        },
        onCheckpointActivated: function (event) {
          if (!event || !event.position || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(event.position[key]); })) return;
          checkpoint = {
            stageId: stage.id, actorId: event.actorId,
            position: { x: event.position.x, y: event.position.y, z: event.position.z },
            objectives: objectives ? objectives.getSnapshot() : null
          };
          if (storage && typeof storage.setItem === 'function') {
            try { storage.setItem(checkpointStorageKey, JSON.stringify(checkpoint)); } catch (_) {}
          }
          if (typeof options.onCheckpointActivated === 'function') options.onCheckpointActivated(checkpoint);
        },
        onPlayerDamaged: options.onPlayerDamaged,
        onPlayerDefeated: options.onPlayerDefeated,
        autoStart: options.autoStart
      });
      gameplay.setEnabled(options.enabled !== false);
      if (options.network) {
        var networkOptions = options.network;
        if (!root.MWCampaignNetworkSync || typeof root.MWCampaignNetworkSync.create !== 'function') {
          throw new Error('Campaign network synchronization module is not loaded');
        }
        if (!networkOptions || !networkOptions.transport || !networkOptions.localPlayerId ||
            !networkOptions.sessionId || !networkOptions.role) {
          throw new TypeError('Campaign network requires role, sessionId, localPlayerId and transport');
        }
        if (!cooperative || cooperative.getSnapshot().playerIds.indexOf(networkOptions.localPlayerId) < 0) {
          throw new Error('Network local player must belong to the cooperative campaign roster');
        }
        if (typeof gameplay.setEnemyAuthority === 'function') {
          gameplay.setEnemyAuthority(networkOptions.role === 'host');
        }
        networkSync = root.MWCampaignNetworkSync.create({
          role: networkOptions.role,
          sessionId: networkOptions.sessionId,
          localPlayerId: networkOptions.localPlayerId,
          hostPlayerId: networkOptions.hostPlayerId,
          playerIds: cooperative.getSnapshot().playerIds,
          transport: networkOptions.transport,
          tickInterval: networkOptions.tickInterval,
          interpolationRate: networkOptions.interpolationRate,
          getLocalSnapshot: function () {
            var snapshot = gameplay.getNetworkSnapshot(networkOptions.localPlayerId);
            snapshot.objectives = objectives ? objectives.getSnapshot() : { complete: true, objectives: [] };
            snapshot.encounter = encounterDirector ? encounterDirector.getSnapshot() : null;
            snapshot.defense = waveDefense && shipDamageAdapter ? {
              waveDefense: waveDefense.getSnapshot(),
              shipDamage: shipDamageAdapter.getSnapshot(),
              outcome: defenseOutcome
            } : null;
            return snapshot;
          },
          authorizeCombatIntent: options.authorizeCombatIntent || networkOptions.authorizeCombatIntent,
          authorizePickupClaim: function (claim) {
            if (claim.stageId !== stage.id ||
                cooperative.getSnapshot().playerIds.indexOf(claim.playerId) < 0) return false;
            if (typeof options.authorizePickupClaim === 'function' &&
                options.authorizePickupClaim(claim) !== true) return false;
            var pickupRecord = actorFactory && actorFactory.getActor(claim.pickupId);
            if (!pickupRecord || !pickupRecord.descriptor ||
                pickupRecord.descriptor.kind !== 'pickup' ||
                pickupRecord.descriptor.rewardId !== claim.rewardId) return false;
            return !cooperative.getPickupClaim(claim.stageId, claim.pickupId);
          },
          onPickupClaim: function (claim) {
            if (!claim || claim.stageId !== stage.id) return;
            var result;
            try { result = cooperative.applyPickupClaim(claim); } catch (_) { return; }
            var pickupRecord = actorFactory && actorFactory.getActor(claim.pickupId);
            if (pickupRecord && pickupRecord.instance) {
              pickupRecord.instance.collected = true;
              if (pickupRecord.descriptor) pickupRecord.descriptor.collected = true;
              [pickupRecord.instance.physicsRoot, pickupRecord.instance.campaignPhysicsRoot,
                pickupRecord.instance.root].forEach(function (node) {
                if (node && typeof node.setEnabled === 'function') node.setEnabled(false);
              });
            }
            if (!result.claimed || result.alreadyClaimed) return;
            if (typeof options.onPickup === 'function') options.onPickup({
              stageId: claim.stageId, actorId: claim.pickupId, rewardId: claim.rewardId,
              playerId: claim.playerId, shared: true, authoritative: true
            });
          },
          onTransportError: options.onNetworkError,
          onRemotePlayerState: function (state) {
            if (typeof gameplay.applyRemotePlayerState === 'function') gameplay.applyRemotePlayerState(state);
            if (typeof options.applyRemotePlayerState === 'function') options.applyRemotePlayerState(state);
            if (typeof options.onRemotePlayerState === 'function') options.onRemotePlayerState(state);
          },
          onRemotePlayerDespawn: function (playerId) {
            if (typeof gameplay.removeRemotePlayer === 'function') gameplay.removeRemotePlayer(playerId);
            if (typeof options.onRemotePlayerDespawn === 'function') options.onRemotePlayerDespawn(playerId);
          },
          onEnemySpawn: function (state) {
            if (networkOptions.role === 'client') spawnRemoteNetworkEnemy(state);
            if (typeof options.onNetworkEnemySpawn === 'function') options.onNetworkEnemySpawn(state);
          },
          onEnemyDespawn: function (actorId) {
            if (networkOptions.role === 'client') despawnRemoteNetworkEnemy(actorId);
            if (typeof options.onNetworkEnemyDespawn === 'function') options.onNetworkEnemyDespawn(actorId);
          },
          onEnemyState: function (state) {
            if (typeof gameplay.applyNetworkEnemyState === 'function') gameplay.applyNetworkEnemyState(state);
            if (typeof options.onNetworkEnemyState === 'function') options.onNetworkEnemyState(state);
          },
          onEncounterState: function (snapshot) {
            if (networkOptions.role !== 'client' || !encounterDirector || !snapshot || typeof encounterDirector.restore !== 'function') return;
            encounterDirector.restore(snapshot);
            if (typeof options.onEncounterState === 'function') options.onEncounterState(encounterDirector.getSnapshot());
          },
          onObjectiveState: function (snapshot) {
            if (networkOptions.role !== 'client' || !objectives || !snapshot) return;
            objectives.restore(snapshot);
            if (typeof options.onObjectiveState === 'function') options.onObjectiveState(objectives.getSnapshot());
          },
          onDefenseState: function (snapshot) {
            if (networkOptions.role !== 'client' || !snapshot || !waveDefense || !shipDamageAdapter) return;
            if (!shipDamageAdapter.restore(snapshot.shipDamage) || !waveDefense.restore(snapshot.waveDefense)) return;
            var previousOutcome = defenseOutcome;
            defenseOutcome = snapshot.outcome;
            if (defenseOutcome) gameplay.setEnabled(false);
            if (typeof options.onDefenseState === 'function') options.onDefenseState({
              waveDefense: waveDefense.getSnapshot(),
              shipDamage: shipDamageAdapter.getSnapshot(),
              outcome: defenseOutcome
            });
            if (defenseOutcome && previousOutcome !== defenseOutcome) presentDefenseResult();
          },
          onCombatIntent: function (intent) {
            var source = 'remote-player:' + intent.playerId;
            if (intent.targetType === 'enemy-part') {
              return gameplay.damageEnemyPart(intent.actorId, intent.partId, intent.damage, source, intent.hitPosition);
            }
            return gameplay.damageEnemy(intent.actorId, intent.damage, source, intent.hitPosition);
          }
        });
      }
      if (stage.encounters) {
        if (!root.MWCampaignEncounterDirector || typeof root.MWCampaignEncounterDirector.create !== 'function') {
          throw new Error('Campaign encounter director module is not loaded');
        }
        var encounterSpawnPoints = Object.create(null);
        stage.encounters.spawnPoints.forEach(function (point) { encounterSpawnPoints[point.id] = point; });
        function resolveEncounterAnchor(id, offset) {
          var mesh = loadedStage.meshes.find(function (candidate) {
            return candidate && candidate.metadata && candidate.metadata.sceneObjectId === id;
          });
          if (!mesh) throw new Error('Encounter spawn anchor mesh is missing: ' + id);
          var position = typeof mesh.getAbsolutePosition === 'function' ? mesh.getAbsolutePosition() : mesh.position;
          if (!position || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(position[key]); })) {
            throw new TypeError('Encounter spawn anchor has no finite world position: ' + id);
          }
          offset = offset || { x: 0, y: 0, z: 0 };
          return { x: position.x + offset.x, y: position.y + offset.y, z: position.z + offset.z };
        }
        encounterDirector = root.MWCampaignEncounterDirector.create({
          waves: stage.encounters.waves,
          scaling: cooperativeScaling,
          spawnEnemy: function (enemyDefinitionId, meta) {
            var point = encounterSpawnPoints[meta.spawnPointId];
            if (!point) throw new Error('Unknown encounter spawn point: ' + meta.spawnPointId);
            var spawnPosition = resolveEncounterAnchor(point.anchorId, point.offset);
            var spawnMeta = Object.assign({}, meta, {
              stageId: stage.id,
              spawnPosition: spawnPosition,
              spawnAnchorId: point.anchorId
            });
            var id = typeof options.spawnEncounterEnemy === 'function'
              ? options.spawnEncounterEnemy(enemyDefinitionId, spawnMeta)
              : spawnRuntimeEncounterEnemy(enemyDefinitionId, spawnMeta);
            if (id != null) spawnedEncounterEnemyIds.push(id);
            return id;
          },
          onComplete: options.onEncountersComplete,
          onWaveStart: options.onEncounterWaveStart
        });
        if (!stage.bossEncounter && stage.encounters.autoStart !== false &&
            (!options.network || options.network.role !== 'client')) encounterDirector.start();
      }
      if (defenseConfig) {
        if (root.MWCampaignShipDamageAdapter && typeof root.MWCampaignShipDamageAdapter.create === 'function') {
          shipDamageAdapter = root.MWCampaignShipDamageAdapter.create({
            maxHealth: defenseConfig.baseHealth,
            sectors: defenseConfig.sectors,
            onSectorStageChange: options.onDefenseSectorStage,
            onSectorConsequenceChange: function (event) {
              if (!event || typeof event.effect !== 'string') return;
              var activeSectors = activeDefenseConsequences[event.effect] ||
                (activeDefenseConsequences[event.effect] = Object.create(null));
              var wasActive = Object.keys(activeSectors).length > 0;
              if (event.active) activeSectors[event.sectorId] = true;
              else delete activeSectors[event.sectorId];
              var isActive = Object.keys(activeSectors).length > 0;
              if (!isActive) delete activeDefenseConsequences[event.effect];
              if (gameplay && typeof gameplay.setDefenseConsequence === 'function') {
                gameplay.setDefenseConsequence(event.effect, isActive);
              }
              if (event.effect === 'disable-support' && wasActive !== isActive &&
                  typeof options.onDefenseSupportAvailability === 'function') {
                options.onDefenseSupportAvailability({ available: !isActive,
                  sectorId: event.sectorId, restored: event.restored === true, repaired: event.repaired === true });
              }
              if (event.effect === 'critical-core' && event.active === true && !event.restored &&
                  (!networkSync || options.network.role !== 'client') && waveDefense &&
                  typeof waveDefense.destroyCore === 'function') {
                waveDefense.destroyCore('core-sector-destroyed');
              }
              if (typeof options.onDefenseSectorConsequenceChange === 'function') {
                options.onDefenseSectorConsequenceChange(event);
              }
            },
            onSectorDamaged: options.onDefenseSectorDamaged,
            applySectorVisualStage: options.applyDefenseSectorVisualStage,
            applyVisualStage: function (damageStage, event) {
              if (shipDamageVisuals) shipDamageVisuals.applyStage(damageStage);
              if (typeof options.applyShipDamageVisualStage === 'function') options.applyShipDamageVisualStage(damageStage, event);
            },
            onStageChange: options.onShipDamageStage
          });
          // Apply configured sector states immediately, including sectors that start destroyed.
          shipDamageAdapter.restore(shipDamageAdapter.getSnapshot());
          var visualTargetIds = [defenseConfig.targetId].concat((defenseConfig.sectors || []).map(function (sector) { return sector.targetId; }));
          var visualTargets = loadedStage.meshes.filter(function (mesh) {
            return mesh && mesh.metadata && visualTargetIds.indexOf(mesh.metadata.sceneObjectId) >= 0;
          });
          if (B.MeshBuilder && visualTargets.length) {
            shipDamageVisuals = root.MWCampaignShipDamageAdapter.createVisuals({
              BABYLON: B, scene: scene, meshes: visualTargets,
              registerFragment: loadedStage.registerExternalFragment
            });
          }
        }
        if (!root.MWCampaignWaveDefense || typeof root.MWCampaignWaveDefense.create !== 'function') {
          throw new Error('Campaign wave defense module is not loaded');
        }
        if (typeof options.spawnWaveEnemy !== 'function') {
          throw new TypeError('spawnWaveEnemy adapter is required when wave defense is enabled');
        }
        function resolveDefenseAnchor(id, offset) {
          var mesh = loadedStage.meshes.find(function (candidate) {
            return candidate && candidate.metadata && candidate.metadata.sceneObjectId === id;
          });
          if (!mesh) throw new Error('Wave defense anchor mesh is missing: ' + id);
          var position = typeof mesh.getAbsolutePosition === 'function' ? mesh.getAbsolutePosition() : mesh.position;
          if (!position || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(position[key]); })) {
            throw new TypeError('Wave defense anchor has no finite world position: ' + id);
          }
          offset = offset || { x: 0, y: 0, z: 0 };
          return {
            x: position.x + offset.x,
            y: position.y + offset.y,
            z: position.z + offset.z
          };
        }
        var spawnPointsByLane = Object.create(null);
        (defenseConfig.spawnPoints || []).forEach(function (point) { spawnPointsByLane[point.lane] = point; });
        var sectorsById = Object.create(null);
        (defenseConfig.sectors || []).forEach(function (sector) { sectorsById[sector.id] = sector; });
        waveDefense = root.MWCampaignWaveDefense.create({
          baseHealth: defenseConfig.baseHealth,
          waves: defenseConfig.waves,
          scaling: cooperativeScaling,
          spawnEnemy: function (type, meta) {
            if (!defenseConfig.spawnPoints || !defenseConfig.sectors) {
              var directEnemyId = options.spawnWaveEnemy(type, meta);
              if (directEnemyId != null) {
                spawnedWaveEnemyIds.push(directEnemyId);
                if (meta.targetSector) waveEnemySectorById[directEnemyId] = meta.targetSector;
              }
              return directEnemyId;
            }
            var spawnPoint = spawnPointsByLane[meta.spawnLane];
            var targetSector = sectorsById[meta.targetSector];
            if (!spawnPoint) throw new Error('Unknown wave defense spawn lane: ' + meta.spawnLane);
            if (!targetSector) throw new Error('Unknown wave defense target sector: ' + meta.targetSector);
            var spawnPosition = resolveDefenseAnchor(spawnPoint.anchorId, spawnPoint.offset);
            var targetPosition = resolveDefenseAnchor(targetSector.targetId, targetSector.offset);
            var enemyId = options.spawnWaveEnemy(type, Object.assign({}, meta, {
              spawnPosition: spawnPosition,
              targetPosition: targetPosition,
              spawnAnchorId: spawnPoint.anchorId,
              targetAnchorId: targetSector.targetId
            }));
            if (enemyId != null) {
              spawnedWaveEnemyIds.push(enemyId);
              waveEnemySectorById[enemyId] = meta.targetSector;
            }
            return enemyId;
          },
          callbacks: Object.assign({}, defenseConfig.callbacks || {}, {
            onVictory: function (event) {
              defenseOutcome = 'victory';
              gameplay.setEnabled(false);
              if (objectives && defenseConfig.targetId) {
                objectives.reportMatching('defend', defenseConfig.targetId);
              }
              if (typeof defenseConfig.callbacks?.onVictory === 'function') {
                defenseConfig.callbacks.onVictory(event);
              }
              if (typeof options.onDefenseVictory === 'function') options.onDefenseVictory(event);
              presentDefenseResult();
            },
            onBaseDamaged: function (event) {
              if (shipDamageAdapter) {
                shipDamageAdapter.update(event);
                var sectorId = waveEnemySectorById[event.id];
                if (sectorId) shipDamageAdapter.damageSector(sectorId, event.applied);
              }
              if (typeof defenseConfig.callbacks?.onBaseDamaged === 'function') defenseConfig.callbacks.onBaseDamaged(event);
              if (typeof options.onBaseDamaged === 'function') options.onBaseDamaged(event);
            },
            onDefeat: function (event) {
              defenseOutcome = 'defeat';
              gameplay.setEnabled(false);
              if (typeof defenseConfig.callbacks?.onDefeat === 'function') defenseConfig.callbacks.onDefeat(event);
              if (typeof options.onDefenseDefeat === 'function') options.onDefenseDefeat(event);
              presentDefenseResult();
            }
          })
        });
        if (defenseConfig.autoStart === true && (!options.network || options.network.role !== 'client')) waveDefense.start();
      }
    } catch (error) {
      try { if (waveDefense) waveDefense.dispose(); } catch (_) {}
      try { if (shipDamageAdapter) shipDamageAdapter.dispose(); } catch (_) {}
      try { if (shipDamageVisuals) shipDamageVisuals.dispose(); } catch (_) {}
      try { if (gameplay && typeof gameplay.dispose === 'function') gameplay.dispose(); } catch (_) {}
      try { if (runtime && typeof runtime.dispose === 'function') runtime.dispose(); } catch (_) {}
      try { if (actorFactory && typeof actorFactory.dispose === 'function') actorFactory.dispose(); } catch (_) {}
      try { if (cooperative) cooperative.dispose(); } catch (_) {}
      throw error;
    }

    function saveForNextStage() {
      if (disposed) throw new Error('Campaign session is disposed');
      return gameplay.saveForNextStage();
    }
    function completeStage() {
      if (disposed) throw new Error('Campaign session is disposed');
      if (stageCompleted) return false;
      var saved = saveForNextStage();
      if (options.progression && typeof options.progression.completeStage === 'function') {
        options.progression.completeStage(stage.id);
      }
      stageCompleted = true;
      return saved;
    }
    function update(dt) {
      if (disposed) return false;
      if (defenseOutcome !== 'defeat') gameplay.update(dt);
      if (objectives && (!networkSync || options.network.role === 'host') &&
          defenseOutcome !== 'defeat' && gameplay.enabled && Number.isFinite(dt) && dt > 0) objectives.advanceSurvival(dt);
      if (encounterDirector && (!networkSync || options.network.role === 'host')) encounterDirector.update(dt);
      if (waveDefense && (!networkSync || options.network.role === 'host')) waveDefense.update(dt);
      if (networkSync) networkSync.update(dt);
      if (shipDamageVisuals) shipDamageVisuals.update(dt);
      if (!exitReached) {
        var activeRig = gameplay.controller && gameplay.controller.activeRig;
        var actor = activeRig || gameplay.pilot;
        var position = actor && actor.physicsRoot && actor.physicsRoot.position;
        if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
          var dx = position.x - loadedStage.exit.x;
          var dy = position.y - (loadedStage.exit.y + 0.48);
          var dz = position.z - loadedStage.exit.z;
          var withinExit = Math.abs(dx) <= 1.6 && Math.abs(dy) <= 1.5 && Math.abs(dz) <= 1.1;
          var defenseComplete = !waveDefense || waveDefense.getSnapshot().state === 'victory';
          var encountersComplete = !encounterDirector || encounterDirector.getSnapshot().state === 'victory';
          var objectivesComplete = !objectives || objectives.isComplete();
          var pilotAlive = !gameplay.pilot || (gameplay.pilot.hp > 0 && !(gameplay.pilot.pilotVisual && gameplay.pilot.pilotVisual.dead));
          if (withinExit && defenseComplete && encountersComplete && objectivesComplete && pilotAlive) {
            exitReached = true;
            if (typeof options.onExitReached === 'function') options.onExitReached({
              stageId: stage.id, position: { x: position.x, y: position.y, z: position.z }
            });
          }
        }
      }
      return true;
    }
    function isExitReached() { return exitReached; }
    function reportObjectiveProgress(id, amount) {
      if (disposed || !objectives || (networkSync && options.network.role !== 'host')) return false;
      var changed = objectives.report(id, amount);
      if (changed) tryStartBossEncounter();
      return changed;
    }
    function clearCheckpoint() {
      if (disposed) return false;
      checkpoint = null;
      if (storage && typeof storage.removeItem === 'function') {
        try { storage.removeItem(checkpointStorageKey); } catch (_) {}
      }
      return true;
    }
    function getCheckpointSnapshot() {
      return checkpoint ? JSON.parse(JSON.stringify(checkpoint)) : null;
    }
    function respawnAtCheckpoint() {
      if (disposed || !checkpoint || !gameplay || typeof gameplay.respawnAt !== 'function') return false;
      if (objectives && checkpoint.objectives) objectives.restore(checkpoint.objectives);
      return gameplay.respawnAt(checkpoint.position);
    }
    function getObjectiveSnapshot() {
      return objectives ? objectives.getSnapshot() : { complete: true, objectives: [] };
    }
    function applyAreaDamage(blast) {
      if (disposed) throw new Error('Campaign session is disposed');
      return runtime.applyAreaDamage(blast);
    }
    function damageDebris(mesh, amount, source) {
      if (disposed) throw new Error('Campaign session is disposed');
      return runtime.damageDebris(mesh, amount, source);
    }
    function pushDebris(push) {
      if (disposed) return 0;
      return runtime.pushDebris(push);
    }
    function getDebrisState() {
      if (disposed) return [];
      return runtime.getDebrisState();
    }
    function setEnabled(value) {
      if (disposed || defenseOutcome === 'defeat') return;
      gameplay.setEnabled(value);
    }
    function startWaveDefense() {
      if (disposed || !waveDefense || defenseOutcome || (networkSync && options.network.role !== 'host')) return false;
      return waveDefense.start();
    }
    function forgetWaveEnemy(id) {
      var index = spawnedWaveEnemyIds.indexOf(id);
      if (index >= 0) spawnedWaveEnemyIds.splice(index, 1);
      delete waveEnemySectorById[id];
    }
    function reportWaveEnemyDefeated(id) {
      if (disposed || !waveDefense || (networkSync && options.network.role !== 'host')) return false;
      var handled = waveDefense.reportEnemyDefeated(id);
      if (handled) forgetWaveEnemy(id);
      return handled;
    }
    function waveEnemyReachedBase(id, damage) {
      if (disposed || !waveDefense || (networkSync && options.network.role !== 'host')) return { handled: false };
      var result = waveDefense.enemyReachedBase(id, damage);
      if (result.handled) forgetWaveEnemy(id);
      return result;
    }
    function getWaveDefenseSnapshot() {
      return waveDefense ? waveDefense.getSnapshot() : null;
    }
    function getDefenseResult() {
      if (!waveDefense) return null;
      var snapshot = waveDefense.getSnapshot();
      var wavesCompleted = snapshot.state === 'victory' ? snapshot.totalWaves :
        Math.max(0, snapshot.wave - (snapshot.state === 'defeat' ? 1 : 0));
      return Object.freeze({
        outcome: defenseOutcome,
        state: snapshot.state,
        wave: snapshot.wave,
        wavesCompleted: wavesCompleted,
        totalWaves: snapshot.totalWaves,
        defeated: snapshot.defeated,
        shipHealth: shipDamageAdapter ? shipDamageAdapter.getSnapshot().health : snapshot.baseHealth,
        maxShipHealth: shipDamageAdapter ? shipDamageAdapter.getSnapshot().maxHealth : snapshot.maxBaseHealth
      });
    }
    function presentDefenseResult() {
      var result = getDefenseResult();
      if (!result || !result.outcome) return;
      if (options.resultContainer && root.MWCampaignMissionResultScreen &&
          typeof root.MWCampaignMissionResultScreen.render === 'function') {
        if (missionResultView) missionResultView.dispose();
        missionResultView = root.MWCampaignMissionResultScreen.render(options.resultContainer, result, {
          onContinue: result.outcome === 'victory' ? function () {
            if (missionResultView) missionResultView.dispose();
            missionResultView = null;
            gameplay.setEnabled(true);
            if (typeof options.onContinueMission === 'function') options.onContinueMission(stage.id, result);
          } : null,
          onRetry: typeof options.onRetryMission === 'function' ? function () {
            if (missionResultView) missionResultView.dispose();
            missionResultView = null;
            options.onRetryMission(stage.id, result);
          } : null,
          onReturn: typeof options.onReturnToCampaign === 'function' ? function () {
            if (missionResultView) missionResultView.dispose();
            missionResultView = null;
            options.onReturnToCampaign(stage.id, result);
          } : null
        });
      }
      if (typeof options.onMissionResult === 'function') options.onMissionResult(result);
    }
    function repairShipSector(id, amount) {
      if (disposed || !shipDamageAdapter || (networkSync && options.network.role !== 'host')) return null;
      return shipDamageAdapter.repairSector(id, amount);
    }
    function getShipDamageSnapshot() {
      return shipDamageAdapter ? shipDamageAdapter.getSnapshot() : null;
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      var cleanupError = null;
      try { if (networkSync) networkSync.dispose(); } catch (error) { cleanupError = error; }
      try {
        Object.keys(spawnedNetworkEnemyActorHandles).forEach(function (id) { despawnRemoteNetworkEnemy(id); });
      } catch (error) { if (!cleanupError) cleanupError = error; }
      try { if (waveDefense) waveDefense.dispose(); } catch (error) { cleanupError = error; }
      try { if (encounterDirector) encounterDirector.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      try {
        var remainingEncounterEnemies = spawnedEncounterEnemyIds.slice();
        spawnedEncounterEnemyIds.length = 0;
        remainingEncounterEnemies.forEach(function (id) { despawnEncounterEnemyRuntime(id); });
        if (typeof options.onEncounterDispose === 'function') options.onEncounterDispose(remainingEncounterEnemies);
      } catch (error) { if (!cleanupError) cleanupError = error; }
      try {
        var remainingWaveEnemies = spawnedWaveEnemyIds.slice();
        spawnedWaveEnemyIds.length = 0;
        waveEnemySectorById = Object.create(null);
        if (typeof options.despawnWaveEnemy === 'function') {
          remainingWaveEnemies.forEach(function (id) { options.despawnWaveEnemy(id); });
        }
        if (typeof options.onWaveDefenseDispose === 'function') {
          options.onWaveDefenseDispose(remainingWaveEnemies);
        }
      } catch (error) { if (!cleanupError) cleanupError = error; }
      try { if (shipDamageAdapter) shipDamageAdapter.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      try { if (shipDamageVisuals) shipDamageVisuals.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      try { if (missionResultView) missionResultView.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      try { gameplay.dispose(); } catch (error) { cleanupError = error; }
      try { runtime.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      try { actorFactory.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      try { if (cooperative) cooperative.dispose(); } catch (error) { if (!cleanupError) cleanupError = error; }
      if (cleanupError) throw cleanupError;
    }

    return Object.freeze({
      stageId: loadedStage.stageId,
      actors: loadedStage.actors,
      meshes: loadedStage.meshes,
      controller: gameplay.controller,
      update: update,
      isExitReached: isExitReached,
      reportObjectiveProgress: reportObjectiveProgress,
      getObjectiveSnapshot: getObjectiveSnapshot,
      getCooperativeSnapshot: function () { return cooperative ? cooperative.getSnapshot() : null; },
      getCooperativeScaling: function () { return cooperativeScaling; },
      getNetworkSnapshot: function () { return gameplay && options.network ? gameplay.getNetworkSnapshot(options.network.localPlayerId) : null; },
      getNetworkSyncSnapshot: function () { return networkSync ? networkSync.getSnapshot() : null; },
      removeNetworkPlayer: function (playerId) {
        if (disposed || !networkSync || options.network.role !== 'host') return false;
        return networkSync.removePlayer(playerId);
      },
      setCooperativePlayers: function (players) {
        if (!cooperative || disposed) throw new Error('Cooperative campaign is unavailable');
        if (networkSync) throw new Error('Network roster is fixed when the campaign transport is connected');
        if ((waveDefense && waveDefense.getSnapshot().state !== 'ready') ||
            (encounterDirector && encounterDirector.getSnapshot().state !== 'ready')) {
          throw new Error('Cooperative roster must be finalized before defense waves start');
        }
        cooperative.setPlayers(players);
        cooperativeScaling = cooperative.getScaling({ baseEnemyCount: countConfiguredEnemies() });
        if (waveDefense && typeof waveDefense.setScaling === 'function') waveDefense.setScaling(cooperativeScaling);
        if (encounterDirector && typeof encounterDirector.setScaling === 'function') encounterDirector.setScaling(cooperativeScaling);
        return cooperative.getSnapshot();
      },
      claimSharedPickup: function (pickupId, playerId, rewardId) {
        if (!cooperative || disposed) throw new Error('Cooperative campaign is unavailable');
        return cooperative.claimPickup(stage.id, pickupId, playerId, rewardId);
      },
      applySharedPickupClaim: function (claim) {
        if (!cooperative || disposed || typeof cooperative.applyPickupClaim !== 'function') {
          throw new Error('Authoritative cooperative pickup replication is unavailable');
        }
        return cooperative.applyPickupClaim(claim);
      },
      getCheckpointSnapshot: getCheckpointSnapshot,
      clearCheckpoint: clearCheckpoint,
      respawnAtCheckpoint: respawnAtCheckpoint,
      setEnabled: setEnabled,
      applyAreaDamage: applyAreaDamage,
      damageDebris: damageDebris,
      pushDebris: pushDebris,
      getDebrisState: getDebrisState,
      startWaveDefense: startWaveDefense,
      startEncounters: function () {
        if (disposed || !encounterDirector || (networkSync && options.network.role !== 'host')) return false;
        if (stage.bossEncounter) return tryStartBossEncounter();
        return encounterDirector.start();
      },
      getBossEncounterSnapshot: function () {
        return Object.freeze({ configured: !!stage.bossEncounter, started: bossEncounterStarted,
          triggerObjectiveId: stage.bossEncounter ? stage.bossEncounter.triggerObjectiveId : null,
          state: encounterDirector ? encounterDirector.getSnapshot().state : 'unconfigured' });
      },
      getEncounterSnapshot: function () { return encounterDirector ? encounterDirector.getSnapshot() : null; },
      reportEncounterEnemyDefeated: function (id) {
        if (disposed || !encounterDirector || (networkSync && options.network.role !== 'host')) return false;
        var handled = encounterDirector.reportEnemyDefeated(id);
        if (handled) { forgetEncounterEnemy(id); despawnEncounterEnemyRuntime(id); }
        return handled;
      },
      reportWaveEnemyDefeated: reportWaveEnemyDefeated,
      waveEnemyReachedBase: waveEnemyReachedBase,
      getWaveDefenseSnapshot: getWaveDefenseSnapshot,
      getDefenseResult: getDefenseResult,
      getShipDamageSnapshot: getShipDamageSnapshot,
      repairShipSector: repairShipSector,
      getDefenseConsequences: function () { return Object.keys(activeDefenseConsequences).filter(function (effect) {
        return Object.keys(activeDefenseConsequences[effect]).length > 0;
      }); },
      isSupportAvailable: function () { return !activeDefenseConsequences['disable-support']; },
      saveForNextStage: saveForNextStage,
      completeStage: completeStage,
      dispose: dispose,
      get active() { return !disposed; },
      get completed() { return stageCompleted; },
      get mechState() { return mechState.get(); }
    });
  }

  root.MWCampaignSession = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
