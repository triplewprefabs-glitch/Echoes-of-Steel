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
      var elevators = [];
      var debris = [];
      var debrisSequence = 0;
      var debrisLifetime = Number.isFinite(options.debrisLifetime) && options.debrisLifetime > 0 ? options.debrisLifetime : 2.8;
      var maxDebris = Number.isInteger(options.maxDebris) && options.maxDebris > 0 ? options.maxDebris : 48;

      function spawnStructureDebris(sourceMesh, item) {
        var count = Math.min(8, Math.max(4, Math.ceil((item.size.width * item.size.height) / 2)));
        for (var i = 0; i < count; i += 1) {
          while (debris.length >= maxDebris) {
            var oldest = debris.shift();
            if (oldest.mesh && typeof oldest.mesh.dispose === 'function') oldest.mesh.dispose();
          }
          var seed = ++debrisSequence;
          var sx = Math.max(0.12, Math.min(item.size.width * 0.32, 0.55));
          var sy = Math.max(0.12, Math.min(item.size.height * 0.32, 0.55));
          var sz = Math.max(0.12, Math.min(item.size.depth * 0.32, 0.55));
          var shard = BABYLON.MeshBuilder.CreateBox('campaign-debris-' + item.id + '-' + seed, { width: sx, height: sy, depth: sz }, scene);
          shard.parent = container;
          shard.position.x = sourceMesh.position.x + (Math.random() - 0.5) * item.size.width * 0.7;
          shard.position.y = sourceMesh.position.y + (Math.random() - 0.5) * item.size.height * 0.7;
          shard.position.z = sourceMesh.position.z + (Math.random() - 0.5) * item.size.depth * 0.7;
          shard.rotation = shard.rotation || { x: 0, y: 0, z: 0 };
          shard.checkCollisions = false;
          shard.isPickable = false;
          shard.material = sourceMesh.material || null;
          debris.push({ mesh: shard, vx: (Math.random() - 0.5) * 5, vy: 1.5 + Math.random() * 3.5, vz: (Math.random() - 0.5) * 3, rx: (Math.random() - 0.5) * 8, ry: (Math.random() - 0.5) * 8, rz: (Math.random() - 0.5) * 8, age: 0, lifetime: debrisLifetime });
        }
      }
      var actors = stage.actors.map(function (actor) {
        return JSON.parse(JSON.stringify(actor));
      });

      try {
        stage.geometry.forEach(function (item) {
          var mesh = BABYLON.MeshBuilder.CreateBox('campaign-' + item.id, {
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
          mesh.isPickable = item.kind !== 'decoration';
          mesh.checkCollisions = item.collidable;
          mesh.metadata = {
            campaignStageId: stage.id,
            sceneObjectId: item.id,
            kind: item.kind,
            prefabId: item.prefabId || null,
            materialId: item.materialId || null,
            collidable: item.collidable
          };
          var material = item.materialId ? resolveMaterial(item.materialId, item, scene) : null;
          if (material) mesh.material = material;
          if (item.kind === 'elevator') {
            mesh.metadata.elevator = true;
            elevators.push({
              id: item.id,
              mesh: mesh,
              startY: item.position.y,
              travelY: item.elevator.travelY,
              speed: item.elevator.speed,
              direction: 1,
              halfWidth: item.size.width / 2,
              halfDepth: item.size.depth / 2,
              halfHeight: item.size.height / 2
            });
          }
          if (item.destructible) {
            mesh.metadata.destructible = true;
            var destructible = root.MWCampaignDestruction.create({
              id: item.id,
              maxHealth: item.destructible.maxHealth,
              mesh: mesh,
              onDamage: function (event) { if (typeof options.onStructureImpact === 'function') options.onStructureImpact(event); },
              onDestroyed: function (event) {
                spawnStructureDebris(mesh, item);
                if (typeof options.onStructureDestroyed === 'function') options.onStructureDestroyed(event);
              }
            });
            destructibles.push(destructible);
          }
        });
      } catch (error) {
        meshes.forEach(function (mesh) { mesh.dispose(); });
        container.dispose();
        throw error;
      }

      return {
        stageId: stage.id,
        root: container,
        meshes: meshes,
        actors: actors,
        destructibles: destructibles,
        elevators: elevators,
        update: function (deltaTime) {
          var dt = Number(deltaTime);
          if (!Number.isFinite(dt) || dt <= 0) return [];
          dt = Math.min(dt, 0.25);
          var elevatorDeltas = elevators.map(function (elevator) {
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
              previousY: previousY,
              currentY: nextY,
              deltaY: nextY - previousY,
              halfWidth: elevator.halfWidth,
              halfDepth: elevator.halfDepth,
              halfHeight: elevator.halfHeight
            };
          });
          debris.slice().forEach(function (entry) {
            entry.age += dt;
            entry.vy -= 9.8 * dt;
            entry.mesh.position.x += entry.vx * dt;
            entry.mesh.position.y += entry.vy * dt;
            entry.mesh.position.z += entry.vz * dt;
            entry.mesh.rotation.x += entry.rx * dt;
            entry.mesh.rotation.y += entry.ry * dt;
            entry.mesh.rotation.z += entry.rz * dt;
            entry.vx *= Math.max(0, 1 - dt * 0.8);
            entry.vz *= Math.max(0, 1 - dt * 0.8);
            entry.mesh.visibility = Math.max(0, 1 - entry.age / entry.lifetime);
            if (entry.age >= entry.lifetime) {
              if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose();
              debris.splice(debris.indexOf(entry), 1);
            }
          });
          return elevatorDeltas;
        },
        get debris() { return debris.map(function (entry) { return entry.mesh; }); },
        spawn: JSON.parse(JSON.stringify(stage.spawn)),
        exit: JSON.parse(JSON.stringify(stage.exit)),
        dispose: function () {
          debris.forEach(function (entry) { if (entry.mesh && typeof entry.mesh.dispose === 'function') entry.mesh.dispose(); });
          debris.length = 0;
          meshes.forEach(function (mesh) { mesh.dispose(); });
          container.dispose();
        }
      };
    }

    return Object.freeze({ build: build });
  }

  root.MWCampaignSceneBuilder = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
