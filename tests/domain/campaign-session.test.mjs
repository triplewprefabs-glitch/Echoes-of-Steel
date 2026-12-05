import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
async function load(){
  const ctx={Object,Array,Error,TypeError,Number};
  ctx.window=ctx;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/session.js",import.meta.url),"utf8"),ctx);
  return ctx;
}
function setup(ctx, failLoad=false){
  const calls=[];
  const state={get(){return {mechDefinitionId:"starter"};}};
  const actors={create(d){calls.push("actor:"+d.id);return {id:d.id,dispose(){calls.push("actor-dispose:"+d.id);}};},dispose(){calls.push("factory-dispose");}};
  ctx.MWCampaignSceneSchema={validateStage(){calls.push("validate");}};
  ctx.MWCampaignMechState={create(){return state;}};
  ctx.MWCampaignVisualAdapter={create(){calls.push("factory-create");return actors;}};
  ctx.MWCampaignRuntime={create(opts){calls.push("runtime-create");return {
    load(stage){ctx.MWCampaignSceneSchema.validateStage(stage);calls.push("load:"+stage.id); if(failLoad)throw new Error("load failed");opts.actorFactory({id:"neutral"},{});return {stageId:stage.id,actors:[],meshes:[],spawn:{x:1,y:0,z:0}};},
    dispose(){calls.push("runtime-dispose");}
  };}};
  ctx.MWCampaignGameplay={create(opts){calls.push("gameplay-create:"+opts.stageId);return {
    controller:{},update(dt){calls.push("update:"+dt);},setEnabled(v){calls.push("enabled:"+v);},
    saveForNextStage(){calls.push("save");return {playerMode:"mech"};},dispose(){calls.push("gameplay-dispose");}
  };}};
  return calls;
}
test("campaign session wires stage runtime, actor factory, gameplay and progression",async()=>{
  const ctx=await load(),calls=setup(ctx);
  const progression={completeStage(id){calls.push("complete:"+id);}};
  const session=ctx.MWCampaignSession.create({BABYLON:{},scene:{},stage:{id:"stage-1"},originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},progression});
  session.update(.016);
  assert.equal(session.saveForNextStage().playerMode,"mech");
  session.completeStage();
  session.dispose();
  assert.equal(session.active,false);
  assert.deepEqual(calls,["factory-create","runtime-create","validate","load:stage-1","actor:neutral","gameplay-create:stage-1","enabled:true","update:0.016","save","save","complete:stage-1","save","gameplay-dispose","runtime-dispose","factory-dispose"]);
});
test("campaign session cleans up actor factory when stage construction fails",async()=>{
  const ctx=await load(),calls=setup(ctx,true);
  assert.throws(()=>ctx.MWCampaignSession.create({BABYLON:{},scene:{},stage:{id:"broken"},originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){}}),/load failed/);
  assert.ok(calls.includes("factory-dispose"));
});
