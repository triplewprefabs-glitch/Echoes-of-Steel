import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function setup() {
  const context = { Object, Array, Number, String, JSON, TypeError, Error, Math };
  context.window = context;
  for (const path of ["../catalog/catalog.js", "../loadout/loadouts.js", "campaign/rewards.js", "campaign/actor-catalog.js"]) {
    const source = await readFile(new URL("../../src/" + path.replace(/^\.\.\//, ""), import.meta.url), "utf8");
    vm.runInNewContext(source, context, { filename: path });
  }
  return context;
}

const validLoadout = {
  bodyType: "biped", headId: "visor_tatico",
  rightArmId: "metralhadora_laser", leftArmId: "sabre_plasma", drillId: null
};

test("actor catalog resolves only mech bodies with real catalog parts and valid compatibility", async () => {
  const c = await setup();
  const catalog = c.MWCampaignActorCatalog.create({
    catalog: c.MWCatalog, loadouts: c.MWLoadouts,
    rewards: c.MWCampaignRewards.create({ catalog: c.MWCatalog }),
    resolveMechLoadout: id => ({ ...validLoadout, bodyType: id,
      leftArmId: id === "flyer" ? null : "sabre_plasma",
      drillId: id === "flyer" ? c.MWCatalog.drills[0].id : null })
  });
  assert.equal(catalog.resolveMech("biped").loadout.headId, "visor_tatico");
  assert.throws(() => catalog.resolveMech("unknown"), /Unknown campaign mech/);
  assert.throws(() => catalog.resolveMech("biped", { loadout: { ...validLoadout, headId: "missing" } }), /Unknown mech head/);
});

test("actor catalog rejects unknown enemies and resolves only explicitly registered definitions", async () => {
  const c = await setup();
  const actorCatalog = c.MWCampaignActorCatalog.create({
    catalog: c.MWCatalog, loadouts: c.MWLoadouts,
    rewards: c.MWCampaignRewards.create({ catalog: c.MWCatalog }),
    enemyDefinitions: [{ id: "enemy-test-grunt", modelId: "grunt-model" }]
  });
  assert.equal(actorCatalog.resolveEnemy("enemy-test-grunt").modelId, "grunt-model");
  assert.throws(() => actorCatalog.resolveEnemy("enemy-not-registered"), /Unknown campaign enemy/);
});

test("actor catalog recognizes the hidden random-part pickup and rejects unknown rewards", async () => {
  const c = await setup();
  const actorCatalog = c.MWCampaignActorCatalog.create({
    catalog: c.MWCatalog, loadouts: c.MWLoadouts,
    rewards: c.MWCampaignRewards.create({ catalog: c.MWCatalog })
  });
  assert.equal(actorCatalog.validateActor({ kind: "pickup", rewardId: "campaign-hidden-part" }).kind, "random-part");
  assert.throws(() => actorCatalog.validateActor({ kind: "pickup", rewardId: "fake-reward" }), /Unknown campaign reward/);
  assert.ok(actorCatalog.resolveReward("campaign-hidden-part", "stage-01").definitionId);
});

test("actor catalog creates real catalog-backed default loadouts for every chassis", async () => {
  const c = await setup();
  const actorCatalog = c.MWCampaignActorCatalog.create({
    catalog: c.MWCatalog, loadouts: c.MWLoadouts,
    rewards: c.MWCampaignRewards.create({ catalog: c.MWCatalog })
  });
  for (const bodyType of ["biped", "spider", "tank", "flyer"]) {
    const resolved = actorCatalog.resolveMech(bodyType);
    assert.equal(resolved.loadout.bodyType, bodyType);
    assert.ok(c.MWCatalog.heads.some(part => part.id === resolved.loadout.headId));
    assert.ok(c.MWCatalog.rightArms.some(part => part.id === resolved.loadout.rightArmId));
    if (bodyType === "flyer") {
      assert.equal(resolved.loadout.leftArmId, null);
      assert.ok(c.MWCatalog.drills.some(part => part.id === resolved.loadout.drillId));
    } else {
      assert.ok(c.MWCatalog.leftArms.some(part => part.id === resolved.loadout.leftArmId));
      assert.equal(resolved.loadout.drillId, null);
    }
  }
});
