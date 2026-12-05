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
    var slots = [null, null, null, null, null, null, null];
    var activeSlot = 0;
    var claimedRewardMapIds = [];

    function choose(list) {
      if (!Array.isArray(list) || list.length === 0) throw new Error('Cannot choose from an empty part catalog');
      var value = Number(random());
      if (!Number.isFinite(value)) value = 0;
      var index = Math.max(0, Math.min(list.length - 1, Math.floor(value * list.length)));
      return list[index];
    }

    function definitionFor(slot, id) {
      if (slot === 'body') return { id: id, name: id, stage: 1 };
      var source = slot === 'head' ? catalog.heads :
        slot === 'rightArm' ? catalog.rightArms :
        slot === 'leftArm' ? catalog.leftArms :
        slot === 'drill' ? catalog.drills : [];
      return source.find(function (item) { return item.id === id; }) || null;
    }

    function createPart(slot, definition, protectedPart, metadata) {
      metadata = metadata || {};
      if (!definition || typeof definition.id !== 'string') throw new Error('Invalid catalog definition for ' + slot);
      sequence += 1;
      var instance = domain.createPartInstance({
        instanceId: 'garage-part-' + sequence,
        slot: slot,
        definitionId: definition.id,
        model: clone(definition),
        rarity: metadata.rarity || 'Comum',
        attributes: metadata.attributes || {},
        paint: metadata.paint == null ? null : metadata.paint,
        protectedFromBet: protectedPart === true,
        protectedFromModification: protectedPart === true
      });
      inventory = domain.addPart(inventory, instance);
      return instance;
    }

    function createLoadoutParts(loadout, protectedPart) {
      var definitions = {
        body: definitionFor('body', loadout.bodyType),
        head: definitionFor('head', loadout.headId),
        rightArm: definitionFor('rightArm', loadout.rightArmId),
        leftArm: loadout.leftArmId ? definitionFor('leftArm', loadout.leftArmId) : null,
        drill: loadout.drillId ? definitionFor('drill', loadout.drillId) : null
      };
      if (!definitions.body || !definitions.head || !definitions.rightArm) {
        throw new Error('Loadout references an unknown body, head, or right arm definition');
      }
      if (loadout.bodyType === 'flyer' && !definitions.drill) {
        throw new Error('Flyer mech references an unknown drill definition');
      }
      if (loadout.bodyType !== 'flyer' && !definitions.leftArm) {
        throw new Error('Ground mech references an unknown left arm definition');
      }
      var parts = [];
      Object.keys(definitions).forEach(function (slot) {
        if (definitions[slot]) parts.push(createPart(slot, definitions[slot], protectedPart));
      });
      return parts;
    }

    function validateLoadout(loadout) {
      var validation = domain.validateLoadout(loadout);
      if (!validation.valid) throw new Error(validation.errors.join('; '));
      return clone(loadout);
    }

    var initialLoadout;
    function restoreSnapshot(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.slots) || snapshot.slots.length !== 7 ||
          !snapshot.inventory || !Array.isArray(snapshot.inventory.parts) ||
          !Number.isInteger(snapshot.activeSlot) || snapshot.activeSlot < 0 || snapshot.activeSlot > 6) {
        throw new Error('Invalid saved garage structure');
      }
      var restoredInventory = domain.createInventory(snapshot.inventory.parts);
      var restoredSlots = clone(snapshot.slots);
      var restoredCampaignRewards = snapshot.campaignRewards || { claimedMapIds: [] };
      if (!restoredCampaignRewards || !Array.isArray(restoredCampaignRewards.claimedMapIds) ||
          restoredCampaignRewards.claimedMapIds.some(function (id) { return typeof id !== 'string' || !id.trim(); }) ||
          new Set(restoredCampaignRewards.claimedMapIds).size !== restoredCampaignRewards.claimedMapIds.length) {
        throw new Error('Invalid saved campaign reward claims');
      }
      if (!restoredSlots[0] || restoredSlots[0].slotIndex !== 0 ||
          restoredSlots[0].locked !== true || restoredSlots[0].protectedFromBet !== true) {
        throw new Error('Saved initial mech is not protected');
      }
      var usedIds = Object.create(null);
      function verifyMech(mech, index) {
        if (!mech || mech.slotIndex !== index || !Array.isArray(mech.partInstanceIds)) {
          throw new Error('Invalid saved mech in slot ' + (index + 1));
        }
        if (index === 0) {
          if (mech.locked !== true || mech.protectedFromBet !== true) throw new Error('Initial mech protection is missing');
        } else if (mech.locked !== false || mech.protectedFromBet !== false) {
          throw new Error('Additional mech has invalid lock flags');
        }
        var safeLoadout = validateLoadout(mech.loadout);
        var expected = [
          ['body', safeLoadout.bodyType],
          ['head', safeLoadout.headId],
          ['rightArm', safeLoadout.rightArmId],
          ['leftArm', safeLoadout.leftArmId],
          ['drill', safeLoadout.drillId]
        ].filter(function (entry) { return !!entry[1]; });
        if (mech.partInstanceIds.length !== expected.length) throw new Error('Saved mech part count does not match its loadout');
        expected.forEach(function (entry) {
          var id = mech.partInstanceIds.find(function (partId) {
            var part = restoredInventory.parts.find(function (item) { return item.instanceId === partId; });
            return part && part.slot === entry[0] && part.definitionId === entry[1];
          });
          if (!id || usedIds[id]) throw new Error('Saved mech has missing, mismatched, or duplicated part instances');
          if (!definitionFor(entry[0], entry[1])) throw new Error('Saved mech references an unknown catalog part');
          var part = restoredInventory.parts.find(function (item) { return item.instanceId === id; });
          if (index === 0 && (!part.protectedFromBet || !part.protectedFromModification)) {
            throw new Error('Initial mech parts must remain protected');
          }
          if (index > 0 && (part.protectedFromBet || part.protectedFromModification)) {
            throw new Error('Protected parts cannot be installed in additional mechs');
          }
          usedIds[id] = true;
        });
      }
      restoredSlots.forEach(function (mech, index) {
        if (index === 0 || mech !== null) verifyMech(mech, index);
      });
      if (!restoredSlots[snapshot.activeSlot]) throw new Error('Saved active slot is empty');
      inventory = restoredInventory;
      slots = restoredSlots;
      activeSlot = snapshot.activeSlot;
      claimedRewardMapIds = restoredCampaignRewards.claimedMapIds.slice();
      initialLoadout = clone(restoredSlots[0].loadout);
      inventory.parts.forEach(function (part) {
        var match = /^garage-part-(\d+)$/.exec(part.instanceId);
        if (match) sequence = Math.max(sequence, Number(match[1]));
      });
    }

    if (options.initialSnapshot) {
      restoreSnapshot(options.initialSnapshot);
    } else {
      var initialBodyType = choose(domain.MECH_TYPES);
      initialLoadout = {
        bodyType: initialBodyType,
        headId: choose(catalog.heads).id,
        rightArmId: choose(catalog.rightArms).id,
        leftArmId: initialBodyType === 'flyer' ? null : choose(catalog.leftArms).id,
        drillId: initialBodyType === 'flyer' ? choose(catalog.drills).id : null
      };
      validateLoadout(initialLoadout);
      var initialParts = createLoadoutParts(initialLoadout, true);
      slots[0] = Object.freeze({
        slotIndex: 0,
        locked: true,
        protectedFromBet: true,
        loadout: clone(initialLoadout),
        partInstanceIds: initialParts.map(function (part) { return part.instanceId; })
      });
    }

    function getPart(instanceId) {
      return inventory.parts.find(function (part) { return part.instanceId === instanceId; }) || null;
    }

    function getSnapshot() {
      return {
        slots: clone(slots),
        inventory: clone(inventory),
        activeSlot: activeSlot,
        campaignRewards: { claimedMapIds: claimedRewardMapIds.slice() }
      };
    }

    function createMech(slotIndex, loadout) {
      if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > 6) {
        throw new RangeError('Only slots 2 through 7 can be created or edited');
      }
      if (slots[slotIndex] !== null) throw new Error('This garage slot is already occupied');
      var safeLoadout = validateLoadout(loadout);
      var parts = createLoadoutParts(safeLoadout, false);
      slots[slotIndex] = {
        slotIndex: slotIndex,
        locked: false,
        protectedFromBet: false,
        loadout: safeLoadout,
        partInstanceIds: parts.map(function (part) { return part.instanceId; })
      };
      return getSnapshot();
    }

    function selectSlot(slotIndex) {
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 6) {
        throw new RangeError('Invalid garage slot');
      }
      if (!slots[slotIndex]) throw new Error('Cannot select an empty garage slot');
      activeSlot = slotIndex;
      return getSnapshot();
    }

    function editMech(slotIndex, loadout) {
      if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > 6) {
        throw new Error('The initial mech slot cannot be edited');
      }
      if (!slots[slotIndex]) throw new Error('Cannot edit an empty garage slot');
      var safeLoadout = validateLoadout(loadout);
      var parts = createLoadoutParts(safeLoadout, false);
      slots[slotIndex] = {
        slotIndex: slotIndex,
        locked: false,
        protectedFromBet: false,
        loadout: safeLoadout,
        partInstanceIds: parts.map(function (part) { return part.instanceId; })
      };
      return getSnapshot();
    }

    function equipPart(slotIndex, instanceId) {
      if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > 6) {
        throw new Error('The initial mech slot cannot be edited');
      }
      var mech = slots[slotIndex];
      if (!mech) throw new Error('Cannot equip parts in an empty garage slot');
      var part = getPart(instanceId);
      if (!part) throw new Error('Part does not belong to this inventory');
      if (slots.some(function (other, index) {
        return index !== slotIndex && other && other.partInstanceIds.indexOf(instanceId) >= 0;
      })) throw new Error('This part is already installed in another mech');
      if (part.protectedFromModification || part.protectedFromBet) {
        throw new Error('Parts from the initial mech are locked and cannot be equipped elsewhere');
      }
      var nextLoadout = domain.equipPart(mech.loadout, part);
      var ids = mech.partInstanceIds.filter(function (id) {
        var previous = getPart(id);
        return !previous || previous.slot !== part.slot;
      });
      if (ids.indexOf(instanceId) < 0) ids.push(instanceId);
      slots[slotIndex] = {
        slotIndex: slotIndex,
        locked: false,
        protectedFromBet: false,
        loadout: clone(nextLoadout),
        partInstanceIds: ids
      };
      return getSnapshot();
    }

    function updateMechLoadout(slotIndex, loadout) {
      if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > 6) {
        throw new Error('The initial mech slot cannot be edited');
      }
      var mech = slots[slotIndex];
      if (!mech) throw new Error('Cannot update an empty garage slot');
      var safeLoadout = validateLoadout(loadout);
      var desired = [
        ['body', safeLoadout.bodyType],
        ['head', safeLoadout.headId],
        ['rightArm', safeLoadout.rightArmId],
        ['leftArm', safeLoadout.leftArmId],
        ['drill', safeLoadout.drillId]
      ].filter(function (entry) { return !!entry[1]; });
      var nextIds = [];
      desired.forEach(function (entry) {
        var slot = entry[0], definitionId = entry[1];
        var existing = mech.partInstanceIds.map(getPart).find(function (part) {
          return part && part.slot === slot && part.definitionId === definitionId;
        });
        if (existing) {
          nextIds.push(existing.instanceId);
          return;
        }
        // Reaproveita uma instância livre já pertencente ao jogador antes de
        // criar uma nova; nunca toma peças protegidas ou instaladas em outro mech.
        var reusable = inventory.parts.find(function (part) {
          if (part.slot !== slot || part.definitionId !== definitionId ||
              part.protectedFromBet || part.protectedFromModification) return false;
          return !slots.some(function (other, index) {
            return index !== slotIndex && other && other.partInstanceIds.indexOf(part.instanceId) >= 0;
          });
        });
        if (reusable) {
          nextIds.push(reusable.instanceId);
          return;
        }
        var definition = definitionFor(slot, definitionId);
        if (!definition) throw new Error('Unknown ' + slot + ' definition: ' + definitionId);
        nextIds.push(createPart(slot, definition, false).instanceId);
      });
      slots[slotIndex] = {
        slotIndex: slotIndex,
        locked: false,
        protectedFromBet: false,
        loadout: safeLoadout,
        partInstanceIds: nextIds
      };
      return getSnapshot();
    }

    function claimCampaignReward(reward) {
      if (!reward || typeof reward.mapId !== 'string' || !reward.mapId.trim()) {
        throw new TypeError('Campaign reward requires a stable mapId');
      }
      if (claimedRewardMapIds.indexOf(reward.mapId) >= 0) {
        throw new Error('The hidden reward for this map has already been collected');
      }
      var validRarities = ['Comum', 'Incomum', 'Rara', 'Épica', 'Lendária'];
      if (validRarities.indexOf(reward.rarity) < 0) throw new Error('Invalid campaign reward rarity');
      if (['body', 'head', 'rightArm', 'leftArm', 'drill'].indexOf(reward.slot) < 0) {
        throw new Error('Invalid campaign reward slot');
      }
      var definition = definitionFor(reward.slot, reward.definitionId);
      if (!definition) throw new Error('Campaign reward references an unknown catalog part');
      var part = createPart(reward.slot, definition, false, {
        rarity: reward.rarity,
        attributes: reward.attributes || {},
        paint: reward.paint == null ? null : reward.paint
      });
      claimedRewardMapIds.push(reward.mapId);
      return { part: clone(part), snapshot: getSnapshot() };
    }

    function canBet(instanceId) {
      var part = getPart(instanceId);
      if (!part) return { valid: false, reason: 'Part does not belong to this inventory' };
      return domain.canBetPart(part);
    }

    return Object.freeze({
      getSnapshot: getSnapshot,
      getInitialLoadout: function () { return clone(initialLoadout); },
      validate: function () { return domain.validateLoadout(initialLoadout); },
      createMech: createMech,
      selectSlot: selectSlot,
      editMech: editMech,
      updateMechLoadout: updateMechLoadout,
      equipPart: equipPart,
      claimCampaignReward: claimCampaignReward,
      canBet: canBet
    });
  }

  return Object.freeze({ create: create });
});
