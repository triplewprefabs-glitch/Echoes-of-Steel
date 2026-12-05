import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadScript(path, context) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: path });
}

const context = { Object, JSON, TypeError, Error, Array };
context.window = context;
await loadScript("../../src/loadout/loadouts.js", context);
await loadScript("../../src/catalog/catalog.js", context);
await loadScript("../../src/loadout/hangar-adapter.js", context);

test("hangar adapter seeds independent common parts from the current loadout", () => {
  const adapter = context.MWHangarAdapter.create();
  const snapshot = adapter.snapshot();
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.loadout)), {
    bodyType: "biped",
    headId: "visor_tatico",
    rightArmId: "metralhadora_laser",
    leftArmId: "sabre_plasma",
    drillId: null
  });
  assert.equal(snapshot.inventory.parts.length, 4);
  assert.ok(snapshot.inventory.parts.every(part => part.rarity === "Comum"));
  assert.equal(new Set(snapshot.inventory.parts.map(part => part.instanceId)).size, 4);
});

test("hangar adapter equips catalog parts while preserving prior instances", () => {
  const adapter = context.MWHangarAdapter.create();
  const before = adapter.snapshot();
  const after = adapter.equip("head", "cupula_blindada");
  assert.equal(after.loadout.headId, "cupula_blindada");
  assert.equal(after.inventory.parts.length, before.inventory.parts.length + 1);
  assert.ok(after.inventory.parts.some(part => part.definitionId === "visor_tatico"));
  assert.ok(after.inventory.parts.some(part => part.definitionId === "cupula_blindada"));
});

test("changing to flyer swaps left arm for a drill and back atomically", () => {
  const adapter = context.MWHangarAdapter.create();
  const flyer = adapter.changeBody("flyer");
  assert.equal(flyer.loadout.bodyType, "flyer");
  assert.equal(flyer.loadout.leftArmId, null);
  assert.equal(flyer.loadout.drillId, "helicoidal");
  assert.equal(context.MWLoadouts.validateLoadout(flyer.loadout).valid, true);

  const biped = adapter.changeBody("biped");
  assert.equal(biped.loadout.bodyType, "biped");
  assert.ok(biped.loadout.leftArmId);
  assert.equal(biped.loadout.drillId, null);
  assert.equal(context.MWLoadouts.validateLoadout(biped.loadout).valid, true);
});
