(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var schema = options.schema || root.MWCampaignSceneSchema;
    var references = options.references || root.MWCampaignReferenceCatalog;
    if (!schema || typeof schema.validateStage !== 'function') {
      throw new TypeError('Campaign scene schema is required');
    }
    if (references && (typeof references.get !== 'function' || references.count !== 12)) {
      throw new TypeError('The 12-map official campaign reference catalog is invalid');
    }
    var stages = new Map();

    function deepFreeze(value) {
      if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
      Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
      return Object.freeze(value);
    }

    function register(stage) {
      schema.validateStage(stage);
      if (references) {
        var reference = references.get(stage.referenceImage);
        if (stage.title !== reference.title) {
          throw new Error('Campaign stage title must match official reference ' + stage.referenceImage + ': ' + reference.title);
        }
      }
      if (stages.size >= 12) throw new RangeError('Campaign supports exactly 12 reference-image slots');
      if (stages.has(stage.id)) throw new Error('Campaign stage already registered: ' + stage.id);
      if (Array.from(stages.values()).some(function (existing) {
        return existing.referenceImage === stage.referenceImage;
      })) throw new Error('Campaign reference image already assigned: ' + stage.referenceImage);
      var copy = JSON.parse(JSON.stringify(stage));
      stages.set(copy.id, deepFreeze(copy));
      return get(copy.id);
    }
    function get(id) { return stages.get(id) || null; }
    function list() { return Array.from(stages.values()).sort(function (a, b) { return a.referenceImage - b.referenceImage; }); }
    function ids() { return list().map(function (stage) { return stage.id; }); }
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
