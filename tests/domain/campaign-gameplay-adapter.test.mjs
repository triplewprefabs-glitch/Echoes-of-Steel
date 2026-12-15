import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import * as Babylon from "@babylonjs/core";

class Vector3 {
  constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
  set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}
  copyFrom(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;}
  clone(){return new Vector3(this.x,this.y,this.z);}
  static Zero(){return new Vector3();}
}
class FakeNode {
  constructor(name){this.name=name;this.position=new Vector3();this.scaling=new Vector3(1,1,1);this.enabled=true;this.children=[];}
  setEnabled(v){this.enabled=v;}
  isEnabled(){return this.enabled;}
  getAbsolutePosition(){
    const p=this.position.clone();
    let parent=this.parent;
    while(parent){if(parent.position){p.x+=parent.position.x;p.y+=parent.position.y;p.z+=parent.position.z;}parent=parent.parent;}
    return p;
  }
  setParent(parent){
    const world=this.getAbsolutePosition();
    this.parent=parent;
    if(!parent)this.position.copyFrom(world);
  }
  dispose(){this.disposed=true;}
}
class FakeMesh extends FakeNode {
  constructor(name){super(name);this.checkCollisions=false;this.ellipsoid=new Vector3(.4,.9,.3);}
  moveWithCollisions(v){this.position.x+=v.x;this.position.y+=v.y;this.position.z+=v.z;}
  isDisposed(){return !!this.disposed;}
}
const B={
  Vector3,
  MeshBuilder:{
    CreateBox:(n,options)=>{const mesh=new FakeMesh(n);mesh.geometryOptions=options||{};return mesh;},
    CreateSphere:(n,options)=>{const mesh=new FakeMesh(n);mesh.geometryOptions=options||{};return mesh;}
  },
  TransformNode:FakeNode,
  StandardMaterial:class {constructor(name){this.name=name;}},
  Color3:class {constructor(r,g,b){this.r=r;this.g=g;this.b=b;} static FromHexString(){return new this(0,1,1);}},
  Ray:class {constructor(origin,direction,length){Object.assign(this,{origin,direction,length});}}
};
async function load(engine = B) {
  const listeners={};
  const context={Object,Array,JSON,Error,TypeError,Number,String,Math,Map,Set,BABYLON:engine,
    addEventListener:(n,fn)=>{(listeners[n]||(listeners[n]=[])).push(fn);},
    removeEventListener:(n,fn)=>{listeners[n]=(listeners[n]||[]).filter(x=>x!==fn);},
    dispatch:(n,e)=>{(listeners[n]||[]).forEach(fn=>fn(e));}, listeners};
  context.window=context;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/player-controller.js",import.meta.url),"utf8"),context);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/gameplay-adapter.js",import.meta.url),"utf8"),context);
  vm.runInNewContext(await readFile(new URL("../../src/campaign/enemy-behavior.js",import.meta.url),"utf8"),context);
  return context;
}
function setup(ctx, campaignRuntime, configureActors, callbacks, engine = B, engineScene = null) {
  const scene=engineScene || {collisionsEnabled:false,pickWithRay:()=>campaignRuntime?({hit:true,distance:0.5}):({hit:false})};
  const state={value:null,begin(){return this.value||this.set({mechDefinitionId:"starter",loadout:{bodyType:"biped",headId:"h",rightArmId:"r",leftArmId:"l"},source:"original"});},
    get(){return this.value&&JSON.parse(JSON.stringify(this.value));},set(v){this.value={version:2,...v};return this.get();}};
  const visualRoot=engineScene ? new engine.TransformNode("mech-visual", engineScene) : new FakeNode("mech-visual");
  const actors={
    wreck:{descriptor:{id:"wreck",kind:"neutral-mech",pilotable:true,mechDefinitionId:"abandoned",loadout:{bodyType:"spider",headId:"h2",rightArmId:"r2",leftArmId:"l2"}},instance:{
      root:new FakeNode("wreck-visual"),position:new Vector3(4,1,0),hp:100,maxHp:100,dispose(){this.disposed=true;},campaignActorId:"wreck",campaignKind:"neutral-mech",pilotable:true
    }},
    enemy1:{descriptor:{id:"enemy1",kind:"enemy"},kind:"enemy",instance:{
      root:new FakeNode("enemy-visual"),campaignActorId:"enemy1",campaignKind:"enemy"
    }}
  };
  actors.enemy1.instance.root.position.set(2,1,0);
  const actorFactory={getActor:id=>actors[id]||null,getActors:()=>Object.keys(actors).map(id=>actors[id].instance)};
  if(typeof configureActors==="function") configureActors(actors);
  ctx.MWCampaignVisuals={createNeutralMech(){return {root:visualRoot,position:visualRoot.position,dispose(){visualRoot.dispose();}};}};
  const gameplay=ctx.MWCampaignGameplay.create({BABYLON:engine,scene,actorFactory,mechState:state,
    originalMech:{mechDefinitionId:"starter",loadout:{bodyType:"biped",headId:"h",rightArmId:"r",leftArmId:"l"}},
    resolveMechStats:()=>({maxHp:100,moveSpeed:4,jumpSpeed:7,gravity:-10,projectiles:(campaignRuntime && campaignRuntime.projectiles) || {right:{speed:12,damage:8,cooldown:.2}}}),
    campaignRuntime,
    onRescue: callbacks && callbacks.onRescue,
    resolvePlayerId: callbacks && callbacks.resolvePlayerId,
    onPickup: callbacks && callbacks.onPickup,
    onCheckpointActivated: callbacks && callbacks.onCheckpointActivated,
    onEnemyDamageRequest: callbacks && callbacks.onEnemyDamageRequest,
    onEnemyDamaged: callbacks && callbacks.onEnemyDamaged,
    onEnemyDestroyed: callbacks && callbacks.onEnemyDestroyed
  });
  return {gameplay,scene,state,actors};
}
test("pilot rescues a nearby rescue target once using the existing interaction key",async()=>{
  const ctx=await load();
  const rescueEvents=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    records["survivor-01"]={descriptor:{id:"survivor-01",kind:"rescue-target"},kind:"rescue-target",instance:{
      root:new FakeNode("survivor-visual"),campaignActorId:"survivor-01",campaignKind:"rescue-target",
      rescuable:true,rescued:false
    }};
    const parent = new FakeNode("survivor-parent");
    parent.position.set(4,0,0);
    records["survivor-01"].instance.root.parent = parent;
    records["survivor-01"].instance.root.position.set(-4,1,0);
  },{onRescue:event=>rescueEvents.push(event.actorId)});
  gameplay.controller.exitMech({ eject: false });
  gameplay.pilot.physicsRoot.position.set(0,1,0);
  // The callback is observed through the public gameplay option in the dedicated session adapter;
  // the actor state itself is authoritative here.
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(actors["survivor-01"].instance.rescued,true);
  assert.equal(actors["survivor-01"].descriptor.rescued,true);
  assert.equal(actors["survivor-01"].instance.rescuable,false);
  assert.equal(actors["survivor-01"].instance.root.enabled,false);
  assert.deepEqual(rescueEvents,["survivor-01"]);
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(actors["survivor-01"].instance.rescued,true,"repeated interaction cannot rescue the same actor twice");
  assert.deepEqual(rescueEvents,["survivor-01"],"the rescue callback is emitted exactly once");
  assert.equal(gameplay.controller.mode,"pilot","rescuing a person does not enter a mech");
  gameplay.dispose();
});
test("pilot activates the nearest checkpoint once through the interaction key",async()=>{
  const ctx=await load();
  const activations=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    records["checkpoint-01"]={descriptor:{id:"checkpoint-01",kind:"checkpoint"},kind:"checkpoint",instance:{
      root:new FakeNode("checkpoint-visual"),campaignActorId:"checkpoint-01",campaignKind:"checkpoint",activated:false
    }};
    records["checkpoint-01"].instance.root.position.set(0,1,0);
  },{onCheckpointActivated:event=>activations.push(event.actorId)});
  gameplay.controller.exitMech({ eject: false });
  gameplay.pilot.physicsRoot.position.set(0,1,0);
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(actors["checkpoint-01"].instance.activated,true);
  assert.equal(actors["checkpoint-01"].descriptor.activated,true);
  assert.deepEqual(activations,["checkpoint-01"]);
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.deepEqual(activations,["checkpoint-01"]);
  assert.equal(gameplay.controller.mode,"pilot");
  gameplay.dispose();
});
test("campaign pilot can respawn at a checkpoint with full health after defeat",async()=>{
  const ctx=await load(),{gameplay}=setup(ctx);
  gameplay.setEnabled(true);
  gameplay.damagePlayer(1000,"test");
  assert.equal(gameplay.pilot.hp,0);
  const result=gameplay.respawnAt({x:7,y:2,z:0});
  assert.equal(result.respawned,true);
  assert.equal(gameplay.pilot.hp,gameplay.pilot.maxHp);
  assert.equal(gameplay.pilot.physicsRoot.position.x,7);
  assert.equal(gameplay.pilot.physicsRoot.position.y,2.48);
  assert.equal(gameplay.pilot.visible,true);
  assert.equal(gameplay.pilot.pilotVisual.dead,false);
  assert.equal(gameplay.damagePlayer(1,"test").defeated,false);
  gameplay.dispose();
});
test("campaign gameplay creates a separate player rig and moves it from campaign-only input",async()=>{
  const ctx=await load(),{gameplay}=setup(ctx);
  const before=gameplay.controller.activeRig.physicsRoot.position.x;
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"ArrowRight",preventDefault(){}});
  gameplay.update(.1);
  assert.ok(gameplay.controller.activeRig.physicsRoot.position.x>before);
  assert.equal(gameplay.controller.activeRig.hp,100);
  gameplay.dispose();
});
test("player mech damage is forwarded to its visual damage and death callbacks",async()=>{
  const ctx=await load(),{gameplay}=setup(ctx);
  const rig=gameplay.activeRig;
  const damageStages=[];
  const deathStages=[];
  rig.visualHandle.campaignDamageCallbacks={
    onDamage(event){damageStages.push(event.stage);},
    onDeath(event){deathStages.push(event.stage);}
  };
  for(const amount of [25,25,20,15]) gameplay.damagePlayer(amount,"enemy-projectile");
  assert.equal(gameplay.pilot.hp,100,"pilot remains safe while the occupied mech is still operational");
  gameplay.damagePlayer(15,"enemy-projectile");
  assert.deepEqual(damageStages,["damaged","heavy","severe","critical","destroyed"]);
  assert.deepEqual(deathStages,["destroyed"]);
  assert.equal(gameplay.pilot.hp,0,"pilot dies when the occupied mech reaches zero HP");
  assert.equal(gameplay.controller.mode,"pilot");
  assert.equal(gameplay.pilot.ejectionState,"none","a destroyed mech does not eject its pilot");
  gameplay.dispose();
});
test("a mech at critical health cannot fire either arm weapon",async()=>{
  const ctx=await load(),{gameplay}=setup(ctx);
  const rig=gameplay.activeRig;
  rig.hp=15;
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyJ",preventDefault(){}});
  ctx.dispatch("keydown",{code:"KeyK",preventDefault(){}});
  gameplay.update(0.1);
  assert.equal(gameplay.getProjectiles().length,0);
  assert.equal(rig.cooldowns.right,0);
  assert.equal(rig.cooldowns.left,0);
  gameplay.dispose();
});
test("campaign interaction enters an abandoned mech, exits to pilot, and can restore original",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(gameplay.controller.mode,"pilot");
  // The first exit now launches the pilot above the original mech; approach the wreck before interacting.
  const abandonedRig=actors.wreck.instance;
  gameplay.pilot.physicsRoot.position.copyFrom(abandonedRig.root.getAbsolutePosition());
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  gameplay.pilot.physicsRoot.position.copyFrom(abandonedRig.root.getAbsolutePosition());
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(gameplay.controller.getSnapshot().source,"abandoned");
  const abandonedPhysics=abandonedRig.physicsRoot;
  abandonedRig.hp=61;
  abandonedPhysics.position.set(8,2.5,0);
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  gameplay.pilot.physicsRoot.position.copyFrom(abandonedRig.root.getAbsolutePosition());
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(gameplay.controller.mode,"pilot");
  assert.equal(abandonedPhysics.isEnabled(),false);
  assert.equal(actors.wreck.descriptor.hp,61);
  assert.equal(actors.wreck.descriptor.position.x,8);
  assert.ok(Math.abs(actors.wreck.descriptor.position.y - 1.58) < 0.01);
  assert.equal(actors.wreck.descriptor.position.z,0);
  assert.deepEqual(actors.wreck.descriptor.loadout,abandonedRig.loadout);
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  gameplay.pilot.physicsRoot.position.copyFrom(abandonedRig.root.getAbsolutePosition());
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(gameplay.controller.getSnapshot().source,"abandoned");
  assert.equal(actors.wreck.instance.physicsRoot,abandonedPhysics);
  assert.equal(actors.wreck.instance.hp,61);
  assert.equal(abandonedPhysics.position.x,8);
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(gameplay.controller.mode,"pilot");
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  gameplay.activeRig.physicsRoot.position.set(-10,1,0);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(gameplay.controller.getSnapshot().mechDefinitionId,"starter");
  gameplay.dispose();
});
test("abandoned mechs receive independent damage and become unavailable when destroyed",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  const record=actors.wreck;
  gameplay.controller.enterMech("wreck");
  assert.equal(record.instance.hp,100);
  const visualEvents=[];
  record.instance.campaignDamageCallbacks={
    onDamage(event){visualEvents.push({stage:event.stage,percent:event.healthPercent});},
    onDeath(event){visualEvents.push({stage:event.stage,percent:event.healthPercent});}
  };
  const first=gameplay.damageActor("wreck",25,"enemy-projectile");
  assert.equal(first.applied,25);
  assert.equal(first.health,75);
  assert.equal(first.stage,"damaged");
  assert.equal(record.descriptor.hp,75);
  const second=gameplay.damageActor("wreck",25,"enemy-projectile");
  assert.equal(second.stage,"heavy");
  const third=gameplay.damageActor("wreck",20,"enemy-projectile");
  assert.equal(third.stage,"severe");
  const fourth=gameplay.damageActor("wreck",15,"enemy-projectile");
  assert.equal(fourth.stage,"critical");
  const last=gameplay.damageActor("wreck",15,"enemy-projectile");
  assert.equal(last.destroyed,true);
  assert.equal(last.health,0);
  assert.equal(last.stage,"destroyed");
  assert.deepEqual(visualEvents.map(event=>event.stage),["damaged","heavy","severe","critical","destroyed","destroyed"],"lethal damage emits both the final damage visual and the death visual");
  assert.equal(record.descriptor.destroyed,true);
  assert.equal(record.descriptor.pilotable,false);
  assert.equal(record.instance.physicsRoot.isEnabled(),false);
  assert.equal(gameplay.controller.mode,"pilot");
  assert.equal(gameplay.pilot.hp,0,"pilot dies if still inside when the mech explodes");
  const afterExplosion=gameplay.damagePlayer(10,"enemy-projectile");
  assert.equal(afterExplosion.ignored,true);
  assert.equal(afterExplosion.defeated,true);
  assert.throws(()=>gameplay.controller.enterMech("wreck"),/not available or pilotable/);
  const repeated=gameplay.damageActor("wreck",20,"enemy-projectile");
  assert.equal(repeated.ignored,true);
  assert.equal(record.descriptor.hp,0);
  gameplay.dispose();
});
test("a pilot who ejects before abandoned mech destruction survives",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  gameplay.controller.enterMech("wreck");
  gameplay.controller.exitMech();
  const result=gameplay.damageActor("wreck",100,"enemy-projectile");
  assert.equal(result.destroyed,true);
  assert.ok(gameplay.pilot.hp>0);
  assert.equal(gameplay.damagePlayer(1,"enemy-projectile").defeated,false);
  gameplay.dispose();
});
test("enemy combat adapter selects the nearest living abandoned mech and routes damage",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  actors.wreck.instance.root.position.set(4,1,0);
  const combat=actors.enemy1.instance.campaignCombat;
  assert.ok(combat);
  const target=combat.findTarget(5);
  assert.equal(target.actorId,"wreck");
  assert.equal(target.distance,2);
  assert.equal(target.hp,100);
  assert.equal(combat.findTarget(1),null);
  actors.wreck.descriptor.destroyed=true;
  assert.equal(combat.findTarget(5).actorId,gameplay.playerTargetId);
  actors.wreck.descriptor.destroyed=false;
  const result=combat.damageTarget("wreck",25);
  assert.equal(result.applied,25);
  assert.equal(result.health,75);
  assert.equal(actors.wreck.instance.hp,75);
  gameplay.dispose();
});
test("enemy behavior patrols, chases, attacks and respects its cooldown",async()=>{
  const ctx=await load(),{gameplay,actors,scene}=setup(ctx);
  scene.pickWithRay=()=>({hit:true,distance:.78});
  actors.wreck.instance.root.position.set(4,1,0);
  actors.enemy1.instance.root.position.set(2,1,0);
  const moved=[];
  let patrols=0, attacks=0;
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:1,attackCooldown:.5,damage:15,chaseSpeed:2
  },{
    moveToward(position,speed,dt){moved.push({position,speed,dt});},
    patrol(){patrols++;},
    onAttack(){attacks++;}
  });
  assert.equal(behavior.getSnapshot().state,"patrol");
  behavior.update(.1);
  assert.equal(behavior.getSnapshot().state,"chase");
  assert.equal(moved.length,1);
  actors.enemy1.instance.physicsRoot.position.x=3.7;
  behavior.update(.1);
  assert.equal(behavior.getSnapshot().state,"attack");
  assert.equal(actors.wreck.instance.hp,85);
  assert.equal(attacks,1);
  behavior.update(.1);
  assert.equal(actors.wreck.instance.hp,85);
  behavior.update(.25);
  behavior.update(.25);
  assert.equal(actors.wreck.instance.hp,70);
  actors.wreck.instance.hp=0;
  actors.wreck.descriptor.destroyed=true;
  gameplay.activeRig.hp=0;
  behavior.update(.1);
  assert.equal(behavior.getSnapshot().state,"patrol");
  assert.equal(patrols,1);
  behavior.dispose();
  gameplay.dispose();
});
test("enemy behavior fires its configured weapon from the supplied muzzle adapter",async()=>{
  const ctx=await load(),{gameplay,actors,scene}=setup(ctx);
  gameplay.controller.enterMech("wreck");
  const enemy=actors.enemy1;
  enemy.enemyDefinition={weapons:{right:{speed:10,damage:17,cooldown:0.4}}};
  enemy.instance.campaignEnemyDefinition=enemy.enemyDefinition;
  enemy.instance.campaignWeaponCallbacks={
    getMuzzlePosition(){return {x:2,y:1,z:0};}
  };
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:3,attackCooldown:0.1,damage:1,chaseSpeed:2,weaponSide:"right"
  },{moveToward(){}});
  behavior.update(0.1);
  assert.equal(behavior.getSnapshot().state,"attack");
  scene.pickWithRay=(_ray,predicate)=>{
    const target=actors.wreck.instance.physicsRoot;
    return predicate(target)?{hit:true,pickedMesh:target,distance:0.1}:{hit:false};
  };
  gameplay.setEnabled(true);
  gameplay.update(0.3);
  assert.equal(actors.wreck.instance.hp,83);
  behavior.dispose();
  gameplay.dispose();
});
test("enemy weapon uses a collider-based muzzle fallback when no visual weapon adapter exists",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  gameplay.controller.enterMech("wreck");
  const enemy=actors.enemy1;
  enemy.enemyDefinition={weapons:{left:{speed:9,damage:13,cooldown:0.5}}};
  enemy.instance.campaignEnemyDefinition=enemy.enemyDefinition;
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:8,attackRange:4,attackCooldown:0.1,damage:1,chaseSpeed:2,weaponSide:"left"
  },{moveToward(){}});
  assert.ok(enemy.instance.physicsRoot,"enemy collider should be available for the fallback muzzle");
  const shot=enemy.instance.campaignCombat.attackTarget("wreck",{weaponSide:"left"});
  assert.equal(shot.handled,true);
  assert.equal(shot.targetActorId,"wreck");
  behavior.dispose();
  gameplay.dispose();
});
test("campaign enemies receive damage, visual hit callbacks, and a death event",async()=>{
  const ctx=await load();
  const visualEvents=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    const enemy=records.enemy1;
    enemy.enemyDefinition={id:"grunt",visualId:"grunt-model",stats:{maxHp:40}};
    enemy.instance.campaignEnemyDefinition=enemy.enemyDefinition;
    enemy.instance.physicsRoot=new FakeMesh("enemy-collider");
    enemy.instance.campaignDamageCallbacks={
      onDamage:event=>visualEvents.push({type:"damage",health:event.health,damage:event.damage}),
      onDeath:event=>visualEvents.push({type:"death",health:event.health})
    };
  });
  const enemy=actors.enemy1.instance;
  assert.equal(enemy.hp,undefined);
  const first=gameplay.damageEnemy("enemy1",15,"campaign-player",{x:2,y:1,z:0});
  assert.equal(first.handled,true);
  assert.equal(first.health,25);
  assert.equal(enemy.hp,25);
  assert.equal(actors.enemy1.descriptor.hp,25);
  assert.deepEqual(visualEvents[0],{type:"damage",health:25,damage:15});
  const last=gameplay.damageEnemy("enemy1",25,"campaign-player");
  assert.equal(last.destroyed,true);
  assert.equal(enemy.hp,0);
  assert.equal(actors.enemy1.descriptor.destroyed,true);
  assert.equal(enemy.physicsRoot.isEnabled(),false);
  assert.deepEqual(visualEvents[1],{type:"damage",health:0,damage:25});
  assert.deepEqual(visualEvents[2],{type:"death",health:0});
  assert.equal(gameplay.damageEnemy("enemy1",10,"campaign-player").ignored,true);
  gameplay.dispose();
});
test("player projectiles apply damage when their ray hits an enemy collider",async()=>{
  const ctx=await load();
  const {gameplay,actors,scene}=setup(ctx,null,records=>{
    records.enemy1.enemyDefinition={id:"grunt",visualId:"grunt-model",stats:{maxHp:30}};
    records.enemy1.instance.campaignEnemyDefinition=records.enemy1.enemyDefinition;
    records.enemy1.instance.physicsRoot=new FakeMesh("enemy-collider");
    records.enemy1.instance.physicsRoot.checkCollisions=true;
    records.enemy1.instance.physicsRoot.metadata={campaignActorId:"enemy1",campaignKind:"enemy"};
  });
  const enemy=actors.enemy1.instance;
  scene.pickWithRay=(_ray,predicate)=>{
    if(predicate(enemy.physicsRoot)) return {hit:true,pickedMesh:enemy.physicsRoot,distance:0.1};
    return {hit:false};
  };
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyJ",preventDefault(){}});
  gameplay.update(0.016);
  assert.equal(enemy.hp,22);
  assert.equal(actors.enemy1.descriptor.hp,22);
  gameplay.dispose();
});
test("explosive player projectiles apply splash damage around the impact point", async () => {
  const ctx=await load();
  const blasts=[];
  const target=new FakeMesh("explosive-impact-target");
  target.position.set(5,1,0);
  target.metadata={campaignStageId:"campaign-test",sceneObjectId:"direct-panel",destructible:true};
  const campaignRuntime={
    projectiles:{right:{speed:12,damage:8,cooldown:.2,blastRadius:4,explosionDamage:20}},
    update(){return [];},
    handleProjectileCollision(){return {handled:true,blocked:true};},
    applyAreaDamage(blast){blasts.push(blast);return [];}
  };
  const {gameplay,scene}=setup(ctx,campaignRuntime);
  scene.pickWithRay=()=>({hit:true,pickedMesh:target,pickedPoint:new Vector3(5,1,0),distance:.1});
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyJ",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(blasts.length,1);
  assert.equal(blasts[0].position.x,5);
  assert.equal(blasts[0].position.y,1);
  assert.equal(blasts[0].position.z,0);
  assert.equal(blasts[0].radius,4);
  assert.equal(blasts[0].damage,20);
  assert.equal(blasts[0].falloff,"linear");
  assert.equal(blasts[0].excludeIds.length,1);
  assert.equal(blasts[0].excludeIds[0],"direct-panel");
  gameplay.dispose();
});

