import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Number, TypeError };
  context.window = context;
  const source = await readFile(new URL("../../src/campaign/destruction.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context);
  return context.MWCampaignDestruction;
}

test("solid destructible structure blocks passage until destroyed", async () => {
  const Destruction = await load();
  const mesh = { checkCollisions: true, isVisible: true };
  const events = [];
  const structure = Destruction.create({
    id: "blast-door", maxHealth: 100, mesh,
    onDestroyed: event => events.push(event.id)
  });
  assert.equal(mesh.checkCollisions, true);
  assert.deepEqual(Object.assign({}, structure.applyDamage(40)), { applied: 40, health: 60, destroyed: false });
  assert.equal(mesh.checkCollisions, true);
  assert.deepEqual(Object.assign({}, structure.applyDamage(60, "player")), { applied: 60, health: 0, destroyed: true });
  assert.equal(mesh.checkCollisions, false);
  assert.equal(mesh.isVisible, false);
  assert.deepEqual(events, ["blast-door"]);
  assert.deepEqual(Object.assign({}, structure.applyDamage(10)), { applied: 0, health: 0, destroyed: true });
});

test("destructible rejects invalid health and damage", async () => {
  const Destruction = await load();
  assert.throws(() => Destruction.create({ mesh: {}, maxHealth: 0 }), /maxHealth/);
  const structure = Destruction.create({ mesh: {}, maxHealth: 10 });
  assert.throws(() => structure.applyDamage(0), /damage/);
});

test("intact destructible can be repaired without exceeding maximum health", async () => {
  const Destruction = await load();
  const structure = Destruction.create({ mesh: {}, maxHealth: 10 });
  structure.applyDamage(7);
  assert.deepEqual(Object.assign({}, structure.repair(10)), { applied: 7, health: 10, destroyed: false });
});
