(function (root) {
  'use strict';

  function create(options) {
    options = options || {};
    var baseWaves = Array.isArray(options.waves) ? options.waves : [];
    if (!baseWaves.length) throw new TypeError('wave defense requires at least one wave');
    var enemyMultiplier = 1;
    var reinforcementWaves = 0;
    function scaleWave(source, factor) {
      var copy = Object.assign({}, source);
      if (Array.isArray(source.units) && source.units.length) {
        copy.units = source.units.map(function (unit) {
          return Object.assign({}, unit, { count: Math.max(0, Math.ceil((Number(unit.count) || 0) * factor)) });
        });
      } else {
        copy.count = Math.max(0, Math.ceil((Number(source.count) || 0) * factor));
      }
      return copy;
    }
    var waves = [];
    function configureScaling(value) {
      value = value || {};
      enemyMultiplier = Number.isFinite(value.enemyCountMultiplier) ? Math.max(1, value.enemyCountMultiplier) : 1;
      reinforcementWaves = Number.isInteger(value.reinforcementWaves) ?
        Math.max(0, Math.min(7, value.reinforcementWaves)) : 0;
      waves = baseWaves.map(function (wave) { return scaleWave(wave, enemyMultiplier); });
      if (reinforcementWaves > 0) {
        var template = baseWaves[baseWaves.length - 1];
        for (var i = 0; i < reinforcementWaves; i++) {
          var extra = scaleWave(template, enemyMultiplier * 0.5);
          extra.intermission = Number.isFinite(template.intermission) ? template.intermission : 2;
          extra.isCooperativeReinforcement = true;
          waves.push(extra);
        }
      }
      return getScaling();
    }
    function getScaling() {
      return Object.freeze({
        enemyCountMultiplier: enemyMultiplier,
        reinforcementWaves: reinforcementWaves,
        totalWaves: waves.length,
        baseWaves: baseWaves.length
      });
    }
    configureScaling(options.scaling);
    var baseHealth = Number(options.baseHealth);
    if (!Number.isFinite(baseHealth) || baseHealth <= 0) throw new TypeError('baseHealth must be positive');
    var spawnEnemy = options.spawnEnemy;
    if (typeof spawnEnemy !== 'function') throw new TypeError('spawnEnemy callback is required');
    var callbacks = options.callbacks || {};
    var health = baseHealth;
    var waveIndex = -1;
    var remainingSpawns = 0;
    var spawnTimer = 0;
    var intermissionTimer = 0;
    var alive = [];
    var state = 'ready';
    var disposed = false;
    var totalDefeated = 0;
    var spawnQueue = [];

    var ENEMY_TYPES = Object.freeze({
      'flying-biped-mech': 'flying-biped',
      'aerial-mech': 'aerial',
      'sphere-drone': 'drone'
    });
    // Spawn adapters receive a complete tactical preset so each aerial class
    // can select its own movement, altitude band, and attack spacing.
    var ENEMY_PROFILES = Object.freeze({
      'flying-biped-mech': Object.freeze({
        movementMode: 'flying', tactic: 'intercept', attackStyle: 'close-burst',
        preferredRange: 2.8, retreatRange: 1.1, chaseSpeed: 3.2,
        minAltitude: 2.2, maxAltitude: 4.2, burstCount: 2, burstInterval: 0.16
      }),
      'aerial-mech': Object.freeze({
        movementMode: 'flying', tactic: 'standoff-strafe', attackStyle: 'ranged-volley',
        preferredRange: 7, retreatRange: 4.5, chaseSpeed: 2.2,
        minAltitude: 4, maxAltitude: 7, burstCount: 3, burstInterval: 0.22
      }),
      'sphere-drone': Object.freeze({
        movementMode: 'flying', tactic: 'swarm-dive', attackStyle: 'rapid-contact',
        preferredRange: 1.5, retreatRange: 0, chaseSpeed: 4.6,
        minAltitude: 1.1, maxAltitude: 2.8, burstCount: 1, burstInterval: 0.1
      })
    });

    function buildSpawnQueue(wave) {
      var queue = [];
      if (Array.isArray(wave.units) && wave.units.length) {
        wave.units.forEach(function (unit) {
          if (!unit || typeof unit.type !== 'string' || !unit.type) {
            throw new TypeError('wave unit requires an enemy type');
          }
          var count = Math.max(0, Math.floor(Number(unit.count) || 0));
          for (var i = 0; i < count; i++) queue.push({
              type: unit.type,
              unitIndex: i + 1,
              spawnLane: unit.spawnLane || wave.spawnLane || 'front',
              targetSector: unit.targetSector || wave.targetSector || 'core',
              spawnAltitude: Number.isFinite(unit.spawnAltitude) ? unit.spawnAltitude :
                (Number.isFinite(wave.spawnAltitude) ? wave.spawnAltitude : null)
            });
        });
      } else {
        var count = Math.max(0, Math.floor(Number(wave.count) || 0));
        var type = wave.enemyType || 'default';
        for (var j = 0; j < count; j++) queue.push({
            type: type,
            unitIndex: j + 1,
            spawnLane: wave.spawnLane || 'front',
            targetSector: wave.targetSector || 'core',
            spawnAltitude: Number.isFinite(wave.spawnAltitude) ? wave.spawnAltitude : null
          });
      }
      return queue;
    }

    function notify(name, payload) {
      if (typeof callbacks[name] === 'function') callbacks[name](payload);
    }
    function snapshot() {
      return Object.freeze({
        state: state, wave: Math.max(0, waveIndex + 1), totalWaves: waves.length,
        baseHealth: health, maxBaseHealth: baseHealth, alive: alive.length,
        remainingSpawns: remainingSpawns, defeated: totalDefeated,
        intermissionRemaining: Math.max(0, intermissionTimer)
      });
    }
    function finishWave() {
      notify('onWaveComplete', snapshot());
      if (waveIndex >= waves.length - 1) {
        state = 'victory';
        notify('onVictory', snapshot());
      } else {
        state = 'intermission';
        intermissionTimer = Math.max(0, Number(waves[waveIndex].intermission) || 0);
      }
    }
    function beginWave(index) {
      waveIndex = index;
      var wave = waves[index] || {};
      spawnQueue = buildSpawnQueue(wave);
      remainingSpawns = spawnQueue.length;
      spawnTimer = 0;
      state = 'active';
      notify('onWaveStart', snapshot());
      if (!remainingSpawns && !alive.length) finishWave();
    }
    function start() {
      if (disposed || state !== 'ready') return false;
      beginWave(0);
      return true;
    }
    function reportEnemyDefeated(id) {
      if (disposed || state !== 'active') return false;
      var index = alive.indexOf(id);
      if (index < 0) return false;
      alive.splice(index, 1);
      totalDefeated++;
      notify('onEnemyDefeated', { id: id, snapshot: snapshot() });
      if (!remainingSpawns && !alive.length) finishWave();
      return true;
    }
    function enemyReachedBase(id, damage) {
      if (disposed || state !== 'active') return { handled: false };
      var index = alive.indexOf(id);
      if (index < 0) return { handled: false };
      alive.splice(index, 1);
      var applied = Math.min(health, Math.max(0, Number(damage) || 0));
      health = Math.max(0, health - applied);
      notify('onBaseDamaged', { id: id, applied: applied, health: health, maxHealth: baseHealth });
      if (health <= 0 && state !== 'defeat') {
        state = 'defeat';
        notify('onDefeat', snapshot());
      } else if (state !== 'defeat' && !remainingSpawns && !alive.length) finishWave();
      return { handled: true, applied: applied, health: health };
    }
    function destroyCore(reason) {
      if (disposed || state === 'defeat' || state === 'victory') return false;
      health = 0;
      state = 'defeat';
      notify('onDefeat', Object.assign({}, snapshot(), { reason: reason || 'core-destroyed' }));
      return true;
    }
    function restore(value) {
      if (disposed || !value ||
          ['ready', 'active', 'intermission', 'victory', 'defeat'].indexOf(value.state) < 0 ||
          !Number.isInteger(value.wave) || value.wave < 0 || value.wave > waves.length ||
          value.totalWaves !== waves.length ||
          !Number.isInteger(value.alive) || value.alive < 0 || value.alive > 10000 ||
          !Number.isInteger(value.remainingSpawns) || value.remainingSpawns < 0 || value.remainingSpawns > 10000 ||
          !Number.isInteger(value.defeated) || value.defeated < 0 || value.defeated > 1000000 ||
          !Number.isFinite(value.baseHealth) || value.baseHealth < 0 || value.baseHealth > baseHealth ||
          !Number.isFinite(value.maxBaseHealth) || Math.abs(value.maxBaseHealth - baseHealth) > 0.0001 ||
          !Number.isFinite(value.intermissionRemaining) || value.intermissionRemaining < 0 ||
          (value.state === 'ready' && value.wave !== 0) ||
          (value.state === 'victory' && value.wave !== waves.length) ||
          (value.state === 'active' && value.wave < 1) ||
          (value.state === 'intermission' && (value.wave < 1 || value.wave >= waves.length))) return false;
      health = value.baseHealth;
      waveIndex = value.wave - 1;
      remainingSpawns = value.remainingSpawns;
      totalDefeated = value.defeated;
      intermissionTimer = value.intermissionRemaining;
      spawnTimer = 0;
      state = value.state;
      alive = [];
      spawnQueue = [];
      for (var i = 0; i < value.alive; i += 1) alive.push('__remote_wave_enemy_' + i);
      for (var j = 0; j < value.remainingSpawns; j += 1) spawnQueue.push({ type: '__remote_pending__', unitIndex: j + 1 });
      return true;
    }
    function update(deltaTime) {
      if (disposed || !Number.isFinite(deltaTime) || deltaTime <= 0) return snapshot();
      var dt = Math.min(1, deltaTime);
      if (state === 'intermission') {
        intermissionTimer -= dt;
        if (intermissionTimer <= 0) beginWave(waveIndex + 1);
      }
      if (state === 'active') {
        var wave = waves[waveIndex] || {};
        var interval = Math.max(0, Number(wave.spawnInterval) || 0);
        spawnTimer -= dt;
        while (remainingSpawns > 0 && spawnTimer <= 0) {
          var nextSpawn = spawnQueue[0];
          var spawnIndex = (wave.units && wave.units.length ? spawnQueue.length : (Number(wave.count) || 0)) - remainingSpawns + 1;
          var enemyId = spawnEnemy(nextSpawn.type, {
            wave: waveIndex + 1,
            index: spawnIndex,
            unitIndex: nextSpawn.unitIndex,
            enemyType: nextSpawn.type,
            enemyClass: ENEMY_TYPES[nextSpawn.type] || 'custom',
            spawnLane: nextSpawn.spawnLane,
            targetSector: nextSpawn.targetSector,
            spawnAltitude: nextSpawn.spawnAltitude,
            movementMode: ENEMY_PROFILES[nextSpawn.type] ? ENEMY_PROFILES[nextSpawn.type].movementMode : 'ground',
            behaviorProfile: ENEMY_PROFILES[nextSpawn.type] || null
          });
          if (enemyId == null) break;
          alive.push(enemyId);
          spawnQueue.shift();
          remainingSpawns--;
          spawnTimer += interval;
          if (interval <= 0) spawnTimer = 0;
        }
        if (!remainingSpawns && !alive.length && state === 'active') finishWave();
      }
      return snapshot();
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      state = 'disposed';
      alive.length = 0;
      spawnQueue.length = 0;
    }
    return Object.freeze({
      start: start, update: update, reportEnemyDefeated: reportEnemyDefeated,
      enemyReachedBase: enemyReachedBase, destroyCore: destroyCore, dispose: dispose,
      getSnapshot: snapshot, restore: restore,
      getEnemyTypes: function () { return ENEMY_TYPES; },
      getScaling: getScaling,
      setScaling: function (value) {
        if (disposed || state !== 'ready') return false;
        configureScaling(value);
        return true;
      },
      getEnemyProfiles: function () { return ENEMY_PROFILES; }
    });
  }

  root.MWCampaignWaveDefense = Object.freeze({ create: create });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
