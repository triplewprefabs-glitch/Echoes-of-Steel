import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

function fakeBabylon() {
  const created = [];
  class StandardMaterial {
    constructor(name) { this.name = name; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class Color3 {
    constructor(r, g, b) { this.r = r; this.g = g; this.b = b; }
  }
  class TransformNode {
    constructor(name) { this.name = name; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  return {
    created,
    TransformNode,
    StandardMaterial,
    Color3,
    MeshBuilder: {
      CreateBox(name, options) {
        const mesh = {
          name, options, position: {}, rotation: {}, disposed: false,
          dispose() { this.disposed = true; }
        };
        created.push(mesh);
        return mesh;
      },
      CreateSphere(name, options) {
        const mesh = { name, options, position: {}, rotation: {}, scaling: {}, disposed: false, dispose() { this.disposed = true; } };
        created.push(mesh);
        return mesh;
      },
      CreateCylinder(name, options) {
        const mesh = { name, options, position: {}, rotation: {}, scaling: {}, disposed: false, dispose() { this.disposed = true; } };
        created.push(mesh);
        return mesh;
      }
    }
  };
}

async function loadBuilder() {
  const context = { Object, Array, JSON, Error, TypeError };
  context.window = context;
  const schema = await readFile(new URL("../../src/campaign/scene-schema.js", import.meta.url), "utf8");
  const destruction = await readFile(new URL("../../src/campaign/destruction.js", import.meta.url), "utf8");
  const builder = await readFile(new URL("../../src/campaign/scene-builder.js", import.meta.url), "utf8");
  vm.runInNewContext(schema, context);
  vm.runInNewContext(destruction, context);
  vm.runInNewContext(builder, context);
  return context.MWCampaignSceneBuilder;
}

function stage() {
  return {
    version: 1, id: "stage-01", title: "Graybox industrial",
    mode: "side-2.5d", referenceImage: 1,
    bounds: { width: 20, height: 10, depth: 8 },
    spawn: { x: 1, y: 1, z: 0 }, exit: { x: 19, y: 1, z: 0 },
    geometry: [
      { id: "floor", kind: "platform", position: { x: 10, y: 0, z: 0 }, size: { width: 20, height: 1, depth: 8 }, collidable: true, materialId: "metal" },
      { id: "pipe", kind: "decoration", position: { x: 5, y: 3, z: 2 }, size: { width: 3, height: 0.3, depth: 0.3 }, collidable: false },
      { id: "door", kind: "structure", materialId: "steel", position: { x: 12, y: 2, z: 0 }, size: { width: 1, height: 4, depth: 3 }, collidable: true, destructible: { maxHealth: 50 } }
    ],
    actors: [{ id: "mech-neutral", kind: "neutral-mech", position: { x: 8, y: 1, z: 0 }, mechDefinitionId: "abandoned-biped", pilotable: true }]
  };
}

test("scene builder creates true 3D boxes, preserves 2.5D positions and collision metadata", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const materials = { metal: { name: "metal-material" } };
  const structureImpacts = [];
  const builder = Builder.create({ BABYLON, scene: {}, resolveMaterial: id => materials[id], onStructureImpact: event => structureImpacts.push(event) });
  const built = builder.build(stage());
  assert.equal(BABYLON.created.length, 3);
  assert.equal(BABYLON.created[0].options.width, 20);
  assert.equal(BABYLON.created[0].options.height, 1);
  assert.equal(BABYLON.created[0].options.depth, 8);
  assert.equal(BABYLON.created[0].position.x, 10);
  assert.equal(BABYLON.created[0].position.y, 0);
  assert.equal(BABYLON.created[0].position.z, 0);
  assert.equal(BABYLON.created[0].checkCollisions, true);
  assert.equal(BABYLON.created[1].checkCollisions, false);
  assert.equal(BABYLON.created[0].material, materials.metal);
  assert.equal(built.actors[0].pilotable, true);
  assert.equal(built.destructibles.length, 1);
  assert.equal(BABYLON.created[2].checkCollisions, true);
  built.destructibles[0].applyDamage(10, "test-shot");
  assert.equal(BABYLON.created[2].checkCollisions, true);
  assert.equal(built.impactPuffs.length, 3);
  assert.equal(built.damageCracks.length, 0);
  assert.equal(built.damageMarks.length, 0);
  built.destructibles[0].applyDamage(10, "test-shot");
  assert.equal(BABYLON.created[2].checkCollisions, true);
  assert.equal(built.damageCracks.length, 3);
  assert.equal(built.damageMarks.length, 1);
  assert.equal(built.damageCracks[0].material.diffuseColor.r, 0.22);
  built.destructibles[0].applyDamage(15, "test-shot");
  assert.equal(BABYLON.created[2].checkCollisions, true);
  assert.equal(built.damageCracks.length, 6);
  assert.equal(built.damageMarks.length, 2);
  assert.equal(built.damageCracks.every(mesh => mesh.checkCollisions === false && mesh.isPickable === false), true);
  assert.equal(built.structureFragments.length, 2);
  assert.equal(built.structureFragments.every(mesh => mesh.checkCollisions === false && mesh.isPickable === false), true);
  assert.equal(BABYLON.created[2].checkCollisions, true);
  const partialFragment = built.structureFragments[0];
  const partialFragmentStartY = partialFragment.position.y;
  built.update(0.1);
  assert.notEqual(partialFragment.position.y, partialFragmentStartY);
  built.destructibles[0].applyDamage(15, "test-shot");
  assert.equal(structureImpacts.length, 4);
  assert.equal(structureImpacts[0].id, "door");
  assert.equal(structureImpacts[0].destroyed, false);
  assert.equal(structureImpacts[3].destroyed, true);
  assert.equal(built.impactPuffs.length, 14);
  assert.equal(BABYLON.created[2].checkCollisions, false);
  assert.equal(built.debris.length, 6);
  assert.equal(built.structureFragments.length, 2);
  const physicalDebris = built.debris.filter(mesh => mesh.metadata && mesh.metadata.campaignDebris);
  const detachedSections = built.debris.filter(mesh => mesh.metadata && mesh.metadata.campaignStructureFragment);
  assert.equal(physicalDebris.length, 4);
  assert.equal(physicalDebris.every(mesh => mesh.checkCollisions === true && mesh.isPickable === true), true);
  assert.equal(detachedSections.every(mesh => mesh.checkCollisions === false && mesh.isPickable === false), true);
  const debrisMeshes = built.debris.slice();
  const puffMeshes = built.impactPuffs.slice();
  const crackMeshes = built.damageCracks.slice();
  const markMeshes = built.damageMarks.slice();
  for (let i = 0; i < 12; i += 1) built.update(0.25);
  assert.equal(built.impactPuffs.length, 0);
  assert.equal(puffMeshes.every(mesh => mesh.disposed), true);
  assert.equal(built.debris.length, 0);
  assert.equal(built.structureFragments.length, 0);
  assert.equal(debrisMeshes.every(mesh => mesh.disposed), true);
  assert.equal(BABYLON.created[2].isVisible, false);
  assert.equal(built.spawn.x, 1);
  assert.equal(built.spawn.y, 1);
  assert.equal(built.spawn.z, 0);
  built.dispose();
  assert.equal(crackMeshes.every(mesh => mesh.disposed), true);
  assert.equal(built.damageCracks.length, 0);
  assert.equal(markMeshes.every(mesh => mesh.disposed), true);
  assert.equal(built.damageMarks.length, 0);
  assert.equal(built.root.disposed, true);
});

test("physical debris can block, be pushed when small, and be destroyed by direct or area damage", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const built = Builder.create({ BABYLON, scene: {} }).build(stage());
  built.destructibles[0].applyDamage(100, "test-shot");
  const physical = built.debris.filter(mesh => mesh.metadata && mesh.metadata.campaignDebris);
  assert.ok(physical.length >= 4);
  assert.equal(physical.every(mesh => mesh.checkCollisions === true), true);
  const small = physical.find(mesh =>
    Math.max(mesh.options.width || 0, mesh.options.height || 0, mesh.options.depth || 0) <= 0.4
  );
  const large = physical.find(mesh =>
    Math.max(mesh.options.width || 0, mesh.options.height || 0, mesh.options.depth || 0) > 0.4
  );
  assert.ok(small);
  assert.ok(large);
  const pushed = built.pushDebris({
    position: { x: small.position.x, y: small.position.y, z: small.position.z },
    direction: { x: 1, z: 0 }, radius: 1, halfHeight: 2, strength: 1
  });
  assert.ok(pushed > 0);
  assert.equal(large.metadata.pushable, false);
  const hit = built.damageDebris(small, 10, "test-shot");
  assert.equal(hit.handled, true);
  assert.equal(hit.health, 25);
  const blast = built.applyAreaDamage({
    position: { x: small.position.x, y: small.position.y, z: small.position.z },
    radius: 2, damage: 100, falloff: "constant", source: "test-blast"
  });
  assert.ok(blast.some(result => result.debris === true));
  assert.equal(small.disposed, true);
  assert.equal(built.debris.includes(small), false);
  built.dispose();
});

test("registered external ship fragments use stage gravity and shared fragment lifecycle", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const movingStage = stage();
  movingStage.geometry.push({
    id: "lift", kind: "elevator",
    position: { x: 10, y: 0.6, z: 0 },
    size: { width: 4, height: 0.4, depth: 4 },
    collidable: true,
    elevator: { travelY: 2, speed: 0.1 }
  });
  const built = Builder.create({ BABYLON, scene: {}, debrisLifetime: 5 }).build(movingStage);
  const fragment = BABYLON.MeshBuilder.CreateBox("ship-wreckage-test", {
    width: 0.3, height: 0.2, depth: 0.25
  }, {});
  fragment.position.x = 10;
  fragment.position.y = 1.05;
  fragment.position.z = 0;
  fragment.rotation = { x: 0, y: 0, z: 0 };
  built.registerExternalFragment({
    id: "ship-wreckage-test", mesh: fragment,
    size: { width: 0.3, height: 0.2, depth: 0.25 },
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 }, lifetime: 5
  });
  assert.equal(fragment.metadata.campaignExternalFragment, true);
  const startY = fragment.position.y;
  built.update(0.1);
  assert.ok(fragment.position.y < startY);
  assert.equal(built.structureFragments.includes(fragment), true);
  assert.equal(fragment.checkCollisions, false);
  built.dispose();
  assert.equal(fragment.disposed, true);
});

