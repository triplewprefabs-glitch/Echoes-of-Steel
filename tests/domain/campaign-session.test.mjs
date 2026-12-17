import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
async function load(){
  const ctx={Object,Array,Error,TypeError,Number,Math,Set};
  ctx.window=ctx;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/objectives.js",import.meta.url),"utf8"),ctx);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/wave-defense.js",import.meta.url),"utf8"),ctx);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/cooperative-scaling.js",import.meta.url),"utf8"),ctx);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/network-sync.js",import.meta.url),"utf8"),ctx);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/encounter-director.js",import.meta.url),"utf8"),ctx);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/ship-damage-adapter.js",import.meta.url),"utf8"),ctx);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/session.js",import.meta.url),"utf8"),ctx);
  return ctx;
}
function setup(ctx, failLoad=false){
  const calls=[];
  const state={get(){return {mechDefinitionId:"starter"};}};
  const actors={create(d,context){calls.push("actor:"+d.id);const instance={campaignBehaviorConfig:{detectionRange:10,attackRange:2,attackCooldown:1,damage:3,chaseSpeed:2},dispose(){calls.push("actor-instance-dispose:"+d.id);}};return {id:d.id,instance,dispose(){calls.push("actor-dispose:"+d.id);instance.dispose();}};},dispose(){calls.push("factory-dispose");}};
  ctx.MWCampaignSceneSchema={validateStage(){calls.push("validate");}};
  ctx.MWCampaignMechState={create(){return state;}};
  ctx.MWCampaignVisualAdapter={create(){calls.push("factory-create");return actors;}};
  ctx.MWCampaignRuntime={create(opts){ctx.__campaignRuntimeOptions=opts;calls.push("runtime-create");return {
    load(stage){ctx.MWCampaignSceneSchema.validateStage(stage);calls.push("load:"+stage.id); if(failLoad)throw new Error("load failed");opts.actorFactory({id:"neutral"},{});(stage.structureEvents||[]).forEach(event=>opts.onStructureDestroyed(event));return {stageId:stage.id,actors:[],meshes:[{metadata:{sceneObjectId:"ship-core"},position:{x:12,y:4,z:2}},{metadata:{sceneObjectId:"ship-spawn"},position:{x:30,y:8,z:5}}],spawn:{x:1,y:0,z:0}};},
    dispose(){calls.push("runtime-dispose");}
  };}};
  ctx.MWCampaignGameplay={create(opts){ctx.__campaignGameplayOptions=opts;calls.push("gameplay-create:"+opts.stageId);calls.push("defeat-handler:"+typeof opts.onPlayerDefeated);return {
    controller:{},update(dt){calls.push("update:"+dt);},setEnabled(v){calls.push("enabled:"+v);},
    setEnemyAuthority(v){calls.push("enemy-authority:"+v);return v;},
    getNetworkSnapshot(id){return {player:{playerId:id,position:{x:1,y:2,z:0},hp:100,maxHp:100,mode:"mech"},enemies:[]};},
    applyNetworkEnemyState(state){calls.push("network-enemy:"+state.actorId);return true;},
    damageEnemy(id,damage,source){calls.push("host-damage:"+id+":"+damage+":"+source);return {handled:true};},
    damageEnemyPart(id,part,damage,source){calls.push("host-part-damage:"+id+":"+part+":"+damage+":"+source);return {handled:true};},
    createEnemyBehavior(id,config){calls.push("enemy-behavior:"+id);return {dispose(){calls.push("enemy-behavior-dispose:"+id);}};},
    removeEnemyActor(id){calls.push("enemy-remove:"+id);return true;},
    saveForNextStage(){calls.push("save");return {playerMode:"mech"};},dispose(){calls.push("gameplay-dispose");}
  };}};
  return calls;
}
test("campaign session wires stage runtime, actor factory, gameplay and progression",async()=>{
  const ctx=await load(),calls=setup(ctx);
  const progression={completeStage(id){calls.push("complete:"+id);}};
  const session=ctx.MWCampaignSession.create({BABYLON:{},scene:{},stage:{id:"stage-1"},originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},progression,onPlayerDefeated(){}});
  session.update(.016);
  assert.equal(session.saveForNextStage().playerMode,"mech");
  assert.equal(session.completed,false);
  assert.equal(session.completeStage().playerMode,"mech");
  assert.equal(session.completed,true);
  assert.equal(session.completeStage(),false,"a repeated exit/result callback must not complete the same stage twice");
  session.dispose();
  assert.equal(session.active,false);
  assert.deepEqual(calls,["factory-create","runtime-create","validate","load:stage-1","actor:neutral","gameplay-create:stage-1","defeat-handler:function","enabled:true","update:0.016","save","save","complete:stage-1","gameplay-dispose","runtime-dispose","factory-dispose"]);
});

