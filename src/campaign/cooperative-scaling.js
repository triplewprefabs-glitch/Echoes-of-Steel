(function (root) {
  'use strict';

  var MAX_PLAYERS = 8;

  function create(options) {
    options = options || {};
    var playerIds = [];
    var claimedPickups = new Map();
    var disposed = false;

    function normalizePlayers(input) {
      if (!Array.isArray(input)) throw new TypeError('cooperative players must be an array');
      var ids = input.map(function (item) {
        var id = typeof item === 'string' ? item : item && item.id;
        if (typeof id !== 'string' || !id.trim()) throw new TypeError('each cooperative player requires a non-empty id');
        return id.trim();
      });
      if (new Set(ids).size !== ids.length) throw new TypeError('cooperative player ids must be unique');
      if (ids.length < 1 || ids.length > MAX_PLAYERS) throw new RangeError('cooperative campaign supports 1 to 8 active players');
      return ids;
    }

    function setPlayers(input) {
      if (disposed) throw new Error('cooperative campaign is disposed');
      playerIds = normalizePlayers(input);
      return getSnapshot();
    }

    function getSnapshot() {
      return Object.freeze({
        playerCount: playerIds.length,
        maxPlayers: MAX_PLAYERS,
        playerIds: Object.freeze(playerIds.slice()),
        cooperative: playerIds.length > 1
      });
    }

    function getScaling(stageConfig) {
      if (disposed) throw new Error('cooperative campaign is disposed');
      stageConfig = stageConfig || {};
      var count = playerIds.length;
      var extraPlayers = count - 1;
      var enemyCountMultiplier = 1 + extraPlayers * 0.32;
      var encounterMultiplier = 1 + extraPlayers * 0.18;
      var phaseLengthMultiplier = 1 + extraPlayers * 0.12;
      var reinforcementWaves = Math.min(7, extraPlayers);
      var baseEnemyCount = Number.isInteger(stageConfig.baseEnemyCount) && stageConfig.baseEnemyCount >= 0 ?
        stageConfig.baseEnemyCount : null;
      var plannedEnemyCount = baseEnemyCount == null ? null : Math.max(baseEnemyCount,
        Math.ceil(baseEnemyCount * enemyCountMultiplier));
      return Object.freeze({
        playerCount: count,
        enemyCountMultiplier: Number(enemyCountMultiplier.toFixed(2)),
        encounterMultiplier: Number(encounterMultiplier.toFixed(2)),
        phaseLengthMultiplier: Number(phaseLengthMultiplier.toFixed(2)),
        reinforcementWaves: reinforcementWaves,
        plannedEnemyCount: plannedEnemyCount,
        additionalEncounterBudget: Math.round(extraPlayers * 1.5),
        pickupCount: 1
      });
    }

    function claimPickup(stageId, pickupId, playerId, rewardId) {
      if (disposed) throw new Error('cooperative campaign is disposed');
      if (typeof stageId !== 'string' || !stageId.trim() ||
          typeof pickupId !== 'string' || !pickupId.trim() ||
          typeof playerId !== 'string' || !playerId.trim() ||
          typeof rewardId !== 'string' || !rewardId.trim()) {
        throw new TypeError('stage, pickup, player and reward ids are required');
      }
      if (playerIds.indexOf(playerId) < 0) throw new Error('pickup claimant is not an active campaign player');
      // Encode the tuple instead of concatenating delimiters: IDs may contain colons.
      var key = JSON.stringify([stageId, pickupId]);
      if (claimedPickups.has(key)) return Object.freeze({
        claimed: false,
        alreadyClaimed: true,
        stageId: stageId,
        pickupId: pickupId,
        firstPlayerId: claimedPickups.get(key).playerId,
        rewardId: claimedPickups.get(key).rewardId
      });
      var claim = Object.freeze({ stageId: stageId, pickupId: pickupId, playerId: playerId, rewardId: rewardId });
      claimedPickups.set(key, claim);
      return Object.freeze({
        claimed: true,
        alreadyClaimed: false,
        stageId: stageId,
        pickupId: pickupId,
        firstPlayerId: playerId,
        rewardId: rewardId
      });
    }

    function applyPickupClaim(input) {
      if (disposed) throw new Error('cooperative campaign is disposed');
      if (!input || typeof input !== 'object') throw new TypeError('authoritative pickup claim is required');
      var stageId = input.stageId;
      var pickupId = input.pickupId;
      var playerId = input.playerId;
      var rewardId = input.rewardId;
      if (typeof stageId !== 'string' || !stageId.trim() ||
          typeof pickupId !== 'string' || !pickupId.trim() ||
          typeof playerId !== 'string' || !playerId.trim() ||
          typeof rewardId !== 'string' || !rewardId.trim()) {
        throw new TypeError('authoritative stage, pickup, player and reward ids are required');
      }
      if (playerIds.indexOf(playerId) < 0) throw new Error('authoritative pickup claimant is not an active campaign player');
      var key = JSON.stringify([stageId, pickupId]);
      var existing = claimedPickups.get(key);
      if (existing) {
        var sameClaim = existing.playerId === playerId && existing.rewardId === rewardId;
        return Object.freeze({
          claimed: sameClaim,
          alreadyClaimed: true,
          stageId: stageId,
          pickupId: pickupId,
          firstPlayerId: existing.playerId,
          rewardId: existing.rewardId
        });
      }
      var claim = Object.freeze({ stageId: stageId, pickupId: pickupId, playerId: playerId, rewardId: rewardId });
      claimedPickups.set(key, claim);
      return Object.freeze({
        claimed: true,
        alreadyClaimed: false,
        stageId: stageId,
        pickupId: pickupId,
        firstPlayerId: playerId,
        rewardId: rewardId
      });
    }

    function getPickupClaim(stageId, pickupId) {
      var claim = claimedPickups.get(JSON.stringify([stageId, pickupId]));
      return claim || null;
    }

    function resetStage(stageId) {
      Array.from(claimedPickups.keys()).forEach(function (key) {
        var tuple;
        try { tuple = JSON.parse(key); } catch (error) { return; }
        if (Array.isArray(tuple) && tuple[0] === stageId) claimedPickups.delete(key);
      });
    }

    function dispose() {
      disposed = true;
      playerIds = [];
      claimedPickups.clear();
    }

    if (options.playerIds != null) setPlayers(options.playerIds);
    else setPlayers(['local-player']);

    return Object.freeze({
      setPlayers: setPlayers,
      getSnapshot: getSnapshot,
      getScaling: getScaling,
      claimPickup: claimPickup,
      getPickupClaim: getPickupClaim,
      applyPickupClaim: applyPickupClaim,
      resetStage: resetStage,
      dispose: dispose
    });
  }

  root.MWCampaignCoop = Object.freeze({ create: create, maxPlayers: MAX_PLAYERS });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