test("physical wreckage settles on and rides moving campaign elevators", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const movingStage = stage();
  movingStage.geometry.push({
    id: "lift", kind: "elevator",
    position: { x: 10, y: 0.6, z: 0 },
    size: { width: 4, height: 0.4, depth: 4 },
    collidable: true,
    elevator: { travelY: 2, speed: 0.1 }
  });
  const built = Builder.create({ BABYLON, scene: {}, debrisLifetime: 5 }).build(movingStage);
  const lift = built.getElevatorState()[0].mesh;
  const wreckage = BABYLON.MeshBuilder.CreateBox("lift-wreckage-test", {
    width: 0.3, height: 0.2, depth: 0.25
  }, {});
  wreckage.position.x = lift.position.x;
  wreckage.position.y = lift.position.y + 0.2 + 0.1 + 0.04;
  wreckage.position.z = lift.position.z;
  wreckage.rotation = { x: 0, y: 0, z: 0 };
  built.registerExternalFragment({
    id: "lift-wreckage-test", mesh: wreckage,
    size: { width: 0.3, height: 0.2, depth: 0.25 },
    velocity: { x: 0, y: 0.6, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 }, lifetime: 5
  });
  built.update(0.1);
  assert.equal(wreckage.metadata.supportSurface, "lift");
  const settledY = wreckage.position.y;
  built.update(0.1);
  assert.ok(Math.abs(wreckage.position.y - settledY - 0.01) < 1e-6);
  built.dispose();
  assert.equal(wreckage.disposed, true);
});