test("campaign session starts anchored common encounters, scales them, and tracks defeat",async()=>{
  const ctx=await load();
  setup(ctx);
  const calls=[];
  let encounterSequence=0;
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},
    stage:{
      id:"common-encounter-stage",
      encounters:{
        spawnPoints:[{id:"west-entry",anchorId:"ship-spawn",offset:{x:2,y:1,z:0}}],
        waves:[{spawnInterval:0,units:[{enemyDefinitionId:"raider",count:1,spawnPointId:"west-entry"}]}]
      }
    },
    cooperativePlayerIds:["pilot-a","pilot-b"],
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    spawnEncounterEnemy(type,meta){calls.push({type,meta});return "encounter-enemy-"+(++encounterSequence);}
  });
  assert.equal(session.getCooperativeScaling().plannedEnemyCount,2);
  assert.equal(session.getEncounterSnapshot().state,"active");
  session.update(.016);
  assert.equal(calls.length,2);
  assert.equal(calls[0].type,"raider");
  assert.equal(calls[0].meta.spawnAnchorId,"ship-spawn");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].meta.spawnPosition)),{x:32,y:9,z:5});
  assert.equal(session.getEncounterSnapshot().alive,2);
  assert.equal(session.reportEncounterEnemyDefeated("encounter-enemy-1"),true);
  assert.equal(session.getEncounterSnapshot().state,"active");
  assert.equal(session.reportEncounterEnemyDefeated("encounter-enemy-2"),true);
  assert.equal(session.getEncounterSnapshot().state,"intermission");
  session.update(.016);
  assert.equal(session.getEncounterSnapshot().wave,2);
  assert.equal(session.getEncounterSnapshot().alive,1);
  assert.equal(session.reportEncounterEnemyDefeated("encounter-enemy-3"),true);
  assert.equal(session.getEncounterSnapshot().state,"victory");
  session.dispose();
});

test("campaign session spawns and despawns common encounters through the runtime actor factory",async()=>{
  const ctx=await load(),calls=setup(ctx);
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},
    stage:{
      id:"runtime-encounter-stage",
      encounters:{
        spawnPoints:[{id:"entry",anchorId:"ship-spawn",offset:{x:1,y:0,z:0}}],
        waves:[{spawnInterval:0,units:[{enemyDefinitionId:"raider",count:1,spawnPointId:"entry"}]}]
      }
    },
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){}
  });
  session.update(.016);
  assert.equal(session.getEncounterSnapshot().alive,1);
  assert.ok(calls.includes("actor:runtime-encounter-stage:encounter:1"));
  assert.ok(calls.includes("enemy-behavior:runtime-encounter-stage:encounter:1"));
  assert.equal(session.reportEncounterEnemyDefeated("runtime-encounter-stage:encounter:1"),true);
  assert.ok(calls.includes("enemy-remove:runtime-encounter-stage:encounter:1"));
  assert.ok(calls.includes("actor-dispose:runtime-encounter-stage:encounter:1"));
  assert.equal(session.getEncounterSnapshot().state,"victory");
  session.dispose();
});

test("campaign session applies host-authoritative pickup claims before granting rewards",async()=>{
  const ctx=await load();
  setup(ctx);
  const rewards=[];
  const authorityRequests=[];
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},stage:{id:"authoritative-pickup-stage"},
    cooperativePlayerIds:["pilot-host","pilot-guest"],
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    claimPickupAuthority(request){
      authorityRequests.push(request);
      return Promise.resolve(session.claimSharedPickup(request.pickupId,request.playerId,request.rewardId));
    },
    onPickup:event=>rewards.push(event)
  });
  const pending=ctx.__campaignGameplayOptions.onPickup({
    actorId:"hidden-part",rewardId:"rare-part",playerId:"pilot-guest"
  });
  assert.equal(typeof pending.then,"function");
  assert.equal(await pending,true);
  assert.equal(authorityRequests.length,1);
  assert.equal(authorityRequests[0].playerId,"pilot-guest");
  assert.equal(rewards.length,1);
  assert.equal(rewards[0].authoritative,true);
  const competingClaim=session.claimSharedPickup("hidden-part","pilot-host","other-part");
  assert.equal(competingClaim.claimed,false);
  assert.equal(session.applySharedPickupClaim({
    stageId:"authoritative-pickup-stage",pickupId:"hidden-part",playerId:"pilot-guest",rewardId:"rare-part"
  }).claimed,true);
  session.dispose();
});

