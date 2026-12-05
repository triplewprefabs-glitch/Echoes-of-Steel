(function (root) {
  'use strict';

  var BASE = 'https://vgmaps.de/files/snes/maps/';
  var PAGE = 'https://vgmaps.de/maps/view?m=';
  var CREDIT = 'Spanettone';
  var REFERENCES = [
    { index: 1, id: 10211, title: 'Mission One: Rescue On Axis 5', file: 'metal-warriors-mission-one-rescue-on-axis-5-snes-map.webp', sizeKiB: 109 },
    { index: 2, id: 10212, title: 'Mission Two: Boarding Party', file: 'metal-warriors-mission-two-boarding-party-snes-map.webp', sizeKiB: 81 },
    { index: 3, id: 10213, title: 'Mission Three: War On The Rock', file: 'metal-warriors-mission-three-war-on-the-rock-snes-map.webp', sizeKiB: 141 },
    { index: 4, id: 10214, title: 'Mission Four: Ship Defense', file: 'metal-warriors-mission-four-ship-defense-snes-map.webp', sizeKiB: 16 },
    { index: 5, id: 10215, title: 'Mission Five: Frontal Assault', file: 'metal-warriors-mission-five-frontal-assault-snes-map.webp', sizeKiB: 176 },
    { index: 6, id: 10216, title: 'Mission Six: Jungle War 1', file: 'metal-warriors-mission-six-jungle-war-1-snes-map.webp', sizeKiB: 386 },
    { index: 7, id: 10217, title: 'Mission Six: Jungle War 2', file: 'metal-warriors-mission-six-jungle-war-2-snes-map.webp', sizeKiB: 238 },
    { index: 8, id: 10218, title: 'Mission Six: Jungle War 3', file: 'metal-warriors-mission-six-jungle-war-3-snes-map.webp', sizeKiB: 189 },
    { index: 9, id: 10219, title: 'Mission Seven: Fire 1', file: 'metal-warriors-mission-seven-fire-1-snes-map.webp', sizeKiB: 215 },
    { index: 10, id: 10220, title: 'Mission Seven: Fire 2', file: 'metal-warriors-mission-seven-fire-2-snes-map.webp', sizeKiB: 150 },
    { index: 11, id: 10222, title: 'Final Mission 1', file: 'metal-warriors-final-mission-1-snes-map.webp', sizeKiB: 102 },
    { index: 12, id: 10223, title: 'Final Mission 2', file: 'metal-warriors-final-mission-2-snes-map.webp', sizeKiB: 100 }
  ].map(function (entry) {
    return Object.freeze({
      index: entry.index,
      id: entry.id,
      title: entry.title,
      url: BASE + entry.file,
      sourcePage: PAGE + entry.id,
      credit: CREDIT,
      sizeKiB: entry.sizeKiB,
      format: 'image/webp'
    });
  });

  function get(index) {
    if (!Number.isInteger(index) || index < 1 || index > REFERENCES.length) {
      throw new RangeError('Campaign reference index must be between 1 and 12');
    }
    return REFERENCES[index - 1];
  }

  function list() {
    return REFERENCES.slice();
  }

  function load(index) {
    var reference = get(index);
    if (typeof root.Image !== 'function') {
      return Promise.reject(new Error('Image loading is unavailable in this environment'));
    }
    return new Promise(function (resolve, reject) {
      var image = new root.Image();
      image.onload = function () {
        var width = image.naturalWidth || image.width;
        var height = image.naturalHeight || image.height;
        if (!(width > 0) || !(height > 0)) {
          reject(new Error('Campaign reference loaded without valid dimensions: ' + reference.index));
          return;
        }
        resolve(Object.freeze({
          reference: reference,
          image: image,
          width: width,
          height: height,
          aspectRatio: width / height
        }));
      };
      image.onerror = function () {
        reject(new Error('Unable to load VGMaps reference image ' + reference.index));
      };
      image.src = reference.url;
    });
  }

  function loadAndCalibrate(index, options) {
    options = options || {};
    if (!root.MWCampaignReferenceLayout ||
        typeof root.MWCampaignReferenceLayout.createCalibration !== 'function') {
      return Promise.reject(new Error('Campaign reference layout calibration is unavailable'));
    }
    return load(index).then(function (loaded) {
      var calibration = root.MWCampaignReferenceLayout.createCalibration({
        imageWidth: loaded.width,
        imageHeight: loaded.height,
        worldWidth: options.worldWidth,
        worldHeight: options.worldHeight,
        depth: options.depth,
        originX: options.originX,
        originY: options.originY
      });
      return Object.freeze({
        reference: loaded.reference,
        image: loaded.image,
        imageWidth: loaded.width,
        imageHeight: loaded.height,
        calibration: calibration
      });
    });
  }

  root.MWCampaignReferenceCatalog = Object.freeze({
    count: REFERENCES.length,
    credit: CREDIT,
    get: get,
    list: list,
    load: load,
    loadAndCalibrate: loadAndCalibrate
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
