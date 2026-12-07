(function (root) {
  'use strict';

  var STAGES = Object.freeze([
    Object.freeze({ id: 'intact', minRatio: 0.75, effects: Object.freeze([]) }),
    Object.freeze({ id: 'damaged', minRatio: 0.50, effects: Object.freeze(['impact-marks', 'darkened-hull']) }),
    Object.freeze({ id: 'critical', minRatio: 0.25, effects: Object.freeze(['impact-marks', 'darkened-hull', 'smoke']) }),
    Object.freeze({ id: 'severe', minRatio: 0.000001, effects: Object.freeze(['impact-marks', 'darkened-hull', 'smoke', 'fire']) }),
    Object.freeze({ id: 'destroyed', minRatio: 0, effects: Object.freeze(['wreckage', 'fire', 'smoke']) })
  ]);

  function create(options) {
    options = options || {};
    var maxHealth = Number(options.maxHealth);
    if (!Number.isFinite(maxHealth) || maxHealth <= 0) {
      throw new TypeError('ship damage adapter requires positive maxHealth');
    }
    var current = Object.freeze({
      id: 'intact', ratio: 1, health: maxHealth, maxHealth: maxHealth,
      effects: STAGES[0].effects
    });
    var disposed = false;

    function resolveStage(ratio) {
      if (ratio <= 0) return STAGES[4];
      if (ratio <= 0.25) return STAGES[3];
      if (ratio <= 0.50) return STAGES[2];
      if (ratio <= 0.75) return STAGES[1];
      return STAGES[0];
    }

    function update(event) {
      if (disposed) return getSnapshot();
      event = event || {};
      var max = Number.isFinite(event.maxHealth) && event.maxHealth > 0 ? event.maxHealth : maxHealth;
      var health = Number(event.health);
      if (!Number.isFinite(health)) throw new TypeError('ship damage event requires finite health');
      health = Math.max(0, Math.min(max, health));
      var ratio = health / max;
      var stage = resolveStage(ratio);
      var changed = stage.id !== current.id;
      current = Object.freeze({
        id: stage.id, ratio: ratio, health: health, maxHealth: max,
        effects: stage.effects
      });
      if (changed) {
        if (typeof options.applyVisualStage === 'function') options.applyVisualStage(current, event);
        if (typeof options.onStageChange === 'function') options.onStageChange(current, event);
      }
      return getSnapshot();
    }

    function getSnapshot() {
      return Object.freeze({
        id: current.id, ratio: current.ratio, health: current.health,
        maxHealth: current.maxHealth, effects: current.effects.slice()
      });
    }

    function dispose() { disposed = true; }
    return Object.freeze({ update: update, getSnapshot: getSnapshot, dispose: dispose });
  }

  root.MWCampaignShipDamageAdapter = Object.freeze({ create: create, stages: STAGES });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