test("campaign pickup defaults to the first configured local player when no resolver is supplied",async()=>{
  const ctx=await load();
  setup(ctx);
  const rewards=[];
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},stage:{id:"local-roster-pickup"},
    cooperativePlayerIds:["pilot-host","pilot-guest"],
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    onPickup:event=>rewards.push(event)
  });
  assert.equal(ctx.__campaignGameplayOptions.onPickup({actorId:"hidden-part",rewardId:"rare-part"}),true);
  assert.equal(rewards[0].playerId,"pilot-host");
  assert.equal(session.claimSharedPickup("hidden-part","pilot-guest","other-part").claimed,false);
  session.dispose();
});

test("campaign session connects its cooperative roster to host state synchronization",async()=>{
  const ctx=await load(),calls=setup(ctx);
  const sent=[];
  const listeners=[];
  const transport={
    subscribe(handler){listeners.push(handler);return ()=>{const i=listeners.indexOf(handler);if(i>=0)listeners.splice(i,1);};},
    send(message){sent.push(message);},
    broadcast(message){sent.push(message);}
  };
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},stage:{id:"network-stage"},
    cooperativePlayerIds:["host","guest"],
    network:{role:"host",sessionId:"network-stage-session",localPlayerId:"host",playerIds:["host","guest"],transport,tickInterval:.01},
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){}
  });
  assert.equal(session.getNetworkSyncSnapshot().role,"host");
  assert.equal(session.getNetworkSnapshot().player.playerId,"host");
  session.update(.02);
  assert.equal(sent.length,1);
  assert.equal(sent[0].type,"world-state");
  assert.equal(sent[0].payload.players[0].playerId,"host");
  assert.ok(calls.includes("enemy-authority:true"));
  session.dispose();
  assert.equal(listeners.length,0);
});

test("campaign host session validates and applies remote enemy damage intents",async()=>{
  const ctx=await load(),calls=setup(ctx);
  let receive;
  const transport={
    subscribe(handler){receive=handler;return ()=>{receive=null;};},
    send(){},
    broadcast(){}
  };
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},stage:{id:"network-combat-stage"},
    cooperativePlayerIds:["host","guest"],
    network:{role:"host",sessionId:"network-combat-session",localPlayerId:"host",playerIds:["host","guest"],transport,tickInterval:.05},
    authorizeCombatIntent:intent=>intent.damage<=20,
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){}
  });
  const message={
    protocol:ctx.MWCampaignNetworkSync.protocol,version:ctx.MWCampaignNetworkSync.version,
    type:"combat-intent",sessionId:"network-combat-session",senderId:"guest",sequence:1,
    payload:{targetType:"enemy-part",actorId:"raider-1",partId:"left-arm",damage:12,hitPosition:{x:2,y:1,z:0}}
  };
  assert.equal(receive(message),true);
  assert.ok(calls.includes("host-part-damage:raider-1:left-arm:12:remote-player:guest"));
  const rejected={...message,sequence:2,payload:{...message.payload,damage:21}};
  assert.equal(receive(rejected),false);
  session.dispose();
  assert.equal(receive,null);
});

test("campaign session cleans up actor factory when stage construction fails",async()=>{
  const ctx=await load(),calls=setup(ctx,true);
  assert.throws(()=>ctx.MWCampaignSession.create({BABYLON:{},scene:{},stage:{id:"broken"},originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){}}),/load failed/);
  assert.ok(calls.includes("factory-dispose"));
});