test("fast moving physical debris damages and knocks back campaign enemies once per contact", async () => {
  const ctx = await load();
  const events = [];
  const debrisMesh = new FakeMesh("moving-debris");
  debrisMesh.position.set(2, 1.78, 0);
  const piece = { id: "wall-debris-1", mesh: debrisMesh, vx: -4, vy: 0, vz: 0,
    halfWidth: .3, halfHeight: .3, halfDepth: .3, health: 35 };
  const campaignRuntime = {
    update() { return []; },
    getDebrisState() { return [piece]; }
  };
  const { gameplay, actors } = setup(ctx, campaignRuntime, records => {
    records.enemy1.enemyDefinition = { id: "grunt", stats: { maxHp: 40, colliderHalfWidth: .4, colliderHalfHeight: .8, colliderHalfDepth: .3 } };
    records.enemy1.instance.campaignEnemyDefinition = records.enemy1.enemyDefinition;
    records.enemy1.instance.campaignDamageCallbacks = {
      onDamage(event) { events.push({ damage: event.damage, source: event.source }); }
    };
  });
  gameplay.setEnabled(true);
  gameplay.update(.016);
  assert.equal(actors.enemy1.instance.hp, 34);
  assert.equal(events.length, 1);
  assert.equal(events[0].source, "campaign-debris:wall-debris-1");
  assert.ok(actors.enemy1.instance.physicsRoot.position.x < 2);
  gameplay.update(.016);
  assert.equal(actors.enemy1.instance.hp, 34, "continuous overlap must not apply repeated impact damage");
  assert.equal(events.length, 1);
  gameplay.dispose();
});

test("campaign mech pushes nearby small debris through the runtime adapter", async () => {
  const ctx = await load();
  const pushes = [];
  const campaignRuntime = {
    pushDebris(push) { pushes.push(push); return 1; },
    update() { return []; }
  };
  const { gameplay } = setup(ctx, campaignRuntime);
  gameplay.setEnabled(true);
  ctx.dispatch("keydown", { code: "ArrowRight", preventDefault() {} });
  gameplay.update(0.1);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].direction.x, 1);
  assert.ok(pushes[0].strength > 0);
  gameplay.dispose();
});

test("player projectiles damage physical campaign debris", async () => {
  const ctx = await load();
  const damageCalls = [];
  const debris = new FakeMesh("campaign-debris-test");
  debris.checkCollisions = true;
  debris.metadata = { campaignStageId: "campaign-test", campaignDebris: true, sceneObjectId: "debris-1", destructible: true };
  const campaignRuntime = {
    projectiles: { right: { speed: 12, damage: 8, cooldown: 0.2 } },
    update() { return []; },
    damageDebris(mesh, amount, source) { damageCalls.push({ mesh, amount, source }); return { handled: true }; }
  };
  const { gameplay, scene } = setup(ctx, campaignRuntime);
  scene.pickWithRay = (_ray, predicate) => predicate(debris)
    ? { hit: true, pickedMesh: debris, pickedPoint: new Vector3(2, 1, 0), distance: 0.1 }
    : { hit: false };
  gameplay.setEnabled(true);
  ctx.dispatch("keydown", { code: "KeyJ", preventDefault() {} });
  gameplay.update(0.016);
  assert.equal(damageCalls.length, 1);
  assert.equal(damageCalls[0].mesh, debris);
  assert.equal(damageCalls[0].amount, 8);
  gameplay.dispose();
});

