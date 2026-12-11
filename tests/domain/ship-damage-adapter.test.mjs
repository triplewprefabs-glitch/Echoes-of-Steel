import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, Error, TypeError, Number };
  context.window = context;
  vm.runInNewContext(
    await readFile(new URL("../../src/campaign/ship-damage-adapter.js", import.meta.url), "utf8"),
    context
  );
  return context.MWCampaignShipDamageAdapter;
}

test("ship damage adapter maps health thresholds to progressive visual states", async () => {
  const adapter = await load();
  const changes = [];
  const applied = [];
  const damage = adapter.create({
    maxHealth: 100,
    onStageChange: stage => changes.push(stage.id),
    applyVisualStage: stage => applied.push(stage.id)
  });
  assert.equal(damage.getSnapshot().id, "intact");
  for (const [health, expected] of [
    [75, "damaged"], [50, "critical"], [25, "severe"], [0, "destroyed"]
  ]) {
    assert.equal(damage.update({ health, maxHealth: 100 }).id, expected);
  }
  assert.deepEqual(changes, ["damaged", "critical", "severe", "destroyed"]);
  assert.deepEqual(applied, changes);
  assert.deepEqual(JSON.parse(JSON.stringify(damage.getSnapshot().effects)), ["wreckage", "fire", "smoke"]);
  damage.dispose();
  assert.equal(damage.update({ health: 100 }).id, "destroyed");
});

test("ship damage adapter clamps health and avoids repeating unchanged visual stages", async () => {
  const adapter = await load();
  const changes = [];
  const damage = adapter.create({ maxHealth: 80, onStageChange: stage => changes.push(stage.id) });
  damage.update({ health: 100, maxHealth: 80 });
  assert.equal(damage.getSnapshot().health, 80);
  assert.equal(damage.getSnapshot().id, "intact");
  damage.update({ health: 60, maxHealth: 80 });
  damage.update({ health: 55, maxHealth: 80 });
  assert.deepEqual(changes, ["damaged"]);
  damage.update({ health: -10, maxHealth: 80 });
  assert.equal(damage.getSnapshot().health, 0);
  assert.equal(damage.getSnapshot().ratio, 0);
  assert.equal(damage.getSnapshot().id, "destroyed");
});

test("ship damage adapter rejects invalid maximum health and damage events", async () => {
  const adapter = await load();
  assert.throws(() => adapter.create({ maxHealth: 0 }), /positive maxHealth/);
  const damage = adapter.create({ maxHealth: 10 });
  assert.throws(() => damage.update({ health: NaN }), /finite health/);
});

