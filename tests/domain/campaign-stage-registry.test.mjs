import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadRegistry() {
  const context = { Object, Array, JSON, Number, String, Error, TypeError, RangeError, Map, Set };
  context.window = context;
  for (const file of ["scene-schema.js", "reference-catalog.js", "stage-registry.js"]) {
    vm.runInNewContext(await readFile(new URL("../../src/campaign/" + file, import.meta.url), "utf8"), context);
  }
  return { registry: context.MWCampaignStageRegistry, schema: context.MWCampaignSceneSchema,
    references: context.MWCampaignReferenceCatalog };
}

function stageFor(reference, overrides = {}) {
  return {
    version: 1,
    id: "campaign-stage-" + String(reference.index).padStart(2, "0"),
    title: reference.title,
    mode: "side-2.5d",
    referenceImage: reference.index,
    bounds: { width: 100, height: 30, depth: 12 },
    spawn: { x: 1, y: 1, z: 0 },
    exit: { x: 99, y: 1, z: 0 },
    geometry: [],
    actors: [{
      id: "campaign-piece-" + String(reference.index).padStart(2, "0"),
      kind: "pickup",
      position: { x: 90, y: 1, z: 0 },
      rewardId: "campaign-hidden-part"
    }],
    ...overrides
  };
}

test("campaign stage registry binds every registered stage to its official VGMaps reference", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  references.list().forEach(reference => registry.register(stageFor(reference)));
  assert.equal(registry.size, 12);
  assert.equal(JSON.stringify(registry.list().map(stage => stage.referenceImage)), JSON.stringify(Array.from({ length: 12 }, (_, i) => i + 1)));
  assert.equal(JSON.stringify(registry.list().map(stage => stage.title)), JSON.stringify(references.list().map(reference => reference.title)));
  assert.equal(registry.ids().length, 12);
  assert.equal(registry.has("campaign-stage-04"), true);
  assert.equal(Object.isFrozen(registry.get("campaign-stage-04")), true);
});

test("campaign stage registry rejects a title detached from its official reference", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  assert.throws(() => registry.register(stageFor(references.get(4), { title: "Generic ship level" })), /match official reference 4/);
  assert.equal(registry.size, 0);
});

test("campaign stage registry rejects duplicate reference slots and more than twelve maps", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  registry.register(stageFor(references.get(1)));
  assert.throws(() => registry.register(stageFor(references.get(1), { id: "another-stage" })), /already assigned/);
  for (let index = 2; index <= 12; index += 1) registry.register(stageFor(references.get(index)));
  assert.equal(registry.size, 12);
  assert.throws(() => registry.register(stageFor(references.get(12), { id: "thirteenth-stage" })), /exactly 12/);
});

test("campaign stage registry rejects an invalid official reference catalog", async () => {
  const { registry: api, schema } = await loadRegistry();
  assert.throws(() => api.create({ schema, references: { count: 11, get() {} } }), /reference catalog is invalid/);
});


test("campaign stage registry reports all uncalibrated official references as blocked", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  references.list().forEach(reference => registry.register(stageFor(reference)));
  assert.equal(registry.list().length, 12);
  assert.equal(registry.listPlayable().length, 0);
  assert.equal(registry.isPlayable("campaign-stage-01"), false);
  const readiness = registry.getReadiness("campaign-stage-01");
  assert.deepEqual(Array.from(readiness.missing), ["calibrated-3d-geometry"]);
  assert.equal(readiness.status, "blocked");
  assert.equal(readiness.playable, false);
  assert.equal(registry.getReadiness("missing-stage"), null);
});

test("campaign stage registry only lists stages with validated solid geometry as playable", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  const calibrated = stageFor(references.get(1), {
    geometry: [{
      id: "measured-main-floor",
      kind: "platform",
      position: { x: 50, y: 0, z: 0 },
      size: { width: 100, height: 1, depth: 8 },
      collidable: true
    }]
  });
  registry.register(calibrated);
  assert.equal(registry.isPlayable(calibrated.id), true);
  assert.deepEqual(registry.listPlayable().map(stage => stage.id), [calibrated.id]);
  const readiness = registry.getReadiness(calibrated.id);
  assert.equal(readiness.status, "playable");
  assert.equal(readiness.missing.length, 0);
  assert.equal(Object.isFrozen(readiness), true);
});


test("campaign stage registry replaces a blocked placeholder with calibrated data in the same slot", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  const placeholder = stageFor(references.get(1));
  registry.register(placeholder);
  assert.equal(registry.isPlayable(placeholder.id), false);
  const calibrated = stageFor(references.get(1), {
    geometry: [{
      id: "calibrated-main-deck",
      kind: "platform",
      position: { x: 50, y: 0, z: 0 },
      size: { width: 100, height: 1, depth: 8 },
      collidable: true
    }]
  });
  const replaced = registry.replace(calibrated);
  assert.equal(replaced.id, placeholder.id);
  assert.equal(replaced.referenceImage, placeholder.referenceImage);
  assert.equal(registry.size, 1);
  assert.equal(registry.isPlayable(placeholder.id), true);
  assert.equal(registry.getReadiness(placeholder.id).status, "playable");
});

test("campaign stage registry rejects replacement that changes official reference identity", async () => {
  const { registry: api, schema, references } = await loadRegistry();
  const registry = api.create({ schema, references });
  registry.register(stageFor(references.get(1)));
  assert.throws(
    () => registry.replace(stageFor(references.get(2), { id: "campaign-stage-01" })),
    /preserve its official reference slot/
  );
  assert.equal(registry.get("campaign-stage-01").referenceImage, 1);
});