test("scene builder rejects missing Babylon engine and scene", async () => {
  const Builder = await loadBuilder();
  assert.throws(() => Builder.create({ BABYLON: {}, scene: {} }), /MeshBuilder.CreateBox/);
  assert.throws(() => Builder.create({ BABYLON: fakeBabylon() }), /scene is required/);
});

test("scene builder disposes partial geometry if material resolution fails", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const builder = Builder.create({
    BABYLON, scene: {},
    resolveMaterial(id) { if (id === "metal") throw new Error("material missing"); }
  });
  assert.throws(() => builder.build(stage()), /material missing/);
  assert.equal(BABYLON.created[0].disposed, true);
});

test("scene builder applies authored geometry rotations", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry[0].rotation = { x: 0.1, y: 0.2, z: 0.3 };
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  assert.equal(BABYLON.created[0].rotation.x, 0.1);
  assert.equal(BABYLON.created[0].rotation.y, 0.2);
  assert.equal(BABYLON.created[0].rotation.z, 0.3);
  built.dispose();
});


test("scene builder moves collidable elevators between authored vertical endpoints", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry.push({
    id: "lift-01", kind: "elevator",
    position: { x: 6, y: 1, z: 0 },
    size: { width: 3, height: 0.4, depth: 3 },
    collidable: true,
    elevator: { travelY: 1, speed: 2 }
  });
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  const lift = BABYLON.created[3];
  assert.equal(lift.checkCollisions, true);
  assert.equal(lift.metadata.elevator, true);
  let delta = built.update(0.25);
  assert.equal(lift.position.y, 1.5);
  assert.equal(delta[0].previousY, 1);
  assert.equal(delta[0].deltaY, 0.5);
  built.update(0.25);
  assert.equal(lift.position.y, 2);
  built.update(0.25);
  assert.equal(lift.position.y, 1.5);
  built.update(0.25);
  assert.equal(lift.position.y, 1);
  assert.throws(() => {
    const invalid = stage();
    invalid.geometry.push({
      id: "bad-lift", kind: "elevator", position: { x: 1, y: 1, z: 0 },
      size: { width: 2, height: 0.4, depth: 2 }, collidable: true,
      elevator: { travelY: 0, speed: 1 }
    });
    Builder.create({ BABYLON: fakeBabylon(), scene: {} }).build(invalid);
  }, /elevator/);
  built.dispose();
});


