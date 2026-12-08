(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var schema = options.schema || root.MWCampaignSceneSchema;
    var references = options.references || root.MWCampaignReferenceCatalog;
    var calibrationPackages = options.calibrationPackages || root.MWCampaignCalibrationPackage;
    if (!schema || typeof schema.validateStage !== 'function') {
      throw new TypeError('Campaign scene schema is required');
    }
    if (references && (typeof references.get !== 'function' || references.count !== 12)) {
      throw new TypeError('The 12-map official campaign reference catalog is invalid');
    }
    var stages = new Map();
    var storage = options.storage || null;
    if (!storage) { try { storage = root.localStorage || null; } catch (_) { storage = null; } }
    var storageKey = options.storageKey || 'metal-warriors.campaign-calibrations.v1';
    var restoreReport = { restored: 0, rejected: 0, errors: [] };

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

    function replace(stage) {
      schema.validateStage(stage);
      var current = stages.get(stage.id);
      if (!current) throw new Error('Campaign stage is not registered: ' + stage.id);
      if (current.referenceImage !== stage.referenceImage) {
        throw new Error('Campaign stage replacement must preserve its official reference slot');
      }
      if (references) {
        var reference = references.get(stage.referenceImage);
        if (stage.title !== reference.title) {
          throw new Error('Campaign stage title must match official reference ' + stage.referenceImage + ': ' + reference.title);
        }
      }
      var copy = JSON.parse(JSON.stringify(stage));
      stages.set(copy.id, deepFreeze(copy));
      return get(copy.id);
    }

    function applyPackage(input) {
      if (!calibrationPackages || typeof calibrationPackages.validate !== 'function') {
        throw new Error('Campaign calibration package validator is required');
      }
      var validated = calibrationPackages.validate(input, { schema: schema, catalog: references });
      var existing = stages.get(validated.stage.id);
      if (!existing && Array.from(stages.values()).some(function (stage) {
        return stage.referenceImage === validated.stage.referenceImage;
      })) {
        throw new Error('Campaign reference image already assigned to another stage ID: ' + validated.stage.referenceImage);
      }
      return { packageData: validated, stage: existing ? replace(validated.stage) : register(validated.stage) };
    }

    function readStoredPackages() {
      if (!storage || typeof storage.getItem !== 'function') return [];
      try {
        var raw = storage.getItem(storageKey);
        if (!raw) return [];
        var parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) { return []; }
    }

    function persistPackage(packageData) {
      if (!storage || typeof storage.setItem !== 'function') return false;
      var packages = readStoredPackages().filter(function (item) {
        return !item || !item.source || item.source.referenceImage !== packageData.source.referenceImage;
      });
      packages.push(packageData);
      storage.setItem(storageKey, JSON.stringify(packages));
      return true;
    }

    function importPackage(input) {
      var applied = applyPackage(input);
      try { persistPackage(applied.packageData); }
      catch (error) {
        throw new Error('Calibration package was imported in memory but could not be saved locally: ' + error.message);
      }
      return applied.stage;
    }

    function restoreStoredPackages() {
      readStoredPackages().forEach(function (packageData) {
        try { applyPackage(packageData); restoreReport.restored += 1; }
        catch (error) { restoreReport.rejected += 1; restoreReport.errors.push(error.message); }
      });
      return Object.freeze({ restored: restoreReport.restored, rejected: restoreReport.rejected, errors: restoreReport.errors.slice() });
    }

    function get(id) { return stages.get(id) || null; }
    function list() {
      return Array.from(stages.values()).sort(function (a, b) {
        return a.referenceImage - b.referenceImage;
      });
    }
    function ids() { return list().map(function (stage) { return stage.id; }); }
    function has(id) { return stages.has(id); }

    function getReadiness(id) {
      var stage = get(id);
      if (!stage) return null;
      var missing = [];
      if (!Array.isArray(stage.geometry) || stage.geometry.length === 0) {
        missing.push('calibrated-3d-geometry');
      } else if (!stage.geometry.some(function (item) {
        return item && item.collidable === true && item.kind !== 'decoration';
      })) {
        missing.push('solid-collidable-structure');
      }
      var playable = missing.length === 0;
      if (playable && typeof schema.validatePlayableStage === 'function') {
        try {
          schema.validatePlayableStage(stage);
        } catch (error) {
          missing.push('playable-stage-validation');
          playable = false;
        }
      } else if (playable) {
        playable = false;
        missing.push('playable-stage-validator');
      }
      return deepFreeze({
        stageId: stage.id,
        referenceImage: stage.referenceImage,
        status: playable ? 'playable' : 'blocked',
        playable: playable,
        missing: missing
      });
    }

    function listPlayable() {
      return list().filter(function (stage) {
        var readiness = getReadiness(stage.id);
        return readiness && readiness.playable;
      });
    }

    if (options.restoreStored !== false) restoreStoredPackages();

    return Object.freeze({
      register: register,
      replace: replace,
      importPackage: importPackage,
      restoreStoredPackages: restoreStoredPackages,
      getPersistenceReport: function () { return Object.freeze({ restored: restoreReport.restored, rejected: restoreReport.rejected, errors: restoreReport.errors.slice(), storageKey: storageKey }); },
      get: get,
      list: list,
      ids: ids,
      has: has,
      getReadiness: getReadiness,
      listPlayable: listPlayable,
      isPlayable: function (id) {
        var readiness = getReadiness(id);
        return !!(readiness && readiness.playable);
      },
      get size() { return stages.size; }
    });
  }

  root.MWCampaignStageRegistry = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
