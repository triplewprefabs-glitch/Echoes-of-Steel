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
          mesh.position.z = item.position.z;\n          if (item.rotation) {\n            mesh.rotation.x = item.rotation.x;\n            mesh.rotation.y = item.rotation.y;\n            mesh.rotation.z = item.rotation.z;\n          }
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
          if (item.destructible) {
            mesh.metadata.destructible = true;
            var destructible = root.MWCampaignDestruction.create({
              id: item.id,
              maxHealth: item.destructible.maxHealth,
              mesh: mesh,
              onDestroyed: options.onStructureDestroyed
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
        spawn: JSON.parse(JSON.stringify(stage.spawn)),
        exit: JSON.parse(JSON.stringify(stage.exit)),
        dispose: function () {
          meshes.forEach(function (mesh) { mesh.dispose(); });
          container.dispose();
        }
      };
    }

    return Object.freeze({ build: build });
  }

  root.MWCampaignSceneBuilder = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
