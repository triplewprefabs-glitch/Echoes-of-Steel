import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
function memoryStorage() { const data = new Map(); return {
  getItem(key) { return data.has(key) ? data.get(key) : null; },
  setItem(key, value) { data.set(key, value); },
  removeItem(key) { data.delete(key); }, data
}; }
async function load() {
  const context = { Object, Array, JSON, Error, TypeError, Number, String, Set };
  context.window = context;
  for (const file of ["mech-state.js", "actor-factory.js"]) {
    vm.runInNewContext(await readFile(new URL("../../src/campaign/" + file, import.meta.url), "utf8"), context);
  }
  return context;
}
test("campaign mech state is separate, persists abandoned mech and restores it on next stage", async () => {
  const ctx = await load(), storage = memoryStorage();
  const state = ctx.MWCampaignMechState.create({ storage, originalMech: { mechDefinitionId: "starter", loadout: { bodyType: "biped" } } });
  assert.equal(state.begin().mechDefinitionId, "starter");
  state.claimAbandoned("wreck-1", "spider", { bodyType: "spider", headId: "h", rightArmId: "r", leftArmId: "l" });
  const next = ctx.MWCampaignMechState.create({ storage });
  assert.equal(next.begin().mechDefinitionId, "spider");
  assert.equal(next.get().sourceActorId, "wreck-1");
  assert.equal(storage.data.has("metal-warriors.garage"), false);
  assert.equal(storage.data.has("metal-warriors.campaign-mech"), true);
});
test("campaign actor factory spawns enemies, allows claiming only neutral mechs and transfers control", async () => {
  const ctx = await load(), events = [], spawned = [];
  const state = ctx.MWCampaignMechState.create();
  const factory = ctx.MWCampaignActorFactory.create({
    mechState: state,
    spawnMech(d) { const a = { id: d.id, dispose() { events.push("disposed:" + d.id); } }; spawned.push(a); return a; },
    spawnEnemy(d) { return { id: d.id }; },
    resolveMechLoadout() { return { bodyType: "biped", headId: "h", rightArmId: "r", leftArmId: "l" }; },
    transferControl(from, to) { events.push("control:" + (from ? from.id : "none") + ">" + to.id); }
  });
  factory.create({ id: "foe", kind: "enemy", enemyDefinitionId: "grunt" }, { stageId: "s1" });
  const neutral = factory.create({ id: "wreck", kind: "neutral-mech", mechDefinitionId: "spider", pilotable: true }, { stageId: "s1" });
  assert.throws(() => factory.claim("foe"), /not a claimable/);
  const claimed = neutral.instance.claim();
  assert.equal(claimed.mechDefinitionId, "spider");
  assert.equal(claimed.source, "abandoned");
  assert.equal(factory.getControlled(), neutral.instance);
  assert.equal(events[0], "control:none>wreck");
  factory.dispose();
  assert.equal(events.includes("disposed:wreck"), true);
});
test("campaign actor factory requires adapters and does not mutate garage", async () => {
  const ctx = await load();
  assert.throws(() => ctx.MWCampaignActorFactory.create({}), /spawnMech adapter/);
});


test("campaign actor factory propagates measured collision bounds to adapters and runtime roots", async () => {
  const ctx = await load();
  const bounds = {
    size: { width: 1.4, height: 2.2, depth: 0.8 },
    offset: { x: 0.1, y: 1.1, z: -0.05 }
  };
  let receivedContext;
  const collider = { metadata: { existing: true } };
  const visualRoot = { metadata: { visual: true } };
  const factory = ctx.MWCampaignActorFactory.create({
    mechState: ctx.MWCampaignMechState.create(),
    spawnMech(descriptor, context) {
      receivedContext = context;
      return { id: descriptor.id, physicsRoot: collider, root: visualRoot, dispose() {} };
    },
    spawnEnemy() { return { id: "enemy" }; },
    resolveMechLoadout() { return { bodyType: "biped", headId: "h", rightArmId: "r", leftArmId: "l" }; }
  });
  const record = factory.create({
    id: "mech-calibrated", kind: "neutral-mech", mechDefinitionId: "spider",
    pilotable: true, collisionBounds: bounds
  }, { stageId: "stage-calibrated" });
  assert.deepEqual(JSON.parse(JSON.stringify(receivedContext.collisionBounds)), bounds);
  assert.deepEqual(JSON.parse(JSON.stringify(record.instance.campaignCollisionBounds)), bounds);
  assert.deepEqual(JSON.parse(JSON.stringify(collider.metadata.campaignCollisionBounds)), bounds);
  assert.deepEqual(JSON.parse(JSON.stringify(visualRoot.metadata.campaignCollisionBounds)), bounds);
  assert.equal(collider.metadata.existing, true);
  assert.equal(visualRoot.metadata.visual, true);
  assert.equal(collider.metadata.campaignActorId, "mech-calibrated");
  factory.dispose();
});


test("flying mech campaign boss receives dedicated AI and cannot become a player mech", async () => {
  const ctx = await load();
  const visualRoot = { metadata: { visual: true } };
  const physicsRoot = { metadata: { physics: true } };
  const factory = ctx.MWCampaignActorFactory.create({
    mechState: ctx.MWCampaignMechState.create(),
    spawnMech() { throw new Error("boss must not use the player mech adapter"); },
    spawnEnemy() { return { root: visualRoot, physicsRoot, dispose() {} }; },
    enemyCatalog: {
      resolve() {
        return {
          id: "boss-flyer-test",
          visualConfig: { archetype: "boss", bossType: "flyer_mech" },
          behavior: {
            detectionRange: 40, attackRange: 12, attackCooldown: 0.8,
            damage: 15, chaseSpeed: 4, weaponSide: "right"
          }
        };
      }
    }
  });
  const boss = factory.create({
    id: "mission-06-boss", kind: "enemy", enemyDefinitionId: "boss-flyer-test"
  }, { stageId: "mission-06" });
  assert.equal(boss.instance.campaignBossActor, true);
  assert.equal(boss.instance.campaignBossType, "flyer_mech");
  assert.equal(boss.instance.pilotable, false);
  assert.equal(boss.instance.campaignStealable, false);
  assert.equal(boss.instance.campaignBehaviorConfig.tactic, "boss-aerial-sweep");
  assert.equal(visualRoot.metadata.campaignPlayerMech, false);
  assert.equal(visualRoot.metadata.campaignBossPhase, "sweep");
  assert.equal(physicsRoot.metadata.campaignStealable, false);
  assert.throws(() => factory.claim("mission-06-boss"), /not a claimable/);
  factory.dispose();
});
