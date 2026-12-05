import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function createProgression(stageIds = ["stage-01", "stage-02", "stage-03"], storage = null) {
  const events = [];
  class CustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail || {}; }
  }
  const context = {
    Object, Array, JSON, Number, String, Error, TypeError, Set,
    CustomEvent,
    dispatchEvent(event) { events.push(event); }
  };
  context.window = context;
  const source = await readFile(new URL("../../src/campaign/progression.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: "progression.js" });
  return { api: context.MWCampaignProgression.create({ stageIds, storage }), events };
}

function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); }
  };
}

test("campaign progression unlocks stages sequentially and emits cinematic lifecycle events", async () => {
  const { api, events } = await createProgression();
  let snapshot = api.getSnapshot();
  assert.deepEqual(Array.from(snapshot.stages, stage => stage.status), ["available", "locked", "locked"]);
  assert.equal(snapshot.currentStageId, "stage-01");
  snapshot = api.start();
  assert.equal(snapshot.started, true);
  assert.equal(events[0].type, "mw:campaign-start");
  assert.throws(() => api.completeStage("stage-02"), /currently available/);
  snapshot = api.completeStage("stage-01");
  assert.deepEqual(Array.from(snapshot.stages, stage => stage.status), ["completed", "available", "locked"]);
  snapshot = api.completeStage("stage-02");
  assert.equal(snapshot.currentStageId, "stage-03");
  snapshot = api.completeStage("stage-03");
  assert.equal(snapshot.complete, true);
  assert.equal(snapshot.currentStageId, null);
  assert.equal(events.at(-1).type, "mw:campaign-complete");
  assert.throws(() => api.completeStage("stage-03"), /already complete/);
});

test("campaign progression persists progress and restores only validated matching stages", async () => {
  const storage = memoryStorage();
  const first = await createProgression(["a", "b"], storage);
  first.api.start();
  first.api.completeStage("a");
  const restored = await createProgression(["a", "b"], storage);
  assert.equal(restored.api.getSnapshot().currentStageId, "b");
  assert.deepEqual(Array.from(restored.api.getSnapshot().completed), ["a"]);
  const mismatched = await createProgression(["a", "c"], storage);
  assert.deepEqual(Array.from(mismatched.api.getSnapshot().completed), []);
});

test("campaign progression rejects empty, duplicate, and out-of-order stage definitions", async () => {
  await assert.rejects(() => createProgression([]), /at least one stage/);
  await assert.rejects(() => createProgression(["same", "same"]), /unique non-empty/);
  await assert.rejects(() => createProgression(["valid", ""]), /unique non-empty/);
});

test("campaign progression reset returns all configured stages to locked except the first", async () => {
  const { api } = await createProgression(["one", "two"]);
  api.start();
  api.completeStage("one");
  const reset = api.reset();
  assert.equal(reset.started, false);
  assert.deepEqual(Array.from(reset.completed), []);
  assert.deepEqual(Array.from(reset.stages, stage => stage.status), ["available", "locked"]);
});
