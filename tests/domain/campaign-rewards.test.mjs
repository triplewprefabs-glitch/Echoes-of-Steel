import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function createRewards(random) {
  const context = { Object, Array, JSON, Number, Math, String, Error };
  context.window = context;
  const catalogSource = await readFile(new URL("../../src/catalog/catalog.js", import.meta.url), "utf8");
  vm.runInNewContext(catalogSource, context, { filename: "catalog.js" });
  const source = await readFile(new URL("../../src/campaign/rewards.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: "rewards.js" });
  return context.MWCampaignRewards.create({ catalog: context.MWCatalog, random });
}

test("campaign hidden reward generator produces one catalog-backed part with a supported rarity", async () => {
  const rewards = await createRewards(() => 0);
  const reward = rewards.roll("campaign-map-01");
  assert.equal(reward.mapId, "campaign-map-01");
  assert.ok(["body", "head", "rightArm", "leftArm", "drill"].includes(reward.slot));
  assert.ok(reward.definitionId);
  assert.equal(reward.rarity, "Comum");
  assert.deepEqual(JSON.parse(JSON.stringify(reward.attributes)), {});
  assert.equal(reward.paint, null);
});

test("campaign reward rarity table supports all five configured tiers and weighted outcomes", async () => {
  const common = await createRewards(() => 0);
  const legendary = await createRewards(() => 0.999999);
  assert.deepEqual(Array.from(common.rarities, item => item.id), ["Comum", "Incomum", "Rara", "Épica", "Lendária"]);
  assert.equal(common.roll("map-common").rarity, "Comum");
  assert.equal(legendary.roll("map-legendary").rarity, "Lendária");
});

test("campaign rewards are random across all part slots regardless of active mech compatibility", async () => {
  const leftArmRewards = await createRewards(() => 0.7);
  const leftArm = leftArmRewards.roll("flyer-map-left-arm", { bodyType: "flyer" });
  assert.equal(leftArm.slot, "leftArm");

  const drillRewards = await createRewards(() => 0.9);
  const drill = drillRewards.roll("biped-map-drill", { bodyType: "biped" });
  assert.equal(drill.slot, "drill");
});

test("campaign reward generator requires a stable map identifier", async () => {
  const rewards = await createRewards(() => 0);
  assert.throws(() => rewards.roll(""), /stable mapId/i);
});
