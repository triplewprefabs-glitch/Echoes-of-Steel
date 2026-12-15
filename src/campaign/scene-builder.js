(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var BABYLON = options.BABYLON || root.BABYLON;
    if (!BABYLON || !BABYLON.MeshBuilder || typeof BABYLON.MeshBuilder.CreateBox !== 'function') {
      throw new Error('Babylon.js MeshBuilder.CreateBox is required');
    }
    var scene = options.scene;
    if (!scene) throw new TypeError('Babylon scene is required');
    var resolveMaterial = typeof options.resolveMaterial === 'function' ? options.resolveMaterial : function () { return null; };

    function build(stage, parent) {
      root.MWCampaignSceneSchema.validateStage(stage);
      var container = new BABYLON.TransformNode('campaign-stage-' + stage.id, scene);
      if (parent) container.parent = parent;
      var meshes = [];
      var destructibles = [];
      var areaDamageTargets = [];
      var activeDamageChain = null;
      var elevators = [];
      var floorSurfaces = [];
      var supportNodes = [];
      var supportNodesById = Object.create(null);
      var structuralCollapses = [];
      var debris = [];
      var structureFragments = [];
      var impactPuffs = [];
      var impactMaterials = Object.create(null);
      var damageCracks = [];
      var damageMarks = [];
      var damageMaterials = Object.create(null);
      var debrisSequence = 0;
      var impactSequence = 0;
      var maxImpactPuffs = Number.isInteger(options.maxImpactPuffs) && options.maxImpactPuffs > 0 ? options.maxImpactPuffs : 36;
      var debrisLifetime = Number.isFinite(options.debrisLifetime) && options.debrisLifetime > 0 ? options.debrisLifetime : 2.8;
      var maxDebris = Number.isInteger(options.maxDebris) && options.maxDebris > 0 ? options.maxDebris : 48;

      function resolveImpactMaterial(item, sourceMesh) {
        var key = String(item.materialId || item.kind || 'default').toLowerCase();
        if (impactMaterials[key]) return impactMaterials[key];
        if (!BABYLON.StandardMaterial || !BABYLON.Color3) return sourceMesh.material || null;
        var material = new BABYLON.StandardMaterial('campaign-impact-dust-' + key.replace(/[^a-z0-9_-]/g, '-'), scene);
        var color = key.indexOf('wood') >= 0 ? [0.48, 0.29, 0.14]
          : key.indexOf('stone') >= 0 || key.indexOf('rock') >= 0 || key.indexOf('concrete') >= 0 ? [0.42, 0.43, 0.44]
          : key.indexOf('glass') >= 0 ? [0.55, 0.72, 0.78]
          : key.indexOf('metal') >= 0 || key.indexOf('steel') >= 0 ? [0.36, 0.4, 0.44]
          : [0.38, 0.39, 0.4];
        material.diffuseColor = new BABYLON.Color3(color[0], color[1], color[2]);
        material.emissiveColor = new BABYLON.Color3(color[0] * 0.12, color[1] * 0.12, color[2] * 0.12);
        material.alpha = 0.5;
        impactMaterials[key] = material;
        return material;
      }

      function resolveDamageMaterial(item) {
        var key = String(item.materialId || item.kind || 'default').toLowerCase();
        if (damageMaterials[key]) return damageMaterials[key];
        var material = BABYLON.StandardMaterial
          ? new BABYLON.StandardMaterial('campaign-damage-cracks-' + key.replace(/[^a-z0-9_-]/g, '-'), scene)
          : { name: 'campaign-damage-cracks-' + key };
        if (BABYLON.Color3) {
          var color = key.indexOf('wood') >= 0 ? [0.19, 0.095, 0.035]
            : key.indexOf('glass') >= 0 ? [0.16, 0.32, 0.38]
            : key.indexOf('metal') >= 0 || key.indexOf('steel') >= 0 ? [0.22, 0.25, 0.28]
            : key.indexOf('stone') >= 0 || key.indexOf('rock') >= 0 || key.indexOf('concrete') >= 0 ? [0.12, 0.12, 0.115]
            : [0.055, 0.045, 0.04];
          material.diffuseColor = new BABYLON.Color3(color[0], color[1], color[2]);
          material.emissiveColor = new BABYLON.Color3(color[0] * 0.18, color[1] * 0.18, color[2] * 0.18);
        }
        material.alpha = 0.96;
        damageMaterials[key] = material;
        return material;
      }

      function spawnStructureDamageVisual(event, item, sourceMesh, state) {
        var ratio = event.maxHealth > 0 ? event.health / event.maxHealth : 0;
        var targetLevel = ratio <= 1 / 3 ? 2 : ratio <= 2 / 3 ? 1 : 0;
        if (targetLevel <= state.level) return;
        var material = resolveDamageMaterial(item);
        var patterns = [
          [[-0.13, 0.24, -0.035, 0.055], [-0.035, 0.055, 0.075, -0.045], [0.075, -0.045, 0.16, -0.23]],
          [[0.19, 0.2, 0.105, 0.035], [0.105, 0.035, 0.17, -0.085], [0.17, -0.085, 0.25, -0.22]]
        ];
        for (var level = state.level; level < targetLevel; level += 1) {
          var mark = BABYLON.MeshBuilder.CreateBox(
            'campaign-damage-mark-' + item.id + '-' + (level + 1),
            {
              width: Math.max(0.12, item.size.width * 0.12),
              height: Math.max(0.08, item.size.height * 0.07),
              depth: 0.025
            },
            scene
          );
          mark.parent = sourceMesh;
          mark.position.x = (level === 0 ? -0.27 : 0.28) * item.size.width;
          mark.position.y = (level === 0 ? -0.22 : 0.18) * item.size.height;
          mark.position.z = -(item.size.depth / 2 + 0.016);
          mark.rotation = mark.rotation || { x: 0, y: 0, z: 0 };
          mark.rotation.z = level === 0 ? -0.24 : 0.31;
          mark.material = material;
          mark.checkCollisions = false;
          mark.isPickable = false;
          mark.metadata = { campaignDamageMark: true, stage: level + 1, structureId: item.id, materialId: item.materialId || item.kind };
          damageMarks.push(mark);
          patterns[level].forEach(function (segment, index) {
            var x1 = segment[0] * item.size.width;
            var y1 = segment[1] * item.size.height;
            var x2 = segment[2] * item.size.width;
            var y2 = segment[3] * item.size.height;
            var dx = x2 - x1;
            var dy = y2 - y1;
            var length = Math.sqrt(dx * dx + dy * dy);
            var crack = BABYLON.MeshBuilder.CreateBox(
              'campaign-damage-crack-' + item.id + '-' + (level + 1) + '-' + index,
              { width: Math.max(0.08, length), height: Math.max(0.018, item.size.height * 0.008), depth: 0.018 },
              scene
            );
            crack.parent = sourceMesh;
            crack.position.x = (x1 + x2) / 2;
            crack.position.y = (y1 + y2) / 2;
            crack.position.z = -(item.size.depth / 2 + 0.012);
            crack.rotation = crack.rotation || { x: 0, y: 0, z: 0 };
            crack.rotation.z = Math.atan2(dy, dx);
            crack.material = material;
            crack.checkCollisions = false;
            crack.isPickable = false;
            crack.metadata = { campaignDamageCrack: true, stage: level + 1, structureId: item.id };
            damageCracks.push(crack);
            state.cracks.push(crack);
          });
        }
        state.level = targetLevel;
      }

      function spawnPartialStructureFragments(event, item, sourceMesh, state) {
        var ratio = event.maxHealth > 0 ? event.health / event.maxHealth : 0;
        if (ratio > 1 / 3 || state.fragmentsSpawned || event.destroyed) return;
        state.fragmentsSpawned = true;
        var material = sourceMesh.material || null;
        for (var i = 0; i < 2; i += 1) {
          while (debris.length + structureFragments.length >= maxDebris) {
            var oldest = debris.length ? debris.shift() : structureFragments.shift();
            if (oldest.mesh && typeof oldest.mesh.dispose === 'function') oldest.mesh.dispose();
          }
          var width = Math.max(0.12, Math.min(item.size.width * 0.16, 0.42));
          var height = Math.max(0.12, Math.min(item.size.height * 0.14, 0.38));
          var shard = BABYLON.MeshBuilder.CreateBox(
            'campaign-structure-fragment-' + item.id + '-' + (i + 1),
            { width: width, height: height, depth: Math.max(0.1, Math.min(item.size.depth * 0.18, 0.32)) },
            scene
          );
          shard.parent = container;
          shard.position.x = sourceMesh.position.x + (i === 0 ? -0.28 : 0.28) * item.size.width;
          shard.position.y = sourceMesh.position.y + (i === 0 ? 0.22 : -0.2) * item.size.height;
          shard.position.z = sourceMesh.position.z - item.size.depth * 0.18;
          shard.rotation = shard.rotation || { x: 0, y: 0, z: 0 };
          shard.checkCollisions = false;
          shard.isPickable = false;
          shard.material = material;
          shard.metadata = { campaignStructureFragment: true, fragmentStage: 'partial-damage', structureId: item.id, detachedAtHealth: event.health };
          structureFragments.push({
            mesh: shard,
            vx: (i === 0 ? -1 : 1) * (1.1 + i * 0.35),
            vy: 1.2 + i * 0.45,
            vz: i === 0 ? -0.35 : 0.35,
            rx: (i === 0 ? -1 : 1) * 2.4,
            ry: (i === 0 ? 1 : -1) * 1.8,
            rz: (i === 0 ? -1 : 1) * 2.8,
            age: 0,
            lifetime: debrisLifetime,
            halfHeight: height / 2,
            restitution: 0.2,
            grounded: false
          });
        }
      }

      function spawnStructureImpact(event, item) {
        var sourceMesh = event.mesh;
        var count = event.destroyed ? 5 : 3;
        for (var i = 0; i < count; i += 1) {
          while (impactPuffs.length >= maxImpactPuffs) {
            var oldest = impactPuffs.shift();
            if (oldest.mesh && typeof oldest.mesh.dispose === 'function') oldest.mesh.dispose();
          }
          var seed = ++impactSequence;
          var size = 0.12 + Math.random() * 0.12;
          var puff = BABYLON.MeshBuilder.CreateSphere
            ? BABYLON.MeshBuilder.CreateSphere('campaign-impact-puff-' + item.id + '-' + seed, { diameter: size, segments: 5 }, scene)
            : BABYLON.MeshBuilder.CreateBox('campaign-impact-puff-' + item.id + '-' + seed, { width: size, height: size, depth: size }, scene);
          puff.parent = container;
          puff.position.x = sourceMesh.position.x + (Math.random() - 0.5) * item.size.width * 0.45;
          puff.position.y = sourceMesh.position.y + (Math.random() - 0.5) * item.size.height * 0.45;
          puff.position.z = sourceMesh.position.z + (Math.random() - 0.5) * item.size.depth * 0.45;
          puff.scaling = puff.scaling || { x: 1, y: 1, z: 1 };
          puff.checkCollisions = false;
          puff.isPickable = false;
          puff.material = resolveImpactMaterial(item, sourceMesh);
          impactPuffs.push({ mesh: puff, age: 0, lifetime: event.destroyed ? 0.85 : 0.55, vx: (Math.random() - 0.5) * 0.5, vy: 0.35 + Math.random() * 0.65, vz: (Math.random() - 0.5) * 0.4, baseScale: 1 });
        }
      }

      function settleFragmentOnPlatforms(entry, dt) {
        var mesh = entry.mesh;
        if (entry.grounded && entry.supportMesh) {
          var support = entry.supportMesh;
          if (support.disposed || support.checkCollisions === false) {
            entry.supportMesh = null;
            entry.supportLastPosition = null;
            entry.grounded = false;
          } else if (entry.supportLastPosition) {
            mesh.position.x += support.position.x - entry.supportLastPosition.x;
            mesh.position.y += support.position.y - entry.supportLastPosition.y;
            mesh.position.z += support.position.z - entry.supportLastPosition.z;
            entry.supportLastPosition = { x: support.position.x, y: support.position.y, z: support.position.z };
          }
        }

        var previousY = mesh.position.y;
        var nextY = previousY + entry.vy * dt;
        var landing = null;
        floorSurfaces.forEach(function (surface) {
          var platform = surface.mesh;
          var withinX = Math.abs(mesh.position.x - platform.position.x) <= surface.halfWidth + 0.08;
          var withinZ = Math.abs(mesh.position.z - platform.position.z) <= surface.halfDepth + 0.08;
          var top = platform.position.y + surface.halfHeight;
          if (withinX && withinZ && previousY - entry.halfHeight >= top - 0.02 && nextY - entry.halfHeight <= top && (!landing || top > landing.top)) {
            landing = { top: top, mesh: platform };
          }
        });

        function considerDynamicSupport(candidate) {
          if (!candidate || candidate === entry || !candidate.grounded || !candidate.mesh || candidate.mesh.disposed) return;
          var other = candidate.mesh;
          var withinX = Math.abs(mesh.position.x - other.position.x) <= entry.halfWidth + candidate.halfWidth + 0.04;
          var withinZ = Math.abs(mesh.position.z - other.position.z) <= entry.halfDepth + candidate.halfDepth + 0.04;
          var top = other.position.y + candidate.halfHeight;
          if (withinX && withinZ && previousY - entry.halfHeight >= top - 0.02 && nextY - entry.halfHeight <= top && (!landing || top > landing.top)) {
            landing = { top: top, mesh: other };
          }
        }
        debris.forEach(considerDynamicSupport);
        structureFragments.forEach(considerDynamicSupport);

        if (landing) {
          mesh.position.y = landing.top + entry.halfHeight;
          if (entry.vy < -0.45 && !entry.grounded) {
            entry.vy = -entry.vy * entry.restitution;
            entry.vx *= 0.62;
            entry.vz *= 0.62;
            entry.rx *= 0.48;
            entry.ry *= 0.48;
            entry.rz *= 0.48;
          } else {
            entry.vy = 0;
            entry.grounded = true;
            entry.supportMesh = landing.mesh;
            entry.supportLastPosition = {
              x: landing.mesh.position.x, y: landing.mesh.position.y, z: landing.mesh.position.z
            };
            mesh.metadata = mesh.metadata || {};
            mesh.metadata.supportSurface = landing.mesh.metadata && landing.mesh.metadata.sceneObjectId
              ? landing.mesh.metadata.sceneObjectId
              : landing.mesh.name || 'dynamic-debris';
            entry.vx *= Math.max(0, 1 - dt * 3.5);
            entry.vz *= Math.max(0, 1 - dt * 3.5);
            entry.rx *= Math.max(0, 1 - dt * 4);
            entry.ry *= Math.max(0, 1 - dt * 4);
            entry.rz *= Math.max(0, 1 - dt * 4);
          }
        } else {
          mesh.position.y = nextY;
          entry.grounded = false;
          entry.supportMesh = null;
          entry.supportLastPosition = null;
          if (mesh.metadata) delete mesh.metadata.supportSurface;
        }
        mesh.position.x += entry.vx * dt;
        mesh.position.z += entry.vz * dt;
        mesh.rotation.x += entry.rx * dt;
        mesh.rotation.y += entry.ry * dt;
        mesh.rotation.z += entry.rz * dt;
      }

      function registerExternalFragment(fragment) {
        fragment = fragment || {};
        var mesh = fragment.mesh;
        if (!mesh || !mesh.position || !mesh.rotation) throw new TypeError('external fragment requires a Babylon mesh');
        var dimensions = fragment.size || {};
        var width = Number(dimensions.width), height = Number(dimensions.height), depth = Number(dimensions.depth);
        if (![width, height, depth].every(function (value) { return Number.isFinite(value) && value > 0; })) {
          throw new TypeError('external fragment requires positive width, height and depth');
        }
        var velocity = fragment.velocity || {};
        var angular = fragment.angularVelocity || {};
        var entry = {
          id: String(fragment.id || mesh.name || 'external-fragment'),
          mesh: mesh,
          vx: Number.isFinite(velocity.x) ? velocity.x : 0,
          vy: Number.isFinite(velocity.y) ? velocity.y : 0,
          vz: Number.isFinite(velocity.z) ? velocity.z : 0,
          rx: Number.isFinite(angular.x) ? angular.x : 0,
          ry: Number.isFinite(angular.y) ? angular.y : 0,
          rz: Number.isFinite(angular.z) ? angular.z : 0,
          age: 0,
          lifetime: Number.isFinite(fragment.lifetime) && fragment.lifetime > 0 ? fragment.lifetime : debrisLifetime,
          halfWidth: width / 2,
          halfHeight: height / 2,
          halfDepth: depth / 2,
          restitution: Number.isFinite(fragment.restitution) ? Math.max(0, Math.min(1, fragment.restitution)) : 0.2,
          grounded: false
        };
        mesh.checkCollisions = false;
        mesh.isPickable = false;
        mesh.metadata = Object.assign({}, mesh.metadata || {}, {
          campaignStructureFragment: true, campaignExternalFragment: true
        });
        structureFragments.push(entry);
        return entry.id;
      }

      function spawnStructureDebris(sourceMesh, item) {
        var count = Math.min(8, Math.max(4, Math.ceil((item.size.width * item.size.height) / 2)));
        for (var i = 0; i < count; i += 1) {
          while (debris.length >= maxDebris) {
            var oldest = debris.shift();
            if (oldest.mesh && typeof oldest.mesh.dispose === 'function') oldest.mesh.dispose();
          }
          var seed = ++debrisSequence;
          var lightShard = i % 2 === 0;
          var shardScale = lightShard ? 0.18 : 0.32;
          var shardLimit = lightShard ? 0.32 : 0.55;
          var sx = Math.max(0.12, Math.min(item.size.width * shardScale, shardLimit));
          var sy = Math.max(0.12, Math.min(item.size.height * shardScale, shardLimit));
          var sz = Math.max(0.12, Math.min(item.size.depth * shardScale, shardLimit));
          var shard = BABYLON.MeshBuilder.CreateBox('campaign-debris-' + item.id + '-' + seed, { width: sx, height: sy, depth: sz }, scene);
          shard.parent = container;
          shard.position.x = sourceMesh.position.x + (Math.random() - 0.5) * item.size.width * 0.7;
          shard.position.y = sourceMesh.position.y + (Math.random() - 0.5) * item.size.height * 0.7;
          shard.position.z = sourceMesh.position.z + (Math.random() - 0.5) * item.size.depth * 0.7;
          shard.rotation = shard.rotation || { x: 0, y: 0, z: 0 };
          shard.checkCollisions = true;
          shard.isPickable = true;
          shard.material = sourceMesh.material || null;
          var debrisId = item.id + '-debris-' + seed;
          shard.metadata = {
            campaignStageId: stage.id,
            campaignDebris: true,
            sceneObjectId: debrisId,
            sourceStructureId: item.id,
            destructible: true
          };
          var halfWidth = sx / 2, halfHeight = sy / 2, halfDepth = sz / 2;
          var pushable = Math.max(sx, sy, sz) <= 0.4;
          shard.metadata.pushable = pushable;
          debris.push({
            id: debrisId, mesh: shard, halfWidth: halfWidth, halfHeight: halfHeight, halfDepth: halfDepth,
            health: 35, maxHealth: 35, pushable: pushable, mass: Math.max(0.15, sx * sy * sz * 2),
            vx: (Math.random() - 0.5) * 5, vy: 1.5 + Math.random() * 3.5,
            vz: (Math.random() - 0.5) * 3, rx: (Math.random() - 0.5) * 8,
            ry: (Math.random() - 0.5) * 8, rz: (Math.random() - 0.5) * 8,
            age: 0, lifetime: debrisLifetime, grounded: false, restitution: 0.22
          });
        }
      }
      var actors = stage.actors.map(function (actor) {
        return JSON.parse(JSON.stringify(actor));
      });

      function createSegmentVisual(item, name) {
        var mesh;
        if (item.shape === 'sphere' && BABYLON.MeshBuilder.CreateSphere) {
          mesh = BABYLON.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 8 }, scene);
          mesh.scaling = mesh.scaling || { x: 1, y: 1, z: 1 };
          mesh.scaling.x = item.size.width / 2;
          mesh.scaling.y = item.size.height / 2;
          mesh.scaling.z = item.size.depth / 2;
        } else if (item.shape === 'cylinder' && BABYLON.MeshBuilder.CreateCylinder) {
          var diameter = Math.max(item.size.width, item.size.depth);
          mesh = BABYLON.MeshBuilder.CreateCylinder(name, {
            height: item.size.height,
            diameterTop: diameter,
            diameterBottom: diameter,
            tessellation: 10
          }, scene);
          mesh.scaling = mesh.scaling || { x: 1, y: 1, z: 1 };
          mesh.scaling.x = item.size.width / diameter;
          mesh.scaling.z = item.size.depth / diameter;
        } else {
          mesh = BABYLON.MeshBuilder.CreateBox(name, {
            width: item.size.width,
            height: item.size.height,
            depth: item.size.depth
          }, scene);
        }
        return mesh;
      }

      function detachStructureSegment(event, item, sourceMesh, state) {
        if (state.detached || !Number.isFinite(item.detachAtHealth) || event.health > item.detachAtHealth || event.destroyed) return false;
        state.detached = true;
        var detached = createSegmentVisual(item, 'campaign-detached-section-' + item.id);
        detached.parent = container;
        detached.position.x = sourceMesh.position.x;
        detached.position.y = sourceMesh.position.y;
        detached.position.z = sourceMesh.position.z;
        detached.rotation = detached.rotation || { x: 0, y: 0, z: 0 };
        detached.rotation.x = sourceMesh.rotation.x || 0;
        detached.rotation.y = sourceMesh.rotation.y || 0;
        detached.rotation.z = sourceMesh.rotation.z || 0;
        detached.material = sourceMesh.material || null;
        detached.checkCollisions = false;
        detached.isPickable = false;
        detached.metadata = {
          campaignStructureFragment: true,
          fragmentStage: 'detached-section',
          structureId: state.structureId,
          segmentId: item.id
        };
        sourceMesh.checkCollisions = false;
        if (typeof sourceMesh.setEnabled === 'function') sourceMesh.setEnabled(false);
        else sourceMesh.isVisible = false;
        structureFragments.push({
          mesh: detached,
          vx: -0.8,
          vy: 1.1,
          vz: 0.35,
          rx: 1.4,
          ry: -1.1,
          rz: 1.8,
          age: 0,
          lifetime: debrisLifetime,
          halfHeight: item.size.height / 2,
          restitution: 0.2,
          grounded: false
        });
        return true;
      }

      function evaluateUnsupportedStructures() {
        supportNodes.forEach(function (dependent) {
          if (!dependent.active || dependent.falling || !dependent.supportedBy.length) return;
          var hasRemainingSupport = dependent.supportedBy.some(function (id) {
            var support = supportNodesById[id];
            return support && support.active;
          });
          if (!hasRemainingSupport) startStructuralCollapse(dependent);
        });
      }

      function notifySupportLost(supportId) {
        var lost = supportNodesById[supportId];
        if (!lost || !lost.active) return;
        lost.active = false;
        evaluateUnsupportedStructures();
      }

      function startStructuralCollapse(node) {
        if (!node || !node.active || node.falling) return;
        node.active = false;
        node.falling = true;
        node.mesh.metadata = node.mesh.metadata || {};
        node.mesh.metadata.structuralCollapse = true;
        var elevator = elevators.find(function (entry) { return entry.id === node.id; });
        if (elevator) elevator.falling = true;
        structuralCollapses.push({
          node: node,
          vx: 0,
          vy: 0,
          vz: 0,
          rx: 0.22,
          ry: 0.08,
          rz: node.mesh.position.x % 2 === 0 ? 0.16 : -0.16,
          age: 0,
          lifetime: 15
        });
        evaluateUnsupportedStructures();
      }

      function updateStructuralCollapses(dt) {
        var deltas = [];
        structuralCollapses.slice().forEach(function (entry) {
          var mesh = entry.node.mesh;
          var previousX = mesh.position.x;
          var previousY = mesh.position.y;
          var previousZ = mesh.position.z;
          entry.age += dt;
          entry.vy -= 9.8 * dt;
          var dx = entry.vx * dt;
          var dy = entry.vy * dt;
          var dz = entry.vz * dt;
          if (typeof mesh.moveWithCollisions === 'function' && BABYLON.Vector3) {
            mesh.moveWithCollisions(new BABYLON.Vector3(dx, dy, dz));
          } else {
            mesh.position.x += dx;
            mesh.position.y += dy;
            mesh.position.z += dz;
          }
          mesh.rotation.x += entry.rx * dt;
          mesh.rotation.y += entry.ry * dt;
          mesh.rotation.z += entry.rz * dt;
          entry.rx *= Math.max(0, 1 - dt * 0.12);
          entry.ry *= Math.max(0, 1 - dt * 0.12);
          entry.rz *= Math.max(0, 1 - dt * 0.12);
          if (mesh.position.y < -10 || entry.age >= entry.lifetime) {
            mesh.checkCollisions = false;
            if (typeof mesh.setEnabled === 'function') mesh.setEnabled(false);
            else mesh.isVisible = false;
            if (typeof mesh.dispose === 'function') mesh.dispose();
            structuralCollapses.splice(structuralCollapses.indexOf(entry), 1);
            return;
          }
          deltas.push({
            id: entry.node.id,
            mesh: mesh,
            previousX: previousX,
            previousY: previousY,
            previousZ: previousZ,
            currentX: mesh.position.x,
            currentY: mesh.position.y,
            currentZ: mesh.position.z,
            deltaX: mesh.position.x - previousX,
            deltaY: mesh.position.y - previousY,
            deltaZ: mesh.position.z - previousZ,
            halfWidth: entry.node.halfWidth,
            halfHeight: entry.node.halfHeight,
            halfDepth: entry.node.halfDepth,
            collapsing: true
          });
        });
        return deltas;
      }

      function targetPosition(target) {
        return typeof target.mesh.getAbsolutePosition === 'function'
          ? target.mesh.getAbsolutePosition()
          : target.mesh.position;
      }

      function enqueueChainReaction(target) {
        var reaction = target.chainReaction;
        if (!reaction || target.chainReactionQueued) return;
        target.chainReactionQueued = true;
        var depth = activeDamageChain ? activeDamageChain.currentDepth + 1 : 1;
        var maxDepth = activeDamageChain ? activeDamageChain.maxDepth : (reaction.maxDepth || 8);
        if (reaction.maxDepth != null) maxDepth = Math.min(maxDepth, reaction.maxDepth);
        if (depth > maxDepth) return;
        var position = targetPosition(target);
        var entry = {
          depth: depth,
          blast: {
            position: { x: position.x, y: position.y, z: position.z },
            radius: reaction.radius,
            damage: reaction.damage,
            falloff: reaction.falloff || 'linear',
            source: 'chain-reaction:' + target.id,
            excludeIds: [target.id]
          }
        };
        if (activeDamageChain) {
          activeDamageChain.queue.push(entry);
          activeDamageChain.maxDepth = Math.min(activeDamageChain.maxDepth, maxDepth);
          return;
        }
        var chain = { queue: [entry], visited: new Set(), currentDepth: 0, maxDepth: maxDepth, results: [] };
        activeDamageChain = chain;
        try { drainDamageChain(chain); }
        finally { activeDamageChain = null; }
      }

      function applyBlastToChain(blast, depth, chain) {
        var falloff = blast.falloff == null ? 'linear' : blast.falloff;
        if (falloff !== 'linear' && falloff !== 'constant') throw new TypeError('area damage falloff must be linear or constant');
        var excluded = Array.isArray(blast.excludeIds) ? blast.excludeIds : [];
        chain.currentDepth = depth;
        areaDamageTargets.forEach(function (target) {
          if (!target.destructible || target.destructible.destroyed ||
              excluded.indexOf(target.id) >= 0 || chain.visited.has(target.id)) return;
          var position = targetPosition(target);
          var dx = position.x - blast.position.x;
          var dy = position.y - blast.position.y;
          var dz = position.z - blast.position.z;
          var distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (distance > blast.radius) return;
          var distanceFactor = falloff === 'constant' ? 1 : Math.max(0, 1 - distance / blast.radius);
          var multiplier = distanceFactor * (1 - target.blastResistance);
          var amount = blast.damage * multiplier;
          if (amount <= 0) return;
          chain.visited.add(target.id);
          var damageResult = target.destructible.applyDamage(amount, blast.source || 'area-damage');
          chain.results.push({
            id: target.id,
            structureId: target.structureId,
            segmentId: target.segmentId,
            distance: distance,
            multiplier: multiplier,
            applied: damageResult.applied,
            health: damageResult.health,
            destroyed: damageResult.destroyed,
            chainDepth: depth,
            source: blast.source || 'area-damage'
          });
        });
      }

      function drainDamageChain(chain) {
        while (chain.queue.length) {
          var entry = chain.queue.shift();
          if (entry.depth > chain.maxDepth) continue;
          applyBlastToChain(entry.blast, entry.depth, chain);
        }
      }

      function runAreaDamageChain(blast) {
        var maxDepth = blast.maxChainDepth == null ? 8 : blast.maxChainDepth;
        if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 16) {
          throw new TypeError('area damage maxChainDepth must be an integer from 0 to 16');
        }
        if (activeDamageChain) {
          activeDamageChain.queue.push({ blast: blast, depth: activeDamageChain.currentDepth });
          return activeDamageChain.results;
        }
        var chain = { queue: [{ blast: blast, depth: 0 }], visited: new Set(), currentDepth: 0, maxDepth: maxDepth, results: [] };
        activeDamageChain = chain;
        try { drainDamageChain(chain); }
        finally { activeDamageChain = null; }
        return chain.results;
      }

      function createGeometryMesh(item, sceneObjectId, structureId, segmentId) {
        var mesh = item.shape ? createSegmentVisual(item, 'campaign-' + sceneObjectId) : BABYLON.MeshBuilder.CreateBox('campaign-' + sceneObjectId, {
          width: item.size.width,
          height: item.size.height,
          depth: item.size.depth
        }, scene);
        mesh.position.x = item.position.x;
        mesh.position.y = item.position.y;
        mesh.position.z = item.position.z;
        if (item.rotation) {
          mesh.rotation.x = item.rotation.x;
          mesh.rotation.y = item.rotation.y;
          mesh.rotation.z = item.rotation.z;
        }
        mesh.parent = container;
        meshes.push(mesh);
        if (item.collidable && (item.kind === 'platform' || item.kind === 'elevator')) {
          floorSurfaces.push({ mesh: mesh, halfWidth: item.size.width / 2, halfDepth: item.size.depth / 2, halfHeight: item.size.height / 2 });
        }
        mesh.isPickable = item.kind !== 'decoration';
        mesh.checkCollisions = item.collidable;
        mesh.metadata = {
          campaignStageId: stage.id,
          sceneObjectId: sceneObjectId,
          structureId: structureId || null,
          segmentId: segmentId || null,
          kind: item.kind,
          prefabId: item.prefabId || null,
          materialId: item.materialId || null,
          collidable: item.collidable,
          campaignBurrowable: item.burrowable === true,
          campaignBurrowDepth: item.burrowable === true ? item.burrowDepth : null,
          campaignLavaVent: item.lavaVent === true,
          campaignLavaVentRadius: item.lavaVent === true ? item.lavaVentRadius : null,
          campaignLavaVentBurrowSurfaceId: item.lavaVent === true ? item.burrowSurfaceId : null,
          campaignGeometrySize: { width: item.size.width, height: item.size.height, depth: item.size.depth }
        };
        if (item.collidable) {
          var supportNode = {
            id: sceneObjectId,
            mesh: mesh,
            supportedBy: Array.isArray(item.supportedBy) ? item.supportedBy.slice() : [],
            halfWidth: item.size.width / 2,
            halfHeight: item.size.height / 2,
            halfDepth: item.size.depth / 2,
            active: true,
            falling: false
          };
          supportNodes.push(supportNode);
          supportNodesById[sceneObjectId] = supportNode;
        }
        var material = item.materialId ? resolveMaterial(item.materialId, item, scene) : null;
        if (material) mesh.material = material;
        if (item.kind === 'elevator') {
          mesh.metadata.elevator = true;
          elevators.push({
            id: sceneObjectId,
            mesh: mesh,
            startY: item.position.y,
            travelY: item.elevator.travelY,
            speed: item.elevator.speed,
            direction: 1,
            falling: false,
            halfWidth: item.size.width / 2,
            halfDepth: item.size.depth / 2,
            halfHeight: item.size.height / 2
          });
        }
        if (item.destructible) {
          mesh.metadata.destructible = true;
          var areaTarget = { id: sceneObjectId, structureId: structureId || item.id, segmentId: segmentId || null, mesh: mesh, destructible: null, blastResistance: item.blastResistance == null ? 0 : item.blastResistance, chainReaction: item.chainReaction || null, chainReactionQueued: false };
          areaDamageTargets.push(areaTarget);
          var damageVisualState = { level: 0, cracks: [], fragmentsSpawned: false, detached: false, structureId: structureId || item.id };
          var destructible = root.MWCampaignDestruction.create({
            id: sceneObjectId,
            maxHealth: item.destructible.maxHealth,
            mesh: mesh,
            onDamage: function (event) {
              var detached = detachStructureSegment(event, item, mesh, damageVisualState);
              if (detached) notifySupportLost(sceneObjectId);
              if (!detached) {
                spawnStructureDamageVisual(event, item, mesh, damageVisualState);
                spawnPartialStructureFragments(event, item, mesh, damageVisualState);
              }
              spawnStructureImpact(event, item);
              if (typeof options.onStructureImpact === 'function') {
                options.onStructureImpact(Object.assign({}, event, { structureId: structureId || item.id, segmentId: segmentId || null }));
              }
            },
            onDestroyed: function (event) {
              spawnStructureDebris(mesh, item);
              if (typeof options.onStructureDestroyed === 'function') {
                options.onStructureDestroyed(Object.assign({}, event, { structureId: structureId || item.id, segmentId: segmentId || null }));
              }
              notifySupportLost(sceneObjectId);
              enqueueChainReaction(areaTarget);
            }
          });
          areaTarget.destructible = destructible;
          destructibles.push(destructible);
        }
      }

      try {
        stage.geometry.forEach(function (item) {
          if (Array.isArray(item.segments)) {
            item.segments.forEach(function (segment) {
              var segmentId = item.id + '--' + segment.id;
              createGeometryMesh({
                id: segmentId,
                kind: 'structure',
                position: {
                  x: item.position.x + segment.offset.x,
                  y: item.position.y + segment.offset.y,
                  z: item.position.z + segment.offset.z
                },
                size: segment.size,
                rotation: item.rotation,
                collidable: true,
                materialId: segment.materialId || item.materialId,
                shape: segment.shape || 'box',
                detachAtHealth: segment.detachAtHealth,
                blastResistance: segment.blastResistance,
                chainReaction: segment.chainReaction,
                supportedBy: segment.supportedBy,
                destructible: segment.destructible
              }, segmentId, item.id, segment.id);
            });
          } else {
            createGeometryMesh(item, item.id, null, null);
          }
        });
      } catch (error) {
        meshes.forEach(function (mesh) { mesh.dispose(); });
        container.dispose();
        throw error;
      }

      function damageDebris(target, amount, source) {
        var entry = debris.find(function (candidate) {
          return candidate.mesh === target || candidate.id === target ||
            (candidate.mesh.metadata && candidate.mesh.metadata.sceneObjectId === target);
        });
        if (!entry || !Number.isFinite(amount) || amount <= 0) {
          return { handled: false, ignored: true, reason: 'unknown-or-invalid-debris' };
        }
        var applied = Math.min(entry.health, amount);
        entry.health = Math.max(0, entry.health - applied);
        var destroyed = entry.health <= 0;
        if (destroyed) {
          entry.mesh.checkCollisions = false;
          entry.mesh.isPickable = false;
          entry.mesh.metadata = Object.assign({}, entry.mesh.metadata || {}, { destroyed: true });
          if (typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
          debris.splice(debris.indexOf(entry), 1);
        }
        return { handled: true, id: entry.id, applied: applied, health: entry.health, destroyed: destroyed, source: source || 'unknown' };
      }

      function pushDebris(push) {
        if (!push || !push.position || !push.direction) return 0;
        var dx = Number(push.direction.x) || 0;
        var dz = Number(push.direction.z) || 0;
        var length = Math.hypot(dx, dz);
        if (length < 0.0001) return 0;
        dx /= length; dz /= length;
        var radius = Number.isFinite(push.radius) && push.radius > 0 ? push.radius : 0.8;
        var actorHalfHeight = Number.isFinite(push.halfHeight) && push.halfHeight > 0 ? push.halfHeight : 0.8;
        var strength = Number.isFinite(push.strength) ? Math.max(0, Math.min(8, push.strength)) : 2;
        var pushed = 0;
        debris.forEach(function (entry) {
          if (!entry.pushable) return;
          var mesh = entry.mesh;
          var verticalOverlap = Math.abs(mesh.position.y - push.position.y) <= actorHalfHeight + entry.halfHeight;
          var distance = Math.hypot(mesh.position.x - push.position.x, mesh.position.z - push.position.z);
          if (!verticalOverlap || distance > radius + Math.max(entry.halfWidth, entry.halfDepth) + 0.12) return;
          var impulse = strength / Math.max(0.35, entry.mass);
          entry.vx += dx * impulse;
          entry.vz += dz * impulse;
          entry.vy = Math.max(entry.vy, 0.25);
          entry.grounded = false;
          pushed += 1;
        });
        return pushed;
      }

      function applyDebrisAreaDamage(blast, results) {
        var excluded = Array.isArray(blast.excludeIds) ? blast.excludeIds : [];
        debris.slice().forEach(function (entry) {
          if (excluded.indexOf(entry.id) >= 0) return;
          var dx = entry.mesh.position.x - blast.position.x;
          var dy = entry.mesh.position.y - blast.position.y;
          var dz = entry.mesh.position.z - blast.position.z;
          var distance = Math.hypot(dx, dy, dz);
          if (distance > blast.radius) return;
          var multiplier = blast.falloff === 'constant' ? 1 : Math.max(0, 1 - distance / blast.radius);
          var applied = Math.min(entry.health, blast.damage * multiplier);
          if (applied <= 0) return;
          var result = damageDebris(entry.id, applied, blast.source || 'explosion');
          results.push({
            id: entry.id, debris: true, distance: distance, multiplier: multiplier,
            applied: result.applied, health: result.health, destroyed: result.destroyed,
            source: blast.source || 'explosion'
          });
        });
      }

      return {
        stageId: stage.id,
        root: container,
        meshes: meshes,
        actors: actors,
        destructibles: destructibles,
        elevators: elevators,
        getElevatorState: function () {
          return elevators.map(function (elevator) {
            return {
              id: elevator.id, mesh: elevator.mesh, startY: elevator.startY,
              travelY: elevator.travelY, falling: elevator.falling === true,
              halfWidth: elevator.halfWidth, halfHeight: elevator.halfHeight,
              halfDepth: elevator.halfDepth
            };
          });
        },
        applyAreaDamage: function (blast) {
          if (!blast || !blast.position || !['x', 'y', 'z'].every(function (key) {
            return typeof blast.position[key] === 'number' && Number.isFinite(blast.position[key]);
          })) throw new TypeError('area damage position must contain finite x, y and z');
          if (typeof blast.radius !== 'number' || !Number.isFinite(blast.radius) || blast.radius <= 0) {
            throw new TypeError('area damage radius must be a positive finite number');
          }
          if (typeof blast.damage !== 'number' || !Number.isFinite(blast.damage) || blast.damage <= 0) {
            throw new TypeError('area damage must be a positive finite number');
          }
          var falloff = blast.falloff == null ? 'linear' : blast.falloff;
          if (falloff !== 'linear' && falloff !== 'constant') {
            throw new TypeError('area damage falloff must be linear or constant');
          }
          var results = runAreaDamageChain(blast);
          applyDebrisAreaDamage(blast, results);
          return results;
        },
        damageDebris: damageDebris,
        pushDebris: pushDebris,
        registerExternalFragment: registerExternalFragment,
        getDebrisState: function () { return debris.filter(function (entry) { return entry.mesh && !(typeof entry.mesh.isDisposed === 'function' && entry.mesh.isDisposed()); }).map(function (entry) { return { id: entry.id, mesh: entry.mesh, vx: entry.vx, vy: entry.vy, vz: entry.vz, halfWidth: entry.halfWidth, halfHeight: entry.halfHeight, halfDepth: entry.halfDepth, health: entry.health }; }); },
        update: function (deltaTime) {
          var dt = Number(deltaTime);
          if (!Number.isFinite(dt) || dt <= 0) return [];
          dt = Math.min(dt, 0.25);
          var collapseDeltas = updateStructuralCollapses(dt);
          var elevatorDeltas = elevators.filter(function (elevator) { return !elevator.falling; }).map(function (elevator) {
            var previousY = elevator.mesh.position.y;
            var nextY = previousY + elevator.direction * elevator.speed * dt;
            var upperY = elevator.startY + elevator.travelY;
            if (nextY >= upperY) {
              nextY = upperY;
              elevator.direction = -1;
            } else if (nextY <= elevator.startY) {
              nextY = elevator.startY;
              elevator.direction = 1;
            }
            elevator.mesh.position.y = nextY;
            return {
              id: elevator.id,
              mesh: elevator.mesh,
              previousX: elevator.mesh.position.x,
              previousY: previousY,
              previousZ: elevator.mesh.position.z,
              currentX: elevator.mesh.position.x,
              currentY: nextY,
              currentZ: elevator.mesh.position.z,
              deltaX: 0,
              deltaY: nextY - previousY,
              deltaZ: 0,
              halfWidth: elevator.halfWidth,
              halfDepth: elevator.halfDepth,
              halfHeight: elevator.halfHeight
            };
          });
          impactPuffs.slice().forEach(function (entry) {
            entry.age += dt;
            entry.mesh.position.x += entry.vx * dt;
            entry.mesh.position.y += entry.vy * dt;
            entry.mesh.position.z += entry.vz * dt;
            var progress = Math.min(1, entry.age / entry.lifetime);
            var scale = entry.baseScale * (1 + progress * 2.2);
            entry.mesh.scaling.x = scale;
            entry.mesh.scaling.y = scale;
            entry.mesh.scaling.z = scale;
            entry.mesh.visibility = Math.max(0, 1 - progress);
            if (entry.age >= entry.lifetime) {
              if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
              impactPuffs.splice(impactPuffs.indexOf(entry), 1);
            }
          });
          structureFragments.slice().forEach(function (entry) {
            entry.age += dt;
            if (!entry.grounded) entry.vy -= 9.8 * dt;
            settleFragmentOnPlatforms(entry, dt);
            entry.vx *= Math.max(0, 1 - dt * (entry.grounded ? 2.8 : 0.35));
            entry.vz *= Math.max(0, 1 - dt * (entry.grounded ? 2.8 : 0.35));
            entry.mesh.visibility = Math.max(0, 1 - entry.age / entry.lifetime);
            if (entry.age >= entry.lifetime) {
              if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
              structureFragments.splice(structureFragments.indexOf(entry), 1);
            }
          });
          debris.slice().forEach(function (entry) {
            entry.age += dt;
            if (!entry.grounded) entry.vy -= 9.8 * dt;
            settleFragmentOnPlatforms(entry, dt);
            entry.vx *= Math.max(0, 1 - dt * (entry.grounded ? 2.8 : 0.35));
            entry.vz *= Math.max(0, 1 - dt * (entry.grounded ? 2.8 : 0.35));
            entry.mesh.visibility = Math.max(0, 1 - entry.age / entry.lifetime);
            if (entry.age >= entry.lifetime) {
              if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
              debris.splice(debris.indexOf(entry), 1);
            }
          });
          return elevatorDeltas.concat(collapseDeltas);
        },
        get debris() { return debris.map(function (entry) { return entry.mesh; }).concat(structureFragments.map(function (entry) { return entry.mesh; })); },
        get structureFragments() { return structureFragments.map(function (entry) { return entry.mesh; }); },
        get structuralCollapses() { return structuralCollapses.map(function (entry) { return entry.node.mesh; }); },
        get impactPuffs() { return impactPuffs.map(function (entry) { return entry.mesh; }); },
        get damageCracks() { return damageCracks.slice(); },
        get damageMarks() { return damageMarks.slice(); },
        spawn: JSON.parse(JSON.stringify(stage.spawn)),
        exit: JSON.parse(JSON.stringify(stage.exit)),
        dispose: function () {
          debris.forEach(function (entry) { if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose(); });
          debris.length = 0;
          structureFragments.forEach(function (entry) { if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose(); });
          structureFragments.length = 0;
          structuralCollapses.forEach(function (entry) {
            entry.node.mesh.checkCollisions = false;
            if (entry.node.mesh && typeof entry.node.mesh.dispose === 'function') entry.node.mesh.dispose();
          });
          structuralCollapses.length = 0;
          impactPuffs.forEach(function (entry) { if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose(); });
          impactPuffs.length = 0;
          damageCracks.forEach(function (crack) { if (crack && typeof crack.dispose === 'function') crack.dispose(); });
          damageCracks.length = 0;
          damageMarks.forEach(function (mark) { if (mark && typeof mark.dispose === 'function') mark.dispose(); });
          damageMarks.length = 0;
          Object.keys(damageMaterials).forEach(function (key) { if (damageMaterials[key] && typeof damageMaterials[key].dispose === 'function') damageMaterials[key].dispose(); });
          Object.keys(impactMaterials).forEach(function (key) { if (impactMaterials[key] && typeof impactMaterials[key].dispose === 'function') impactMaterials[key].dispose(); });
          meshes.forEach(function (mesh) { mesh.dispose(); });
          container.dispose();
        }
      };
    }

    return Object.freeze({ build: build });
  }

  root.MWCampaignSceneBuilder = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
