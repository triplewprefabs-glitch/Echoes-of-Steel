(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var B = options.BABYLON || root.BABYLON;
    var scene = options.scene;
    var sessionRigs = [];
    var actorFactory = options.actorFactory;
    var mechState = options.mechState;
    var originalMech = options.originalMech;
    var stageSpawn = options.spawn || { x: 0, y: 0, z: 0 };
    if (!B || !scene) throw new TypeError('Babylon engine and campaign scene are required');
    if (!actorFactory || typeof actorFactory.getActor !== 'function') throw new TypeError('Campaign actor factory is required');
    if (!mechState) throw new TypeError('Campaign mech state is required');
    if (!originalMech || !originalMech.loadout || !originalMech.mechDefinitionId) {
      throw new TypeError('Original campaign mech definition and loadout are required');
    }
    if (typeof options.resolveMechStats !== 'function') {
      throw new TypeError('resolveMechStats adapter is required for campaign movement and HP');
    }

    var keys = Object.create(null);
    var projectiles = [];
    var detachedParts = [];
    var bloodEffects = [];
    var remotePlayerVisuals = Object.create(null);
    var pendingPickupClaims = Object.create(null);
    var enemyBehaviors = [];
    var enemyBehaviorByActorId = Object.create(null);
    var enemyAuthority = options.enemyAuthority !== false;
    var activeRig = null;
    var originalRig = null;
    var lastCompletedInteractionPosition = null;
    var enabled = false;
    var defenseConsequences = Object.create(null);
    var disposed = false;
    var controller = null;
    var pilot = createPilot();
    var lastInput = emptyInput();
    var projectileId = 0;
    var playerDefeated = false;
    var PLAYER_TARGET_ID = 'campaign-player';
    var cameraOffset = null;
    if (options.camera && options.camera.position && typeof options.camera.getTarget === 'function') {
      var initialTarget = options.camera.getTarget();
      cameraOffset = new B.Vector3(
        options.camera.position.x - initialTarget.x,
        options.camera.position.y - initialTarget.y,
        options.camera.position.z - initialTarget.z
      );
    }
    scene.collisionsEnabled = true;

    function emptyInput() {
      return { x: 0, y: 0, jump: false, fireRight: false, fireLeft: false, interact: false };
    }

    function spawnBloodEffect(actor, halfHeight) {
      if (!actor) return false;
      var node = actor.physicsRoot || actor.campaignPhysicsRoot || actor.root;
      var position = node && node.position;
      if ((!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) && node && typeof node.getAbsolutePosition === 'function') position = node.getAbsolutePosition();
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return false;
      var floorY = Math.max(0, Number(position.y) - (Number(halfHeight) || 0.48));
      var material = new B.StandardMaterial('campaign-blood-material-' + bloodEffects.length, scene);
      material.diffuseColor = new B.Color3(0.42, 0.008, 0.018);
      material.emissiveColor = new B.Color3(0.12, 0, 0.004);
      var puddle = B.MeshBuilder.CreateSphere('campaign-blood-pool', { diameter: 1, segments: 12 }, scene);
      puddle.position.set(position.x, floorY + 0.012, Number(position.z) || 0);
      puddle.scaling.set(0.72, 0.018, 0.48);
      puddle.material = material; puddle.isPickable = false;
      var effect = { puddle: puddle, material: material, droplets: [], floorY: floorY };
      for (var i = 0; i < 9; i += 1) {
        var drop = B.MeshBuilder.CreateSphere('campaign-blood-spray', { diameter: 1, segments: 6 }, scene);
        var angle = (Math.PI * 2 * i / 9) + Math.random() * 0.35;
        var speed = 1.2 + Math.random() * 2.1;
        var size = 0.035 + Math.random() * 0.035;
        drop.position.set(position.x, position.y + 0.25 + Math.random() * 0.35, (Number(position.z) || 0) + (Math.random() - 0.5) * 0.18);
        drop.scaling.set(size, size * 1.25, size); drop.material = material; drop.isPickable = false;
        effect.droplets.push({ mesh: drop, vx: Math.cos(angle) * speed, vy: 1.4 + Math.random() * 2.2, vz: Math.sin(angle) * speed * 0.22, life: 0.42 + Math.random() * 0.22 });
      }
      bloodEffects.push(effect); return true;
    }
    function updateBloodEffects(dt) {
      bloodEffects.forEach(function (effect) {
        for (var j = effect.droplets.length - 1; j >= 0; j -= 1) {
          var drop = effect.droplets[j]; drop.life -= dt; drop.vy -= 9.8 * dt;
          drop.mesh.position.x += drop.vx * dt; drop.mesh.position.y += drop.vy * dt; drop.mesh.position.z += drop.vz * dt;
          if (drop.mesh.position.y <= effect.floorY + 0.025 || drop.life <= 0) { drop.mesh.dispose(); effect.droplets.splice(j, 1); }
        }
      });
    }
    function disposeRemotePlayerVisual(entry) {
      if (!entry) return;
      if (entry.visual && typeof entry.visual.dispose === 'function') entry.visual.dispose();
      else if (entry.root && typeof entry.root.dispose === 'function') entry.root.dispose(false, true);
      if (entry.material && typeof entry.material.dispose === 'function') entry.material.dispose();
    }

    function createRemotePilotVisual(playerId) {
      var group = new B.TransformNode('campaign-remote-pilot-' + playerId, scene);
      var material = new B.StandardMaterial('campaign-remote-pilot-material-' + playerId, scene);
      material.diffuseColor = new B.Color3(0.18, 0.62, 0.92);
      material.emissiveColor = new B.Color3(0.015, 0.045, 0.08);
      var body = B.MeshBuilder.CreateBox('campaign-remote-pilot-body-' + playerId,
        { width: 0.34, height: 0.52, depth: 0.24 }, scene);
      body.parent = group; body.position.y = 0.70; body.material = material;
      var head = B.MeshBuilder.CreateSphere('campaign-remote-pilot-head-' + playerId,
        { diameter: 0.24, segments: 10 }, scene);
      head.parent = group; head.position.y = 1.08; head.material = material;
      var legs = B.MeshBuilder.CreateBox('campaign-remote-pilot-legs-' + playerId,
        { width: 0.30, height: 0.42, depth: 0.20 }, scene);
      legs.parent = group; legs.position.y = 0.22; legs.material = material;
      return { root: group, material: material, halfHeight: 0.48 };
    }

    function createRemoteMechVisual(state) {
      var descriptor = {
        id: 'campaign-remote-player-' + state.playerId,
        kind: 'neutral-mech',
        mechDefinitionId: state.mechDefinitionId,
        loadout: state.loadout,
        position: { x: state.position.x, y: state.position.y - 0.9, z: state.position.z },
        source: 'remote'
      };
      var stats = options.resolveMechStats(descriptor, { remote: true }) || {};
      var halfHeight = Number(stats.colliderHalfHeight) > 0 ? Number(stats.colliderHalfHeight) : 0.9;
      descriptor.position.y = state.position.y - halfHeight;
      var visual = null;
      if (typeof options.spawnMechVisual === 'function') {
        visual = options.spawnMechVisual(descriptor, { scene: scene, remote: true });
      } else if (root.MWCampaignVisuals &&
          typeof root.MWCampaignVisuals.createNeutralMech === 'function' && state.loadout) {
        visual = root.MWCampaignVisuals.createNeutralMech(descriptor, {
          stageId: options.stageId || null, stageNumber: options.stageNumber || 1, remote: true
        });
      }
      if (!visual) return null;
      var visualRoot = visual.root || visual;
      if (!visualRoot || !visualRoot.position) {
        if (typeof visual.dispose === 'function') visual.dispose();
        return null;
      }
      return { root: visualRoot, visual: visual, halfHeight: halfHeight };
    }

    function applyRemotePlayerState(state) {
      if (disposed || !state || typeof state.playerId !== 'string' || !state.playerId.trim() ||
          !state.position || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(state.position[key]); })) return false;
      var mode = state.mode === 'pilot' ? 'pilot' : 'mech';
      var signature = JSON.stringify([mode, state.mechDefinitionId || null, state.loadout || null]);
      var entry = remotePlayerVisuals[state.playerId];
      if (!entry || entry.signature !== signature) {
        disposeRemotePlayerVisual(entry);
        entry = mode === 'pilot' ? createRemotePilotVisual(state.playerId) : createRemoteMechVisual(state);
        if (!entry) entry = createRemotePilotVisual(state.playerId);
        entry.signature = signature;
        remotePlayerVisuals[state.playerId] = entry;
      }
      if (entry.root.position && typeof entry.root.position.set === 'function') {
        entry.root.position.set(state.position.x, state.position.y - entry.halfHeight, state.position.z);
      }
      if (entry.root.rotation) entry.root.rotation.y = state.facing === -1 ? Math.PI : 0;
      if (typeof entry.root.setEnabled === 'function') entry.root.setEnabled(state.defeated !== true);
      return true;
    }

    function removeRemotePlayer(playerId) {
      var entry = remotePlayerVisuals[playerId];
      if (!entry) return false;
      disposeRemotePlayerVisual(entry);
      delete remotePlayerVisuals[playerId];
      return true;
    }

    function createCollider(name, position, halfWidth, halfHeight, halfDepth) {
      var mesh = B.MeshBuilder.CreateBox(name, {
        width: halfWidth * 2, height: halfHeight * 2, depth: halfDepth * 2
      }, scene);
      var material = new B.StandardMaterial(name + '-invisible', scene);
      material.alpha = 0;
      material.disableColorWrite = true;
      mesh.material = material;
      mesh.visibility = 0;
      mesh.isVisible = false;
      mesh.isPickable = false;
      mesh.checkCollisions = true;
      mesh.ellipsoid = new B.Vector3(halfWidth, halfHeight, halfDepth);
      mesh.ellipsoidOffset = B.Vector3.Zero();
      mesh.position.copyFrom(position);
      return mesh;
    }

    function attachVisual(physicsRoot, visualRoot, centerOffset, isPilot) {
      if (!visualRoot) return;
      var offset = centerOffset || { x: 0, y: 0, z: 0 };
      var world = typeof visualRoot.getAbsolutePosition === 'function'
        ? visualRoot.getAbsolutePosition().clone() : visualRoot.position.clone();
      visualRoot.parent = physicsRoot;
      visualRoot.position.set(0, 0, 0);
      world.x += offset.x; world.y += offset.y; world.z += offset.z;
      physicsRoot.position.copyFrom(world);
      visualRoot.position.set(-offset.x, isPilot ? -0.22 : -offset.y, -offset.z);
    }

    function makeRig(descriptor, visualRoot, isPilot) {
      var stats = options.resolveMechStats(descriptor, { pilot: !!isPilot }) || {};
      var bounds = !isPilot && descriptor.collisionBounds ? descriptor.collisionBounds : null;
      var halfWidth = bounds ? bounds.size.width * 0.5 : (isPilot ? 0.20 : (Number(stats.colliderHalfWidth) || 0.42));
      var halfHeight = bounds ? bounds.size.height * 0.5 : (isPilot ? 0.48 : (Number(stats.colliderHalfHeight) || 0.92));
      var halfDepth = bounds ? bounds.size.depth * 0.5 : (Number(stats.colliderHalfDepth) || 0.34);
      var centerOffset = bounds ? bounds.offset : { x: 0, y: halfHeight, z: 0 };
      var initial = descriptor.position || stageSpawn;
      var maxHp = Number(stats.maxHp);
      if (!Number.isFinite(maxHp) || maxHp <= 0) throw new TypeError('Campaign mech stats must provide a positive maxHp');
      var position = new B.Vector3(
        (Number(initial.x) || 0) + centerOffset.x,
        (Number(initial.y) || 0) + centerOffset.y,
        (Number(initial.z) || 0) + centerOffset.z
      );
      var physicsRoot = createCollider('campaign-collider-' + descriptor.id, position, halfWidth, halfHeight, halfDepth);
      if (bounds) {
        physicsRoot.metadata = { campaignActorId: descriptor.id, campaignCollisionBounds: JSON.parse(JSON.stringify(bounds)) };
      }
      if (visualRoot) attachVisual(physicsRoot, visualRoot, centerOffset, isPilot);
      return {
        id: descriptor.id,
        root: visualRoot || physicsRoot,
        physicsRoot: physicsRoot,
        position: physicsRoot.position,
        loadout: descriptor.loadout || null,
        mechDefinitionId: descriptor.mechDefinitionId || null,
        campaignCollisionBounds: bounds ? JSON.parse(JSON.stringify(bounds)) : null,
        source: descriptor.source || 'original',
        sourceActorId: descriptor.sourceActorId || null,
        hp: Number.isFinite(Number(descriptor.hp)) ? Number(descriptor.hp) : maxHp,
        maxHp: maxHp,
        moveSpeed: Number(stats.moveSpeed) || (isPilot ? 3.2 : 3.9),
        jumpSpeed: ((descriptor.loadout && descriptor.loadout.bodyType || descriptor.mechDefinitionId) === 'tank')
          ? 0 : (Number(stats.jumpSpeed) || (isPilot ? 6.2 : 7.6)),
        canJump: (descriptor.loadout && descriptor.loadout.bodyType || descriptor.mechDefinitionId) !== 'tank',
        gravity: Number(stats.gravity) || -15.5,
        projectileProfiles: stats.projectiles || {},
        velocityY: 0,
        ejectionVelocityX: 0,
        isAirborne: false,
        ejectionState: 'none',
        grounded: false,
        previousJump: false,
        facing: 1,
        aim: { x: 1, y: 0 },
        cooldowns: { right: 0, left: 0 },
        visible: true,
        dispose: function () {
          if (visualRoot && typeof visualRoot.dispose === 'function') visualRoot.dispose(false, false);
          if (physicsRoot && !physicsRoot.isDisposed()) physicsRoot.dispose(false, true);
        }
      };
    }

    function createPilot() {
      var group = new B.TransformNode('campaign-pilot-visual', scene);
      group.rotation = group.rotation || { x: 0, y: 0, z: 0 };
      var body = B.MeshBuilder.CreateBox('campaign-pilot-body', { width: 0.34, height: 0.52, depth: 0.24 }, scene);
      body.parent = group;
      body.position.y = 0.48;
      var head = B.MeshBuilder.CreateSphere('campaign-pilot-head', { diameter: 0.24, segments: 10 }, scene);
      head.parent = group;
      head.position.y = 0.88;
      var mat = new B.StandardMaterial('campaign-pilot-material', scene);
      mat.diffuseColor = new B.Color3(0.65, 0.72, 0.82);
      mat.emissiveColor = new B.Color3(0, 0, 0);
      body.rotation = body.rotation || { x: 0, y: 0, z: 0 };
      head.rotation = head.rotation || { x: 0, y: 0, z: 0 };
      body.material = mat;
      head.material = mat;
      function makeLimb(name, width, height, depth, x, y) {
        var pivot = new B.TransformNode('campaign-pilot-' + name + '-pivot', scene);
        pivot.parent = group;
        pivot.position.set(x, y, 0);
        pivot.rotation = pivot.rotation || { x: 0, y: 0, z: 0 };
        var mesh = B.MeshBuilder.CreateBox('campaign-pilot-' + name, { width: width, height: height, depth: depth }, scene);
        mesh.parent = pivot;
        mesh.position.y = -height * 0.5;
        mesh.material = mat;
        return pivot;
      }
      var armL = makeLimb('arm-left', 0.13, 0.38, 0.14, -0.25, 0.68);
      var armR = makeLimb('arm-right', 0.13, 0.38, 0.14, 0.25, 0.68);
      var legL = makeLimb('leg-left', 0.15, 0.36, 0.16, -0.10, 0.24);
      var legR = makeLimb('leg-right', 0.15, 0.36, 0.16, 0.10, 0.24);
      var jet = B.MeshBuilder.CreateBox('campaign-pilot-ejection-jet', { width: 0.12, height: 0.34, depth: 0.12 }, scene);
      jet.parent = group;
      jet.position.set(0, 0.12, 0);
      jet.material = mat;
      jet.setEnabled(false);
      try {
        var rig = makeRig({ id: 'campaign-pilot', position: stageSpawn }, group, true);
        rig.physicsRoot.metadata = { campaignActorId: PLAYER_TARGET_ID, campaignStageId: options.stageId || null, campaignKind: 'campaign-player' };
        rig.loadout = null;
        rig.pilotVisual = { group: group, body: body, head: head, material: mat, armL: armL, armR: armR, legL: legL, legR: legR, jet: jet, time: 0, landingTime: null, gaitTime: 0, jumpWasAirborne: false, jumpLandingTime: null, facingAngle: 0, recoilRight: 0, recoilLeft: 0, hitTime: 0, hitDirection: 1, deathTime: null, deathDuration: 0.85, deathDirection: 1, dead: false };
        group.setEnabled(false);
        rig.visible = false;
        return rig;
      } catch (error) {
        group.dispose(false, true);
        throw error;
      }
    }

    function spawnMech(descriptor) {
      var visual;
      if (typeof options.spawnMechVisual === 'function') {
        visual = options.spawnMechVisual(descriptor, { scene: scene });
      } else if (root.MWCampaignVisuals && typeof root.MWCampaignVisuals.createNeutralMech === 'function') {
        visual = root.MWCampaignVisuals.createNeutralMech(descriptor, { stageId: options.stageId || null, stageNumber: options.stageNumber || 1 });
      } else {
        throw new Error('Campaign mech visual adapter is not ready');
      }
      try {
        var rig = makeRig(descriptor, visual && visual.root, false);
        rig.physicsRoot.metadata = Object.assign({}, rig.physicsRoot.metadata || {}, {
          campaignActorId: descriptor.source === 'abandoned' && descriptor.sourceActorId ? descriptor.sourceActorId : PLAYER_TARGET_ID,
          campaignStageId: options.stageId || null,
          campaignKind: descriptor.source === 'abandoned' && descriptor.sourceActorId ? 'neutral-mech' : 'campaign-player'
        });
        if (visual && visual.root) {
          visual.root.metadata = Object.assign({}, visual.root.metadata || {}, rig.physicsRoot.metadata);
        }
        rig.visualHandle = visual;
        sessionRigs.push(rig);
        rig.loadout = descriptor.loadout;
        rig.mechDefinitionId = descriptor.mechDefinitionId;
        return rig;
      } catch (error) {
        if (visual && typeof visual.dispose === 'function') visual.dispose();
        throw error;
      }
    }

    function ensureRig(rig) {
      if (!rig) return null;
      if (rig.physicsRoot) return rig;
      var visualRoot = rig.root || rig;
      var descriptor = {
        id: rig.id || 'campaign-mech',
        position: visualRoot.position || stageSpawn,
        loadout: rig.loadout,
        mechDefinitionId: rig.mechDefinitionId,
        source: rig.source,
        sourceActorId: rig.sourceActorId,
        collisionBounds: rig.campaignCollisionBounds || null,
        hp: rig.hp
      };
      var wrapped = makeRig(descriptor, visualRoot, false);
      wrapped.physicsRoot.metadata = Object.assign({}, wrapped.physicsRoot.metadata || {}, {
        campaignActorId: descriptor.source === 'abandoned' && descriptor.sourceActorId ? descriptor.sourceActorId : PLAYER_TARGET_ID,
        campaignStageId: options.stageId || null,
        campaignKind: descriptor.source === 'abandoned' && descriptor.sourceActorId ? 'neutral-mech' : 'campaign-player'
      });
      if (visualRoot) visualRoot.metadata = Object.assign({}, visualRoot.metadata || {}, wrapped.physicsRoot.metadata);
      Object.keys(rig).forEach(function (key) {
        if (key !== 'root' && key !== 'position' && key !== 'dispose') wrapped[key] = rig[key];
      });
      wrapped.root = visualRoot;
      wrapped.loadout = rig.loadout;
      wrapped.mechDefinitionId = rig.mechDefinitionId;
      wrapped.disposeVisual = rig.dispose;
      return wrapped;
    }

    function transferControl(event) {
      var from = event.from && event.from.physicsRoot ? event.from : (event.from ? ensureRig(event.from) : null);
      var to = event.to && event.to.physicsRoot ? event.to : (event.to ? ensureRig(event.to) : null);
      if (event.toMode === 'pilot' || !to) {
        if (from && from.physicsRoot) {
          var meta = event.meta || {};
          var eject = event.toMode === 'pilot' && meta.action === 'exit' && meta.eject !== false;
          if (eject) {
            var mechPosition = from.physicsRoot.position;
            var mechHalfHeight = from.physicsRoot.ellipsoid ? from.physicsRoot.ellipsoid.y : 0.9;
            var pilotHalfHeight = pilot.physicsRoot.ellipsoid ? pilot.physicsRoot.ellipsoid.y : 0.48;
            pilot.physicsRoot.position.set(
              mechPosition.x,
              mechPosition.y + mechHalfHeight + pilotHalfHeight + 0.08,
              mechPosition.z
            );
            pilot.velocityY = 8.5;
            pilot.ejectionVelocityX = -(Number(from.facing) || 1) * 1.25;
            pilot.isAirborne = true;
            pilot.grounded = false;
            pilot.ejectionState = 'launched';
            if (typeof options.onPilotEjected === 'function') {
              options.onPilotEjected({
                pilot: pilot, mech: from,
                position: pilot.physicsRoot.position.clone(),
                velocity: { x: pilot.ejectionVelocityX, y: pilot.velocityY },
                reason: meta.reason || 'voluntary'
              });
            }
          } else {
            pilot.physicsRoot.position.copyFrom(from.physicsRoot.position);
            pilot.velocityY = 0;
            pilot.ejectionVelocityX = 0;
            pilot.isAirborne = false;
            pilot.grounded = false;
            pilot.ejectionState = 'none';
          }
          if (from !== pilot) from.physicsRoot.setEnabled(false);
        }
        pilot.physicsRoot.position.z = 0;
        pilot.physicsRoot.setEnabled(true);
        pilot.root.setEnabled(true);
        pilot.visible = true;
        if (from && from !== pilot) from.visible = true;
        activeRig = pilot;
      } else {
        if (pilot && pilot.root) pilot.root.setEnabled(false);
        pilot.physicsRoot.setEnabled(false);
        if (from && from !== pilot && from !== to && from.physicsRoot) from.physicsRoot.setEnabled(false);
        to.physicsRoot.setEnabled(true);
        to.visible = true;
        activeRig = to;
      }
      if (event.to && event.to !== to) {
        Object.keys(to).forEach(function (key) { event.to[key] = to[key]; });
        event.to.disposePhysics = to.dispose;
        var originalDispose = event.to.dispose;
        event.to.dispose = function () {
          if (typeof originalDispose === 'function') originalDispose.call(event.to);
          else if (to.root && typeof to.root.dispose === 'function') to.root.dispose(false, false);
          if (to.physicsRoot && !to.physicsRoot.isDisposed()) to.physicsRoot.dispose(false, true);
        };
      }
    }

    function readInput() {
      var x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      var y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      return {
        x: x, y: y, jump: !!keys.Space,
        fireRight: !!keys.KeyJ, fireLeft: !!keys.KeyK, interact: !!keys.KeyE
      };
    }

    function onKeyDown(event) {
      if (!enabled || disposed) return;
      keys[event.code] = true;
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(event.code) >= 0) {
        event.preventDefault();
      }
    }
    function onKeyUp(event) { keys[event.code] = false; }

    function interact() {
      if (!controller) return;
      if (controller.mode === 'mech') {
        controller.exitMech();
        return;
      }
      var nearestRescue = null, rescueDistance = 1.65;
      var nearestCheckpoint = null, checkpointDistance = 1.65;
      var nearestMech = null, mechDistance = 1.65;
      var nearestPickup = null, pickupDistance = 1.65;
      var records = actorFactory.getActors();
      var pilotPosition = actorPosition(pilot);
      if (!pilotPosition) return;
      if (lastCompletedInteractionPosition) {
        var movedSinceInteraction = Math.hypot(
          pilotPosition.x - lastCompletedInteractionPosition.x,
          pilotPosition.y - lastCompletedInteractionPosition.y,
          pilotPosition.z - lastCompletedInteractionPosition.z
        );
        if (movedSinceInteraction <= 1.65) return;
        lastCompletedInteractionPosition = null;
      }
      records.forEach(function (actor) {
        if (!actor) return;
        var p = actorPosition(actor);
        if (!p) return;
        var d = Math.hypot(p.x - pilotPosition.x, p.y - pilotPosition.y, p.z - pilotPosition.z);
        if (actor.campaignKind === 'rescue-target' && actor.rescuable !== false && actor.rescued !== true && d < rescueDistance) {
          rescueDistance = d;
          nearestRescue = actor;
        } else if (actor.campaignKind === 'checkpoint' && actor.activated !== true && d < checkpointDistance) {
          checkpointDistance = d;
          nearestCheckpoint = actor;
        } else if (actor.campaignKind === 'pickup' && actor.collected !== true && d < pickupDistance) {
          pickupDistance = d;
          nearestPickup = actor;
        } else if (actor.campaignKind === 'neutral-mech' && actor.pilotable === true && d < mechDistance) {
          mechDistance = d;
          nearestMech = actor.campaignActorId;
        }
      });
      if (nearestRescue) {
        var rescueId = nearestRescue.campaignActorId;
        lastCompletedInteractionPosition = { x: pilotPosition.x, y: pilotPosition.y, z: pilotPosition.z };
        nearestRescue.rescued = true;
        nearestRescue.rescuable = false;
        var rescueRecord = actorFactory.getActor(rescueId);
        if (rescueRecord && rescueRecord.descriptor) rescueRecord.descriptor.rescued = true;
        [nearestRescue.physicsRoot, nearestRescue.campaignPhysicsRoot, nearestRescue.root].forEach(function (node) {
          if (node && typeof node.setEnabled === 'function') node.setEnabled(false);
        });
        if (typeof options.onRescue === 'function') {
          options.onRescue({ actorId: rescueId, actor: nearestRescue, distance: rescueDistance });
        }
        return;
      }
      if (nearestCheckpoint) {
        lastCompletedInteractionPosition = { x: pilotPosition.x, y: pilotPosition.y, z: pilotPosition.z };
        nearestCheckpoint.activated = true;
        var checkpointRecord = actorFactory.getActor(nearestCheckpoint.campaignActorId);
        if (checkpointRecord && checkpointRecord.descriptor) checkpointRecord.descriptor.activated = true;
        var checkpointPosition = nearestCheckpoint.physicsRoot && nearestCheckpoint.physicsRoot.position
          ? nearestCheckpoint.physicsRoot.position : nearestCheckpoint.root.position;
        if (typeof options.onCheckpointActivated === 'function') {
          options.onCheckpointActivated({
            actorId: nearestCheckpoint.campaignActorId,
            position: { x: checkpointPosition.x, y: checkpointPosition.y, z: Number(checkpointPosition.z) || 0 }
          });
        }
        return;
      }
      if (nearestPickup) {
        var pickupId = nearestPickup.campaignActorId;
        if (pendingPickupClaims[pickupId]) return;
        lastCompletedInteractionPosition = { x: pilotPosition.x, y: pilotPosition.y, z: pilotPosition.z };
        var pickupRecord = actorFactory.getActor(pickupId);
        var pickupEvent = {
          actorId: pickupId,
          rewardId: pickupRecord && pickupRecord.descriptor.rewardId,
          distance: pickupDistance
        };
        if (typeof options.resolvePlayerId === 'function') {
          var resolvedPlayerId = options.resolvePlayerId({ actorId: pickupEvent.actorId, actor: nearestPickup });
          if (typeof resolvedPlayerId === 'string' && resolvedPlayerId.trim()) {
            pickupEvent.playerId = resolvedPlayerId.trim();
          }
        }
        function consumeAcceptedPickup() {
          if (disposed) return false;
          var currentRecord = actorFactory.getActor(pickupId);
          if (!currentRecord || currentRecord.instance !== nearestPickup || nearestPickup.collected === true) return false;
          nearestPickup.collected = true;
          if (currentRecord.descriptor) currentRecord.descriptor.collected = true;
          [nearestPickup.physicsRoot, nearestPickup.campaignPhysicsRoot, nearestPickup.root].forEach(function (node) {
            if (node && typeof node.setEnabled === 'function') node.setEnabled(false);
          });
          return true;
        }
        // A host/network authority may answer asynchronously. Keep the pickup
        // visible until the authoritative claim is accepted.
        var claimResult = typeof options.onPickup === 'function' ? options.onPickup(pickupEvent) : true;
        if (claimResult && typeof claimResult.then === 'function') {
          pendingPickupClaims[pickupId] = true;
          claimResult.then(function (accepted) {
            delete pendingPickupClaims[pickupId];
            if (accepted !== false) consumeAcceptedPickup();
          }, function () {
            delete pendingPickupClaims[pickupId];
          });
          return;
        }
        if (claimResult === false) return;
        consumeAcceptedPickup();
        return;
      }
      if (nearestMech) controller.enterMech(nearestMech);
      else controller.switchToOriginal();
    }

    function damageActor(actorId, amount, source) {
      var record = actorFactory.getActor(actorId);
      if (!record || !record.instance || !record.descriptor || record.descriptor.kind !== 'neutral-mech') {
        return { handled: false, ignored: true, reason: 'unknown-neutral-mech' };
      }
      var rig = record.instance;
      var damage = Number(amount);
      if (!Number.isFinite(damage) || damage <= 0) {
        return { handled: true, ignored: true, reason: 'invalid-damage', actorId: actorId };
      }
      if (record.descriptor.destroyed === true || rig.destroyed === true || !(Number(rig.hp) > 0)) {
        return { handled: true, ignored: true, destroyed: true, health: 0, actorId: actorId };
      }
      var before = Number(rig.hp);
      var health = Math.max(0, before - damage);
      rig.hp = health;
      record.descriptor.hp = health;
      var maxHp = Number(rig.maxHp) > 0 ? Number(rig.maxHp) : Number(record.descriptor.maxHp) || before;
      rig.maxHp = maxHp;
      record.descriptor.maxHp = maxHp;
      // Damage bands are inclusive so a mech changes state exactly at 75/50/30/15 percent HP.
      var healthPercent = maxHp > 0 ? health / maxHp : 0;
      var damageStage = health <= 0 ? 'destroyed' :
        healthPercent <= 0.15 ? 'critical' :
        healthPercent <= 0.30 ? 'severe' :
        healthPercent <= 0.50 ? 'heavy' :
        healthPercent <= 0.75 ? 'damaged' : 'intact';
      var damageEvent = {
        actorId: actorId, actor: rig, damage: before - health, health: health,
        maxHp: maxHp, healthPercent: healthPercent, stage: damageStage, source: source || null
      };
      var visualCallbacks = rig.campaignDamageCallbacks ||
        (rig.visualHandle && rig.visualHandle.campaignDamageCallbacks) || {};
      if (typeof visualCallbacks.onDamage === 'function') visualCallbacks.onDamage(damageEvent);
      if (typeof options.onActorDamaged === 'function') options.onActorDamaged(damageEvent);
      var destroyed = health <= 0;
      var pilotWasInsideDestroyedMech = destroyed && controller &&
        controller.mode === 'mech' && controller.activeRig === rig;
      if (destroyed) {
        rig.destroyed = true;
        rig.pilotable = false;
        record.descriptor.destroyed = true;
        record.descriptor.pilotable = false;
        if (rig.physicsRoot && typeof rig.physicsRoot.setEnabled === 'function') rig.physicsRoot.setEnabled(false);
        if (rig.root && typeof rig.root.setEnabled === 'function') rig.root.setEnabled(false);
        rig.visible = false;
        if (pilotWasInsideDestroyedMech) {
          // Destruction is not a successful ejection: restore the pilot rig, then kill the pilot.
          controller.exitMech({ eject: false, reason: 'mech-destruction' });
          damagePlayer(Math.max(1, Number(pilot.hp) || 1), 'mech-destruction:' + actorId);
        }
        if (typeof visualCallbacks.onDeath === 'function') visualCallbacks.onDeath(damageEvent);
        if (typeof options.onActorDestroyed === 'function') {
          options.onActorDestroyed(damageEvent);
        }
      }
      return {
        handled: true, ignored: false, actorId: actorId, applied: before - health,
        health: health, maxHp: maxHp, healthPercent: healthPercent, stage: damageStage, destroyed: destroyed
      };
    }

    function getPlayerRig() {
      return activeRig || pilot;
    }

    var bossHealthHud = null;
    function isBossEnemy(actor) {
      var definition = actor && (actor.campaignEnemyDefinition || {});
      var visualId = definition.visualId || '';
      return !!(definition.visualConfig && definition.visualConfig.archetype === 'boss') ||
        visualId.indexOf('mw.boss.') === 0;
    }
    function ensureBossHealthHud() {
      if (bossHealthHud || !root.document || !root.document.createElement || !root.document.body) return bossHealthHud;
      var panel = root.document.createElement('div');
      panel.setAttribute('data-mw-campaign-boss-hud', 'true');
      panel.style.position = 'fixed';
      panel.style.left = '50%';
      panel.style.top = '14px';
      panel.style.transform = 'translateX(-50%)';
      panel.style.width = 'min(560px, 72vw)';
      panel.style.zIndex = '10000';
      panel.style.pointerEvents = 'none';
      panel.style.display = 'none';
      panel.style.display = 'flex';
      panel.style.flexDirection = 'column';
      panel.style.gap = '5px';
      root.document.body.appendChild(panel);
      bossHealthHud = { panel: panel, bars: Object.create(null) };
      return bossHealthHud;
    }
    function updateBossHealthBar(actor, health, maxHp) {
      if (!isBossEnemy(actor)) return false;
      var hud = ensureBossHealthHud();
      if (!hud) return false;
      var definition = actor.campaignEnemyDefinition || {};
      var actorId = typeof actor.campaignActorId === 'string' && actor.campaignActorId ?
        actor.campaignActorId : (definition.visualId || definition.name || 'campaign-boss');
      var row = hud.bars[actorId];
      if (!row) {
        var panel = root.document.createElement('div');
        panel.setAttribute('data-mw-campaign-boss-hud-entry', actorId);
        panel.style.padding = '7px 12px 9px';
        panel.style.background = 'rgba(8, 12, 18, 0.88)';
        panel.style.border = '1px solid #64748b';
        panel.style.boxSizing = 'border-box';
        panel.style.display = 'none';
        var label = root.document.createElement('div');
        label.style.color = '#f8fafc';
        label.style.font = 'bold 12px monospace';
        label.style.textAlign = 'center';
        label.style.letterSpacing = '1px';
        label.style.marginBottom = '5px';
        var track = root.document.createElement('div');
        track.style.height = '12px';
        track.style.background = '#27151a';
        track.style.border = '1px solid #cbd5e1';
        var fill = root.document.createElement('div');
        fill.style.height = '100%';
        fill.style.width = '100%';
        fill.style.background = '#dc2626';
        fill.style.transition = 'width 100ms linear';
        track.appendChild(fill);
        panel.appendChild(label);
        panel.appendChild(track);
        hud.panel.appendChild(panel);
        row = hud.bars[actorId] = { panel: panel, label: label, fill: fill };
      }
      var ratio = maxHp > 0 ? Math.max(0, Math.min(1, health / maxHp)) : 0;
      row.label.textContent = (definition.name || 'BOSS').toUpperCase();
      row.fill.style.width = (ratio * 100) + '%';
      row.fill.style.background = ratio <= 0.2 ? '#f97316' : '#dc2626';
      row.panel.style.display = health > 0 ? 'block' : 'none';
      var hasVisibleBoss = Object.keys(hud.bars).some(function (id) {
        return hud.bars[id].panel.style.display !== 'none';
      });
      hud.panel.style.display = hasVisibleBoss ? 'flex' : 'none';
      return true;
    }
    function refreshBossHealthBar(actorId) {
      var record = actorId && actorFactory.getActor(actorId);
      var actor = record && record.instance;
      if (!actor || !isBossEnemy(actor)) return false;
      var definition = record.enemyDefinition || actor.campaignEnemyDefinition || {};
      var maxHp = Number(actor.maxHp) || Number(definition.stats && definition.stats.maxHp) || 0;
      if (!(Number(actor.hp) > 0)) actor.hp = maxHp;
      actor.maxHp = maxHp;
      return updateBossHealthBar(actor, actor.hp, maxHp);
    }
    function initializeBossHealthBar() {
      if (typeof actorFactory.getActors !== 'function') return;
      actorFactory.getActors().forEach(function (actor) {
        if (!actor || actor.campaignKind !== 'enemy' || !isBossEnemy(actor)) return;
        var definition = actor.campaignEnemyDefinition || {};
        var maxHp = Number(actor.maxHp) || Number(definition.stats && definition.stats.maxHp) || 0;
        if (!(Number(actor.hp) > 0)) actor.hp = maxHp;
        actor.maxHp = maxHp;
        updateBossHealthBar(actor, actor.hp, maxHp);
      });
    }
    function disposeBossHealthBar() {
      if (bossHealthHud && bossHealthHud.panel && bossHealthHud.panel.parentNode) {
        bossHealthHud.panel.parentNode.removeChild(bossHealthHud.panel);
      }
      bossHealthHud = null;
    }

    function damageEnemy(actorId, amount, source, hitPosition) {
      if (!enemyAuthority) {
        var request = { targetType: 'enemy', actorId: actorId, damage: Number(amount), source: source || null, hitPosition: hitPosition || null };
        return typeof options.onEnemyDamageRequest === 'function' && options.onEnemyDamageRequest(request)
          ? { handled: true, pending: true, actorId: actorId }
          : { handled: false, ignored: true, reason: 'enemy-authority-is-remote', actorId: actorId };
      }
      var record = actorFactory.getActor(actorId);
      if (!record || record.kind !== 'enemy' || !record.instance) {
        return { handled: false, ignored: true, reason: 'unknown-enemy', actorId: actorId };
      }
      var enemy = record.instance;
      var definition = record.enemyDefinition || enemy.campaignEnemyDefinition || {};
      if (typeof options.canDamageEnemy === 'function' && !options.canDamageEnemy(record, enemy, null)) {
        return { handled: true, ignored: true, reason: 'boss-fight-not-active', health: Number(enemy.hp) || 0, actorId: actorId };
      }
      var stats = definition.stats || {};
      var maxHp = Number(enemy.maxHp) > 0 ? Number(enemy.maxHp) : Number(stats.maxHp);
      if (!Number.isFinite(maxHp) || maxHp <= 0) {
        return { handled: false, ignored: true, reason: 'enemy-health-unconfigured', actorId: actorId };
      }
      if (!Number.isFinite(Number(enemy.hp))) enemy.hp = maxHp;
      enemy.maxHp = maxHp;
      if (record.descriptor.destroyed === true || enemy.destroyed === true || !(enemy.hp > 0)) {
        return { handled: true, ignored: true, destroyed: true, health: 0, actorId: actorId };
      }
      var damage = Number(amount);
      if (!Number.isFinite(damage) || damage <= 0) {
        return { handled: true, ignored: true, reason: 'invalid-damage', health: enemy.hp, actorId: actorId };
      }
      var before = enemy.hp;
      var health = Math.max(0, before - damage);
      enemy.hp = health;
      record.descriptor.hp = health;
      record.descriptor.maxHp = maxHp;
      var healthPercent = health / maxHp;
      var damageStage = health <= 0 ? 'destroyed' :
        healthPercent <= 0.15 ? 'critical' :
        healthPercent <= 0.30 ? 'severe' :
        healthPercent <= 0.50 ? 'heavy' :
        healthPercent <= 0.75 ? 'damaged' : 'intact';
      updateBossHealthBar(enemy, health, maxHp);
      var event = {
        actorId: actorId, actor: enemy, damage: before - health, health: health,
        maxHp: maxHp, healthPercent: healthPercent, stage: damageStage, source: source || null,
        hitPosition: hitPosition && Number.isFinite(hitPosition.x) && Number.isFinite(hitPosition.y)
          ? { x: hitPosition.x, y: hitPosition.y, z: Number(hitPosition.z) || 0 } : null
      };
      var visualCallbacks = enemy.campaignDamageCallbacks || enemy.campaignVisualCallbacks || {};
      if (typeof visualCallbacks.onDamage === 'function') visualCallbacks.onDamage(event);
      if (typeof options.onEnemyDamaged === 'function') options.onEnemyDamaged(event);
      var destroyed = health <= 0;
      if (destroyed) {
        if (definition.human === true) {
          var humanPhysics = enemy.physicsRoot || enemy.campaignPhysicsRoot;
          spawnBloodEffect(enemy, humanPhysics && humanPhysics.ellipsoid ? humanPhysics.ellipsoid.y : 0.78);
        }
        enemy.destroyed = true;
        record.descriptor.destroyed = true;
        if (enemy.physicsRoot && typeof enemy.physicsRoot.setEnabled === 'function') enemy.physicsRoot.setEnabled(false);
        if (enemy.campaignPhysicsRoot && enemy.campaignPhysicsRoot !== enemy.physicsRoot &&
            typeof enemy.campaignPhysicsRoot.setEnabled === 'function') enemy.campaignPhysicsRoot.setEnabled(false);
        if (typeof visualCallbacks.onDeath === 'function') visualCallbacks.onDeath(event);
        if (typeof options.onEnemyDestroyed === 'function') options.onEnemyDestroyed(event);
      }
      return { handled: true, ignored: false, actorId: actorId, applied: before - health, health: health, maxHp: maxHp, destroyed: destroyed };
    }

    function detachEnemyPart(mesh, event) {
      if (!mesh || !mesh.position || typeof mesh.position.x !== 'number') return null;
      var world = typeof mesh.getAbsolutePosition === 'function'
        ? mesh.getAbsolutePosition().clone() : mesh.position.clone();
      if (typeof mesh.setParent === 'function') {
        // Babylon's setParent preserves the complete world transform when detaching.
        mesh.setParent(null);
      } else {
        mesh.parent = null;
        if (typeof mesh.position.copyFrom === 'function') mesh.position.copyFrom(world);
        else { mesh.position.x = world.x; mesh.position.y = world.y; mesh.position.z = world.z; }
      }
      mesh.checkCollisions = true;
      mesh.isPickable = true;
      if (typeof mesh.setEnabled === 'function') mesh.setEnabled(true);
      var dx = event.hitPosition ? world.x - event.hitPosition.x : 0.35;
      var dy = event.hitPosition ? world.y - event.hitPosition.y : 1;
      var dz = event.hitPosition ? world.z - event.hitPosition.z : 0.2;
      var magnitude = Math.hypot(dx, dy, dz) || 1;
      var detached = {
        actorId: event.actorId, partId: event.partId, mesh: mesh,
        vx: dx / magnitude * 2.4, vy: Math.max(1.5, dy / magnitude * 2.4),
        vz: dz / magnitude * 2.4, wx: (Math.random() - 0.5) * 7,
        wy: (Math.random() - 0.5) * 7, wz: (Math.random() - 0.5) * 7,
        gravity: Number(options.detachedPartGravity) > 0 ? Number(options.detachedPartGravity) : 12,
        restitution: Number.isFinite(Number(options.detachedPartRestitution))
          ? Math.max(0, Math.min(0.8, Number(options.detachedPartRestitution))) : 0.28,
        remaining: Number(options.detachedPartLifetime) > 0 ? Number(options.detachedPartLifetime) : 6,
        bounceCount: 0, grounded: false, disposed: false
      };
      detachedParts.push(detached);
      return detached;
    }

    function updateDetachedParts(deltaTime) {
      var dt = Number(deltaTime);
      if (!Number.isFinite(dt) || dt <= 0) return;
      dt = Math.min(dt, 0.25);
      for (var i = detachedParts.length - 1; i >= 0; i--) {
        var part = detachedParts[i];
        var mesh = part.mesh;
        if (!mesh || part.disposed || (typeof mesh.isDisposed === 'function' && mesh.isDisposed())) {
          detachedParts.splice(i, 1);
          continue;
        }
        part.remaining -= dt;
        part.vy -= part.gravity * dt;
        var before = mesh.position.clone();
        var movement = new B.Vector3(part.vx * dt, part.vy * dt, part.vz * dt);
        if (typeof mesh.moveWithCollisions === 'function') mesh.moveWithCollisions(movement);
        else mesh.position.addInPlace
          ? mesh.position.addInPlace(movement)
          : (mesh.position.set(mesh.position.x + movement.x, mesh.position.y + movement.y, mesh.position.z + movement.z));
        var movedX = mesh.position.x - before.x;
        var movedY = mesh.position.y - before.y;
        var movedZ = mesh.position.z - before.z;
        if (Math.abs(movedX - movement.x) > 0.001) {
          part.vx = -part.vx * 0.32;
          part.wy += (part.vz || 0) * 0.12;
        }
        if (Math.abs(movedZ - movement.z) > 0.001) {
          part.vz = -part.vz * 0.32;
          part.wx -= (part.vx || 0) * 0.12;
        }
        if (Math.abs(movedY - movement.y) > 0.001 && movement.y < 0) {
          part.vy = Math.abs(part.vy) * part.restitution;
          part.bounceCount += 1;
        }
        var halfHeight = 0.2;
        if (typeof mesh.getBoundingInfo === 'function') {
          var bounds = mesh.getBoundingInfo();
          if (bounds && bounds.boundingBox && bounds.boundingBox.extendSize) {
            halfHeight = Math.max(0.05, Number(bounds.boundingBox.extendSize.y) || halfHeight);
          }
        }
        var floorY = halfHeight;
        if (mesh.position.y <= floorY) {
          mesh.position.y = floorY;
          if (part.vy < 0) {
            if (Math.abs(part.vy) > 1.25 && part.bounceCount < 3) {
              part.vy = -part.vy * part.restitution;
              part.bounceCount += 1;
            } else {
              part.vy = 0;
              part.grounded = true;
            }
          }
        } else {
          part.grounded = false;
        }
        var friction = part.grounded ? Math.pow(0.055, dt) : Math.pow(0.985, dt);
        part.vx *= friction;
        part.vz *= friction;
        var spinDamping = part.grounded ? Math.pow(0.12, dt) : Math.pow(0.94, dt);
        part.wx *= spinDamping;
        part.wy *= spinDamping;
        part.wz *= spinDamping;
        if (mesh.rotation) {
          mesh.rotation.x += part.wx * dt;
          mesh.rotation.y += part.wy * dt;
          mesh.rotation.z += part.wz * dt;
        }
        if (part.remaining <= 0) {
          part.disposed = true;
          if (typeof mesh.setEnabled === 'function') mesh.setEnabled(false);
          if (typeof mesh.dispose === 'function') mesh.dispose();
          detachedParts.splice(i, 1);
        }
      }
    }

    function damageEnemyPart(actorId, partId, amount, source, hitPosition) {
      if (!enemyAuthority) {
        var request = { targetType: 'enemy-part', actorId: actorId, partId: partId, damage: Number(amount), source: source || null, hitPosition: hitPosition || null };
        return typeof options.onEnemyDamageRequest === 'function' && options.onEnemyDamageRequest(request)
          ? { handled: true, pending: true, actorId: actorId, partId: partId }
          : { handled: false, ignored: true, reason: 'enemy-authority-is-remote', actorId: actorId, partId: partId };
      }
      var record = actorFactory.getActor(actorId);
      if (!record || record.kind !== 'enemy' || !record.instance) {
        return { handled: false, ignored: true, reason: 'unknown-enemy', actorId: actorId, partId: partId };
      }
      var enemy = record.instance;
      if (typeof options.canDamageEnemy === 'function' && !options.canDamageEnemy(record, enemy, partId)) {
        return { handled: true, ignored: true, reason: 'boss-fight-not-active', actorId: actorId, partId: partId, health: 0 };
      }
      var parts = enemy.campaignParts || enemy.parts || {};
      var part = parts[partId];
      if (!part || typeof part !== 'object') {
        return { handled: false, ignored: true, reason: 'unknown-enemy-part', actorId: actorId, partId: partId };
      }
      if (enemy.destroyed === true || record.descriptor.destroyed === true || part.destroyed === true) {
        return { handled: true, ignored: true, destroyed: !!part.destroyed, actorId: actorId, partId: partId, health: 0 };
      }
      var maxHp = Number(part.maxHp);
      if (!(maxHp > 0) || !Number.isFinite(maxHp)) {
        return { handled: true, ignored: true, reason: 'part-health-unconfigured', actorId: actorId, partId: partId };
      }
      if (!Number.isFinite(Number(part.hp))) part.hp = maxHp;
      var damage = Number(amount);
      if (!(damage > 0) || !Number.isFinite(damage)) {
        return { handled: true, ignored: true, reason: 'invalid-damage', actorId: actorId, partId: partId, health: part.hp };
      }
      var before = part.hp;
      part.hp = Math.max(0, before - damage);
      var destroyed = part.hp <= 0;
      var event = {
        actorId: actorId, actor: enemy, partId: partId, part: part,
        damage: before - part.hp, health: part.hp, maxHp: maxHp,
        source: source || null,
        hitPosition: hitPosition && Number.isFinite(hitPosition.x) && Number.isFinite(hitPosition.y)
          ? { x: hitPosition.x, y: hitPosition.y, z: Number(hitPosition.z) || 0 } : null
      };
      var callbacks = enemy.campaignDamageCallbacks || enemy.campaignVisualCallbacks || {};
      if (typeof callbacks.onPartDamage === 'function') callbacks.onPartDamage(event);
      if (typeof part.onDamage === 'function') part.onDamage(event);
      if (destroyed) {
        part.destroyed = true;
        var mesh = part.mesh || part.root || part.node;
        var hitboxProxy = mesh && mesh.metadata && mesh.metadata.campaignPartHitboxProxy;
        if (hitboxProxy) {
          // A detached, destroyed part no longer participates in combat.
          // Dispose the proxy rather than merely disabling it: Babylon ray
          // picking can still visit disabled child meshes in some pick paths.
          hitboxProxy.checkCollisions = false;
          hitboxProxy.isPickable = false;
          if (typeof hitboxProxy.dispose === 'function' &&
              !(typeof hitboxProxy.isDisposed === 'function' && hitboxProxy.isDisposed())) {
            hitboxProxy.dispose();
          }
          if (mesh && mesh.metadata) delete mesh.metadata.campaignPartHitboxProxy;
        }
        var detached = detachEnemyPart(mesh, event);
        if (hitboxProxy) {
          mesh.isPickable = false;
          mesh.checkCollisions = false;
        }
        if (typeof callbacks.onPartDestroyed === 'function') callbacks.onPartDestroyed(event);
        if (detached && typeof callbacks.onPartDetached === 'function') callbacks.onPartDetached(detached);
        if (typeof part.onDestroyed === 'function') part.onDestroyed(event);
        if (part.critical === true || partId === 'core') {
          return damageEnemy(actorId, Number(enemy.hp) > 0 ? Number(enemy.hp) : Number((record.enemyDefinition || {}).stats && record.enemyDefinition.stats.maxHp) || 1,
            source || 'critical-part-destroyed', hitPosition);
        }
      }
      return {
        handled: true, ignored: false, actorId: actorId, partId: partId,
        applied: before - part.hp, health: part.hp, maxHp: maxHp, destroyed: destroyed,
        enemyDestroyed: enemy.destroyed === true
      };
    }

    function damagePlayer(amount, source) {
      var rig = getPlayerRig();
      var damage = Number(amount);
      if (!rig || !Number.isFinite(damage) || damage <= 0) {
        return { handled: true, ignored: true, reason: 'invalid-damage', targetId: PLAYER_TARGET_ID };
      }
      if (playerDefeated || !(Number(rig.hp) > 0)) {
        return { handled: true, ignored: true, defeated: true, health: 0, targetId: PLAYER_TARGET_ID };
      }
      if (controller && controller.mode === 'mech' && rig.source === 'abandoned' && rig.sourceActorId) {
        return damageActor(rig.sourceActorId, damage, source || 'campaign-enemy');
      }
      var before = Number(rig.hp);
      var health = Math.max(0, before - damage);
      rig.hp = health;
      if (controller && controller.mode === 'mech') controller.saveForNextStage();
      var defeated = health <= 0;
      var deathActor = rig;
      if (defeated) {
        playerDefeated = true;
        if (rig !== pilot && controller && controller.mode === 'mech') {
          // A destroyed occupied mech is not an ejection: transfer control without launch, then kill the pilot.
          controller.exitMech({ eject: false, reason: 'mech-destruction' });
          pilot.hp = 0;
          deathActor = pilot;
        }
        if (deathActor === pilot && pilot.pilotVisual) {
          spawnBloodEffect(pilot, pilot.physicsRoot.ellipsoid ? pilot.physicsRoot.ellipsoid.y : 0.48);
          pilot.pilotVisual.deathTime = 0;
          pilot.pilotVisual.deathDirection = pilot.facing || 1;
          pilot.pilotVisual.dead = false;
          pilot.velocityY = 0;
          pilot.ejectionVelocityX = 0;
          pilot.isAirborne = false;
          pilot.grounded = false;
          pilot.ejectionState = 'none';
        }
      }
      if (rig === pilot && rig.pilotVisual && !defeated) {
        rig.pilotVisual.hitTime = 0.26;
        rig.pilotVisual.hitDirection = rig.facing || 1;
      }
      var maxHp = Number(rig.maxHp) > 0 ? Number(rig.maxHp) : before;
      var healthPercent = maxHp > 0 ? health / maxHp : 0;
      var damageStage = defeated ? 'destroyed' :
        healthPercent <= 0.15 ? 'critical' :
        healthPercent <= 0.30 ? 'severe' :
        healthPercent <= 0.50 ? 'heavy' :
        healthPercent <= 0.75 ? 'damaged' : 'intact';
      var event = {
        targetId: PLAYER_TARGET_ID, actor: rig, damage: before - health, health: health,
        maxHp: maxHp, healthPercent: healthPercent, stage: damageStage,
        defeated: defeated, source: source || null,
        deathAnimationDuration: defeated && deathActor === pilot && pilot.pilotVisual ? pilot.pilotVisual.deathDuration : 0,
        deathActor: defeated ? deathActor : null
      };
      var visualCallbacks = rig.campaignDamageCallbacks ||
        (rig.visualHandle && rig.visualHandle.campaignDamageCallbacks) || {};
      if (typeof visualCallbacks.onDamage === 'function') visualCallbacks.onDamage(event);
      if (typeof options.onPlayerDamaged === 'function') options.onPlayerDamaged(event);
      if (defeated && typeof visualCallbacks.onDeath === 'function') visualCallbacks.onDeath(event);
      if (defeated && typeof options.onPlayerDefeated === 'function') options.onPlayerDefeated(event);
      return { handled: true, ignored: false, targetId: PLAYER_TARGET_ID, applied: before - health, health: health, defeated: defeated, deathAnimationDuration: event.deathAnimationDuration, deathActor: event.deathActor };
    }

    function actorPosition(actor) {
      if (!actor) return null;
      var node = actor.physicsRoot || actor.campaignPhysicsRoot || actor.root || actor;
      // Interaction ranges are measured in world space. A visual actor may be
      // nested below translated/rotated scene nodes, so local position is not
      // sufficient when Babylon can provide its absolute position.
      var position = node && typeof node.getAbsolutePosition === 'function'
        ? node.getAbsolutePosition() : (node && node.position);
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
      return { x: position.x, y: position.y, z: Number(position.z) || 0 };
    }

    function findNearestAbandonedMech(position, maxDistance, excludeActorId) {
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
      var limit = maxDistance == null ? Infinity : Number(maxDistance);
      if (!(limit >= 0) || Number.isNaN(limit)) return null;
      var actors = typeof actorFactory.getActors === 'function' ? actorFactory.getActors() : [];
      var nearest = null;
      actors.forEach(function (actor) {
        if (!actor || actor.campaignActorId === excludeActorId || actor.campaignKind !== 'neutral-mech' || actor.pilotable !== true ||
            actor.destroyed === true || !(Number(actor.hp) > 0)) return;
        var record = actorFactory.getActor(actor.campaignActorId);
        if (!record || !record.descriptor || record.descriptor.kind !== 'neutral-mech' ||
            record.descriptor.destroyed === true || record.descriptor.pilotable !== true) return;
        var targetPosition = actorPosition(actor);
        if (!targetPosition) return;
        var distance = Math.hypot(targetPosition.x - position.x, targetPosition.y - position.y, targetPosition.z - position.z);
        if (distance > limit || (nearest && distance >= nearest.distance)) return;
        nearest = {
          actorId: actor.campaignActorId,
          position: targetPosition,
          distance: distance,
          hp: Number(actor.hp),
          maxHp: Number(actor.maxHp) || Number(record.descriptor.maxHp) || null
        };
      });
      return nearest ? Object.freeze(nearest) : null;
    }

    function getCombatTarget(targetActorId) {
      if (targetActorId === PLAYER_TARGET_ID) {
        var rig = getPlayerRig();
        if (!rig || !(Number(rig.hp) > 0) || playerDefeated) return null;
        return { rig: rig, position: actorPosition(rig), hp: Number(rig.hp), maxHp: Number(rig.maxHp) || null };
      }
      var record = actorFactory.getActor(targetActorId);
      if (!record || !record.instance || !record.descriptor || record.descriptor.kind !== 'neutral-mech' ||
          record.descriptor.destroyed === true || record.descriptor.pilotable !== true) return null;
      return { rig: record.instance, position: actorPosition(record.instance), hp: Number(record.instance.hp), maxHp: Number(record.instance.maxHp) || Number(record.descriptor.maxHp) || null };
    }

    function findNearestEnemyTarget(position, maxDistance) {
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
      var limit = maxDistance == null ? Infinity : Number(maxDistance);
      if (!(limit >= 0) || Number.isNaN(limit)) return null;
      var active = getPlayerRig();
      var playerPosition = actorPosition(active);
      var nearest = null;
      if (playerPosition && Number(active.hp) > 0 && !playerDefeated) {
        var playerDistance = Math.hypot(playerPosition.x - position.x, playerPosition.y - position.y, playerPosition.z - position.z);
        if (playerDistance <= limit) nearest = {
          actorId: PLAYER_TARGET_ID, position: playerPosition, distance: playerDistance,
          hp: Number(active.hp), maxHp: Number(active.maxHp) || null
        };
      }
      var excluded = controller && controller.mode === 'mech' && active && active.source === 'abandoned'
        ? active.sourceActorId : null;
      var abandoned = findNearestAbandonedMech(position, limit, excluded);
      if (abandoned && (!nearest || abandoned.distance < nearest.distance)) nearest = abandoned;
      return nearest ? Object.freeze(nearest) : null;
    }

    function createEnemyCombatAdapter(enemyActorId) {
      var enemyRecord = actorFactory.getActor(enemyActorId);
      if (!enemyRecord || enemyRecord.kind !== 'enemy') return null;
      function getEnemyPosition() {
        var current = actorFactory.getActor(enemyActorId);
        return current && current.kind === 'enemy' ? actorPosition(current.instance) : null;
      }
      return Object.freeze({
        findTarget: function (maxDistance) {
          var position = getEnemyPosition();
          return position ? findNearestEnemyTarget(position, maxDistance) : null;
        },
        damageTarget: function (targetActorId, amount) {
          var current = actorFactory.getActor(enemyActorId);
          if (!current || current.kind !== 'enemy') {
            return { handled: false, ignored: true, reason: 'enemy-unavailable' };
          }
          return targetActorId === PLAYER_TARGET_ID
            ? damagePlayer(amount, 'enemy:' + enemyActorId)
            : damageActor(targetActorId, amount, 'enemy:' + enemyActorId);
        },
        attackTarget: function (targetActorId, config) {
          return fireEnemyWeapon(enemyActorId, targetActorId, config || {});
        },
        isWeaponAvailable: function (side) {
          return isEnemyWeaponAvailable(enemyActorId, side);
        }
      });
    }

    function isEnemyWeaponAvailable(enemyActorId, side) {
      var record = actorFactory.getActor(enemyActorId);
      if (!record || record.kind !== 'enemy' || !record.instance ||
          (side !== 'left' && side !== 'right')) return false;
      var enemy = record.instance;
      var definition = record.enemyDefinition || enemy.campaignEnemyDefinition || {};
      if (!definition.weapons || !definition.weapons[side]) return false;
      var maxHp = Number(enemy.maxHp) || Number(definition.stats && definition.stats.maxHp);
      if (maxHp > 0 && Number(enemy.hp) / maxHp <= 0.15) return false;
      var parts = enemy.campaignParts || enemy.parts || {};
      return !Object.keys(parts).some(function (partId) {
        var part = parts[partId];
        return part && typeof part === 'object' && part.weaponSide === side &&
          (part.destroyed === true || Number(part.hp) <= 0);
      });
    }

    function resolveEnemyMuzzlePosition(record, side) {
      var instance = record && record.instance;
      if (!instance) return null;
      var callbacks = instance.campaignWeaponCallbacks;
      if (callbacks && typeof callbacks.getMuzzlePosition === 'function') {
        var supplied = callbacks.getMuzzlePosition(side, instance);
        if (supplied && Number.isFinite(supplied.x) && Number.isFinite(supplied.y)) {
          return { x: supplied.x, y: supplied.y, z: Number(supplied.z) || 0 };
        }
      }
      // A visual weapon adapter is preferred. Until a concrete enemy model
      // supplies one, use the campaign collider as a deterministic safe origin.
      var physics = instance.physicsRoot || instance.campaignPhysicsRoot;
      var position = physics && physics.position
        ? physics.position
        : (instance.root && typeof instance.root.getAbsolutePosition === 'function'
          ? instance.root.getAbsolutePosition() : instance.root && instance.root.position);
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
      var ellipsoid = physics && physics.ellipsoid;
      var halfWidth = ellipsoid && Number(ellipsoid.x) > 0 ? Number(ellipsoid.x) : 0.38;
      var halfHeight = ellipsoid && Number(ellipsoid.y) > 0 ? Number(ellipsoid.y) : 0.78;
      var halfDepth = ellipsoid && Number(ellipsoid.z) > 0 ? Number(ellipsoid.z) : 0.32;
      var facing = Number(instance.facing) < 0 ? -1 : 1;
      return {
        x: position.x + facing * (halfWidth + 0.12),
        y: position.y + halfHeight * 0.2,
        z: (Number(position.z) || 0) + (side === 'left' ? -1 : 1) * halfDepth * 0.25
      };
    }

    function isEnemyWeaponAvailable(enemyActorId, side) {
      var record = actorFactory.getActor(enemyActorId);
      if (!record || record.kind !== 'enemy' || !record.instance || (side !== 'left' && side !== 'right')) return false;
      var definition = record.enemyDefinition || record.instance.campaignEnemyDefinition || {};
      if (!definition.weapons || !definition.weapons[side]) return false;
      var parts = record.instance.campaignParts || record.instance.parts || {};
      var linkedParts = Object.keys(parts).map(function (id) { return parts[id]; }).filter(function (part) {
        return part && typeof part === 'object' && part.weaponSide === side;
      });
      return !linkedParts.some(function (part) { return part.destroyed === true || Number(part.hp) <= 0; });
    }

    function fireEnemyWeapon(enemyActorId, targetActorId, config) {
      var record = actorFactory.getActor(enemyActorId);
      if (!record || record.kind !== 'enemy' || !record.instance) {
        return { handled: false, ignored: true, reason: 'enemy-unavailable' };
      }
      var definition = record.enemyDefinition || record.instance.campaignEnemyDefinition || {};
      var side = config && config.weaponSide || 'right';
      var profile = definition.weapons && definition.weapons[side];
      if (!profile) {
        return { handled: false, ignored: true, reason: 'enemy-weapon-profile-unavailable' };
      }
      if (!isEnemyWeaponAvailable(enemyActorId, side)) {
        return { handled: false, ignored: true, reason: 'enemy-weapon-disabled' };
      }
      var muzzle = resolveEnemyMuzzlePosition(record, side);
      if (!muzzle) {
        return { handled: false, ignored: true, reason: 'enemy-weapon-muzzle-unavailable' };
      }
      var target = getCombatTarget(targetActorId);
      var targetPosition = target && target.position;
      if (!targetPosition) return { handled: false, ignored: true, reason: 'enemy-target-unavailable' };
      var dx = targetPosition.x - muzzle.x;
      var dy = targetPosition.y - muzzle.y;
      var dz = targetPosition.z - (Number(muzzle.z) || 0);
      var distance = Math.hypot(dx, dy, dz);
      if (distance < 0.0001) return { handled: false, ignored: true, reason: 'invalid-aim-vector' };
      var directionX = dx / distance, directionY = dy / distance, directionZ = dz / distance;
      var mesh = B.MeshBuilder.CreateSphere('campaign-enemy-shot-' + (++projectileId), {
        diameter: Number(profile.radius) > 0 ? profile.radius * 2 : 0.12, segments: 8
      }, scene);
      mesh.position.set(muzzle.x, muzzle.y, Number(muzzle.z) || 0);
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      var material = new B.StandardMaterial('campaign-enemy-shot-mat-' + projectileId, scene);
      material.emissiveColor = profile.color ? B.Color3.FromHexString(profile.color) : new B.Color3(1, 0.35, 0.2);
      mesh.material = material;
      var disposedShot = false;
      projectiles.push({
        mesh: mesh, x: muzzle.x, y: muzzle.y, z: Number(muzzle.z) || 0,
        vx: directionX * profile.speed, vy: directionY * profile.speed, vz: directionZ * profile.speed,
        damage: profile.damage, life: Number(profile.life) || 2,
        explosionRadius: Number(profile.explosionRadius || profile.blastRadius) > 0
          ? Number(profile.explosionRadius || profile.blastRadius) : 0,
        explosionDamage: Number(profile.explosionDamage) > 0 ? Number(profile.explosionDamage) : profile.damage,
        explosionFalloff: profile.explosionFalloff === 'constant' ? 'constant' : 'linear',
        source: 'campaign-enemy:' + enemyActorId, targetActorId: targetActorId,
        dispose: function () {
          if (!disposedShot) { disposedShot = true; if (mesh && !mesh.isDisposed()) mesh.dispose(); }
        }
      });
      return { handled: true, projectileId: projectileId, targetActorId: targetActorId };
    }

    var enemyPhysicsRoots = [];

    function registerEnemyPartColliders(actor) {
      if (!actor) return 0;
      var parts = actor.campaignParts || actor.parts || {};
      var registered = 0;
      Object.keys(parts).forEach(function (partId) {
        var part = parts[partId];
        if (!part || typeof part !== 'object') return;
        var mesh = part.mesh || part.root || part.node;
        if (!mesh || !mesh.position || typeof mesh.position.x !== 'number') return;
        var definition = actor.campaignEnemyDefinition || {};
        var partBounds = definition.partCollisionBounds && definition.partCollisionBounds[partId];
        var partHitboxProxy = mesh.metadata && mesh.metadata.campaignPartHitboxProxy;
        if (partBounds) {
          var previousHitboxBounds = partHitboxProxy && partHitboxProxy.metadata && partHitboxProxy.metadata.campaignPartCollisionBounds;
          var hitboxDimensionsChanged = previousHitboxBounds && (
            previousHitboxBounds.size.width !== partBounds.size.width ||
            previousHitboxBounds.size.height !== partBounds.size.height ||
            previousHitboxBounds.size.depth !== partBounds.size.depth
          );
          if (hitboxDimensionsChanged && typeof partHitboxProxy.dispose === 'function') {
            partHitboxProxy.dispose();
            partHitboxProxy = null;
          }
          var partHalfWidth = partBounds.size.width * 0.5;
          var partHalfHeight = partBounds.size.height * 0.5;
          var partHalfDepth = partBounds.size.depth * 0.5;
          if (mesh.ellipsoid && typeof mesh.ellipsoid.set === 'function') {
            mesh.ellipsoid.set(partHalfWidth, partHalfHeight, partHalfDepth);
          } else {
            mesh.ellipsoid = new B.Vector3(partHalfWidth, partHalfHeight, partHalfDepth);
          }
          if (mesh.ellipsoidOffset && typeof mesh.ellipsoidOffset.set === 'function') {
            mesh.ellipsoidOffset.set(partBounds.offset.x, partBounds.offset.y, partBounds.offset.z);
          } else {
            mesh.ellipsoidOffset = new B.Vector3(partBounds.offset.x, partBounds.offset.y, partBounds.offset.z);
          }
          // Projectile raycasts use mesh geometry, not the collision ellipsoid.
          // A child box makes the calibrated dimensions authoritative for hits
          // while inheriting the part's complete parent/rotation/scale transform.
          if (!partHitboxProxy || (typeof partHitboxProxy.isDisposed === 'function' && partHitboxProxy.isDisposed())) {
            partHitboxProxy = B.MeshBuilder.CreateBox('campaign-part-hitbox-' + actor.campaignActorId + '-' + partId, {
              width: partBounds.size.width, height: partBounds.size.height, depth: partBounds.size.depth
            }, scene);
            partHitboxProxy.parent = mesh;
            partHitboxProxy.visibility = 0;
            partHitboxProxy.isVisible = true;
            partHitboxProxy.isPickable = true;
            partHitboxProxy.checkCollisions = true;
          } else {
            if (typeof partHitboxProxy.setParent === 'function') partHitboxProxy.setParent(mesh);
            partHitboxProxy.scaling.set(1, 1, 1);
            partHitboxProxy.position.set(partBounds.offset.x, partBounds.offset.y, partBounds.offset.z);
            if (partHitboxProxy.setEnabled) partHitboxProxy.setEnabled(true);
          }
          partHitboxProxy.position.set(partBounds.offset.x, partBounds.offset.y, partBounds.offset.z);
          if (partHitboxProxy.scaling) partHitboxProxy.scaling.set(1, 1, 1);
          if (typeof partHitboxProxy.getBoundingInfo === 'function' && typeof partHitboxProxy.refreshBoundingInfo === 'function') {
            partHitboxProxy.refreshBoundingInfo();
          }
          partHitboxProxy.metadata = Object.assign({}, partHitboxProxy.metadata || {}, {
            campaignActorId: actor.campaignActorId,
            campaignStageId: actor.campaignStageId || options.stageId || null,
            campaignKind: 'enemy',
            campaignPartId: partId,
            campaignPartCollisionBounds: JSON.parse(JSON.stringify(partBounds)),
            campaignPartHitboxProxy: true
          });
          partHitboxProxy.checkCollisions = true;
          partHitboxProxy.isPickable = true;
        }
        mesh.metadata = Object.assign({}, mesh.metadata || {}, {
          campaignActorId: actor.campaignActorId,
          campaignStageId: actor.campaignStageId || options.stageId || null,
          campaignKind: 'enemy',
          campaignPartId: partId,
          campaignPartCollisionBounds: partBounds ? JSON.parse(JSON.stringify(partBounds)) : null,
          campaignPartHitboxProxy: partHitboxProxy || null
        });
        mesh.checkCollisions = true;
        mesh.isPickable = !partBounds;
        registered += 1;
      });
      return registered;
    }

    function ensureEnemyPhysics(actor) {
      if (!actor) return null;
      registerEnemyPartColliders(actor);
      var existingPhysicsRoot = actor.physicsRoot || actor.campaignPhysicsRoot;
      if (existingPhysicsRoot) {
        var existingBounds = actor.campaignCollisionBounds || null;
        if (existingBounds) {
          var existingHalfWidth = existingBounds.size.width * 0.5;
          var existingHalfHeight = existingBounds.size.height * 0.5;
          var existingHalfDepth = existingBounds.size.depth * 0.5;
          if (existingPhysicsRoot.ellipsoid && typeof existingPhysicsRoot.ellipsoid.set === 'function') {
            existingPhysicsRoot.ellipsoid.set(existingHalfWidth, existingHalfHeight, existingHalfDepth);
          } else {
            existingPhysicsRoot.ellipsoid = new B.Vector3(existingHalfWidth, existingHalfHeight, existingHalfDepth);
          }
          if (existingPhysicsRoot.ellipsoidOffset && typeof existingPhysicsRoot.ellipsoidOffset.set === 'function') {
            existingPhysicsRoot.ellipsoidOffset.set(
              existingBounds.offset.x, existingBounds.offset.y, existingBounds.offset.z
            );
          } else {
            existingPhysicsRoot.ellipsoidOffset = new B.Vector3(
              existingBounds.offset.x, existingBounds.offset.y, existingBounds.offset.z
            );
          }
          existingPhysicsRoot.metadata = Object.assign({}, existingPhysicsRoot.metadata || {}, {
            campaignActorId: actor.campaignActorId,
            campaignStageId: actor.campaignStageId || options.stageId || null,
            campaignKind: 'enemy',
            campaignCollisionBounds: JSON.parse(JSON.stringify(existingBounds))
          });
          actor.campaignCollider = {
            halfWidth: existingHalfWidth, halfHeight: existingHalfHeight, halfDepth: existingHalfDepth
          };
          if (enemyPhysicsRoots.indexOf(existingPhysicsRoot) < 0) enemyPhysicsRoots.push(existingPhysicsRoot);
        }
        return existingPhysicsRoot;
      }
      var visualRoot = actor.root;
      if (!visualRoot || !visualRoot.position || typeof visualRoot.dispose !== 'function') return null;
      var definition = actor.campaignEnemyDefinition || {};
      var stats = definition.stats || {};
      var bounds = actor.campaignCollisionBounds || null;
      var halfWidth = bounds ? bounds.size.width * 0.5 : (Number(stats.colliderHalfWidth) > 0 ? Number(stats.colliderHalfWidth) : 0.38);
      var halfHeight = bounds ? bounds.size.height * 0.5 : (Number(stats.colliderHalfHeight) > 0 ? Number(stats.colliderHalfHeight) : 0.78);
      var halfDepth = bounds ? bounds.size.depth * 0.5 : (Number(stats.colliderHalfDepth) > 0 ? Number(stats.colliderHalfDepth) : 0.32);
      var centerOffset = bounds ? bounds.offset : { x: 0, y: halfHeight, z: 0 };
      var enemyPosition = visualRoot.getAbsolutePosition ? visualRoot.getAbsolutePosition().clone() : visualRoot.position.clone();
      enemyPosition.x += centerOffset.x; enemyPosition.y += centerOffset.y; enemyPosition.z += centerOffset.z;
      var physicsRoot = createCollider('campaign-enemy-collider-' + actor.campaignActorId,
        enemyPosition, halfWidth, halfHeight, halfDepth);
      try {
        attachVisual(physicsRoot, visualRoot, centerOffset, false);
        physicsRoot.metadata = {
          campaignActorId: actor.campaignActorId,
          campaignStageId: actor.campaignStageId || options.stageId || null,
          campaignKind: 'enemy',
          campaignCollisionBounds: bounds ? JSON.parse(JSON.stringify(bounds)) : null
        };
        visualRoot.metadata = Object.assign({}, visualRoot.metadata || {}, physicsRoot.metadata);
        actor.physicsRoot = physicsRoot;
        actor.campaignPhysicsRoot = physicsRoot;
        actor.campaignCollider = { halfWidth: halfWidth, halfHeight: halfHeight, halfDepth: halfDepth };
        actor.facing = Number(actor.facing) < 0 ? -1 : 1;
        enemyPhysicsRoots.push(physicsRoot);
        return physicsRoot;
      } catch (error) {
        if (physicsRoot && !physicsRoot.isDisposed()) physicsRoot.dispose(false, true);
        throw error;
      }
    }

    function createEnemyMovementCallbacks(actor) {
      if (!actor) return null;
      var physics = ensureEnemyPhysics(actor);
      if (!physics || typeof physics.moveWithCollisions !== 'function' || !physics.position) return null;
      var visual = actor.root && actor.root !== physics ? actor.root : null;
      var definition = actor.campaignEnemyDefinition || {};
      var stats = definition.stats || {};
      var patrolPoints = Array.isArray(actor.campaignPatrolPoints) ? actor.campaignPatrolPoints : [];
      if (stats.movementType === 'flying') {
        var minAltitude = Number.isFinite(stats.minAltitude) ? stats.minAltitude : 0.5;
        var maxAltitude = Number.isFinite(stats.maxAltitude) ? stats.maxAltitude : 12;
        if (minAltitude >= maxAltitude) throw new RangeError('Flying enemy minAltitude must be lower than maxAltitude');
        function moveFlyingToward(position, speed, dt) {
          if (!position || !Number.isFinite(position.x) || !Number.isFinite(speed) || speed <= 0 ||
              !Number.isFinite(dt) || dt <= 0) return;
          var dx = position.x - physics.position.x;
          var dy = (Number.isFinite(position.y) ? position.y : physics.position.y) - physics.position.y;
          var dz = Number.isFinite(position.z) ? position.z - physics.position.z : 0;
          var desiredY = Math.max(minAltitude, Math.min(maxAltitude, physics.position.y + dy));
          dy = desiredY - physics.position.y;
          var distance = Math.hypot(dx, dy, dz);
          if (distance < 0.035) return;
          var travel = Math.min(distance, speed * Math.min(0.25, Math.max(0, dt)));
          var scale = travel / distance;
          physics.moveWithCollisions(new B.Vector3(dx * scale, dy * scale, dz * scale));
          actor.facing = Math.abs(dx) > 0.01 ? (dx > 0 ? 1 : -1) : actor.facing;
          actor.grounded = false;
          actor.velocityY = 0;
          if (visual && visual.rotation && Math.abs(dx) > 0.01) visual.rotation.y = dx < 0 ? Math.PI : 0;
        }
        function strafeFlyingAroundTarget(position, preferredRange, speed, dt, direction) {
          if (!position || !Number.isFinite(position.x) || !Number.isFinite(preferredRange) || preferredRange <= 0) return;
          var dx = physics.position.x - position.x;
          var dz = physics.position.z - (Number.isFinite(position.z) ? position.z : physics.position.z);
          var radialLength = Math.hypot(dx, dz);
          if (radialLength < 0.001) { dx = actor.facing || 1; dz = 0; radialLength = 1; }
          var nx = dx / radialLength, nz = dz / radialLength;
          var tangentX = -nz * (Number(direction) < 0 ? -1 : 1);
          var tangentZ = nx * (Number(direction) < 0 ? -1 : 1);
          var correction = Math.max(-1.5, Math.min(1.5, radialLength - preferredRange));
          var targetPoint = {
            x: physics.position.x + tangentX * 1.8 - nx * correction,
            y: Number.isFinite(position.y) ? position.y : physics.position.y,
            z: physics.position.z + tangentZ * 1.8 - nz * correction
          };
          moveFlyingToward(targetPoint, speed, dt);
        }
        function moveFlyingAwayFrom(position, speed, dt) {
          if (!position || !Number.isFinite(position.x) || !Number.isFinite(speed) || speed <= 0 ||
              !Number.isFinite(dt) || dt <= 0) return;
          var dx = physics.position.x - position.x;
          var dy = physics.position.y - (Number.isFinite(position.y) ? position.y : physics.position.y);
          var dz = physics.position.z - (Number.isFinite(position.z) ? position.z : physics.position.z);
          var length = Math.hypot(dx, dy, dz);
          if (length < 0.001) { dx = actor.facing || 1; dy = 0; dz = 0; length = 1; }
          var retreatTarget = {
            x: physics.position.x + dx / length * 2,
            y: Math.max(minAltitude, Math.min(maxAltitude, physics.position.y + dy / length * 2)),
            z: physics.position.z + dz / length * 2
          };
          moveFlyingToward(retreatTarget, speed, dt);
        }
        return {
          updatePhysics: function () { actor.grounded = false; actor.velocityY = 0; },
          moveToward: moveFlyingToward,
          moveAway: moveFlyingAwayFrom,
          strafeAroundTarget: strafeFlyingAroundTarget,
          patrol: function (dt) {
            if (!patrolPoints.length) return;
            var point = patrolPoints[patrolIndex];
            if (!point || !Number.isFinite(point.x)) { patrolIndex = (patrolIndex + 1) % patrolPoints.length; return; }
            if (Math.hypot(point.x - physics.position.x,
              (Number.isFinite(point.y) ? point.y : physics.position.y) - physics.position.y,
              (Number.isFinite(point.z) ? point.z : physics.position.z) - physics.position.z) <= 0.1) {
              patrolIndex = (patrolIndex + 1) % patrolPoints.length;
              point = patrolPoints[patrolIndex];
            }
            if (point) moveFlyingToward(point,
              Number(actor.campaignPatrolSpeed) || Number(stats.moveSpeed) || 1, dt);
          }
        };
      }
      var patrolIndex = 0;
      var gravity = Number(stats.gravity);
      if (!Number.isFinite(gravity) || gravity <= 0) gravity = 15.5;
      var velocityY = Number(actor.velocityY) || 0;
      var halfHeight = physics.ellipsoid && Number(physics.ellipsoid.y) > 0
        ? Number(physics.ellipsoid.y) : (Number(stats.colliderHalfHeight) > 0 ? Number(stats.colliderHalfHeight) : 0.78);
      var halfWidth = physics.ellipsoid && Number(physics.ellipsoid.x) > 0
        ? Number(physics.ellipsoid.x) : (Number(stats.colliderHalfWidth) > 0 ? Number(stats.colliderHalfWidth) : 0.38);
      var stepHeight = Number(stats.maxStepHeight) > 0 ? Number(stats.maxStepHeight) : 0.22;
      var maxDropHeight = Number(stats.maxDropHeight) > 0 ? Number(stats.maxDropHeight) : 0.35;
      function isGrounded() {
        if (typeof scene.pickWithRay !== 'function') return false;
        var origin = physics.position;
        var ray = new B.Ray(new B.Vector3(origin.x, origin.y, origin.z), new B.Vector3(0, -1, 0), halfHeight + 0.12);
        var hit = scene.pickWithRay(ray, function (mesh) {
          return !!mesh && mesh !== physics && mesh.checkCollisions === true &&
            !(mesh.metadata && mesh.metadata.campaignKind === 'enemy') &&
            !(mesh.metadata && mesh.metadata.campaignKind === 'neutral-mech');
        });
        return !!(hit && hit.hit && hit.distance <= halfHeight + 0.10);
      }
      function hasSupportAhead(direction) {
        if (typeof scene.pickWithRay !== 'function') return true;
        var origin = new B.Vector3(
          physics.position.x + direction * (halfWidth + 0.08),
          physics.position.y - halfHeight + stepHeight,
          physics.position.z
        );
        var ray = new B.Ray(origin, new B.Vector3(0, -1, 0), stepHeight + maxDropHeight + 0.12);
        var hit = scene.pickWithRay(ray, function (mesh) {
          return !!mesh && mesh !== physics && mesh.checkCollisions === true &&
            !(mesh.metadata && (mesh.metadata.campaignKind === 'enemy' || mesh.metadata.campaignKind === 'neutral-mech'));
        });
        return !!(hit && hit.hit && hit.distance <= stepHeight + maxDropHeight + 0.10);
      }
      function updatePhysics(dt) {
        if (!Number.isFinite(dt) || dt <= 0) return;
        var onGround = isGrounded();
        if (onGround && velocityY <= 0) velocityY = 0;
        else velocityY -= gravity * Math.min(0.25, dt);
        var beforeY = physics.position.y;
        physics.moveWithCollisions(new B.Vector3(0, velocityY * dt, 0));
        if (physics.position.y <= beforeY && velocityY < 0 && isGrounded()) velocityY = 0;
        actor.velocityY = velocityY;
        actor.grounded = isGrounded();
      }
      var detourOffset = 0;
      var detourDirection = 1;
      function moveAxisZ(amount) {
        var beforeZ = physics.position.z;
        physics.moveWithCollisions(new B.Vector3(0, 0, amount));
        return physics.position.z - beforeZ;
      }
      function moveToward(position, speed, dt) {
        if (!position || !Number.isFinite(position.x) || !Number.isFinite(speed) || speed <= 0 ||
            !Number.isFinite(dt) || dt <= 0) return;
        var pursuit = position;
        var routingToElevator = false;
        var verticalGap = Number(position.y) - physics.position.y;
        var elevatorApi = options.campaignRuntime && options.campaignRuntime.getElevatorState;
        if (Math.abs(verticalGap) > Math.max(0.9, halfHeight * 1.25) && typeof elevatorApi === 'function') {
          var targetFloor = Number(position.y) - halfHeight;
          var candidates = elevatorApi().filter(function (lift) {
            if (!lift || lift.falling || !lift.mesh || lift.mesh.checkCollisions !== true) return false;
            var low = lift.startY + lift.halfHeight - 0.25;
            var high = lift.startY + lift.travelY + lift.halfHeight + 0.25;
            return targetFloor >= low && targetFloor <= high;
          }).map(function (lift) {
            var dxLift = lift.mesh.position.x - physics.position.x;
            var dzLift = lift.mesh.position.z - physics.position.z;
            return { lift: lift, distance: Math.hypot(dxLift, dzLift) };
          }).sort(function (a, b) { return a.distance - b.distance; });
          if (candidates.length) {
            var chosen = candidates[0].lift;
            var liftTop = chosen.mesh.position.y + chosen.halfHeight;
            var footY = physics.position.y - halfHeight;
            var onLift = Math.abs(footY - liftTop) <= 0.28 &&
              Math.abs(physics.position.x - chosen.mesh.position.x) <= chosen.halfWidth + halfWidth * 0.55 &&
              Math.abs(physics.position.z - chosen.mesh.position.z) <= chosen.halfDepth + halfDepth * 0.55;
            if (onLift) return; // Wait for the elevator to carry the enemy to the target level.
            pursuit = { x: chosen.mesh.position.x, y: physics.position.y, z: chosen.mesh.position.z };
            routingToElevator = true;
            var withinLiftFootprint = Math.abs(physics.position.x - chosen.mesh.position.x) <= chosen.halfWidth - halfWidth * 0.15 &&
              Math.abs(physics.position.z - chosen.mesh.position.z) <= chosen.halfDepth - halfDepth * 0.15;
            if (withinLiftFootprint) return; // The lift is not at this floor yet; wait for it to arrive.
          } else {
            return; // No elevator reaches the target floor: do not run into an impossible route.
          }
        }
        var dx = pursuit.x - physics.position.x;
        var direction = dx >= 0 ? 1 : -1;
        if (!routingToElevator && actor.grounded === true && !hasSupportAhead(direction)) return;
        var step = speed * Math.min(0.25, Math.max(0, dt));
        if (Math.abs(dx) >= 0.035) {
          var travel = Math.min(Math.abs(dx), step);
          var beforeX = physics.position.x;
          physics.moveWithCollisions(new B.Vector3(direction * travel, 0, 0));
          var movedX = Math.abs(physics.position.x - beforeX);
          if (movedX + 0.001 < travel) {
            // The direct lane is blocked: probe the 2.5D depth axis and
            // temporarily route around the obstacle without leaving the floor.
            var targetZ = Number.isFinite(pursuit.z) ? pursuit.z : 0;
            var offset = physics.position.z - targetZ;
            if (Math.abs(offset) >= 0.8) detourDirection *= -1;
            var lateral = moveAxisZ(detourDirection * Math.min(step, 0.16));
            if (Math.abs(lateral) < 0.001) {
              detourDirection *= -1;
              lateral = moveAxisZ(detourDirection * Math.min(step, 0.16));
            }
            detourOffset = physics.position.z - targetZ;
          } else if (Math.abs(detourOffset) > 0.01) {
            var returnDirection = targetZDirection(pursuit, physics.position.z);
            moveAxisZ(returnDirection * Math.min(step, Math.abs(detourOffset)));
            detourOffset = physics.position.z - (Number.isFinite(pursuit.z) ? pursuit.z : 0);
            if (Math.abs(detourOffset) <= 0.01) detourOffset = 0;
          }
        } else if (Math.abs(detourOffset) > 0.01) {
          var zDirection = targetZDirection(pursuit, physics.position.z);
          moveAxisZ(zDirection * Math.min(step, Math.abs(detourOffset)));
          detourOffset = physics.position.z - (Number.isFinite(pursuit.z) ? pursuit.z : 0);
          if (Math.abs(detourOffset) <= 0.01) detourOffset = 0;
        }
        actor.facing = direction;
        if (visual && visual.rotation) visual.rotation.y = direction < 0 ? Math.PI : 0;
      }
      function targetZDirection(position, currentZ) {
        var targetZ = Number.isFinite(position.z) ? position.z : 0;
        return targetZ >= currentZ ? 1 : -1;
      }
      var activeBurrowState = null;
      var burrowActorId = actor.campaignActorId || actor.id || null;
      function resolveBurrowSurface(from, to) {
        if (!scene || !Array.isArray(scene.meshes)) return null;
        for (var surfaceIndex = 0; surfaceIndex < scene.meshes.length; surfaceIndex += 1) {
          var mesh = scene.meshes[surfaceIndex];
          var metadata = mesh && mesh.metadata;
          var size = metadata && metadata.campaignGeometrySize;
          if (!metadata || metadata.campaignBurrowable !== true || mesh.checkCollisions !== true ||
              !size || !Number.isFinite(metadata.campaignBurrowDepth) || metadata.campaignBurrowDepth <= 0) continue;
          var halfWidth = size.width / 2, halfDepth = size.depth / 2;
          function inside(point) {
            return point && Math.abs(point.x - mesh.position.x) <= halfWidth &&
              Math.abs((Number(point.z) || 0) - mesh.position.z) <= halfDepth;
          }
          if (inside(from) && inside(to)) return mesh;
        }
        return null;
      }
      return {
        updatePhysics: updatePhysics,
        onSurfaceCollapse: function () {
          var jumpSpeed = Number(stats.jumpSpeed);
          if (Number.isFinite(jumpSpeed) && jumpSpeed > 0) {
            velocityY = jumpSpeed;
            actor.velocityY = jumpSpeed;
            actor.grounded = false;
            actor.campaignSurfaceEscaping = true;
          }
        },
        moveToward: moveToward,
        moveUnderground: actor.campaignBossType === 'metal_worm' ? function (position, speed, dt) {
          var surface = resolveBurrowSurface(physics.position, position);
          if (!surface) return { handled: false, ignored: true, reason: 'no-contiguous-burrowable-surface' };
          activeBurrowState = { actor: actor, surface: surface };
          physics.checkCollisions = false;
          physics.position.y = surface.position.y + surface.metadata.campaignGeometrySize.height / 2 -
            surface.metadata.campaignBurrowDepth;
          actor.grounded = false;
          velocityY = 0;
          actor.velocityY = 0;
          if (visual && typeof visual.setEnabled === 'function') visual.setEnabled(false);
          if (position && Number.isFinite(position.x) && Number.isFinite(speed) && speed > 0 &&
              Number.isFinite(dt) && dt > 0) {
            var undergroundDx = position.x - physics.position.x;
            var undergroundDz = (Number(position.z) || 0) - physics.position.z;
            var undergroundDistance = Math.hypot(undergroundDx, undergroundDz);
            var undergroundStep = Math.min(undergroundDistance, speed * Math.min(0.25, dt));
            if (undergroundDistance > 0.0001) {
              physics.position.x += undergroundDx / undergroundDistance * undergroundStep;
              physics.position.z += undergroundDz / undergroundDistance * undergroundStep;
            }
          }
          return { handled: true, actorId: burrowActorId, surfaceId: surface.metadata.sceneObjectId };
        } : undefined,
        emergeFromLava: actor.campaignBossType === 'metal_worm' ? function () {
          if (!activeBurrowState || activeBurrowState.actor !== actor ||
              !activeBurrowState.surface || activeBurrowState.surface.checkCollisions !== true ||
              !scene || !Array.isArray(scene.meshes)) {
            return { handled: false, ignored: true, reason: 'burrow-surface-unavailable' };
          }
          var activeBurrowSurface = activeBurrowState.surface;
          var surfaceSize = activeBurrowSurface.metadata && activeBurrowSurface.metadata.campaignGeometrySize;
          if (!surfaceSize) return { handled: false, ignored: true, reason: 'burrow-surface-metadata-unavailable' };
          var selectedVent = null;
          var selectedDistance = Infinity;
          for (var ventIndex = 0; ventIndex < scene.meshes.length; ventIndex += 1) {
            var vent = scene.meshes[ventIndex];
            var ventMetadata = vent && vent.metadata;
            var ventSize = ventMetadata && ventMetadata.campaignGeometrySize;
            var ventRadius = ventMetadata && ventMetadata.campaignLavaVentRadius;
            if (!ventMetadata || ventMetadata.campaignLavaVent !== true || vent.checkCollisions !== true ||
                ventMetadata.campaignLavaVentBurrowSurfaceId !== activeBurrowSurface.metadata.sceneObjectId ||
                !ventSize || !Number.isFinite(ventRadius) || ventRadius <= 0) continue;
            var ventWithinBurrowSurface =
              Math.abs(vent.position.x - activeBurrowSurface.position.x) <= surfaceSize.width / 2 &&
              Math.abs(vent.position.z - activeBurrowSurface.position.z) <= surfaceSize.depth / 2;
            if (!ventWithinBurrowSurface) continue;
            var ventDistance = Math.hypot(vent.position.x - physics.position.x, vent.position.z - physics.position.z);
            if (ventDistance <= ventRadius && ventDistance < selectedDistance) {
              selectedVent = vent;
              selectedDistance = ventDistance;
            }
          }
          if (!selectedVent) {
            return { handled: false, ignored: true, reason: 'no-configured-lava-vent-in-range' };
          }
          var selectedVentSize = selectedVent.metadata.campaignGeometrySize;
          physics.position.x = selectedVent.position.x;
          physics.position.z = selectedVent.position.z;
          physics.position.y = selectedVent.position.y + selectedVentSize.height / 2 + halfHeight;
          physics.checkCollisions = true;
          actor.grounded = true;
          velocityY = 0;
          actor.velocityY = 0;
          var ventId = selectedVent.metadata.sceneObjectId || selectedVent.id || null;
          var surfaceId = activeBurrowSurface.metadata.sceneObjectId;
          activeBurrowState = null;
          if (visual && typeof visual.setEnabled === 'function') visual.setEnabled(true);
          return { handled: true, actorId: burrowActorId, surfaceId: surfaceId, ventId: ventId, distance: selectedDistance };
        } : undefined,
        attackUnderground: actor.campaignBossType === 'metal_worm' ? function (targetActorId, config) {
          if (!actor.campaignCombat || typeof actor.campaignCombat.damageTarget !== 'function' ||
              !targetActorId || !config) return { handled: false, ignored: true, reason: 'worm-combat-unavailable' };
          var target = actor.campaignCombat.findTarget(Number(config.detectionRange) || Infinity);
          if (!target || target.actorId !== targetActorId || !target.position) {
            return { handled: false, ignored: true, reason: 'worm-target-unavailable' };
          }
          var attackRange = Number(config.attackRange);
          var distance = Math.hypot(target.position.x - physics.position.x,
            (Number(target.position.y) || 0) - physics.position.y,
            (Number(target.position.z) || 0) - physics.position.z);
          if (!Number.isFinite(attackRange) || attackRange <= 0 || distance > attackRange) {
            return { handled: false, ignored: true, reason: 'worm-target-out-of-range', distance: distance };
          }
          var damage = Number(config.damage);
          var result = actor.campaignCombat.damageTarget(targetActorId, damage);
          var metadata = visual && visual.metadata || physics.metadata || {};
          metadata.campaignBossLastUndergroundAttack = {
            targetActorId: targetActorId, distance: distance, damage: damage,
            handled: !!(result && result.handled), timestamp: Date.now()
          };
          if (visual) visual.metadata = metadata;
          physics.metadata = Object.assign({}, physics.metadata || {}, metadata);
          return result;
        } : undefined,
        attackSurface: actor.campaignBossType === 'metal_worm' ? function (targetActorId, config) {
          if (!actor.campaignCombat || typeof actor.campaignCombat.damageTarget !== 'function' ||
              !targetActorId || !config) return { handled: false, ignored: true, reason: 'worm-combat-unavailable' };
          if (activeBurrowState && activeBurrowState.actor === actor) {
            return { handled: false, ignored: true, reason: 'worm-still-underground' };
          }
          if (physics.checkCollisions !== true || (visual && typeof visual.isEnabled === 'function' && !visual.isEnabled())) {
            return { handled: false, ignored: true, reason: 'worm-not-surface-visible' };
          }
          var target = actor.campaignCombat.findTarget(Number(config.detectionRange) || Infinity);
          if (!target || target.actorId !== targetActorId || !target.position) {
            return { handled: false, ignored: true, reason: 'worm-target-unavailable' };
          }
          var attackRange = Number(config.attackRange);
          var distance = Math.hypot(target.position.x - physics.position.x,
            (Number(target.position.y) || 0) - physics.position.y,
            (Number(target.position.z) || 0) - physics.position.z);
          if (!Number.isFinite(attackRange) || attackRange <= 0 || distance > attackRange) {
            return { handled: false, ignored: true, reason: 'worm-target-out-of-range', distance: distance };
          }
          var damage = Number(config.damage);
          var result = actor.campaignCombat.damageTarget(targetActorId, damage);
          var metadata = Object.assign({}, visual && visual.metadata || physics.metadata || {}, {
            campaignBossLastSurfaceAttack: {
              targetActorId: targetActorId, distance: distance, damage: damage,
              handled: !!(result && result.handled), timestamp: Date.now()
            }
          });
          if (visual) visual.metadata = metadata;
          physics.metadata = Object.assign({}, physics.metadata || {}, metadata);
          return result;
        } : undefined,
        patrol: function (dt) {
          if (!patrolPoints.length) return;
          var point = patrolPoints[patrolIndex];
          if (!point || !Number.isFinite(point.x)) { patrolIndex = (patrolIndex + 1) % patrolPoints.length; return; }
          if (Math.abs(point.x - physics.position.x) <= 0.08) {
            patrolIndex = (patrolIndex + 1) % patrolPoints.length;
            point = patrolPoints[patrolIndex];
          }
          if (point) moveToward(point, Number(actor.campaignPatrolSpeed) || Number(actor.campaignEnemyDefinition && actor.campaignEnemyDefinition.stats && actor.campaignEnemyDefinition.stats.moveSpeed) || 1, dt);
        }
      };
    }

    function bindEnemyCombatAdapters() {
      if (typeof actorFactory.getActors !== 'function') return;
      actorFactory.getActors().forEach(function (actor) {
        if (!actor || actor.campaignKind !== 'enemy' || !actor.campaignActorId) return;
        var adapter = createEnemyCombatAdapter(actor.campaignActorId);
        if (adapter) {
          actor.campaignCombat = adapter;
          actor.createCampaignBehavior = function (config, callbacks) {
            if (!root.MWCampaignEnemyBehavior || typeof root.MWCampaignEnemyBehavior.create !== 'function') {
              throw new Error('Campaign enemy behavior module is not loaded');
            }
            var behavior = root.MWCampaignEnemyBehavior.create({
              combat: adapter,
              config: config,
              callbacks: callbacks || {}
            });
            enemyBehaviors.push(behavior);
            enemyBehaviorByActorId[actor.campaignActorId] = behavior;
            return behavior;
          };
          if (actor.campaignBehaviorConfig) {
            var behaviorConfig = Object.assign({}, actor.campaignBehaviorConfig);
            var movementCallbacks = createEnemyMovementCallbacks(actor);
            var behaviorCallbacks = Object.assign({}, movementCallbacks || {}, actor.campaignBehaviorCallbacks || {});
            var weaponProfile = behaviorConfig.weaponSide && actor.campaignEnemyDefinition &&
              actor.campaignEnemyDefinition.weapons && actor.campaignEnemyDefinition.weapons[behaviorConfig.weaponSide];
            if (weaponProfile) behaviorConfig.attackCooldown = Math.max(behaviorConfig.attackCooldown, weaponProfile.cooldown);
            if (typeof behaviorCallbacks.moveToward === 'function') {
              actor.createCampaignBehavior(behaviorConfig, behaviorCallbacks);
            }
          }
        }
      });
    }

    function removeEnemyActor(actorId) {
      var removed = false;
      // Part hitbox proxies are children of visual part meshes, not the
      // physics root. Dispose them explicitly when the actor leaves the stage.
      if (typeof actorFactory.getActors === 'function') {
        var actorRecord = actorFactory.getActors().find(function (actor) {
          return actor && actor.campaignActorId === actorId;
        });
        var actorParts = actorRecord && (actorRecord.campaignParts || actorRecord.parts) || {};
        Object.keys(actorParts).forEach(function (partId) {
          var part = actorParts[partId];
          var mesh = part && (part.mesh || part.root || part.node);
          var proxy = mesh && mesh.metadata && mesh.metadata.campaignPartHitboxProxy;
          if (proxy && typeof proxy.dispose === 'function' &&
              !(typeof proxy.isDisposed === 'function' && proxy.isDisposed())) {
            proxy.dispose();
            removed = true;
          }
        });
      }
      var behavior = enemyBehaviorByActorId[actorId];
      if (behavior) {
        behavior.dispose();
        delete enemyBehaviorByActorId[actorId];
        var behaviorIndex = enemyBehaviors.indexOf(behavior);
        if (behaviorIndex >= 0) enemyBehaviors.splice(behaviorIndex, 1);
        removed = true;
      }
      for (var i = enemyPhysicsRoots.length - 1; i >= 0; i -= 1) {
        var physicsRoot = enemyPhysicsRoots[i];
        if (!physicsRoot || !physicsRoot.metadata || physicsRoot.metadata.campaignActorId !== actorId) continue;
        if (typeof physicsRoot.isDisposed !== 'function' || !physicsRoot.isDisposed()) physicsRoot.dispose(false, true);
        enemyPhysicsRoots.splice(i, 1);
        removed = true;
      }
      return removed;
    }

    function profileFor(rig, side) {
      var profiles = rig.projectileProfiles || {};
      var profile = profiles[side] || (typeof options.resolveWeaponProfile === 'function'
        ? options.resolveWeaponProfile(rig.loadout, side, rig) : null);
      return profile && Number.isFinite(profile.speed) && Number.isFinite(profile.damage) &&
        Number.isFinite(profile.cooldown) ? profile : null;
    }

    function fire(rig, side) {
      var profile = profileFor(rig, side);
      var maxHp = Number(rig && rig.maxHp);
      if (maxHp > 0 && Number(rig.hp) / maxHp <= 0.15) return false;
      if (!profile || rig.cooldowns[side] > 0) return false;
      rig.cooldowns[side] = Math.max(0.01, profile.cooldown);
      var origin = rig.physicsRoot.position.clone();
      var muzzle = profile.muzzleOffset || { x: 0.52, y: 0.45 };
      origin.x += rig.facing * (Number(muzzle.x) || 0.52);
      origin.y += Number(muzzle.y) || 0.45;
      var mesh = B.MeshBuilder.CreateSphere('campaign-shot-' + (++projectileId), {
        diameter: Number(profile.radius) > 0 ? profile.radius * 2 : 0.12,
        segments: 8
      }, scene);
      mesh.position.copyFrom(origin);
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      var material = new B.StandardMaterial('campaign-shot-mat-' + projectileId, scene);
      material.emissiveColor = profile.color ? B.Color3.FromHexString(profile.color) : new B.Color3(0.25, 0.8, 1);
      mesh.material = material;
      var dir = rig.aim;
      var projectileDisposed = false;
      projectiles.push({
        mesh: mesh, x: origin.x, y: origin.y, z: origin.z,
        vx: dir.x * profile.speed, vy: dir.y * profile.speed, vz: 0,
        damage: profile.damage, life: Number(profile.life) || 2.0,
        explosionRadius: Number(profile.explosionRadius || profile.blastRadius) > 0 ? Number(profile.explosionRadius || profile.blastRadius) : 0,
        explosionDamage: Number(profile.explosionDamage) > 0 ? Number(profile.explosionDamage) : profile.damage,
        explosionFalloff: profile.explosionFalloff === 'constant' ? 'constant' : 'linear',
        source: 'campaign-player', dispose: function () { if (!projectileDisposed) { projectileDisposed = true; mesh.dispose(); } }
      });
      return true;
    }

    function updateProjectiles(dt) {
      for (var i = projectiles.length - 1; i >= 0; i--) {
        var p = projectiles[i];
        var nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + (p.vz || 0) * dt;
        var dx = nx - p.x, dy = ny - p.y, dz = nz - p.z;
        var length = Math.hypot(dx, dy, dz);
        if (length > 0.0001) {
          var ray = new B.Ray(new B.Vector3(p.x, p.y, p.z), new B.Vector3(dx / length, dy / length, dz / length), length + 0.08);
          var hit = scene.pickWithRay(ray, function (m) {
            if (!m || m === p.mesh || m.checkCollisions !== true || !m.metadata) return false;
            if (p.targetActorId && m.metadata.campaignActorId && m.metadata.campaignActorId !== p.targetActorId) return false;
            return !!m.metadata.campaignStageId || !!m.metadata.campaignActorId;
          });
          if (hit && hit.hit && hit.pickedMesh) {
            var handled = false;
            var hitMeta = hit.pickedMesh.metadata || {};
            if (hitMeta.campaignActorId === PLAYER_TARGET_ID && hitMeta.campaignKind === 'campaign-player') {
              handled = !!damagePlayer(p.damage, p.source).handled;
            } else if (hitMeta.campaignActorId && hitMeta.campaignKind === 'neutral-mech') {
              var actorDamage = damageActor(hitMeta.campaignActorId, p.damage, p.source);
              handled = !!actorDamage.handled;
            } else if (hitMeta.campaignActorId && hitMeta.campaignKind === 'enemy') {
              var impactPosition = hit.pickedPoint || (hit.pickedMesh && hit.pickedMesh.getAbsolutePosition && hit.pickedMesh.getAbsolutePosition());
              var enemyDamage = hitMeta.campaignPartId
                ? damageEnemyPart(hitMeta.campaignActorId, hitMeta.campaignPartId, p.damage, p.source, impactPosition)
                : damageEnemy(hitMeta.campaignActorId, p.damage, p.source, impactPosition);
              handled = !!enemyDamage.handled;
            } else if (hitMeta.campaignDebris && options.campaignRuntime &&
                typeof options.campaignRuntime.damageDebris === 'function') {
              var debrisDamage = options.campaignRuntime.damageDebris(hit.pickedMesh, p.damage, p.source);
              handled = !!(debrisDamage && debrisDamage.handled);
            }
            if (!handled && options.campaignRuntime && typeof options.campaignRuntime.handleProjectileCollision === 'function') {
              var impact = options.campaignRuntime.handleProjectileCollision({ mesh: hit.pickedMesh, damage: p.damage, source: p.source, projectile: p });
              handled = !!(impact && impact.handled);
            }
            if (p.explosionRadius > 0 && options.campaignRuntime &&
                typeof options.campaignRuntime.applyAreaDamage === 'function') {
              var blastPoint = hit.pickedPoint ||
                (hit.pickedMesh.getAbsolutePosition && hit.pickedMesh.getAbsolutePosition()) ||
                hit.pickedMesh.position;
              if (blastPoint && ['x', 'y', 'z'].every(function (key) { return Number.isFinite(blastPoint[key]); })) {
                var hitMetadata = hit.pickedMesh.metadata || {};
                p.areaDamageResults = options.campaignRuntime.applyAreaDamage({
                  position: { x: blastPoint.x, y: blastPoint.y, z: blastPoint.z },
                  radius: p.explosionRadius,
                  damage: p.explosionDamage,
                  falloff: p.explosionFalloff,
                  source: p.source + '-blast',
                  excludeIds: hitMetadata.destructible === true && hitMetadata.sceneObjectId
                    ? [hitMetadata.sceneObjectId] : []
                });
              }
            }
            if (!handled && typeof options.onProjectileHit === 'function') options.onProjectileHit(hit.pickedMesh, p);
            p.dispose();
            projectiles.splice(i, 1);
            continue;
          }
          // Directed enemy shots also test their intended actor's collider. This
          // covers runtimes whose ray picker omits actor meshes, without allowing
          // the fallback to pass through a collision that the scene did report.
          if (p.targetActorId && (!hit || !hit.hit)) {
            var resolvedTarget = getCombatTarget(p.targetActorId);
            var targetRig = resolvedTarget && resolvedTarget.rig;
            var targetPosition = resolvedTarget && resolvedTarget.position;
            var targetCollider = targetRig && targetRig.physicsRoot;
            if (targetPosition && targetCollider && targetCollider.ellipsoid) {
              var rx = Math.max(0.01, Number(targetCollider.ellipsoid.x) || 0.42);
              var ry = Math.max(0.01, Number(targetCollider.ellipsoid.y) || 0.92);
              var rz = Math.max(0.01, Number(targetCollider.ellipsoid.z) || 0.32);
              var segmentX = nx - p.x, segmentY = ny - p.y, segmentZ = nz - p.z;
              var segmentLengthSq = segmentX * segmentX + segmentY * segmentY + segmentZ * segmentZ;
              var t = segmentLengthSq > 0
                ? Math.max(0, Math.min(1, ((targetPosition.x - p.x) * segmentX +
                    (targetPosition.y - p.y) * segmentY + (targetPosition.z - p.z) * segmentZ) / segmentLengthSq)) : 0;
              var nearestX = p.x + segmentX * t;
              var nearestY = p.y + segmentY * t;
              var nearestZ = p.z + segmentZ * t;
              var normalizedX = (nearestX - targetPosition.x) / rx;
              var normalizedY = (nearestY - targetPosition.y) / ry;
              var normalizedZ = (nearestZ - targetPosition.z) / rz;
              if (normalizedX * normalizedX + normalizedY * normalizedY + normalizedZ * normalizedZ <= 1) {
                if (p.targetActorId === PLAYER_TARGET_ID) damagePlayer(p.damage, p.source);
                else damageActor(p.targetActorId, p.damage, p.source);
                p.dispose();
                projectiles.splice(i, 1);
                continue;
              }
            }
          }
        }
        p.x = nx; p.y = ny; p.z = nz; p.life -= dt;
        p.mesh.position.set(nx, ny, nz);
        if (p.life <= 0) { p.dispose(); projectiles.splice(i, 1); }
      }
    }

    function grounded(rig) {
      var pos = rig.physicsRoot.position;
      var half = rig.physicsRoot.ellipsoid.y;
      var ray = new B.Ray(new B.Vector3(pos.x, pos.y, pos.z), new B.Vector3(0, -1, 0), half + 0.12);
      var hit = scene.pickWithRay(ray, function (m) {
        return !!m && m !== rig.physicsRoot && m.checkCollisions === true &&
          !(m.metadata && m.metadata.campaignKind === 'neutral-mech');
      });
      return !!(hit && hit.hit && hit.distance <= half + 0.10);
    }

    function stepRig(rig, dt) {
      if (!rig || !rig.physicsRoot || !rig.physicsRoot.isEnabled()) return;
      if (rig === pilot && rig.pilotVisual && rig.pilotVisual.deathTime !== null) {
        var deathVisual = rig.pilotVisual;
        deathVisual.deathTime = Math.min(deathVisual.deathDuration, deathVisual.deathTime + dt);
        var deathProgress = Math.max(0, Math.min(1, deathVisual.deathTime / deathVisual.deathDuration));
        var deathEase = deathProgress * deathProgress * (3 - 2 * deathProgress);
        var deathSide = deathVisual.deathDirection || 1;
        deathVisual.group.rotation.z = -deathSide * 1.05 * deathEase;
        deathVisual.body.rotation.z = -deathSide * 0.22 * deathEase;
        deathVisual.head.rotation.z = deathSide * 0.18 * deathEase;
        deathVisual.armL.rotation.z = -0.18 - 0.72 * deathEase;
        deathVisual.armR.rotation.z = 0.18 + 0.72 * deathEase;
        deathVisual.legL.rotation.z = 0.22 + 0.58 * deathEase;
        deathVisual.legR.rotation.z = -0.22 + 0.42 * deathEase;
        deathVisual.jet.setEnabled(false);
        if (deathVisual.material && deathVisual.material.emissiveColor) {
          var deathFlash = Math.max(0, 1 - deathProgress * 1.4) * 0.28;
          if (typeof deathVisual.material.emissiveColor.set === 'function') {
            deathVisual.material.emissiveColor.set(deathFlash, deathFlash * 0.18, deathFlash * 0.18);
          } else {
            deathVisual.material.emissiveColor.r = deathFlash;
            deathVisual.material.emissiveColor.g = deathFlash * 0.18;
            deathVisual.material.emissiveColor.b = deathFlash * 0.18;
          }
        }
        if (deathProgress >= 1) deathVisual.dead = true;
        return;
      }
      var input = rig.pendingInput || emptyInput();
      var pos = rig.physicsRoot.position;
      if (input.x) rig.facing = input.x > 0 ? 1 : -1;
      if (Math.abs(input.x) + Math.abs(input.y) > 0.01) {
        var ax = Math.abs(input.x) > 0.01 ? input.x : rig.facing * 0.05;
        var len = Math.hypot(ax, input.y) || 1;
        rig.aim = { x: ax / len, y: input.y / len };
      }
      var onGround = grounded(rig);
      if (rig.canJump && input.jump && !rig.previousJump && onGround) rig.velocityY = rig.jumpSpeed;
      rig.previousJump = input.jump;
      rig.velocityY += rig.gravity * dt;
      var beforeY = pos.y;
      var impulseX = Number(rig.ejectionVelocityX) || 0;
      var mobilityMultiplier = defenseConsequences['reduce-mobility'] ? 0.55 : 1;
      rig.physicsRoot.moveWithCollisions(new B.Vector3(input.x * rig.moveSpeed * mobilityMultiplier * dt + impulseX * dt, rig.velocityY * dt, 0));
      rig.ejectionVelocityX = impulseX * Math.exp(-4 * dt);
      if (Math.abs(rig.ejectionVelocityX) < 0.05) rig.ejectionVelocityX = 0;
      if (pos.y <= beforeY && rig.velocityY < 0 && grounded(rig)) rig.velocityY = 0;
      rig.grounded = grounded(rig);
      if (rig.grounded && rig.velocityY <= 0) {
        rig.velocityY = 0;
        rig.isAirborne = false;
        if (rig.ejectionState === 'launched') rig.ejectionState = 'landed';
      } else if (!rig.grounded && rig.isAirborne) {
        rig.ejectionState = 'airborne';
      }
      if (rig === pilot && rig.pilotVisual) {
        var visual = rig.pilotVisual;
        visual.time += dt;
        var airbornePose = rig.ejectionState === 'launched' || rig.ejectionState === 'airborne';
        var landingPose = rig.ejectionState === 'landed';
        if (airbornePose) visual.landingTime = null;
        if (landingPose && visual.landingTime === null) visual.landingTime = 0;
        if (landingPose) visual.landingTime += dt;
        var recovery = landingPose ? Math.max(0, Math.min(1, (visual.landingTime - 0.18) / 0.72)) : 1;
        recovery = recovery * recovery * (3 - 2 * recovery);
        var impactBlend = landingPose ? 1 - recovery : 0;
        if (landingPose && visual.landingTime >= 0.9 && rig.grounded) {
          rig.ejectionState = 'none';
          landingPose = false;
          impactBlend = 0;
        }
        var normalJump = !rig.grounded && rig.velocityY > 0 && rig.ejectionState === 'none';
        if (normalJump) {
          visual.jumpWasAirborne = true;
          visual.jumpLandingTime = null;
        } else if (rig.grounded && visual.jumpWasAirborne) {
          visual.jumpWasAirborne = false;
          visual.jumpLandingTime = 0;
        }
        if (visual.jumpLandingTime !== null) {
          visual.jumpLandingTime += dt;
          if (visual.jumpLandingTime >= 0.24) visual.jumpLandingTime = null;
        }
        var jumpImpact = visual.jumpLandingTime === null ? 0 : Math.max(0, 1 - visual.jumpLandingTime / 0.24);
        var moving = rig.grounded && Math.abs(input.x) > 0.05 && !landingPose;
        var gaitRate = Math.abs(input.x) > 0.75 ? 13 : 8;
        if (moving) visual.gaitTime += dt * gaitRate;
        var gait = moving ? Math.sin(visual.gaitTime) * (gaitRate > 10 ? 0.88 : 0.56) : 0;
        var flutter = Math.sin(visual.time * 13) * 0.045 * (airbornePose ? 1 : 0);
        var landingArm = -0.62 * impactBlend - 0.34 * jumpImpact;
        var landingLeg = -0.72 * impactBlend - 0.46 * jumpImpact;
        var landingTilt = 0.10 * impactBlend + 0.06 * jumpImpact;
        visual.hitTime = Math.max(0, visual.hitTime - dt);
        var hitBlend = visual.hitTime > 0 ? Math.sin((visual.hitTime / 0.26) * Math.PI) : 0;
        visual.recoilRight = Math.max(0, visual.recoilRight - dt);
        visual.recoilLeft = Math.max(0, visual.recoilLeft - dt);
        var recoilRight = visual.recoilRight > 0 ? visual.recoilRight / 0.14 : 0;
        var recoilLeft = visual.recoilLeft > 0 ? visual.recoilLeft / 0.14 : 0;
        var facingTarget = rig.facing < 0 ? Math.PI : 0;
        var facingDelta = ((facingTarget - visual.facingAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        visual.facingAngle += facingDelta * Math.min(1, dt * 14);
        visual.group.rotation.y = visual.facingAngle;
        var aimTilt = Math.max(-0.32, Math.min(0.32, (Number(rig.aim.y) || 0) * 0.32));
        var jumpArm = normalJump ? -0.30 : 0;
        var jumpLeg = normalJump ? 0.30 : 0;
        visual.group.rotation.z = airbornePose ? -Math.max(-0.22, Math.min(0.22, rig.velocityY * 0.018)) : landingTilt + (moving ? Math.sin(visual.gaitTime * 2) * 0.018 : 0) - hitBlend * 0.20 * visual.hitDirection;
        visual.armL.rotation.z = airbornePose ? -0.92 + flutter : landingPose ? landingArm : normalJump ? jumpArm : gait * 0.48 + aimTilt - recoilLeft * 0.72 + hitBlend * 0.58;
        visual.armR.rotation.z = airbornePose ? 0.92 - flutter : landingPose ? -landingArm : normalJump ? -jumpArm : -gait * 0.48 + aimTilt - recoilRight * 0.72 - hitBlend * 0.58;
        if (visual.material && visual.material.emissiveColor) {
          var flash = hitBlend * 0.42;
          if (typeof visual.material.emissiveColor.set === 'function') {
            visual.material.emissiveColor.set(flash, flash * 0.72, flash * 0.72);
          } else {
            visual.material.emissiveColor.r = flash;
            visual.material.emissiveColor.g = flash * 0.72;
            visual.material.emissiveColor.b = flash * 0.72;
          }
        }
        visual.legL.rotation.z = airbornePose ? 0.52 + flutter * 0.5 : landingPose ? landingLeg : normalJump ? jumpLeg : gait;
        visual.legR.rotation.z = airbornePose ? -0.52 - flutter * 0.5 : landingPose ? landingLeg : normalJump ? -jumpLeg : -gait;
        visual.jet.setEnabled(airbornePose);
        visual.jet.scaling.y = airbornePose ? 0.85 + Math.abs(Math.sin(visual.time * 22)) * 0.45 : 0.01;
      }
      rig.cooldowns.right = Math.max(0, rig.cooldowns.right - dt);
      rig.cooldowns.left = Math.max(0, rig.cooldowns.left - dt);
      if (input.fireRight && fire(rig, 'right') && rig.pilotVisual) rig.pilotVisual.recoilRight = 0.14;
      if (input.fireLeft && fire(rig, 'left') && rig.pilotVisual) rig.pilotVisual.recoilLeft = 0.14;
    }

    function adapters() {
      return {
        spawnOriginal: function (saved) {
          if (saved.mechDefinitionId === originalMech.mechDefinitionId && originalRig) return originalRig;
          var descriptor = {
            id: saved.source === 'abandoned' ? 'campaign-restored-abandoned-mech' : 'campaign-player-mech',
            mechDefinitionId: saved.mechDefinitionId,
            loadout: saved.loadout, position: stageSpawn, source: saved.source || 'original',
            sourceActorId: saved.sourceActorId || null, hp: saved.hp
          };
          var rig = spawnMech(descriptor);
          rig.hp = Number.isFinite(saved.hp) ? saved.hp : rig.hp;
          if (saved.mechDefinitionId === originalMech.mechDefinitionId && saved.source !== 'abandoned') originalRig = rig;
          return rig;
        },
        transferControl: transferControl,
        captureRig: function (rig) { return { hp: rig.hp, maxHp: rig.maxHp }; },
        onMechExited: function (rig, saved) {
          if (!rig || rig.source !== 'abandoned' || !rig.sourceActorId) return;
          var record = actorFactory.getActor(rig.sourceActorId);
          if (!record || !record.descriptor || record.instance !== rig) return;
          var physics = rig.physicsRoot;
          var halfHeight = physics && physics.ellipsoid ? physics.ellipsoid.y : 0;
          var position = physics && physics.position;
          record.descriptor.loadout = JSON.parse(JSON.stringify(rig.loadout || saved.loadout));
          record.descriptor.mechDefinitionId = rig.mechDefinitionId;
          record.descriptor.source = 'abandoned';
          record.descriptor.sourceActorId = rig.sourceActorId;
          record.descriptor.hp = Number.isFinite(rig.hp) ? rig.hp : saved.hp;
          record.descriptor.maxHp = Number.isFinite(rig.maxHp) ? rig.maxHp : saved.maxHp;
          if (position) {
            record.descriptor.position = {
              x: position.x,
              y: position.y - halfHeight,
              z: position.z
            };
          }
          rig.loadout = JSON.parse(JSON.stringify(record.descriptor.loadout));
        },
        driveMech: function (rig, input) { rig.pendingInput = input; },
        drivePilot: function (_pilot, input) { pilot.pendingInput = input; },
        stepMech: stepRig,
        stepPilot: stepRig,
        getOriginalState: function () { return originalMech; },
        resolveWeaponProfile: options.resolveWeaponProfile
      };
    }

    controller = root.MWCampaignPlayerController.create({
      mechState: mechState, originalMech: originalMech, actors: actorFactory, pilot: pilot,
      adapters: adapters()
    });

    function carryRiderOnMovingSurfaces(displacements) {
      if (!activeRig || !activeRig.physicsRoot || !Array.isArray(displacements)) return;
      var physics = activeRig.physicsRoot;
      var position = physics.position;
      var halfHeight = physics.ellipsoid ? physics.ellipsoid.y : 0;
      var halfWidth = physics.ellipsoid ? physics.ellipsoid.x : 0;
      var halfDepth = physics.ellipsoid ? physics.ellipsoid.z : 0;
      var wasGrounded = activeRig.grounded || grounded(activeRig);
      if (!wasGrounded) return;
      displacements.forEach(function (surface) {
        if (!surface || !surface.mesh) return;
        var dx = Number(surface.deltaX) || 0;
        var dy = Number(surface.deltaY) || 0;
        var dz = Number(surface.deltaZ) || 0;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 0.000001) return;
        var previousX = Number.isFinite(surface.previousX) ? surface.previousX : surface.mesh.position.x;
        var previousY = Number.isFinite(surface.previousY) ? surface.previousY : surface.mesh.position.y - dy;
        var previousZ = Number.isFinite(surface.previousZ) ? surface.previousZ : surface.mesh.position.z;
        var footY = position.y - halfHeight;
        var previousTop = previousY + surface.halfHeight;
        var overlapsX = Math.abs(position.x - previousX) <= surface.halfWidth + halfWidth;
        var overlapsZ = Math.abs(position.z - previousZ) <= surface.halfDepth + halfDepth;
        if (overlapsX && overlapsZ && Math.abs(footY - previousTop) <= 0.2) {
          if (typeof physics.moveWithCollisions === 'function') {
            physics.moveWithCollisions(new B.Vector3(dx, dy, dz));
          } else {
            position.x += dx;
            position.y += dy;
            position.z += dz;
          }
          activeRig.velocityY = 0;
          activeRig.grounded = true;
        }
      });
    }

    function carryEnemiesOnMovingSurfaces(displacements) {
      if (!Array.isArray(displacements) || typeof actorFactory.getActors !== 'function') return;
      var enemies = actorFactory.getActors().filter(function (actor) {
        return actor && actor.campaignKind === 'enemy' && actor.destroyed !== true && actor.hp !== 0;
      });
      enemies.forEach(function (actor) {
        var physics = ensureEnemyPhysics(actor);
        if (!physics || !physics.position || typeof physics.moveWithCollisions !== 'function') return;
        var half = physics.ellipsoid || actor.campaignCollider || {};
        var halfWidth = Number(half.x != null ? half.x : half.halfWidth) || 0.38;
        var halfHeight = Number(half.y != null ? half.y : half.halfHeight) || 0.78;
        var halfDepth = Number(half.z != null ? half.z : half.halfDepth) || 0.32;
        var riding = false;
        var wasCollapsing = actor.campaignSurfaceCollapsing === true;
        displacements.forEach(function (surface) {
          if (!surface || !surface.mesh) return;
          var dx = Number(surface.deltaX) || 0;
          var dy = Number(surface.deltaY) || 0;
          var dz = Number(surface.deltaZ) || 0;
          var previousX = Number.isFinite(surface.previousX) ? surface.previousX : surface.mesh.position.x - dx;
          var previousY = Number.isFinite(surface.previousY) ? surface.previousY : surface.mesh.position.y - dy;
          var previousZ = Number.isFinite(surface.previousZ) ? surface.previousZ : surface.mesh.position.z - dz;
          var footY = physics.position.y - halfHeight;
          var previousTop = previousY + (Number(surface.halfHeight) || 0);
          var overlapsX = Math.abs(physics.position.x - previousX) <= (Number(surface.halfWidth) || 0) + halfWidth;
          var overlapsZ = Math.abs(physics.position.z - previousZ) <= (Number(surface.halfDepth) || 0) + halfDepth;
          if (!overlapsX || !overlapsZ || Math.abs(footY - previousTop) > 0.22) return;
          riding = true;
          actor.campaignRidingSurfaceId = surface.id || surface.mesh.name || null;
          actor.campaignSurfaceCollapsing = surface.collapsing === true;
          if (surface.collapsing === true) {
            if (!wasCollapsing && typeof actor.campaignOnSurfaceCollapse === 'function') {
              actor.campaignOnSurfaceCollapse(surface);
            }
            // Enemies without an authored jump impulse stay on the falling platform
            // and naturally fall with it until its collider is removed.
            if (actor.campaignSurfaceEscaping === true) return;
          }
          if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 0.000001) {
            physics.moveWithCollisions(new B.Vector3(dx, dy, dz));
            actor.velocityY = 0;
            actor.grounded = true;
          }
        });
        if (!riding) {
          actor.campaignRidingSurfaceId = null;
          actor.campaignSurfaceCollapsing = false;
          actor.campaignSurfaceEscaping = false;
        }
      });
    }

    var debrisEnemyContacts = Object.create(null);

    function collideDebrisWithEnemies() {
      if (!options.campaignRuntime || typeof options.campaignRuntime.getDebrisState !== 'function' ||
          typeof actorFactory.getActors !== 'function') return;
      var pieces = options.campaignRuntime.getDebrisState();
      var enemies = actorFactory.getActors().filter(function (actor) {
        return actor && actor.campaignKind === 'enemy' && actor.destroyed !== true && actor.hp !== 0;
      });
      var activeContacts = Object.create(null);
      pieces.forEach(function (piece) {
        if (!piece || !piece.mesh || piece.health <= 0) return;
        var speed = Math.hypot(piece.vx || 0, piece.vy || 0, piece.vz || 0);
        if (speed < 1.8) return;
        var p = piece.mesh.position;
        enemies.forEach(function (enemy) {
          var physics = ensureEnemyPhysics(enemy);
          if (!physics || !physics.position || !physics.ellipsoid || !physics.isEnabled()) return;
          var e = physics.position;
          var half = physics.ellipsoid;
          var overlaps = Math.abs(p.x - e.x) <= piece.halfWidth + half.x &&
            Math.abs(p.y - e.y) <= piece.halfHeight + half.y &&
            Math.abs(p.z - e.z) <= piece.halfDepth + half.z;
          var key = piece.id + ':' + enemy.campaignActorId;
          if (!overlaps) return;
          activeContacts[key] = true;
          if (debrisEnemyContacts[key]) return;
          debrisEnemyContacts[key] = true;
          var impactDamage = Math.max(1, Math.min(18, Math.round((speed - 1.2) * 2.2)));
          damageEnemy(enemy.campaignActorId, impactDamage, 'campaign-debris:' + piece.id, {
            x: p.x, y: p.y, z: p.z
          });
          var horizontal = Math.hypot(piece.vx || 0, piece.vz || 0);
          if (horizontal > 0.1 && typeof physics.moveWithCollisions === 'function') {
            var impulse = Math.min(0.42, horizontal * 0.035);
            physics.moveWithCollisions(new B.Vector3(
              (piece.vx / horizontal) * impulse, Math.min(0.12, Math.abs(piece.vy || 0) * 0.012),
              (piece.vz / horizontal) * impulse
            ));
          }
        });
      });
      Object.keys(debrisEnemyContacts).forEach(function (key) {
        if (!activeContacts[key]) delete debrisEnemyContacts[key];
      });
    }

    function update(dt) {
      if (!enabled || disposed) return;
      var elevatorDeltas = options.campaignRuntime && typeof options.campaignRuntime.update === 'function'
        ? options.campaignRuntime.update(dt) : [];
      carryRiderOnMovingSurfaces(elevatorDeltas);
      carryEnemiesOnMovingSurfaces(elevatorDeltas);
      var input = playerDefeated || defenseConsequences['disable-command'] ? emptyInput() : readInput();
      if (!playerDefeated && input.interact && !lastInput.interact) interact();
      lastInput = input;
      controller.applyInput(input);
      if (activeRig && options.campaignRuntime && typeof options.campaignRuntime.pushDebris === 'function' &&
          (input.x !== 0 || input.y !== 0)) {
        var pushPhysics = activeRig.physicsRoot;
        var pushEllipsoid = pushPhysics && pushPhysics.ellipsoid;
        options.campaignRuntime.pushDebris({
          position: { x: pushPhysics.position.x, y: pushPhysics.position.y, z: pushPhysics.position.z },
          direction: { x: input.x, z: input.y },
          radius: Math.max(pushEllipsoid ? pushEllipsoid.x : 0.6, pushEllipsoid ? pushEllipsoid.z : 0.6),
          halfHeight: pushEllipsoid ? pushEllipsoid.y : 0.8,
          strength: Math.min(4, Math.hypot(input.x, input.y) * 2.5)
        });
      }
      controller.step(dt);
      updateProjectiles(dt);
      collideDebrisWithEnemies();
      updateDetachedParts(dt);
      updateBloodEffects(dt);
      if (enemyAuthority) enemyBehaviors.forEach(function (behavior) { behavior.update(dt); });
      if (activeRig && options.camera && typeof options.camera.setTarget === 'function') {
        var target = new B.Vector3(activeRig.physicsRoot.position.x, activeRig.physicsRoot.position.y + 0.5, 0);
        options.camera.setTarget(target);
        if (cameraOffset && options.camera.position) {
          options.camera.position.copyFrom(target.add(cameraOffset));
        }
      }
      if (activeRig && typeof options.animateRig === 'function') options.animateRig(activeRig, lastInput, dt);
    }
    function setDefenseConsequence(effect, active) {
      if (['disable-command', 'disable-support', 'reduce-mobility', 'critical-core'].indexOf(effect) < 0) {
        throw new TypeError('Unsupported campaign defense consequence: ' + effect);
      }
      if (active) defenseConsequences[effect] = true;
      else delete defenseConsequences[effect];
      if (effect === 'disable-command' && active) {
        Object.keys(keys).forEach(function (key) { keys[key] = false; });
        lastInput = emptyInput();
        if (controller && typeof controller.applyInput === 'function') controller.applyInput(emptyInput());
      }
      return true;
    }
    function getDefenseConsequences() {
      return Object.keys(defenseConsequences).filter(function (effect) { return defenseConsequences[effect]; });
    }
    function setEnabled(value) {
      enabled = !!value;
      if (!enabled) {
        Object.keys(keys).forEach(function (key) { keys[key] = false; });
        lastInput = emptyInput();
      }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      enabled = false;
      disposeBossHealthBar();
      if (root.removeEventListener) {
        root.removeEventListener('keydown', onKeyDown);
        root.removeEventListener('keyup', onKeyUp);
      }
      var saveError = null;
      try { controller.saveForNextStage(); } catch (error) { saveError = error; }
      projectiles.forEach(function (p) { p.dispose(); });
      projectiles.length = 0;
      detachedParts.forEach(function (part) {
        if (part.mesh && typeof part.mesh.dispose === 'function' &&
            !(typeof part.mesh.isDisposed === 'function' && part.mesh.isDisposed())) part.mesh.dispose();
      });
      detachedParts.length = 0;
      bloodEffects.forEach(function (effect) {
        effect.droplets.forEach(function (drop) { if (drop.mesh && !drop.mesh.isDisposed()) drop.mesh.dispose(); });
        if (effect.puddle && !effect.puddle.isDisposed()) effect.puddle.dispose();
        if (effect.material && typeof effect.material.dispose === 'function') effect.material.dispose();
      });
      bloodEffects.length = 0;
      Object.keys(remotePlayerVisuals).forEach(function (id) { removeRemotePlayer(id); });
      enemyBehaviors.forEach(function (behavior) { behavior.dispose(); });
      enemyBehaviors.length = 0;
      enemyPhysicsRoots.forEach(function (physicsRoot) {
        if (physicsRoot && typeof physicsRoot.isDisposed === 'function' && !physicsRoot.isDisposed()) physicsRoot.dispose(false, true);
      });
      enemyPhysicsRoots.length = 0;
      sessionRigs.forEach(function (rig) { if (rig && typeof rig.dispose === 'function') rig.dispose(); });
      sessionRigs.length = 0;
      if (pilot && pilot.dispose) pilot.dispose();
      if (saveError) throw saveError;
    }

    if (root.addEventListener) {
      root.addEventListener('keydown', onKeyDown);
      root.addEventListener('keyup', onKeyUp);
    }
    if (options.autoStart !== false) {
      try { controller.initialize(); }
      catch (error) { dispose(); throw error; }
    }
    bindEnemyCombatAdapters();
    initializeBossHealthBar();
    return Object.freeze({
      controller: controller,
      update: update,
      setEnabled: setEnabled,
      setDefenseConsequence: setDefenseConsequence,
      getDefenseConsequences: getDefenseConsequences,
      saveForNextStage: function () { return controller.saveForNextStage(); },
      damageActor: damageActor,
      damageEnemy: damageEnemy,
      damageEnemyPart: damageEnemyPart,
      refreshBossHealthBar: refreshBossHealthBar,
      getDetachedParts: function () { return detachedParts.slice(); },
      getBloodEffects: function () { return bloodEffects.map(function (effect) { return { puddle: effect.puddle, droplets: effect.droplets.map(function (drop) { return drop.mesh; }) }; }); },
      getProjectiles: function () { return projectiles.slice(); },
      damagePlayer: damagePlayer,
      respawnAt: function (position) {
        if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) {
          throw new TypeError('Campaign respawn position must contain finite XYZ coordinates');
        }
        if (controller.mode === 'mech') controller.exitMech({ eject: false, reason: 'checkpoint-respawn' });
        pilot.physicsRoot.position.set(position.x, position.y + (pilot.physicsRoot.ellipsoid ? pilot.physicsRoot.ellipsoid.y : 0.48), position.z);
        pilot.physicsRoot.setEnabled(true);
        pilot.root.setEnabled(true);
        pilot.visible = true;
        pilot.hp = pilot.maxHp;
        pilot.velocityY = 0;
        pilot.ejectionVelocityX = 0;
        pilot.isAirborne = false;
        pilot.grounded = false;
        pilot.ejectionState = 'none';
        pilot.pilotVisual.dead = false;
        pilot.pilotVisual.deathTime = null;
        pilot.pilotVisual.hitTime = 0;
        playerDefeated = false;
        activeRig = pilot;
        if (options.camera && typeof options.camera.setTarget === 'function') {
          options.camera.setTarget(new B.Vector3(position.x, position.y + 0.5, position.z));
        }
        return { respawned: true, position: { x: position.x, y: position.y, z: position.z }, health: pilot.hp };
      },
      findNearestAbandonedMech: findNearestAbandonedMech,
      findNearestEnemyTarget: findNearestEnemyTarget,
      playerTargetId: PLAYER_TARGET_ID,
      createEnemyCombatAdapter: createEnemyCombatAdapter,
      removeEnemyActor: removeEnemyActor,
      setEnemyAuthority: function (value) {
        enemyAuthority = value !== false;
        return enemyAuthority;
      },
      getNetworkSnapshot: function (playerId) {
        if (typeof playerId !== 'string' || !playerId.trim()) throw new TypeError('Network player ID is required');
        var rig = getPlayerRig();
        var physics = rig && rig.physicsRoot;
        var position = physics && physics.position;
        if (!position || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(position[key]); })) {
          throw new Error('Active campaign player has no valid network position');
        }
        var player = {
          playerId: playerId,
          position: { x: position.x, y: position.y, z: position.z },
          velocityY: Number.isFinite(rig.velocityY) ? rig.velocityY : 0,
          facing: rig.facing === -1 ? -1 : 1,
          hp: Number.isFinite(rig.hp) ? rig.hp : 0,
          maxHp: Number.isFinite(rig.maxHp) ? rig.maxHp : 0,
          mode: controller && controller.mode === 'pilot' ? 'pilot' : 'mech',
          mechDefinitionId: rig.mechDefinitionId || (rig.loadout && rig.loadout.mechDefinitionId) || null,
          loadout: controller && controller.mode === 'mech' && rig.loadout ? JSON.parse(JSON.stringify(rig.loadout)) : null,
          defeated: playerDefeated
        };
        var enemies = typeof actorFactory.getActors === 'function' ? actorFactory.getActors().filter(function (actor) {
          return actor && actor.campaignKind === 'enemy' && actor.campaignActorId;
        }).map(function (actor) {
          var enemyPhysics = ensureEnemyPhysics(actor);
          var p = enemyPhysics && enemyPhysics.position;
          if (!p || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(p[key]); })) return null;
          var actorRecord = actorFactory.getActor(actor.campaignActorId);
          var spawnPosition = actorRecord && actorRecord.descriptor && actorRecord.descriptor.position;
          var bossType = actor.campaignBossType;
          var bossNode = actor.root || actor.physicsRoot;
          var bossMetadata = bossNode && bossNode.metadata || {};
          var bossPhase = bossMetadata.campaignBossPhase;
          var bossPhaseIndex = bossMetadata.campaignBossPhaseIndex;
          var bossLastAttack = bossMetadata.campaignBossLastAttack;
          var bossAttackIndex = Number.isInteger(bossMetadata.campaignBossAttackIndex)
            ? bossMetadata.campaignBossAttackIndex
            : (bossLastAttack && Number.isInteger(bossLastAttack.attackIndex) ? bossLastAttack.attackIndex : 0);
          var bossState = ['metal_worm', 'flyer_mech'].indexOf(bossType) >= 0 &&
            typeof bossPhase === 'string' && Number.isInteger(bossPhaseIndex) && bossPhaseIndex >= 0
            ? {
              type: bossType, phase: bossPhase, phaseIndex: bossPhaseIndex,
              attackIndex: bossAttackIndex,
              lastAttack: bossLastAttack && Number.isInteger(bossLastAttack.attackIndex) &&
                typeof bossLastAttack.targetId === 'string' && Number.isFinite(bossLastAttack.damage) &&
                bossLastAttack.damage > 0
                ? {
                  attackIndex: bossLastAttack.attackIndex, targetId: bossLastAttack.targetId,
                  damage: bossLastAttack.damage, phaseType: bossLastAttack.phaseType,
                  attackType: bossLastAttack.attackType || null
                } : null
            } : null;
          var networkEnemy = {
            actorId: actor.campaignActorId,
            enemyDefinitionId: actorRecord && actorRecord.descriptor && actorRecord.descriptor.enemyDefinitionId || null,
            spawnPosition: spawnPosition && ['x', 'y', 'z'].every(function (key) { return Number.isFinite(spawnPosition[key]); })
              ? { x: spawnPosition.x, y: spawnPosition.y, z: spawnPosition.z }
              : { x: p.x, y: p.y, z: p.z },
            position: { x: p.x, y: p.y, z: p.z },
            hp: Number.isFinite(actor.hp) ? actor.hp : null,
            maxHp: Number.isFinite(actor.maxHp) ? actor.maxHp : null,
            facing: actor.facing === -1 ? -1 : 1,
            destroyed: actor.destroyed === true,
            parts: actor.campaignParts || actor.parts || {}
          };
          if (bossState) networkEnemy.boss = bossState;
          return networkEnemy;
        }).filter(Boolean) : [];
        return { player: player, enemies: enemies };
      },
      applyRemotePlayerState: applyRemotePlayerState,
      removeRemotePlayer: removeRemotePlayer,
      applyNetworkEnemyState: function (state) {
        if (!state || typeof state.actorId !== 'string' ||
            !state.position || !['x', 'y', 'z'].every(function (key) { return Number.isFinite(state.position[key]); })) return false;
        var record = actorFactory.getActor(state.actorId);
        if (!record || record.kind !== 'enemy' || !record.instance) return false;
        var enemy = record.instance;
        var physics = ensureEnemyPhysics(enemy);
        if (!physics || !physics.position) return false;
        physics.position.set(state.position.x, state.position.y, state.position.z);
        if (Number.isFinite(state.hp)) enemy.hp = Math.max(0, state.hp);
        if (Number.isFinite(state.maxHp)) enemy.maxHp = Math.max(0, state.maxHp);
        if (isBossEnemy(enemy) && Number.isFinite(enemy.hp) && Number.isFinite(enemy.maxHp)) {
          updateBossHealthBar(enemy, enemy.hp, enemy.maxHp);
        }
        if (state.facing === -1 || state.facing === 1) enemy.facing = state.facing;
        var parts = enemy.campaignParts || enemy.parts || {};
        Object.keys(state.parts || {}).forEach(function (partId) {
          var part = parts[partId];
          var partState = state.parts[partId];
          if (!part || !partState) return;
          if (Number.isFinite(partState.hp)) part.hp = partState.hp;
          if (Number.isFinite(partState.maxHp)) part.maxHp = partState.maxHp;
          part.destroyed = partState.destroyed === true;
          if (part.destroyed) {
            var partNode = part.mesh || part.root || part.node;
            if (partNode && typeof partNode.setEnabled === 'function') partNode.setEnabled(false);
          }
        });
        enemy.destroyed = state.destroyed === true;
        record.descriptor.destroyed = enemy.destroyed;
        if (state.boss && state.boss.type === enemy.campaignBossType) {
          var bossMetadata = Object.assign({}, enemy.root && enemy.root.metadata || {}, {
            campaignBossPhase: state.boss.phase,
            campaignBossPhaseIndex: state.boss.phaseIndex,
            campaignBossAttackIndex: state.boss.attackIndex
          });
          if (enemy.root) enemy.root.metadata = bossMetadata;
          physics.metadata = Object.assign({}, physics.metadata || {}, bossMetadata);
          var bossCallbacks = enemy.campaignBossVisualCallbacks || {};
          var priorPhaseIndex = Number.isInteger(enemy.campaignNetworkBossPhaseIndex)
            ? enemy.campaignNetworkBossPhaseIndex : -1;
          if (state.boss.phaseIndex > priorPhaseIndex) {
            enemy.campaignNetworkBossPhaseIndex = state.boss.phaseIndex;
            if (typeof bossCallbacks.onPhase === 'function') bossCallbacks.onPhase({
              bossType: state.boss.type, actorId: state.actorId,
              phaseType: state.boss.phase, phaseIndex: state.boss.phaseIndex,
              networkReplicated: true
            });
          }
          var lastAttack = state.boss.lastAttack;
          var priorAttackIndex = Number.isInteger(enemy.campaignNetworkBossAttackIndex)
            ? enemy.campaignNetworkBossAttackIndex : 0;
          if (lastAttack && lastAttack.attackIndex > priorAttackIndex) {
            enemy.campaignNetworkBossAttackIndex = lastAttack.attackIndex;
            if (typeof bossCallbacks.onAttack === 'function') bossCallbacks.onAttack({
              bossType: state.boss.type, actorId: state.actorId,
              attackIndex: lastAttack.attackIndex, targetId: lastAttack.targetId,
              damage: lastAttack.damage, phaseType: lastAttack.phaseType,
              attackType: lastAttack.attackType, networkReplicated: true
            });
          }
        }
        if (enemy.destroyed) {
          if (typeof physics.setEnabled === 'function') physics.setEnabled(false);
          if (enemy.root && typeof enemy.root.setEnabled === 'function') enemy.root.setEnabled(false);
        }
        return true;
      },
      createEnemyBehavior: function (enemyActorId, config, callbacks) {
        var record = actorFactory.getActor(enemyActorId);
        if (!record || record.kind !== 'enemy') return null;
        if (!root.MWCampaignEnemyBehavior || typeof root.MWCampaignEnemyBehavior.create !== 'function') {
          throw new Error('Campaign enemy behavior module is not loaded');
        }
        var suppliedConfig = Object.assign({}, config || {});
        var behaviorProfile = suppliedConfig.behaviorProfile || {};
        delete suppliedConfig.behaviorProfile;
        var normalizedConfig = Object.assign({}, behaviorProfile, suppliedConfig);
        if (!normalizedConfig.weaponSide && normalizedConfig.attackStyle &&
            ['close-burst', 'ranged-volley'].indexOf(normalizedConfig.attackStyle) >= 0) {
          normalizedConfig.weaponSide = 'right';
        }
        var enemyRecord = actorFactory.getActor(enemyActorId);
        var weaponProfile = normalizedConfig.weaponSide && enemyRecord && enemyRecord.enemyDefinition &&
          enemyRecord.enemyDefinition.weapons && enemyRecord.enemyDefinition.weapons[normalizedConfig.weaponSide];
        if (weaponProfile) normalizedConfig.attackCooldown = Math.max(normalizedConfig.attackCooldown || 0, weaponProfile.cooldown);
        var movementCallbacks = createEnemyMovementCallbacks(enemyRecord.instance);
        if (movementCallbacks && typeof movementCallbacks.onSurfaceCollapse === 'function') {
          enemyRecord.instance.campaignOnSurfaceCollapse = movementCallbacks.onSurfaceCollapse;
        }
        var behaviorCallbacks = Object.assign({}, movementCallbacks || {},
          enemyRecord.instance.campaignBehaviorCallbacks || {}, callbacks || {});
        if (enemyRecord.instance.campaignBossType === 'metal_worm') {
          var wormVisualCallbacks = enemyRecord.instance.campaignBossVisualCallbacks ||
            enemyRecord.instance.campaignBehaviorCallbacks || {};
          var suppliedWormPhaseCallback = behaviorCallbacks.onAttackPhase;
          var suppliedWormAttackCallback = behaviorCallbacks.onAttack;
          var wormAttackIndex = 0;
          var wormPhaseIndex = 0;
          behaviorCallbacks.onAttackPhase = function (event) {
            var phaseEvent = Object.assign({}, event, {
              bossType: 'metal_worm', actorId: enemyActorId, phaseIndex: wormPhaseIndex++
            });
            [enemyRecord.instance.root, enemyRecord.instance.physicsRoot].forEach(function (node) {
              if (!node || typeof node !== 'object') return;
              node.metadata = Object.assign({}, node.metadata || {}, {
                campaignBossPhase: phaseEvent.phaseType,
                campaignBossPhaseIndex: phaseEvent.phaseIndex
              });
            });
            if (typeof wormVisualCallbacks.onPhase === 'function') wormVisualCallbacks.onPhase(phaseEvent);
            if (typeof suppliedWormPhaseCallback === 'function' &&
                suppliedWormPhaseCallback !== wormVisualCallbacks.onPhase) suppliedWormPhaseCallback(phaseEvent);
          };
          behaviorCallbacks.onAttack = function (event) {
            wormAttackIndex += 1;
            var attackEvent = Object.assign({}, event, {
              bossType: 'metal_worm', actorId: enemyActorId, attackIndex: wormAttackIndex,
              phaseType: event && event.phaseType || (enemyRecord.instance.root && enemyRecord.instance.root.metadata
                ? enemyRecord.instance.root.metadata.campaignBossPhase || 'subterranean' : 'subterranean')
            });
            [enemyRecord.instance.root, enemyRecord.instance.physicsRoot].forEach(function (node) {
              if (!node || typeof node !== 'object') return;
              node.metadata = Object.assign({}, node.metadata || {}, { campaignBossLastAttack: attackEvent });
            });
            if (typeof wormVisualCallbacks.onAttack === 'function') wormVisualCallbacks.onAttack(attackEvent);
            if (typeof suppliedWormAttackCallback === 'function' &&
                suppliedWormAttackCallback !== wormVisualCallbacks.onAttack) suppliedWormAttackCallback(attackEvent);
          };
        }
        if (enemyRecord.instance.campaignBossType === 'flyer_mech') {
          var bossVisualCallbacks = enemyRecord.instance.campaignBossVisualCallbacks ||
            enemyRecord.instance.campaignBehaviorCallbacks || {};
          var configuredVulnerablePhases = Array.isArray(normalizedConfig.vulnerablePhases)
            ? normalizedConfig.vulnerablePhases.slice() : null;
          [enemyRecord.instance.root, enemyRecord.instance.physicsRoot].forEach(function (node) {
            if (!node || typeof node !== 'object') return;
            node.metadata = Object.assign({}, node.metadata || {});
            if (configuredVulnerablePhases) {
              node.metadata.campaignBossVulnerable = configuredVulnerablePhases.indexOf('sweep') >= 0;
            }
          });
          var suppliedBossPhaseCallback = behaviorCallbacks.onAttackPhase;
          var suppliedBossAttackCallback = behaviorCallbacks.onAttack;
          var bossAttackIndex = 0;
          behaviorCallbacks.onAttackPhase = function (event) {
            var phaseEvent = Object.assign({}, event, {
              bossType: 'flyer_mech',
              actorId: enemyActorId
            });
            [enemyRecord.instance.root, enemyRecord.instance.physicsRoot].forEach(function (node) {
              if (!node || typeof node !== 'object') return;
              node.metadata = Object.assign({}, node.metadata || {}, {
                campaignBossPhase: phaseEvent.phaseType,
                campaignBossPhaseIndex: phaseEvent.phase,
                campaignBossAttackDirection: phaseEvent.direction,
                campaignBossVulnerable: configuredVulnerablePhases
                  ? configuredVulnerablePhases.indexOf(phaseEvent.phaseType) >= 0 : true
              });
            });
            if (typeof bossVisualCallbacks.onPhase === 'function') bossVisualCallbacks.onPhase(phaseEvent);
            if (typeof suppliedBossPhaseCallback === 'function' &&
                suppliedBossPhaseCallback !== bossVisualCallbacks.onPhase) suppliedBossPhaseCallback(phaseEvent);
          };
          behaviorCallbacks.onAttack = function (event) {
            bossAttackIndex += 1;
            var attackEvent = Object.assign({}, event, {
              bossType: 'flyer_mech',
              actorId: enemyActorId,
              attackIndex: bossAttackIndex,
              phaseType: enemyRecord.instance.root && enemyRecord.instance.root.metadata
                ? enemyRecord.instance.root.metadata.campaignBossPhase || 'sweep' : 'sweep',
              weaponSide: normalizedConfig.weaponSide || null,
              projectileId: event && event.result && event.result.projectileId || null
            });
            [enemyRecord.instance.root, enemyRecord.instance.physicsRoot].forEach(function (node) {
              if (!node || typeof node !== 'object') return;
              node.metadata = Object.assign({}, node.metadata || {}, {
                campaignBossAttackIndex: bossAttackIndex,
                campaignBossLastAttack: attackEvent
              });
            });
            if (typeof bossVisualCallbacks.onAttack === 'function') bossVisualCallbacks.onAttack(attackEvent);
            if (attackEvent.projectileId !== null && event && event.result && event.result.handled === true &&
                typeof bossVisualCallbacks.onProjectile === 'function') {
              bossVisualCallbacks.onProjectile(Object.assign({}, attackEvent, {
                projectileSpawned: true
              }));
            }
            if (typeof suppliedBossAttackCallback === 'function' &&
                suppliedBossAttackCallback !== bossVisualCallbacks.onAttack) suppliedBossAttackCallback(attackEvent);
          };
        }
        var behavior = root.MWCampaignEnemyBehavior.create({
          combat: createEnemyCombatAdapter(enemyActorId),
          config: normalizedConfig,
          callbacks: behaviorCallbacks
        });
        enemyBehaviors.push(behavior);
        enemyBehaviorByActorId[enemyActorId] = behavior;
        enemyRecord.instance.campaignCombat = createEnemyCombatAdapter(enemyActorId);
        return behavior;
      },
      dispose: dispose,
      get activeRig() { return activeRig; },
      get pilot() { return pilot; },
      get enabled() { return enabled; }
    });
  }

  root.MWCampaignGameplay = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
