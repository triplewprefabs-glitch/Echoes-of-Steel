(function (root) {
  'use strict';

  var STAGES = Object.freeze([
    Object.freeze({ id: 'intact', minRatio: 0.75, effects: Object.freeze([]) }),
    Object.freeze({ id: 'damaged', minRatio: 0.50, effects: Object.freeze(['impact-marks', 'darkened-hull']) }),
    Object.freeze({ id: 'critical', minRatio: 0.25, effects: Object.freeze(['impact-marks', 'darkened-hull', 'smoke']) }),
    Object.freeze({ id: 'severe', minRatio: 0.000001, effects: Object.freeze(['impact-marks', 'darkened-hull', 'smoke', 'fire']) }),
    Object.freeze({ id: 'destroyed', minRatio: 0, effects: Object.freeze(['wreckage', 'fire', 'smoke']) })
  ]);

  function create(options) {
    options = options || {};
    var maxHealth = Number(options.maxHealth);
    if (!Number.isFinite(maxHealth) || maxHealth <= 0) {
      throw new TypeError('ship damage adapter requires positive maxHealth');
    }
    var current = Object.freeze({
      id: 'intact', ratio: 1, health: maxHealth, maxHealth: maxHealth,
      effects: STAGES[0].effects
    });
    var disposed = false;
    var sectors = Object.create(null);
    var sectorConsequences = ["disable-command","disable-support","reduce-mobility","critical-core"];
    (Array.isArray(options.sectors) ? options.sectors : []).forEach(function (sector) {
      if (!sector || typeof sector.id !== 'string' || !sector.id || sectors[sector.id]) {
        throw new TypeError('ship damage sectors require unique non-empty ids');
      }
      var sectorMax = Number.isFinite(sector.maxHealth) && sector.maxHealth > 0 ? sector.maxHealth :
        (Number.isFinite(sector.health) && sector.health > 0 ? sector.health : maxHealth);
      var sectorHealth = Number.isFinite(sector.health) ? Math.max(0, Math.min(sectorMax, sector.health)) : sectorMax;
      var sectorRatio = sectorHealth / sectorMax;
      var sectorStage = resolveStage(sectorRatio);
      var consequences = Array.isArray(sector.consequences) ? sector.consequences.slice() : [];
      if (consequences.some(function (effect, index) {
        return sectorConsequences.indexOf(effect) < 0 || consequences.indexOf(effect) !== index;
      })) throw new TypeError('sector consequences contain an unsupported or duplicate effect');
      sectors[sector.id] = {
        id: sector.id, health: sectorHealth, maxHealth: sectorMax,
        ratio: sectorRatio, stage: sectorStage.id, consequences: consequences
      };
    });

    function resolveStage(ratio) {
      if (ratio <= 0) return STAGES[4];
      if (ratio <= 0.25) return STAGES[3];
      if (ratio <= 0.50) return STAGES[2];
      if (ratio <= 0.75) return STAGES[1];
      return STAGES[0];
    }

    function update(event) {
      if (disposed) return getSnapshot();
      event = event || {};
      var max = Number.isFinite(event.maxHealth) && event.maxHealth > 0 ? event.maxHealth : maxHealth;
      var health = Number(event.health);
      if (!Number.isFinite(health)) throw new TypeError('ship damage event requires finite health');
      health = Math.max(0, Math.min(max, health));
      var ratio = health / max;
      var stage = resolveStage(ratio);
      var changed = stage.id !== current.id;
      current = Object.freeze({
        id: stage.id, ratio: ratio, health: health, maxHealth: max,
        effects: stage.effects
      });
      if (changed) {
        if (typeof options.applyVisualStage === 'function') options.applyVisualStage(current, event);
        if (typeof options.onStageChange === 'function') options.onStageChange(current, event);
      }
      return getSnapshot();
    }

    function getSnapshot() {
      return Object.freeze({
        id: current.id, ratio: current.ratio, health: current.health,
        maxHealth: current.maxHealth, effects: current.effects.slice(),
        sectors: Object.keys(sectors).map(function (id) {
          var sector = sectors[id];
          var stage = resolveStage(sector.ratio);
          return { id: id, health: sector.health, maxHealth: sector.maxHealth,
            ratio: sector.ratio, stage: sector.stage, effects: stage.effects.slice(), consequences: sector.consequences.slice() };
        })
      });
    }

    function damageSector(id, amount) {
      if (disposed || !Object.prototype.hasOwnProperty.call(sectors, id)) return null;
      amount = Number(amount);
      if (!Number.isFinite(amount) || amount < 0) throw new TypeError('sector damage must be a non-negative finite number');
      var sector = sectors[id];
      var previousStage = sector.stage;
      sector.health = Math.max(0, sector.health - amount);
      sector.ratio = sector.health / sector.maxHealth;
      sector.stage = resolveStage(sector.ratio).id;
      var result = getSnapshot().sectors.find(function (entry) { return entry.id === id; });
      if (sector.stage !== previousStage) {
        if (typeof options.applySectorVisualStage === 'function') options.applySectorVisualStage(result);
        if (typeof options.onSectorStageChange === 'function') options.onSectorStageChange(result);
      }
      if (sector.stage !== previousStage && typeof options.onSectorConsequenceChange === 'function') {
        sector.consequences.forEach(function (effect) {
          options.onSectorConsequenceChange({ sectorId: id, effect: effect,
            active: sector.stage === 'destroyed', stage: sector.stage });
        });
      }
      if (typeof options.onSectorDamaged === 'function') options.onSectorDamaged({
        id: id, applied: Math.min(amount, result.health + amount), health: result.health,
        maxHealth: result.maxHealth, ratio: result.ratio, stage: result.stage
      });
      return result;
    }

    function repairSector(id, amount) {
      if (disposed || !Object.prototype.hasOwnProperty.call(sectors, id)) return null;
      amount = Number(amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new TypeError('sector repair must be a positive finite number');
      }
      var sector = sectors[id];
      var previousStage = sector.stage;
      var previousHealth = sector.health;
      sector.health = Math.min(sector.maxHealth, sector.health + amount);
      var applied = sector.health - previousHealth;
      sector.ratio = sector.health / sector.maxHealth;
      sector.stage = resolveStage(sector.ratio).id;
      var result = getSnapshot().sectors.find(function (entry) { return entry.id === id; });
      if (sector.stage !== previousStage) {
        if (typeof options.applySectorVisualStage === 'function') options.applySectorVisualStage(result, { repaired: true });
        if (typeof options.onSectorStageChange === 'function') options.onSectorStageChange(result, { repaired: true });
        if (typeof options.onSectorConsequenceChange === 'function') {
          sector.consequences.forEach(function (effect) {
            options.onSectorConsequenceChange({ sectorId: id, effect: effect,
              active: sector.stage === 'destroyed', stage: sector.stage, repaired: true });
          });
        }
      }
      if (applied > 0 && typeof options.onSectorRepaired === 'function') {
        options.onSectorRepaired({ id: id, applied: applied, health: result.health,
          maxHealth: result.maxHealth, ratio: result.ratio, stage: result.stage });
      }
      return result;
    }

    function restore(snapshot) {
      if (disposed || !snapshot ||
          !Number.isFinite(snapshot.health) || snapshot.health < 0 ||
          !Number.isFinite(snapshot.maxHealth) || Math.abs(snapshot.maxHealth - maxHealth) > 0.0001 ||
          !Number.isFinite(snapshot.ratio) || snapshot.ratio < 0 || snapshot.ratio > 1 ||
          Math.abs(snapshot.health / maxHealth - snapshot.ratio) > 0.0001) return false;
      var expectedStage = resolveStage(snapshot.ratio);
      if (snapshot.id !== expectedStage.id) return false;
      if (snapshot.sectors != null) {
        if (!Array.isArray(snapshot.sectors) || snapshot.sectors.length !== Object.keys(sectors).length) return false;
        for (var i = 0; i < snapshot.sectors.length; i += 1) {
          var incoming = snapshot.sectors[i];
          var configured = incoming && sectors[incoming.id];
          if (!configured || !Number.isFinite(incoming.health) || incoming.health < 0 ||
              Math.abs(incoming.maxHealth - configured.maxHealth) > 0.0001 ||
              !Number.isFinite(incoming.ratio) || incoming.ratio < 0 || incoming.ratio > 1 ||
              Math.abs(incoming.health / configured.maxHealth - incoming.ratio) > 0.0001 ||
              incoming.stage !== resolveStage(incoming.ratio).id) return false;
        }
      }
      update({ health: snapshot.health, maxHealth: snapshot.maxHealth, restored: true });
      (snapshot.sectors || []).forEach(function (incoming) {
        var sector = sectors[incoming.id];
        var changed = sector.stage !== incoming.stage;
        sector.health = incoming.health;
        sector.ratio = incoming.ratio;
        sector.stage = incoming.stage;
        if (typeof options.onSectorConsequenceChange === 'function') {
          sector.consequences.forEach(function (effect) {
            options.onSectorConsequenceChange({ sectorId: incoming.id, effect: effect,
              active: incoming.stage === 'destroyed', stage: incoming.stage, restored: true });
          });
        }
        if (changed) {
          var restored = getSnapshot().sectors.find(function (entry) { return entry.id === incoming.id; });
          if (typeof options.applySectorVisualStage === 'function') options.applySectorVisualStage(restored, { restored: true });
          if (typeof options.onSectorStageChange === 'function') options.onSectorStageChange(restored, { restored: true });
        }
      });
      return true;
    }

    function dispose() { disposed = true; }
    return Object.freeze({ update: update, restore: restore, damageSector: damageSector, repairSector: repairSector, getSnapshot: getSnapshot, dispose: dispose });
  }

  function createVisuals(options) {
    options = options || {};
    var B = options.BABYLON;
    var scene = options.scene;
    var registerFragment = typeof options.registerFragment === 'function' ? options.registerFragment : null;
    var meshes = Array.isArray(options.meshes) ? options.meshes.filter(Boolean) : [];
    if (!B || !B.MeshBuilder || !scene) throw new TypeError('Babylon MeshBuilder and scene are required');
    var overlays = [];
    var materials = [];
    var animated = [];
    var detachedWreckage = [];
    var destructionBursts = [];
    var destructionSequence = [];
    var appliedStage = 'intact';
    var disposed = false;

    function extents(mesh) {
      var box = mesh && typeof mesh.getBoundingInfo === 'function' ? mesh.getBoundingInfo().boundingBox : null;
      var size = box && (box.extendSize || box.extendSizeWorld);
      return {
        x: size && Number.isFinite(size.x) ? Math.max(0.1, size.x) : 0.5,
        y: size && Number.isFinite(size.y) ? Math.max(0.1, size.y) : 0.5,
        z: size && Number.isFinite(size.z) ? Math.max(0.05, size.z) : 0.25
      };
    }

    function addMesh(mesh, name, create) {
      var effect = create();
      if (!effect) return null;
      effect.parent = mesh;
      effect.checkCollisions = false;
      effect.isPickable = false;
      effect.metadata = Object.assign({}, effect.metadata || {}, { campaignShipDamageVisual: true });
      overlays.push(effect);
      return effect;
    }

    function tintHull(mesh) {
      if (!mesh.material || typeof mesh.material.clone !== 'function') return;
      var original = mesh.material;
      var clone = original.clone('campaign-ship-damaged-' + (mesh.name || 'hull'));
      if (!clone) return;
      if (clone.diffuseColor && typeof clone.diffuseColor.scale === 'function') {
        clone.diffuseColor = clone.diffuseColor.scale(0.58);
      }
      if (clone.emissiveColor && typeof clone.emissiveColor.scale === 'function') {
        clone.emissiveColor = clone.emissiveColor.scale(0.35);
      }
      mesh.material = clone;
      materials.push({ mesh: mesh, original: original, clone: clone });
    }

    function addImpactMarks(mesh, size, index) {
      var offsets = [[-0.42, 0.28], [0.26, 0.08], [-0.08, -0.34], [0.43, -0.3]];
      offsets.forEach(function (offset, markIndex) {
        var mark = addMesh(mesh, 'campaign-ship-impact-' + index + '-' + markIndex, function () {
          return B.MeshBuilder.CreateBox('campaign-ship-impact-' + index + '-' + markIndex, {
            width: Math.max(0.12, size.x * 0.34),
            height: Math.max(0.07, size.y * 0.055),
            depth: Math.max(0.018, size.z * 0.035)
          }, scene);
        });
        if (!mark) return;
        mark.position.x = offset[0] * size.x;
        mark.position.y = offset[1] * size.y;
        mark.position.z = -size.z - 0.025;
        mark.rotation = mark.rotation || { x: 0, y: 0, z: 0 };
        mark.rotation.z = markIndex % 2 ? 0.42 : -0.36;
        mark.material = createEffectMaterial(B, scene, 'campaign-ship-impact-material-' + index + '-' + markIndex, [0.075, 0.055, 0.045], 0.96);
      });
    }

    function addSmoke(mesh, size, index) {
      for (var i = 0; i < 3; i += 1) {
        var puff = addMesh(mesh, 'campaign-ship-smoke-' + index + '-' + i, function () {
          return B.MeshBuilder.CreateSphere('campaign-ship-smoke-' + index + '-' + i, { diameter: 1, segments: 6 }, scene);
        });
        if (!puff) continue;
        puff.position.x = (i - 1) * size.x * 0.22;
        puff.position.y = size.y * (0.48 + i * 0.08);
        puff.position.z = -size.z - 0.12;
        puff.scaling = puff.scaling || { x: 1, y: 1, z: 1 };
        puff.scaling.x = 0.22 + i * 0.04;
        puff.scaling.y = 0.3 + i * 0.05;
        puff.scaling.z = 0.22 + i * 0.04;
        puff.material = createEffectMaterial(B, scene, 'campaign-ship-smoke-material-' + index + '-' + i, [0.22, 0.24, 0.26], 0.58);
        animated.push({ mesh: puff, baseY: puff.position.y, phase: i * 1.7, kind: 'smoke' });
      }
    }

    function addFire(mesh, size, index) {
      for (var i = 0; i < 2; i += 1) {
        var flame = addMesh(mesh, 'campaign-ship-fire-' + index + '-' + i, function () {
          if (B.MeshBuilder.CreateCylinder) {
            return B.MeshBuilder.CreateCylinder('campaign-ship-fire-' + index + '-' + i, {
              height: 1, diameterTop: 0.02, diameterBottom: 0.42, tessellation: 6
            }, scene);
          }
          return B.MeshBuilder.CreateSphere('campaign-ship-fire-' + index + '-' + i, { diameter: 0.4, segments: 6 }, scene);
        });
        if (!flame) continue;
        flame.position.x = (i ? 0.28 : -0.28) * size.x;
        flame.position.y = size.y * 0.38;
        flame.position.z = -size.z - 0.14;
        flame.scaling = flame.scaling || { x: 1, y: 1, z: 1 };
        flame.scaling.x = 0.48;
        flame.scaling.y = 0.72;
        flame.scaling.z = 0.48;
        flame.material = createEffectMaterial(B, scene, 'campaign-ship-fire-material-' + index + '-' + i, [1, 0.22, 0.035], 0.92);
        animated.push({ mesh: flame, baseY: flame.position.y, phase: i * 2.1, kind: 'fire' });
      }
    }

    function createEffectMaterial(engine, targetScene, name, rgb, alpha) {
      if (!engine.StandardMaterial || !engine.Color3) return null;
      var material = new engine.StandardMaterial(name, targetScene);
      material.diffuseColor = new engine.Color3(rgb[0], rgb[1], rgb[2]);
      material.emissiveColor = new engine.Color3(rgb[0] * 0.65, rgb[1] * 0.65, rgb[2] * 0.65);
      material.alpha = alpha;
      material.disableLighting = true;
      materials.push({ standalone: material });
      return material;
    }

    function addWreckage(mesh, size, index) {
      for (var i = 0; i < 4; i += 1) {
        var plate = addMesh(mesh, 'campaign-ship-wreckage-' + index + '-' + i, function () {
          return B.MeshBuilder.CreateBox('campaign-ship-wreckage-' + index + '-' + i, {
            width: Math.max(0.18, size.x * (i === 3 ? 0.52 : 0.3)),
            height: Math.max(0.12, size.y * (i === 3 ? 0.22 : 0.13)),
            depth: Math.max(0.08, size.z * (i === 3 ? 0.2 : 0.12))
          }, scene);
        });
        if (!plate) continue;
        plate.position.x = (i - 1) * size.x * 0.32;
        plate.position.y = (i % 2 ? -0.22 : 0.2) * size.y;
        plate.position.z = -size.z - 0.06;
        plate.rotation = plate.rotation || { x: 0, y: 0, z: 0 };
        plate.rotation.z = i % 2 ? -0.62 : 0.48;
        plate.material = mesh.material || null;
        plate.metadata = Object.assign({}, plate.metadata || {}, {
          campaignShipDetachedWreckage: true, sourceHull: mesh.name || 'allied-ship'
        });
        var worldPosition = null;
        if (typeof plate.computeWorldMatrix === 'function') plate.computeWorldMatrix(true);
        if (typeof plate.getAbsolutePosition === 'function') worldPosition = plate.getAbsolutePosition();
        if (worldPosition) {
          plate.parent = null;
          plate.position.x = worldPosition.x;
          plate.position.y = worldPosition.y;
          plate.position.z = worldPosition.z;
        } else {
          plate.parent = null;
          plate.position.x += mesh.position && Number(mesh.position.x) || 0;
          plate.position.y += mesh.position && Number(mesh.position.y) || 0;
          plate.position.z += mesh.position && Number(mesh.position.z) || 0;
        }
        var fragmentSize = {
          width: Math.max(0.18, size.x * (i === 3 ? 0.52 : 0.3)),
          height: Math.max(0.12, size.y * (i === 3 ? 0.22 : 0.13)),
          depth: Math.max(0.08, size.z * (i === 3 ? 0.2 : 0.12))
        };
        var fragmentVelocity = { x: (i - 1.5) * 1.35, y: 2.2 + i * 0.38, z: -0.45 + i * 0.3 };
        var fragmentAngular = {
          x: (i % 2 ? -1 : 1) * 2.4, y: (i - 1.5) * 1.5, z: (i % 2 ? 1 : -1) * 2.8
        };
        var registered = false;
        if (registerFragment) {
          try {
            registerFragment({
              id: 'ship-wreckage-' + index + '-' + i, mesh: plate, size: fragmentSize,
              velocity: fragmentVelocity, angularVelocity: fragmentAngular, lifetime: 5.5, restitution: 0.2
            });
            registered = true;
          } catch (_) {}
        }
        if (!registered) detachedWreckage.push({
          mesh: plate, vx: fragmentVelocity.x, vy: fragmentVelocity.y, vz: fragmentVelocity.z,
          rx: fragmentAngular.x, ry: fragmentAngular.y, rz: fragmentAngular.z, age: 0, lifetime: 5.5
        });
      }
      if (B.MeshBuilder.CreateSphere) {
        var burst = B.MeshBuilder.CreateSphere('campaign-ship-destruction-burst-' + index, { diameter: 1, segments: 8 }, scene);
        var origin = typeof mesh.getAbsolutePosition === 'function' ? mesh.getAbsolutePosition() : mesh.position;
        burst.parent = null;
        burst.position.x = origin && origin.x || 0;
        burst.position.y = origin && origin.y || 0;
        burst.position.z = origin && origin.z || 0;
        burst.scaling = burst.scaling || { x: 1, y: 1, z: 1 };
        burst.scaling.x = burst.scaling.y = burst.scaling.z = 0.35;
        burst.checkCollisions = false;
        burst.isPickable = false;
        burst.material = createEffectMaterial(B, scene, 'campaign-ship-destruction-burst-material-' + index, [1, 0.38, 0.08], 0.9);
        burst.metadata = { campaignShipDestructionBurst: true, sourceHull: mesh.name || 'allied-ship' };
        destructionBursts.push({ mesh: burst, age: 0, lifetime: 0.8 });
      }
    }

    function applyStage(stage) {
      if (disposed || !stage || stage.id === appliedStage) return;
      appliedStage = stage.id;
      meshes.forEach(function (mesh, index) {
        var size = extents(mesh);
        var effects = stage.effects || [];
        if (effects.indexOf('darkened-hull') >= 0 && !materials.some(function (entry) { return entry.mesh === mesh; })) {
          tintHull(mesh);
        }
        if (effects.indexOf('impact-marks') >= 0 && !mesh.metadata?.campaignShipDamageMarks) {
          addImpactMarks(mesh, size, index);
          mesh.metadata = Object.assign({}, mesh.metadata || {}, { campaignShipDamageMarks: true });
        }
        if (effects.indexOf('smoke') >= 0 && !mesh.metadata?.campaignShipDamageSmoke) {
          addSmoke(mesh, size, index);
          mesh.metadata = Object.assign({}, mesh.metadata || {}, { campaignShipDamageSmoke: true });
        }
        if (effects.indexOf('fire') >= 0 && !mesh.metadata?.campaignShipDamageFire) {
          addFire(mesh, size, index);
          mesh.metadata = Object.assign({}, mesh.metadata || {}, { campaignShipDamageFire: true });
        }
        if (effects.indexOf('wreckage') >= 0 && !mesh.metadata?.campaignShipDamageWreckage) {
          destructionSequence.push({ mesh: mesh, size: size, index: index, delay: index * 0.42 });
          mesh.metadata = Object.assign({}, mesh.metadata || {}, { campaignShipDamageWreckage: true });
        }
      });
    }

    function update(dt) {
      if (disposed || !Number.isFinite(dt) || dt <= 0) return;
      destructionSequence.slice().forEach(function (entry) {
        entry.delay -= dt;
        if (entry.delay <= 0) {
          addWreckage(entry.mesh, entry.size, entry.index);
          destructionSequence.splice(destructionSequence.indexOf(entry), 1);
        }
      });
      animated.forEach(function (entry) {
        var t = Date.now() / 1000 + entry.phase;
        entry.mesh.position.y = entry.baseY + Math.sin(t * (entry.kind === 'fire' ? 8 : 1.8)) * (entry.kind === 'fire' ? 0.035 : 0.08);
        if (entry.kind === 'fire') {
          var pulse = 0.92 + Math.sin(t * 9) * 0.12;
          entry.mesh.scaling.y = 0.72 * pulse;
        } else {
          var swell = 1 + Math.sin(t * 1.4) * 0.12;
          entry.mesh.scaling.x = (entry.mesh.scaling.x || 0.25) * (swell > 0 ? 1 : 1);
        }
      });
      detachedWreckage.slice().forEach(function (entry) {
        entry.age += dt;
        entry.vy -= 9.8 * dt;
        entry.mesh.position.x += entry.vx * dt;
        entry.mesh.position.y += entry.vy * dt;
        entry.mesh.position.z += entry.vz * dt;
        entry.mesh.rotation.x += entry.rx * dt;
        entry.mesh.rotation.y += entry.ry * dt;
        entry.mesh.rotation.z += entry.rz * dt;
        entry.mesh.visibility = Math.max(0, 1 - entry.age / entry.lifetime);
        if (entry.age >= entry.lifetime) {
          if (typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
          detachedWreckage.splice(detachedWreckage.indexOf(entry), 1);
        }
      });
      destructionBursts.slice().forEach(function (entry) {
        entry.age += dt;
        var progress = Math.min(1, entry.age / entry.lifetime);
        var scale = 0.35 + progress * 3.2;
        entry.mesh.scaling.x = entry.mesh.scaling.y = entry.mesh.scaling.z = scale;
        entry.mesh.visibility = 1 - progress;
        if (entry.age >= entry.lifetime) {
          if (typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
          destructionBursts.splice(destructionBursts.indexOf(entry), 1);
        }
      });
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      overlays.forEach(function (mesh) { if (mesh && typeof mesh.dispose === 'function') mesh.dispose(); });
      detachedWreckage.forEach(function (entry) { if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose(); });
      destructionBursts.forEach(function (entry) { if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose(); });
      destructionSequence.length = 0;
      materials.forEach(function (entry) {
        if (entry.mesh && entry.mesh.material === entry.clone) entry.mesh.material = entry.original;
        if (entry.clone && typeof entry.clone.dispose === 'function') entry.clone.dispose();
        if (entry.standalone && typeof entry.standalone.dispose === 'function') entry.standalone.dispose();
      });
      overlays.length = 0;
      materials.length = 0;
      animated.length = 0;
      detachedWreckage.length = 0;
      destructionBursts.length = 0;
      destructionSequence.length = 0;
    }

    return Object.freeze({ applyStage: applyStage, update: update, dispose: dispose });
  }

  root.MWCampaignShipDamageAdapter = Object.freeze({ create: create, createVisuals: createVisuals, stages: STAGES });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
