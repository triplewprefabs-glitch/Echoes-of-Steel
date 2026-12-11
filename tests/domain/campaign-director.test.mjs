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
function stage(id, referenceImage, overrides = {}){
  return {version:1,id,title:"Fase "+referenceImage,mode:"side-2.5d",referenceImage,
    bounds:{width:20,height:8,depth:6},spawn:{x:0,y:1,z:0},exit:{x:18,y:1,z:0},
    geometry:[{id:"calibrated-floor",kind:"platform",position:{x:10,y:0,z:0},
      size:{width:20,height:1,depth:6},collidable:true}],actors:[{id:"campaign-pickup",kind:"pickup",position:{x:17,y:1,z:0},rewardId:"campaign-reward"}],...overrides};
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
    calls.push("create:"+map.id+":"+context.newCampaign+":"+String(context.previousStageId));
    return {update(dt){calls.push("update:"+dt);},saveForNextStage(){calls.push("save:"+map.id);},
      completeStage(){calls.push("save:"+map.id);progression.completeStage(map.id);calls.push("complete:"+map.id);},
      dispose(){calls.push("dispose:"+map.id);}};
  }});
  assert.equal(director.getSnapshot().stages[0].status,"available");
  assert.equal(director.getSnapshot().stages[0].playable,true);
  assert.equal(director.getSnapshot().stages[0].readinessStatus,"playable");
  assert.deepEqual(Array.from(director.getSnapshot().stages[0].missing),[]);
  assert.equal(director.start().activeStageId,"campaign-01");
  director.update(.016);
  assert.equal(director.completeCurrent().activeStageId,"campaign-02");
  assert.equal(director.getSnapshot().progress.completed[0],"campaign-01");
  director.exit();
  assert.equal(director.getSnapshot().active,false);
  assert.equal(director.getSnapshot().progress.currentStageId,"campaign-02");
  assert.deepEqual(calls,["create:campaign-01:true:null","update:0.016","save:campaign-01","complete:campaign-01","dispose:campaign-01","create:campaign-02:false:campaign-01","save:campaign-02","dispose:campaign-02"]);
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

test("director emits a stage completion summary before starting the next stage", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1)); registry.register(stage("campaign-02", 2));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  const events = [];
  const director = ctx.MWCampaignDirector.create({ registry, progression,
    createSession(map) { return { update() {}, dispose() {}, saveForNextStage() {} }; },
    onStageCompleted(map, snapshot, result) { events.push({ id: map.id, active: snapshot.active, result }); }
  });
  director.start();
  const snapshot = director.completeCurrent();
  assert.equal(events.length, 1);
  assert.equal(events[0].id, "campaign-01");
  assert.equal(events[0].result.completedCount, 1);
  assert.equal(events[0].result.totalStages, 2);
  assert.equal(events[0].result.nextStageId, "campaign-02");
  assert.equal(events[0].result.campaignComplete, false);
  assert.equal(snapshot.activeStageId, "campaign-02");
  director.completeCurrent();
  assert.equal(events[1].result.campaignComplete, true);
  assert.equal(events[1].result.completedCount, 2);
  director.dispose();
});

test("director completes a stage automatically after its session reports the exit reached", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1)); registry.register(stage("campaign-02", 2));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  let reached = false;
  const director = ctx.MWCampaignDirector.create({ registry, progression, createSession(map) {
    return { update() { if (map.id === "campaign-01") reached = true; }, isExitReached() { return reached; }, dispose() {}, saveForNextStage() {} };
  }});
  director.start();
  director.update(0.016);
  assert.equal(director.getSnapshot().progress.completed[0], "campaign-01");
  assert.equal(director.activeStageId, "campaign-02");
  director.dispose();
});


test("director restarts the active stage without resetting campaign progression and clears checkpoint",async()=>{
  const ctx=await load(),registry=ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01",1)); registry.register(stage("campaign-02",2));
  const progression=ctx.MWCampaignProgression.create({stageIds:registry.ids(),storage:memoryStorage()});
  const calls=[];
  let serial=0;
  const director=ctx.MWCampaignDirector.create({registry,progression,createSession(){
    const id=++serial;
    return {update(){},dispose(){calls.push("dispose:"+id);},clearCheckpoint(){calls.push("clear:"+id);}};
  }});
  director.start();
  const before=director.getSnapshot().progress;
  assert.equal(director.restartCurrent().activeStageId,"campaign-01");
  assert.deepEqual(director.getSnapshot().progress.completed,before.completed);
  assert.equal(serial,2);
  assert.deepEqual(calls,["clear:1","dispose:1"]);
  director.dispose();
});