test("enemy components can be destroyed independently without killing the whole enemy",async()=>{
  const ctx=await load();
  const events=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    const enemy=records.enemy1.instance;
    enemy.maxHp=60;
    enemy.hp=60;
    enemy.campaignParts={
      rightArm:{hp:10,maxHp:10,mesh:new FakeMesh("right-arm")},
      core:{hp:20,maxHp:20,critical:true,mesh:new FakeMesh("core")}
    };
    enemy.campaignDamageCallbacks={
      onPartDamage:event=>events.push(["damage",event.partId,event.health]),
      onPartDestroyed:event=>events.push(["part-destroyed",event.partId]),
      onDeath:event=>events.push(["death",event.health])
    };
  });
  const arm=actors.enemy1.instance.campaignParts.rightArm;
  const first=gameplay.damageEnemyPart("enemy1","rightArm",6,"player-shot");
  assert.equal(first.health,4);
  assert.equal(first.destroyed,false);
  const last=gameplay.damageEnemyPart("enemy1","rightArm",4,"player-shot");
  assert.equal(last.destroyed,true);
  assert.equal(arm.destroyed,true);
  assert.equal(arm.mesh.isEnabled(),true);
  assert.equal(gameplay.getDetachedParts().length,1);
  assert.equal(actors.enemy1.instance.destroyed,undefined);
  assert.equal(actors.enemy1.instance.hp,60);
  assert.deepEqual(events.slice(0,3),[["damage","rightArm",4],["damage","rightArm",0],["part-destroyed","rightArm"]]);
  const core=gameplay.damageEnemyPart("enemy1","core",20,"player-shot");
  assert.equal(core.destroyed,true);
  assert.equal(actors.enemy1.instance.destroyed,true);
  assert.deepEqual(events[3],["damage","core",0]);
  assert.deepEqual(events[4],["part-destroyed","core"]);
  assert.deepEqual(events[5],["death",0]);
  gameplay.dispose();
});
test("detached enemy parts bounce, tumble, and settle with ground friction",async()=>{
  const ctx=await load();
  const {gameplay,actors}=setup(ctx,null,records=>{
    const enemy=records.enemy1.instance;
    const arm=new FakeMesh("tumbling-arm");
    arm.position.set(.2,1,0);
    enemy.campaignParts={rightArm:{hp:1,maxHp:1,mesh:arm}};
  });
  gameplay.damageEnemyPart("enemy1","rightArm",1,"player-shot");
  const part=gameplay.getDetachedParts()[0];
  part.mesh.rotation=new Vector3();
  part.mesh.position.y=.21;
  part.vy=-4;
  part.vx=2;
  part.wx=3;
  gameplay.setEnabled(true);
  gameplay.update(.1);
  assert.equal(part.bounceCount,1);
  assert.ok(part.vy>0,"a strong floor impact should rebound");
  assert.ok(part.mesh.rotation.x>0,"the fragment should tumble while airborne");
  part.mesh.position.y=.21;
  part.vy=-.5;
  gameplay.update(.05);
  assert.equal(part.grounded,true);
  assert.equal(part.vy,0,"a weak impact should settle instead of bouncing forever");
  const speedAfterLanding=Math.hypot(part.vx,part.vz);
  gameplay.update(.25);
  assert.ok(Math.hypot(part.vx,part.vz)<speedAfterLanding,"ground friction should slow horizontal movement");
  gameplay.dispose();
});

test("destroyed enemy parts detach, fall, and are removed after their lifetime",async()=>{
  const ctx=await load();
  const detachedEvents=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    const enemy=records.enemy1.instance;
    const arm=new FakeMesh("detached-arm");
    arm.parent=enemy.root;
    arm.position.set(.25,1,0);
    enemy.campaignParts={rightArm:{hp:1,maxHp:1,mesh:arm}};
    enemy.campaignEnemyDefinition={partCollisionBounds:{rightArm:{
      size:{width:0.5,height:0.9,depth:0.3},offset:{x:0.1,y:0.2,z:0}
    }}};
    enemy.campaignDamageCallbacks={onPartDetached:part=>detachedEvents.push(part)};
  });
  gameplay.createEnemyBehavior("enemy1",{
    detectionRange:8,attackRange:3,attackCooldown:0.5,damage:5,chaseSpeed:2
  },{moveToward(){}});
  const arm=actors.enemy1.instance.campaignParts.rightArm.mesh;
  const hitbox=arm.metadata.campaignPartHitboxProxy;
  assert.ok(hitbox);
  const result=gameplay.damageEnemyPart("enemy1","rightArm",1,"player-shot");
  assert.equal(result.destroyed,true);
  assert.equal(hitbox.checkCollisions,false,"destroyed part hitboxes stop blocking projectiles");
  assert.equal(hitbox.isPickable,false,"destroyed part hitboxes stop receiving ray hits");
  assert.equal(hitbox.isDisposed(),true,"destroyed part hitbox proxies are disposed");
  assert.equal(arm.parent,null);
  assert.deepEqual([arm.position.x,arm.position.y,arm.position.z],[2.25,2,0],
    "detaching a child part must preserve its world-space position");
  assert.equal(arm.isEnabled(),true);
  assert.equal(detachedEvents.length,1);
  assert.equal(gameplay.getDetachedParts().length,1);
  const startX=arm.position.x;
  gameplay.setEnabled(true);
  gameplay.update(.25);
  assert.notEqual(arm.position.x,startX);
  for(let i=0;i<23;i++) gameplay.update(.25);
  assert.equal(gameplay.getDetachedParts().length,0);
  assert.equal(arm.isDisposed(),true);
  gameplay.dispose();
});

test("campaign mech is carried in three axes by a collapsing platform",async()=>{
  const ctx=await load();
  const campaignRuntime={update(){return [{
    id:"falling-platform",
    mesh:{position:{x:0.3,y:-0.16,z:0.2}},
    previousX:0,previousY:0,previousZ:0,
    currentX:0.3,currentY:-0.16,currentZ:0.2,
    deltaX:0.3,deltaY:-0.16,deltaZ:0.2,
    halfWidth:3,halfDepth:2,halfHeight:0.2,collapsing:true
  }]}};
  const {gameplay}=setup(ctx,campaignRuntime);
  gameplay.setEnabled(true);
  const rig=gameplay.activeRig;
  rig.physicsRoot.position.set(0,1.12,0);
  rig.grounded=true;
  rig.velocityY=0;
  rig.gravity=0;
  gameplay.update(0.016);
  assert.equal(rig.physicsRoot.position.x,0.3);
  assert.ok(Math.abs(rig.physicsRoot.position.y - 0.96) < 1e-9);
  assert.equal(rig.physicsRoot.position.z,0.2);
  assert.equal(rig.velocityY,0);
  gameplay.dispose();
});

test("campaign elevator carries a grounded mech upward",async()=>{
  const ctx=await load();
  const campaignRuntime={update(){return [{
    mesh:{position:{x:0,z:0}},previousY:0,currentY:0.2,deltaY:0.2,
    halfWidth:3,halfDepth:2,halfHeight:0.2
  }]}};
  const {gameplay}=setup(ctx,campaignRuntime);
  gameplay.setEnabled(true);
  const rig=gameplay.activeRig;
  rig.physicsRoot.position.set(0,1.12,0);
  rig.grounded=true;
  rig.velocityY=0;
  const before=rig.physicsRoot.position.y;
  gameplay.update(0.016);
  assert.ok(rig.physicsRoot.position.y>before);
  gameplay.dispose();
});
test("campaign tank mech has jumping disabled",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  actors.wreck.descriptor.loadout.bodyType="tank";
  gameplay.controller.enterMech("wreck");
  assert.equal(gameplay.controller.activeRig.canJump,false);
  assert.equal(gameplay.controller.activeRig.jumpSpeed,0);
  gameplay.dispose();
});
test("campaign gameplay requires explicit mech statistics and never reads training globals",async()=>{
  const ctx=await load();
  assert.throws(()=>ctx.MWCampaignGameplay.create({BABYLON:B,scene:{},actorFactory:{getActor(){}},mechState:{},originalMech:{mechDefinitionId:"s",loadout:{}}}),/resolveMechStats/);
});


test("enemy combat selects the active pilot as a target and applies damage",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  gameplay.controller.exitMech();
  gameplay.pilot.physicsRoot.position.set(1,1,0);
  actors.enemy1.instance.root.position.set(2,1,0);
  const combat=actors.enemy1.instance.campaignCombat;
  const target=combat.findTarget(5);
  assert.equal(target.actorId,gameplay.playerTargetId);
  assert.equal(target.hp,100);
  const result=combat.damageTarget(gameplay.playerTargetId,30);
  assert.equal(result.applied,30);
  assert.equal(result.health,70);
  assert.equal(gameplay.pilot.hp,70);
  gameplay.dispose();
});

test("enemy combat targets the piloted abandoned mech only once",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  gameplay.controller.enterMech("wreck");
  actors.enemy1.instance.root.position.set(1,1,0);
  const target=actors.enemy1.instance.campaignCombat.findTarget(5);
  assert.equal(target.actorId,gameplay.playerTargetId);
  assert.equal(target.hp,100);
  const result=actors.enemy1.instance.campaignCombat.damageTarget(gameplay.playerTargetId,20);
  assert.equal(result.applied,20);
  assert.equal(actors.wreck.instance.hp,80);
  assert.equal(actors.wreck.descriptor.hp,80);
  gameplay.dispose();
});

test("enemy projectiles can hit and damage the pilot collider",async()=>{
  const ctx=await load(),{gameplay,actors,scene}=setup(ctx);
  gameplay.controller.exitMech();
  gameplay.pilot.physicsRoot.position.set(4,1,0);
  gameplay.pilot.velocityY=3;
  const enemy=actors.enemy1;
  enemy.enemyDefinition={weapons:{right:{speed:10,damage:17,cooldown:0.4}}};
  enemy.instance.campaignEnemyDefinition=enemy.enemyDefinition;
  enemy.instance.campaignWeaponCallbacks={getMuzzlePosition(){return {x:2,y:1,z:0};}};
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:3,attackCooldown:0.1,damage:1,chaseSpeed:2,weaponSide:"right"
  },{moveToward(){}});
  behavior.update(0.1);
  assert.equal(behavior.getSnapshot().targetId,gameplay.playerTargetId);
  scene.pickWithRay=()=>({hit:false});
  gameplay.setEnabled(true);
  gameplay.update(0.3);
  assert.equal(gameplay.pilot.hp,83);
  behavior.dispose();
  gameplay.dispose();
});


test("enemy explosive shots damage destructible cover and nearby structures", async () => {
  const ctx = await load();
  const impacts = [];
  const blasts = [];
  const campaignRuntime = {
    update() { return []; },
    handleProjectileCollision(hit) {
      impacts.push({ mesh: hit.mesh, damage: hit.damage, source: hit.source });
      return { handled: true, blocked: true };
    },
    applyAreaDamage(blast) { blasts.push(blast); return []; }
  };
  const { gameplay, actors, scene } = setup(ctx, campaignRuntime);
  gameplay.controller.exitMech();
  gameplay.pilot.physicsRoot.position.set(4, 1, 0);
  const enemy = actors.enemy1;
  enemy.enemyDefinition = { weapons: { right: {
    speed: 10, damage: 12, cooldown: 0.4, explosionRadius: 2.5,
    explosionDamage: 28, explosionFalloff: "constant"
  } } };
  enemy.instance.campaignEnemyDefinition = enemy.enemyDefinition;
  enemy.instance.campaignWeaponCallbacks = { getMuzzlePosition() { return { x: 2, y: 1, z: 0 }; } };
  const cover = new FakeMesh("destructible-cover");
  cover.checkCollisions = true;
  cover.metadata = { campaignStageId: "stage-1", sceneObjectId: "cover-panel", destructible: true };
  scene.pickWithRay = () => ({
    hit: true, pickedMesh: cover, pickedPoint: new Vector3(2.7, 1, 0), distance: 0.7
  });
  const behavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 6, attackRange: 3, attackCooldown: 0.1,
    damage: 1, chaseSpeed: 2, weaponSide: "right"
  }, { moveToward() {} });
  behavior.update(0.1);
  gameplay.setEnabled(true);
  gameplay.update(0.1);
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].mesh, cover);
  assert.equal(impacts[0].damage, 12);
  assert.equal(impacts[0].source, "campaign-enemy:enemy1");
  assert.equal(blasts.length, 1);
  assert.equal(blasts[0].position.x, 2.7);
  assert.equal(blasts[0].position.y, 1);
  assert.equal(blasts[0].position.z, 0);
  assert.equal(blasts[0].radius, 2.5);
  assert.equal(blasts[0].damage, 28);
  assert.equal(blasts[0].falloff, "constant");
  assert.equal(blasts[0].excludeIds.length, 1);
  assert.equal(blasts[0].excludeIds[0], "cover-panel");
  behavior.dispose();
  gameplay.dispose();
});

test("campaign enemy uses collision-aware ground movement when no custom mover is supplied",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  actors.wreck.instance.root.position.set(4,1,0);
  gameplay.activeRig.physicsRoot.position.set(20,1,0);
  const enemy=actors.enemy1.instance;
  const physics=new FakeMesh("enemy-physics");
  physics.position.set(2,1,0);
  enemy.physicsRoot=physics;
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
  });
  behavior.update(.25);
  assert.equal(behavior.getSnapshot().state,"chase");
  assert.ok(Math.abs(physics.position.x-2.5)<0.001);
  assert.equal(enemy.facing,1);
  behavior.dispose();
  gameplay.dispose();
});


test("campaign enemy gravity applies while airborne and stops on a detected floor",async()=>{
  const ctx=await load(),{gameplay,actors,scene}=setup(ctx);
  const enemy=actors.enemy1.instance;
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
  });
  const physics=enemy.physicsRoot;
  const startY=physics.position.y;
  behavior.update(.1);
  assert.ok(physics.position.y<startY);
  const landedY=physics.position.y;
  scene.pickWithRay=()=>({hit:true,distance:.78});
  behavior.update(.1);
  assert.equal(physics.position.y,landedY);
  assert.equal(enemy.velocityY,0);
  behavior.dispose();
  gameplay.dispose();
});

test("grounded campaign enemy stops before an unsupported ledge",async()=>{
  const ctx=await load(),{gameplay,actors,scene}=setup(ctx,null,(records)=>{
    records.enemy1.instance.campaignEnemyDefinition={stats:{gravity:12,maxStepHeight:.2,maxDropHeight:.3}};
  });
  const enemy=actors.enemy1.instance;
  scene.pickWithRay=(ray)=>{
    if(ray.direction.y>=0 || ray.origin.y<.8) return {hit:false};
    return {hit:true,distance:.2};
  };
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
  });
  const physics=enemy.physicsRoot;
  physics.position.set(2,1,0);
  enemy.grounded=true;
  behavior.update(.1);
  assert.equal(behavior.getSnapshot().state,"chase");
  assert.equal(physics.position.x,2);
  assert.equal(enemy.grounded,true);
  behavior.dispose();
  gameplay.dispose();
});

