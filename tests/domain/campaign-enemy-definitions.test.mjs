import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadRegistry(storage) {
  const context = { Object, Array, JSON, Number, TypeError, Error, RangeError };
  if (storage) context.localStorage = storage;
  context.window = context;
  const source = await readFile(new URL("../../src/campaign/enemy-definitions.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context);
  return context;
}

function definition(overrides = {}) {
  return {
    id: "test-scout",
    name: "Test scout",
    visualId: "scout-model",
    stats: { maxHp: 120, moveSpeed: 3.5, gravity: 15, colliderHalfWidth: 0.4, colliderHalfHeight: 0.8, colliderHalfDepth: 0.3 },
    weapons: { right: { speed: 10, damage: 8, cooldown: 0.25 } },
    behavior: { detectionRange: 12, attackRange: 2, attackCooldown: 0.8, damage: 10, chaseSpeed: 3.5 },
    ...overrides
  };
}

test("enemy registry validates, registers and resolves definitions without inventing defaults", async () => {
  const ctx = await loadRegistry();
  const registered = ctx.MWRegisterCampaignEnemyDefinition(definition());
  assert.equal(registered.id, "test-scout");
  assert.equal(ctx.MWCampaignEnemyRegistry.resolve("test-scout").stats.maxHp, 120);
  assert.equal(ctx.MWCampaignEnemyRegistry.list().length, 1);
  assert.throws(() => ctx.MWRegisterCampaignEnemyDefinition(definition()), /already registered/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.resolve("missing"), /Unknown campaign enemy/);
});

test("enemy registry rejects incomplete stats, invalid weapons and impossible attack ranges", async () => {
  const ctx = await loadRegistry();
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate({ id: "x", name: "X", visualId: "x", stats: { maxHp: 0, moveSpeed: 1 } }), /maxHp/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    weapons: { right: { speed: 0, damage: 1, cooldown: 1 } }
  })), /weapons.right.speed/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: { detectionRange: 2, attackRange: 3, attackCooldown: 1, damage: 1, chaseSpeed: 1 }
  })), /cannot exceed/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: { detectionRange: 12, attackRange: 2, attackCooldown: 1, damage: 1, chaseSpeed: 1, weaponSide: "left" }
  })), /registered weapon profile/);
  const ranged = ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: { detectionRange: 12, attackRange: 2, attackCooldown: 1, damage: 1, chaseSpeed: 1, weaponSide: "right" }
  }));
  assert.equal(ranged.behavior.weaponSide, "right");
});

test("enemy registry validates and normalizes optional per-part collision bounds", async () => {
  const ctx = await loadRegistry();
  const valid = ctx.MWCampaignEnemyRegistry.validate(definition({
    partCollisionBounds: {
      leftArm: { size: { width: 0.4, height: 0.8, depth: 0.3 }, offset: { x: -0.1, y: 0.2, z: 0 } },
      head: { size: { width: 0.5, height: 0.45, depth: 0.4 } }
    }
  }));
  assert.deepEqual(JSON.parse(JSON.stringify(valid.partCollisionBounds)), {
    leftArm: { size: { width: 0.4, height: 0.8, depth: 0.3 }, offset: { x: -0.1, y: 0.2, z: 0 } },
    head: { size: { width: 0.5, height: 0.45, depth: 0.4 }, offset: { x: 0, y: 0, z: 0 } }
  });
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    partCollisionBounds: { head: { size: { width: 0, height: 1, depth: 1 } } }
  })), /size.width/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    partCollisionBounds: { head: { size: { width: 1, height: 1, depth: 1 }, offset: { x: Infinity } } }
  })), /offset.x/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    partCollisionBounds: []
  })), /must be an object/);
});

