(function (root) {
  'use strict';
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function create(options) {
    options = options || {};
    var state = options.mechState;
    if (!state || typeof state.set !== 'function' || typeof state.get !== 'function') {
      throw new TypeError('Campaign mech state is required');
    }
    var pilot = options.pilot || null;
    var active = null;
    var parkedRig = null;
    var mode = 'pilot';
    var actors = options.actors || Object.create(null);
    var adapters = options.adapters || {};
    var initialized = false;
    function capture(rig) {
      if (!rig) return null;
      var snapshot = typeof adapters.captureRig === 'function' ? adapters.captureRig(rig) : {};
      var current = state.get();
      return {
        mechDefinitionId: rig.mechDefinitionId || (current && current.mechDefinitionId),
        loadout: clone(rig.loadout || (current && current.loadout)),
        hp: Number.isFinite(snapshot.hp) ? snapshot.hp : (Number.isFinite(rig.hp) ? rig.hp : (current && current.hp)),
        maxHp: Number.isFinite(snapshot.maxHp) ? snapshot.maxHp : (Number.isFinite(rig.maxHp) ? rig.maxHp : (current && current.maxHp)),
        source: rig.source || (current && current.source) || 'original',
        sourceActorId: rig.sourceActorId || (current && current.sourceActorId) || null
      };
    }
    function persistRig(rig) {
      var snapshot = capture(rig);
      if (snapshot && snapshot.mechDefinitionId && snapshot.loadout) state.set(snapshot);
      return snapshot;
    }
    function transition(nextMode, nextRig, meta) {
      var previousMode = mode, previousRig = active;
      if (previousRig && previousRig !== nextRig) persistRig(previousRig);
      try {
        if (typeof adapters.transferControl !== 'function') {
          throw new Error('Campaign transferControl adapter is required');
        }
        adapters.transferControl({
          from: previousRig, to: nextRig, fromMode: previousMode, toMode: nextMode,
          pilot: pilot, meta: meta || {}
        });
        mode = nextMode;
        active = nextRig || null;
        if (nextMode === 'pilot' && previousRig) parkedRig = previousRig;
        else if (active) parkedRig = null;
        if (active) persistRig(active);
        var savedState = state.get();
        if (savedState) state.set(Object.assign({}, savedState, { playerMode: nextMode === 'pilot' ? 'pilot' : 'mech' }));
        return getSnapshot();
      } catch (error) {
        try {
          adapters.transferControl({
            from: nextRig, to: previousRig, fromMode: nextMode, toMode: previousMode,
            pilot: pilot, rollback: true, meta: meta || {}
          });
        } catch (_) {}
        mode = previousMode;
        active = previousRig;
        throw error;
      }
    }
    function initialize() {
      if (initialized) return getSnapshot();
      var saved = state.begin();
      if (!saved) throw new Error('No campaign mech state is available');
      if (saved.playerMode === 'pilot') {
        mode = 'pilot';
        active = null;
        parkedRig = null;
        if (typeof adapters.spawnOriginal === 'function') {
          parkedRig = adapters.spawnOriginal(clone(saved));
          if (!parkedRig) throw new Error('Campaign parked mech could not be spawned');
          parkedRig.mechDefinitionId = saved.mechDefinitionId;
          parkedRig.loadout = clone(saved.loadout);
          parkedRig.source = saved.source || 'original';
          parkedRig.sourceActorId = saved.sourceActorId || null;
          if (Number.isFinite(saved.hp)) parkedRig.hp = saved.hp;
          if (Number.isFinite(saved.maxHp)) parkedRig.maxHp = saved.maxHp;
        }
        initialized = true;
        if (typeof adapters.transferControl === 'function') {
          adapters.transferControl({ from: null, to: null, fromMode: 'pilot', toMode: 'pilot', pilot: pilot, initial: true });
        }
        return getSnapshot();
      }
      if (typeof adapters.spawnOriginal !== 'function') {
        throw new Error('Campaign spawnOriginal adapter is required');
      }
      var rig = adapters.spawnOriginal(clone(saved));
      if (!rig) throw new Error('Campaign original mech could not be spawned');
      rig.mechDefinitionId = saved.mechDefinitionId;
      rig.loadout = clone(saved.loadout);
      rig.source = saved.source || 'original';
      rig.sourceActorId = saved.sourceActorId || null;
      if (Number.isFinite(saved.hp)) rig.hp = saved.hp;
      if (Number.isFinite(saved.maxHp)) rig.maxHp = saved.maxHp;
      mode = 'mech';
      active = rig;
      initialized = true;
      if (typeof adapters.transferControl === 'function') {
        adapters.transferControl({ from: pilot, to: rig, fromMode: 'pilot', toMode: 'mech', pilot: pilot, initial: true });
      }
      return getSnapshot();
    }
    function enterMech(actorId) {
      var record = actors[actorId] || (typeof actors.getActor === 'function' ? actors.getActor(actorId) : null);
      var actor = record && record.descriptor ? record.descriptor : record;
      if (!actor || (actor.kind && actor.kind !== 'neutral-mech') || actor.pilotable !== true || actor.destroyed === true || (Number.isFinite(actor.hp) && actor.hp <= 0) || !actor.mechDefinitionId) {
        throw new Error('Campaign mech actor is not available or pilotable');
      }
      var rig = (record && record.instance) || actor.instance || actor;
      var loadout = actor.loadout || rig.loadout;
      if (!loadout) throw new Error('Campaign mech loadout is missing');
      rig.loadout = clone(loadout);
      rig.mechDefinitionId = actor.mechDefinitionId;
      rig.source = 'abandoned';
      rig.sourceActorId = actorId;
      return transition('mech', rig, { action: 'enter', actorId: actorId });
    }
    function exitMech(meta) {
      if (mode !== 'mech' || !active) throw new Error('Player is not piloting a campaign mech');
      var previous = active;
      var saved = persistRig(previous);
      meta = Object.assign({ eject: true, reason: 'voluntary' }, meta || {});
      var result = transition('pilot', null, Object.assign({ action: 'exit', savedMech: saved }, meta));
      if (typeof adapters.onMechExited === 'function') adapters.onMechExited(previous, saved);
      return result;
    }
    function switchToOriginal() {
      if (typeof adapters.spawnOriginal !== 'function') throw new Error('Campaign spawnOriginal adapter is required');
      var saved = state.get();
      if (!saved) throw new Error('Original campaign mech state is missing');
      var original = typeof adapters.getOriginalState === 'function' ? adapters.getOriginalState() : options.originalMech;
      if (!original) throw new Error('Original campaign mech definition is missing');
      var rig = adapters.spawnOriginal(clone(original));
      if (!rig) throw new Error('Original campaign mech could not be restored');
      rig.mechDefinitionId = original.mechDefinitionId;
      rig.loadout = clone(original.loadout);
      rig.source = 'original';
      rig.sourceActorId = null;
      return transition('mech', rig, { action: 'switch-original' });
    }
    function applyInput(input) {
      if (mode === 'mech' && active) {
        if (typeof adapters.driveMech === 'function') return adapters.driveMech(active, input);
        return false;
      }
      if (typeof adapters.drivePilot === 'function') return adapters.drivePilot(pilot, input);
      return false;
    }
    function step(dt) {
      if (!Number.isFinite(dt) || dt < 0) throw new TypeError('Campaign step delta must be a non-negative number');
      if (mode === 'mech' && active && typeof adapters.stepMech === 'function') return adapters.stepMech(active, dt);
      if (mode === 'pilot' && typeof adapters.stepPilot === 'function') return adapters.stepPilot(pilot, dt);
      return false;
    }
    function saveForNextStage() {
      if (mode === 'mech' && active) persistRig(active);
      var saved = state.get();
      if (saved) return state.set(Object.assign({}, saved, { playerMode: mode === 'pilot' ? 'pilot' : 'mech' }));
      return saved;
    }
    function getSnapshot() {
      var saved = state.get();
      return Object.freeze({
        mode: mode,
        isPiloting: mode === 'mech',
        mechDefinitionId: active && active.mechDefinitionId || (saved && saved.mechDefinitionId) || null,
        source: active && active.source || (saved && saved.source) || null,
        sourceActorId: active && active.sourceActorId || (saved && saved.sourceActorId) || null,
        hp: active && Number.isFinite(active.hp) ? active.hp : (saved && saved.hp) || null
      });
    }
    return Object.freeze({
      initialize: initialize, enterMech: enterMech, exitMech: exitMech,
      switchToOriginal: switchToOriginal, applyInput: applyInput, step: step,
      saveForNextStage: saveForNextStage, getSnapshot: getSnapshot,
      get activeRig() { return active; }, get parkedRig() { return parkedRig; }, get mode() { return mode; }
    });
  }
  root.MWCampaignPlayerController = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