test("scene builder disposes partially detached structure fragments with the stage", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const built = Builder.create({ BABYLON, scene: {} }).build(stage());
  built.destructibles[0].applyDamage(40, "test-shot");
  const fragments = built.structureFragments.slice();
  assert.equal(fragments.length, 2);
  assert.equal(fragments.every(mesh => !mesh.disposed), true);
  built.dispose();
  assert.equal(fragments.every(mesh => mesh.disposed), true);
  assert.equal(built.structureFragments.length, 0);
});


test("partially detached structure fragments bounce and settle on collidable platforms", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const built = Builder.create({ BABYLON, scene: {} }).build(stage());
  built.destructibles[0].applyDamage(40, "test-shot");
  const fragment = built.structureFragments[0];
  assert.equal(fragment.metadata.campaignStructureFragment, true);
  assert.equal(fragment.position.y > 0.5, true);
  for (let i = 0; i < 5; i += 1) built.update(0.25);
  assert.equal(fragment.position.y, 0.5 + fragment.options.height / 2);
  assert.equal(fragment.disposed, false);
  assert.equal(fragment.checkCollisions, false);
  built.dispose();
});

test("segmented structures create independent colliders and destroying one panel opens only its own space", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push({
    id: "blast-wall", kind: "structure",
    position: { x: 12, y: 2, z: 0 },
    size: { width: 4, height: 4, depth: 3 },
    collidable: true, materialId: "steel",
    segments: [
      { id: "left-panel", offset: { x: -1, y: 0, z: 0 }, size: { width: 2, height: 4, depth: 3 }, destructible: { maxHealth: 40 } },
      { id: "right-panel", offset: { x: 1, y: 0, z: 0 }, size: { width: 2, height: 4, depth: 3 }, destructible: { maxHealth: 60 } }
    ]
  });
  const impacts = [];
  const built = Builder.create({ BABYLON, scene: {}, onStructureImpact: event => impacts.push(event) }).build(input);
  assert.equal(built.destructibles.length, 2);
  const left = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.segmentId === "left-panel");
  const right = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.segmentId === "right-panel");
  assert.ok(left && right);
  assert.equal(left.checkCollisions, true);
  assert.equal(right.checkCollisions, true);
  assert.equal(left.position.x, 11);
  assert.equal(right.position.x, 13);
  built.destructibles[0].applyDamage(40, "test-shot");
  assert.equal(left.checkCollisions, false);
  assert.equal(left.isVisible, false);
  assert.equal(right.checkCollisions, true);
  assert.equal(right.isVisible, undefined);
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].structureId, "blast-wall");
  assert.equal(impacts[0].segmentId, "left-panel");
  assert.equal(impacts[0].destroyed, true);
  built.dispose();
});


