(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MWGarage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function create(options) {
    options = options || {};
    var domain = options.domain || (typeof globalThis !== 'undefined' && globalThis.MWLoadouts);
    var catalog = options.catalog || (typeof globalThis !== 'undefined' && globalThis.MWCatalog);
    var random = typeof options.random === 'function' ? options.random : Math.random;
    if (!domain || !catalog) throw new Error('Loadout domain and mech catalog are required');

    var inventory = domain.createInventory([]);
    var sequence = 0;

    function choose(list) {
      if (!Array.isArray(list) || list.length === 0) throw new Error('Cannot choose from an empty part catalog');
      var value = Number(random());
      if (!Number.isFinite(value)) value = 0;
      var index = Math.max(0, Math.min(list.length - 1, Math.floor(value * list.length)));
      return list[index];
    }

    function createPart(slot, definition) {
      if (!definition || typeof definition.id !== 'string') throw new Error('Invalid catalog definition for ' + slot);
      sequence += 1;
      var instance = domain.createPartInstance({
        instanceId: 'garage-initial-' + sequence,
        slot: slot,
        definitionId: definition.id,
        model: clone(definition),
        rarity: 'Comum',
        attributes: {},
        paint: null,
        protectedFromBet: true,
        protectedFromModification: true
      });
      inventory = domain.addPart(inventory, instance);
      return instance;
    }

    var bodyType = choose(domain.MECH_TYPES);
    var head = createPart('head', choose(catalog.heads));
    var rightArm = createPart('rightArm', choose(catalog.rightArms));
    var parts = [createPart('body', { id: bodyType, name: bodyType })];
    parts.push(head, rightArm);
    var leftArm = null;
    var drill = null;

    if (bodyType === 'flyer') drill = createPart('drill', choose(catalog.drills));
    else leftArm = createPart('leftArm', choose(catalog.leftArms));

    var loadout = {
      bodyType: bodyType,
      headId: head.definitionId,
      rightArmId: rightArm.definitionId,
      leftArmId: leftArm ? leftArm.definitionId : null,
      drillId: drill ? drill.definitionId : null
    };
    var validation = domain.validateLoadout(loadout);
    if (!validation.valid) throw new Error('Generated initial mech is invalid: ' + validation.errors.join('; '));

    var initialMech = Object.freeze({
      slotIndex: 0,
      locked: true,
      protectedFromBet: true,
      loadout: clone(loadout),
      partInstanceIds: parts.map(function (part) { return part.instanceId; })
    });
    var slots = [initialMech, null, null, null, null, null, null];

    function snapshot() {
      return {
        slots: clone(slots),
        inventory: clone(inventory),
        activeSlot: 0
      };
    }

    return Object.freeze({
      getSnapshot: snapshot,
      getInitialLoadout: function () { return clone(loadout); },
      validate: function () { return domain.validateLoadout(loadout); }
    });
  }

  return Object.freeze({ create: create });
});
