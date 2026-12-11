import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, Number, Math, TypeError };
  context.window = context;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/wave-defense.js", import.meta.url), "utf8"), context);
  return context.MWCampaignWaveDefense;
}

test("wave defense spawns configured waves and reports victory after every enemy is defeated", async () => {
  const api = await load();
  const spawned = [], events = [];
  let nextId = 0;
  const defense = api.create({
    baseHealth: 100,
    waves: [{ count: 2, spawnInterval: 0.5 }, { count: 1, spawnInterval: 0 }],
    spawnEnemy(type, meta) { const id = "enemy-" + (++nextId); spawned.push({ id, type, meta }); return id; },
    callbacks: {
      onWaveStart: value => events.push("start-" + value.wave),
      onWaveComplete: value => events.push("complete-" + value.wave),
      onVictory: () => events.push("victory")
    }
  });
  assert.equal(defense.start(), true);
  defense.update(0.01);
  assert.equal(spawned.length, 1);
  defense.update(0.5);
  assert.equal(spawned.length, 2);
  assert.equal(defense.reportEnemyDefeated("enemy-1"), true);
  assert.equal(defense.reportEnemyDefeated("enemy-2"), true);
  assert.equal(defense.getSnapshot().state, "intermission");
  defense.update(0.01);
  assert.equal(spawned.length, 3);
  defense.reportEnemyDefeated("enemy-3");
  assert.equal(defense.getSnapshot().state, "victory");
  assert.deepEqual(events, ["start-1", "complete-1", "start-2", "complete-2", "victory"]);
});

test("base damage removes breaching enemies and defeat occurs when core health reaches zero", async () => {
  const api = await load();
  const damageEvents = [];
  const defense = api.create({
    baseHealth: 30, waves: [{ count: 2, spawnInterval: 0 }],
    spawnEnemy(type, meta) { return "breach-" + meta.index; },
    callbacks: { onBaseDamaged: event => damageEvents.push(event.applied) }
  });
  defense.start();
  defense.update(0.01);
  assert.deepEqual(damageEvents, []);
  assert.equal(defense.enemyReachedBase("breach-1", 12).health, 18);
  const result = defense.enemyReachedBase("breach-2", 25);
  assert.equal(result.health, 0);
  assert.equal(defense.getSnapshot().state, "defeat");
  assert.deepEqual(damageEvents, [12, 18]);
});

test("wave defense rejects invalid setup and ignores duplicate enemy resolutions", async () => {
  const api = await load();
  assert.throws(() => api.create({ waves: [{ count: 1 }], spawnEnemy() {} }), /baseHealth/);
  const defense = api.create({ baseHealth: 10, waves: [{ count: 1 }], spawnEnemy() { return "one"; } });
  defense.start();
  defense.update(0.01);
  assert.equal(defense.reportEnemyDefeated("one"), true);
  assert.equal(defense.reportEnemyDefeated("one"), false);
  defense.dispose();
  assert.equal(defense.getSnapshot().state, "disposed");
});