test("enemy registry validates explicit per-part health and real visual references", async () => {
  const ctx = await loadRegistry();
  const registry = ctx.MWCampaignEnemyRegistry;
  const valid = registry.validate(definition({
    parts: {
      rightArm: { maxHp: 45, visualRef: "armR" },
      leftLeg: { maxHp: 60, visualRef: "legL" },
      rotorA: { maxHp: 30, visualRef: { key: "propellers", index: 0 } }
    },
    partCollisionBounds: {
      rightArm: { size: { width: 0.4, height: 0.8, depth: 0.3 } }
    }
  }));
  assert.deepEqual(JSON.parse(JSON.stringify(valid.parts)), {
    rightArm: { maxHp: 45, visualRef: "armR" },
    leftLeg: { maxHp: 60, visualRef: "legL" },
    rotorA: { maxHp: 30, visualRef: { key: "propellers", index: 0 } }
  });
  assert.equal(registry.validate(definition({
    parts: { torso: { maxHp: 10, visualRef: "human.torso" } }
  })).parts.torso.visualRef, "human.torso");
  assert.throws(() => registry.validate(definition({
    parts: { arm: { maxHp: 10, visualRef: "" } }
  })), /non-empty visual key/);
  assert.throws(() => registry.validate(definition({
    parts: { rotor: { maxHp: 10, visualRef: { key: "propellers" } } }
  })), /index is required/);
  assert.throws(() => registry.validate(definition({
    parts: { arm: { maxHp: 10, visualRef: "armR" } },
    partCollisionBounds: { head: { size: { width: 1, height: 1, depth: 1 } } }
  })), /must reference a registered part/);
  assert.throws(() => registry.validate(definition({
    parts: { arm: { maxHp: 0, visualRef: "armR" } }
  })), /maxHp/);
  // Legacy definitions may continue to carry bounds before adopting the parts contract.
  assert.equal(registry.validate(definition({ partCollisionBounds: {
    legacyPart: { size: { width: 1, height: 1, depth: 1 } }
  }})).partCollisionBounds.legacyPart.size.width, 1);
});

test("enemy registry accepts the complete non-mech and mech enemy archetype catalog", async () => {
  const registry = (await loadRegistry()).MWCampaignEnemyRegistry;
  const archetypes = [
    "human_soldier", "human_bazooka", "sphere_drone", "war_tank", "walker",
    "land_mine", "air_mine", "ceiling_rail_turret", "boss",
    "mech_biped", "spider_enemy", "flyer_enemy"
  ];
  for (const archetype of archetypes) {
    const normalized = registry.validate(definition({ visualConfig: { archetype, ...(archetype === "boss" ? { bossType: "superweapon" } : {}) } }));
    assert.equal(normalized.visualConfig.archetype, archetype);
  }
  assert.equal(registry.validate(definition({
    visualConfig: { archetype: "spider_enemy" }
  })).visualConfig.bodyType, "spider");
  assert.throws(() => registry.validate(definition({
    visualConfig: { archetype: "unknown_enemy" }
  })), /supported enemy archetype/);
  assert.throws(() => registry.validate(definition({
    visualConfig: { archetype: "war_tank", bodyType: "hover" }
  })), /bodyType/);
});

test("enemy registry accepts explicit flying movement and validates altitude bounds", async () => {
  const ctx = await loadRegistry();
  const flying = ctx.MWCampaignEnemyRegistry.validate(definition({
    stats: { maxHp: 50, moveSpeed: 2, movementType: "flying", minAltitude: 1, maxAltitude: 8 }
  }));
  assert.equal(flying.stats.movementType, "flying");
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    stats: { maxHp: 50, moveSpeed: 2, movementType: "hover" }
  })), /movementType/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    stats: { maxHp: 50, moveSpeed: 2, movementType: "flying", minAltitude: 8, maxAltitude: 2 }
  })), /minAltitude/);
});

test("enemy behavior accepts preferred attack range and bounded burst patterns", async () => {
  const ctx = await loadRegistry();
  const valid = ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: { detectionRange: 20, attackRange: 4, attackCooldown: 1, damage: 5, chaseSpeed: 3,
      preferredRange: 7, retreatRange: 2, verticalOffset: 1, burstCount: 3, burstInterval: 0.15 }
  }));
  assert.equal(valid.behavior.preferredRange, 7);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: { detectionRange: 20, attackRange: 4, attackCooldown: 1, damage: 5, chaseSpeed: 3,
      preferredRange: 2 }
  })), /preferredRange/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: { detectionRange: 20, attackRange: 4, attackCooldown: 1, damage: 5, chaseSpeed: 3,
      burstCount: 13 }
  })), /burstCount/);
});


