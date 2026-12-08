(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var BABYLON = options.BABYLON || root.BABYLON;
    var scene = options.scene;
    if (!scene) throw new TypeError('Babylon scene is required');
    if (!BABYLON) throw new TypeError('Babylon engine is required');
    ['MWCampaignSceneBuilder', 'MWCampaignDamageRouter', 'MWCampaignProjectileImpact'].forEach(function (name) {
      if (!root[name] || typeof root[name].create !== 'function') throw new Error(name + ' module is required');
    });
    var actorFactory = typeof options.actorFactory === 'function' ? options.actorFactory : null;
    var active = null;
    var generation = 0;

    function disposeActive() {
      if (!active) return;
      active.impact.dispose();
      active.damage.dispose();
      active.actors.slice().reverse().forEach(function (actor) {
        if (actor && typeof actor.dispose === 'function') actor.dispose();
      });
      active.built.dispose();
      active = null;
    }

    function load(stage) {
      root.MWCampaignSceneSchema.validatePlayableStage(stage);
      disposeActive();
      generation += 1;
      var built = root.MWCampaignSceneBuilder.create({
        BABYLON: BABYLON,
        scene: scene,
        resolveMaterial: options.resolveMaterial,
        onStructureDestroyed: options.onStructureDestroyed,
        onStructureImpact: options.onStructureImpact,
        debrisLifetime: options.debrisLifetime,
        maxDebris: options.maxDebris
      }).build(stage, options.parent || null);
      var damage = root.MWCampaignDamageRouter.create({ builtStage: built });
      var impact = root.MWCampaignProjectileImpact.create({
        damageRouter: damage,
        onImpact: options.onImpact
      });
      var actors = [];
      try {
        if (built.actors.length && !actorFactory) {
          throw new Error('actorFactory is required to instantiate campaign enemies and neutral mechs');
        }
        built.actors.forEach(function (descriptor) {
          var instance = actorFactory(descriptor, {
            scene: scene,
            parent: built.root,
            stageId: built.stageId,
            stageNumber: stage.referenceImage,
            stage: stage,
            generation: generation
          });
          if (!instance || typeof instance !== 'object') {
            throw new TypeError('actorFactory must return an actor instance for ' + descriptor.id);
          }
          actors.push(instance);
        });
      } catch (error) {
        impact.dispose();
        damage.dispose();
        actors.slice().reverse().forEach(function (actor) {
          if (actor && typeof actor.dispose === 'function') actor.dispose();
        });
        built.dispose();
        throw error;
      }
      active = { built: built, damage: damage, impact: impact, actors: actors, generation: generation };
      return Object.freeze({
        stageId: built.stageId,
        generation: generation,
        root: built.root,
        meshes: built.meshes,
        actors: actors.slice(),
        spawn: built.spawn,
        exit: built.exit,
        registerExternalFragment: built.registerExternalFragment
      });
    }

    function update(deltaTime) {
      if (!active) return [];
      return typeof active.built.update === 'function' ? active.built.update(deltaTime) : [];
    }

    function handleProjectileCollision(hit) {
      if (!active) return { handled: false, blocked: false, reason: 'no-active-stage' };
      var result = active.impact.resolveProjectileHit(hit);
      if (result.handled && result.blocked && hit && hit.projectile) {
        if (typeof hit.projectile.onCampaignImpact === 'function') {
          hit.projectile.onCampaignImpact(result);
        } else if (typeof hit.projectile.dispose === 'function') {
          hit.projectile.dispose();
        } else if (typeof hit.projectile.setEnabled === 'function') {
          hit.projectile.setEnabled(false);
        }
      }
      return result;
    }

    function applyAreaDamage(blast) {
      if (!active) return [];
      return active.built.applyAreaDamage(blast);
    }
    function damageDebris(mesh, amount, source) {
      if (!active) return { handled: false, ignored: true, reason: 'no-active-stage' };
      return active.built.damageDebris(mesh, amount, source);
    }
    function pushDebris(push) {
      if (!active) return 0;
      return active.built.pushDebris(push);
    }
    function getDebrisState() { return active ? active.built.getDebrisState() : []; }
    function getElevatorState() { return active && typeof active.built.getElevatorState === 'function' ? active.built.getElevatorState() : []; }

    function dispose() { disposeActive(); }

    return Object.freeze({
      load: load,
      update: update,
      handleProjectileCollision: handleProjectileCollision,
      applyAreaDamage: applyAreaDamage,
      damageDebris: damageDebris,
      pushDebris: pushDebris,
      getDebrisState: getDebrisState,
      getElevatorState: getElevatorState,
      dispose: dispose,
      get active() { return !!active; },
      get stageId() { return active ? active.built.stageId : null; },
      get actors() { return active ? active.actors.slice() : []; }
    });
  }

  root.MWCampaignRuntime = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
