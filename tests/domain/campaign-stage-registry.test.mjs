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
    actors: [],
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