test("destroying an explosive structure section triggers a bounded multi-section chain reaction", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push({
    id: "chain-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 },
    size: { width: 10, height: 4, depth: 3 }, collidable: true,
    segments: [
      {
        id: "charge-a", offset: { x: 0, y: 0, z: 0 },
        size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 10 },
        chainReaction: { radius: 4.5, damage: 20, falloff: "constant", maxDepth: 3 }
      },
      {
        id: "charge-b", offset: { x: 4, y: 0, z: 0 },
        size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 10 },
        chainReaction: { radius: 4.5, damage: 20, falloff: "constant", maxDepth: 3 }
      },
      {
        id: "panel-c", offset: { x: 8, y: 0, z: 0 },
        size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 10 }
      }
    ]
  });
  const destroyed = [];
  const built = Builder.create({
    BABYLON, scene: {},
    onStructureDestroyed: event => destroyed.push(event)
  }).build(input);
  const chargeA = built.destructibles.find(item => item.id === "chain-wall--charge-a");
  const chargeB = built.destructibles.find(item => item.id === "chain-wall--charge-b");
  const panelC = built.destructibles.find(item => item.id === "chain-wall--panel-c");
  chargeA.applyDamage(10, "direct-hit");
  assert.equal(chargeA.destroyed, true);
  assert.equal(chargeB.destroyed, true);
  assert.equal(panelC.destroyed, true);
  assert.equal(destroyed.length, 3);
  assert.equal(destroyed[0].source, "direct-hit");
  assert.equal(destroyed[1].source, "chain-reaction:chain-wall--charge-a");
  assert.equal(destroyed[2].source, "chain-reaction:chain-wall--charge-b");
  assert.equal(destroyed[0].mesh.checkCollisions, false);
  assert.equal(destroyed[1].mesh.checkCollisions, false);
  assert.equal(destroyed[2].mesh.checkCollisions, false);
  built.dispose();

  input.geometry.find(item => item.id === "chain-wall").segments[0].chainReaction.maxDepth = 1;
  const bounded = Builder.create({ BABYLON: fakeBabylon(), scene: {} }).build(input);
  bounded.destructibles.find(item => item.id === "chain-wall--charge-a").applyDamage(10, "direct-hit");
  assert.equal(bounded.destructibles.find(item => item.id === "chain-wall--charge-b").destroyed, true);
  assert.equal(bounded.destructibles.find(item => item.id === "chain-wall--panel-c").destroyed, false);
  bounded.dispose();
});

