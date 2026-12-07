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
    geometry: [], actors: [], objectives };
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
  const { api } = await createObjectives([
    { id: "rescue-a", type: "rescue", targetId: "survivor-a", description: "Rescue A" },
    { id: "destroy-b", type: "destroy", targetId: "wall-b", description: "Destroy B", count: 2 }
  ]);
  api.report("rescue-a");
  const saved = api.getSnapshot();
  const { api: restored } = await createObjectives([
    { id: "rescue-a", type: "rescue", targetId: "survivor-a", description: "Rescue A" },
    { id: "destroy-b", type: "destroy", targetId: "wall-b", description: "Destroy B", count: 2 }
  ]);
  assert.equal(restored.restore(saved), true);
  assert.equal(restored.getSnapshot().objectives[0].complete, true);
  assert.equal(restored.getSnapshot().objectives[1].progress, 0);
});
