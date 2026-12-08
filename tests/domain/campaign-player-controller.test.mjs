import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
function storage() { const map = new Map(); return { getItem:k=>map.get(k)||null, setItem:(k,v)=>map.set(k,v), removeItem:k=>map.delete(k), map }; }
async function load() {
  const ctx = { Object, Array, JSON, Error, TypeError, Number, String, Set, Map };
  ctx.window = ctx;
  for (const file of ["mech-state.js", "player-controller.js"]) {
    vm.runInNewContext(await readFile(new URL("../../src/campaign/" + file, import.meta.url), "utf8"), ctx);
  }
  return ctx;
}
const loadout = { bodyType:"biped", headId:"h", rightArmId:"r", leftArmId:"l" };
test("campaign controller owns a separate rig and routes input/steps without touching training state", async () => {
  const ctx=await load(), store=storage(), calls=[];
  const state=ctx.MWCampaignMechState.create({storage:store,originalMech:{mechDefinitionId:"starter",loadout}});
  const pilot={id:"pilot"};
  const controller=ctx.MWCampaignPlayerController.create({mechState:state,pilot,originalMech:{mechDefinitionId:"starter",loadout},actors:{
    wreck:{pilotable:true,mechDefinitionId:"abandoned-spider",loadout,instance:{id:"wreck",hp:70,maxHp:100,loadout}}
  },adapters:{
    spawnOriginal(def){return {id:"original",...def,hp:90,maxHp:100};},
    transferControl(e){calls.push(e.toMode+":"+((e.to&&e.to.id)||"pilot"));},
    driveMech(rig,input){calls.push("mech:"+input.axis);},
    drivePilot(_pilot,input){calls.push("pilot:"+input.axis);},
    stepMech(_rig,dt){calls.push("step-mech:"+dt);},
    stepPilot(_p,dt){calls.push("step-pilot:"+dt);}
  }});
  assert.equal(controller.initialize().mechDefinitionId,"starter");
  controller.enterMech("wreck");
  controller.applyInput({axis:1}); controller.step(0.016);
  assert.equal(controller.getSnapshot().source,"abandoned");
  controller.saveForNextStage();
  assert.equal(state.get().hp,70);
  controller.exitMech();
  controller.applyInput({axis:-1}); controller.step(0.02);
  assert.equal(calls.includes("mech:1"),true);
  assert.equal(calls.includes("pilot:-1"),true);
  assert.equal(calls.includes("step-pilot:0.02"),true);
  const next=ctx.MWCampaignMechState.create({storage:store});
  const restored=next.begin();
  assert.equal(restored.mechDefinitionId,"abandoned-spider");
  assert.deepEqual(JSON.parse(JSON.stringify(restored.loadout)),loadout);
  assert.equal(restored.hp,70);
  assert.equal(restored.maxHp,100);
  assert.equal(restored.source,"abandoned");
  assert.equal(restored.sourceActorId,"wreck");
  assert.equal(restored.playerMode,"pilot");
  assert.equal(store.map.has("metal-warriors.garage"),false);
});
test("failed control transfer rolls back and keeps the previous campaign rig active", async () => {
  const ctx=await load(), state=ctx.MWCampaignMechState.create({originalMech:{mechDefinitionId:"starter",loadout}});
  let fail=false;
  const controller=ctx.MWCampaignPlayerController.create({mechState:state,originalMech:{mechDefinitionId:"starter",loadout},actors:{
    wreck:{pilotable:true,mechDefinitionId:"wreck-mech",loadout,instance:{id:"wreck",loadout}}
  },adapters:{
    spawnOriginal(def){return {id:"original",...def};},
    transferControl(e){if(fail && e.toMode==="mech" && e.meta.action==="enter") throw new Error("adapter failure");}
  }});
  controller.initialize();
  const original=controller.activeRig;
  fail=true;
  assert.throws(()=>controller.enterMech("wreck"),/adapter failure/);
  assert.equal(controller.activeRig,original);
  assert.equal(controller.getSnapshot().mechDefinitionId,"starter");
});
test("controller rejects invalid actors and invalid time steps", async () => {
  const ctx=await load(), state=ctx.MWCampaignMechState.create({originalMech:{mechDefinitionId:"starter",loadout}});
  const c=ctx.MWCampaignPlayerController.create({mechState:state,actors:{bad:{pilotable:false}},adapters:{
    spawnOriginal(d){return {...d};},transferControl(){}
  }});
  c.initialize();
  assert.throws(()=>c.enterMech("bad"),/not available or pilotable/);
  assert.throws(()=>c.step(-1),/non-negative/);
});
test("campaign mech state migrates v1 records and preserves vitals", async () => {
  const ctx=await load(), store=storage();
  store.setItem("metal-warriors.campaign-mech",JSON.stringify({version:1,mechDefinitionId:"old",loadout,source:"abandoned",sourceActorId:"old-wreck"}));
  const state=ctx.MWCampaignMechState.create({storage:store});
  assert.equal(state.begin().version,2);
  state.updateVitals(40,100);
  const restored=ctx.MWCampaignMechState.create({storage:store}).begin();
  assert.equal(restored.hp,40); assert.equal(restored.maxHp,100);
});

