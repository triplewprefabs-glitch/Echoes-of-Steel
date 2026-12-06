(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    if (!options.mesh) throw new TypeError('destructible mesh is required');
    if (typeof options.maxHealth !== 'number' || !Number.isFinite(options.maxHealth) || options.maxHealth <= 0) {
      throw new TypeError('maxHealth must be a positive finite number');
    }
    var health = options.maxHealth;
    var destroyed = false;
    var mesh = options.mesh;
    var onDestroyed = typeof options.onDestroyed === 'function' ? options.onDestroyed : function () {};
    var onDamage = typeof options.onDamage === 'function' ? options.onDamage : function () {};

    function applyDamage(amount, source) {
      if (destroyed) return { applied: 0, health: 0, destroyed: true };
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
        throw new TypeError('damage must be a positive finite number');
      }
      var applied = Math.min(amount, health);
      health = Math.max(0, health - applied);
      onDamage({ id: options.id || null, mesh: mesh, source: source || null, applied: applied, health: health, maxHealth: options.maxHealth, destroyed: health === 0 });
      if (health === 0) {
        destroyed = true;
        mesh.checkCollisions = false;
        if (typeof mesh.setEnabled === 'function') mesh.setEnabled(false);
        else mesh.isVisible = false;
        onDestroyed({ id: options.id || null, mesh: mesh, source: source || null });
      }
      return { applied: applied, health: health, destroyed: destroyed };
    }

    function repair(amount) {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
        throw new TypeError('repair amount must be a positive finite number');
      }
      if (destroyed) return { applied: 0, health: 0, destroyed: true };
      var applied = Math.min(amount, options.maxHealth - health);
      health += applied;
      return { applied: applied, health: health, destroyed: false };
    }

    return Object.freeze({
      id: options.id || null,
      get health() { return health; },
      get maxHealth() { return options.maxHealth; },
      get destroyed() { return destroyed; },
      applyDamage: applyDamage,
      repair: repair
    });
  }

  root.MWCampaignDestruction = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
