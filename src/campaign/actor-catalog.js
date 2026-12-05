(function (root) {
  'use strict';

  var BODY_TYPES = ['biped', 'spider', 'tank', 'flyer'];

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function create(options) {
    options = options || {};
    var catalog = options.catalog || root.MWCatalog;
    var loadouts = options.loadouts || root.MWLoadouts;
    var rewards = options.rewards || root.MWCampaignRewards;
    var enemyDefinitions = Array.isArray(options.enemyDefinitions) ? options.enemyDefinitions : [];
    var rewardDefinitions = options.rewardDefinitions || [{ id: 'campaign-hidden-part', kind: 'random-part' }];

    if (!catalog || !loadouts || !rewards) {
      throw new Error('Mech catalog, loadout rules and campaign rewards are required');
    }

    function findById(items, id) {
      return Array.isArray(items) ? items.find(function (item) { return item && item.id === id; }) || null : null;
    }

    function validateLoadout(loadout) {
      var result = loadouts.validateLoadout(loadout);
      if (!result.valid) throw new Error('Invalid mech loadout: ' + result.errors.join('; '));
      if (!findById(catalog.heads, loadout.headId)) throw new Error('Unknown mech head: ' + loadout.headId);
      if (!findById(catalog.rightArms, loadout.rightArmId)) throw new Error('Unknown mech right arm: ' + loadout.rightArmId);
      if (loadout.leftArmId && !findById(catalog.leftArms, loadout.leftArmId)) throw new Error('Unknown mech left arm: ' + loadout.leftArmId);
      if (loadout.drillId && !findById(catalog.drills, loadout.drillId)) throw new Error('Unknown mech drill: ' + loadout.drillId);
      return clone(loadout);
    }

    function createCatalogDefaultLoadout(bodyType) {
      var head = catalog.heads && catalog.heads[0];
      var rightArm = catalog.rightArms && catalog.rightArms[0];
      var leftArm = catalog.leftArms && catalog.leftArms[0];
      var drill = catalog.drills && catalog.drills[0];
      if (!head || !rightArm) throw new Error('Catalog has no minimum parts to build a campaign mech');
      return {
        bodyType: bodyType,
        headId: head.id,
        rightArmId: rightArm.id,
        leftArmId: bodyType === 'flyer' ? null : (leftArm && leftArm.id),
        drillId: bodyType === 'flyer' ? (drill && drill.id) : null
      };
    }

    function resolveMech(id, descriptor) {
      if (BODY_TYPES.indexOf(id) < 0) throw new Error('Unknown campaign mech definition: ' + id);
      var loadout = descriptor && descriptor.loadout;
      if (!loadout && typeof options.resolveMechLoadout === 'function') {
        loadout = options.resolveMechLoadout(id, descriptor || {});
      }
      if (!loadout) loadout = createCatalogDefaultLoadout(id);
      if (!loadout) throw new Error('No real loadout registered for campaign mech: ' + id);
      loadout = validateLoadout(loadout);
      if (loadout.bodyType !== id) throw new Error('Campaign mech body does not match its loadout: ' + id);
      return Object.freeze({ id: id, bodyType: id, loadout: loadout });
    }

    function resolveEnemy(id) {
      var definition = findById(enemyDefinitions, id);
      if (!definition) throw new Error('Unknown campaign enemy definition: ' + id);
      return clone(definition);
    }

    function resolveReward(id, stageId) {
      var definition = findById(rewardDefinitions, id);
      if (!definition) throw new Error('Unknown campaign reward definition: ' + id);
      if (definition.kind === 'random-part') {
        if (!stageId) throw new Error('A stage ID is required to resolve a hidden-part reward');
        return rewards.create ? rewards.create({ catalog: catalog }).roll(stageId) : rewards.roll(stageId);
      }
      if (typeof definition.resolve === 'function') return definition.resolve(stageId);
      throw new Error('Campaign reward definition has no resolver: ' + id);
    }

    function validateActor(actor) {
      if (!actor || typeof actor !== 'object') throw new TypeError('Campaign actor is required');
      if (actor.kind === 'neutral-mech') return resolveMech(actor.mechDefinitionId, actor);
      if (actor.kind === 'enemy') return resolveEnemy(actor.enemyDefinitionId);
      if (actor.kind === 'pickup') return findById(rewardDefinitions, actor.rewardId) || (function () {
        throw new Error('Unknown campaign reward definition: ' + actor.rewardId);
      })();
      if (['checkpoint', 'exit'].indexOf(actor.kind) >= 0) return true;
      throw new Error('Unsupported campaign actor kind: ' + actor.kind);
    }

    return Object.freeze({
      validateActor: validateActor,
      resolveMech: resolveMech,
      createDefaultLoadout: createCatalogDefaultLoadout,
      resolveEnemy: resolveEnemy,
      resolveReward: resolveReward,
      listMechDefinitions: function () {
        return BODY_TYPES.map(function (id) { return Object.freeze({ id: id, bodyType: id }); });
      },
      listEnemyDefinitions: function () { return enemyDefinitions.map(clone); },
      listRewardDefinitions: function () { return rewardDefinitions.map(function (item) { return { id: item.id, kind: item.kind }; }); }
    });
  }

  root.MWCampaignActorCatalog = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