test("campaign stage continuation restores pilot mode when the previous stage ended on foot", async () => {
  const ctx=await load(), store=storage();
  const original={mechDefinitionId:"starter",loadout};
  const firstState=ctx.MWCampaignMechState.create({storage:store,originalMech:original});
  const first=ctx.MWCampaignPlayerController.create({mechState:firstState,originalMech:original,adapters:{
    spawnOriginal(def){return {id:"original",...def,hp:75,maxHp:100};},
    transferControl(){}
  }});
  first.initialize();
  first.exitMech();
  assert.equal(firstState.get().playerMode,"pilot");
  const nextState=ctx.MWCampaignMechState.create({storage:store});
  const next=ctx.MWCampaignPlayerController.create({mechState:nextState,adapters:{
    transferControl(){}
  }});
  assert.equal(next.initialize().mode,"pilot");
  assert.equal(next.getSnapshot().isPiloting,false);
  assert.equal(nextState.get().mechDefinitionId,"starter");
});


test("campaign mech restoration keeps abandoned identity, complete loadout, HP and pilot mode across a new session", async () => {
  const ctx = await load(), store = storage();
  const original = { mechDefinitionId: "starter", loadout: { bodyType: "biped", headId: "starter-head" } };
  const firstState = ctx.MWCampaignMechState.create({ storage: store, originalMech: original });
  const first = ctx.MWCampaignPlayerController.create({
    mechState: firstState, originalMech: original,
    actors: { wreck: { pilotable: true, mechDefinitionId: "heavy-walker",
      loadout: { bodyType: "heavy", headId: "armor-head", rightArmId: "cannon", leftArmId: "shield" },
      instance: { id: "wreck", hp: 43, maxHp: 120 } } },
    adapters: {
      spawnOriginal(saved) { return { id: "restored", ...saved, hp: saved.hp, maxHp: saved.maxHp }; },
      transferControl() {}
    }
  });
  first.initialize();
  first.enterMech("wreck");
  first.activeRig.hp = 31;
  first.saveForNextStage();
  first.exitMech();
  const secondState = ctx.MWCampaignMechState.create({ storage: store });
  let spawned = null;
  const second = ctx.MWCampaignPlayerController.create({
    mechState: secondState,
    adapters: {
      spawnOriginal(saved) { spawned = saved; return { id: "next-stage-rig", ...saved }; },
      transferControl() {}
    }
  });
  const restored = second.initialize();
  assert.equal(restored.mode, "pilot");
  assert.equal(restored.isPiloting, false);
  assert.ok(spawned, "the abandoned mech must be restored as a parked rig while the pilot starts on foot");
  assert.notEqual(second.parkedRig, spawned, "the adapter input descriptor and spawned rig are distinct objects");
  assert.equal(second.parkedRig.id, "next-stage-rig");
  assert.equal(second.parkedRig.mechDefinitionId, "heavy-walker");
  assert.equal(spawned.mechDefinitionId, "heavy-walker");
  assert.deepEqual(JSON.parse(JSON.stringify(spawned.loadout)), {
    bodyType: "heavy", headId: "armor-head", rightArmId: "cannon", leftArmId: "shield"
  });
  assert.equal(spawned.hp, 31);
  assert.equal(spawned.maxHp, 120);
  assert.equal(spawned.source, "abandoned");
  assert.equal(spawned.sourceActorId, "wreck");
  assert.equal(secondState.get().playerMode, "pilot");
});
