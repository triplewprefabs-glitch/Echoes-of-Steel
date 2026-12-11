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

test("each calibration region captures its own geometry and destruction settings",async()=>{
  const tool=await loadTool();
  const platform=tool.createRegionSelection(
    {x:0,y:10,width:100,height:20},
    {kind:"platform",worldDepth:"8",depth:"0",collidable:true,materialId:"steel-floor",destructible:false}
  );
  const wall=tool.createRegionSelection(
    {x:120,y:0,width:20,height:90},
    {kind:"structure",worldDepth:"12",depth:"-2",collidable:true,materialId:"reinforced-wall",
      destructible:true,maxHealth:"250"}
  );
  assert.deepEqual({...platform},{
    x:0,y:10,width:100,height:20,kind:"platform",materialId:"steel-floor",
    collidable:true,worldDepth:8,depth:0
  });
  assert.deepEqual(JSON.parse(JSON.stringify(wall)),{
    x:120,y:0,width:20,height:90,kind:"structure",materialId:"reinforced-wall",
    collidable:true,worldDepth:12,depth:-2,destructible:{maxHealth:250}
  });
  assert.equal(platform.kind,"platform");
  assert.equal(wall.kind,"structure");
  assert.equal(wall.destructible.maxHealth,250);
});

test("per-region calibration rejects invalid thickness, layer and destructive collision",async()=>{
  const tool=await loadTool();
  const rect={x:0,y:0,width:10,height:10};
  assert.throws(()=>tool.createRegionSelection(rect,{worldDepth:0}),/thickness/);
  assert.throws(()=>tool.createRegionSelection(rect,{worldDepth:1,depth:"NaN"}),/layer Z/);
  assert.throws(()=>tool.createRegionSelection(rect,{
    worldDepth:1,depth:0,collidable:false,destructible:true,maxHealth:10
  }),/block passage/);
  assert.throws(()=>tool.createRegionSelection(rect,{
    worldDepth:1,depth:0,collidable:true,destructible:true,maxHealth:0
  }),/health/);
});

test("calibration drafts preserve actor markers independently for each stage",async()=>{
  const tool=await loadTool();
  const values=new Map();
  const storage={
    getItem(key){ return values.has(key)?values.get(key):null; },
    setItem(key,value){ values.set(key,String(value)); }
  };
  const store=tool.createDraftStore(storage);
  const actors=[
    {id:"stage-01-actor-01",kind:"enemy",enemyDefinitionId:"enemy-grunt",pixel:{x:120,y:80},z:0},
    {id:"stage-01-actor-02",kind:"neutral-mech",mechDefinitionId:"mech-abandoned",
      pilotable:true,pixel:{x:450,y:120},z:-1}
  ];
  assert.equal(store.save({version:1,stageIndex:1,selections:[],actors}),true);
  assert.deepEqual(JSON.parse(JSON.stringify(store.load(1).actors)),actors);
  assert.equal(store.load(2),null);
});


test("actor collision bounds require measured positive dimensions and finite offsets",async()=>{
  const tool=await loadTool();
  assert.equal(tool.createActorCollisionBounds({width:"",height:"",depth:""},{}),null);
  assert.deepEqual(JSON.parse(JSON.stringify(tool.createActorCollisionBounds(
    {width:"2.5",height:"4",depth:"1.25"},{x:"",y:"-0.5",z:"2"}
  ))),{
    size:{width:2.5,height:4,depth:1.25},
    offset:{x:0,y:-0.5,z:2}
  });
  assert.throws(()=>tool.createActorCollisionBounds({width:"2",height:"",depth:"1"},{}),/requires width, height and depth/);
  assert.throws(()=>tool.createActorCollisionBounds({width:"0",height:"2",depth:"1"},{}),/positive and finite/);
  assert.throws(()=>tool.createActorCollisionBounds({width:"2",height:"2",depth:"1"},{x:"Infinity"}),/must be finite/);
});

test("calibration drafts preserve actor collision bounds without filling missing measurements",async()=>{
  const tool=await loadTool();
  const values=new Map();
  const storage={getItem(key){return values.has(key)?values.get(key):null;},setItem(key,value){values.set(key,String(value));}};
  const store=tool.createDraftStore(storage);
  const actors=[
    {id:"stage-01-actor-01",kind:"enemy",enemyDefinitionId:"enemy-grunt",
      pixel:{x:120,y:80},z:0,
      collisionBounds:{size:{width:2,height:3,depth:1},offset:{x:0,y:0.25,z:0}}}
  ];
  assert.equal(store.save({version:1,stageIndex:1,selections:[],actors}),true);
  assert.deepEqual(JSON.parse(JSON.stringify(store.load(1).actors)),actors);
});