test("campaign enemy receives a physical collider and automatic ground pursuit",async()=>{
  const ctx=await load();
  const {gameplay,actors}=setup(ctx,null,(records)=>{
    const enemy=records.enemy1.instance;
    enemy.campaignEnemyDefinition={stats:{colliderHalfWidth:.4,colliderHalfHeight:.8,colliderHalfDepth:.3,moveSpeed:2}};
    enemy.campaignBehaviorConfig={detectionRange:6,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2};
  });
  const enemy=actors.enemy1.instance;
  assert.ok(enemy.physicsRoot);
  assert.equal(enemy.physicsRoot.checkCollisions,true);
  const startX=enemy.physicsRoot.position.x;
  gameplay.setEnabled(true);
  gameplay.update(.25);
  assert.ok(enemy.physicsRoot.position.x<startX);
  assert.equal(enemy.facing,-1);
  gameplay.dispose();
  assert.equal(enemy.physicsRoot.isDisposed(),true);
});

test("flying campaign enemy pursues in 3D without gravity and respects altitude limits", async () => {
  const ctx = await load();
  const {gameplay,actors,scene}=setup(ctx,null,(records) => {
    records.enemy1.instance.campaignEnemyDefinition = {
      stats: { movementType: "flying", minAltitude: 1.5, maxAltitude: 3.5, moveSpeed: 4 }
    };
  });
  const enemy=actors.enemy1.instance;
  const physics=new FakeMesh("flying-enemy-physics");
  physics.position.set(2,2,0);
  enemy.physicsRoot=physics;
  enemy.root.position.set(2,2,0);
  gameplay.activeRig.physicsRoot.position.set(0,3,0);
  scene.pickWithRay=()=>({hit:false});
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:10,attackRange:0.5,attackCooldown:1,damage:5,chaseSpeed:4
  });
  const startY=physics.position.y;
  behavior.update(0.25);
  assert.equal(behavior.getSnapshot().state,"chase");
  assert.ok(physics.position.x < 2);
  assert.ok(physics.position.y > startY);
  assert.equal(enemy.grounded,false);
  assert.equal(enemy.velocityY,0);
  physics.position.set(2,3.4,0);
  behavior.update(0.25);
  assert.ok(physics.position.y <= 3.5);
  behavior.dispose();
  gameplay.dispose();
});


test("enemy targeting and directed projectiles account for depth and hit the 3D target collider", async () => {
  const ctx=await load(),{gameplay,actors,scene}=setup(ctx);
  gameplay.controller.exitMech();
  gameplay.pilot.physicsRoot.position.set(4,1,3);
  gameplay.pilot.grounded=true;
  gameplay.pilot.velocityY=0;
  gameplay.pilot.gravity=0;
  // This test isolates 3D projectile targeting, not the voluntary ejection impulse.
  gameplay.pilot.ejectionVelocityX=0;
  gameplay.pilot.isAirborne=false;
  gameplay.pilot.ejectionState="landed";
  actors.wreck.instance.root.position.set(30,1,0);
  const enemy=actors.enemy1;
  enemy.instance.root.position.set(2,1,0);
  enemy.enemyDefinition={weapons:{right:{speed:20,damage:17,cooldown:0.4}}};
  enemy.instance.campaignEnemyDefinition=enemy.enemyDefinition;
  enemy.instance.campaignWeaponCallbacks={
    getMuzzlePosition(){return {x:2,y:1,z:0};}
  };
  const combat=enemy.instance.campaignCombat;
  const target=combat.findTarget(5);
  assert.equal(target.actorId,gameplay.playerTargetId);
  assert.ok(Math.abs(target.distance-Math.sqrt(13))<0.0001);
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:5,attackRange:5,attackCooldown:0.1,damage:1,chaseSpeed:2,weaponSide:"right"
  });
  behavior.update(0.1);
  assert.equal(behavior.getSnapshot().state,"attack");
  assert.equal(gameplay.getProjectiles().length,1,"the enemy attack must create one directed projectile");
  assert.equal(gameplay.getProjectiles()[0].targetActorId,gameplay.playerTargetId);
  scene.pickWithRay=()=>({hit:false});
  gameplay.setEnabled(true);
  gameplay.update(0.25); // The previously created projectile advances and hits the stationary 3D target.
  assert.equal(gameplay.pilot.hp,83,
    "directed projectile must damage the pilot; remaining projectiles: " +
    JSON.stringify(gameplay.getProjectiles().map(p=>({x:p.x,y:p.y,z:p.z,targetActorId:p.targetActorId}))) +
    "; pilot position: " + JSON.stringify({x:gameplay.pilot.physicsRoot.position.x,y:gameplay.pilot.physicsRoot.position.y,z:gameplay.pilot.physicsRoot.position.z}));
  behavior.dispose();
  gameplay.dispose();
});


test("flying ranged behavior holds preferred distance, offsets altitude, and fires configured bursts", async () => {
  const ctx=await load();
  const shots=[],moves=[];
  let distance=9;
  const behavior=ctx.MWCampaignEnemyBehavior.create({
    combat:{
      findTarget(){return {actorId:"pilot",distance,position:{x:10,y:2,z:4}};},
      damageTarget(){throw new Error("ranged weapon expected");},
      attackTarget(id){shots.push(id);return {handled:true};}
    },
    config:{detectionRange:20,attackRange:8,preferredRange:8,attackCooldown:1,damage:5,chaseSpeed:3,
      weaponSide:"right",verticalOffset:1,burstCount:3,burstInterval:0.1},
    callbacks:{
      moveToward(position){moves.push(position);},
      updatePhysics(){}
    }
  });
  behavior.update(0.1);
  assert.equal(behavior.getSnapshot().state,"chase");
  assert.equal(moves[0].x,10);
  assert.equal(moves[0].y,3);
  assert.equal(moves[0].z,4);
  distance=7;
  behavior.update(0.1);
  assert.equal(behavior.getSnapshot().state,"attack");
  assert.equal(shots.length,1);
  behavior.update(0.11);
  behavior.update(0.11);
  assert.equal(shots.length,3);
  assert.equal(behavior.getSnapshot().burstRemaining,0);
  behavior.dispose();
});

test("enemy behavior forwards state, attack, and per-frame animation events", async () => {
  const ctx = await load();
  const states = [], frames = [], attacks = [];
  let distance = 4;
  const behavior = ctx.MWCampaignEnemyBehavior.create({
    combat: {
      findTarget() {
        return distance <= 10
          ? { actorId: "pilot", distance, position: { x: 4, y: 1, z: 0 } }
          : null;
      },
      damageTarget(id, damage) { return { handled: true, id, damage }; }
    },
    config: { detectionRange: 10, attackRange: 5, attackCooldown: 1, damage: 6, chaseSpeed: 2 },
    callbacks: {
      moveToward() {},
      updateAnimation(dt, snapshot) { frames.push({ dt, state: snapshot.state }); },
      onStateChange(event) { states.push(event.state); },
      onAttack(event) { attacks.push(event); }
    }
  });
  behavior.update(0.1);
  distance = 8;
  behavior.update(0.1);
  distance = 12;
  behavior.update(0.1);
  assert.deepEqual(states, ["attack", "chase", "patrol"]);
  assert.deepEqual(frames.map(frame => frame.state), ["attack", "chase", "patrol"]);
  assert.equal(frames.length, 3);
  assert.equal(attacks.length, 1);
  assert.equal(attacks[0].result.handled, true);
  behavior.dispose();
});


test("ground campaign enemy probes a lateral 2.5D route when its direct lane is blocked",async()=>{
  const ctx=await load(),{gameplay,actors}=setup(ctx);
  const enemy=actors.enemy1.instance;
  const physics=new FakeMesh("blocked-enemy-physics");
  physics.position.set(2,1,0);
  physics.moveWithCollisions=function(v){
    if(Math.abs(v.x)>0) return; // A wall blocks the direct horizontal lane.
    this.position.z+=v.z;
  };
  enemy.physicsRoot=physics;
  gameplay.activeRig.physicsRoot.position.set(4,1,0);
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
  });
  behavior.update(.1);
  assert.equal(physics.position.x,2);
  assert.ok(physics.position.z>0,"the enemy should begin a lateral detour around the obstruction");
  behavior.dispose();
  gameplay.dispose();
});


test("campaign enemies ride moving elevators using the platform displacement",async()=>{
  const lift=new FakeMesh("enemy-lift");
  lift.position.set(2,0,0);
  const runtime={update(){return [{
    id:"enemy-lift",mesh:lift,previousX:2,previousY:0,previousZ:0,
    deltaX:0,deltaY:.1,deltaZ:0,halfWidth:3,halfHeight:.2,halfDepth:2
  }];}};
  const {gameplay,actors}=setup(await load(),runtime);
  const enemy=actors.enemy1.instance;
  enemy.physicsRoot=new FakeMesh("enemy-physics");
  enemy.physicsRoot.position.set(2,1.1,0);
  enemy.grounded=true;
  gameplay.setEnabled(true);
  gameplay.update(.1);
  assert.ok(Math.abs(enemy.physicsRoot.position.y-1.2)<1e-9);
  assert.equal(enemy.campaignRidingSurfaceId,"enemy-lift");
  gameplay.dispose();
});

test("enemies with jump speed escape a collapsing campaign platform once",async()=>{
  const lift=new FakeMesh("collapsing-enemy-lift");
  lift.position.set(2,-.1,0);
  const runtime={update(){return [{
    id:"collapsing-enemy-lift",mesh:lift,previousX:2,previousY:0,previousZ:0,
    deltaX:0,deltaY:-.1,deltaZ:0,halfWidth:3,halfHeight:.2,halfDepth:2,collapsing:true
  }];}};
  const {gameplay,actors}=setup(await load(),runtime);
  const enemy=actors.enemy1.instance;
  enemy.campaignEnemyDefinition={stats:{jumpSpeed:4}};
  enemy.physicsRoot=new FakeMesh("jumping-enemy-physics");
  enemy.physicsRoot.position.set(2,1.1,0);
  enemy.grounded=true;
  gameplay.createEnemyBehavior("enemy1",{
    detectionRange:6,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
  });
  gameplay.setEnabled(true);
  gameplay.update(.1);
  assert.equal(enemy.campaignSurfaceEscaping,true);
  assert.ok(enemy.velocityY>0,"collapse should trigger the configured escape impulse");
  gameplay.dispose();
});


test("ground enemy routes toward a reachable elevator when the player is on another level",async()=>{
  const lift=new FakeMesh("reachable-lift");
  lift.position.set(4,0,0);
  lift.checkCollisions=true;
  const runtime={
    getElevatorState(){return [{id:"lift",mesh:lift,startY:0,travelY:5,halfWidth:1.5,halfHeight:.2,halfDepth:1.2,falling:false}];},
    update(){return [{id:"lift",mesh:lift,previousX:4,previousY:0,previousZ:0,deltaX:0,deltaY:.1,deltaZ:0,halfWidth:1.5,halfHeight:.2,halfDepth:1.2}];}
  };
  const {gameplay,actors}=setup(await load(),runtime);
  actors.wreck.instance.root.position.set(100,1,0);
  const enemy=actors.enemy1.instance;
  enemy.physicsRoot=new FakeMesh("enemy-route-physics");
  enemy.physicsRoot.position.set(2,1.1,0);
  enemy.physicsRoot.ellipsoid=new Vector3(.4,.9,.3);
  enemy.grounded=true;
  gameplay.activeRig.physicsRoot.position.set(8,5,0);
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:12,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
  });
  behavior.update(.25);
  assert.ok(enemy.physicsRoot.position.x>2 && enemy.physicsRoot.position.x<8,
    "the enemy should move toward the elevator instead of chasing directly toward the upper-level target");
  assert.ok(enemy.physicsRoot.position.x<4.01);
  behavior.dispose();
  gameplay.dispose();
});

test("ground enemy refuses unreachable or collapsing elevators for a different-level target",async()=>{
  for (const liftState of [
    {travelY:1,falling:false},
    {travelY:5,falling:true}
  ]) {
    const lift=new FakeMesh("invalid-lift");
    lift.position.set(4,0,0);
    lift.checkCollisions=true;
    const runtime={getElevatorState(){return [{id:"lift",mesh:lift,startY:0,travelY:liftState.travelY,halfWidth:2,halfHeight:.2,halfDepth:2,falling:liftState.falling}];},update(){return [];}};
    const {gameplay,actors}=setup(await load(),runtime);
    actors.wreck.instance.root.position.set(100,1,0);
    const enemy=actors.enemy1.instance;
    enemy.physicsRoot=new FakeMesh("enemy-no-route-physics");
    enemy.physicsRoot.position.set(2,1.1,0);
    enemy.physicsRoot.ellipsoid=new Vector3(.4,.9,.3);
    enemy.grounded=true;
    gameplay.activeRig.physicsRoot.position.set(8,5,0);
    const behavior=gameplay.createEnemyBehavior("enemy1",{
      detectionRange:12,attackRange:1,attackCooldown:.5,damage:10,chaseSpeed:2
    });
    behavior.update(.25);
    assert.equal(enemy.physicsRoot.position.x,2,"without a valid lift, the enemy must not push into an impossible horizontal chase");
    behavior.dispose();
    gameplay.dispose();
  }
});


test("campaign enemy part meshes are registered as individual projectile hit targets", async () => {
  const ctx = await load();
  const partMesh = new FakeMesh("enemy-right-arm");
  partMesh.position.set(2.4, 1.2, 0);
  const partEvents = [];
  const { gameplay, actors } = setup(ctx, null, (records) => {
    records.enemy1.instance.campaignParts = {
      rightArm: { mesh: partMesh, hp: 12, maxHp: 12 }
    };
    records.enemy1.instance.campaignDamageCallbacks = {
      onPartDamage(event) { partEvents.push(["damage", event.partId, event.health]); },
      onPartDestroyed(event) { partEvents.push(["destroyed", event.partId]); }
    };
  });
  gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 6, attackRange: 1, attackCooldown: 0.5, damage: 10, chaseSpeed: 2
  });
  assert.equal(partMesh.metadata.campaignActorId, "enemy1");
  assert.equal(partMesh.metadata.campaignKind, "enemy");
  assert.equal(partMesh.metadata.campaignPartId, "rightArm");
  assert.equal(partMesh.checkCollisions, true);
  const first = gameplay.damageEnemyPart("enemy1", "rightArm", 5, "campaign-player");
  assert.equal(first.health, 7);
  assert.equal(first.destroyed, false);
  const last = gameplay.damageEnemyPart("enemy1", "rightArm", 7, "campaign-player", { x: 2, y: 1, z: 0 });
  assert.equal(last.destroyed, true);
  assert.equal(partMesh.parent, null);
  assert.equal(partMesh.checkCollisions, true);
  assert.deepEqual(partEvents, [["damage", "rightArm", 7], ["damage", "rightArm", 0], ["destroyed", "rightArm"]]);
  assert.equal(gameplay.getDetachedParts().length, 1);
  gameplay.dispose();
});


