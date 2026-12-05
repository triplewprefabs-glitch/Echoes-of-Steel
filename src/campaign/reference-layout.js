(function (root) {
  'use strict';

  function finite(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(label + ' must be a finite number');
    }
  }

  function createCalibration(options) {
    options = options || {};
    var imageWidth = options.imageWidth;
    var imageHeight = options.imageHeight;
    var worldWidth = options.worldWidth;
    var worldHeight = options.worldHeight;
    var depth = options.depth == null ? 0 : options.depth;
    var originX = options.originX == null ? 0 : options.originX;
    var originY = options.originY == null ? 0 : options.originY;

    finite(imageWidth, 'imageWidth');
    finite(imageHeight, 'imageHeight');
    finite(worldWidth, 'worldWidth');
    finite(worldHeight, 'worldHeight');
    finite(depth, 'depth');
    finite(originX, 'originX');
    finite(originY, 'originY');
    if (imageWidth <= 0 || imageHeight <= 0 || worldWidth <= 0 || worldHeight <= 0) {
      throw new RangeError('image and world dimensions must be positive');
    }

    var scaleX = worldWidth / imageWidth;
    var scaleY = worldHeight / imageHeight;

    function point(pixelX, pixelY, layerDepth) {
      finite(pixelX, 'pixelX');
      finite(pixelY, 'pixelY');
      return {
        x: originX + pixelX * scaleX,
        y: originY + (imageHeight - pixelY) * scaleY,
        z: layerDepth == null ? depth : layerDepth
      };
    }

    function rectangle(rect) {
      if (!rect || typeof rect !== 'object') throw new TypeError('pixel rectangle is required');
      ['x', 'y', 'width', 'height'].forEach(function (key) { finite(rect[key], 'rect.' + key); });
      if (rect.width <= 0 || rect.height <= 0) throw new RangeError('pixel rectangle dimensions must be positive');
      var center = point(rect.x + rect.width / 2, rect.y + rect.height / 2, rect.depth);
      var worldDepth = rect.worldDepth == null ? 1 : rect.worldDepth;
      finite(worldDepth, 'rect.worldDepth');
      if (worldDepth <= 0) throw new RangeError('rect.worldDepth must be positive');
      var item = {
        id: rect.id,
        kind: rect.kind || 'structure',
        position: center,
        size: { width: rect.width * scaleX, height: rect.height * scaleY, depth: worldDepth },
        collidable: rect.collidable !== false
      };
      if (rect.materialId != null) item.materialId = rect.materialId;
      if (rect.prefabId != null) item.prefabId = rect.prefabId;
      if (rect.destructible != null) item.destructible = JSON.parse(JSON.stringify(rect.destructible));
      if (rect.elevator != null) item.elevator = JSON.parse(JSON.stringify(rect.elevator));
      if (rect.rotation != null) item.rotation = {
        x: rect.rotation.x || 0,
        y: rect.rotation.y || 0,
        z: rect.rotation.z || 0
      };
      return item;
    }

    return Object.freeze({
      imageWidth: imageWidth,
      imageHeight: imageHeight,
      worldWidth: worldWidth,
      worldHeight: worldHeight,
      scaleX: scaleX,
      scaleY: scaleY,
      point: point,
      rectangle: rectangle,
      geometry: function (rectangles) {
        if (!Array.isArray(rectangles)) throw new TypeError('rectangles must be an array');
        return rectangles.map(rectangle);
      }
    });
  }

  root.MWCampaignReferenceLayout = Object.freeze({ createCalibration: createCalibration });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