test("director wires result actions to retry the active stage or return to the campaign menu", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  const calls = [];
  let sessionNumber = 0;
  const director = ctx.MWCampaignDirector.create({
    registry, progression,
    createSession(map, lifecycle) {
      const id = ++sessionNumber;
      calls.push("create:" + id + ":" + map.id);
      return {
        update() {},
        dispose() { calls.push("dispose:" + id); },
        clearCheckpoint() { calls.push("clear:" + id); },
        retry: lifecycle.retryCurrent,
        returnToMenu: lifecycle.returnToCampaignMenu
      };
    },
    onReturnToCampaignMenu(map, snapshot, result) {
      calls.push("menu:" + map.id + ":" + result.outcome + ":" + snapshot.active);
    }
  });
  director.start();
  const progressBefore = director.getSnapshot().progress;
  director.session.retry();
  assert.equal(director.activeStageId, "campaign-01");
  assert.equal(sessionNumber, 2);
  assert.deepEqual(director.getSnapshot().progress.completed, progressBefore.completed);
  assert.ok(calls.includes("clear:1"));
  assert.ok(calls.includes("dispose:1"));
  director.session.returnToMenu({ outcome: "defeat" });
  assert.equal(director.getSnapshot().active, false);
  assert.ok(calls.includes("menu:campaign-01:defeat:false"));
  director.dispose();
});


test("director saves mech once and passes the completed stage into the next session", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1)); registry.register(stage("campaign-02", 2));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  const contexts = [], calls = [];
  const director = ctx.MWCampaignDirector.create({
    registry, progression,
    createSession(map, lifecycle) {
      contexts.push({ stageId: map.id, previousStageId: lifecycle.previousStageId });
      return {
        update() {},
        dispose() {},
        saveForNextStage() { calls.push("save:" + map.id); },
        completeStage() {
          this.saveForNextStage();
          progression.completeStage(map.id);
        }
      };
    }
  });
  director.start();
  director.completeCurrent();
  assert.deepEqual(contexts, [
    { stageId: "campaign-01", previousStageId: null },
    { stageId: "campaign-02", previousStageId: "campaign-01" }
  ]);
  assert.deepEqual(calls, ["save:campaign-01"]);
  director.dispose();
});


test("director refuses to start an uncalibrated stage without marking campaign started", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1, { geometry: [] }));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  const blocked = [];
  const director = ctx.MWCampaignDirector.create({
    registry, progression,
    createSession() { throw new Error("blocked stage must not create a session"); },
    onStageBlocked(map, readiness) { blocked.push({ id: map.id, missing: Array.from(readiness.missing) }); }
  });
  assert.throws(() => director.start(), /blocked until calibrated: calibrated-3d-geometry/);
  assert.equal(progression.getSnapshot().started, false);
  assert.equal(director.getSnapshot().active, false);
  assert.deepEqual(blocked, [{ id: "campaign-01", missing: ["calibrated-3d-geometry"] }]);
});

test("director stops before creating the next session when the next stage is uncalibrated", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1));
  registry.register(stage("campaign-02", 2, { geometry: [] }));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  const created = [], blocked = [];
  const director = ctx.MWCampaignDirector.create({
    registry, progression,
    createSession(map) {
      created.push(map.id);
      return { update() {}, dispose() {}, saveForNextStage() {}, completeStage() { progression.completeStage(map.id); } };
    },
    onStageBlocked(map, readiness) { blocked.push({ id: map.id, status: readiness.status }); }
  });
  director.start();
  const snapshot = director.completeCurrent();
  assert.deepEqual(created, ["campaign-01"]);
  assert.equal(snapshot.active, false);
  assert.equal(snapshot.progress.currentStageId, "campaign-02");
  assert.deepEqual(blocked, [{ id: "campaign-02", status: "blocked" }]);
  assert.throws(() => director.continueCampaign(), /blocked until calibrated/);
  director.dispose();
});


test("director passes the cooperative roster into sessions and forwards roster changes", async () => {
  const ctx = await load(), registry = ctx.MWCampaignStageRegistry.create();
  registry.register(stage("campaign-01", 1));
  const progression = ctx.MWCampaignProgression.create({ stageIds: registry.ids(), storage: memoryStorage() });
  const observed = [];
  const director = ctx.MWCampaignDirector.create({
    registry, progression, cooperativePlayerIds: ["pilot-a", "pilot-b"],
    createSession(map, lifecycle) {
      observed.push(lifecycle.cooperativePlayerIds);
      let roster = lifecycle.cooperativePlayerIds.slice();
      return {
        update() {}, dispose() {}, saveForNextStage() {},
        setCooperativePlayers(players) { roster = players.slice(); observed.push(roster); },
        getRoster() { return roster.slice(); }
      };
    }
  });
  director.start();
  assert.deepEqual(Array.from(observed[0]), ["pilot-a", "pilot-b"]);
  const snapshot = director.setCooperativePlayers(["pilot-a", "pilot-b", "pilot-c"]);
  assert.equal(snapshot.playerCount, 3);
  assert.deepEqual(Array.from(director.session.getRoster()), ["pilot-a", "pilot-b", "pilot-c"]);
  assert.throws(() => director.setCooperativePlayers(["pilot-a", "pilot-a"]), /unique/);
  assert.throws(() => director.setCooperativePlayers([]), /1 to 8/);
  director.dispose();
});
