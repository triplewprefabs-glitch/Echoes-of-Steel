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

test("calibration drafts persist independently for each stage and restore valid selections",async()=>{
  const tool=await loadTool();
  const values=new Map();
  const storage={
    getItem(key){ return values.has(key)?values.get(key):null; },
    setItem(key,value){ values.set(key,String(value)); }
  };
  const store=tool.createDraftStore(storage);
  const draft={version:1,stageIndex:1,worldWidth:"120",worldHeight:"60",
    selections:[{x:10,y:20,width:80,height:40}]};
  assert.equal(store.save(draft),true);
  assert.deepEqual(JSON.parse(JSON.stringify(store.load(1))),draft);
  assert.equal(store.load(2),null);
  assert.equal(store.save({...draft,stageIndex:2,selections:[]}),true);
  assert.deepEqual(JSON.parse(JSON.stringify(store.load(2).selections)),[]);
  assert.equal(store.clear(1),true);
  assert.equal(store.load(1),null);
  assert.equal(store.load(2).stageIndex,2);
});

test("calibration draft store rejects malformed or unsafe region data",async()=>{
  const tool=await loadTool();
  const values=new Map();
  const storage={getItem(key){return values.get(key)||null;},setItem(key,value){values.set(key,String(value));}};
  const store=tool.createDraftStore(storage);
  assert.equal(store.save({version:1,stageIndex:0,selections:[]}),false);
  assert.equal(store.save({version:1,stageIndex:1,selections:[{x:-1,y:0,width:2,height:2}]}),false);
  assert.equal(store.save({version:1,stageIndex:1,selections:[{x:0,y:0,width:0,height:2}]}),false);
  assert.equal(store.load(1),null);
});
