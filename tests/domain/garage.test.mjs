import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadScript(path, context) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: path });
}

async function createContext() {
  const context = { Object, JSON, TypeError, Error, Array, Math, Number };
  context.window = context;
  await loadScript("../../src/loadout/loadouts.js", context);
  await loadScript("../../src/catalog/catalog.js", context);
  await loadScript("../../src/loadout/garage.js", context);
  return context;
}

test("garage creates one random common initial mech and six empty mech slots", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const snapshot = garage.getSnapshot();
  assert.equal(snapshot.slots.length, 7);
  assert.equal(snapshot.slots[0].slotIndex, 0);
  assert.equal(snapshot.slots[0].locked, true);
  assert.equal(snapshot.slots[0].protectedFromBet, true);
  assert.deepEqual(Array.from(snapshot.slots.slice(1)), [null, null, null, null, null, null]);
  assert.equal(snapshot.inventory.parts.length, 4);
  assert.ok(snapshot.inventory.parts.every(part => part.rarity === "Comum"));
  assert.ok(snapshot.inventory.parts.every(part => part.protectedFromBet === true));
  assert.ok(snapshot.inventory.parts.every(part => part.protectedFromModification === true));
  assert.ok(snapshot.inventory.parts.every(part => context.MWLoadouts.canBetPart(part).valid === false));
  assert.equal(new Set(snapshot.inventory.parts.map(part => part.instanceId)).size, 4);
  assert.equal(garage.validate().valid, true);
});

test("random flyer starter receives a drill and never receives a left arm", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0.999999 });
  const snapshot = garage.getSnapshot();
  const loadout = garage.getInitialLoadout();
  assert.equal(loadout.bodyType, "flyer");
  assert.equal(loadout.leftArmId, null);
  assert.ok(loadout.drillId);
  assert.equal(snapshot.inventory.parts.length, 4);
  assert.ok(snapshot.inventory.parts.every(part => part.protectedFromBet === true));
  assert.equal(garage.validate().valid, true);
});

test("garage exposes only read snapshots and cannot mutate its stored inventory", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const first = garage.getSnapshot();
  first.inventory.parts.length = 0;
  first.slots[0].loadout.headId = "corrupted";
  const second = garage.getSnapshot();
  assert.equal(second.inventory.parts.length, 4);
  assert.notEqual(second.slots[0].loadout.headId, "corrupted");
});
