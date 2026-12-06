import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
async function load() {
  const context = { Object, Array, JSON, Error, TypeError, Number, String, Set };
  context.window = context;
  for (const file of ["mech-state.js", "actor-factory.js", "visual-adapter.js"]) {
    vm.runInNewContext(await readFile(new URL("../../src/campaign/" + file, import.meta.url), "utf8"), context);
  }
  return context;
}
test("visual adapter delegates abandoned mech construction to the game's existing 3D bridge", async () => {
  const ctx = await load(), calls = [];
  ctx.MWCampaignVisuals = { createNeutralMech(descriptor, context) {
    calls.push({ descriptor, context });
    return { root: {}, dispose() {} };
  } };
  const adapter = ctx.MWCampaignVisualAdapter.create({
    resolveMechLoadout() { return { bodyType: "spider", headId: "visor_tatico", rightArmId: "metralhadora_laser", leftArmId: "sabre_plasma" }; },
    transferControl() {}
  });
  const actor = adapter.create({ id: "wreck-a", kind: "neutral-mech", mechDefinitionId: "spider", pilotable: true,
    loadout: { bodyType: "spider", headId: "visor_tatico", rightArmId: "metralhadora_laser", leftArmId: "sabre_plasma" } },
    { stageId: "stage-01", parent: {} });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].descriptor.id, "wreck-a");
  assert.equal(actor.instance.root != null, true);
  adapter.dispose();
});
test("enemy adapter is only required when an enemy actor is actually requested", async () => {
  const ctx = await load();
  ctx.MWCampaignVisuals = { createNeutralMech() { return { dispose() {} }; } };
  const adapter = ctx.MWCampaignVisualAdapter.create({});
  assert.throws(() => adapter.create({ id: "foe", kind: "enemy", enemyDefinitionId: "grunt" }, { stageId: "s1" }), /enemy visual bridge is not ready/);
});

test("visual adapter delegates enemies to the registered game visual bridge by visualId", async () => {
  const ctx = await load(), calls = [];
  const definition = { id: "scout", name: "Scout", visualId: "scout-model",
    stats: { maxHp: 80, moveSpeed: 2 }, weapons: {}, behavior: null };
  ctx.MWCampaignEnemyRegistry = { resolve(id) {
    assert.equal(id, "scout");
    return definition;
  } };
  const visualCallbacks = { onStateChange() {}, onAttack() {}, updateAnimation() {} };
  ctx.MWCampaignVisuals = { createEnemy(descriptor, context, resolved) {
    calls.push({ descriptor, context, resolved });
    return { root: {}, hp: resolved.stats.maxHp, campaignBehaviorCallbacks: visualCallbacks };
  } };
  const adapter = ctx.MWCampaignVisualAdapter.create({
    enemyCatalog: ctx.MWCampaignEnemyRegistry
  });
  const actor = adapter.create({
    id: "scout-a", kind: "enemy", enemyDefinitionId: "scout",
    position: { x: 4, y: 2, z: 0 }
  }, { stageId: "stage-02", parent: {} });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].resolved.visualId, "scout-model");
  assert.equal(calls[0].context.stageId, "stage-02");
  assert.equal(actor.instance.campaignEnemyDefinition.visualId, "scout-model");
  assert.equal(actor.instance.campaignBehaviorConfig, null);
  assert.equal(actor.instance.campaignBehaviorCallbacks, visualCallbacks);
  adapter.dispose();
});