test("enemy editor drafts are isolated until saved and can update a stable registered id", async () => {
  const ctx = await loadRegistry();
  const registry = ctx.MWCampaignEnemyRegistry;
  const draft = registry.createDraft();
  assert.deepEqual(JSON.parse(JSON.stringify(draft)), {
    id: "", name: "", visualId: "", stats: {}, weapons: {}, behavior: {}
  });
  assert.equal(registry.list().length, 0);
  assert.throws(() => registry.saveDraft(draft), /id/);
  assert.equal(registry.list().length, 0);

  const source = definition();
  const editable = registry.createDraft(source);
  editable.stats.maxHp = 180;
  assert.equal(source.stats.maxHp, 120);
  const saved = registry.saveDraft(editable);
  assert.equal(saved.stats.maxHp, 180);
  assert.equal(registry.resolve("test-scout").stats.maxHp, 180);

  const revision = registry.createDraft(saved);
  revision.stats.moveSpeed = 4.25;
  const updated = registry.saveDraft(revision, "test-scout");
  assert.equal(updated.stats.moveSpeed, 4.25);
  assert.equal(registry.list().length, 1);
  assert.throws(() => registry.saveDraft({ ...revision, id: "renamed-scout" }, "test-scout"), /id cannot be changed/);
  assert.equal(registry.resolve("test-scout").id, "test-scout");
});

test("enemy editor persists saved definitions and restores them in a fresh registry", async () => {
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  const first = await loadRegistry(storage);
  const registry = first.MWCampaignEnemyRegistry;
  const draft = registry.createDraft(definition({
    id: "persistent-scout",
    name: "Persistent scout",
    weapons: {
      right: { speed: 14, damage: 18, cooldown: 0.4 }
    },
    behavior: {
      detectionRange: 16,
      attackRange: 8,
      attackCooldown: 0.4,
      damage: 18,
      chaseSpeed: 3,
      weaponSide: "right"
    }
  }));
  registry.saveDraft(draft);
  assert.equal(registry.lastSavePersisted(), true);
  assert.equal(values.has(registry.storageKey), true);

  const second = await loadRegistry(storage);
  const restored = second.MWCampaignEnemyRegistry.resolve("persistent-scout");
  assert.equal(restored.name, "Persistent scout");
  assert.equal(restored.weapons.right.damage, 18);
  assert.equal(restored.behavior.weaponSide, "right");
});

test("enemy editor remains usable when browser storage is unavailable", async () => {
  const ctx = await loadRegistry();
  const registry = ctx.MWCampaignEnemyRegistry;
  registry.saveDraft(definition({ id: "session-only-scout" }));
  assert.equal(registry.resolve("session-only-scout").id, "session-only-scout");
  assert.equal(registry.lastSavePersisted(), false);
});

test("enemy archetypes resolve their registered campaign visual factories", async () => {
  const ctx = await loadRegistry();
  const expected = {
    human_soldier: "mw.human.soldier",
    human_bazooka: "mw.human.bazooka",
    sphere_drone: "mw.drone.sphere",
    war_tank: "mw.mech.tank",
    walker: "mw.walker.assault",
    land_mine: "mw.mine.land",
    air_mine: "mw.mine.air",
    ceiling_rail_turret: "mw.turret.ceiling-rail",
    mech_biped: "mw.mech.biped",
    spider_enemy: "mw.mech.spider",
    flyer_enemy: "mw.mech.flyer"
  };
  for (const [archetype, visualId] of Object.entries(expected)) {
    const resolved = ctx.MWCampaignEnemyRegistry.validate(definition({
      visualId: undefined,
      visualConfig: { archetype }
    }));
    assert.equal(resolved.visualId, visualId, archetype);
  }
  assert.equal(
    ctx.MWCampaignEnemyRegistry.validate(definition({
      visualId: "custom.final-boss",
      visualConfig: { archetype: "boss", bossType: "superweapon" }
    })).visualId,
    "custom.final-boss"
  );
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    visualId: undefined,
    visualConfig: { archetype: "boss" }
  })), /bossType/);
});
 
test("boss archetypes resolve each of the five campaign boss visuals", async () => {
  const ctx = await loadRegistry();
  const expected = {
    enemy_ship: "mw.boss.enemy-ship",
    ground_cannon: "mw.boss.ground-cannon",
    flyer_mech: "mw.boss.flyer-mech",
    metal_worm: "mw.boss.metal-worm",
    superweapon: "mw.boss.superweapon"
  };
  for (const [bossType, visualId] of Object.entries(expected)) {
    const resolved = ctx.MWCampaignEnemyRegistry.validate(definition({
      visualId: undefined,
      visualConfig: { archetype: "boss", bossType }
    }));
    assert.equal(resolved.visualId, visualId, bossType);
  }
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    visualId: undefined,
    visualConfig: { archetype: "boss" }
  })), /bossType/);
});


