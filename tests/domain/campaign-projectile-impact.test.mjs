import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, TypeError };
  context.window = context;
  const source = await readFile(new URL("../../src/campaign/projectile-impact.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context);
  return context.MWCampaignProjectileImpact;
}

test("projectile is blocked by solid campaign geometry and damages only destructible hit", async () => {
  const Impact = await load();
  const calls = [];
  const router = {
    stageId: "stage-1",
    applyImpact(hit) {
      calls.push(hit);
      return { applied: hit.damage, health: 0, destroyed: true };
    }
  };
  const impact = Impact.create({ damageRouter: router });
  const door = { metadata: { campaignStageId: "stage-1", sceneObjectId: "door", collidable: true, destructible: true } };
  const result = impact.resolveProjectileHit({ mesh: door, damage: 25, source: "player" });
  assert.equal(result.blocked, true);
  assert.equal(result.destroyed, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].mesh, door);
});

test("indestructible solid campaign geometry blocks projectile without receiving damage", async () => {
  const Impact = await load();
  let calls = 0;
  const impact = Impact.create({
    damageRouter: { stageId: "stage-1", applyImpact() { calls++; } }
  });
  const wall = { metadata: { campaignStageId: "stage-1", sceneObjectId: "wall", collidable: true, destructible: false } };
  const result = impact.resolveProjectileHit({ mesh: wall, damage: 500 });
  assert.equal(result.blocked, true);
  assert.equal(result.destructible, false);
  assert.equal(calls, 0);
});

test("training and other-stage hits are not handled by campaign projectile adapter", async () => {
  const Impact = await load();
  const impact = Impact.create({ damageRouter: { stageId: "stage-1", applyImpact() { throw new Error("must not call"); } } });
  assert.equal(impact.resolveProjectileHit({ mesh: { metadata: {} }, damage: 5 }).handled, false);
  assert.equal(impact.resolveProjectileHit({
    mesh: { metadata: { campaignStageId: "stage-2", collidable: true } }, damage: 5
  }).handled, false);
});

test("inactive campaign projectile adapter ignores subsequent impacts", async () => {
  const Impact = await load();
  const impact = Impact.create({ damageRouter: { stageId: "stage-1", applyImpact() {} } });
  impact.dispose();
  assert.equal(impact.resolveProjectileHit({ mesh: { metadata: { campaignStageId: "stage-1", collidable: true } }, damage: 5 }).reason, "runtime-inactive");
});
