import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, Number, Math, TypeError, Set };
  context.window = context;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/encounter-director.js", import.meta.url), "utf8"), context);
  return context.MWCampaignEncounterDirector;
}

test("common encounter director scales enemy counts and adds cooperative reinforcement waves", async () => {
  const directorApi = await load();
  const spawned = [];
  const director = directorApi.create({
    waves: [
      { spawnInterval: 0, units: [{ enemyDefinitionId: "raider", count: 2, spawnPointId: "west" }] },
      { spawnInterval: 0, units: [{ enemyDefinitionId: "sniper", count: 1, spawnPointId: "east" }] }
    ],
    scaling: { enemyCountMultiplier: 2, reinforcementWaves: 1 },
    spawnEnemy(type, meta) {
      const id = "enemy-" + (spawned.length + 1);
      spawned.push({ id, type, meta });
      return id;
    }
  });
  assert.equal(director.getSnapshot().totalWaves, 3);
  director.start();
  director.update(0.016);
  assert.equal(spawned.length, 4);
  assert.equal(director.getSnapshot().alive, 4);
  spawned.slice().forEach(enemy => director.reportEnemyDefeated(enemy.id));
  director.update(3);
  assert.equal(spawned.length, 6);
  assert.equal(director.getSnapshot().wave, 2);
  spawned.slice(4).forEach(enemy => director.reportEnemyDefeated(enemy.id));
  director.update(3);
  assert.equal(spawned.length, 7);
  assert.equal(director.getSnapshot().wave, 3);
  spawned.slice(6).forEach(enemy => director.reportEnemyDefeated(enemy.id));
  assert.equal(director.getSnapshot().state, "victory");
});

test("common encounter director keeps explicitly unscaled boss groups at their authored count", async () => {
  const directorApi = await load();
  const spawned = [];
  const director = directorApi.create({
    waves: [{
      spawnInterval: 0,
      units: [
        { enemyDefinitionId: "raider", count: 1, spawnPointId: "entry" },
        { enemyDefinitionId: "giant-metallic-worm", count: 3, spawnPointId: "boss-entry", scaleWithCoop: false }
      ]
    }],
    scaling: { enemyCountMultiplier: 3.24 },
    spawnEnemy(type) {
      const id = "actor-" + (spawned.length + 1);
      spawned.push({ id, type });
      return id;
    }
  });
  director.start();
  director.update(0.016);
  assert.equal(spawned.filter(actor => actor.type === "raider").length, 4);
  const worms = spawned.filter(actor => actor.type === "giant-metallic-worm");
  assert.equal(worms.length, 3);
  assert.equal(new Set(worms.map(actor => actor.id)).size, 3,
    "each metallic worm must receive an independent actor identity");
  assert.equal(director.getSnapshot().alive, 7);
  spawned.filter(actor => actor.type === "giant-metallic-worm").slice(0, 2)
    .forEach(actor => director.reportEnemyDefeated(actor.id));
  assert.equal(director.getSnapshot().state, "active",
    "the worm encounter must remain active while one of the three bosses survives");
  const finalWorm = spawned.filter(actor => actor.type === "giant-metallic-worm")[2];
  director.reportEnemyDefeated(finalWorm.id);
  assert.equal(director.getSnapshot().state, "active",
    "ordinary enemies in the same wave must also be cleared before victory");
  spawned.filter(actor => actor.type === "raider").forEach(actor => director.reportEnemyDefeated(actor.id));
  assert.equal(director.getSnapshot().state, "victory");
});

test("common encounter director waits for all active enemies before intermission", async () => {
  const directorApi = await load();
  const ids = [];
  const director = directorApi.create({
    waves: [
      { spawnInterval: 0, units: [{ enemyDefinitionId: "guard", count: 2, spawnPointId: "entry" }] },
      { spawnInterval: 0, units: [{ enemyDefinitionId: "boss", count: 1, spawnPointId: "entry" }] }
    ],
    spawnEnemy() { const id = "e" + (ids.length + 1); ids.push(id); return id; }
  });
  director.start();
  director.update(0.1);
  assert.equal(director.getSnapshot().state, "active");
  assert.equal(director.reportEnemyDefeated(ids[0]), true);
  assert.equal(director.getSnapshot().state, "active");
  assert.equal(director.reportEnemyDefeated(ids[1]), true);
  assert.equal(director.getSnapshot().state, "intermission");
  assert.equal(director.reportEnemyDefeated(ids[1]), false);
  director.dispose();
  assert.equal(director.getSnapshot().state, "disposed");
});

test("common encounter director rejects invalid waves and cannot change scaling after start", async () => {
  const directorApi = await load();
  assert.throws(() => directorApi.create({ waves: [], spawnEnemy() {} }), /at least one wave/);
  const director = directorApi.create({
    waves: [{ units: [{ enemyDefinitionId: "guard", count: 1, spawnPointId: "entry" }] }],
    spawnEnemy() { return "enemy-1"; }
  });
  assert.equal(director.setScaling({ enemyCountMultiplier: 3, reinforcementWaves: 2 }), true);
  director.start();
  assert.equal(director.setScaling({ enemyCountMultiplier: 4, reinforcementWaves: 3 }), false);
});
