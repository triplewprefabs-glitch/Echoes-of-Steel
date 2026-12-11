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

test("stage exporter rejects geometry rectangles outside the reference image", async () => {
  const exporter = await loadExporter();
  const invalidSelections = [
    { x: -1, y: 10, width: 10, height: 10 },
    { x: 10, y: -1, width: 10, height: 10 },
    { x: 995, y: 10, width: 10, height: 10 },
    { x: 10, y: 495, width: 10, height: 10 }
  ];
  for (const selection of invalidSelections) {
    const options = baseOptions();
    options.selections = [{ ...options.selections[0], ...selection }];
    assert.throws(() => exporter.createStage(options), /must stay inside the reference image/);
  }
});

test("stage exporter rejects malformed geometry pixel rectangles before calibration", async () => {
  const exporter = await loadExporter();
  for (const selection of [
    { x: NaN, y: 0, width: 10, height: 10 },
    { x: 0, y: 0, width: Infinity, height: 10 },
    { x: 0, y: 0, width: 0, height: 10 }
  ]) {
    const options = baseOptions();
    options.selections = [{ ...options.selections[0], ...selection }];
    assert.throws(() => exporter.createStage(options), /finite|dimensions must be positive/);
  }
});

test("stage exporter rejects invalid stage bounds and invalid geometry via scene schema", async () => {
  const exporter = await loadExporter();
  assert.throws(() => exporter.createStage({...baseOptions(), boundsDepth: 0}), /Stage depth/);
  const options = baseOptions();
  options.selections[0].worldDepth = 0;
  assert.throws(() => exporter.createStage(options), /rect.worldDepth must be positive/);
});

test("stage exporter converts placed enemy, neutral mech and pickup markers from pixels", async () => {
  const exporter = await loadExporter();
  const options = baseOptions();
  options.actors = [
    { kind: "enemy", pixel: { x: 100, y: 100 }, z: -1, enemyDefinitionId: "enemy-grunt" },
    { kind: "neutral-mech", pixel: { x: 400, y: 250 }, z: 0, mechDefinitionId: "mech-abandoned", pilotable: true },
    { kind: "pickup", pixel: { x: 800, y: 400 }, z: 1, rewardId: "campaign-hidden-part" }
  ];
  const stage = exporter.createStage(options);
  assert.deepEqual(JSON.parse(JSON.stringify(stage.actors.map(actor => actor.position))), [
    { x: 10, y: 40, z: -1 },
    { x: 40, y: 25, z: 0 },
    { x: 80, y: 10, z: 1 }
  ]);
  assert.equal(stage.actors[0].enemyDefinitionId, "enemy-grunt");
  assert.equal(stage.actors[1].pilotable, true);
  assert.equal(stage.actors[2].rewardId, "campaign-hidden-part");
  assert.equal("pixel" in stage.actors[0], false);
});

test("stage exporter rejects world-space actors outside calibrated horizontal and vertical bounds", async () => {
  const exporter = await loadExporter();
  for (const position of [
    { x: -0.1, y: 10, z: 0 },
    { x: 100.1, y: 10, z: 0 },
    { x: 10, y: -0.1, z: 0 },
    { x: 10, y: 50.1, z: 0 }
  ]) {
    const options = baseOptions();
    options.actors = [{ id: "placed-enemy", kind: "enemy", position, enemyDefinitionId: "enemy-grunt" }];
    assert.throws(() => exporter.createStage(options), /must stay inside the calibrated world bounds/);
  }
});

test("stage exporter rejects non-finite world-space actor coordinates", async () => {
  const exporter = await loadExporter();
  for (const position of [
    { x: NaN, y: 10, z: 0 },
    { x: 10, y: Infinity, z: 0 },
    { x: 10, y: 10, z: -Infinity }
  ]) {
    const options = baseOptions();
    options.actors = [{ id: "placed-enemy", kind: "enemy", position, enemyDefinitionId: "enemy-grunt" }];
    assert.throws(() => exporter.createStage(options), /world coordinates must be finite/);
  }
});

test("stage exporter rejects actor markers outside the reference image", async () => {
  const exporter = await loadExporter();
  const options = baseOptions();
  options.actors = [{ kind: "enemy", pixel: { x: 1001, y: 20 }, enemyDefinitionId: "enemy-grunt" }];
  assert.throws(() => exporter.createStage(options), /Actor 1 pixel coordinates must stay inside/);
});
