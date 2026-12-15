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

    ['preferredRange', 'retreatRange', 'verticalOffset', 'burstInterval', 'sweepDuration', 'bossPhaseDuration', 'diveSpeed'].forEach(function (key) {
      if (config[key] != null && (!Number.isFinite(config[key]) || (key !== 'verticalOffset' && config[key] < 0))) {
        throw new TypeError('Enemy AI config.' + key + ' must be finite and non-negative');
      }
    });
    var burstCount = config.burstCount == null ? 1 : Math.floor(config.burstCount);
    if (burstCount < 1 || burstCount > 12) throw new RangeError('Enemy AI config.burstCount must be between 1 and 12');
    var burstInterval = Number(config.burstInterval) || 0.12;
    var tactic = config.tactic || 'intercept';
    if (['intercept', 'standoff-strafe', 'swarm-dive', 'boss-aerial-sweep', 'boss-underground-lava'].indexOf(tactic) === -1) {
      throw new TypeError('Enemy AI tactic is not supported');
    }
    var strafeDirection = Number(config.strafeDirection) < 0 ? -1 : 1;
    var sweepDuration = Number(config.sweepDuration) > 0 ? Number(config.sweepDuration) : 3.5;
    var bossPhaseDuration = Number(config.bossPhaseDuration) > 0 ? Number(config.bossPhaseDuration) : sweepDuration;
    if (config.bossAttackSequence != null && !Array.isArray(config.bossAttackSequence)) {
      throw new TypeError('Enemy AI config.bossAttackSequence must be an array');
    }
    var bossAttackSequence = config.bossAttackSequence == null
      ? ['sweep', 'dive', 'volley'] : config.bossAttackSequence.slice();
    if (bossAttackSequence.length < 2 || bossAttackSequence.length > 6 ||
        bossAttackSequence.some(function (phase) { return ['sweep', 'dive', 'volley'].indexOf(phase) < 0; })) {
      throw new TypeError('Enemy AI config.bossAttackSequence must contain 2 to 6 supported phases');
    }
    var wormAttackSequence = config.wormAttackSequence == null
      ? ['subterranean', 'lava-emergence', 'surface-attack'] : config.wormAttackSequence.slice();
    if (wormAttackSequence.length < 2 || wormAttackSequence.length > 6 ||
        wormAttackSequence.some(function (phase) {
          return ['subterranean', 'lava-emergence', 'surface-attack'].indexOf(phase) < 0;
        })) throw new TypeError('Enemy AI config.wormAttackSequence must contain 2 to 6 supported phases');
    if (tactic === 'boss-underground-lava' &&
        (!Number.isFinite(config.bossPhaseDuration) || config.bossPhaseDuration <= 0)) {
      throw new TypeError('Underground lava boss requires a positive bossPhaseDuration');
    }
    var wormPhaseIndex = 0, wormPhase = 'subterranean';
    var wormPhaseTimer = Number(config.bossPhaseDuration) || 0;
    var wormPhaseAnnounced = false;
    function announceWormPhase(target, phaseNumber) {
      if (typeof callbacks.onAttackPhase === 'function') callbacks.onAttackPhase({
        phase: phaseNumber, phaseType: wormPhase, targetId: target ? target.actorId : null,
        duration: config.bossPhaseDuration
      });
    }
    var diveSpeed = Number(config.diveSpeed) > 0 ? Number(config.diveSpeed) : config.chaseSpeed * 1.8;
    var volleyBurstCount = config.volleyBurstCount == null ? Math.max(burstCount, 3) : Math.floor(config.volleyBurstCount);
    if (volleyBurstCount < 1 || volleyBurstCount > 12) throw new RangeError('Enemy AI config.volleyBurstCount must be between 1 and 12');
    var bossPhaseTimer = bossPhaseDuration;
    var sweepPhase = 0;
    var bossPhaseIndex = 0;
    var bossPhase = 'sweep';
    var bossPhaseAnnounced = false;

    function announceBossPhase(target, phaseNumber) {
      if (typeof callbacks.onAttackPhase !== 'function') return;
      callbacks.onAttackPhase({
        phase: phaseNumber,
        phaseType: bossPhase,
        direction: strafeDirection,
        targetId: target ? target.actorId : null,
        duration: bossPhaseDuration
      });
    }
    var enabled = true;
    var disposed = false;
    var state = 'patrol';
    var cooldown = 0;
    var burstRemaining = 0;
    var burstTimer = 0;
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

    function finishFrame(dt) {
      var current = snapshot();
      if (typeof callbacks.updateAnimation === 'function') callbacks.updateAnimation(dt, current);
      return current;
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
        return finishFrame(dt);
      }
      var preferredRange = Number.isFinite(config.preferredRange) ? config.preferredRange : config.attackRange;
      var retreatRange = Number.isFinite(config.retreatRange) ? config.retreatRange : 0;
      if (tactic === 'boss-underground-lava') {
        if (!wormPhaseAnnounced) {
          wormPhaseAnnounced = true;
          announceWormPhase(target, 0);
        }
        wormPhaseTimer -= dt;
        if (wormPhaseTimer <= 0) {
          wormPhaseIndex = (wormPhaseIndex + 1) % wormAttackSequence.length;
          wormPhase = wormAttackSequence[wormPhaseIndex];
          wormPhaseTimer = config.bossPhaseDuration;
          announceWormPhase(target, wormPhaseIndex);
        }
        if (wormPhase === 'subterranean') {
          transition('chase', target);
          if (typeof callbacks.moveUnderground === 'function') callbacks.moveUnderground(target.position, config.chaseSpeed, dt);
          else callbacks.moveToward(target.position, config.chaseSpeed, dt);
          if (typeof callbacks.attackUnderground === 'function' && cooldown <= 1e-9) {
            var undergroundResult = callbacks.attackUnderground(target.actorId, config);
            if (undergroundResult && undergroundResult.handled === true && undergroundResult.ignored !== true &&
                Number(undergroundResult.applied) > 0 && typeof callbacks.onAttack === 'function') {
              callbacks.onAttack({
                targetId: target.actorId, damage: Number(undergroundResult.applied), result: undergroundResult,
                burstRemaining: 0, phaseType: wormPhase, attackType: 'underground-strike'
              });
            }
            cooldown = config.attackCooldown;
          }
          return finishFrame(dt);
        }
        if (wormPhase === 'lava-emergence') {
          transition('chase', target);
          if (typeof callbacks.emergeFromLava === 'function') callbacks.emergeFromLava(target.position, dt);
          return finishFrame(dt);
        }
        if (wormPhase === 'surface-attack') {
          transition('attack', target);
          if (typeof callbacks.attackSurface === 'function' && cooldown <= 1e-9) {
            var surfaceResult = callbacks.attackSurface(target.actorId, config);
            if (surfaceResult && surfaceResult.handled === true && surfaceResult.ignored !== true &&
                Number(surfaceResult.applied) > 0 && typeof callbacks.onAttack === 'function') {
              callbacks.onAttack({
                targetId: target.actorId, damage: Number(surfaceResult.applied), result: surfaceResult,
                burstRemaining: 0, phaseType: wormPhase, attackType: 'surface-strike'
              });
            }
            cooldown = config.attackCooldown;
          }
          return finishFrame(dt);
        }
      }
      if (tactic === 'boss-aerial-sweep') {
        if (!bossPhaseAnnounced) {
          bossPhaseAnnounced = true;
          announceBossPhase(target, 0);
        }
        bossPhaseTimer -= dt;
        if (bossPhaseTimer <= 0) {
          bossPhaseIndex = (bossPhaseIndex + 1) % bossAttackSequence.length;
          bossPhase = bossAttackSequence[bossPhaseIndex];
          bossPhaseTimer = bossPhaseDuration;
          sweepPhase += 1;
          if (bossPhase === 'sweep') {
            strafeDirection *= -1;
          }
          burstRemaining = 0;
          announceBossPhase(target, sweepPhase);
        }
        if (target.distance < retreatRange && typeof callbacks.moveAway === 'function') {
          transition('chase', target);
          callbacks.moveAway(target.position, config.chaseSpeed, dt);
          return finishFrame(dt);
        }
        if (bossPhase === 'dive') {
          transition('chase', target);
          callbacks.moveToward({
            x: target.position.x,
            y: target.position.y + (Number(config.verticalOffset) || 0),
            z: target.position.z
          }, diveSpeed, dt);
          if (target.distance > config.attackRange) return finishFrame(dt);
        } else if (target.distance > preferredRange * 1.6) {
          transition('chase', target);
          callbacks.moveToward({
            x: target.position.x,
            y: target.position.y + (Number(config.verticalOffset) || 0),
            z: target.position.z
          }, config.chaseSpeed, dt);
          return finishFrame(dt);
        }
        if (bossPhase === 'sweep' && typeof callbacks.strafeAroundTarget === 'function') {
          callbacks.strafeAroundTarget(target.position, preferredRange, config.chaseSpeed, dt, strafeDirection);
        } else if (bossPhase === 'volley' && target.distance > config.attackRange) {
          callbacks.moveToward({
            x: target.position.x,
            y: target.position.y + (Number(config.verticalOffset) || 0),
            z: target.position.z
          }, config.chaseSpeed, dt);
        }
        if (target.distance > config.attackRange) {
          transition('chase', target);
          return finishFrame(dt);
        }
      }
      if (target.distance > config.attackRange) {
        transition('chase', target);
        var pursuit = {
          x: target.position.x,
          y: target.position.y + (Number(config.verticalOffset) || 0),
          z: target.position.z
        };
        if (tactic === 'standoff-strafe' && typeof callbacks.strafeAroundTarget === 'function' &&
            target.distance <= preferredRange * 1.18 && target.distance >= preferredRange * 0.82) {
          callbacks.strafeAroundTarget(target.position, preferredRange, config.chaseSpeed, dt, strafeDirection);
        } else if (tactic === 'standoff-strafe' && target.distance < preferredRange * 0.82 &&
            typeof callbacks.moveAway === 'function') {
          callbacks.moveAway(target.position, config.chaseSpeed, dt);
        } else {
          callbacks.moveToward(pursuit, config.chaseSpeed, dt);
        }
        return finishFrame(dt);
      }
      if (tactic === 'standoff-strafe' && target.distance < preferredRange * 0.82 &&
          typeof callbacks.moveAway === 'function') {
        transition('chase', target);
        callbacks.moveAway(target.position, config.chaseSpeed, dt);
        return finishFrame(dt);
      }
      if (retreatRange > 0 && target.distance < retreatRange && typeof callbacks.moveAway === 'function') {
        transition('chase', target);
        callbacks.moveAway(target.position, config.chaseSpeed, dt);
        return finishFrame(dt);
      }
      if (tactic === 'standoff-strafe' && typeof callbacks.strafeAroundTarget === 'function') {
        callbacks.strafeAroundTarget(target.position, preferredRange, config.chaseSpeed, dt, strafeDirection);
      }
      transition('attack', target);
      if (burstRemaining <= 0 && cooldown <= 1e-9) {
        burstRemaining = tactic === 'boss-aerial-sweep' && bossPhase === 'volley'
          ? volleyBurstCount : burstCount;
        burstTimer = 0;
      }
      if (burstRemaining > 0) {
        burstTimer -= dt;
        if (burstTimer <= 1e-9) {
          var weaponAvailable = config.weaponSide && typeof combat.attackTarget === 'function' &&
            (typeof combat.isWeaponAvailable !== 'function' || combat.isWeaponAvailable(config.weaponSide));
          var result = weaponAvailable
            ? combat.attackTarget(target.actorId, config)
            : combat.damageTarget(target.actorId, config.damage);
          burstRemaining -= 1;
          burstTimer = burstInterval;
          if (typeof callbacks.onAttack === 'function') {
            callbacks.onAttack({ targetId: target.actorId, damage: config.damage, result: result, burstRemaining: burstRemaining });
          }
          if (burstRemaining === 0) cooldown = config.attackCooldown;
        }
      }
      return finishFrame(dt);
    }

    function snapshot() {
      return Object.freeze({ state: state, targetId: targetId, cooldown: cooldown, burstRemaining: burstRemaining, bossPhase: tactic === 'boss-aerial-sweep' ? bossPhase : null, bossPhaseIndex: tactic === 'boss-aerial-sweep' ? bossPhaseIndex : null, enabled: enabled, disposed: disposed });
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
