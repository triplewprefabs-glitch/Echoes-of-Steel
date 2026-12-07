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
