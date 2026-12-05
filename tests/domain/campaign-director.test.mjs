import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load(){
  const ctx={Object,Array,Error,TypeError,Number,Map,Set,JSON};
  ctx.window=ctx;
  for(const path of ["scene-schema.js","stage-registry.js","progression.js","director.js"]){
    vm.runInNewContext(await readFile(new URL("../../src/campaign/"+path,import.meta.url),"utf8"),ctx);
  }
  return ctx;
}
function stage(id, referenceImage){
  return {version:1,id,title:"Fase "+referenceImage,mode:"side-2.5d",referenceImage,
    bounds:{width:20,height:8,depth:6},spawn:{x:0,y:1,z:0},exit:{x:18,y:1,z:0},
    geometry:[],actors:[]};
}
function memoryStorage(){
  const values=new Map();
  return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
test("stage registry validates official maps and rejects duplicate IDs",async()=>{
  const ctx=await load(),registry=ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-02",2));
  registry.register(stage("campaign-01",1));
  assert.equal(registry.size,2);
  assert.deepEqual(registry.ids(),["campaign-01","campaign-02"]);
  assert.equal(registry.get("campaign-01").title,"Fase 1");
  assert.equal(Object.isFrozen(registry.get("campaign-01").geometry),true);
  assert.throws(()=>registry.register(stage("campaign-01",1)),/already registered/);
  assert.throws(()=>registry.register(stage("campaign-03",2)),/already assigned/);
  assert.throws(()=>registry.register({...stage("bad",13)}),/referenceImage/);
});
test("director starts current unlocked map, advances sequentially and saves on exit",async()=>{
  const ctx=await load(),registry=ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01",1));
  registry.register(stage("campaign-02",2));
  const storage=memoryStorage();
  const progression=ctx.MWCampaignProgression.create({stageIds:registry.ids(),storage});
  const calls=[];
  const director=ctx.MWCampaignDirector.create({registry,progression,createSession(map,context){
    calls.push("create:"+map.id+":"+context.newCampaign);
    return {update(dt){calls.push("update:"+dt);},saveForNextStage(){calls.push("save:"+map.id);},
      completeStage(){progression.completeStage(map.id);calls.push("complete:"+map.id);},
      dispose(){calls.push("dispose:"+map.id);}};
  }});
  assert.equal(director.getSnapshot().stages[0].status,"available");
  assert.equal(director.start().activeStageId,"campaign-01");
  director.update(.016);
  assert.equal(director.completeCurrent().activeStageId,"campaign-02");
  assert.equal(director.getSnapshot().progress.completed[0],"campaign-01");
  director.exit();
  assert.equal(director.getSnapshot().active,false);
  assert.equal(director.getSnapshot().progress.currentStageId,"campaign-02");
  assert.deepEqual(calls,["create:campaign-01:true","update:0.016","save:campaign-01","complete:campaign-01","dispose:campaign-01","create:campaign-02:false","save:campaign-02","dispose:campaign-02"]);
});
test("director can retry stage creation after a missing map is registered",async()=>{
  const ctx=await load(),registry=ctx.MWCampaignStageRegistry.create();
  const progression=ctx.MWCampaignProgression.create({stageIds:["campaign-01"],storage:memoryStorage()});
  const director=ctx.MWCampaignDirector.create({registry,progression,createSession(map){
    return {update(){},dispose(){},saveForNextStage(){}};
  }});
  assert.throws(()=>director.start(),/not registered/);
  registry.register(stage("campaign-01",1));
  assert.equal(director.continueCampaign().activeStageId,"campaign-01");
  director.dispose();
});
