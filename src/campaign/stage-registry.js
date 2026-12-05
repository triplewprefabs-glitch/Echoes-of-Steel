(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var schema = options.schema || root.MWCampaignSceneSchema;
    if (!schema || typeof schema.validateStage !== 'function') {
      throw new TypeError('Campaign scene schema is required');
    }
    var stages = new Map();

    function deepFreeze(value) {
      if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
      Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
      return Object.freeze(value);
    }

    function register(stage) {
      schema.validateStage(stage);
      if (stages.has(stage.id)) throw new Error('Campaign stage already registered: ' + stage.id);
      var copy = JSON.parse(JSON.stringify(stage));
      stages.set(copy.id, deepFreeze(copy));
      return get(copy.id);
    }
    function get(id) { return stages.get(id) || null; }
    function list() { return Array.from(stages.values()); }
    function ids() { return Array.from(stages.keys()); }
    function has(id) { return stages.has(id); }

    return Object.freeze({
      register: register,
      get: get,
      list: list,
      ids: ids,
      has: has,
      get size() { return stages.size; }
    });
  }

  root.MWCampaignStageRegistry = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
