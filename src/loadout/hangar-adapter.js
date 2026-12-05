(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MWHangarAdapter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function create(options) {
    options = options || {};
    var domain = options.domain || (typeof globalThis !== 'undefined' && globalThis.MWLoadouts);
    var catalog = options.catalog || (typeof globalThis !== 'undefined' && globalThis.MWCatalog);
    if (!domain || !catalog) throw new Error('Loadout domain and mech catalog are required');

    var inventory = domain.createInventory([]);
    var equipped = {};
    var sequence = 0;
    var current = clone(options.initialLoadout || {
      bodyType: 'biped',
      headId: 'visor_tatico',
      rightArmId: 'metralhadora_laser',
      leftArmId: 'sabre_plasma',
      drillId: null
    });

    var lastLeftArmId = current.leftArmId || (catalog.leftArms[0] && catalog.leftArms[0].id) || null;
    var lastDrillId = current.drillId || (catalog.drills[0] && catalog.drills[0].id) || null;

    function definitionFor(slot, id) {
      if (slot === 'body') return { id: id, name: id, stage: 1 };
      var source = slot === 'head' ? catalog.heads :
        slot === 'rightArm' ? catalog.rightArms :
        slot === 'leftArm' ? catalog.leftArms :
        slot === 'drill' ? catalog.drills : [];
      return source.find(function (item) { return item.id === id; }) || null;
    }

    function createOrGetPart(slot, id) {
      var key = slot + ':' + id;
      if (equipped[key]) return equipped[key];
      var definition = definitionFor(slot, id);
      if (!definition) throw new Error('Unknown ' + slot + ' definition: ' + id);
      sequence += 1;
      var part = domain.createPartInstance({
        instanceId: 'mw-' + slot + '-' + sequence,
        slot: slot,
        definitionId: id,
        model: clone(definition),
        rarity: 'Comum',
        attributes: {},
        paint: null
      });
      inventory = domain.addPart(inventory, part);
      equipped[key] = part;
      return part;
    }

    function partFor(slot, id) {
      return id == null || id === '' ? null : createOrGetPart(slot, id);
    }

    function seedLoadout() {
      var parts = [
        partFor('body', current.bodyType),
        partFor('head', current.headId),
        partFor('rightArm', current.rightArmId),
        partFor('leftArm', current.leftArmId),
        partFor('drill', current.drillId)
      ].filter(Boolean);
      current = domain.equipParts({
        bodyType: current.bodyType,
        headId: current.headId,
        rightArmId: current.rightArmId,
        leftArmId: current.leftArmId,
        drillId: current.drillId
      }, parts);
    }

    function equip(slot, definitionId) {
      var part = partFor(slot, definitionId);
      if (!part) throw new Error('A part definition is required');
      var next = domain.equipPart(current, part);
      current = next;
      if (slot === 'leftArm') lastLeftArmId = definitionId;
      if (slot === 'drill') lastDrillId = definitionId;
      return snapshot();
    }

    function changeBody(bodyType) {
      var body = partFor('body', bodyType);
      if (current.leftArmId) lastLeftArmId = current.leftArmId;
      if (current.drillId) lastDrillId = current.drillId;
      var dependent = bodyType === 'flyer'
        ? partFor('drill', current.drillId || lastDrillId)
        : partFor('leftArm', current.leftArmId || lastLeftArmId);
      var next = domain.equipParts(current, [body, dependent]);
      current = next;
      return snapshot();
    }

    function snapshot() {
      return {
        loadout: clone(current),
        inventory: clone(inventory),
        equippedInstanceIds: {
          body: (partFor('body', current.bodyType) || {}).instanceId || null,
          head: (partFor('head', current.headId) || {}).instanceId || null,
          rightArm: (partFor('rightArm', current.rightArmId) || {}).instanceId || null,
          leftArm: (partFor('leftArm', current.leftArmId) || {}).instanceId || null,
          drill: (partFor('drill', current.drillId) || {}).instanceId || null
        }
      };
    }

    seedLoadout();
    return Object.freeze({
      equip: equip,
      changeBody: changeBody,
      snapshot: snapshot
    });
  }

  return Object.freeze({ create: create });
});
