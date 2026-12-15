import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, Number, Math, TypeError, RangeError };
  context.window = context;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/enemy-behavior.js", import.meta.url), "utf8"), context);
  return context.MWCampaignEnemyBehavior;
}

function createCombat(distance = 7) {
  return {
    findTarget() {
      return { actorId: "player", distance, position: { x: 7, y: 3, z: 0 } };
    },
    damageTarget(id, amount) { return { id, amount }; }
  };
}

const config = {
  detectionRange: 20, attackRange: 8, attackCooldown: 1,
  damage: 5, chaseSpeed: 2.2, preferredRange: 7,
  tactic: "standoff-strafe", burstCount: 1
};

test("standoff aerial mech strafes around its target while firing", async () => {
  const api = await load();
  const strafes = [], attacks = [];
  const behavior = api.create({
    combat: createCombat(),
    config,
    callbacks: {
      moveToward() { assert.fail("standoff mech should not charge through its preferred range"); },
      strafeAroundTarget(position, range, speed, dt, direction) {
        strafes.push({ position, range, speed, dt, direction });
      },
      onAttack(event) { attacks.push(event); }
    }
  });
  behavior.update(0.2);
  assert.equal(strafes.length, 1);
  assert.equal(strafes[0].range, 7);
  assert.equal(strafes[0].speed, 2.2);
  assert.equal(attacks.length, 1);
  assert.equal(attacks[0].targetId, "player");
  assert.equal(behavior.getSnapshot().state, "attack");
});

test("standoff aerial mech retreats when the target gets too close", async () => {
  const api = await load();
  let retreats = 0;
  const behavior = api.create({
    combat: createCombat(3),
    config,
    callbacks: {
      moveToward() {},
      moveAway() { retreats++; }
    }
  });
  behavior.update(0.1);
  assert.equal(retreats, 1);
  assert.equal(behavior.getSnapshot().state, "chase");
});

test("enemy behavior rejects unknown aerial tactics", async () => {
  const api = await load();
  assert.throws(() => api.create({
    combat: createCombat(),
    config: { ...config, tactic: "teleport" },
    callbacks: { moveToward() {} }
  }), /tactic/);
});


test("metallic worm boss cycles through subterranean, lava emergence and surface attack phases", async () => {
  const api = await load();
  const phases = [], undergroundMoves = [], lavaEmergences = [], undergroundAttacks = [], surfaceAttacks = [], attackEvents = [];
  const behavior = api.create({
    combat: createCombat(7),
    config: { ...config, tactic: "boss-underground-lava", bossPhaseDuration: 0.1, attackCooldown: 0.1 },
    callbacks: {
      moveToward() {},
      moveUnderground(position, speed, dt) { undergroundMoves.push({ position, speed, dt }); },
      emergeFromLava(position, dt) { lavaEmergences.push({ position, dt }); },
      attackUnderground(id, options) { undergroundAttacks.push({ id, damage: options.damage }); return { handled: true, ignored: false, applied: options.damage }; },
      attackSurface(id, options) {
        surfaceAttacks.push({ id, damage: options.damage });
        return { handled: true, ignored: false, applied: options.damage - 1 };
      },
      onAttackPhase(event) { phases.push(event.phaseType); },
      onAttack(event) { attackEvents.push(event); }
    }
  });
  behavior.update(0.05);
  assert.equal(undergroundMoves.length, 1);
  assert.equal(undergroundAttacks.length, 1);
  assert.equal(attackEvents.length, 1);
  assert.equal(attackEvents[0].attackType, "underground-strike");
  assert.equal(attackEvents[0].phaseType, "subterranean");
  assert.equal(attackEvents[0].targetId, "player");
  behavior.update(0.1);
  assert.equal(lavaEmergences.length, 1);
  behavior.update(0.1);
  assert.equal(phases.join(","), "subterranean,lava-emergence,surface-attack");
  assert.equal(surfaceAttacks.length, 1);
  assert.deepEqual(surfaceAttacks[0], { id: "player", damage: 5 });
  assert.equal(attackEvents.length, 2);
  assert.equal(attackEvents[1].attackType, "surface-strike");
  assert.equal(attackEvents[1].phaseType, "surface-attack");
  assert.equal(attackEvents[1].damage, 4, "surface feedback reports the actual damage returned by combat");
  assert.equal(behavior.getSnapshot().state, "attack");
});

test("three metallic worm behavior instances advance their attack cycles independently", async () => {
  const api = await load();
  const phaseEvents = [[], [], []];
  const emergences = [0, 0, 0];
  const behaviors = phaseEvents.map((phases, index) => api.create({
    combat: createCombat(),
    config: { ...config, tactic: "boss-underground-lava", bossPhaseDuration: 0.1 },
    callbacks: {
      moveToward() {},
      moveUnderground() {},
      emergeFromLava() { emergences[index]++; },
      attackUnderground() {},
      onAttackPhase(event) { phases.push(event.phaseType); }
    }
  }));

  behaviors[0].update(0.05);
  behaviors[0].update(0.05);
  assert.deepEqual(phaseEvents[0], ["subterranean", "lava-emergence"]);
  assert.equal(emergences[0], 1);

  behaviors[1].update(0.05);
  assert.deepEqual(phaseEvents[1], ["subterranean"]);
  assert.equal(emergences[1], 0);

  behaviors[2].update(0.05);
  assert.deepEqual(phaseEvents[2], ["subterranean"]);
  assert.equal(emergences[2], 0);

  behaviors[1].update(0.05);
  assert.deepEqual(phaseEvents[1], ["subterranean", "lava-emergence"]);
  assert.equal(emergences[1], 1);
  assert.deepEqual(phaseEvents[2], ["subterranean"]);
  assert.equal(emergences[2], 0);
  behaviors.forEach(behavior => behavior.dispose());
});

