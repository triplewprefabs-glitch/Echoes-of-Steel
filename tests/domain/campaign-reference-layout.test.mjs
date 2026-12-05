import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load(){
  const context={Object,Array,Number,JSON,TypeError,RangeError};
  context.window=context;
  const source=await readFile(new URL("../../src/campaign/reference-layout.js",import.meta.url),"utf8");
  vm.runInNewContext(source,context);
  return context.MWCampaignReferenceLayout;
}

test("pixel calibration maps image top-left coordinates into lateral 2.5D world coordinates",async()=>{
  const api=await load();
  const calibration=api.createCalibration({imageWidth:1000,imageHeight:500,worldWidth:200,worldHeight:100,depth:3});
  assert.equal(calibration.scaleX,0.2);
  assert.equal(calibration.scaleY,0.2);
  assert.deepEqual({...calibration.point(0,0)},{x:0,y:100,z:3});
  assert.deepEqual({...calibration.point(1000,500)},{x:200,y:0,z:3});
});

test("pixel rectangles become centered 3D geometry and preserve collision/material/destruction metadata",async()=>{
  const api=await load(), calibration=api.createCalibration({imageWidth:800,imageHeight:400,worldWidth:160,worldHeight:80});
  const item=calibration.rectangle({id:"blast-door",x:100,y:50,width:40,height:100,worldDepth:6,kind:"structure",materialId:"steel",destructible:{maxHealth:80}});
  assert.deepEqual({...item.position},{x:24,y:60,z:0});
  assert.deepEqual({...item.size},{width:8,height:20,depth:6});
  assert.equal(item.collidable,true);
  assert.equal(item.materialId,"steel");
  assert.equal(item.destructible.maxHealth,80);
});

test("calibration rejects invalid source dimensions and rectangles",async()=>{
  const api=await load();
  assert.throws(()=>api.createCalibration({imageWidth:0,imageHeight:10,worldWidth:10,worldHeight:10}),/positive/);
  const calibration=api.createCalibration({imageWidth:10,imageHeight:10,worldWidth:10,worldHeight:10});
  assert.throws(()=>calibration.rectangle({id:"bad",x:0,y:0,width:0,height:1}),/positive/);
  assert.throws(()=>calibration.geometry({}),/array/);
});