test("enemy AI falls back to melee after its explicitly linked weapon component is destroyed", async () => {
  const ctx = await load();
  const { gameplay, actors } = setup(ctx);
  gameplay.controller.exitMech();
  gameplay.pilot.physicsRoot.position.set(2, 1, 0);
  const enemy = actors.enemy1;
  enemy.enemyDefinition = {
    weapons: { right: { speed: 10, damage: 25, cooldown: 0.2 } }
  };
  enemy.instance.campaignEnemyDefinition = enemy.enemyDefinition;
  enemy.instance.campaignWeaponCallbacks = {
    getMuzzlePosition() { return { x: 1, y: 1, z: 0 }; }
  };
  enemy.instance.campaignParts = {
    rightWeapon: { weaponSide: "right", hp: 5, maxHp: 5 }
  };
  const behavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 6, attackRange: 3, attackCooldown: 0.1,
    damage: 8, chaseSpeed: 2, weaponSide: "right"
  }, { moveToward() {} });
  const combat = gameplay.createEnemyCombatAdapter("enemy1");
  assert.equal(combat.isWeaponAvailable("right"), true);
  const lost = gameplay.damageEnemyPart("enemy1", "rightWeapon", 5, "campaign-player");
  assert.equal(lost.destroyed, true);
  assert.equal(combat.isWeaponAvailable("right"), false);
  const before = gameplay.pilot.hp;
  behavior.update(0.1);
  assert.equal(gameplay.pilot.hp, before - 8);
  behavior.dispose();
  gameplay.dispose();
});



test("voluntary mech exit ejects the pilot upward from the mech roof and starts airborne", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx);
  const mech = gameplay.controller.activeRig;
  const roofY = mech.physicsRoot.position.y + mech.physicsRoot.ellipsoid.y;
  gameplay.controller.exitMech();
  assert.equal(gameplay.controller.mode, "pilot");
  assert.ok(gameplay.pilot.physicsRoot.position.y > roofY);
  assert.ok(gameplay.pilot.isAirborne);
  assert.equal(gameplay.pilot.ejectionState, "launched");
  assert.ok(gameplay.pilot.velocityY > 0);
  assert.ok(gameplay.pilot.ejectionVelocityX < 0, "the pilot receives a small backward impulse");
  gameplay.setEnabled(true);
  const beforeY = gameplay.pilot.physicsRoot.position.y;
  gameplay.update(0.1);
  assert.ok(gameplay.pilot.physicsRoot.position.y > beforeY, "the initial upward impulse must be visible on the first frame");
  const flightPose = gameplay.pilot.pilotVisual;
  assert.ok(flightPose, "the campaign pilot exposes articulated visual parts");
  assert.equal(flightPose.jet.isEnabled(), true, "ejection propulsion is visible during flight");
  assert.notEqual(flightPose.armL.rotation.z, 0, "arms move into a flight pose");
  assert.notEqual(flightPose.legL.rotation.z, 0, "legs move into a flight pose");
  gameplay.pilot.ejectionState = "landed";
  gameplay.pilot.isAirborne = false;
  gameplay.pilot.velocityY = 0;
  gameplay.update(0.05);
  assert.equal(flightPose.jet.isEnabled(), false, "the ejection jet turns off after landing");
  assert.ok(flightPose.armL.rotation.z < -0.55, "arms brace during impact absorption");
  assert.ok(flightPose.legL.rotation.z < -0.65, "legs bend to absorb the landing");
  assert.ok(flightPose.group.rotation.z > 0, "the torso leans into the landing crouch");
  gameplay.update(1);
  assert.ok(Math.abs(flightPose.armL.rotation.z) < 0.001, "arms return smoothly to neutral");
  assert.ok(Math.abs(flightPose.legL.rotation.z) < 0.001, "legs return smoothly to neutral");
  assert.ok(Math.abs(flightPose.group.rotation.z) < 0.001, "torso returns smoothly to neutral");
  gameplay.dispose();
});

test("on-foot pilot uses an articulated gait while walking and running", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  gameplay.controller.exitMech();
  const pilot = gameplay.pilot;
  pilot.ejectionState = "none";
  pilot.isAirborne = false;
  pilot.grounded = true;
  pilot.velocityY = 0;
  pilot.pilotVisual.landingTime = null;
  gameplay.setEnabled(true);
  ctx.dispatch("keydown", { code: "ArrowRight", preventDefault() {} });
  gameplay.update(0.1);
  const walkingLeg = pilot.pilotVisual.legL.rotation.z;
  assert.notEqual(walkingLeg, 0, "walking animates the pilot legs");
  assert.notEqual(pilot.pilotVisual.armL.rotation.z, 0, "walking counter-swings the arms");
  gameplay.update(0.1);
  assert.ok(Math.abs(pilot.pilotVisual.legL.rotation.z) <= 0.88, "running gait stays within articulated range");
  assert.equal(pilot.pilotVisual.jet.isEnabled(), false, "ordinary movement does not activate the ejection jet");
  gameplay.dispose();
});

test("on-foot pilot turns toward movement and recoils only when a weapon fires", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  gameplay.controller.exitMech();
  const pilot = gameplay.pilot;
  pilot.ejectionState = "none";
  pilot.isAirborne = false;
  pilot.grounded = true;
  pilot.velocityY = 0;
  pilot.gravity = 0;
  pilot.pilotVisual.landingTime = null;
  pilot.projectileProfiles = {
    right: { speed: 12, damage: 5, cooldown: 0.5 },
    left: { speed: 12, damage: 5, cooldown: 0.5 }
  };
  gameplay.setEnabled(true);
  ctx.dispatch("keydown", { code: "ArrowLeft", preventDefault() {} });
  gameplay.update(0.1);
  assert.equal(pilot.facing, -1);
  assert.ok(Math.abs(pilot.pilotVisual.group.rotation.y) > 0.1,
    "the pilot visual smoothly turns around when movement changes direction");
  ctx.dispatch("keyup", { code: "ArrowLeft", preventDefault() {} });
  ctx.dispatch("keydown", { code: "KeyJ", preventDefault() {} });
  gameplay.update(0.02);
  assert.ok(pilot.pilotVisual.recoilRight > 0,
    "a successful right-weapon shot starts a short recoil animation");
  const recoilPose = pilot.pilotVisual.armR.rotation.z;
  gameplay.update(0.04);
  assert.notEqual(pilot.pilotVisual.armR.rotation.z, recoilPose,
    "the firing arm visibly recovers from recoil");
  assert.equal(pilot.pilotVisual.recoilLeft, 0,
    "the unused weapon arm does not recoil");
  gameplay.dispose();
});

test("on-foot pilot visibly reacts to nonfatal damage and recovers", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  gameplay.controller.exitMech();
  const pilot = gameplay.pilot;
  pilot.ejectionState = "none";
  pilot.isAirborne = false;
  pilot.grounded = true;
  pilot.velocityY = 0;
  pilot.gravity = 0;
  pilot.pilotVisual.landingTime = null;
  gameplay.setEnabled(true);
  const beforeHp = pilot.hp;
  const hit = gameplay.damagePlayer(12, "enemy-projectile");
  assert.equal(hit.health, beforeHp - 12);
  assert.equal(hit.defeated, false);
  assert.equal(pilot.pilotVisual.hitTime, 0.26);
  gameplay.update(0.05);
  assert.ok(Math.abs(pilot.pilotVisual.group.rotation.z) > 0.01,
    "the pilot recoils briefly from a hit");
  assert.ok(pilot.pilotVisual.material.emissiveColor.r > 0,
    "the pilot flashes to communicate damage");
  gameplay.update(0.3);
  assert.equal(pilot.pilotVisual.hitTime, 0);
  assert.equal(pilot.pilotVisual.material.emissiveColor.r, 0,
    "the damage flash clears after recovery");
  assert.equal(pilot.hp, beforeHp - 12,
    "visual recovery does not restore or otherwise alter health");
  gameplay.dispose();
});

test("pilot death locks controls and plays a short collapse animation", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  gameplay.controller.exitMech();
  const pilot = gameplay.pilot;
  pilot.ejectionState = "none";
  pilot.isAirborne = false;
  pilot.grounded = true;
  pilot.velocityY = 0;
  pilot.gravity = 0;
  gameplay.setEnabled(true);
  const start = pilot.physicsRoot.position.clone();
  const result = gameplay.damagePlayer(100, "enemy-projectile");
  assert.equal(result.defeated, true);
  assert.equal(pilot.pilotVisual.deathTime, 0);
  assert.equal(pilot.pilotVisual.dead, false);
  ctx.dispatch("keydown", { code: "ArrowRight", preventDefault() {} });
  gameplay.update(0.25);
  assert.equal(pilot.physicsRoot.position.x, start.x, "the defeated pilot cannot keep moving");
  assert.ok(pilot.pilotVisual.group.rotation.z < -0.1, "the pilot begins collapsing");
  assert.ok(pilot.pilotVisual.deathTime > 0);
  gameplay.update(0.7);
  assert.equal(pilot.pilotVisual.dead, true, "the death pose settles after the animation");
  assert.equal(pilot.pilotVisual.deathTime, pilot.pilotVisual.deathDuration);
  assert.equal(pilot.pilotVisual.jet.isEnabled(), false);
  assert.equal(gameplay.damagePlayer(1, "late-hit").ignored, true);
  gameplay.dispose();
});

test("destroying the original occupied mech kills the pilot without ejecting", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  assert.equal(gameplay.controller.mode, "mech");
  const result = gameplay.damagePlayer(gameplay.controller.activeRig.hp, "enemy-projectile");
  assert.equal(result.defeated, true);
  assert.equal(gameplay.controller.mode, "pilot");
  assert.equal(gameplay.pilot.hp, 0);
  assert.equal(gameplay.pilot.isAirborne, false);
  assert.equal(gameplay.pilot.ejectionState, "none");
  assert.equal(gameplay.pilot.pilotVisual.deathTime, 0);
  assert.equal(result.deathAnimationDuration, 0.85);
  gameplay.setEnabled(true);
  gameplay.update(0.2);
  assert.ok(Math.abs(gameplay.pilot.pilotVisual.group.rotation.z) > 0.1,
    "the pilot visibly collapses in the direction determined by its facing");
  gameplay.dispose();
});

test("destroying a mech with its pilot inside kills the pilot without a successful ejection", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx);
  gameplay.controller.enterMech("wreck");
  gameplay.damageActor("wreck", 100, "test-destruction");
  assert.equal(gameplay.controller.mode, "pilot");
  assert.equal(gameplay.pilot.hp, 0);
  assert.equal(gameplay.pilot.isAirborne, false);
  assert.equal(gameplay.pilot.ejectionState, "none");
  gameplay.dispose();
});

test("pilot death creates a blood spray and persistent floor pool", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  gameplay.controller.exitMech();
  gameplay.setEnabled(true);
  gameplay.damagePlayer(100, "test");
  const effects = gameplay.getBloodEffects();
  assert.equal(effects.length, 1);
  assert.ok(effects[0].droplets.length > 0, "death emits short-lived blood droplets");
  assert.ok(effects[0].puddle && !effects[0].puddle.disposed, "a blood pool remains on the floor");
  gameplay.update(1);
  assert.equal(gameplay.getBloodEffects()[0].droplets.length, 0, "spray particles disappear after landing");
  assert.ok(!effects[0].puddle.disposed, "the pool persists for the stage");
  gameplay.dispose();
});

test("human enemy death creates blood but non-human enemies do not", async () => {
  const ctx = await load();
  const { gameplay, actors } = setup(ctx, null, (records) => {
    records.enemy1.enemyDefinition = { human: true, stats: { maxHp: 20 } };
    records.enemy1.instance.hp = 20;
    records.enemy1.instance.maxHp = 20;
  });
  const result = gameplay.damageEnemy("enemy1", 20, "player-shot");
  assert.equal(result.destroyed, true);
  assert.equal(gameplay.getBloodEffects().length, 1);
  assert.ok(gameplay.getBloodEffects()[0].droplets.length > 0);
  gameplay.dispose();
});


test("rejected shared pickup claim leaves the pickup available",async()=>{
  const ctx=await load();
  let attempts=0;
  const {gameplay,actors}=setup(ctx,null,records=>{
    records["shared-part-01"]={descriptor:{id:"shared-part-01",kind:"pickup",rewardId:"shared-part"},kind:"pickup",instance:{
      root:new FakeNode("shared-pickup"),campaignActorId:"shared-part-01",campaignKind:"pickup",collected:false
    }};
    records["shared-part-01"].instance.root.position.set(0,1,0);
  },{resolvePlayerId:()=> "player-2",onPickup:event=>{attempts+=1;assert.equal(event.actorId,"shared-part-01");assert.equal(event.playerId,"player-2");return false;}});
  gameplay.controller.exitMech({ eject: false });
  gameplay.pilot.physicsRoot.position.set(0,1,0);
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(attempts,1);
  assert.equal(actors["shared-part-01"].instance.collected,false);
  assert.equal(actors["shared-part-01"].descriptor.collected,undefined);
  assert.equal(actors["shared-part-01"].instance.root.enabled,true);
  gameplay.dispose();
});

test("pilot collects a nearby hidden reward pickup once with the existing interaction key",async()=>{
  const ctx=await load();
  const pickups=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    records["hidden-part-01"]={descriptor:{id:"hidden-part-01",kind:"pickup",rewardId:"hidden-part"},kind:"pickup",instance:{
      root:new FakeNode("hidden-pickup"),campaignActorId:"hidden-part-01",campaignKind:"pickup",collected:false
    }};
    records["hidden-part-01"].instance.root.position.set(0,1,0);
  },{onPickup:event=>pickups.push(event.rewardId)});
  gameplay.controller.exitMech({ eject: false });
  gameplay.pilot.physicsRoot.position.set(0,1,0);
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(actors["hidden-part-01"].instance.collected,true);
  assert.equal(actors["hidden-part-01"].descriptor.collected,true);
  assert.equal(actors["hidden-part-01"].instance.root.enabled,false);
  assert.deepEqual(pickups,["hidden-part"]);
  ctx.dispatch("keyup",{code:"KeyE"});
  gameplay.update(.016);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.deepEqual(pickups,["hidden-part"]);
  gameplay.dispose();
});