test("underground lava boss tactic requires a phase duration", async () => {
  const api = await load();
  assert.throws(() => api.create({
    combat: createCombat(),
    config: { ...config, tactic: "boss-underground-lava" },
    callbacks: { moveToward() {} }
  }), /bossPhaseDuration/);
});

test("flying mech boss uses a dedicated aerial sweep pattern and reverses its orbit", async () => {
  const api = await load();
  const strafes = [], phases = [], attacks = [];
  const behavior = api.create({
    combat: createCombat(7),
    config: { ...config, tactic: "boss-aerial-sweep", sweepDuration: 0.15, bossAttackSequence: ["sweep", "sweep"] },
    callbacks: {
      moveToward() { assert.fail("boss should orbit at its preferred combat range"); },
      strafeAroundTarget(position, range, speed, dt, direction) {
        strafes.push({ range, direction });
      },
      onAttackPhase(event) { phases.push(event); },
      onAttack(event) { attacks.push(event); }
    }
  });
  behavior.update(0.1);
  behavior.update(0.1);
  assert.equal(strafes.length, 2);
  assert.equal(strafes[0].range, 7);
  assert.equal(strafes[1].direction, -strafes[0].direction);
  assert.equal(phases.length, 2);
  assert.equal(phases[0].phase, 0);
  assert.equal(phases[0].phaseType, "sweep");
  assert.equal(phases[1].phase, 1);
  assert.equal(phases[1].phaseType, "sweep");
  assert.equal(attacks.length, 1);
});

test("flying mech boss closes distance before beginning its aerial sweep", async () => {
  const api = await load();
  let approaches = 0, strafes = 0;
  const behavior = api.create({
    combat: createCombat(18),
    config: { ...config, tactic: "boss-aerial-sweep" },
    callbacks: {
      moveToward() { approaches++; },
      strafeAroundTarget() { strafes++; }
    }
  });
  behavior.update(0.1);
  assert.equal(approaches, 1);
  assert.equal(strafes, 0);
  assert.equal(behavior.getSnapshot().state, "chase");
});


test("flying mech boss cycles through sweep, dive and volley phases", async () => {
  const api = await load();
  const phases = [], dives = [], attacks = [];
  const combat = createCombat(7);
  combat.attackTarget = (id, options) => ({ id, weapon: options.weaponSide });
  const behavior = api.create({
    combat,
    config: {
      ...config, tactic: "boss-aerial-sweep", bossPhaseDuration: 0.11,
      bossAttackSequence: ["sweep", "dive", "volley"], diveSpeed: 6,
      attackCooldown: 0.01, burstCount: 1, volleyBurstCount: 3,
      weaponSide: "right"
    },
    callbacks: {
      moveToward(position, speed) { dives.push({ position, speed }); },
      strafeAroundTarget() {},
      onAttackPhase(event) { phases.push(event.phaseType); },
      onAttack(event) { attacks.push(event); }
    }
  });
  behavior.update(0.11);
  assert.equal(behavior.getSnapshot().bossPhase, "dive");
  assert.equal(dives.length, 1);
  assert.equal(dives[0].speed, 6);
  behavior.update(0.11);
  assert.equal(behavior.getSnapshot().bossPhase, "volley");
  assert.deepEqual(phases, ["sweep", "dive", "volley"]);
  assert.equal(attacks.length, 2);
  assert.equal(behavior.getSnapshot().burstRemaining, 2);
  assert.equal(attacks[1].result.weapon, "right");
});

test("flying mech boss rejects unsupported attack phase sequences", async () => {
  const api = await load();
  assert.throws(() => api.create({
    combat: createCombat(),
    config: { ...config, tactic: "boss-aerial-sweep", bossAttackSequence: ["sweep", "teleport"] },
    callbacks: { moveToward() {} }
  }), /bossAttackSequence/);
});


test("flying mech boss requires an array for its attack phase sequence", async () => {
  const api = await load();
  assert.throws(() => api.create({
    combat: createCombat(),
    config: { ...config, tactic: "boss-aerial-sweep", bossAttackSequence: "sweep,dive" },
    callbacks: { moveToward() {} }
  }), /must be an array/);
});


test("metallic worm emits an attack event only after combat confirms applied damage", async () => {
  const api = await load();
  const attacks = [];
  let result = { handled: false, ignored: true, applied: 0 };
  const behavior = api.create({
    combat: createCombat(),
    config: { ...config, tactic: "boss-underground-lava", bossPhaseDuration: 2 },
    callbacks: {
      moveToward() {},
      moveUnderground() {},
      attackUnderground() { return result; },
      onAttack(event) { attacks.push(event); }
    }
  });

  behavior.update(0.05);
  assert.equal(attacks.length, 0, "out-of-range or rejected strikes must not trigger hit feedback");

  result = { handled: true, ignored: false, applied: 3 };
  for (let i = 0; i < 4; i++) behavior.update(0.25);
  assert.equal(attacks.length, 1);
  assert.equal(attacks[0].damage, 3, "visual feedback reports actual applied damage");
  assert.equal(attacks[0].attackType, "underground-strike");
  behavior.dispose();
});