test("enemy registry validates metallic worm subterranean and lava phases", async () => {
  const registry = (await loadRegistry()).MWCampaignEnemyRegistry;
  const valid = registry.validate(definition({
    visualConfig: { archetype: "boss", bossType: "metal_worm" },
    behavior: {
      detectionRange: 24, attackRange: 6, attackCooldown: 1.2,
      damage: 12, chaseSpeed: 2.5, tactic: "boss-underground-lava",
      bossPhaseDuration: 2.8,
      wormAttackSequence: ["subterranean", "lava-emergence", "surface-attack"]
    }
  }));
  assert.equal(valid.behavior.tactic, "boss-underground-lava");
  assert.deepEqual(Array.from(valid.behavior.wormAttackSequence),
    ["subterranean", "lava-emergence", "surface-attack"]);
  assert.throws(() => registry.validate(definition({
    visualConfig: { archetype: "boss", bossType: "flyer_mech" },
    behavior: {
      detectionRange: 24, attackRange: 6, attackCooldown: 1.2,
      damage: 12, chaseSpeed: 2.5, tactic: "boss-underground-lava", bossPhaseDuration: 2
    }
  })), /requires a metallic worm boss/);
  assert.throws(() => registry.validate(definition({
    visualConfig: { archetype: "boss", bossType: "metal_worm" },
    behavior: {
      detectionRange: 24, attackRange: 6, attackCooldown: 1.2,
      damage: 12, chaseSpeed: 2.5, tactic: "boss-underground-lava"
    }
  })), /bossPhaseDuration/);
  assert.throws(() => registry.validate(definition({
    visualConfig: { archetype: "boss", bossType: "metal_worm" },
    behavior: {
      detectionRange: 24, attackRange: 6, attackCooldown: 1.2,
      damage: 12, chaseSpeed: 2.5, tactic: "boss-underground-lava",
      bossPhaseDuration: 2, wormAttackSequence: ["subterranean", "eruption"]
    }
  })), /wormAttackSequence/);
});

test("enemy registry validates dedicated flying boss phase configuration", async () => {
  const ctx = await loadRegistry();
  const valid = ctx.MWCampaignEnemyRegistry.validate(definition({
    visualConfig: { archetype: "boss", bossType: "flyer_mech" },
    weapons: { right: { speed: 18, damage: 14, cooldown: 0.35 } },
    behavior: {
      detectionRange: 30, attackRange: 10, attackCooldown: 0.35,
      damage: 14, chaseSpeed: 4, weaponSide: "right",
      tactic: "boss-aerial-sweep", bossPhaseDuration: 2.4,
      diveSpeed: 7, volleyBurstCount: 4,
      bossAttackSequence: ["sweep", "dive", "volley"],
      vulnerablePhases: ["volley"]
    }
  }));
  assert.equal(valid.behavior.tactic, "boss-aerial-sweep");
  assert.equal(valid.behavior.bossAttackSequence.length, 3);
  assert.deepEqual(Array.from(valid.behavior.vulnerablePhases), ["volley"]);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    visualConfig: { archetype: "boss", bossType: "flyer_mech" },
    behavior: {
      detectionRange: 30, attackRange: 10, attackCooldown: 1,
      damage: 10, chaseSpeed: 3, tactic: "intercept"
    }
  })), /must be boss-aerial-sweep/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: {
      detectionRange: 30, attackRange: 10, attackCooldown: 1,
      damage: 10, chaseSpeed: 3, tactic: "boss-aerial-sweep",
      bossAttackSequence: ["sweep", "teleport"]
    }
  })), /bossAttackSequence/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: {
      detectionRange: 30, attackRange: 10, attackCooldown: 1,
      damage: 10, chaseSpeed: 3, tactic: "boss-aerial-sweep",
      volleyBurstCount: 13
    }
  })), /volleyBurstCount/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: {
      detectionRange: 30, attackRange: 10, attackCooldown: 1,
      damage: 10, chaseSpeed: 3, tactic: "boss-aerial-sweep",
      vulnerablePhases: ["sweep", "unknown"]
    }
  })), /vulnerablePhases/);
  assert.throws(() => ctx.MWCampaignEnemyRegistry.validate(definition({
    behavior: {
      detectionRange: 30, attackRange: 10, attackCooldown: 1,
      damage: 10, chaseSpeed: 3, tactic: "boss-aerial-sweep",
      vulnerablePhases: ["volley", "volley"]
    }
  })), /vulnerablePhases/);
});