test("one chain cannot apply repeated damage to a section reached by multiple secondary blasts", async () => {
  const Builder = await loadBuilder();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push({
    id: "branching-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 },
    size: { width: 6, height: 4, depth: 3 }, collidable: true,
    segments: [
      {
        id: "charge-left", offset: { x: 0, y: 0, z: 0 },
        size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 10 },
        chainReaction: { radius: 4, damage: 10, falloff: "constant", maxDepth: 2 }
      },
      {
        id: "charge-right", offset: { x: 2, y: 0, z: 0 },
        size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 10 },
        chainReaction: { radius: 4, damage: 10, falloff: "constant", maxDepth: 2 }
      },
      {
        id: "shared-panel", offset: { x: 4, y: 0, z: 0 },
        size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 10 }
      }
    ]
  });
  const built = Builder.create({ BABYLON: fakeBabylon(), scene: {} }).build(input);
  const results = built.applyAreaDamage({
    position: { x: 11, y: 2, z: 0 }, radius: 1.1, damage: 10, falloff: "constant"
  });
  const structureResults = results.filter(item => item.debris !== true);
  assert.equal(structureResults.length, 3);
  assert.equal(new Set(structureResults.map(item => item.id)).size, 3);
  assert.equal(structureResults.find(item => item.segmentId === "shared-panel").chainDepth, 1);
  assert.equal(structureResults.find(item => item.segmentId === "shared-panel").applied, 10);
  assert.equal(built.destructibles.find(item => item.id === "branching-wall--shared-panel").health, 0);
  built.dispose();
});

test("area damage reaches nearby destructible segments with distance falloff and blast resistance", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push({
    id: "blast-wall", kind: "structure",
    position: { x: 12, y: 2, z: 0 },
    size: { width: 8, height: 4, depth: 3 }, collidable: true,
    segments: [
      { id: "near", offset: { x: -1, y: 0, z: 0 }, size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 100 } },
      { id: "resistant", offset: { x: 1, y: 0, z: 0 }, size: { width: 1, height: 3, depth: 2 }, blastResistance: 0.5, destructible: { maxHealth: 100 } },
      { id: "outside", offset: { x: 5, y: 0, z: 0 }, size: { width: 1, height: 3, depth: 2 }, destructible: { maxHealth: 100 } }
    ]
  });
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  assert.equal(built.destructibles.length, 3);
  const results = built.applyAreaDamage({
    position: { x: 10, y: 2, z: 0 }, radius: 4, damage: 100, source: "test-explosion"
  });
  assert.equal(results.length, 2);
  assert.equal(results[0].segmentId, "near");
  assert.equal(results[0].distance, 1);
  assert.equal(results[0].multiplier, 0.75);
  assert.equal(results[0].applied, 75);
  assert.equal(results[0].health, 25);
  assert.equal(results[1].segmentId, "resistant");
  assert.equal(results[1].distance, 3);
  assert.equal(results[1].multiplier, 0.125);
  assert.equal(results[1].applied, 12.5);
  assert.equal(results[1].health, 87.5);
  assert.equal(built.destructibles[2].health, 100);
  const constant = built.applyAreaDamage({
    position: { x: 10, y: 2, z: 0 }, radius: 4, damage: 10, falloff: "constant"
  });
  assert.equal(constant.length, 2);
  assert.equal(constant[0].applied, 10);
  assert.equal(constant[1].applied, 5);
  const excluded = built.applyAreaDamage({ position: { x: 10, y: 2, z: 0 }, radius: 4, damage: 10, excludeIds: ["blast-wall--near"] });
  assert.equal(excluded.length, 1);
  assert.equal(excluded[0].segmentId, "resistant");
  assert.throws(() => built.applyAreaDamage({ position: { x: 0, y: 0 }, radius: 2, damage: 10 }), /position/);
  assert.throws(() => built.applyAreaDamage({ position: { x: 0, y: 0, z: 0 }, radius: 0, damage: 10 }), /radius/);
  built.dispose();
});

