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


test("flying mech boss uses a dedicated aerial sweep pattern and reverses its orbit", async () => {
  const api = await load();
  const strafes = [], phases = [], attacks = [];
  const behavior = api.create({
    combat: createCombat(7),
    config: { ...config, tactic: "boss-aerial-sweep", sweepDuration: 0.15 },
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
  assert.equal(phases.length, 1);
  assert.equal(phases[0].phase, 1);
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
