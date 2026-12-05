import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadExporter() {
  const context = { Object, Array, Number, String, JSON, TypeError, RangeError, Set, Math };
  context.window = context;
  for (const path of ["scene-schema.js", "reference-layout.js", "stage-export.js"]) {
    const source = await readFile(new URL("../../src/campaign/" + path, import.meta.url), "utf8");
    vm.runInNewContext(source, context, { filename: path });
  }
  return context.MWCampaignStageExport;
}

function baseOptions() {
  return {
    id: "campaign-stage-01",
    title: "Mission One: Rescue On Axis 5",
    referenceImage: 1,
    imageWidth: 1000,
    imageHeight: 500,
    worldWidth: 100,
    worldHeight: 50,
    boundsDepth: 12,
    spawnPixel: { x: 30, y: 450 },
    exitPixel: { x: 970, y: 450 },
    spawnZ: 0,
    exitZ: 0,
    selections: [{
      x: 0, y: 480, width: 1000, height: 20,
      kind: "platform", collidable: true, worldDepth: 8, depth: 0,
      materialId: "industrial-floor"
    }]
  };
}

test("stage exporter converts calibrated geometry and pixel entry/exit into validated scene format", async () => {
  const exporter = await loadExporter();
  const stage = exporter.createStage(baseOptions());
  assert.equal(stage.version, 1);
  assert.equal(stage.referenceImage, 1);
  assert.equal(stage.mode, "side-2.5d");
  assert.deepEqual(JSON.parse(JSON.stringify(stage.spawn)), { x: 3, y: 5, z: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(stage.exit)), { x: 97, y: 5, z: 0 });
  assert.equal(stage.geometry[0].position.x, 50);
  assert.equal(stage.geometry[0].size.width, 100);
  assert.equal(stage.geometry[0].size.height, 2);
  assert.equal(stage.geometry[0].materialId, "industrial-floor");
  assert.deepEqual(JSON.parse(JSON.stringify(stage.actors)), []);
});

test("stage exporter preserves destructible geometry and optional actors", async () => {
  const exporter = await loadExporter();
  const options = baseOptions();
  options.selections.push({
    x: 100, y: 100, width: 80, height: 200,
    kind: "structure", collidable: true, worldDepth: 6, depth: -2,
    destructible: { maxHealth: 180 }
  });
  options.actors = [{
    id: "abandoned-mech-01", kind: "neutral-mech",
    position: { x: 24, y: 1, z: 0 },
    mechDefinitionId: "mech-biped-abandoned", pilotable: true
  }];
  const stage = exporter.createStage(options);
  assert.deepEqual(JSON.parse(JSON.stringify(stage.geometry[1].destructible)), { maxHealth: 180 });
  assert.equal(stage.geometry[1].position.z, -2);
  assert.equal(stage.actors[0].pilotable, true);
});

test("stage exporter rejects missing, out-of-image or non-finite entry/exit coordinates", async () => {
  const exporter = await loadExporter();
  assert.throws(() => exporter.createStage({...baseOptions(), spawnPixel: null}), /Spawn pixel coordinates/);
  assert.throws(() => exporter.createStage({...baseOptions(), exitPixel: { x: 1001, y: 10 }}), /inside the reference image/);
  assert.throws(() => exporter.createStage({...baseOptions(), spawnPixel: { x: NaN, y: 10 }}), /must be finite/);
});

test("stage exporter rejects invalid stage bounds and invalid geometry via scene schema", async () => {
  const exporter = await loadExporter();
  assert.throws(() => exporter.createStage({...baseOptions(), boundsDepth: 0}), /Stage depth/);
  const options = baseOptions();
  options.selections[0].collidable = false;
  options.selections[0].kind = "platform";
  assert.throws(() => exporter.createStage(options), /collidable must be boolean/);
});
