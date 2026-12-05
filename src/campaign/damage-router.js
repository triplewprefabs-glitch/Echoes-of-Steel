(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var builtStage = options.builtStage;
    if (!builtStage || typeof builtStage.stageId !== 'string' || !Array.isArray(builtStage.destructibles)) {
      throw new TypeError('a built campaign stage with destructibles is required');
    }
    var byId = new Map();
    builtStage.destructibles.forEach(function (entry) {
      if (!entry || typeof entry.id !== 'string' || typeof entry.applyDamage !== 'function') {
        throw new TypeError('invalid destructible entry in built stage');
      }
      if (byId.has(entry.id)) throw new TypeError('duplicate destructible id: ' + entry.id);
      byId.set(entry.id, entry);
    });
    var active = true;

    function applyImpact(hit) {
      if (!active) return { applied: 0, ignored: true, reason: 'stage-inactive' };
      if (!hit || !hit.mesh || !hit.mesh.metadata) {
        return { applied: 0, ignored: true, reason: 'missing-campaign-hit-metadata' };
      }
      var metadata = hit.mesh.metadata;
      if (typeof metadata.campaignStageId !== 'string' || !metadata.campaignStageId) {
        return { applied: 0, ignored: true, reason: 'missing-campaign-hit-metadata' };
      }
      if (metadata.campaignStageId !== builtStage.stageId) {
        return { applied: 0, ignored: true, reason: 'different-stage' };
      }
      var id = metadata.sceneObjectId;
      if (typeof id !== 'string' || metadata.destructible !== true) {
        return { applied: 0, ignored: true, reason: 'not-destructible' };
      }
      var target = byId.get(id);
      if (!target) return { applied: 0, ignored: true, reason: 'unknown-destructible' };
      var result = target.applyDamage(hit.damage, hit.source || null);
      return {
        applied: result.applied,
        health: result.health,
        destroyed: result.destroyed,
        ignored: false,
        targetId: id
      };
    }

    function dispose() {
      active = false;
      byId.clear();
    }

    return Object.freeze({
      stageId: builtStage.stageId,
      applyImpact: applyImpact,
      dispose: dispose,
      get active() { return active; }
    });
  }

  root.MWCampaignDamageRouter = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
