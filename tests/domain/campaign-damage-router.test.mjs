import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadRouter() {
  const context = { Object, Array, Map, TypeError };
  context.window = context;
  const source = await readFile(new URL("../../src/campaign/damage-router.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context);
  return context.MWCampaignDamageRouter;
}

function setup() {
  const mesh = {
    metadata: {
      campaignStageId: "stage-a",
      sceneObjectId: "blast-door",
      destructible: true
    }
  };
  let health = 100;
  const target = {
    id: "blast-door",
    applyDamage(amount) {
      const applied = Math.min(amount, health);
      health -= applied;
      return { applied, health, destroyed: health === 0 };
    }
  };
  return {
    mesh,
    target,
    builtStage: { stageId: "stage-a", destructibles: [target] }
  };
}

test("campaign damage router sends a confirmed hit only to the exact destructible target", async () => {
  const Router = await loadRouter();
  const data = setup();
  const router = Router.create({ builtStage: data.builtStage });
  assert.deepEqual(Object.assign({}, router.applyImpact({ mesh: data.mesh, damage: 35, source: "player-weapon" })), {
    applied: 35, health: 65, destroyed: false, ignored: false, targetId: "blast-door"
  });
  assert.deepEqual(Object.assign({}, router.applyImpact({ mesh: data.mesh, damage: 65 })), {
    applied: 65, health: 0, destroyed: true, ignored: false, targetId: "blast-door"
  });
});

test("campaign damage router ignores training, unrelated stages and indestructible meshes", async () => {
  const Router = await loadRouter();
  const data = setup();
  const router = Router.create({ builtStage: data.builtStage });
  assert.equal(router.applyImpact({ mesh: { metadata: {} }, damage: 50 }).reason, "missing-campaign-hit-metadata");
  assert.equal(router.applyImpact({
    mesh: { metadata: { campaignStageId: "stage-b", sceneObjectId: "blast-door", destructible: true } },
    damage: 50
  }).reason, "different-stage");
  assert.equal(router.applyImpact({
    mesh: { metadata: { campaignStageId: "stage-a", sceneObjectId: "wall", destructible: false } },
    damage: 50
  }).reason, "not-destructible");
});

test("campaign damage router stops accepting hits after stage disposal", async () => {
  const Router = await loadRouter();
  const data = setup();
  const router = Router.create({ builtStage: data.builtStage });
  router.dispose();
  assert.equal(router.active, false);
  assert.equal(router.applyImpact({ mesh: data.mesh, damage: 10 }).reason, "stage-inactive");
});
