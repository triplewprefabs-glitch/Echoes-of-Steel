import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../../src/loadout/loadouts.js", import.meta.url), "utf8");
const context = { Object, JSON, TypeError, Error };
vm.runInNewContext(source, context, { filename: "loadouts.js" });
const MW = context.MWLoadouts;

const validBiped = { bodyType: "biped", headId: "visor_tatico", rightArmId: "metralhadora_laser", leftArmId: "sabre_plasma", drillId: null };
const validFlyer = { bodyType: "flyer", headId: "visor_tatico", rightArmId: "metralhadora_laser", leftArmId: null, drillId: "helicoidal" };
const part = (instanceId, slot, definitionId, extra = {}) => ({ instanceId, slot, definitionId, rarity: "Comum", ...extra });

test("accepts valid biped and flyer loadouts", () => {
  assert.equal(MW.validateLoadout(validBiped).valid, true);
  assert.equal(MW.validateLoadout(validFlyer).valid, true);
});

test("rejects left arm on flyer and drill on ground mechs", () => {
  assert.match(MW.validateLoadout({ ...validFlyer, leftArmId: "sabre_plasma" }).errors.join(" "), /cannot equip a left arm/);
  assert.match(MW.validateLoadout({ ...validBiped, drillId: "helicoidal" }).errors.join(" "), /exclusive to flyer/);
});

test("requires a drill for flyer and a left arm for other mechs", () => {
  assert.match(MW.validateLoadout({ ...validFlyer, drillId: null }).errors.join(" "), /require a drill/);
  assert.match(MW.validateLoadout({ ...validBiped, leftArmId: null }).errors.join(" "), /left arm is required/);
});

test("preserves part identity, rarity, attributes, model and paint", () => {
  const original = part("piece-001", "head", "visor_tatico", { model: { url: "visor.glb" }, attributes: { armor: 12 }, paint: { canvas: "data:image/png;base64,abc" } });
  const created = MW.createPartInstance(original);
  assert.equal(created.instanceId, "piece-001");
  assert.equal(created.rarity, "Comum");
  assert.deepEqual(JSON.parse(JSON.stringify(created.model)), { url: "visor.glb" });
  assert.deepEqual(JSON.parse(JSON.stringify(created.attributes)), { armor: 12 });
  assert.deepEqual(JSON.parse(JSON.stringify(created.paint)), { canvas: "data:image/png;base64,abc" });
  assert.notEqual(created.model, original.model);
});

test("initial mech parts cannot be wagered or removed from a locked slot", () => {
  const protectedPart = MW.createPartInstance(part("starter-head", "head", "visor_tatico", {
    protectedFromBet: true,
    protectedFromModification: true
  }));
  const regularPart = MW.createPartInstance(part("earned-head", "head", "cupula_blindada"));
  assert.equal(MW.canBetPart(protectedPart).valid, false);
  assert.match(MW.canBetPart(protectedPart).reason, /protected initial mech/);
  assert.equal(MW.canBetPart(regularPart).valid, true);
  const inventory = MW.createInventory([protectedPart, regularPart]);
  const removal = MW.removePart(inventory, "starter-head");
  assert.equal(removal.removed, false);
  assert.equal(removal.inventory.parts.length, 2);
  assert.equal(MW.removePart(inventory, "earned-head").removed, true);
});

test("inventory prevents duplicate IDs and removes only the requested instance", () => {
  const inventory = MW.createInventory([part("a", "head", "visor_tatico"), part("b", "head", "cupula_blindada")]);
  assert.throws(() => MW.addPart(inventory, part("a", "head", "visor_tatico")), /Duplicate part instanceId/);
  const result = MW.removePart(inventory, "a");
  assert.equal(result.removed, true);
  assert.deepEqual(Array.from(result.inventory.parts, item => item.instanceId), ["b"]);
});

test("enforces slot compatibility", () => {
  assert.equal(MW.canEquipPart(validFlyer, part("left", "leftArm", "sabre_plasma")).valid, false);
  assert.equal(MW.canEquipPart(validBiped, part("drill", "drill", "helicoidal")).valid, false);
  assert.equal(MW.canEquipPart(validFlyer, part("drill", "drill", "helicoidal")).valid, true);
});

test("creates exactly seven mech slots with the validated initial mech", () => {
  const slots = MW.createMechSlots(validBiped);
  assert.equal(slots.length, 7);
  assert.deepEqual(Array.from(slots.slice(1)), [null, null, null, null, null, null]);
  assert.throws(() => MW.createMechSlots({ ...validFlyer, drillId: null }), /Invalid initial mech/);
});

test("changes chassis and dependent equipment atomically", () => {
  const flyer = MW.equipParts(validBiped, [part("body-flyer", "body", "flyer"), part("drill-new", "drill", "helicoidal")]);
  assert.deepEqual(JSON.parse(JSON.stringify(flyer)), { bodyType: "flyer", headId: "visor_tatico", rightArmId: "metralhadora_laser", leftArmId: null, drillId: "helicoidal" });
  const biped = MW.equipParts(flyer, [part("body-biped", "body", "biped"), part("left-new", "leftArm", "sabre_plasma")]);
  assert.equal(MW.validateLoadout(biped).valid, true);
  assert.equal(biped.drillId, null);
  assert.equal(biped.leftArmId, "sabre_plasma");
});

test("exports the complete domain API", () => {
  for (const method of ["createPartInstance", "createInventory", "addPart", "removePart", "canBetPart", "validateLoadout", "canEquipPart", "equipPart", "equipParts", "createMechSlots"]) {
    assert.equal(typeof MW[method], "function", method + " must be exported");
  }
});