test("ship damage visual adapter attaches marks, smoke, fire and wreckage to configured hull meshes", async () => {
  const context = { Object, Array, Error, TypeError, Number, Math, Date };
  context.window = context;
  vm.runInNewContext(
    await readFile(new URL("../../src/campaign/ship-damage-adapter.js", import.meta.url), "utf8"),
    context
  );
  const created = [];
  function color(r, g, b) {
    return { r, g, b, scale(factor) { return color(this.r * factor, this.g * factor, this.b * factor); } };
  }
  function material(name) {
    return {
      name, diffuseColor: color(0.8, 0.8, 0.8), emissiveColor: color(0.1, 0.1, 0.1),
      clone(nextName) { return material(nextName); },
      dispose() { this.disposed = true; }
    };
  }
  function mesh(name) {
    return {
      name, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
      scaling: { x: 1, y: 1, z: 1 }, metadata: { sceneObjectId: "ship-core" },
      material: material(name + "-material"),
      getBoundingInfo() { return { boundingBox: { extendSize: { x: 4, y: 2, z: 1 } } }; },
      dispose() { this.disposed = true; }
    };
  }
  const B = {
    MeshBuilder: {
      CreateBox(name) { const item = mesh(name); created.push(item); return item; },
      CreateSphere(name) { const item = mesh(name); created.push(item); return item; },
      CreateCylinder(name) { const item = mesh(name); created.push(item); return item; }
    },
    StandardMaterial: function (name) { return material(name); },
    Color3: function (r, g, b) { return color(r, g, b); }
  };
  const hull = mesh("allied-ship-core");
  const originalMaterial = hull.material;
  const visuals = context.MWCampaignShipDamageAdapter.createVisuals({ BABYLON: B, scene: {}, meshes: [hull] });
  visuals.applyStage({ id: "damaged", effects: ["impact-marks", "darkened-hull"] });
  assert.equal(created.length, 4);
  assert.notEqual(hull.material, originalMaterial);
  visuals.applyStage({ id: "critical", effects: ["impact-marks", "darkened-hull", "smoke"] });
  assert.equal(created.length, 7);
  visuals.applyStage({ id: "severe", effects: ["impact-marks", "darkened-hull", "smoke", "fire"] });
  assert.equal(created.length, 9);
  visuals.applyStage({ id: "destroyed", effects: ["wreckage", "fire", "smoke"] });
  visuals.update(0.01);
  assert.equal(created.length, 14);
  const fragments = created.filter(item => item.metadata && item.metadata.campaignShipDetachedWreckage === true);
  assert.equal(fragments.length, 4);
  assert.ok(fragments.every(item => item.parent === null));
  const fragmentY = fragments[0].position.y;
  visuals.update(0.1);
  assert.notEqual(fragments[0].position.y, fragmentY);
  const burst = created.find(item => item.metadata && item.metadata.campaignShipDestructionBurst === true);
  assert.ok(burst);
  assert.ok(burst.scaling.x > 0.35);
  visuals.dispose();
  assert.equal(hull.material, originalMaterial);
  assert.ok(created.every(item => item.disposed));
});


test("ship damage adapter restores validated health and visual damage stage", async () => {
  const adapter = await load();
  const applied = [];
  const damage = adapter.create({
    maxHealth: 100,
    applyVisualStage: stage => applied.push(stage.id)
  });
  assert.equal(damage.restore({
    id: "critical", ratio: 0.5, health: 50, maxHealth: 100,
    effects: ["impact-marks", "darkened-hull", "smoke"]
  }), true);
  assert.equal(damage.getSnapshot().health, 50);
  assert.equal(damage.getSnapshot().id, "critical");
  assert.deepEqual(applied, ["critical"]);
  assert.equal(damage.restore({
    id: "intact", ratio: 0.2, health: 20, maxHealth: 100, effects: []
  }), false);
  assert.equal(damage.getSnapshot().health, 50);
});


test("ship damage adapter tracks independent sector health and rejects invalid restores", async () => {
  const adapter = await load();
  const sectorStages = [];
  const damage = adapter.create({
    maxHealth: 100,
    sectors: [
      { id: "bridge", maxHealth: 60 },
      { id: "hangar", maxHealth: 40, health: 30 }
    ],
    onSectorStageChange: sector => sectorStages.push([sector.id, sector.stage])
  });
  assert.equal(damage.getSnapshot().sectors[0].health, 60);
  assert.equal(damage.getSnapshot().sectors[1].ratio, 0.75);
  const damaged = damage.damageSector("bridge", 35);
  assert.equal(damaged.health, 25);
  assert.equal(damaged.stage, "critical");
  assert.equal(damage.getSnapshot().health, 100);
  assert.deepEqual(sectorStages, [["bridge", "critical"]]);
  const snapshot = damage.getSnapshot();
  assert.equal(damage.restore(snapshot), true);
  const invalid = JSON.parse(JSON.stringify(snapshot));
  invalid.sectors[0].health = 100;
  assert.equal(damage.restore(invalid), false);
  assert.equal(damage.getSnapshot().sectors[0].health, 25);
});