test("dynamic enemy removal disposes its AI behavior, collider, and calibrated part hitboxes",async()=>{
  const ctx=await load();
  const armMesh=new FakeMesh("enemy-removal-arm");
  const {gameplay,actors}=setup(ctx,null,records=>{
    records.enemy1.instance.campaignParts={leftArm:{mesh:armMesh,hp:20,maxHp:20}};
    records.enemy1.instance.campaignEnemyDefinition={
      stats:{maxHp:40},
      partCollisionBounds:{leftArm:{
        size:{width:.4,height:.8,depth:.3},
        offset:{x:0,y:.1,z:0}
      }}
    };
  });
  const behavior=gameplay.createEnemyBehavior("enemy1",{
    detectionRange:10,attackRange:2,attackCooldown:1,damage:5,chaseSpeed:2
  });
  const physics=actors.enemy1.instance.physicsRoot;
  const proxy=armMesh.metadata.campaignPartHitboxProxy;
  assert.ok(physics);
  assert.ok(proxy);
  assert.equal(behavior.getSnapshot().disposed,false);
  assert.equal(gameplay.removeEnemyActor("enemy1"),true);
  assert.equal(behavior.getSnapshot().disposed,true);
  assert.equal(physics.isDisposed(),true);
  assert.equal(proxy.isDisposed(),true,"removing an enemy must not leave its child hitbox in the scene");
  assert.equal(gameplay.removeEnemyActor("enemy1"),false);
  gameplay.dispose();
});

test("pickup remains visible until an asynchronous host claim is accepted",async()=>{
  const ctx=await load();
  let resolveClaim;
  let attempts=0;
  const claimPromise=new Promise(resolve=>{resolveClaim=resolve;});
  const {gameplay,actors}=setup(ctx,null,records=>{
    records["network-pickup"]={descriptor:{id:"network-pickup",kind:"pickup",rewardId:"network-part"},kind:"pickup",instance:{
      root:new FakeNode("network-pickup-visual"),campaignActorId:"network-pickup",campaignKind:"pickup",collected:false
    }};
    records["network-pickup"].instance.root.position.set(0,1,0);
  },{onPickup:()=>{attempts+=1;return claimPromise;}});
  gameplay.controller.exitMech({eject:false});
  gameplay.pilot.physicsRoot.position.set(0,1,0);
  gameplay.setEnabled(true);
  ctx.dispatch("keydown",{code:"KeyE",preventDefault(){}});
  gameplay.update(.016);
  assert.equal(attempts,1);
  assert.equal(actors["network-pickup"].instance.collected,false);
  assert.equal(actors["network-pickup"].instance.root.enabled,true);
  resolveClaim(true);
  await claimPromise;
  await Promise.resolve();
  assert.equal(actors["network-pickup"].instance.collected,true);
  assert.equal(actors["network-pickup"].descriptor.collected,true);
  assert.equal(actors["network-pickup"].instance.root.enabled,false);
  gameplay.dispose();
});

test("campaign gameplay exports player and enemy network state and applies authoritative enemy transforms",async()=>{
  const ctx=await load();
  const {gameplay,actors}=setup(ctx);
  actors.enemy1.descriptor.enemyDefinitionId = "raider";
  actors.enemy1.descriptor.position = { x: 2, y: 1, z: 0 };
  const snapshot=gameplay.getNetworkSnapshot("pilot-01");
  assert.equal(snapshot.player.playerId,"pilot-01");
  assert.ok(Number.isFinite(snapshot.player.position.x));
  const networkEnemy = snapshot.enemies.find(enemy=>enemy.actorId==="enemy1");
  assert.ok(networkEnemy);
  assert.equal(networkEnemy.enemyDefinitionId,"raider");
  assert.equal(networkEnemy.spawnPosition.x,2);
  assert.equal(networkEnemy.spawnPosition.y,1);
  assert.equal(networkEnemy.spawnPosition.z,0);
  assert.equal(gameplay.applyNetworkEnemyState({
    actorId:"enemy1",position:{x:7,y:2,z:0},hp:35,maxHp:100,facing:-1,destroyed:false
  }),true);
  const updated=gameplay.getNetworkSnapshot("pilot-01").enemies.find(enemy=>enemy.actorId==="enemy1");
  assert.equal(updated.position.x,7);
  assert.equal(updated.hp,35);
  assert.equal(updated.facing,-1);
  assert.equal(gameplay.setEnemyAuthority(false),false);
  assert.equal(gameplay.damageEnemy("enemy1",10,"client-shot").reason,"enemy-authority-is-remote");
  gameplay.dispose();
});


test("destroyed ship sectors apply command lock and reduced player mobility", async () => {
  const ctx = await load();
  const { gameplay } = setup(ctx, {});
  gameplay.controller.exitMech({ eject: false });
  const pilot = gameplay.pilot;
  pilot.gravity = 0;
  pilot.grounded = true;
  pilot.velocityY = 0;
  gameplay.setEnabled(true);
  const startX = pilot.physicsRoot.position.x;
  gameplay.setDefenseConsequence("reduce-mobility", true);
  ctx.dispatch("keydown", { code: "ArrowRight", preventDefault() {} });
  gameplay.update(0.1);
  const reducedDistance = pilot.physicsRoot.position.x - startX;
  gameplay.setDefenseConsequence("reduce-mobility", false);
  pilot.physicsRoot.position.x = startX;
  gameplay.update(0.1);
  const normalDistance = pilot.physicsRoot.position.x - startX;
  assert.ok(reducedDistance > 0 && reducedDistance < normalDistance);
  gameplay.setDefenseConsequence("disable-command", true);
  pilot.physicsRoot.position.x = startX;
  gameplay.update(0.1);
  assert.equal(pilot.physicsRoot.position.x, startX);
  assert.deepEqual(gameplay.getDefenseConsequences(), ["disable-command"]);
  gameplay.setDefenseConsequence("disable-command", false);
  assert.deepEqual(gameplay.getDefenseConsequences(), []);
  gameplay.dispose();
});


test("calibrated enemy bounds define the runtime collider size and origin offset", async () => {
  const ctx = await load();
  const bounds = {
    size: { width: 1.2, height: 2.2, depth: 0.8 },
    offset: { x: 0.25, y: 1.25, z: -0.1 }
  };
  const { gameplay, actors } = setup(ctx, null, records => {
    records.enemy1.instance.campaignCollisionBounds = bounds;
    records.enemy1.instance.campaignEnemyDefinition = { stats: { maxHp: 40 } };
  });
  const behavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  const enemy = actors.enemy1.instance;
  assert.deepEqual(
    [enemy.physicsRoot.ellipsoid.x, enemy.physicsRoot.ellipsoid.y, enemy.physicsRoot.ellipsoid.z],
    [0.6, 1.1, 0.4]
  );
  assert.deepEqual(
    [enemy.physicsRoot.position.x, enemy.physicsRoot.position.y, enemy.physicsRoot.position.z],
    [2.25, 2.25, -0.1]
  );
  assert.deepEqual(
    [enemy.root.position.x, enemy.root.position.y, enemy.root.position.z],
    [-0.25, -1.25, 0.1]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(enemy.physicsRoot.metadata.campaignCollisionBounds)), bounds);
  behavior.dispose();
  gameplay.dispose();
});

test("calibrated enemy bounds update a prefab-provided physics collider", async () => {
  const ctx = await load();
  const bounds = {
    size: { width: 1.4, height: 2.6, depth: 0.9 },
    offset: { x: -0.2, y: 1.4, z: 0.15 }
  };
  const existingPhysicsRoot = new FakeMesh("prefab-enemy-physics");
  existingPhysicsRoot.position.set(2, 1, 0);
  existingPhysicsRoot.metadata = { prefabCollider: true };
  const { gameplay, actors } = setup(ctx, null, records => {
    records.enemy1.instance.campaignCollisionBounds = bounds;
    records.enemy1.instance.physicsRoot = existingPhysicsRoot;
    records.enemy1.instance.campaignEnemyDefinition = { stats: { maxHp: 40 } };
  });
  const behavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  const enemy = actors.enemy1.instance;
  assert.equal(enemy.physicsRoot, existingPhysicsRoot);
  assert.deepEqual(
    [existingPhysicsRoot.ellipsoid.x, existingPhysicsRoot.ellipsoid.y, existingPhysicsRoot.ellipsoid.z],
    [0.7, 1.3, 0.45]
  );
  assert.deepEqual(
    [existingPhysicsRoot.ellipsoidOffset.x, existingPhysicsRoot.ellipsoidOffset.y, existingPhysicsRoot.ellipsoidOffset.z],
    [-0.2, 1.4, 0.15]
  );
  assert.equal(existingPhysicsRoot.metadata.prefabCollider, true);
  assert.deepEqual(JSON.parse(JSON.stringify(existingPhysicsRoot.metadata.campaignCollisionBounds)), bounds);
  behavior.dispose();
  gameplay.dispose();
  assert.equal(existingPhysicsRoot.isDisposed(), true);
});

test("enemy part collision bounds configure individual prefab hitboxes", async () => {
  const ctx = await load();
  const armMesh = new FakeMesh("enemy-left-arm");
  armMesh.metadata = { prefabPart: "leftArm" };
  const bounds = {
    size: { width: 0.42, height: 0.86, depth: 0.28 },
    offset: { x: -0.08, y: 0.12, z: 0.03 }
  };
  const { gameplay, actors } = setup(ctx, null, records => {
    records.enemy1.instance.campaignParts = { leftArm: { mesh: armMesh, hp: 25, maxHp: 25 } };
    records.enemy1.instance.campaignEnemyDefinition = {
      stats: { maxHp: 40 },
      partCollisionBounds: { leftArm: bounds }
    };
  });
  const behavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  assert.deepEqual(
    [armMesh.ellipsoid.x, armMesh.ellipsoid.y, armMesh.ellipsoid.z],
    [0.21, 0.43, 0.14]
  );
  assert.deepEqual(
    [armMesh.ellipsoidOffset.x, armMesh.ellipsoidOffset.y, armMesh.ellipsoidOffset.z],
    [-0.08, 0.12, 0.03]
  );
  assert.equal(armMesh.checkCollisions, true);
  assert.equal(armMesh.isPickable, false,
    "the visual mesh must not compete with its calibrated raycast hitbox");
  const hitbox = armMesh.metadata.campaignPartHitboxProxy;
  assert.ok(hitbox, "a dedicated raycast proxy is created for calibrated bounds");
  assert.equal(hitbox.parent, armMesh, "the hitbox follows the part's full transform hierarchy");
  assert.deepEqual(JSON.parse(JSON.stringify(hitbox.geometryOptions)), { width: 0.42, height: 0.86, depth: 0.28 });
  assert.deepEqual([hitbox.position.x, hitbox.position.y, hitbox.position.z], [-0.08, 0.12, 0.03]);
  assert.equal(hitbox.checkCollisions, true);
  assert.equal(hitbox.isPickable, true);
  assert.equal(hitbox.metadata.campaignActorId, "enemy1");
  assert.equal(hitbox.metadata.campaignPartId, "leftArm");
  assert.equal(armMesh.metadata.prefabPart, "leftArm");
  assert.equal(armMesh.metadata.campaignPartId, "leftArm");
  assert.deepEqual(JSON.parse(JSON.stringify(armMesh.metadata.campaignPartCollisionBounds)), bounds);
  behavior.dispose();
  gameplay.dispose();
});

test("calibrated part hitboxes inherit the prefab part transform hierarchy", async () => {
  const ctx = await load();
  const parent = new FakeNode("enemy-armature");
  parent.position.set(3, 2, -1);
  parent.scaling.set(1.5, 0.8, 2);
  parent.rotation = new Vector3(0, Math.PI / 2, 0);
  const armMesh = new FakeMesh("enemy-transformed-arm");
  armMesh.parent = parent;
  armMesh.position.set(0.4, 0.7, 0.2);
  armMesh.rotation = new Vector3(0.2, 0.6, -0.1);
  armMesh.scaling.set(0.9, 1.1, 1.2);
  const bounds = {
    size: { width: 0.5, height: 0.9, depth: 0.3 },
    offset: { x: 0.1, y: -0.05, z: 0.02 }
  };
  const { gameplay } = setup(ctx, null, records => {
    records.enemy1.instance.campaignParts = {
      rightArm: { mesh: armMesh, hp: 20, maxHp: 20 }
    };
    records.enemy1.instance.campaignEnemyDefinition = {
      stats: { maxHp: 40 },
      partCollisionBounds: { rightArm: bounds }
    };
  });
  gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  const proxy = armMesh.metadata.campaignPartHitboxProxy;
  assert.ok(proxy);
  assert.equal(proxy.parent, armMesh, "the proxy must remain below the animated part mesh");
  assert.equal(armMesh.parent, parent, "the prefab armature hierarchy must remain intact");
  assert.deepEqual([armMesh.position.x, armMesh.position.y, armMesh.position.z], [0.4, 0.7, 0.2]);
  assert.deepEqual([armMesh.scaling.x, armMesh.scaling.y, armMesh.scaling.z], [0.9, 1.1, 1.2]);
  assert.deepEqual([armMesh.rotation.x, armMesh.rotation.y, armMesh.rotation.z], [0.2, 0.6, -0.1]);
  assert.deepEqual([proxy.position.x, proxy.position.y, proxy.position.z], [0.1, -0.05, 0.02]);
  assert.deepEqual([proxy.scaling.x, proxy.scaling.y, proxy.scaling.z], [1, 1, 1]);
  assert.deepEqual(JSON.parse(JSON.stringify(proxy.geometryOptions)), { width: 0.5, height: 0.9, depth: 0.3 });
  gameplay.dispose();
});

