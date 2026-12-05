(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var router = options.damageRouter;
    if (!router || typeof router.applyImpact !== 'function' || typeof router.stageId !== 'string') {
      throw new TypeError('campaign damage router is required');
    }
    var active = true;
    var onImpact = typeof options.onImpact === 'function' ? options.onImpact : function () {};

    function resolveProjectileHit(hit) {
      if (!active) return { handled: false, blocked: false, reason: 'runtime-inactive' };
      if (!hit || !hit.mesh || !hit.mesh.metadata) {
        return { handled: false, blocked: false, reason: 'not-a-campaign-geometry-hit' };
      }
      var meta = hit.mesh.metadata;
      if (meta.campaignStageId !== router.stageId || meta.collidable !== true) {
        return { handled: false, blocked: false, reason: 'not-a-solid-object-in-this-stage' };
      }
      var result = {
        handled: true,
        blocked: true,
        destructible: meta.destructible === true,
        targetId: meta.sceneObjectId || null,
        damage: null,
        destroyed: false
      };
      if (result.destructible) {
        var applied = router.applyImpact({
          mesh: hit.mesh,
          damage: hit.damage,
          source: hit.source || 'campaign-projectile'
        });
        result.damage = applied;
        result.destroyed = applied.destroyed === true;
      }
      onImpact({
        mesh: hit.mesh,
        targetId: result.targetId,
        blocked: true,
        destructible: result.destructible,
        damage: result.damage,
        projectile: hit.projectile || null
      });
      return result;
    }

    function dispose() { active = false; }

    return Object.freeze({
      stageId: router.stageId,
      resolveProjectileHit: resolveProjectileHit,
      dispose: dispose,
      get active() { return active; }
    });
  }

  root.MWCampaignProjectileImpact = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