test("destroyed sectors activate configured gameplay consequences and restore them", async () => {
  const adapter = await load();
  const changes = [];
  const damage = adapter.create({
    maxHealth: 100,
    sectors: [{ id: "engine", maxHealth: 20, consequences: ["reduce-mobility", "disable-support"] }],
    onSectorConsequenceChange: event => changes.push([event.effect, event.active, event.restored === true])
  });
  damage.damageSector("engine", 20);
  assert.deepEqual(changes, [
    ["reduce-mobility", true, false],
    ["disable-support", true, false]
  ]);
  const snapshot = damage.getSnapshot();
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.sectors[0].consequences)), ["reduce-mobility", "disable-support"]);
  const restored = [];
  const replica = adapter.create({
    maxHealth: 100,
    sectors: [{ id: "engine", maxHealth: 20, consequences: ["reduce-mobility", "disable-support"] }],
    onSectorConsequenceChange: event => restored.push([event.effect, event.active, event.restored === true])
  });
  assert.equal(replica.restore(snapshot), true);
  assert.deepEqual(restored, [
    ["reduce-mobility", true, true],
    ["disable-support", true, true]
  ]);
  assert.throws(() => adapter.create({
    maxHealth: 100, sectors: [{ id: "bad", consequences: ["invented-effect"] }]
  }), /unsupported or duplicate effect/);
});


test("sector repair restores health, reverses destroyed consequences and clamps at maximum", async () => {
  const adapter = await load();
  const stageChanges = [];
  const consequences = [];
  const repaired = [];
  const damage = adapter.create({
    maxHealth: 100,
    sectors: [{ id: "engine", maxHealth: 40, consequences: ["reduce-mobility", "disable-support"] }],
    onSectorStageChange: (sector, event) => stageChanges.push([sector.stage, !!(event && event.repaired === true)]),
    onSectorConsequenceChange: event => consequences.push([event.effect, event.active, event.repaired === true]),
    onSectorRepaired: event => repaired.push(event.applied)
  });

  damage.damageSector("engine", 40);
  assert.equal(damage.getSnapshot().sectors[0].stage, "destroyed");
  const partiallyRepaired = damage.repairSector("engine", 15);
  assert.equal(partiallyRepaired.health, 15);
  assert.equal(partiallyRepaired.stage, "critical");
  assert.deepEqual(consequences.slice(-2), [
    ["reduce-mobility", false, true],
    ["disable-support", false, true]
  ]);
  assert.deepEqual(stageChanges, [["destroyed", false], ["critical", true]]);

  const fullyRepaired = damage.repairSector("engine", 100);
  assert.equal(fullyRepaired.health, 40);
  assert.equal(fullyRepaired.ratio, 1);
  assert.equal(fullyRepaired.stage, "intact");
  assert.deepEqual(repaired, [15, 25]);
  assert.equal(damage.repairSector("missing", 10), null);
  assert.throws(() => damage.repairSector("engine", 0), /positive finite number/);
  assert.throws(() => damage.repairSector("engine", Infinity), /positive finite number/);
  assert.equal(damage.getSnapshot().sectors[0].health, 40);
});

test("repairing one of multiple destroyed sectors emits only that sector's reversal", async () => {
  const adapter = await load();
  const changes = [];
  const damage = adapter.create({
    maxHealth: 100,
    sectors: [
      { id: "left-engine", maxHealth: 10, consequences: ["reduce-mobility"] },
      { id: "right-engine", maxHealth: 10, consequences: ["reduce-mobility"] }
    ],
    onSectorConsequenceChange: event => changes.push([event.sectorId, event.effect, event.active])
  });
  damage.damageSector("left-engine", 10);
  damage.damageSector("right-engine", 10);
  damage.repairSector("left-engine", 10);
  assert.deepEqual(changes, [
    ["left-engine", "reduce-mobility", true],
    ["right-engine", "reduce-mobility", true],
    ["left-engine", "reduce-mobility", false]
  ]);
  assert.equal(damage.getSnapshot().sectors[1].stage, "destroyed");
});