test("segmented structure sections detach as full physical pieces and support distinct panel shapes", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push({
    id: "reactor-wall", kind: "structure",
    position: { x: 12, y: 3, z: 0 },
    size: { width: 5, height: 5, depth: 3 }, collidable: true,
    segments: [
      { id: "round-core", offset: { x: -1, y: 0, z: 0 }, size: { width: 2, height: 3, depth: 2 }, shape: "cylinder", detachAtHealth: 60, destructible: { maxHealth: 100 } },
      { id: "glass-panel", offset: { x: 1, y: 0, z: 0 }, size: { width: 2, height: 3, depth: 0.4 }, shape: "sphere", materialId: "glass", destructible: { maxHealth: 80 } }
    ]
  });
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  const core = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.segmentId === "round-core");
  const glass = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.segmentId === "glass-panel");
  assert.ok(core && glass);
  assert.equal(core.options.tessellation, 10);
  assert.equal(glass.scaling.x, 1);
  assert.equal(glass.material || null, null);
  built.destructibles[0].applyDamage(40, "heavy-shot");
  assert.equal(core.checkCollisions, false);
  assert.equal(core.isVisible, false);
  assert.equal(glass.checkCollisions, true);
  const detached = built.structureFragments.find(mesh => mesh.metadata && mesh.metadata.fragmentStage === "detached-section");
  assert.ok(detached);
  assert.equal(detached.options.tessellation, 10);
  assert.equal(detached.checkCollisions, false);
  assert.equal(detached.isPickable, false);
  assert.equal(detached.metadata.structureId, "reactor-wall");
  assert.equal(detached.metadata.segmentId, "reactor-wall--round-core");
  const initialY = detached.position.y;
  built.update(0.1);
  assert.notEqual(detached.position.y, initialY);
  built.dispose();
  assert.equal(detached.disposed, true);
});


test("supported platforms keep their collider until every support is lost, then collapse in a cascade", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push(
    {
      id: "pillar-left", kind: "structure",
      position: { x: 5, y: 2, z: 0 }, size: { width: 0.6, height: 4, depth: 0.8 },
      collidable: true, destructible: { maxHealth: 10 }
    },
    {
      id: "pillar-right", kind: "structure",
      position: { x: 7, y: 2, z: 0 }, size: { width: 0.6, height: 4, depth: 0.8 },
      collidable: true, destructible: { maxHealth: 10 }
    },
    {
      id: "upper-platform", kind: "platform",
      position: { x: 6, y: 4.5, z: 0 }, size: { width: 4, height: 0.5, depth: 3 },
      collidable: true, supportedBy: ["pillar-left", "pillar-right"]
    },
    {
      id: "upper-bridge", kind: "platform",
      position: { x: 9, y: 5, z: 0 }, size: { width: 3, height: 0.5, depth: 3 },
      collidable: true, supportedBy: ["upper-platform"]
    }
  );
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  const left = built.destructibles.find(item => item.id === "pillar-left");
  const right = built.destructibles.find(item => item.id === "pillar-right");
  const platform = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.sceneObjectId === "upper-platform");
  const bridge = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.sceneObjectId === "upper-bridge");
  assert.equal(platform.checkCollisions, true);
  left.applyDamage(10, "first-pillar-hit");
  assert.equal(built.structuralCollapses.length, 0);
  assert.equal(platform.checkCollisions, true);
  right.applyDamage(10, "last-pillar-hit");
  assert.equal(built.structuralCollapses.length, 2);
  assert.equal(built.structuralCollapses.includes(platform), true);
  assert.equal(built.structuralCollapses.includes(bridge), true);
  assert.equal(platform.checkCollisions, true);
  assert.equal(bridge.checkCollisions, true);
  const platformY = platform.position.y;
  const bridgeY = bridge.position.y;
  built.update(0.1);
  assert.ok(platform.position.y < platformY);
  assert.ok(bridge.position.y < bridgeY);
  assert.equal(platform.checkCollisions, true);
  assert.equal(bridge.checkCollisions, true);
  built.dispose();
  assert.equal(platform.disposed, true);
  assert.equal(bridge.disposed, true);
  assert.equal(built.structuralCollapses.length, 0);
});

