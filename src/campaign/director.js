(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var registry = options.registry;
    var progression = options.progression;
    var createSession = options.createSession;
    if (!registry || typeof registry.get !== 'function' || typeof registry.ids !== 'function') {
      throw new TypeError('Campaign stage registry is required');
    }
    if (!progression || typeof progression.getSnapshot !== 'function' ||
        typeof progression.start !== 'function' || typeof progression.reset !== 'function') {
      throw new TypeError('Campaign progression session is required');
    }
    if (typeof createSession !== 'function') throw new TypeError('createSession adapter is required');

    var session = null;
    var activeStageId = null;
    var cooperativePlayerIds = Array.isArray(options.cooperativePlayerIds) ? options.cooperativePlayerIds.slice() : null;
    var disposed = false;

    function snapshot() {
      var progress = progression.getSnapshot();
      return Object.freeze({
        active: !!session,
        activeStageId: activeStageId,
        progress: progress,
        stages: registry.list().map(function (stage) {
          var status = progress.stages.find(function (item) { return item.id === stage.id; });
          var readiness = typeof registry.getReadiness === 'function' ? registry.getReadiness(stage.id) : null;
          return {
            id: stage.id,
            title: stage.title,
            status: status ? status.status : 'unconfigured',
            playable: readiness ? readiness.playable : null,
            readinessStatus: readiness ? readiness.status : 'unknown',
            missing: readiness ? readiness.missing.slice() : []
          };
        })
      });
    }

    function assertStagePlayable(stageId) {
      var stage = registry.get(stageId);
      if (!stage) throw new Error('Campaign map is not registered: ' + stageId);
      if (typeof registry.getReadiness === 'function') {
        var readiness = registry.getReadiness(stageId);
        if (readiness && readiness.playable !== true) {
          var reasons = Array.isArray(readiness.missing) ? readiness.missing.join(', ') : 'unknown';
          if (typeof options.onStageBlocked === 'function') {
            options.onStageBlocked(stage, readiness, snapshot());
          }
          throw new Error('Campaign stage is blocked until calibrated: ' + reasons);
        }
      }
      return stage;
    }

    function createStageSession(stageId, lifecycle) {
      var stage = assertStagePlayable(stageId);
      lifecycle = lifecycle || {};
      var next = createSession(stage, {
        progression: progression,
        previousStageId: Object.prototype.hasOwnProperty.call(lifecycle, 'previousStageId') ? lifecycle.previousStageId : activeStageId,
        newCampaign: lifecycle.newCampaign === true,
        restart: lifecycle.restart === true,
        cooperativePlayerIds: cooperativePlayerIds ? cooperativePlayerIds.slice() : undefined,
        network: options.network,
        authorizeCombatIntent: options.authorizeCombatIntent,
        onNetworkError: options.onNetworkError,
        applyRemotePlayerState: options.applyRemotePlayerState,
        onRemotePlayerState: options.onRemotePlayerState,
        onNetworkEnemyState: options.onNetworkEnemyState,
        onNetworkEnemySpawn: options.onNetworkEnemySpawn,
        onNetworkEnemyDespawn: options.onNetworkEnemyDespawn,
        retryCurrent: function () { return restartCurrent(); },
        returnToCampaignMenu: function (result) {
          var snapshot = exit();
          if (typeof options.onReturnToCampaignMenu === 'function') {
            options.onReturnToCampaignMenu(stage, snapshot, result || null);
          }
          return snapshot;
        }
      });
      if (!next || typeof next.update !== 'function' || typeof next.dispose !== 'function') {
        throw new TypeError('createSession must return a campaign session');
      }
      return next;
    }

    function start() {
      if (disposed) throw new Error('Campaign director is disposed');
      if (session) return snapshot();
      var current = progression.getSnapshot();
      var stageId = current.currentStageId;
      if (!stageId) throw new Error('No campaign stage is available');
      assertStagePlayable(stageId);
      var progress = progression.start();
      var next = createStageSession(stageId, { newCampaign: true });
      session = next;
      activeStageId = stageId;
      if (typeof options.onStageStarted === 'function') options.onStageStarted(registry.get(stageId), snapshot());
      return snapshot();
    }

    function continueCampaign() {
      if (disposed) throw new Error('Campaign director is disposed');
      if (session) return snapshot();
      var progress = progression.getSnapshot();
      if (!progress.started) return start();
      if (!progress.currentStageId) throw new Error('Campaign is already complete');
      assertStagePlayable(progress.currentStageId);
      var next = createStageSession(progress.currentStageId);
      session = next;
      activeStageId = progress.currentStageId;
      if (typeof options.onStageStarted === 'function') options.onStageStarted(registry.get(activeStageId), snapshot());
      return snapshot();
    }

    function update(dt) {
      if (disposed || !session) return false;
      session.update(dt);
      if (typeof session.isExitReached === 'function' && session.isExitReached()) {
        completeCurrent();
      }
      return true;
    }

    function completeCurrent() {
      if (!session || !activeStageId) throw new Error('No campaign stage is active');
      var completedId = activeStageId;
      var old = session;
      if (typeof old.completeStage === 'function') old.completeStage();
      else {
        if (typeof old.saveForNextStage === 'function') old.saveForNextStage();
        progression.completeStage(completedId);
      }
      session = null;
      activeStageId = null;
      old.dispose();

      var progress = progression.getSnapshot();
      if (typeof options.onStageCompleted === 'function') {
        options.onStageCompleted(registry.get(completedId), snapshot(), {
          completedStageId: completedId,
          completedCount: progress.completed.length,
          totalStages: progress.stages.length,
          nextStageId: progress.currentStageId,
          campaignComplete: progress.complete === true
        });
      }
      if (progress.currentStageId) {
        var nextReadiness = typeof registry.getReadiness === 'function' ?
          registry.getReadiness(progress.currentStageId) : null;
        if (nextReadiness && nextReadiness.playable !== true) {
          if (typeof options.onStageBlocked === 'function') {
            options.onStageBlocked(registry.get(progress.currentStageId), nextReadiness, snapshot());
          }
        } else {
          var next = createStageSession(progress.currentStageId, { previousStageId: completedId });
          session = next;
          activeStageId = progress.currentStageId;
          if (typeof options.onStageStarted === 'function') options.onStageStarted(registry.get(activeStageId), snapshot());
        }
      } else if (typeof options.onCampaignCompleted === 'function') {
        options.onCampaignCompleted(snapshot());
      }
      return snapshot();
    }

    function restartCurrent() {
      if (disposed) throw new Error('Campaign director is disposed');
      if (!session || !activeStageId) throw new Error('No campaign stage is active');
      var stageId = activeStageId, old = session;
      session = null;
      if (typeof old.clearCheckpoint === 'function') old.clearCheckpoint();
      old.dispose();
      var next = createStageSession(stageId, { restart: true });
      session = next;
      activeStageId = stageId;
      if (typeof options.onStageStarted === 'function') options.onStageStarted(registry.get(stageId), snapshot());
      return snapshot();
    }

    function setCooperativePlayers(players) {
      if (disposed) throw new Error('Campaign director is disposed');
      if (!Array.isArray(players) || players.length < 1 || players.length > 8) {
        throw new RangeError('Cooperative campaign supports 1 to 8 active players');
      }
      var ids = players.map(function (player) {
        var id = typeof player === 'string' ? player : player && player.id;
        if (typeof id !== 'string' || !id.trim()) throw new TypeError('each cooperative player requires a non-empty id');
        return id.trim();
      });
      if (new Set(ids).size !== ids.length) throw new TypeError('cooperative player ids must be unique');
      if (session && typeof session.setCooperativePlayers !== 'function') {
        throw new Error('Active campaign session does not support cooperative roster updates');
      }
      if (session) session.setCooperativePlayers(ids);
      cooperativePlayerIds = ids;
      return Object.freeze({ playerCount: ids.length, playerIds: Object.freeze(ids.slice()), cooperative: ids.length > 1 });
    }

    function exit() {
      if (!session) return snapshot();
      var old = session;
      if (typeof old.saveForNextStage === 'function') old.saveForNextStage();
      session = null;
      activeStageId = null;
      old.dispose();
      return snapshot();
    }

    function reset() {
      exit();
      progression.reset();
      if (typeof options.onReset === 'function') options.onReset();
      return snapshot();
    }

    function dispose() {
      if (disposed) return;
      exit();
      disposed = true;
    }

    return Object.freeze({
      start: start,
      continueCampaign: continueCampaign,
      update: update,
      completeCurrent: completeCurrent,
      restartCurrent: restartCurrent,
      setCooperativePlayers: setCooperativePlayers,
      exit: exit,
      reset: reset,
      dispose: dispose,
      getSnapshot: snapshot,
      get session() { return session; },
      get activeStageId() { return activeStageId; }
    });
  }

  root.MWCampaignDirector = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