test("player projectile raycast damages and disposes the calibrated enemy part hitbox", async () => {
  const ctx = await load();
  const armMesh = new FakeMesh("enemy-raycast-arm");
  armMesh.position.set(2.4, 1.45, 0);
  const partEvents = [];
  const bounds = {
    size: { width: 0.42, height: 0.86, depth: 0.28 },
    offset: { x: 0, y: 0, z: 0 }
  };
  const { gameplay, actors, scene } = setup(ctx, null, records => {
    records.enemy1.instance.campaignParts = {
      rightArm: { mesh: armMesh, hp: 12, maxHp: 12 }
    };
    records.enemy1.instance.campaignEnemyDefinition = {
      stats: { maxHp: 40 },
      partCollisionBounds: { rightArm: bounds }
    };
    records.enemy1.instance.campaignDamageCallbacks = {
      onPartDamage(event) { partEvents.push({ stage: "damage", health: event.health }); },
      onPartDestroyed(event) { partEvents.push({ stage: "destroyed", partId: event.partId }); }
    };
  });
  gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  const proxy = armMesh.metadata.campaignPartHitboxProxy;
  assert.ok(proxy);
  gameplay.activeRig.projectileProfiles.right = {
    speed: 12, damage: 12, cooldown: 0.1, muzzleOffset: { x: 0.52, y: 0.45 }
  };
  let raycastChecks = 0;
  scene.pickWithRay = (ray, predicate) => {
    raycastChecks += 1;
    if (predicate && predicate(proxy)) {
      return { hit: true, distance: Math.min(ray.length, 0.1), pickedMesh: proxy,
        pickedPoint: { x: 2.4, y: 1.45, z: 0 } };
    }
    return { hit: false };
  };
  gameplay.setEnabled(true);
  ctx.dispatch("keydown", { code: "KeyJ", preventDefault() {} });
  gameplay.update(0.2);
  assert.ok(raycastChecks > 0, "the projectile update must query the scene raycast");
  assert.equal(actors.enemy1.instance.campaignParts.rightArm.hp, 0);
  assert.equal(actors.enemy1.instance.campaignParts.rightArm.destroyed, true);
  assert.deepEqual(partEvents, [
    { stage: "damage", health: 0 },
    { stage: "destroyed", partId: "rightArm" }
  ]);
  assert.equal(proxy.checkCollisions, false);
  assert.equal(proxy.isPickable, false);
  assert.equal(proxy.isDisposed(), true);
  assert.equal(gameplay.getProjectiles().length, 0, "the impacting projectile is consumed");
  gameplay.dispose();
});

test("re-registering enemy parts rebuilds a hitbox when calibrated dimensions change", async () => {
  const ctx = await load();
  const firstBounds = {
    size: { width: 0.42, height: 0.86, depth: 0.28 },
    offset: { x: -0.08, y: 0.12, z: 0.03 }
  };
  const secondBounds = {
    size: { width: 0.64, height: 1.1, depth: 0.36 },
    offset: { x: 0.04, y: 0.2, z: -0.02 }
  };
  const armMesh = new FakeMesh("enemy-resizable-arm");
  const { gameplay, actors } = setup(ctx, null, records => {
    records.enemy1.instance.campaignParts = { leftArm: { mesh: armMesh, hp: 25, maxHp: 25 } };
    records.enemy1.instance.campaignEnemyDefinition = {
      stats: { maxHp: 40 }, partCollisionBounds: { leftArm: firstBounds }
    };
  });
  const firstBehavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  const firstProxy = armMesh.metadata.campaignPartHitboxProxy;
  assert.deepEqual(JSON.parse(JSON.stringify(firstProxy.geometryOptions)),
    { width: 0.42, height: 0.86, depth: 0.28 });
  actors.enemy1.instance.campaignEnemyDefinition.partCollisionBounds.leftArm = secondBounds;
  const secondBehavior = gameplay.createEnemyBehavior("enemy1", {
    detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
  }, { moveToward() {} });
  const secondProxy = armMesh.metadata.campaignPartHitboxProxy;
  assert.notEqual(secondProxy, firstProxy, "stale geometry is replaced instead of silently reused");
  assert.equal(firstProxy.isDisposed(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(secondProxy.geometryOptions)),
    { width: 0.64, height: 1.1, depth: 0.36 });
  assert.deepEqual([secondProxy.position.x, secondProxy.position.y, secondProxy.position.z],
    [0.04, 0.2, -0.02]);
  assert.deepEqual(JSON.parse(JSON.stringify(secondProxy.metadata.campaignPartCollisionBounds)), secondBounds);
  firstBehavior.dispose();
  secondBehavior.dispose();
  gameplay.dispose();
});

test("calibrated neutral mech bounds survive activation and size its physics collider", async () => {
  const ctx = await load();
  const bounds = {
    size: { width: 1.6, height: 2.4, depth: 1.0 },
    offset: { x: -0.1, y: 1.3, z: 0.15 }
  };
  const { gameplay, actors } = setup(ctx, null, records => {
    records.wreck.instance.campaignCollisionBounds = bounds;
    records.wreck.instance.root.position.set(4, 1, 0);
  });
  gameplay.controller.enterMech("wreck");
  const rig = gameplay.controller.activeRig;
  assert.deepEqual(
    [rig.physicsRoot.ellipsoid.x, rig.physicsRoot.ellipsoid.y, rig.physicsRoot.ellipsoid.z],
    [0.8, 1.2, 0.5]
  );
  assert.deepEqual(
    [rig.physicsRoot.position.x, rig.physicsRoot.position.y, rig.physicsRoot.position.z],
    [3.9, 2.3, 0.15]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(rig.physicsRoot.metadata.campaignCollisionBounds)), bounds);
  gameplay.dispose();
});


