(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var baseWaves = Array.isArray(options.waves) ? options.waves : [];
    var spawnEnemy = options.spawnEnemy;
    if (!baseWaves.length) throw new TypeError('encounter director requires at least one wave');
    if (typeof spawnEnemy !== 'function') throw new TypeError('encounter spawnEnemy callback is required');
    var enemyMultiplier = 1;
    var reinforcementWaves = 0;
    var waves = [];
    var state = 'ready';
    var waveIndex = -1;
    var spawnQueue = [];
    var alive = [];
    var spawnTimer = 0;
    var intermissionTimer = 0;
    var totalSpawned = 0;
    var totalDefeated = 0;
    var disposed = false;

    function scaleWave(source, factor) {
      return Object.assign({}, source, {
        units: source.units.map(function (unit) {
          return Object.assign({}, unit, {
            count: unit.scaleWithCoop === false ? unit.count : Math.max(1, Math.ceil(unit.count * factor))
          });
        })
      });
    }
    function configureScaling(value) {
      value = value || {};
      enemyMultiplier = Number.isFinite(value.enemyCountMultiplier) ? Math.max(1, value.enemyCountMultiplier) : 1;
      reinforcementWaves = Number.isInteger(value.reinforcementWaves) ?
        Math.max(0, Math.min(7, value.reinforcementWaves)) : 0;
      waves = baseWaves.map(function (wave) { return scaleWave(wave, enemyMultiplier); });
      if (reinforcementWaves) {
        var template = baseWaves[baseWaves.length - 1];
        var reinforcementUnits = template.units.filter(function (unit) {
          return unit.scaleWithCoop !== false;
        });
        if (reinforcementUnits.length) {
          var reinforcementTemplate = Object.assign({}, template, { units: reinforcementUnits });
          for (var i = 0; i < reinforcementWaves; i += 1) {
            var extra = scaleWave(reinforcementTemplate, enemyMultiplier * 0.5);
            extra.intermission = Number.isFinite(template.intermission) ? template.intermission : 2;
            extra.isCooperativeReinforcement = true;
            waves.push(extra);
          }
        }
      }
      return getSnapshot();
    }
    function buildQueue(wave) {
      var queue = [];
      wave.units.forEach(function (unit) {
        for (var i = 0; i < unit.count; i += 1) {
          queue.push({
            enemyDefinitionId: unit.enemyDefinitionId,
            spawnPointId: unit.spawnPointId,
            unitIndex: i + 1
          });
        }
      });
      return queue;
    }
    function getSnapshot() {
      return Object.freeze({
        state: state,
        wave: Math.max(0, waveIndex + 1),
        totalWaves: waves.length,
        alive: alive.length,
        remainingSpawns: spawnQueue.length,
        spawned: totalSpawned,
        defeated: totalDefeated,
        enemyCountMultiplier: enemyMultiplier,
        reinforcementWaves: reinforcementWaves
      });
    }
    function finishWave() {
      if (waveIndex >= waves.length - 1) {
        state = 'victory';
        if (typeof options.onComplete === 'function') options.onComplete(getSnapshot());
      } else {
        state = 'intermission';
        intermissionTimer = Math.max(0, Number(waves[waveIndex].intermission) || 0);
      }
    }
    function beginWave(index) {
      waveIndex = index;
      spawnQueue = buildQueue(waves[index]);
      spawnTimer = 0;
      state = 'active';
      if (typeof options.onWaveStart === 'function') options.onWaveStart(getSnapshot());
      if (!spawnQueue.length && !alive.length) finishWave();
    }
    function start() {
      if (disposed || state !== 'ready') return false;
      beginWave(0);
      return true;
    }
    function update(deltaTime) {
      if (disposed || !Number.isFinite(deltaTime) || deltaTime <= 0) return getSnapshot();
      var dt = Math.min(1, deltaTime);
      if (state === 'intermission') {
        intermissionTimer -= dt;
        if (intermissionTimer <= 0) beginWave(waveIndex + 1);
      }
      if (state === 'active') {
        var interval = Math.max(0, Number(waves[waveIndex].spawnInterval) || 0);
        spawnTimer -= dt;
        while (spawnQueue.length && spawnTimer <= 0) {
          var next = spawnQueue[0];
          var id = spawnEnemy(next.enemyDefinitionId, {
            wave: waveIndex + 1,
            index: totalSpawned + 1,
            unitIndex: next.unitIndex,
            spawnPointId: next.spawnPointId,
            isCooperativeReinforcement: waves[waveIndex].isCooperativeReinforcement === true
          });
          if (id == null) break;
          alive.push(id);
          spawnQueue.shift();
          totalSpawned += 1;
          spawnTimer += interval;
          if (interval <= 0) spawnTimer = 0;
        }
        if (!spawnQueue.length && !alive.length) finishWave();
      }
      return getSnapshot();
    }
    function reportEnemyDefeated(id) {
      if (disposed || state !== 'active') return false;
      var index = alive.indexOf(id);
      if (index < 0) return false;
      alive.splice(index, 1);
      totalDefeated += 1;
      if (!spawnQueue.length && !alive.length) finishWave();
      return true;
    }
    function restore(snapshot) {
      if (disposed || !snapshot || !['ready', 'active', 'intermission', 'victory'].includes(snapshot.state) ||
          !Number.isInteger(snapshot.wave) || snapshot.wave < 0 || snapshot.wave > waves.length ||
          snapshot.totalWaves !== waves.length || !Number.isInteger(snapshot.alive) || snapshot.alive < 0 ||
          !Number.isInteger(snapshot.remainingSpawns) || snapshot.remainingSpawns < 0 ||
          !Number.isInteger(snapshot.spawned) || snapshot.spawned < 0 ||
          !Number.isInteger(snapshot.defeated) || snapshot.defeated < 0 || snapshot.defeated > snapshot.spawned ||
          !Number.isFinite(snapshot.enemyCountMultiplier) || snapshot.enemyCountMultiplier < 1 ||
          !Number.isInteger(snapshot.reinforcementWaves) || snapshot.reinforcementWaves < 0 || snapshot.reinforcementWaves > 7) return false;
      state = snapshot.state;
      waveIndex = snapshot.wave - 1;
      totalSpawned = snapshot.spawned;
      totalDefeated = snapshot.defeated;
      enemyMultiplier = snapshot.enemyCountMultiplier;
      reinforcementWaves = snapshot.reinforcementWaves;
      alive = new Array(snapshot.alive).fill(null);
      spawnQueue = new Array(snapshot.remainingSpawns).fill(null);
      return true;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      state = 'disposed';
      alive.length = 0;
      spawnQueue.length = 0;
    }

    configureScaling(options.scaling);
    return Object.freeze({
      start: start,
      update: update,
      reportEnemyDefeated: reportEnemyDefeated,
      restore: restore,
      getSnapshot: getSnapshot,
      setScaling: function (value) {
        if (disposed || state !== 'ready') return false;
        configureScaling(value);
        return true;
      },
      dispose: dispose
    });
  }

  root.MWCampaignEncounterDirector = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
