(function (root) {
  'use strict';

  var STATES = ['patrol', 'chase', 'attack'];

  function create(options) {
    options = options || {};
    var combat = options.combat;
    var config = options.config || {};
    var callbacks = options.callbacks || {};
    if (!combat || typeof combat.findTarget !== 'function' || typeof combat.damageTarget !== 'function') {
      throw new TypeError('Enemy combat adapter is required');
    }
    ['detectionRange', 'attackRange', 'attackCooldown', 'damage', 'chaseSpeed'].forEach(function (key) {
      if (!Number.isFinite(config[key]) || config[key] < 0) {
        throw new TypeError('Enemy AI config.' + key + ' must be a finite non-negative number');
      }
    });
    if (config.attackRange > config.detectionRange) {
      throw new RangeError('Enemy attackRange cannot exceed detectionRange');
    }
    if (config.attackCooldown <= 0) throw new RangeError('Enemy attackCooldown must be positive');
    if (config.damage <= 0) throw new RangeError('Enemy damage must be positive');
    if (config.chaseSpeed <= 0) throw new RangeError('Enemy chaseSpeed must be positive');
    if (typeof callbacks.moveToward !== 'function') {
      throw new TypeError('Enemy AI moveToward callback is required');
    }

    var enabled = true;
    var disposed = false;
    var state = 'patrol';
    var cooldown = 0;
    var targetId = null;

    function transition(next, target) {
      if (STATES.indexOf(next) === -1) throw new TypeError('Unknown enemy AI state');
      var changed = state !== next || targetId !== (target ? target.actorId : null);
      state = next;
      targetId = target ? target.actorId : null;
      if (changed && typeof callbacks.onStateChange === 'function') {
        callbacks.onStateChange({ state: state, targetId: targetId });
      }
    }

    function update(deltaTime) {
      if (disposed || !enabled) return snapshot();
      var dt = Number(deltaTime);
      if (!Number.isFinite(dt) || dt <= 0) return snapshot();
      dt = Math.min(dt, 0.25);
      if (typeof callbacks.updatePhysics === 'function') callbacks.updatePhysics(dt);
      cooldown = Math.max(0, cooldown - dt);
      if (cooldown < 1e-9) cooldown = 0;
      var target = combat.findTarget(config.detectionRange);
      if (!target) {
        transition('patrol', null);
        if (typeof callbacks.patrol === 'function') callbacks.patrol(dt);
        return snapshot();
      }
      if (target.distance > config.attackRange) {
        transition('chase', target);
        callbacks.moveToward(target.position, config.chaseSpeed, dt);
        return snapshot();
      }
      transition('attack', target);
      if (cooldown <= 1e-9) {
        var result = config.weaponSide && typeof combat.attackTarget === 'function'
          ? combat.attackTarget(target.actorId, config)
          : combat.damageTarget(target.actorId, config.damage);
        cooldown = config.attackCooldown;
        if (typeof callbacks.onAttack === 'function') {
          callbacks.onAttack({ targetId: target.actorId, damage: config.damage, result: result });
        }
      }
      return snapshot();
    }

    function snapshot() {
      return Object.freeze({ state: state, targetId: targetId, cooldown: cooldown, enabled: enabled, disposed: disposed });
    }

    return Object.freeze({
      update: update,
      setEnabled: function (value) { if (!disposed) enabled = value === true; },
      dispose: function () { disposed = true; enabled = false; targetId = null; },
      getSnapshot: snapshot
    });
  }

  root.MWCampaignEnemyBehavior = Object.freeze({ create: create, states: Object.freeze(STATES.slice()) });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
