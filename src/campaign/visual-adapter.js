(function (root) {
  'use strict';
  function create(options) {
    options = options || {};
    var spawnEnemy = options.spawnEnemy || function (descriptor, context, definition) {
      if (!root.MWCampaignVisuals || typeof root.MWCampaignVisuals.createEnemy !== 'function') {
        throw new Error('The game enemy visual bridge is not ready; register a visual factory for ' +
          (definition && definition.visualId || descriptor.enemyDefinitionId));
      }
      return root.MWCampaignVisuals.createEnemy(descriptor, context, definition);
    };
    var state = options.mechState || root.MWCampaignMechState.create({
      storage: options.storage,
      originalMech: options.originalMech
    });
    if (!root.MWCampaignActorFactory) throw new Error('Campaign actor factory module is required');
    function spawnMech(descriptor, context) {
      if (!root.MWCampaignVisuals || typeof root.MWCampaignVisuals.createNeutralMech !== 'function') {
        throw new Error('The game 3D mech visual bridge is not ready');
      }
      return root.MWCampaignVisuals.createNeutralMech(descriptor, context);
    }
    return root.MWCampaignActorFactory.create({
      mechState: state,
      spawnMech: spawnMech,
      spawnEnemy: spawnEnemy,
      spawnOther: options.spawnOther,
      resolveMechLoadout: options.resolveMechLoadout,
      transferControl: options.transferControl
    });
  }
  root.MWCampaignVisualAdapter = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
