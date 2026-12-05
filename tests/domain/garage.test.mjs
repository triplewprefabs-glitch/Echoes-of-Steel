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

test("additional garage slots can be created and selected without unlocking the starter", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const loadout = garage.getInitialLoadout();
  const created = garage.createMech(1, loadout);
  assert.ok(created.slots[1]);
  assert.equal(created.slots[1].locked, false);
  assert.equal(created.slots[1].protectedFromBet, false);
  assert.equal(created.slots[1].partInstanceIds.length, 4);
  assert.equal(created.inventory.parts.length, 8);
  assert.ok(created.inventory.parts.slice(4).every(part => !part.protectedFromBet && !part.protectedFromModification));
  assert.equal(created.slots[0].locked, true);
  assert.equal(garage.selectSlot(1).activeSlot, 1);
  assert.throws(() => garage.createMech(0, loadout), /slots 2 through 7/);
  assert.throws(() => garage.selectSlot(2), /empty/);
  assert.throws(() => garage.createMech(1, loadout), /already occupied/);
});

test("initial mech cannot be edited or equipped, and its parts cannot be wagered", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const initial = garage.getSnapshot();
  const protectedPartId = initial.slots[0].partInstanceIds[1];
  const ordinaryPartId = initial.inventory.parts.find(part => !part.protectedFromBet);
  assert.equal(garage.canBet(protectedPartId).valid, false);
  assert.match(garage.canBet(protectedPartId).reason, /protected initial mech/i);
  assert.throws(() => garage.editMech(0, garage.getInitialLoadout()), /initial mech slot cannot be edited/);
  assert.throws(() => garage.equipPart(0, protectedPartId), /initial mech slot cannot be edited/);
  assert.throws(() => garage.equipPart(0, ordinaryPartId), /initial mech slot cannot be edited/);
});

test("mechs created in additional slots use independent, wager-eligible part instances", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  garage.createMech(1, garage.getInitialLoadout());
  const snapshot = garage.getSnapshot();
  const additionalParts = snapshot.inventory.parts.filter(part => !part.protectedFromBet);
  assert.equal(additionalParts.length, 4);
  assert.ok(additionalParts.every(part => garage.canBet(part.instanceId).valid));
  assert.equal(new Set(snapshot.slots[1].partInstanceIds).size, 4);
  assert.ok(snapshot.slots[1].partInstanceIds.every(id => !snapshot.slots[0].partInstanceIds.includes(id)));
});

test("garage rejects invalid loadouts and never edits a protected slot through editMech", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const invalidFlyer = {
    bodyType: "flyer",
    headId: "visor_tatico",
    rightArmId: "metralhadora_laser",
    leftArmId: "sabre_plasma",
    drillId: null
  };
  assert.throws(() => garage.createMech(1, invalidFlyer), /cannot equip a left arm|require a drill/i);
  garage.createMech(1, garage.getInitialLoadout());
  assert.throws(() => garage.editMech(1, invalidFlyer), /cannot equip a left arm|require a drill/i);
  assert.equal(garage.getSnapshot().slots[1].loadout.leftArmId, garage.getInitialLoadout().leftArmId);
});

test("a regular garage mech can be edited and can equip an owned unassigned part", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const loadout = garage.getInitialLoadout();
  garage.createMech(1, loadout);
  const firstSet = garage.getSnapshot().slots[1].partInstanceIds.slice();
  garage.editMech(1, loadout);
  const swappedHead = firstSet.map(id => garage.getSnapshot().inventory.parts.find(part => part.instanceId === id))
    .find(part => part && part.slot === "head");
  const equipped = garage.equipPart(1, swappedHead.instanceId);
  assert.equal(equipped.slots[1].loadout.headId, swappedHead.definitionId);
  assert.ok(equipped.slots[1].partInstanceIds.includes(swappedHead.instanceId));
  assert.equal(equipped.slots[0].locked, true);
  assert.equal(garage.canBet(swappedHead.instanceId).valid, true);
});

test("a part already installed in another mech cannot be duplicated into a second slot", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const loadout = garage.getInitialLoadout();
  garage.createMech(1, loadout);
  garage.createMech(2, loadout);
  const partId = garage.getSnapshot().slots[1].partInstanceIds[1];
  assert.throws(() => garage.equipPart(2, partId), /already installed in another mech/);
});

test("updating an active additional mech preserves unchanged part instances", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const initial = garage.getInitialLoadout();
  garage.createMech(1, initial);
  garage.selectSlot(1);
  const before = garage.getSnapshot().slots[1];
  const next = { ...initial, headId: context.MWCatalog.heads.find(item => item.id !== initial.headId).id };
  const updated = garage.updateMechLoadout(1, next);
  const after = updated.slots[1];
  assert.equal(after.loadout.headId, next.headId);
  for (const slot of ["body", "rightArm", "leftArm"]) {
    const oldPart = before.partInstanceIds.map(id => updated.inventory.parts.find(part => part.instanceId === id)).find(part => part.slot === slot);
    const newPart = after.partInstanceIds.map(id => updated.inventory.parts.find(part => part.instanceId === id)).find(part => part.slot === slot);
    assert.equal(newPart.instanceId, oldPart.instanceId);
  }
  const newHead = after.partInstanceIds.map(id => updated.inventory.parts.find(part => part.instanceId === id)).find(part => part.slot === "head");
  assert.equal(newHead.definitionId, next.headId);
  assert.equal(newHead.rarity, "Comum");
  assert.throws(() => garage.updateMechLoadout(0, next), /initial mech slot cannot be edited/);
});