test("Babylon NullEngine raycasts the invisible part proxy and stops hitting it after destruction", async () => {
  const engine = new Babylon.NullEngine();
  const scene = new Babylon.Scene(engine);
  let gameplay = null;
  try {
    const ctx = await load(Babylon);
    const armMesh = Babylon.MeshBuilder.CreateBox("babylon-raycast-arm", { size: 1 }, scene);
    armMesh.position.set(0, 1.2, 0);
    const bounds = {
      size: { width: 0.6, height: 0.8, depth: 0.4 },
      offset: { x: 0, y: 0, z: 0 }
    };
    const setupResult = setup(ctx, null, records => {
      records.enemy1.instance.campaignParts = {
        rightArm: { mesh: armMesh, hp: 10, maxHp: 10 }
      };
      records.enemy1.instance.campaignEnemyDefinition = {
        stats: { maxHp: 40 },
        partCollisionBounds: { rightArm: bounds }
      };
    }, null, Babylon, scene);
    gameplay = setupResult.gameplay;
    gameplay.createEnemyBehavior("enemy1", {
      detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
    }, { moveToward() {} });

    const proxy = armMesh.metadata.campaignPartHitboxProxy;
    assert.ok(proxy, "calibrated hitbox proxy exists");
    assert.equal(proxy.visibility, 0, "the raycast proxy remains invisible");
    assert.equal(proxy.isVisible, true, "Babylon must keep the proxy eligible for picking");
    armMesh.computeWorldMatrix(true);
    proxy.computeWorldMatrix(true);
    const center = proxy.getAbsolutePosition();
    const origin = center.add(new Babylon.Vector3(0, 0, -5));
    const ray = new Babylon.Ray(origin, new Babylon.Vector3(0, 0, 1), 10);
    const firstPick = scene.pickWithRay(ray, mesh => mesh === proxy);
    assert.equal(firstPick.hit, true, "the real Babylon scene raycast must hit the invisible proxy");
    assert.equal(firstPick.pickedMesh, proxy);

    const damage = gameplay.damageEnemyPart("enemy1", "rightArm", 10, "babylon-raycast-test", center);
    assert.equal(damage.destroyed, true);
    assert.equal(proxy.isPickable, false);
    assert.equal(proxy.isDisposed(), true, "destroyed part proxies must be disposed");
    assert.equal(armMesh.isPickable, false, "the detached visual mesh must not become an uncalibrated hit target");
    const secondPick = scene.pickWithRay(ray, mesh => !!mesh && mesh.checkCollisions === true && !!mesh.metadata && (!!mesh.metadata.campaignStageId || !!mesh.metadata.campaignActorId));
    assert.equal(secondPick.hit, false, "destroyed part hitboxes must no longer be raycast targets");
  } finally {
    if (gameplay) gameplay.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test("Babylon NullEngine removes every enemy part hitbox when its actor is removed", async () => {
  const engine = new Babylon.NullEngine();
  const scene = new Babylon.Scene(engine);
  let gameplay = null;
  try {
    const ctx = await load(Babylon);
    const armMesh = Babylon.MeshBuilder.CreateBox("babylon-remove-arm", { size: 1 }, scene);
    armMesh.position.set(0.5, 1, 0);
    const bounds = {
      size: { width: 0.5, height: 0.8, depth: 0.3 },
      offset: { x: 0.02, y: 0.04, z: 0 }
    };
    const setupResult = setup(ctx, null, records => {
      records.enemy1.instance.campaignParts = {
        leftArm: { mesh: armMesh, hp: 20, maxHp: 20 }
      };
      records.enemy1.instance.campaignEnemyDefinition = {
        stats: { maxHp: 40 },
        partCollisionBounds: { leftArm: bounds }
      };
    }, null, Babylon, scene);
    gameplay = setupResult.gameplay;
    gameplay.createEnemyBehavior("enemy1", {
      detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
    }, { moveToward() {} });
    const proxy = armMesh.metadata.campaignPartHitboxProxy;
    assert.ok(proxy);
    assert.equal(scene.pickWithRay(new Babylon.Ray(
      proxy.getAbsolutePosition().add(new Babylon.Vector3(0, 0, -4)),
      new Babylon.Vector3(0, 0, 1), 8
    ), mesh => mesh === proxy).hit, true);
    assert.equal(gameplay.removeEnemyActor("enemy1"), true);
    assert.equal(proxy.isDisposed(), true, "actor removal disposes the child hitbox proxy");
    assert.equal(scene.getMeshByUniqueId(proxy.uniqueId), null,
      "removed enemy hitboxes must no longer exist in the Babylon scene");
    assert.equal(scene.pickWithRay(new Babylon.Ray(
      new Babylon.Vector3(0.52, 1.04, -4), new Babylon.Vector3(0, 0, 1), 8
    ), mesh => mesh === proxy).hit, false);
  } finally {
    if (gameplay) gameplay.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test("Babylon NullEngine applies the full prefab transform matrix to calibrated part hitboxes", async () => {
  const engine = new Babylon.NullEngine();
  const scene = new Babylon.Scene(engine);
  try {
    const ctx = await load(Babylon);
    const parent = new Babylon.TransformNode("babylon-enemy-armature", scene);
    parent.position.set(3, 2, -1);
    parent.scaling.set(1.5, 0.8, 2);
    parent.rotation.set(0.15, Math.PI / 2, -0.2);
    const armMesh = Babylon.MeshBuilder.CreateBox("babylon-enemy-arm", { size: 1 }, scene);
    armMesh.parent = parent;
    armMesh.position.set(0.4, 0.7, 0.2);
    armMesh.rotation.set(0.2, 0.6, -0.1);
    armMesh.scaling.set(0.9, 1.1, 1.2);
    const bounds = {
      size: { width: 0.5, height: 0.9, depth: 0.3 },
      offset: { x: 0.1, y: -0.05, z: 0.02 }
    };
    const { gameplay } = setup(ctx, null, records => {
      records.enemy1.instance.campaignParts = {
        rightArm: { mesh: armMesh, hp: 20, maxHp: 20 }
      };
      records.enemy1.instance.campaignEnemyDefinition = {
        stats: { maxHp: 40 },
        partCollisionBounds: { rightArm: bounds }
      };
    }, null, Babylon, scene);

    gameplay.createEnemyBehavior("enemy1", {
      detectionRange: 8, attackRange: 3, attackCooldown: 0.5, damage: 5, chaseSpeed: 2
    }, { moveToward() {} });

    const proxy = armMesh.metadata.campaignPartHitboxProxy;
    assert.ok(proxy, "adapter creates a Babylon mesh proxy");
    assert.equal(proxy.parent, armMesh);
    armMesh.computeWorldMatrix(true);
    proxy.computeWorldMatrix(true);

    const localCenter = new Babylon.Vector3(bounds.offset.x, bounds.offset.y, bounds.offset.z);
    const expectedCenter = Babylon.Vector3.TransformCoordinates(localCenter, armMesh.getWorldMatrix());
    const actualCenter = proxy.getAbsolutePosition();
    const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5,
      `expected ${expected}, received ${actual}`);
    close(actualCenter.x, expectedCenter.x);
    close(actualCenter.y, expectedCenter.y);
    close(actualCenter.z, expectedCenter.z);

    const half = [bounds.size.width / 2, bounds.size.height / 2, bounds.size.depth / 2];
    const expectedCorners = [];
    for (const x of [-half[0], half[0]]) {
      for (const y of [-half[1], half[1]]) {
        for (const z of [-half[2], half[2]]) {
          expectedCorners.push(Babylon.Vector3.TransformCoordinates(
            new Babylon.Vector3(bounds.offset.x + x, bounds.offset.y + y, bounds.offset.z + z),
            armMesh.getWorldMatrix()
          ));
        }
      }
    }
    const expectedMin = [0, 1, 2].map(axis => Math.min(...expectedCorners.map(point => [point.x, point.y, point.z][axis])));
    const expectedMax = [0, 1, 2].map(axis => Math.max(...expectedCorners.map(point => [point.x, point.y, point.z][axis])));
    const box = proxy.getBoundingInfo().boundingBox;
    [box.minimumWorld.x, box.minimumWorld.y, box.minimumWorld.z].forEach((value, axis) => close(value, expectedMin[axis]));
    [box.maximumWorld.x, box.maximumWorld.y, box.maximumWorld.z].forEach((value, axis) => close(value, expectedMax[axis]));

    gameplay.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test("metallic worm movement callbacks hide during burrowing and reveal on lava emergence", async () => {
  const source = await readFile(new URL("../../src/campaign/gameplay-adapter.js", import.meta.url), "utf8");
  assert.match(source, /moveUnderground: actor\.campaignBossType === 'metal_worm' \? function \(position, speed, dt\)/);
  assert.match(source, /var activeBurrowState = null;[\s\S]*?var burrowActorId = actor\.campaignActorId \|\| actor\.id \|\| null;/);
  assert.match(source, /activeBurrowState = \{ actor: actor, surface: surface \};/);
  assert.match(source, /activeBurrowState\.actor !== actor/);
  assert.match(source, /return \{ handled: true, actorId: burrowActorId, surfaceId: surfaceId, ventId: ventId, distance: selectedDistance \};/);
  assert.match(source, /visual\.setEnabled\(false\);[\s\S]*?physics\.position\.x \+= undergroundDx/);
  assert.match(source, /campaignBurrowable !== true/);
  assert.match(source, /no-contiguous-burrowable-surface/);
  assert.match(source, /physics\.checkCollisions = false/);
  assert.match(source, /campaignBurrowDepth/);
  assert.match(source, /physics\.checkCollisions = true/);
  assert.match(source, /campaignLavaVent !== true/);
  assert.match(source, /campaignLavaVentRadius/);
  assert.match(source, /campaignLavaVentBurrowSurfaceId !== activeBurrowSurface\.metadata\.sceneObjectId/);
  assert.match(source, /no-configured-lava-vent-in-range/);
  assert.match(source, /ventWithinBurrowSurface/);
  assert.match(source, /physics\.position\.x = selectedVent\.position\.x/);
  assert.match(source, /physics\.position\.y = selectedVent\.position\.y \+ selectedVentSize\.height \/ 2 \+ halfHeight/);
  assert.match(source, /emergeFromLava: actor\.campaignBossType === 'metal_worm' \? function \(\)/);
  assert.match(source, /visual\.setEnabled\(true\)/);
  assert.match(source, /attackUnderground: actor\.campaignBossType === 'metal_worm' \? function \(targetActorId, config\)/);
  assert.match(source, /worm-target-out-of-range/);
  assert.match(source, /actor\.campaignCombat\.damageTarget\(targetActorId, damage\)/);
});


test("metallic worm underground strike damages the player only on the authoritative host and inside range",async()=>{
  const ctx=await load();
  const {gameplay,actors}=setup(ctx,null,records=>{
    const worm=records.enemy1.instance;
    worm.campaignBossType="metal_worm";
    worm.campaignBossActor=true;
    worm.campaignEnemyDefinition={stats:{maxHp:300}};
    worm.root.position.set(2,1,0);
  });
  const attacks=[];
  gameplay.createEnemyBehavior("enemy1",{
    detectionRange:20,attackRange:4,attackCooldown:1,damage:9,chaseSpeed:1,
    tactic:"boss-underground-lava",bossPhaseDuration:2
  },{
    onAttack(event){attacks.push(event);}
  });
  gameplay.setEnabled(true);
  const startingHealth=gameplay.activeRig.hp;

  gameplay.setEnemyAuthority(false);
  gameplay.update(0.1);
  assert.equal(gameplay.activeRig.hp,startingHealth,
    "a non-authoritative client must not run the worm damage cycle");
  assert.equal(attacks.length,0);

  gameplay.setEnemyAuthority(true);
  gameplay.update(0.1);
  assert.equal(gameplay.activeRig.hp,startingHealth-9,
    "the host routes the underground strike through the player damage adapter");
  assert.equal(attacks.length,1);
  assert.equal(attacks[0].damage,9);
  assert.equal(attacks[0].attackType,"underground-strike");
  assert.equal(attacks[0].result.targetId,gameplay.playerTargetId);

  actors.enemy1.instance.physicsRoot.position.set(12,1.78,0);
  for(let i=0;i<6;i++) gameplay.update(0.25);
  assert.equal(gameplay.activeRig.hp,startingHealth-9,
    "a target outside the configured underground attack range receives no further damage");
  assert.equal(attacks.length,1,
    "out-of-range strike attempts must not emit successful-hit feedback");
  gameplay.dispose();
});


test("remote metallic worm boss phases and attacks update visuals exactly once",async()=>{
  const ctx=await load();
  const phaseEvents=[],attackEvents=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    const worm=records.enemy1.instance;
    worm.campaignBossType="metal_worm";
    worm.campaignBossVisualCallbacks={
      onPhase(event){phaseEvents.push(event);},
      onAttack(event){attackEvents.push(event);}
    };
  });
  const base={
    actorId:"enemy1",position:{x:3,y:1.78,z:0},hp:280,maxHp:300,
    facing:1,destroyed:false,parts:{},
    boss:{
      type:"metal_worm",phase:"subterranean",phaseIndex:4,attackIndex:2,
      lastAttack:{
        attackIndex:2,targetId:"campaign-player",damage:7,
        phaseType:"subterranean",attackType:"underground-strike"
      }
    }
  };
  assert.equal(gameplay.applyNetworkEnemyState(base),true);
  assert.equal(phaseEvents.length,1);
  assert.equal(phaseEvents[0].phaseType,"subterranean");
  assert.equal(phaseEvents[0].networkReplicated,true);
  assert.equal(attackEvents.length,1);
  assert.equal(attackEvents[0].damage,7);
  assert.equal(attackEvents[0].networkReplicated,true);

  assert.equal(gameplay.applyNetworkEnemyState(base),true);
  assert.equal(phaseEvents.length,1,"duplicate phase snapshots do not replay phase animations");
  assert.equal(attackEvents.length,1,"duplicate attack snapshots do not replay hit feedback");

  const next={
    ...base,
    boss:{
      type:"metal_worm",phase:"surface-attack",phaseIndex:5,attackIndex:3,
      lastAttack:{
        attackIndex:3,targetId:"campaign-player",damage:11,
        phaseType:"surface-attack",attackType:null
      }
    }
  };
  assert.equal(gameplay.applyNetworkEnemyState(next),true);
  assert.equal(phaseEvents.length,2);
  assert.equal(phaseEvents[1].phaseType,"surface-attack");
  assert.equal(attackEvents.length,2);
  assert.equal(attackEvents[1].damage,11);
  gameplay.dispose();
});


test("metallic worm surface strike routes damage through authoritative player combat",async()=>{
  const ctx=await load();
  const {gameplay,actors}=setup(ctx,null,records=>{
    const worm=records.enemy1.instance;
    worm.campaignBossType="metal_worm";
    worm.campaignBossActor=true;
    worm.campaignEnemyDefinition={stats:{maxHp:300}};
    worm.root.position.set(2,1,0);
  });
  const attacks=[];
  gameplay.createEnemyBehavior("enemy1",{
    detectionRange:20,attackRange:4,attackCooldown:0.1,damage:9,chaseSpeed:1,
    tactic:"boss-underground-lava",bossPhaseDuration:0.1,
    wormAttackSequence:["subterranean","surface-attack"]
  },{
    onAttack(event){attacks.push(event);}
  });
  gameplay.setEnabled(true);
  const startingHealth=gameplay.activeRig.hp;
  gameplay.setEnemyAuthority(false);
  gameplay.update(0.05);
  gameplay.update(0.1);
  assert.equal(gameplay.activeRig.hp,startingHealth,
    "clients do not apply either underground or surface boss damage");
  assert.equal(attacks.length,0);

  gameplay.setEnemyAuthority(true);
  gameplay.update(0.05);
  assert.equal(gameplay.activeRig.hp,startingHealth-9);
  gameplay.update(0.1);
  assert.equal(gameplay.activeRig.hp,startingHealth-18,
    "the surface phase applies its strike through player combat");
  assert.equal(attacks.length,2);
  assert.equal(attacks[0].attackType,"underground-strike");
  assert.equal(attacks[1].attackType,"surface-strike");
  assert.equal(attacks[1].phaseType,"surface-attack");
  assert.equal(attacks[1].damage,9);
  assert.equal(attacks[1].result.targetId,gameplay.playerTargetId);
  gameplay.dispose();
});


test("replicated health keeps three metallic worm boss bars independent",async()=>{
  const ctx=await load();
  function element(){
    return {
      style:{},children:[],attributes:{},parentNode:null,
      setAttribute(name,value){this.attributes[name]=value;},
      appendChild(child){child.parentNode=this;this.children.push(child);return child;},
      removeChild(child){this.children=this.children.filter(item=>item!==child);child.parentNode=null;}
    };
  }
  ctx.document={body:element(),createElement:element};
  const {gameplay,actors}=setup(ctx,null,records=>{
    for(let index=1;index<=3;index++){
      const id="worm-"+index;
      const instance={
        root:new FakeNode(id+"-visual"),campaignActorId:id,campaignKind:"enemy",
        campaignBossType:"metal_worm",campaignBossActor:true,
        campaignEnemyDefinition:{visualId:"mw.boss.metal-worm",name:"Giant Metallic Worm "+index,
          visualConfig:{archetype:"boss"},stats:{maxHp:300}},
        hp:300,maxHp:300,destroyed:false
      };
      records[id]={descriptor:{id,kind:"enemy",position:{x:index,y:1,z:0}},kind:"enemy",
        enemyDefinition:instance.campaignEnemyDefinition,instance};
    }
  });
  const snapshots=[
    {actorId:"worm-1",hp:210,maxHp:300,phase:"subterranean",phaseIndex:1,attackIndex:0},
    {actorId:"worm-2",hp:150,maxHp:300,phase:"surface-attack",phaseIndex:2,attackIndex:1},
    {actorId:"worm-3",hp:60,maxHp:300,phase:"lava-emergence",phaseIndex:3,attackIndex:2}
  ];
  for(const item of snapshots){
    assert.equal(gameplay.applyNetworkEnemyState({
      actorId:item.actorId,position:{x:0,y:1,z:0},hp:item.hp,maxHp:item.maxHp,
      boss:{type:"metal_worm",phase:item.phase,phaseIndex:item.phaseIndex,
        attackIndex:item.attackIndex,lastAttack:null}
    }),true);
  }
  const hud=ctx.document.body.children.find(node=>node.attributes["data-mw-campaign-boss-hud"]==="true");
  assert.ok(hud,"boss HUD is mounted");
  assert.equal(hud.children.length,3,"each worm owns a separate health row");
  const rows=Object.fromEntries(hud.children.map(row=>[row.attributes["data-mw-campaign-boss-hud-entry"],row]));
  assert.deepEqual(["worm-1","worm-2","worm-3"].map(id=>rows[id].children[1].children[0].style.width),
    ["70%","50%","20%"]);

  assert.equal(gameplay.applyNetworkEnemyState({
    actorId:"worm-2",position:{x:0,y:1,z:0},hp:0,maxHp:300,destroyed:true,
    boss:{type:"metal_worm",phase:"surface-attack",phaseIndex:2,attackIndex:1,lastAttack:null}
  }),true);
  assert.equal(rows["worm-2"].style.display,"none","only the defeated worm's bar is hidden");
  assert.equal(rows["worm-1"].style.display,"block");
  assert.equal(rows["worm-3"].style.display,"block");
  assert.equal(rows["worm-1"].children[1].children[0].style.width,"70%");
  assert.equal(rows["worm-3"].children[1].children[0].style.width,"20%");
  assert.equal(hud.style.display,"flex","HUD remains visible while other worms are alive");
  gameplay.dispose();
});


test("host damage applies independently to three metallic worm bosses and rejects post-defeat hits",async()=>{
  const ctx=await load();
  function element(){
    return {
      style:{},children:[],attributes:{},parentNode:null,
      setAttribute(name,value){this.attributes[name]=value;},
      appendChild(child){child.parentNode=this;this.children.push(child);return child;},
      removeChild(child){this.children=this.children.filter(item=>item!==child);child.parentNode=null;}
    };
  }
  ctx.document={body:element(),createElement:element};
  const damageEvents=[],deathEvents=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    for(let index=1;index<=3;index++){
      const id="worm-"+index;
      const definition={visualId:"mw.boss.metal-worm",name:"Giant Metallic Worm "+index,
        visualConfig:{archetype:"boss"},stats:{maxHp:300}};
      const instance={root:new FakeNode(id+"-visual"),campaignActorId:id,campaignKind:"enemy",
        campaignBossType:"metal_worm",campaignBossActor:true,campaignEnemyDefinition:definition,
        hp:300,maxHp:300,destroyed:false};
      records[id]={descriptor:{id,kind:"enemy",position:{x:index,y:1,z:0},destroyed:false},
        kind:"enemy",enemyDefinition:definition,instance};
    }
  },{
    onEnemyDamaged:event=>damageEvents.push([event.actorId,event.health]),
    onEnemyDestroyed:event=>deathEvents.push(event.actorId)
  });
  const results=[
    gameplay.damageEnemy("worm-1",75,"player-1"),
    gameplay.damageEnemy("worm-2",150,"player-2"),
    gameplay.damageEnemy("worm-3",300,"player-1")
  ];
  assert.deepEqual(results.map(result=>result.health),[225,150,0]);
  assert.deepEqual(results.map(result=>result.destroyed),[false,false,true]);
  assert.deepEqual(["worm-1","worm-2","worm-3"].map(id=>actors[id].instance.hp),[225,150,0]);
  assert.deepEqual(["worm-1","worm-2","worm-3"].map(id=>actors[id].descriptor.hp),[225,150,0]);
  assert.deepEqual(damageEvents,[["worm-1",225],["worm-2",150],["worm-3",0]]);
  assert.deepEqual(deathEvents,["worm-3"]);
  const repeated=gameplay.damageEnemy("worm-3",100,"player-2");
  assert.equal(repeated.ignored,true,"a destroyed worm cannot receive duplicate damage");
  assert.equal(actors["worm-3"].instance.hp,0);
  assert.deepEqual(deathEvents,["worm-3"],"death is emitted only once");
  gameplay.dispose();
});

test("non-authoritative client forwards worm damage intent without changing boss health",async()=>{
  const ctx=await load();
  const requests=[];
  const {gameplay,actors}=setup(ctx,null,records=>{
    const id="worm-client";
    const definition={visualId:"mw.boss.metal-worm",name:"Giant Metallic Worm",
      visualConfig:{archetype:"boss"},stats:{maxHp:300}};
    const instance={root:new FakeNode(id+"-visual"),campaignActorId:id,campaignKind:"enemy",
      campaignBossType:"metal_worm",campaignBossActor:true,campaignEnemyDefinition:definition,
      hp:300,maxHp:300,destroyed:false};
    records[id]={descriptor:{id,kind:"enemy",position:{x:1,y:1,z:0}},kind:"enemy",
      enemyDefinition:definition,instance};
  },{onEnemyDamageRequest:request=>{requests.push(request);return true;}});
  gameplay.setEnemyAuthority(false);
  const result=gameplay.damageEnemy("worm-client",45,"player-remote",{x:2,y:3,z:0});
  assert.equal(result.pending,true);
  assert.equal(actors["worm-client"].instance.hp,300,"client cannot mutate authoritative boss HP");
  assert.equal(requests.length,1);
  assert.equal(requests[0].targetType,"enemy");
  assert.equal(requests[0].actorId,"worm-client");
  assert.equal(requests[0].damage,45);
  assert.equal(requests[0].source,"player-remote");
  assert.deepEqual(requests[0].hitPosition,{x:2,y:3,z:0});
  gameplay.dispose();
});
