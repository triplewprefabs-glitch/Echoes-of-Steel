import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, JSON, TypeError, RangeError, Number, Math, String, Set };
  context.window = context;
  const calibration = await readFile(new URL("../../src/campaign/reference-calibration-tool.js", import.meta.url), "utf8");
  const layout = await readFile(new URL("../../src/campaign/reference-layout.js", import.meta.url), "utf8");
  vm.runInNewContext(calibration, context);
  vm.runInNewContext(layout, context);
  return context;
}

test("campaign calibration creates collidable elevators with editable travel and speed", async () => {
  const ctx = await load();
  const selection = ctx.MWCampaignCalibrationTool.createRegionSelection(
    { x: 10, y: 20, width: 30, height: 8 },
    { kind: "elevator", worldDepth: 3, depth: 0, collidable: false, travelY: 5, speed: 1.25 }
  );
  assert.equal(selection.kind, "elevator");
  assert.equal(selection.collidable, true);
  assert.deepEqual(JSON.parse(JSON.stringify(selection.elevator)), { travelY: 5, speed: 1.25 });
  const calibration = ctx.MWCampaignReferenceLayout.createCalibration({
    imageWidth: 100, imageHeight: 100, worldWidth: 20, worldHeight: 10
  });
  const [geometry] = calibration.geometry([selection]);
  assert.equal(geometry.kind, "elevator");
  assert.deepEqual(JSON.parse(JSON.stringify(geometry.elevator)), { travelY: 5, speed: 1.25 });
  assert.throws(() => ctx.MWCampaignCalibrationTool.createRegionSelection(
    { x: 0, y: 0, width: 10, height: 10 },
    { kind: "elevator", worldDepth: 2, travelY: 0, speed: 1 }
  ), /travelY and speed/);
});
