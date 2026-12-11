import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, Number, String, JSON, TypeError, RangeError, SyntaxError, Error, Map, Set };
  context.window = context;
  for (const file of ["scene-schema.js", "reference-catalog.js", "calibration-package.js", "stage-registry.js"]) {
    vm.runInNewContext(await readFile(new URL("../../src/campaign/" + file, import.meta.url), "utf8"), context);
  }
  return context;
}

function packageFor(context, overrides = {}) {
  const reference = context.MWCampaignReferenceCatalog.get(1);
  return {
    format: "metal-warriors-campaign-calibration",
    version: 1,
    source: {
      referenceImage: 1,
      referenceId: reference.id,
      sourcePage: reference.sourcePage,
      imageUrl: reference.url,
      credit: reference.credit,
      imageWidth: 2048,
      imageHeight: 512
    },
    calibration: { worldWidth: 100, worldHeight: 30, depth: 0, originX: 0, originY: 0 },
    stage: {
      version: 1,
      id: "campaign-stage-01",
      title: reference.title,
      mode: "side-2.5d",
      referenceImage: 1,
      bounds: { width: 100, height: 30, depth: 12 },
      spawn: { x: 1, y: 1, z: 0 },
      exit: { x: 99, y: 1, z: 0 },
      geometry: [{
        id: "measured-floor",
        kind: "platform",
        position: { x: 50, y: 0, z: 0 },
        size: { width: 100, height: 1, depth: 8 },
        collidable: true
      }],
      actors: [{
        id: "campaign-piece-01",
        kind: "pickup",
        position: { x: 90, y: 1, z: 0 },
        rewardId: "campaign-hidden-part"
      }]
    },
    ...overrides
  };
}

test("calibration package validates provenance, dimensions and playable stage data", async () => {
  const context = await load();
  const api = context.MWCampaignCalibrationPackage;
  const result = api.validate(packageFor(context));
  assert.equal(result.stage.id, "campaign-stage-01");
  assert.equal(result.source.referenceId, 10211);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.stage.geometry[0]), true);
});

test("calibration package rejects mismatched VGMaps provenance and stage identity", async () => {
  const context = await load();
  const api = context.MWCampaignCalibrationPackage;
  const badSource = packageFor(context);
  badSource.source.imageUrl = "https://example.invalid/map.webp";
  assert.throws(() => api.validate(badSource), /provenance/);
  const badStage = packageFor(context);
  badStage.stage.referenceImage = 2;
  assert.throws(() => api.validate(badStage), /identity/);
});

test("calibration package rejects unmeasured or inconsistent dimensions and blocked stages", async () => {
  const context = await load();
  const api = context.MWCampaignCalibrationPackage;
  const badDimensions = packageFor(context);
  badDimensions.source.imageWidth = 0;
  assert.throws(() => api.validate(badDimensions), /imageWidth/);
  const badBounds = packageFor(context);
  badBounds.stage.bounds.width = 101;
  assert.throws(() => api.validate(badBounds), /bounds must match/);
  const blocked = packageFor(context);
  blocked.stage.geometry = [];
  assert.throws(() => api.validate(blocked), /calibrated 3D geometry/);
});

test("calibration package parses and serializes only validated JSON", async () => {
  const context = await load();
  const api = context.MWCampaignCalibrationPackage;
  const source = packageFor(context);
  const serialized = api.serialize(source);
  const parsed = api.parse(serialized);
  assert.equal(parsed.stage.referenceImage, 1);
  assert.throws(() => api.parse("{broken"), /invalid JSON/);
});

test("stage registry imports a validated package into its official slot", async () => {
  const context = await load();
  const registry = context.MWCampaignStageRegistry.create({
    schema: context.MWCampaignSceneSchema,
    references: context.MWCampaignReferenceCatalog,
    calibrationPackages: context.MWCampaignCalibrationPackage
  });
  const imported = registry.importPackage(packageFor(context));
  assert.equal(imported.id, "campaign-stage-01");
  assert.equal(registry.isPlayable(imported.id), true);
  assert.equal(registry.size, 1);
  const replacement = packageFor(context);
  replacement.stage.geometry[0].id = "revised-measured-floor";
  assert.equal(registry.importPackage(replacement).geometry[0].id, "revised-measured-floor");
  assert.equal(registry.size, 1);
});

test("campaign registry persists imported packages and restores them on the next session", async () => {
  const context = await load();
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  const options = {
    schema: context.MWCampaignSceneSchema,
    references: context.MWCampaignReferenceCatalog,
    calibrationPackages: context.MWCampaignCalibrationPackage,
    storage
  };
  const first = context.MWCampaignStageRegistry.create(options);
  first.importPackage(packageFor(context));
  assert.equal(JSON.parse(values.get("metal-warriors.campaign-calibrations.v1")).length, 1);
  const second = context.MWCampaignStageRegistry.create(options);
  assert.equal(second.get("campaign-stage-01").referenceImage, 1);
  assert.equal(second.isPlayable("campaign-stage-01"), true);
  const report = second.getPersistenceReport();
  assert.equal(report.restored, 1);
  assert.equal(report.rejected, 0);
  assert.deepEqual(Array.from(report.errors), []);
  assert.equal(report.storageKey, "metal-warriors.campaign-calibrations.v1");
});

test("campaign registry ignores invalid persisted packages without preventing startup", async () => {
  const context = await load();
  const values = new Map([["metal-warriors.campaign-calibrations.v1", JSON.stringify([{ format: "invalid" }])]]);
  const storage = {
    getItem(key) { return values.get(key) || null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  const registry = context.MWCampaignStageRegistry.create({
    schema: context.MWCampaignSceneSchema,
    references: context.MWCampaignReferenceCatalog,
    calibrationPackages: context.MWCampaignCalibrationPackage,
    storage
  });
  assert.equal(registry.size, 0);
  assert.equal(registry.getPersistenceReport().rejected, 1);
});
