import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadTool(){
  const context={Object,Array,Number,JSON,TypeError,RangeError,Math};
  context.window=context;
  const source=await readFile(new URL("../../src/campaign/reference-calibration-tool.js",import.meta.url),"utf8");
  vm.runInNewContext(source,context);
  return context.MWCampaignCalibrationTool;
}

test("visual calibration tool converts drag coordinates into clamped pixel rectangles",async()=>{
  const tool=await loadTool();
  assert.deepEqual({...tool.pixelRectFromDrag({x:120,y:90},{x:20,y:10},100,80)},
    {x:20,y:10,width:80,height:70});
  assert.deepEqual({...tool.pixelRectFromDrag({x:-20,y:5},{x:40,y:100},100,80)},
    {x:0,y:5,width:40,height:75});
});

test("visual calibration tool rejects zero-area selections and invalid image dimensions",async()=>{
  const tool=await loadTool();
  assert.throws(()=>tool.pixelRectFromDrag({x:10,y:10},{x:10,y:30},100,80),/at least one pixel/);
  assert.throws(()=>tool.pixelRectFromDrag({x:0,y:0},{x:1,y:1},0,80),/positive/);
  assert.throws(()=>tool.pixelRectFromDrag(null,{x:1,y:1},100,80),/required/);
});
