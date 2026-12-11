import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

function fakeBabylon() {
  const created = [];
  class TransformNode {
    constructor(name) { this.name = name; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  return {
    created, TransformNode,
    MeshBuilder: { CreateBox(name, options) {
      const mesh = { name, options, position: {}, dispose() { this.disposed = true; } };
      created.push(mesh); return mesh;
    } }
  };
}
async function loadRuntime() {
  const context = { Object, Array, JSON, Error, TypeError, Number, Map, Set, Math };
  context.window = context;
  for (const path of ["scene-schema.js", "destruction.js", "scene-builder.js", "damage-router.js", "projectile-impact.js", "runtime.js"]) {
    const source = await readFile(new URL("../../src/campaign/" + path, import.meta.url), "utf8");
    vm.runInNewContext(source, context);
  }
  return context.MWCampaignRuntime;
}
function makeStage(actors = []) {
  return {
    version: 1, id: "campaign-01", title: "Campaign stage",
    mode: "side-2.5d", referenceImage: 1,
    bounds: { width: 20, height: 10, depth: 6 },
    spawn: { x: 1, y: 1, z: 0 }, exit: { x: 19, y: 1, z: 0 },
    geometry: [
      { id: "wall", kind: "structure", position: { x: 5, y: 2, z: 0 }, size: { width: 1, height: 4, depth: 3 }, collidable: true },
      { id: "door", kind: "structure", position: { x: 8, y: 2, z: 0 }, size: { width: 1, height: 4, depth: 3 }, collidable: true, destructible: { maxHealth: 30 } }
    ],
    actors: [{ id: "campaign-pickup", kind: "pickup", position: { x: 18, y: 1, z: 0 }, rewardId: "campaign-reward" }, ...actors]
  };
}

test("campaign runtime loads isolated stage and routes solid projectile hits to destruction", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const runtime = Runtime.create({ BABYLON, scene: {}, actorFactory: descriptor => ({ descriptor, dispose() {} }) });
  const loaded = runtime.load(makeStage());
  assert.equal(runtime.active, true);
  assert.equal(runtime.stageId, "campaign-01");
  const door = BABYLON.created[1];
  const projectile = { disposed: false, dispose() { this.disposed = true; } };
  const result = runtime.handleProjectileCollision({ mesh: door, damage: 30, source: "player", projectile });
  assert.equal(result.blocked, true);
  assert.equal(result.destroyed, true);
  assert.equal(door.checkCollisions, false);
  assert.equal(projectile.disposed, true);
  assert.equal(loaded.stageId, "campaign-01");
  runtime.dispose();
  assert.equal(runtime.active, false);
});

test("loaded campaign stage exposes shared physics registration for external fragments", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const runtime = Runtime.create({ BABYLON, scene: {}, actorFactory: descriptor => ({ descriptor, dispose() {} }) });
  const loaded = runtime.load(makeStage());
  assert.equal(typeof loaded.registerExternalFragment, "function");
  const fragment = BABYLON.MeshBuilder.CreateBox("ship-fragment", {
    width: 0.3, height: 0.2, depth: 0.25
  }, {});
  fragment.position = { x: 2, y: 3, z: 0 };
  fragment.rotation = { x: 0, y: 0, z: 0 };
  loaded.registerExternalFragment({
    id: "ship-fragment", mesh: fragment,
    size: { width: 0.3, height: 0.2, depth: 0.25 },
    velocity: { x: 0, y: 1, z: 0 }, lifetime: 4
  });
  assert.equal(fragment.metadata.campaignExternalFragment, true);
  assert.equal(runtime.getDebrisState().length, 0);
  runtime.update(0.1);
  assert.ok(fragment.position.y > 3);
  runtime.dispose();
  assert.equal(fragment.disposed, true);
});

test("campaign runtime exposes area damage and safely ignores calls without an active stage", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const runtime = Runtime.create({ BABYLON, scene: {}, actorFactory: descriptor => ({ descriptor, dispose() {} }) });
  assert.equal(runtime.applyAreaDamage({}).length, 0);
  runtime.load(makeStage());
  const result = runtime.applyAreaDamage({
    position: { x: 7, y: 2, z: 0 }, radius: 4, damage: 20
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "door");
  assert.equal(result[0].applied, 15);
  assert.equal(result[0].health, 15);
  runtime.dispose();
  assert.equal(runtime.applyAreaDamage({}).length, 0);
});

