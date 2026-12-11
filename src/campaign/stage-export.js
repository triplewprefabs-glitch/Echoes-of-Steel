(function (root) {
  'use strict';

  function finitePositive(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new TypeError(label + ' must be a positive finite number');
    }
  }

  function pixelPoint(calibration, pixel, imageWidth, imageHeight, label, z) {
    if (!pixel || !Number.isFinite(pixel.x) || !Number.isFinite(pixel.y)) {
      throw new TypeError(label + ' pixel coordinates must be finite');
    }
    if (pixel.x < 0 || pixel.x > imageWidth || pixel.y < 0 || pixel.y > imageHeight) {
      throw new RangeError(label + ' pixel coordinates must stay inside the reference image');
    }
    return calibration.point(pixel.x, pixel.y, z);
  }

  function validatePixelRect(rect, imageWidth, imageHeight, index) {
    var label = 'Geometry selection ' + (index + 1);
    if (!rect || typeof rect !== 'object') throw new TypeError(label + ' must be an object');
    ['x', 'y', 'width', 'height'].forEach(function (key) {
      if (typeof rect[key] !== 'number' || !Number.isFinite(rect[key])) {
        throw new TypeError(label + '.' + key + ' must be finite');
      }
    });
    if (rect.width <= 0 || rect.height <= 0) {
      throw new RangeError(label + ' dimensions must be positive');
    }
    if (rect.x < 0 || rect.y < 0 ||
        rect.x + rect.width > imageWidth || rect.y + rect.height > imageHeight) {
      throw new RangeError(label + ' must stay inside the reference image');
    }
  }

  function validateWorldPoint(point, worldWidth, worldHeight, label) {
    if (!point || typeof point !== 'object') throw new TypeError(label + ' position is required');
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) {
      throw new TypeError(label + ' world coordinates must be finite');
    }
    if (point.x < 0 || point.x > worldWidth || point.y < 0 || point.y > worldHeight) {
      throw new RangeError(label + ' position must stay inside the calibrated world bounds');
    }
  }

  function convertActors(actors, calibration, options) {
    if (!Array.isArray(actors)) throw new TypeError('Stage actors must be an array');
    return actors.map(function (actor, index) {
      if (!actor || typeof actor !== 'object') throw new TypeError('Actor ' + (index + 1) + ' must be an object');
      var position = actor.pixel
        ? pixelPoint(calibration, actor.pixel, options.imageWidth, options.imageHeight,
          'Actor ' + (index + 1), actor.z == null ? 0 : actor.z)
        : actor.position;
      var converted = Object.assign({}, actor, {
        id: actor.id || 'stage-' + String(options.referenceImage).padStart(2, '0') +
          '-actor-' + String(index + 1).padStart(2, '0'),
        position: position
      });
      delete converted.pixel;
      delete converted.z;
      validateWorldPoint(converted.position, options.worldWidth, options.worldHeight,
        'Actor ' + (index + 1));
      return converted;
    });
  }

  function createStage(options) {
    options = options || {};
    var schema = options.schema || root.MWCampaignSceneSchema;
    var layout = options.layout || root.MWCampaignReferenceLayout;
    if (!schema || !layout) throw new TypeError('Campaign scene schema and reference layout are required');
    if (typeof options.id !== 'string' || !options.id.trim()) throw new TypeError('Stage id is required');
    if (typeof options.title !== 'string' || !options.title.trim()) throw new TypeError('Stage title is required');
    if (!Number.isInteger(options.referenceImage) || options.referenceImage < 1 || options.referenceImage > 12) {
      throw new RangeError('Reference image index must be from 1 to 12');
    }
    finitePositive(options.imageWidth, 'Image width');
    finitePositive(options.imageHeight, 'Image height');
    finitePositive(options.worldWidth, 'World width');
    finitePositive(options.worldHeight, 'World height');
    finitePositive(options.boundsDepth, 'Stage depth');
    if (!Array.isArray(options.selections)) throw new TypeError('Geometry selections must be an array');
    var calibration = layout.createCalibration({
      imageWidth: options.imageWidth,
      imageHeight: options.imageHeight,
      worldWidth: options.worldWidth,
      worldHeight: options.worldHeight
    });
    var geometry = calibration.geometry(options.selections.map(function (selection, index) {
      validatePixelRect(selection, options.imageWidth, options.imageHeight, index);
      var item = Object.assign({}, selection, {
        id: selection.id || 'stage-' + String(options.referenceImage).padStart(2, '0') +
          '-region-' + String(index + 1).padStart(2, '0')
      });
      return item;
    }));
    var spawn = pixelPoint(calibration, options.spawnPixel, options.imageWidth, options.imageHeight,
      'Spawn', options.spawnZ == null ? 0 : options.spawnZ);
    var exit = pixelPoint(calibration, options.exitPixel, options.imageWidth, options.imageHeight,
      'Exit', options.exitZ == null ? 0 : options.exitZ);
    var stage = {
      version: schema.version,
      id: options.id.trim(),
      title: options.title.trim(),
      mode: schema.mode,
      referenceImage: options.referenceImage,
      bounds: { width: options.worldWidth, height: options.worldHeight, depth: options.boundsDepth },
      spawn: spawn,
      exit: exit,
      geometry: geometry,
      actors: convertActors(options.actors || [], calibration, options)
    };
    schema.validateStage(stage);
    var actorCatalog = options.actorCatalog || root.MWCampaignActorCatalogInstance;
    if (actorCatalog && typeof actorCatalog.validateActor === 'function') {
      stage.actors.forEach(function (actor) { actorCatalog.validateActor(actor); });
    }
    return schema.createStage(stage);
  }

  root.MWCampaignStageExport = Object.freeze({ createStage: createStage });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
