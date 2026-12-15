(function (root) {
  'use strict';
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function create(options) {
    options = options || {};
    var state = options.mechState || (root.MWCampaignMechState && root.MWCampaignMechState.create({
      storage: options.storage, originalMech: options.originalMech
    }));
    if (!state) throw new Error('Campaign mech state module is required');
    var spawnMech = options.spawnMech;
    var spawnEnemy = options.spawnEnemy;
    var enemyCatalog = options.enemyCatalog || root.MWCampaignEnemyRegistry || null;
    if (typeof spawnMech !== 'function') throw new TypeError('spawnMech adapter is required');
    var actors = Object.create(null);
    var controlled = null;
    function createActor(descriptor, context) {
      context = Object.assign({}, context || {}, {
        collisionBounds: clone(descriptor.collisionBounds || null)
      });
      var instance;
      if (descriptor.kind === 'neutral-mech') {
        var resolvedLoadout = descriptor.loadout || (typeof options.resolveMechLoadout === 'function'
          ? options.resolveMechLoadout(descriptor.mechDefinitionId, descriptor) : null);
        if (!resolvedLoadout) throw new Error('Neutral mech loadout could not be resolved');
        descriptor = Object.assign({}, descriptor, { loadout: clone(resolvedLoadout) });
        instance = spawnMech(descriptor, context, { neutral: true, pilotable: true });
      } else if (descriptor.kind === 'enemy') {
        if (typeof spawnEnemy !== 'function') throw new Error('spawnEnemy adapter is required for campaign enemies');
        var enemyDefinition = enemyCatalog && typeof enemyCatalog.resolve === 'function'
          ? enemyCatalog.resolve(descriptor.enemyDefinitionId) : null;
        var enemyContext = Object.assign({}, context, {
          enemyDefinition: enemyDefinition ? clone(enemyDefinition) : null
        });
        instance = spawnEnemy(descriptor, enemyContext, enemyDefinition ? clone(enemyDefinition) : null);
      } else {
        if (typeof options.spawnOther !== 'function') throw new Error('spawnOther adapter is required for ' + descriptor.kind);
        instance = options.spawnOther(descriptor, context);
      }
      if (!instance || typeof instance !== 'object') throw new TypeError('Actor adapter failed for ' + descriptor.id);
      if (descriptor.collisionBounds) {
        var collisionBounds = clone(descriptor.collisionBounds);
        instance.campaignCollisionBounds = collisionBounds;
        [instance.physicsRoot, instance.root].forEach(function (node) {
          if (!node || typeof node !== 'object') return;
          node.metadata = Object.assign({}, node.metadata || {}, {
            campaignActorId: descriptor.id,
            campaignCollisionBounds: clone(collisionBounds)
          });
        });
      }
      var record = {
        descriptor: clone(descriptor), instance: instance, kind: descriptor.kind, stageId: context.stageId,
        enemyDefinition: descriptor.kind === 'enemy' ? clone(enemyDefinition) : null
      };
      if (descriptor.kind === 'enemy') {
        instance.campaignEnemyDefinition = clone(enemyDefinition);
        instance.campaignBehaviorConfig = clone(enemyDefinition && enemyDefinition.behavior || null);
        instance.campaignBehaviorCallbacks = instance.campaignBehaviorCallbacks ||
          instance.campaignVisualCallbacks || null;
        var bossVisualConfig = enemyDefinition && enemyDefinition.visualConfig || {};
        if (bossVisualConfig.archetype === 'boss') {
          instance.campaignBossActor = true;
          instance.campaignBossType = bossVisualConfig.bossType;
          instance.pilotable = false;
          instance.campaignStealable = false;
          [instance.root, instance.physicsRoot].forEach(function (node) {
            if (!node || typeof node !== 'object') return;
            node.metadata = Object.assign({}, node.metadata || {}, {
              campaignBoss: true,
              campaignBossType: bossVisualConfig.bossType,
              campaignBossPhase: bossVisualConfig.bossType === 'flyer_mech' ? 'sweep' : null,
              campaignPlayerMech: false,
              campaignStealable: false
            });
          });
          if (bossVisualConfig.bossType === 'flyer_mech' && instance.campaignBehaviorConfig) {
            instance.campaignBehaviorConfig.tactic = 'boss-aerial-sweep';
          }
          if (bossVisualConfig.bossType === 'metal_worm' && instance.campaignBehaviorConfig) {
            instance.campaignBehaviorConfig.tactic = 'boss-underground-lava';
          }
        }
      }
      actors[descriptor.id] = record;
      instance.campaignActorId = descriptor.id;
      instance.campaignKind = descriptor.kind;
      instance.pilotable = descriptor.kind === 'neutral-mech' && descriptor.pilotable === true;
      if (descriptor.kind === 'rescue-target') {
        instance.rescued = descriptor.rescued === true;
        instance.rescuable = descriptor.rescuable !== false;
      }
      if (descriptor.kind === 'checkpoint') instance.activated = descriptor.activated === true;
      instance.claim = descriptor.kind === 'neutral-mech' ? function () { return claim(descriptor.id); } : undefined;
      return {
        id: descriptor.id, instance: instance,
        dispose: function () {
          if (controlled === record) controlled = null;
          delete actors[descriptor.id];
          if (typeof instance.dispose === 'function') instance.dispose();
        }
      };
    }
    function claim(actorId) {
      var record = actors[actorId];
      if (!record || record.kind !== 'neutral-mech' || record.descriptor.pilotable !== true) {
        throw new Error('This campaign actor is not a claimable neutral mech');
      }
      var mechDefinitionId = record.descriptor.mechDefinitionId;
      var loadout = clone(record.descriptor.loadout || (typeof options.resolveMechLoadout === 'function'
        ? options.resolveMechLoadout(mechDefinitionId, record.descriptor) : null));
      if (!loadout) throw new Error('Neutral mech loadout could not be resolved');
      if (typeof options.transferControl !== 'function') throw new Error('transferControl adapter is required');
      var previous = controlled;
      options.transferControl(previous && previous.instance || null, record.instance, { actorId: actorId });
      controlled = record;
      state.claimAbandoned(actorId, mechDefinitionId, loadout);
      return state.get();
    }
    function setControlledMech(mech) {
      if (!mech || !mech.instance) throw new TypeError('Controlled campaign mech record is required');
      controlled = mech;
      return state.set(mech.state);
    }
    function getActors() { return Object.keys(actors).map(function (id) { return actors[id].instance; }); }
    return Object.freeze({
      create: createActor, claim: claim, getActors: getActors,
      getActor: function (id) { return actors[id] || null; },
      getControlled: function () { return controlled ? controlled.instance : null; },
      getMechState: function () { return state.get(); },
      begin: function () { return state.begin(); },
      setControlledMech: setControlledMech,
      dispose: function () {
        Object.keys(actors).forEach(function (id) {
          var record = actors[id];
          if (record.instance && typeof record.instance.dispose === 'function') record.instance.dispose();
          delete actors[id];
        });
        controlled = null;
      }
    });
  }
  root.MWCampaignActorFactory = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