test("wave defense spawns the three allied-ship attacker classes from mixed compositions", async () => {
  const api = await load();
  const spawned = [];
  const defense = api.create({
    baseHealth: 120,
    waves: [{
      units: [
        { type: "flying-biped-mech", count: 2, spawnLane: "upper", targetSector: "bridge", spawnAltitude: 3.5 },
        { type: "aerial-mech", count: 1, spawnLane: "right", targetSector: "hangar", spawnAltitude: 5 },
        { type: "sphere-drone", count: 3, spawnLane: "left", targetSector: "core", spawnAltitude: 2 }
      ],
      spawnInterval: 0
    }],
    spawnEnemy(type, meta) {
      const id = "attacker-" + (spawned.length + 1);
      spawned.push({ id, type, meta });
      return id;
    }
  });
  assert.deepEqual(Object.keys(defense.getEnemyTypes()), [
    "flying-biped-mech", "aerial-mech", "sphere-drone"
  ]);
  defense.start();
  defense.update(0.01);
  assert.deepEqual(spawned.map(item => item.type), [
    "flying-biped-mech", "flying-biped-mech", "aerial-mech",
    "sphere-drone", "sphere-drone", "sphere-drone"
  ]);
  assert.deepEqual(spawned.map(item => item.meta.enemyClass), [
    "flying-biped", "flying-biped", "aerial", "drone", "drone", "drone"
  ]);
  assert.deepEqual(spawned.map(item => item.meta.spawnLane), [
    "upper", "upper", "right", "left", "left", "left"
  ]);
  assert.deepEqual(spawned.map(item => item.meta.targetSector), [
    "bridge", "bridge", "hangar", "core", "core", "core"
  ]);
  assert.deepEqual(spawned.map(item => item.meta.spawnAltitude), [3.5, 3.5, 5, 2, 2, 2]);
  assert.ok(spawned.every(item => item.meta.movementMode === "flying"));
  assert.deepEqual(spawned.map(item => item.meta.behaviorProfile.tactic), [
    "intercept", "intercept", "standoff-strafe", "swarm-dive", "swarm-dive", "swarm-dive"
  ]);
  assert.deepEqual(spawned.map(item => item.meta.behaviorProfile.attackStyle), [
    "close-burst", "close-burst", "ranged-volley", "rapid-contact", "rapid-contact", "rapid-contact"
  ]);
  const profiles = defense.getEnemyProfiles();
  assert.ok(profiles["flying-biped-mech"].preferredRange < profiles["aerial-mech"].preferredRange);
  assert.ok(profiles["sphere-drone"].chaseSpeed > profiles["aerial-mech"].chaseSpeed);
  assert.ok(profiles["aerial-mech"].minAltitude > profiles["sphere-drone"].minAltitude);
  assert.equal(defense.getSnapshot().remainingSpawns, 0);
  spawned.forEach(item => defense.reportEnemyDefeated(item.id));
  assert.equal(defense.getSnapshot().state, "victory");
});


test("wave defense restores an authoritative snapshot without spawning client enemies", async () => {
  const api = await load();
  const hostSpawns = [];
  const config = { baseHealth: 90, waves: [{ count: 3, spawnInterval: 0.2 }], spawnEnemy(type, meta) {
    const id = "host-" + (hostSpawns.length + 1); hostSpawns.push(id); return id;
  } };
  const host = api.create(config);
  host.start();
  host.update(0.01);
  const snapshot = host.getSnapshot();
  const clientSpawns = [];
  const client = api.create({
    baseHealth: 90, waves: [{ count: 3, spawnInterval: 0.2 }],
    spawnEnemy() { clientSpawns.push("unexpected"); return "unexpected"; }
  });
  assert.equal(client.restore(snapshot), true);
  assert.equal(client.getSnapshot().state, "active");
  assert.equal(client.getSnapshot().alive, 1);
  assert.equal(client.getSnapshot().remainingSpawns, 2);
  assert.equal(client.restore({ ...snapshot, baseHealth: 999 }), false);
  assert.equal(clientSpawns.length, 0);
  host.dispose();
  client.dispose();
});


test("destroying the configured core sector forces authoritative defense defeat", async () => {
  const api = await load();
  const events = [];
  const defense = api.create({
    baseHealth: 100, waves: [{ count: 1 }],
    spawnEnemy() { return "core-attacker"; },
    callbacks: { onDefeat: event => events.push(event.reason || "base-defeat") }
  });
  assert.equal(defense.start(), true);
  assert.equal(defense.destroyCore("core-sector-destroyed"), true);
  assert.equal(defense.getSnapshot().baseHealth, 0);
  assert.equal(defense.getSnapshot().state, "defeat");
  assert.deepEqual(events, ["core-sector-destroyed"]);
  assert.equal(defense.destroyCore("duplicate"), false);
});

test("core destruction during a base breach emits only one defeat callback", async () => {
  const api = await load();
  const events = [];
  let defense;
  defense = api.create({
    baseHealth: 100, waves: [{ count: 1 }],
    spawnEnemy() { return "breacher"; },
    callbacks: {
      onBaseDamaged() { defense.destroyCore("core-sector-destroyed"); },
      onDefeat(event) { events.push(event.reason || "base-defeat"); }
    }
  });
  defense.start();
  defense.update(0.01);
  defense.enemyReachedBase("breacher", 10);
  assert.deepEqual(events, ["core-sector-destroyed"]);
  assert.equal(defense.getSnapshot().state, "defeat");
});
