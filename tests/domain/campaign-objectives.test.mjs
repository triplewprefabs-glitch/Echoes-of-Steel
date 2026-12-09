import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const ctx = { Object, Array, Error, TypeError, Number, Map, Set, JSON };
  ctx.window = ctx;
  for (const path of ["scene-schema.js", "objectives.js"]) {
    vm.runInNewContext(await readFile(new URL("../../src/campaign/" + path, import.meta.url), "utf8"), ctx);
  }
  return ctx;
}
function stage(objectives) {
  return { version: 1, id: "mission-objectives", title: "Mission", mode: "side-2.5d",
    referenceImage: 1, bounds: { width: 20, height: 8, depth: 6 },
    spawn: { x: 0, y: 1, z: 0 }, exit: { x: 18, y: 1, z: 0 },
    geometry: [{ id: "core-01", kind: "structure", position: { x: 10, y: 1, z: 0 }, size: { width: 2, height: 2, depth: 2 }, collidable: true, destructible: { maxHealth: 100 } }], actors: [{ id: "pilot-01", kind: "rescue-target", position: { x: 4, y: 1, z: 0 } }], objectives };
}

test("campaign scene schema validates typed objectives and target requirements", async () => {
  const ctx = await load();
  assert.equal(ctx.MWCampaignSceneSchema.validateStage(stage([
    { id: "rescue-pilot", type: "rescue", targetId: "pilot-01", description: "Rescue the pilot" },
    { id: "destroy-core", type: "destroy", targetId: "core-01", count: 2, description: "Destroy both cores" }
  ])), true);
  assert.throws(() => ctx.MWCampaignSceneSchema.validateStage(stage([
    { id: "bad", type: "rescue", description: "Rescue someone" }
  ])), /targetId is required/);
  assert.throws(() => ctx.MWCampaignSceneSchema.validateStage(stage([
    { id: "bad", type: "unknown", description: "Invalid" }
  ])), /type is invalid/);
});

test("objective tracker advances only matching target events", async () => {
  const ctx = await load();
  const tracker = ctx.MWCampaignObjectives.create([
    { id: "reactor", type: "destroy", targetId: "reactor-01", description: "Destroy reactor" },
    { id: "guard", type: "eliminate", targetId: "guard-01", description: "Eliminate guard" }
  ]);
  assert.equal(tracker.reportMatching("destroy", "other-reactor"), 0);
  assert.equal(tracker.reportMatching("eliminate", "reactor-01"), 0);
  assert.equal(tracker.reportMatching("destroy", "reactor-01"), 1);
  assert.equal(tracker.reportMatching("eliminate", "guard-01"), 1);
  assert.equal(tracker.getSnapshot().complete, true);
});

test("objective tracker reports capped progress and requires every declared objective", async () => {
  const ctx = await load();
  const tracker = ctx.MWCampaignObjectives.create([
    { id: "rescue", type: "rescue", targetId: "pilot-01", description: "Rescue pilot" },
    { id: "destroy", type: "destroy", targetId: "reactor-01", count: 2, description: "Destroy reactors" }
  ]);
  assert.equal(tracker.isComplete(), false);
  assert.equal(tracker.report("missing", 1), false);
  assert.equal(tracker.report("rescue"), true);
  assert.equal(tracker.report("destroy", 4), true);
  assert.equal(tracker.getSnapshot().complete, true);
  assert.deepEqual(tracker.getSnapshot().objectives.map(item => item.progress), [1, 2]);
  assert.equal(tracker.report("destroy"), false);
});


test("campaign objectives restore only matching valid checkpoint progress", async () => {
  const ctx = await load();
  const definitions = [
    { id: "rescue-a", type: "rescue", targetId: "survivor-a", description: "Rescue A" },
    { id: "destroy-b", type: "destroy", targetId: "wall-b", description: "Destroy B", count: 2 }
  ];
  const tracker = ctx.MWCampaignObjectives.create(definitions);
  tracker.report("rescue-a");
  const saved = tracker.getSnapshot();
  const restored = ctx.MWCampaignObjectives.create(definitions);
  assert.equal(restored.restore(saved), true);
  assert.equal(restored.getSnapshot().objectives[0].complete, true);
  assert.equal(restored.getSnapshot().objectives[1].progress, 0);
});


test("survival objectives advance by elapsed simulation time and stop at their duration", async () => {
  const ctx = await load();
  const tracker = ctx.MWCampaignObjectives.create([
    { id: "survive", type: "survive", description: "Survive for five seconds", count: 5 },
    { id: "destroy", type: "destroy", targetId: "reactor", description: "Destroy reactor" }
  ]);
  assert.equal(tracker.advanceSurvival(1.25), 1);
  assert.equal(tracker.getSnapshot().objectives[0].progress, 1.25);
  assert.equal(tracker.isComplete(), false);
  assert.equal(tracker.advanceSurvival(3.75), 1);
  assert.equal(tracker.getSnapshot().objectives[0].progress, 5);
  assert.equal(tracker.getSnapshot().objectives[0].complete, true);
  assert.equal(tracker.isComplete(), false);
  assert.equal(tracker.advanceSurvival(10), 0);
  assert.equal(tracker.report("destroy"), true);
  assert.equal(tracker.isComplete(), true);
});

test("survival checkpoint restores fractional elapsed time", async () => {
  const ctx = await load();
  const definitions = [
    { id: "survive", type: "survive", description: "Survive for three seconds", count: 3 }
  ];
  const first = ctx.MWCampaignObjectives.create(definitions);
  first.advanceSurvival(1.5);
  const restored = ctx.MWCampaignObjectives.create(definitions);
  assert.equal(restored.restore(first.getSnapshot()), true);
  assert.equal(restored.getSnapshot().objectives[0].progress, 1.5);
  restored.advanceSurvival(1.5);
  assert.equal(restored.isComplete(), true);
});

test("cooperative sessions lengthen survival objectives without changing solo pacing", async () => {
  const ctx = await load();
  const definitions = [
    { id: "hold", type: "survive", description: "Hold the position", count: 5 },
    { id: "rescue", type: "rescue", targetId: "pilot-01", description: "Rescue pilot" }
  ];
  const solo = ctx.MWCampaignObjectives.create(definitions, { survivalDurationMultiplier: 1 });
  const coop = ctx.MWCampaignObjectives.create(definitions, { survivalDurationMultiplier: 1.84 });
  assert.equal(solo.getSnapshot().objectives[0].target, 5);
  assert.equal(coop.getSnapshot().objectives[0].target, 10);
  assert.equal(coop.getSnapshot().objectives[1].target, 1);
  assert.throws(() => ctx.MWCampaignObjectives.create(definitions, { survivalDurationMultiplier: 0.9 }), /between 1 and 4/);
});