test("campaign session updates and exposes the optional wave defense lifecycle",async()=>{
  const ctx=await load(),calls=setup(ctx);
  let next=0;
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},stage:{
      id:"defense-ship",
      objectives:[{id:"defend-ship",type:"defend",description:"Protect the allied ship",targetId:"allied-ship-core"}]
    },
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    waveDefense:{baseHealth:50,targetId:"allied-ship-core",waves:[{count:1,spawnInterval:0}]},
    spawnWaveEnemy(type,meta){calls.push("wave-spawn:"+type+":"+meta.wave);return "wave-enemy-"+(++next);}
  });
  assert.equal(session.getObjectiveSnapshot().objectives[0].progress,0);
  assert.equal(session.getWaveDefenseSnapshot().state,"ready");
  assert.equal(session.startWaveDefense(),true);
  session.update(.016);
  assert.equal(session.getWaveDefenseSnapshot().alive,1);
  assert.equal(session.getObjectiveSnapshot().objectives[0].progress,0);
  assert.equal(session.reportWaveEnemyDefeated("wave-enemy-1"),true);
  assert.equal(session.getWaveDefenseSnapshot().state,"victory");
  assert.equal(session.getObjectiveSnapshot().objectives[0].progress,1);
  assert.equal(session.getObjectiveSnapshot().objectives[0].complete,true);
  assert.equal(session.reportWaveEnemyDefeated("wave-enemy-1"),false);
  const updatesBeforeContinue=calls.filter(entry=>entry==="update:0.016").length;
  session.setEnabled(true);
  session.update(.016);
  assert.equal(calls.filter(entry=>entry==="update:0.016").length,updatesBeforeContinue+1);
  assert.ok(calls.includes("enabled:false"));
  assert.ok(calls.includes("enabled:true"));
  session.dispose();
  assert.equal(session.getWaveDefenseSnapshot().state,"disposed");
});

test("campaign session does not complete allied ship defense objective after base defeat",async()=>{
  const ctx=await load();
  const calls=setup(ctx);
  const damageEvents=[];
  const defeatEvents=[];
  const despawned=[];
  let enemySequence=0;
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},
    stage:{
      id:"defense-ship-defeat",
      objectives:[{id:"defend-ship",type:"defend",description:"Protect the allied ship",targetId:"allied-ship-core"}]
    },
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    waveDefense:{baseHealth:10,targetId:"allied-ship-core",waves:[{count:2,spawnInterval:0}]},
    spawnWaveEnemy(){return "breacher-"+(++enemySequence);},
    despawnWaveEnemy(id){despawned.push(id);},
    onBaseDamaged:event=>damageEvents.push(event),
    onDefenseDefeat:event=>defeatEvents.push(event)
  });
  session.startWaveDefense();
  session.update(.016);
  const result=session.waveEnemyReachedBase("breacher-1",10);
  assert.equal(result.health,0);
  assert.equal(session.getWaveDefenseSnapshot().state,"defeat");
  assert.equal(session.getWaveDefenseSnapshot().alive,1);
  assert.equal(session.getObjectiveSnapshot().objectives[0].progress,0);
  assert.equal(session.getObjectiveSnapshot().objectives[0].complete,false);
  assert.equal(damageEvents.length,1);
  assert.equal(damageEvents[0].health,0);
  assert.equal(defeatEvents.length,1);
  assert.equal(defeatEvents[0].state,"defeat");
  assert.deepEqual(JSON.parse(JSON.stringify(session.getDefenseResult())),{
    outcome:"defeat",state:"defeat",wave:1,wavesCompleted:0,totalWaves:1,defeated:0,shipHealth:0,maxShipHealth:10
  });
  const updateCountBeforeDefeat=calls.filter(entry=>entry==="update:0.016").length;
  session.setEnabled(true);
  assert.equal(session.startWaveDefense(),false);
  session.update(.016);
  assert.equal(calls.filter(entry=>entry==="update:0.016").length,updateCountBeforeDefeat);
  assert.ok(calls.includes("enabled:false"));
  session.dispose();
  assert.deepEqual(despawned,["breacher-2"]);
});

test("campaign session reports exact destroyed structure and segment objective ids",async()=>{
  const ctx=await load();
  setup(ctx);
  const forwarded=[];
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},
    stage:{
      id:"destroy-objective",
      objectives:[{id:"destroy-panel",type:"destroy",description:"Destroy the panel",targetId:"wall--panel-a"}],
      structureEvents:[
        {id:"wall--panel-a",structureId:"wall",segmentId:"panel-a"},
        {id:"wall",structureId:"wall",segmentId:null}
      ]
    },
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    onStructureDestroyed:event=>forwarded.push(event)
  });
  const objective=session.getObjectiveSnapshot().objectives[0];
  assert.equal(objective.progress,1);
  assert.equal(objective.complete,true);
  assert.deepEqual(forwarded.map(event=>event.id),["wall--panel-a","wall"]);
  session.dispose();
});



