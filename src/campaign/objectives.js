(function (root) {
  'use strict';

  var TYPES = Object.freeze(['rescue', 'destroy', 'eliminate', 'defend', 'survive']);

  function create(definitions, options) {
    definitions = Array.isArray(definitions) ? definitions : [];
    options = options || {};
    var survivalMultiplier = options.survivalDurationMultiplier == null ? 1 : Number(options.survivalDurationMultiplier);
    if (!Number.isFinite(survivalMultiplier) || survivalMultiplier < 1 || survivalMultiplier > 4) {
      throw new RangeError('survivalDurationMultiplier must be between 1 and 4');
    }
    var states = definitions.map(function (definition) {
      if (!definition || typeof definition.id !== 'string' || !definition.id.trim()) {
        throw new TypeError('campaign objective requires a non-empty id');
      }
      if (TYPES.indexOf(definition.type) === -1) throw new TypeError('invalid campaign objective type: ' + definition.type);
      if (typeof definition.description !== 'string' || !definition.description.trim()) {
        throw new TypeError('campaign objective requires a description');
      }
      var target = definition.count == null ? 1 : Number(definition.count);
      if (!Number.isInteger(target) || target < 1) throw new TypeError('campaign objective count must be a positive integer');
      if (definition.type === 'survive') target = Math.ceil(target * survivalMultiplier);
      return { id: definition.id, type: definition.type, description: definition.description,
        targetId: definition.targetId || null, target: target, progress: 0, complete: false };
    });
    if (new Set(states.map(function (item) { return item.id; })).size !== states.length) {
      throw new TypeError('campaign objective ids must be unique');
    }
    var byId = new Map(states.map(function (item) { return [item.id, item]; }));

    function report(id, amount) {
      var objective = byId.get(id);
      if (!objective) return false;
      var increment = amount == null ? 1 : Number(amount);
      if (!Number.isFinite(increment) || increment <= 0) throw new TypeError('objective progress must be positive');
      var previous = objective.progress;
      objective.progress = Math.min(objective.target, previous + increment);
      objective.complete = objective.progress >= objective.target;
      return objective.progress !== previous;
    }
    function reportMatching(type, targetId, amount) {
      var matched = 0;
      states.forEach(function (item) {
        if (item.type === type && item.targetId === targetId && report(item.id, amount)) matched++;
      });
      return matched;
    }
    function advanceSurvival(deltaTime) {
      var delta = Number(deltaTime);
      if (!Number.isFinite(delta) || delta <= 0) return 0;
      var advanced = 0;
      states.forEach(function (item) {
        if (item.type !== 'survive' || item.complete) return;
        var previous = item.progress;
        item.progress = Math.min(item.target, previous + delta);
        item.complete = item.progress >= item.target;
        if (item.progress !== previous) advanced++;
      });
      return advanced;
    }
    function restore(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.objectives)) return false;
      var incoming = new Map(snapshot.objectives.map(function (item) { return [item.id, item]; }));
      states.forEach(function (item) {
        var saved = incoming.get(item.id);
        if (!saved || saved.type !== item.type || saved.targetId !== item.targetId ||
            !Number.isFinite(saved.progress) || saved.progress < 0 || saved.progress > item.target) return;
        item.progress = saved.progress;
        item.complete = item.progress >= item.target;
      });
      return true;
    }
    function snapshot() {
      var list = states.map(function (item) {
        return Object.freeze({ id: item.id, type: item.type, description: item.description,
          targetId: item.targetId, progress: item.progress, target: item.target, complete: item.complete });
      });
      return Object.freeze({ complete: list.every(function (item) { return item.complete; }), objectives: list });
    }
    return Object.freeze({ report: report, reportMatching: reportMatching, advanceSurvival: advanceSurvival, restore: restore, getSnapshot: snapshot,
      isComplete: function () { return states.every(function (item) { return item.complete; }); } });
  }

  root.MWCampaignObjectives = Object.freeze({ create: create, types: TYPES });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