test("campaign runtime exposes physical debris damage and push operations", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const runtime = Runtime.create({ BABYLON, scene: {} });
  assert.equal(runtime.pushDebris({ position: { x: 0, y: 0, z: 0 }, direction: { x: 1, z: 0 } }), 0);
  assert.equal(runtime.damageDebris("missing", 10).handled, false);
  runtime.dispose();
});

test("campaign runtime delegates enemy and neutral mech creation to actor factory", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const created = [];
  const runtime = Runtime.create({
    BABYLON, scene: {},
    actorFactory(descriptor, context) {
      const actor = { descriptor, parent: context.parent, disposed: false, dispose() { this.disposed = true; } };
      created.push(actor); return actor;
    }
  });
  runtime.load(makeStage([
    { id: "enemy-1", kind: "enemy", position: { x: 10, y: 1, z: 0 }, enemyDefinitionId: "grunt" },
    { id: "abandoned-1", kind: "neutral-mech", position: { x: 12, y: 1, z: 0 }, mechDefinitionId: "biped", pilotable: true }
  ]));
  assert.equal(created.length, 3);
  assert.equal(runtime.actors.length, 3);
  assert.equal(created.filter(actor => actor.descriptor.kind === "pickup").length, 1);
  runtime.dispose();
  assert.equal(created.every(actor => actor.disposed), true);
});

test("campaign runtime cleans partial actor creation and requires actor factory", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const runtime = Runtime.create({ BABYLON, scene: {} });
  assert.throws(() => runtime.load(makeStage([
    { id: "enemy-1", kind: "enemy", position: { x: 2, y: 1, z: 0 }, enemyDefinitionId: "grunt" }
  ])), /actorFactory/);
  assert.equal(BABYLON.created.every(mesh => mesh.disposed), true);
  assert.equal(runtime.active, false);
});

test("campaign runtime disposes previous stage geometry and actors before loading next", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const previousActors = [];
  const runtime = Runtime.create({
    BABYLON, scene: {},
    actorFactory(descriptor) {
      const actor = { id: descriptor.id, descriptor, disposed: false, dispose() { this.disposed = true; } };
      previousActors.push(actor);
      return actor;
    }
  });
  const first = runtime.load(makeStage([
    { id: "enemy-old", kind: "enemy", position: { x: 10, y: 1, z: 0 }, enemyDefinitionId: "grunt" }
  ]));
  const previous = BABYLON.created.slice();
  assert.equal(first.generation, 1);
  assert.equal(previousActors.length, 2);
  const previousEnemy = previousActors.find(actor => actor.descriptor.kind === "enemy");
  const previousPickup = previousActors.find(actor => actor.descriptor.kind === "pickup");
  assert.ok(previousEnemy);
  assert.ok(previousPickup);
  const actorsFromPreviousStage = previousActors.slice();
  const second = runtime.load({ ...makeStage(), id: "campaign-02" });
  assert.equal(previous.every(mesh => mesh.disposed), true);
  assert.equal(actorsFromPreviousStage.every(actor => actor.disposed), true);
  assert.equal(second.generation, 2);
  assert.equal(runtime.stageId, "campaign-02");
  assert.equal(runtime.actors.length, 1);
  assert.equal(runtime.actors[0].descriptor.kind, "pickup");
  runtime.dispose();
});

test("campaign runtime rejects uncalibrated placeholder stages without unloading the active stage", async () => {
  const Runtime = await loadRuntime();
  const BABYLON = fakeBabylon();
  const runtime = Runtime.create({ BABYLON, scene: {}, actorFactory: descriptor => ({ descriptor, dispose() {} }) });
  runtime.load(makeStage());
  const activeMeshes = BABYLON.created.slice();
  assert.throws(() => runtime.load({ ...makeStage(), id: "placeholder", geometry: [] }), /calibrated 3D geometry/);
  assert.equal(runtime.stageId, "campaign-01");
  assert.equal(runtime.active, true);
  assert.equal(activeMeshes.every(mesh => !mesh.disposed), true);
  runtime.dispose();
});