test("campaign session starts wave defense from the stage definition without a runtime override",async()=>{
  const ctx=await load();
  setup(ctx);
  let next=0;
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},
    stage:{
      id:"ship-defense-declarative",
      objectives:[{id:"defend-core",type:"defend",description:"Protect the ship",targetId:"ship-core"}],
      waveDefense:{
        targetId:"ship-core",baseHealth:40,
        sectors:[{id:"core",targetId:"ship-core"}],
        spawnPoints:[{id:"front",lane:"front",anchorId:"ship-spawn",offset:{x:1,y:2,z:3}}],
        waves:[{units:[{type:"sphere-drone",count:2,spawnLane:"front",targetSector:"core"}],spawnInterval:0}]
      }
    },
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    spawnWaveEnemy(type,meta){assert.deepEqual(JSON.parse(JSON.stringify(meta.spawnPosition)),{x:31,y:10,z:8});assert.deepEqual(JSON.parse(JSON.stringify(meta.targetPosition)),{x:12,y:4,z:2});return "stage-wave-"+(++next);}
  });
  assert.equal(session.getWaveDefenseSnapshot().state,"ready");
  assert.equal(session.startWaveDefense(),true);
  session.update(.016);
  assert.equal(session.getWaveDefenseSnapshot().alive,2);
  assert.equal(session.reportWaveEnemyDefeated("stage-wave-1"),true);
  assert.equal(session.reportWaveEnemyDefeated("stage-wave-2"),true);
  assert.equal(session.getWaveDefenseSnapshot().state,"victory");
  assert.equal(session.getObjectiveSnapshot().objectives[0].complete,true);
  session.dispose();
});

test("campaign session forwards base damage into progressive allied ship visual stages",async()=>{
  const ctx=await load();
  setup(ctx);
  let next=0;
  const stages=[];
  const applied=[];
  const session=ctx.MWCampaignSession.create({
    BABYLON:{},scene:{},stage:{id:"ship-damage-integration"},
    originalMech:{mechDefinitionId:"starter",loadout:{}},mechState:{},resolveMechStats(){},
    waveDefense:{baseHealth:100,waves:[{count:4,spawnInterval:0}]},
    spawnWaveEnemy(){return "attacker-"+(++next);},
    onShipDamageStage:stage=>stages.push(stage.id),
    applyShipDamageVisualStage:stage=>applied.push(stage.effects.slice())
  });
  session.startWaveDefense();
  session.update(.016);
  for(let i=1;i<=4;i++) session.waveEnemyReachedBase("attacker-"+i,25);
  assert.deepEqual(stages,["damaged","critical","severe","destroyed"]);
  assert.deepEqual(applied.map(e=>e.join(",")),[
    "impact-marks,darkened-hull",
    "impact-marks,darkened-hull,smoke",
    "impact-marks,darkened-hull,smoke,fire",
    "wreckage,fire,smoke"
  ]);
  assert.equal(session.getShipDamageSnapshot().ratio,0);
  assert.equal(session.getShipDamageSnapshot().id,"destroyed");
  session.dispose();
});


test("campaign session repairs sectors authoritatively and retains shared effects until every sector is repaired", async () => {
  const ctx = await load();
  setup(ctx);
  const availability = [];
  const session = ctx.MWCampaignSession.create({
    BABYLON: {}, scene: {},
    stage: { id: "sector-repair-stage" },
    originalMech: { mechDefinitionId: "starter", loadout: {} },
    mechState: {}, resolveMechStats() {},
    spawnWaveEnemy() { return null; },
    waveDefense: {
      baseHealth: 50,
      targetId: "ship-core",
      waves: [{ count: 1, spawnInterval: 0 }],
      sectors: [
        { id: "left-engine", targetId: "ship-core", maxHealth: 10, health: 0, consequences: ["reduce-mobility"] },
        { id: "right-engine", targetId: "ship-core", maxHealth: 10, health: 0, consequences: ["reduce-mobility"] }
      ]
    },
    onDefenseSupportAvailability: event => availability.push(event.available)
  });
  assert.deepEqual(session.getDefenseConsequences(), ["reduce-mobility"]);
  assert.equal(session.repairShipSector("left-engine", 10).stage, "intact");
  assert.deepEqual(session.getDefenseConsequences(), ["reduce-mobility"]);
  assert.equal(session.repairShipSector("right-engine", 10).stage, "intact");
  assert.deepEqual(session.getDefenseConsequences(), []);
  assert.equal(session.repairShipSector("unknown", 10), null);
  session.dispose();
});

