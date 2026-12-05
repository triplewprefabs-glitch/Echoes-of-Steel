(function (root) {
  'use strict';

  var VERSION = 1;
  var DEFAULT_KEY = 'metal-warriors.campaign';

  function create(options) {
    options = options || {};
    var stageIds = Array.isArray(options.stageIds) ? options.stageIds.slice() : [];
    var storage = options.storage || null;
    var storageKey = options.storageKey || DEFAULT_KEY;
    var completed = [];
    var started = false;

    if (!stageIds.length) throw new Error('Campaign stageIds must contain at least one stage');
    if (stageIds.some(function (id) { return typeof id !== 'string' || !id.trim(); }) ||
        new Set(stageIds).size !== stageIds.length) {
      throw new TypeError('Campaign stageIds must be unique non-empty strings');
    }

    function persist() {
      if (!storage || typeof storage.setItem !== 'function') return;
      storage.setItem(storageKey, JSON.stringify({
        version: VERSION,
        stageIds: stageIds,
        completed: completed,
        started: started
      }));
    }

    function restore() {
      if (!storage || typeof storage.getItem !== 'function') return;
      var raw = storage.getItem(storageKey);
      if (!raw) return;
      var saved;
      try { saved = JSON.parse(raw); } catch (error) { return; }
      if (!saved || saved.version !== VERSION ||
          JSON.stringify(saved.stageIds) !== JSON.stringify(stageIds) ||
          !Array.isArray(saved.completed) ||
          saved.completed.some(function (id, index) {
            return stageIds[index] !== id;
          }) ||
          saved.completed.length > stageIds.length) return;
      completed = saved.completed.slice();
      started = saved.started === true;
    }

    function emit(name, detail) {
      if (typeof root.dispatchEvent !== 'function' || typeof root.CustomEvent !== 'function') return;
      root.dispatchEvent(new root.CustomEvent(name, { detail: detail || {} }));
    }

    function getSnapshot() {
      var nextIndex = completed.length;
      return {
        version: VERSION,
        started: started,
        completed: completed.slice(),
        currentStageId: nextIndex < stageIds.length ? stageIds[nextIndex] : null,
        stages: stageIds.map(function (id, index) {
          return {
            id: id,
            status: index < completed.length ? 'completed' :
              (index === nextIndex ? 'available' : 'locked')
          };
        }),
        complete: completed.length === stageIds.length
      };
    }

    function start() {
      if (!stageIds.length) throw new Error('Campaign has no configured stages');
      if (completed.length === stageIds.length) throw new Error('Campaign is already complete');
      var firstStart = !started;
      started = true;
      persist();
      if (firstStart) emit('mw:campaign-start', { stageId: stageIds[completed.length] });
      return getSnapshot();
    }

    function completeStage(stageId) {
      if (!started) throw new Error('Campaign has not started');
      var expected = stageIds[completed.length];
      if (!expected) throw new Error('Campaign is already complete');
      if (stageId !== expected) throw new Error('Only the currently available campaign stage can be completed');
      completed.push(stageId);
      var isComplete = completed.length === stageIds.length;
      persist();
      if (isComplete) emit('mw:campaign-complete', { stageId: stageId });
      return getSnapshot();
    }

    function reset() {
      completed = [];
      started = false;
      if (storage && typeof storage.removeItem === 'function') storage.removeItem(storageKey);
      else persist();
      return getSnapshot();
    }

    restore();
    return Object.freeze({
      getSnapshot: getSnapshot,
      start: start,
      completeStage: completeStage,
      reset: reset
    });
  }

  root.MWCampaignProgression = Object.freeze({
    create: create,
    version: VERSION,
    storageKey: DEFAULT_KEY
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