test("loadout synchronization reuses a free owned part instead of minting a duplicate", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const loadout = garage.getInitialLoadout();
  garage.createMech(1, loadout);
  const alternateHead = context.MWCatalog.heads.find(item => item.id !== loadout.headId && item.stage === 1);
  garage.createMech(2, { ...loadout, headId: alternateHead.id });
  const firstHeadId = garage.getSnapshot().slots[1].partInstanceIds
    .map(id => garage.getSnapshot().inventory.parts.find(part => part.instanceId === id))
    .find(part => part.slot === "head").instanceId;
  garage.updateMechLoadout(1, { ...loadout, headId: alternateHead.id });
  const beforeCount = garage.getSnapshot().inventory.parts.length;
  const updated = garage.updateMechLoadout(2, { ...loadout, headId: loadout.headId });
  assert.equal(updated.slots[2].partInstanceIds.includes(firstHeadId), true);
  assert.equal(updated.inventory.parts.length, beforeCount);
});


test("garage restores a validated snapshot without changing part identities or protection", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  garage.createMech(1, garage.getInitialLoadout());
  garage.selectSlot(1);
  const before = garage.getSnapshot();
  const restored = context.MWGarage.create({ initialSnapshot: before });
  const after = restored.getSnapshot();
  assert.equal(JSON.stringify(after), JSON.stringify(before));
  assert.equal(after.activeSlot, 1);
  assert.equal(after.slots[0].locked, true);
  assert.ok(after.slots[0].partInstanceIds.every(id => {
    const part = after.inventory.parts.find(item => item.instanceId === id);
    return part.protectedFromBet && part.protectedFromModification;
  }));
  restored.createMech(2, restored.getInitialLoadout());
  const ids = restored.getSnapshot().inventory.parts.map(part => part.instanceId);
  assert.equal(new Set(ids).size, ids.length);
});

test("garage refuses a saved snapshot that weakens the initial mech lock", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const corrupted = garage.getSnapshot();
  corrupted.slots[0].locked = false;
  assert.throws(() => context.MWGarage.create({ initialSnapshot: corrupted }), /initial mech is not protected/i);
});


test("campaign reward collection creates a unique owned part and prevents collecting the same map twice", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const reward = {
    mapId: "campaign-map-01",
    slot: "head",
    definitionId: context.MWCatalog.heads[1].id,
    rarity: "Épica",
    attributes: { armor: 12 },
    paint: { canvas: "test-paint" }
  };
  const collected = garage.claimCampaignReward(reward);
  assert.equal(collected.part.rarity, "Épica");
  assert.equal(collected.part.definitionId, reward.definitionId);
  assert.equal(collected.part.protectedFromBet, false);
  assert.equal(collected.part.protectedFromModification, false);
  assert.deepEqual(JSON.parse(JSON.stringify(collected.part.attributes)), reward.attributes);
  assert.deepEqual(JSON.parse(JSON.stringify(collected.part.paint)), reward.paint);
  assert.ok(collected.snapshot.campaignRewards.claimedMapIds.includes(reward.mapId));
  assert.equal(garage.canBet(collected.part.instanceId).valid, true);
  assert.throws(() => garage.claimCampaignReward(reward), /already been collected/i);
});

test("campaign reward claims and rarity survive garage snapshot restoration", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  garage.claimCampaignReward({
    mapId: "campaign-map-02",
    slot: "rightArm",
    definitionId: context.MWCatalog.rightArms[0].id,
    rarity: "Lendária"
  });
  const snapshot = garage.getSnapshot();
  const restored = context.MWGarage.create({ initialSnapshot: snapshot });
  assert.deepEqual(Array.from(restored.getSnapshot().campaignRewards.claimedMapIds), ["campaign-map-02"]);
  assert.equal(restored.getSnapshot().inventory.parts.at(-1).rarity, "Lendária");
  assert.throws(() => restored.claimCampaignReward({
    mapId: "campaign-map-02",
    slot: "head",
    definitionId: context.MWCatalog.heads[0].id,
    rarity: "Comum"
  }), /already been collected/i);
});

test("campaign reward claims reject invalid rarity, slot, and unknown catalog definitions", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  assert.throws(() => garage.claimCampaignReward({
    mapId: "bad-rarity", slot: "head", definitionId: context.MWCatalog.heads[0].id, rarity: "Mythic"
  }), /invalid campaign reward rarity/i);
  assert.throws(() => garage.claimCampaignReward({
    mapId: "bad-slot", slot: "pilot", definitionId: "pilot", rarity: "Comum"
  }), /invalid campaign reward slot/i);
  assert.throws(() => garage.claimCampaignReward({
    mapId: "bad-part", slot: "head", definitionId: "unknown-head", rarity: "Comum"
  }), /unknown catalog part/i);
});


test("garage rejects duplicate or malformed persisted campaign map claims", async () => {
  const context = await createContext();
  const garage = context.MWGarage.create({ random: () => 0 });
  const duplicateClaims = garage.getSnapshot();
  duplicateClaims.campaignRewards.claimedMapIds = ["map-a", "map-a"];
  assert.throws(() => context.MWGarage.create({ initialSnapshot: duplicateClaims }), /invalid saved campaign reward claims/i);
  const malformedClaims = garage.getSnapshot();
  malformedClaims.campaignRewards.claimedMapIds = [42];
  assert.throws(() => context.MWGarage.create({ initialSnapshot: malformedClaims }), /invalid saved campaign reward claims/i);
});