test("network clients cannot directly repair authoritative ship sectors", async () => {
  const ctx = await load();
  setup(ctx);
  const transport = { subscribe() { return () => {}; }, send() {}, broadcast() {} };
  const session = ctx.MWCampaignSession.create({
    BABYLON: {}, scene: {}, stage: { id: "client-sector-repair" },
    cooperativePlayerIds: ["host", "guest"],
    network: { role: "client", sessionId: "repair-session", localPlayerId: "guest", hostPlayerId: "host",
      playerIds: ["host", "guest"], transport, tickInterval: 0.05 },
    originalMech: { mechDefinitionId: "starter", loadout: {} },
    mechState: {}, resolveMechStats() {},
    spawnWaveEnemy() { return null; },
    waveDefense: {
      baseHealth: 50, targetId: "ship-core", waves: [{ count: 1, spawnInterval: 0 }],
      sectors: [{ id: "engine", targetId: "ship-core", maxHealth: 10, health: 0 }]
    }
  });
  assert.equal(session.repairShipSector("engine", 10), null);
  assert.equal(session.getShipDamageSnapshot().sectors[0].health, 0);
  session.dispose();
});

test("campaign boss encounter keeps exactly three metallic worms in co-op and waits for all defeats", async () => {
  const ctx = await load();
  setup(ctx);
  const spawned = [];
  const despawned = [];
  const players = Array.from({ length: 8 }, (_, index) => "pilot-" + (index + 1));
  const session = ctx.MWCampaignSession.create({
    BABYLON: {}, scene: {},
    stage: {
      id: "mission-7-worm-bosses",
      objectives: [{ id: "lava-gate", type: "destroy", targetId: "lava-gate", description: "Open the lava route", count: 1 }],
      bossEncounter: { triggerObjectiveId: "lava-gate" },
      encounters: {
        autoStart: false,
        spawnPoints: [{ id: "worm-entry", anchorId: "ship-spawn", offset: { x: 0, y: 0, z: 0 } }],
        waves: [{ units: [{
          enemyDefinitionId: "giant-metallic-worm",
          count: 3,
          spawnPointId: "worm-entry",
          scaleWithCoop: false
        }] }]
      }
    },
    cooperativePlayerIds: players,
    originalMech: { mechDefinitionId: "starter", loadout: {} },
    mechState: {}, resolveMechStats() {},
    spawnEncounterEnemy(definitionId, meta) {
      const id = "metal-worm-" + (spawned.length + 1);
      spawned.push({ id, definitionId, meta });
      return id;
    },
    despawnEncounterEnemy(id) { despawned.push(id); }
  });
  ctx.__campaignRuntimeOptions.onStructureDestroyed({ id: "lava-gate" });
  assert.equal(session.getBossEncounterSnapshot().started, true);
  session.update(0.016);
  assert.equal(spawned.length, 3);
  assert.ok(spawned.every(actor => actor.definitionId === "giant-metallic-worm"));
  assert.equal(session.getCooperativeScaling().plannedEnemyCount, 0,
    "fixed-count boss actors must not inflate the co-op ordinary-enemy budget");
  assert.equal(session.getEncounterSnapshot().alive, 3);
  assert.equal(session.reportEncounterEnemyDefeated("metal-worm-1"), true);
  assert.equal(session.getEncounterSnapshot().state, "active");
  assert.equal(session.reportEncounterEnemyDefeated("metal-worm-2"), true);
  assert.equal(session.getEncounterSnapshot().state, "active");
  assert.equal(session.reportEncounterEnemyDefeated("metal-worm-3"), true);
  assert.equal(session.getEncounterSnapshot().state, "victory");
  assert.deepEqual(despawned, ["metal-worm-1", "metal-worm-2", "metal-worm-3"]);
  session.dispose();
});

