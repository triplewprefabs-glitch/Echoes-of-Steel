(function (root) {
  'use strict';

  var FORMAT = 'metal-warriors-campaign-calibration';
  var VERSION = 1;

  function finitePositive(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new TypeError(label + ' must be a positive finite number');
    }
  }

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function (key) { freezeDeep(value[key]); });
    return Object.freeze(value);
  }

  function validate(input, options) {
    options = options || {};
    var schema = options.schema || root.MWCampaignSceneSchema;
    var catalog = options.catalog || root.MWCampaignReferenceCatalog;
    if (!schema || typeof schema.validateStage !== 'function' || !catalog ||
        typeof catalog.get !== 'function' || catalog.count !== 12) {
      throw new Error('Campaign scene schema and official 12-map reference catalog are required');
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new TypeError('Calibration package must be an object');
    }
    if (input.format !== FORMAT || input.version !== VERSION) {
      throw new TypeError('Unsupported campaign calibration package format or version');
    }
    var source = input.source;
    if (!source || typeof source !== 'object') throw new TypeError('Package source metadata is required');
    if (!Number.isInteger(source.referenceImage) || source.referenceImage < 1 || source.referenceImage > 12) {
      throw new RangeError('source.referenceImage must be between 1 and 12');
    }
    var reference = catalog.get(source.referenceImage);
    if (source.referenceId !== reference.id || source.sourcePage !== reference.sourcePage ||
        source.imageUrl !== reference.url || source.credit !== reference.credit) {
      throw new Error('Calibration package provenance does not match its official VGMaps reference');
    }
    finitePositive(source.imageWidth, 'source.imageWidth');
    finitePositive(source.imageHeight, 'source.imageHeight');

    var calibration = input.calibration;
    if (!calibration || typeof calibration !== 'object') throw new TypeError('Pixel-to-world calibration metadata is required');
    ['worldWidth', 'worldHeight'].forEach(function (key) {
      finitePositive(calibration[key], 'calibration.' + key);
    });
    ['depth', 'originX', 'originY'].forEach(function (key) {
      if (calibration[key] != null && (typeof calibration[key] !== 'number' || !Number.isFinite(calibration[key]))) {
        throw new TypeError('calibration.' + key + ' must be finite when provided');
      }
    });
    var stage = input.stage;
    schema.validateStage(stage);
    if (stage.referenceImage !== source.referenceImage || stage.title !== reference.title) {
      throw new Error('Calibrated stage identity does not match its official reference slot');
    }
    if (stage.bounds.width !== calibration.worldWidth || stage.bounds.height !== calibration.worldHeight) {
      throw new Error('Stage bounds must match the package pixel-to-world calibration dimensions');
    }
    schema.validatePlayableStage(stage);
    return freezeDeep(JSON.parse(JSON.stringify({
      format: FORMAT,
      version: VERSION,
      source: source,
      calibration: calibration,
      stage: stage
    })));
  }

  function parse(text, options) {
    if (typeof text !== 'string' || !text.trim()) throw new TypeError('Calibration package JSON text is required');
    var parsed;
    try { parsed = JSON.parse(text); }
    catch (error) { throw new SyntaxError('Calibration package contains invalid JSON: ' + error.message); }
    return validate(parsed, options);
  }

  function serialize(input, options) {
    return JSON.stringify(validate(input, options), null, 2);
  }

  root.MWCampaignCalibrationPackage = Object.freeze({
    format: FORMAT,
    version: VERSION,
    validate: validate,
    parse: parse,
    serialize: serialize
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