test("a support segment can release a dependent platform when detached before destruction", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push({
    id: "support-frame", kind: "structure",
    position: { x: 5, y: 2, z: 0 }, size: { width: 2, height: 4, depth: 1 }, collidable: true,
    segments: [{
      id: "weak-column", offset: { x: 0, y: 0, z: 0 },
      size: { width: 0.6, height: 4, depth: 0.8 }, detachAtHealth: 50,
      destructible: { maxHealth: 100 }
    }]
  });
  input.geometry.push({
    id: "supported-lift", kind: "platform",
    position: { x: 5, y: 4.5, z: 0 }, size: { width: 3, height: 0.5, depth: 3 },
    collidable: true, supportedBy: ["support-frame--weak-column"]
  });
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  const column = built.destructibles.find(item => item.id === "support-frame--weak-column");
  const lift = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.sceneObjectId === "supported-lift");
  column.applyDamage(50, "column-break");
  assert.equal(lift.checkCollisions, true);
  assert.equal(built.structuralCollapses.includes(lift), true);
  const startY = lift.position.y;
  built.update(0.1);
  assert.ok(lift.position.y < startY);
  built.dispose();
});


test("a mech riding a collapsing platform receives its full three-axis displacement", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry = input.geometry.filter(item => item.id !== "door");
  input.geometry.push(
    {
      id: "support-column", kind: "structure",
      position: { x: 5, y: 2, z: 0 }, size: { width: 0.6, height: 4, depth: 0.8 },
      collidable: true, destructible: { maxHealth: 10 }
    },
    {
      id: "rider-platform", kind: "platform",
      position: { x: 5, y: 4.5, z: 0 }, size: { width: 4, height: 0.5, depth: 3 },
      collidable: true, supportedBy: ["support-column"]
    }
  );
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  const support = built.destructibles.find(item => item.id === "support-column");
  const platform = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.sceneObjectId === "rider-platform");
  support.applyDamage(10, "column-destroyed");
  const deltas = built.update(0.1);
  const movement = deltas.find(item => item.id === "rider-platform");
  assert.ok(movement);
  assert.equal(movement.collapsing, true);
  assert.ok(movement.deltaY < 0);
  assert.equal(movement.deltaX, 0);
  assert.equal(movement.deltaZ, 0);
  assert.equal(platform.checkCollisions, true);
  assert.equal(movement.previousY, 4.5);
  assert.equal(movement.currentY, platform.position.y);
  built.dispose();
});


test("scene builder exposes calibrated burrow depth only on explicitly burrowable platforms", async () => {
  const Builder = await loadBuilder();
  const BABYLON = fakeBabylon();
  const input = stage();
  input.geometry[0].burrowable = true;
  input.geometry[0].burrowDepth = 1.4;
  input.geometry[0].lavaVent = true;
  input.geometry[0].lavaVentRadius = 3.5;
  input.geometry[0].burrowSurfaceId = "floor";
  const built = Builder.create({ BABYLON, scene: {} }).build(input);
  const floor = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.sceneObjectId === "floor");
  const door = BABYLON.created.find(mesh => mesh.metadata && mesh.metadata.sceneObjectId === "door");
  assert.equal(floor.metadata.campaignBurrowable, true);
  assert.equal(floor.metadata.campaignBurrowDepth, 1.4);
  assert.equal(floor.metadata.campaignGeometrySize.width, 20);
  assert.equal(floor.metadata.campaignGeometrySize.height, 1);
  assert.equal(floor.metadata.campaignGeometrySize.depth, 8);
  assert.equal(floor.metadata.campaignLavaVent, true);
  assert.equal(floor.metadata.campaignLavaVentRadius, 3.5);
  assert.equal(floor.metadata.campaignLavaVentBurrowSurfaceId, "floor");
  assert.equal(door.metadata.campaignBurrowable, false);
  assert.equal(door.metadata.campaignLavaVent, false);
  assert.equal(door.metadata.campaignLavaVentRadius, null);
  assert.equal(door.metadata.campaignBurrowDepth, null);
  built.dispose();
});