test("campaign boss encounter waits for its objective trigger and then starts exactly once", async () => {
  const ctx = await load();
  const calls = setup(ctx);
  const session = ctx.MWCampaignSession.create({
    BABYLON: {}, scene: {},
    stage: {
      id: "boss-trigger-stage",
      objectives: [{ id: "reactor-core", type: "destroy", targetId: "reactor-core", description: "Destroy the reactor", count: 1 }],
      bossEncounter: { triggerObjectiveId: "reactor-core" },
      encounters: {
        autoStart: false,
        spawnPoints: [{ id: "boss-entry", anchorId: "ship-spawn", offset: { x: 0, y: 0, z: 0 } }],
        waves: [{ units: [{ enemyDefinitionId: "final-boss", count: 1, spawnPointId: "boss-entry" }] }]
      }
    },
    originalMech: { mechDefinitionId: "starter", loadout: {} },
    mechState: {}, resolveMechStats() {}
  });
  assert.equal(session.getBossEncounterSnapshot().started, false);
  assert.equal(session.startEncounters(), false);
  ctx.__campaignRuntimeOptions.onStructureDestroyed({ id: "reactor-core" });
  assert.equal(session.getObjectiveSnapshot().objectives[0].complete, true);
  assert.equal(session.getBossEncounterSnapshot().started, true);
  assert.equal(session.getEncounterSnapshot().state, "active");
  session.update(0.016);
  const bossActorId = "boss-trigger-stage:encounter:1";
  assert.equal(calls.includes("actor:" + bossActorId), true);
  assert.equal(calls.includes("enemy-behavior:" + bossActorId), true);
  assert.equal(session.getEncounterSnapshot().alive, 1);
  assert.equal(session.startEncounters(), false);
  assert.equal(session.reportEncounterEnemyDefeated(bossActorId), true);
  assert.equal(session.getEncounterSnapshot().state, "victory");
  assert.equal(session.getEncounterSnapshot().defeated, 1);
  assert.equal(calls.includes("enemy-remove:" + bossActorId), true);
  assert.equal(calls.includes("actor-dispose:" + bossActorId), true);
  assert.equal(session.reportEncounterEnemyDefeated(bossActorId), false,
    "a defeated campaign boss cannot be counted twice");
  session.dispose();
});

test("campaign session connects gameplay destruction events to boss encounter completion exactly once", async () => {
  const ctx = await load();
  setup(ctx);
  const spawned = [];
  const despawned = [];
  const session = ctx.MWCampaignSession.create({
    BABYLON: {}, scene: {},
    stage: {
      id: "worm-session-integration",
      objectives: [{
        id: "lava-gate", type: "destroy", targetId: "lava-gate",
        description: "Open the lava route", count: 1
      }],
      bossEncounter: { triggerObjectiveId: "lava-gate" },
      encounters: {
        autoStart: false,
        spawnPoints: [{ id: "entry", anchorId: "ship-spawn", offset: { x: 0, y: 0, z: 0 } }],
        waves: [{ units: [{
          enemyDefinitionId: "giant-metallic-worm",
          count: 3,
          scaleWithCoop: false,
          spawnPointId: "entry"
        }] }]
      }
    },
    cooperativePlayerIds: ["host", "guest"],
    originalMech: { mechDefinitionId: "starter", loadout: {} },
    mechState: {}, resolveMechStats() {},
    spawnEncounterEnemy(definitionId) {
      const id = "worm-" + (spawned.length + 1);
      spawned.push({ id, definitionId });
      return id;
    },
    despawnEncounterEnemy(id) { despawned.push(id); }
  });

  ctx.__campaignRuntimeOptions.onStructureDestroyed({ id: "lava-gate" });
  session.update(0.016);
  assert.deepEqual(spawned.map(item => item.id), ["worm-1", "worm-2", "worm-3"]);

  const onEnemyDestroyed = ctx.__campaignGameplayOptions.onEnemyDestroyed;
  assert.equal(typeof onEnemyDestroyed, "function");
  onEnemyDestroyed({ actorId: "worm-1" });
  assert.equal(session.getEncounterSnapshot().state, "active");
  assert.equal(session.getEncounterSnapshot().defeated, 1);
  onEnemyDestroyed({ actorId: "worm-1" });
  assert.equal(session.getEncounterSnapshot().defeated, 1,
    "duplicate destruction callbacks must not count the same worm twice");
  onEnemyDestroyed({ actorId: "worm-2" });
  assert.equal(session.getEncounterSnapshot().state, "active");
  onEnemyDestroyed({ actorId: "worm-3" });

  assert.equal(session.getEncounterSnapshot().state, "victory");
  assert.equal(session.getEncounterSnapshot().defeated, 3);
  assert.deepEqual(despawned, ["worm-1", "worm-2", "worm-3"]);
  session.dispose();
});

