(function (root) {
  'use strict';

  var RARITIES = Object.freeze([
    { id: 'Comum', weight: 60 },
    { id: 'Incomum', weight: 25 },
    { id: 'Rara', weight: 10 },
    { id: 'Épica', weight: 4 },
    { id: 'Lendária', weight: 1 }
  ]);
  var SLOTS = Object.freeze(['body', 'head', 'rightArm', 'leftArm', 'drill']);

  function create(options) {
    options = options || {};
    var catalog = options.catalog || root.MWCatalog;
    var random = typeof options.random === 'function' ? options.random : Math.random;
    if (!catalog) throw new Error('Mech catalog is required for campaign rewards');

    function choose(list) {
      if (!Array.isArray(list) || !list.length) throw new Error('No campaign reward definitions available');
      var value = Number(random());
      if (!Number.isFinite(value)) value = 0;
      return list[Math.max(0, Math.min(list.length - 1, Math.floor(value * list.length)))];
    }

    function rollRarity() {
      var value = Number(random());
      if (!Number.isFinite(value)) value = 0;
      value = Math.max(0, Math.min(0.999999999, value));
      var cursor = value * 100;
      for (var i = 0; i < RARITIES.length; i += 1) {
        cursor -= RARITIES[i].weight;
        if (cursor < 0) return RARITIES[i].id;
      }
      return 'Comum';
    }

    function definitionsFor(slot) {
      if (slot === 'body') return ['biped', 'spider', 'tank', 'flyer'].map(function (id) {
        return { id: id, name: id, stage: 1 };
      });
      if (slot === 'head') return catalog.heads;
      if (slot === 'rightArm') return catalog.rightArms;
      if (slot === 'leftArm') return catalog.leftArms;
      if (slot === 'drill') return catalog.drills;
      return [];
    }

    function roll(mapId, context) {
      if (typeof mapId !== 'string' || !mapId.trim()) throw new TypeError('A stable mapId is required');
      context = context || {};
      var allowedSlots = SLOTS.filter(function (slot) {
        if (slot === 'leftArm' && context.bodyType === 'flyer') return false;
        if (slot === 'drill' && context.bodyType && context.bodyType !== 'flyer') return false;
        return definitionsFor(slot).length > 0;
      });
      var slot = choose(allowedSlots);
      var definition = choose(definitionsFor(slot));
      return Object.freeze({
        mapId: mapId,
        slot: slot,
        definitionId: definition.id,
        model: JSON.parse(JSON.stringify(definition)),
        rarity: rollRarity(),
        attributes: {},
        paint: null
      });
    }

    return Object.freeze({ roll: roll, rarities: RARITIES, slots: SLOTS });
  }

  root.MWCampaignRewards = Object.freeze({ create: create, rarities: RARITIES });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
