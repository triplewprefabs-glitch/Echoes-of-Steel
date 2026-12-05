// Regras puras de inventário e montagem. Não depende do Babylon.js nem do DOM.
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MWLoadouts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MECH_TYPES = Object.freeze(['biped', 'spider', 'tank', 'flyer']);
  var PART_SLOTS = Object.freeze(['body', 'head', 'rightArm', 'leftArm', 'drill']);
  var LOADOUT_FIELD = Object.freeze({ body: 'bodyType', head: 'headId', rightArm: 'rightArmId', leftArm: 'leftArmId', drill: 'drillId' });

  function cloneData(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
  }

  function createPartInstance(data) {
    if (!data || !isNonEmptyString(data.instanceId)) throw new TypeError('Part instanceId is required');
    if (PART_SLOTS.indexOf(data.slot) < 0) throw new TypeError('Invalid part slot: ' + data.slot);
    if (!isNonEmptyString(data.definitionId)) throw new TypeError('Part definitionId is required');
    if (!isNonEmptyString(data.rarity)) throw new TypeError('Part rarity is required');
    return Object.freeze({
      instanceId: data.instanceId,
      slot: data.slot,
      definitionId: data.definitionId,
      model: cloneData(data.model == null ? null : data.model),
      rarity: data.rarity,
      attributes: cloneData(data.attributes == null ? {} : data.attributes),
      paint: cloneData(data.paint == null ? null : data.paint),
      protectedFromBet: data.protectedFromBet === true,
      protectedFromModification: data.protectedFromModification === true
    });
  }

  function createInventory(parts) {
    var inventory = { parts: [] };
    (parts || []).forEach(function (part) { inventory = addPart(inventory, part); });
    return inventory;
  }

  function addPart(inventory, part) {
    if (!inventory || !Array.isArray(inventory.parts)) throw new TypeError('Invalid inventory');
    var normalized = createPartInstance(part);
    if (inventory.parts.some(function (item) { return item.instanceId === normalized.instanceId; })) {
      throw new Error('Duplicate part instanceId: ' + normalized.instanceId);
    }
    return { parts: inventory.parts.concat([normalized]) };
  }

  function canBetPart(part) {
    if (!part || !isNonEmptyString(part.instanceId)) return { valid: false, reason: 'Invalid part' };
    if (part.protectedFromBet === true || part.protectedFromModification === true) {
      return { valid: false, reason: 'This part belongs to the protected initial mech and cannot be wagered' };
    }
    return { valid: true, reason: '' };
  }

  function removePart(inventory, instanceId) {
    if (!inventory || !Array.isArray(inventory.parts)) throw new TypeError('Invalid inventory');
    var target = inventory.parts.find(function (part) { return part.instanceId === instanceId; });
    if (target && target.protectedFromModification === true) {
      return { inventory: inventory, removed: false, reason: 'This part belongs to a locked mech slot' };
    }
    var found = !!target;
    return { inventory: { parts: inventory.parts.filter(function (part) { return part.instanceId !== instanceId; }) }, removed: found, reason: '' };
  }

  function validateLoadout(loadout) {
    var errors = [];
    if (!loadout || typeof loadout !== 'object') return { valid: false, errors: ['Loadout is required'] };
    if (MECH_TYPES.indexOf(loadout.bodyType) < 0) errors.push('Invalid mech bodyType');
    if (!isNonEmptyString(loadout.headId)) errors.push('A head is required');
    if (!isNonEmptyString(loadout.rightArmId)) errors.push('A right arm is required');

    if (loadout.bodyType === 'flyer') {
      if (loadout.leftArmId != null && loadout.leftArmId !== '') errors.push('Flyer mechs cannot equip a left arm');
      if (!isNonEmptyString(loadout.drillId)) errors.push('Flyer mechs require a drill');
    } else if (MECH_TYPES.indexOf(loadout.bodyType) >= 0) {
      if (!isNonEmptyString(loadout.leftArmId)) errors.push('A left arm is required for this mech type');
      if (loadout.drillId != null && loadout.drillId !== '') errors.push('Drills are exclusive to flyer mechs');
    }
    return { valid: errors.length === 0, errors: errors };
  }

  function canEquipPart(loadout, part) {
    if (!part || PART_SLOTS.indexOf(part.slot) < 0) return { valid: false, reason: 'Invalid part' };
    var bodyType = part.slot === 'body' ? part.definitionId : loadout && loadout.bodyType;
    if (part.slot === 'body' && MECH_TYPES.indexOf(bodyType) < 0) return { valid: false, reason: 'Invalid mech body' };
    if (part.slot === 'leftArm' && bodyType === 'flyer') return { valid: false, reason: 'Flyer mechs cannot equip a left arm' };
    if (part.slot === 'drill' && bodyType !== 'flyer') return { valid: false, reason: 'Drills are exclusive to flyer mechs' };
    return { valid: true, reason: '' };
  }

  function equipParts(loadout, parts) {
    if (!Array.isArray(parts) || parts.length === 0) throw new TypeError('At least one part is required');
    var next = Object.assign({}, loadout);
    var bodyPart = parts.find(function (part) { return part && part.slot === 'body'; });
    if (bodyPart) {
      var bodyCompatibility = canEquipPart(next, bodyPart);
      if (!bodyCompatibility.valid) throw new Error(bodyCompatibility.reason);
      next.bodyType = bodyPart.definitionId;
      if (next.bodyType === 'flyer') next.leftArmId = null;
      else next.drillId = null;
    }
    parts.filter(function (part) { return part && part.slot !== 'body'; }).forEach(function (part) {
      var compatibility = canEquipPart(next, part);
      if (!compatibility.valid) throw new Error(compatibility.reason);
      next[LOADOUT_FIELD[part.slot]] = part.definitionId;
    });
    var validation = validateLoadout(next);
    if (!validation.valid) throw new Error(validation.errors.join('; '));
    return next;
  }

  function equipPart(loadout, part) {
    return equipParts(loadout, [part]);
  }

  function createMechSlots(initialLoadout) {
    var validation = validateLoadout(initialLoadout);
    if (!validation.valid) throw new Error('Invalid initial mech: ' + validation.errors.join('; '));
    return [cloneData(initialLoadout), null, null, null, null, null, null];
  }

  return Object.freeze({
    MECH_TYPES: MECH_TYPES,
    PART_SLOTS: PART_SLOTS,
    createPartInstance: createPartInstance,
    createInventory: createInventory,
    addPart: addPart,
    removePart: removePart,
    canBetPart: canBetPart,
    validateLoadout: validateLoadout,
    canEquipPart: canEquipPart,
    equipPart: equipPart,
    equipParts: equipParts,
    createMechSlots: createMechSlots
  });
});
