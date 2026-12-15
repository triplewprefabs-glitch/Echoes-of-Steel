import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadSchema() {
  const context = { Object, Array, JSON, Number, String, Error, TypeError, Set };
  context.window = context;
  const source = await readFile(new URL("../../src/campaign/scene-schema.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: "scene-schema.js" });
  return context.MWCampaignSceneSchema;
}

function validStage(overrides = {}) {
  return {
    version: 1,
    id: "campaign-stage-01",
    title: "Instalação industrial",
    mode: "side-2.5d",
    referenceImage: 1,
    bounds: { width: 120, height: 24, depth: 12 },
    spawn: { x: 0, y: 1, z: 0 },
    exit: { x: 118, y: 1, z: 0 },
    geometry: [{
      id: "floor-main",
      kind: "platform",
      position: { x: 60, y: 0, z: 0 },
      size: { width: 120, height: 1, depth: 8 },
      collidable: true,
      materialId: "industrial-floor"
    }],
    actors: [{
      id: "abandoned-mech-01",
      kind: "neutral-mech",
      position: { x: 24, y: 1, z: 0 },
      mechDefinitionId: "mech-biped-abandoned",
      pilotable: true
    }, {
      id: "campaign-piece-01",
      kind: "pickup",
      position: { x: 90, y: 1, z: 0 },
      rewardId: "campaign-hidden-part"
    }],
    ...overrides
  };
}


test("campaign scene schema validates common encounter spawn anchors and enemy compositions", async () => {
  const schema = await loadSchema();
  const stage = validStage({
    encounters: {
      spawnPoints: [
        { id: "west-entry", anchorId: "floor-main", offset: { x: -20, y: 1, z: 0 } },
        { id: "upper-entry", anchorId: "floor-main", offset: { x: 12, y: 4, z: 0 } }
      ],
      waves: [
        { spawnInterval: 0.8, units: [
          { enemyDefinitionId: "enemy-raider", count: 3, spawnPointId: "west-entry" },
          { enemyDefinitionId: "enemy-sniper", count: 1, spawnPointId: "upper-entry" }
        ] },
        { intermission: 3, units: [
          { enemyDefinitionId: "enemy-heavy", count: 1, spawnPointId: "west-entry" }
        ] }
      ]
    }
  });
  stage.encounters.waves[0].units[1].scaleWithCoop = false;
  assert.equal(schema.validateStage(stage), true);
  stage.encounters.waves[0].units[1].scaleWithCoop = "false";
  assert.throws(() => schema.validateStage(stage), /scaleWithCoop must be boolean/);
  stage.encounters.waves[0].units[1].scaleWithCoop = false;
  stage.encounters.waves[0].units[0].spawnPointId = "unmapped";
  assert.throws(() => schema.validateStage(stage), /spawnPointId must reference a configured encounter spawn point/);
  stage.encounters.waves[0].units[0].spawnPointId = "west-entry";
  stage.encounters.spawnPoints[0].anchorId = "missing-geometry";
  assert.throws(() => schema.validateStage(stage), /anchorId must reference collidable stage geometry/);
});

test("campaign scene schema accepts a 2.5D stage with real geometry and a pilotable neutral mech", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  assert.equal(schema.validateStage(stage), true);
  const created = schema.createStage(stage);
  assert.equal(created.mode, "side-2.5d");
  assert.equal(created.geometry[0].collidable, true);
  assert.equal(created.actors[0].pilotable, true);
  assert.notEqual(created, stage);
});

test("campaign scene schema rejects non-2.5D and multiplayer-editor stage modes", async () => {
  const schema = await loadSchema();
  assert.throws(() => schema.validateStage(validStage({ mode: "free-3d" })), /side-2.5d/);
  assert.throws(() => schema.validateStage(validStage({ mode: "multiplayer-editor" })), /side-2.5d/);
});

test("campaign scene schema rejects invalid dimensions, missing collision flags and duplicate IDs", async () => {
  const schema = await loadSchema();
  const badSize = validStage();
  badSize.geometry[0].size.depth = 0;
  assert.throws(() => schema.validateStage(badSize), /positive width, height and depth/);

  const missingCollision = validStage();
  delete missingCollision.geometry[0].collidable;
  assert.throws(() => schema.validateStage(missingCollision), /collidable must be boolean/);

  const duplicate = validStage();
  duplicate.actors[0].id = duplicate.geometry[0].id;
  assert.throws(() => schema.validateStage(duplicate), /duplicate scene object id/);
});

test("campaign scene schema accepts destructible solid structures and rejects non-solid destructibles", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "blast-door", kind: "structure",
    position: { x: 10, y: 2, z: 0 },
    size: { width: 1, height: 4, depth: 3 },
    collidable: true, destructible: { maxHealth: 150 }
  });
  assert.equal(schema.validateStage(stage), true);
  stage.geometry[1].collidable = false;
  assert.throws(() => schema.validateStage(stage), /must be collidable/);
});

test("campaign scene schema requires abandoned mechs to be explicitly pilotable", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.actors[0].pilotable = false;
  assert.throws(() => schema.validateStage(stage), /must be pilotable/);
});

test("campaign scene schema accepts image references only within the supplied twelve-image set", async () => {
  const schema = await loadSchema();
  assert.equal(schema.validateStage(validStage({ referenceImage: 12 })), true);
  assert.throws(() => schema.validateStage(validStage({ referenceImage: 13 })), /from 1 to 12/);
});

test("campaign scene schema accepts finite XYZ geometry rotation and rejects invalid rotation", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry[0].rotation = { x: 0, y: 0, z: Math.PI / 4 };
  assert.equal(schema.validateStage(stage), true);
  stage.geometry[0].rotation.z = NaN;
  assert.throws(() => schema.validateStage(stage), /rotation.*z must be finite/);
});

test("campaign scene schema validates optional independently destructible structure segments", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "segmented-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 },
    size: { width: 4, height: 4, depth: 3 },
    collidable: true,
    segments: [
      { id: "panel-a", offset: { x: -1, y: 0, z: 0 }, size: { width: 2, height: 4, depth: 3 }, destructible: { maxHealth: 80 } },
      { id: "panel-b", offset: { x: 1, y: 0, z: 0 }, size: { width: 2, height: 4, depth: 3 }, destructible: { maxHealth: 100 } }
    ]
  });
  assert.equal(schema.validateStage(stage), true);
  const invalid = validStage();
  invalid.geometry.push({
    id: "bad-segmented-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 }, size: { width: 4, height: 4, depth: 3 }, collidable: true,
    segments: [{ id: "panel", offset: { x: 0, y: 0, z: 0 }, size: { width: 0, height: 4, depth: 3 }, destructible: { maxHealth: 10 } }]
  });
  assert.throws(() => schema.validateStage(invalid), /positive width, height and depth/);
  invalid.geometry[1].segments[0].size.width = 2;
  invalid.geometry[1].segments[0].destructible.maxHealth = 0;
  assert.throws(() => schema.validateStage(invalid), /maxHealth/);
});


test("campaign scene schema validates chain reaction settings and depth limits", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "explosive-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 }, size: { width: 4, height: 4, depth: 3 }, collidable: true,
    segments: [{
      id: "charge", offset: { x: 0, y: 0, z: 0 }, size: { width: 2, height: 4, depth: 3 },
      destructible: { maxHealth: 100 },
      chainReaction: { radius: 6, damage: 80, falloff: "constant", maxDepth: 4 }
    }]
  });
  assert.equal(schema.validateStage(stage), true);
  stage.geometry[1].segments[0].chainReaction.radius = 0;
  assert.throws(() => schema.validateStage(stage), /chainReaction.radius/);
  stage.geometry[1].segments[0].chainReaction.radius = 6;
  stage.geometry[1].segments[0].chainReaction.falloff = "quadratic";
  assert.throws(() => schema.validateStage(stage), /falloff must be linear or constant/);
  stage.geometry[1].segments[0].chainReaction.falloff = "linear";
  stage.geometry[1].segments[0].chainReaction.maxDepth = 17;
  assert.throws(() => schema.validateStage(stage), /maxDepth must be an integer from 1 to 16/);
  const invalidRoot = validStage();
  invalidRoot.geometry.push({
    id: "unarmed-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 }, size: { width: 2, height: 2, depth: 2 }, collidable: true,
    chainReaction: { radius: 3, damage: 20 }
  });
  assert.throws(() => schema.validateStage(invalidRoot), /chainReaction requires destructible geometry/);
});

test("campaign scene schema validates blast resistance bounds", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "resistant-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 }, size: { width: 4, height: 4, depth: 3 }, collidable: true,
    blastResistance: 0.35,
    segments: [
      { id: "panel", offset: { x: 0, y: 0, z: 0 }, size: { width: 2, height: 4, depth: 3 }, blastResistance: 0.8, destructible: { maxHealth: 100 } }
    ]
  });
  assert.equal(schema.validateStage(stage), true);
  stage.geometry[1].segments[0].blastResistance = 1.1;
  assert.throws(() => schema.validateStage(stage), /blastResistance must be between 0 and 1/);
  stage.geometry[1].segments[0].blastResistance = 0.5;
  stage.geometry[1].blastResistance = -0.1;
  assert.throws(() => schema.validateStage(stage), /blastResistance must be between 0 and 1/);
});

test("campaign scene schema validates segment shapes and safe detach thresholds", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "mixed-wall", kind: "structure",
    position: { x: 10, y: 2, z: 0 }, size: { width: 4, height: 4, depth: 3 }, collidable: true,
    segments: [
      { id: "cylinder", offset: { x: -1, y: 0, z: 0 }, size: { width: 2, height: 3, depth: 2 }, shape: "cylinder", detachAtHealth: 20, destructible: { maxHealth: 50 } },
      { id: "sphere", offset: { x: 1, y: 0, z: 0 }, size: { width: 2, height: 2, depth: 2 }, shape: "sphere", destructible: { maxHealth: 40 } }
    ]
  });
  assert.equal(schema.validateStage(stage), true);
  stage.geometry[1].segments[0].shape = "triangle";
  assert.throws(() => schema.validateStage(stage), /shape must be box, sphere or cylinder/);
  stage.geometry[1].segments[0].shape = "box";
  stage.geometry[1].segments[0].detachAtHealth = 50;
  assert.throws(() => schema.validateStage(stage), /detachAtHealth/);
});


test("campaign scene schema validates structural support references and rejects unknown ids and cycles", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push(
    {
      id: "support-pillar", kind: "structure",
      position: { x: 5, y: 2, z: 0 }, size: { width: 1, height: 4, depth: 1 },
      collidable: true, destructible: { maxHealth: 50 }
    },
    {
      id: "upper-platform", kind: "platform",
      position: { x: 5, y: 5, z: 0 }, size: { width: 5, height: 0.5, depth: 3 },
      collidable: true, supportedBy: ["support-pillar", "floor-main"]
    }
  );
  assert.equal(schema.validateStage(stage), true);
  stage.geometry[2].supportedBy = ["missing-pillar"];
  assert.throws(() => schema.validateStage(stage), /references unknown collidable geometry/);
  stage.geometry[2].supportedBy = ["upper-platform"];
  assert.throws(() => schema.validateStage(stage), /cannot reference itself/);
  stage.geometry[2].supportedBy = ["support-pillar"];
  stage.geometry[1].supportedBy = ["upper-platform"];
  assert.throws(() => schema.validateStage(stage), /cannot contain cycles/);
  stage.geometry[1].supportedBy = undefined;
  stage.geometry[2].supportedBy = ["support-pillar", "support-pillar"];
  assert.throws(() => schema.validateStage(stage), /duplicate ids/);
});


test("campaign scene schema accepts rescue targets and requires rescue objectives to reference them", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.actors.push({ id: "survivor-01", kind: "rescue-target", position: { x: 12, y: 1, z: 0 } });
  stage.objectives = [{ id: "rescue-survivor", type: "rescue", targetId: "survivor-01", description: "Resgatar o sobrevivente" }];
  assert.equal(schema.validateStage(stage), true);
  stage.objectives[0].targetId = "missing-survivor";
  assert.throws(() => schema.validateStage(stage), /must reference a rescue-target actor/);
  stage.objectives[0].targetId = "abandoned-mech-01";
  assert.throws(() => schema.validateStage(stage), /must reference a rescue-target actor/);
});


test("campaign scene schema validates destroy, eliminate and defend objective targets", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "blast-door", kind: "structure",
    position: { x: 10, y: 2, z: 0 },
    size: { width: 2, height: 3, depth: 2 },
    collidable: true, destructible: { maxHealth: 100 }
  });
  stage.geometry.push({
    id: "segmented-gate", kind: "structure",
    position: { x: 16, y: 2, z: 0 },
    size: { width: 4, height: 3, depth: 2 },
    collidable: true,
    segments: [{
      id: "left-panel", offset: { x: -1, y: 0, z: 0 },
      size: { width: 2, height: 3, depth: 2 },
      destructible: { maxHealth: 60 }
    }]
  });
  stage.actors.push({
    id: "enemy-01", kind: "enemy", position: { x: 30, y: 1, z: 0 },
    enemyDefinitionId: "enemy-raider"
  });
  stage.objectives = [
    { id: "destroy-door", type: "destroy", targetId: "blast-door", description: "Destruir a porta" },
    { id: "destroy-panel", type: "destroy", targetId: "segmented-gate--left-panel", description: "Destruir o painel" },
    { id: "eliminate-raider", type: "eliminate", targetId: "enemy-01", description: "Eliminar o invasor" },
    { id: "defend-floor", type: "defend", targetId: "floor-main", description: "Defender a base" }
  ];
  assert.equal(schema.validateStage(stage), true);

  stage.objectives[0].targetId = "floor-main";
  assert.throws(() => schema.validateStage(stage), /destroy objective targetId must reference destructible geometry/);
  stage.objectives[0].targetId = "blast-door";
  stage.objectives[2].targetId = "abandoned-mech-01";
  assert.throws(() => schema.validateStage(stage), /eliminate objective targetId must reference an enemy actor/);
  stage.objectives[2].targetId = "enemy-01";
  stage.objectives[3].targetId = "missing-base";
  assert.throws(() => schema.validateStage(stage), /defend objective targetId must reference a collidable geometry or an actor/);
});


test("campaign scene schema validates declarative ship defense sectors, spawn lanes and mixed attacker waves", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push(
    { id: "ship-core", kind: "structure", position: { x: 60, y: 2, z: 0 }, size: { width: 8, height: 3, depth: 5 }, collidable: true },
    { id: "ship-bridge", kind: "structure", position: { x: 72, y: 4, z: 0 }, size: { width: 5, height: 4, depth: 5 }, collidable: true },
    { id: "ship-hangar", kind: "structure", position: { x: 84, y: 2, z: 0 }, size: { width: 10, height: 3, depth: 5 }, collidable: true }
  );
  stage.objectives = [{ id: "defend-ship", type: "defend", targetId: "ship-core", description: "Defender a nave aliada" }];
  stage.waveDefense = {
    targetId: "ship-core",
    baseHealth: 500,
    sectors: [
      { id: "bridge", targetId: "ship-bridge" },
      { id: "hangar", targetId: "ship-hangar" }
    ],
    spawnPoints: [
      { id: "upper", lane: "upper", anchorId: "ship-core" },
      { id: "left", lane: "left", anchorId: "ship-core" },
      { id: "right", lane: "right", anchorId: "ship-core" }
    ],
    waves: [{
      spawnInterval: 1.2,
      units: [
        { type: "flying-biped-mech", count: 2, spawnLane: "upper", targetSector: "bridge" },
        { type: "aerial-mech", count: 1, spawnLane: "right", targetSector: "hangar" },
        { type: "sphere-drone", count: 4, spawnLane: "left", targetSector: "bridge" }
      ]
    }]
  };
  assert.equal(schema.validateStage(stage), true);
  const created = schema.createStage(stage);
  assert.equal(created.waveDefense.targetId, "ship-core");
  assert.equal(created.waveDefense.waves[0].units.length, 3);

  stage.waveDefense.waves[0].units[0].spawnLane = "unmapped";
  assert.throws(() => schema.validateStage(stage), /spawnLane must reference a configured spawn point/);
  stage.waveDefense.waves[0].units[0].spawnLane = "upper";
  stage.waveDefense.waves[0].units[0].targetSector = "unknown-sector";
  assert.throws(() => schema.validateStage(stage), /targetSector must reference a configured defense sector/);
  stage.waveDefense.waves[0].units[0].targetSector = "bridge";
  stage.waveDefense.sectors[0].targetId = "not-a-ship-part";
  assert.throws(() => schema.validateStage(stage), /sector targetId must reference collidable geometry or an actor/);
});

test("campaign scene schema requires ship defense core to match its defend objective", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry.push({
    id: "ship-core", kind: "structure",
    position: { x: 60, y: 2, z: 0 }, size: { width: 8, height: 3, depth: 5 }, collidable: true
  });
  stage.objectives = [{ id: "defend-ship", type: "defend", targetId: "ship-core", description: "Defender a nave" }];
  stage.waveDefense = {
    targetId: "floor-main", baseHealth: 200,
    sectors: [{ id: "core", targetId: "ship-core" }],
    spawnPoints: [{ id: "front", lane: "front", anchorId: "ship-core" }],
    waves: [{ units: [{ type: "sphere-drone", count: 1, spawnLane: "front", targetSector: "core" }] }]
  };
  assert.throws(() => schema.validateStage(stage), /must match a defend objective/);
  stage.waveDefense.targetId = "ship-core";
  assert.equal(schema.validateStage(stage), true);
});

test("campaign playable-stage validation rejects empty or decoration-only placeholders", async () => {
  const schema = await loadSchema();
  assert.equal(schema.validatePlayableStage(validStage()), true);
  assert.throws(() => schema.validatePlayableStage(validStage({ geometry: [] })), /calibrated 3D geometry/);
  assert.throws(() => schema.validatePlayableStage(validStage({ geometry: [{
    id: "background-only", kind: "decoration",
    position: { x: 5, y: 2, z: 0 }, size: { width: 4, height: 3, depth: 1 },
    collidable: false
  }] })), /solid collidable structure/);
});


test("campaign playable-stage validation requires exactly one campaign pickup", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  assert.equal(stage.actors.filter(actor => actor.kind === "pickup").length, 1);
  assert.equal(schema.validatePlayableStage(stage), true);
  const missing = validStage({ actors: validStage().actors.filter(actor => actor.kind !== "pickup") });
  assert.throws(() => schema.validatePlayableStage(missing), /exactly one campaign pickup/);
  const duplicated = validStage();
  duplicated.actors.push({
    id: "campaign-piece-02", kind: "pickup",
    position: { x: 100, y: 1, z: 0 }, rewardId: "campaign-hidden-part"
  });
  assert.throws(() => schema.validatePlayableStage(duplicated), /exactly one campaign pickup/);
  const missingReward = validStage();
  delete missingReward.actors.find(actor => actor.kind === "pickup").rewardId;
  assert.throws(() => schema.validatePlayableStage(missingReward), /rewardId must be a non-empty string/);
  const blankReward = validStage();
  blankReward.actors.find(actor => actor.kind === "pickup").rewardId = "   ";
  assert.throws(() => schema.validatePlayableStage(blankReward), /rewardId must be a non-empty string/);
});


test("campaign scene schema rejects player entry spawn embedded in solid geometry", async () => {
  const schema = await loadSchema();
  const blockedPlayerSpawn = validStage({ spawn: { x: 60, y: 0, z: 0 } });
  assert.throws(() => schema.validateStage(blockedPlayerSpawn), /stage.spawn is inside collidable stage geometry/);
});

test("campaign scene schema allows a player entry spawn exactly on a platform surface", async () => {
  const schema = await loadSchema();
  const stage = validStage({ spawn: { x: 60, y: 0.5, z: 0 } });
  assert.equal(schema.validateStage(stage), true);
});

test("campaign scene schema ignores non-collidable and decorative geometry for spawn clearance", async () => {
  const schema = await loadSchema();
  const stage = validStage({
    spawn: { x: 60, y: 0, z: 0 },
    geometry: [
      {
        id: "background",
        kind: "decoration",
        position: { x: 60, y: 0, z: 0 },
        size: { width: 120, height: 1, depth: 8 },
        collidable: false
      },
      {
        id: "trigger-volume",
        kind: "hazard",
        position: { x: 60, y: 0, z: 0 },
        size: { width: 120, height: 1, depth: 8 },
        collidable: false
      }
    ]
  });
  assert.equal(schema.validateStage(stage), true);
});


test("campaign scene schema defers spawn checks for rotated geometry until its rotation convention is defined", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.geometry[0].rotation = { x: 0, y: 0, z: Math.PI / 4 };
  stage.spawn = { x: 60, y: 0, z: 0 };
  assert.equal(schema.validateStage(stage), true);
});


test("campaign actor collision bounds reject overlap with solid geometry", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.actors[0].position = { x: 60, y: 1, z: 0 };
  stage.actors[0].collisionBounds = {
    size: { width: 2, height: 2, depth: 2 }
  };
  assert.throws(() => schema.validateStage(stage), /collisionBounds overlaps collidable geometry floor-main/);
});

test("campaign actor collision bounds allow exact platform contact and separate Z layers", async () => {
  const schema = await loadSchema();
  const stage = validStage();
  stage.actors[0].position = { x: 60, y: 1.5, z: 0 };
  stage.actors[0].collisionBounds = {
    size: { width: 2, height: 2, depth: 2 }
  };
  stage.actors[1].position = { x: 60, y: 1, z: 5 };
  stage.actors[1].collisionBounds = {
    size: { width: 2, height: 2, depth: 2 }
  };
  assert.equal(schema.validateStage(stage), true);
});

test("campaign actor collision bounds validate positive dimensions and finite offsets", async () => {
  const schema = await loadSchema();
  const invalidSize = validStage();
  invalidSize.actors[0].collisionBounds = {
    size: { width: 0, height: 2, depth: 2 }
  };
  assert.throws(() => schema.validateStage(invalidSize), /collisionBounds.size must contain positive width, height and depth/);
  const invalidOffset = validStage();
  invalidOffset.actors[0].collisionBounds = {
    size: { width: 2, height: 2, depth: 2 },
    offset: { x: 0, y: Infinity, z: 0 }
  };
  assert.throws(() => schema.validateStage(invalidOffset), /collisionBounds.offset transform.y must be finite/);
});

test("campaign boss encounters require a destroy or eliminate objective and manual encounter start", async () => {
  const schema = await loadSchema();
  const stage = validStage({
    objectives: [{ id: "reactor-core", type: "destroy", targetId: "reactor-core", description: "Destroy the base energy core" }],
    geometry: [{
      id: "floor-main", kind: "platform", position: { x: 60, y: 0, z: 0 },
      size: { width: 120, height: 1, depth: 8 }, collidable: true, materialId: "industrial-floor"
    }, {
      id: "reactor-core", kind: "structure", position: { x: 60, y: 4, z: 0 },
      size: { width: 2, height: 2, depth: 2 }, collidable: true, materialId: "reactor", destructible: { maxHealth: 500 }
    }],
    encounters: {
      autoStart: false,
      spawnPoints: [{ id: "boss-entry", anchorId: "floor-main", offset: { x: 20, y: 2, z: 0 } }],
      waves: [{ units: [{ enemyDefinitionId: "boss-superweapon", count: 1, spawnPointId: "boss-entry" }] }]
    },
    bossEncounter: { triggerObjectiveId: "reactor-core" }
  });
  assert.equal(schema.validateStage(stage), true);
  const autoStarted = structuredClone(stage);
  autoStarted.encounters.autoStart = true;
  assert.throws(() => schema.validateStage(autoStarted), /autoStart:false/);
  const invalidTrigger = structuredClone(stage);
  invalidTrigger.bossEncounter.triggerObjectiveId = "missing";
  assert.throws(() => schema.validateStage(invalidTrigger), /destroy or eliminate objective/);
});


test("burrowable campaign terrain requires a solid unrotated platform and explicit depth", async () => {
  const schema = await loadSchema();
  const valid = validStage();
  valid.geometry[0].burrowable = true;
  valid.geometry[0].burrowDepth = 1.25;
  assert.equal(schema.validateStage(valid), true);
  const missingDepth = validStage();
  missingDepth.geometry[0].burrowable = true;
  assert.throws(() => schema.validateStage(missingDepth), /burrowDepth must be a positive finite number/);
  const nonPlatform = validStage();
  nonPlatform.geometry[0].kind = "structure";
  nonPlatform.geometry[0].burrowable = true;
  nonPlatform.geometry[0].burrowDepth = 1;
  assert.throws(() => schema.validateStage(nonPlatform), /burrowable requires a collidable platform/);
  const rotated = validStage();
  rotated.geometry[0].burrowable = true;
  rotated.geometry[0].burrowDepth = 1;
  rotated.geometry[0].rotation = { x: 0, y: 0.2, z: 0 };
  assert.throws(() => schema.validateStage(rotated), /burrowable platform cannot be rotated/);
  const orphanDepth = validStage();
  orphanDepth.geometry[0].burrowDepth = 1;
  assert.throws(() => schema.validateStage(orphanDepth), /burrowDepth requires burrowable:true/);
});


test("lava emergence vents require an explicit collidable platform and radius", async () => {
  const schema = await loadSchema();
  const valid = validStage();
  valid.geometry[0].burrowable = true;
  valid.geometry[0].burrowDepth = 1.2;
  valid.geometry[0].lavaVent = true;
  valid.geometry[0].lavaVentRadius = 3.5;
  valid.geometry[0].burrowSurfaceId = "floor-main";
  assert.equal(schema.validateStage(valid), true);
  const unknownSurface = validStage();
  unknownSurface.geometry[0].lavaVent = true;
  unknownSurface.geometry[0].lavaVentRadius = 2;
  unknownSurface.geometry[0].burrowSurfaceId = "missing-surface";
  assert.throws(() => schema.validateStage(unknownSurface), /burrowSurfaceId must reference a collidable burrowable platform/);
  const nonBurrowableSurface = validStage();
  nonBurrowableSurface.geometry[0].lavaVent = true;
  nonBurrowableSurface.geometry[0].lavaVentRadius = 2;
  nonBurrowableSurface.geometry[0].burrowSurfaceId = "floor-main";
  assert.throws(() => schema.validateStage(nonBurrowableSurface), /burrowSurfaceId must reference a collidable burrowable platform/);
  const missingRadius = validStage();
  missingRadius.geometry[0].lavaVent = true;
  missingRadius.geometry[0].burrowSurfaceId = "floor-main";
  assert.throws(() => schema.validateStage(missingRadius), /lavaVentRadius must be a positive finite number/);
  const invalidPlatform = validStage();
  invalidPlatform.geometry[0].kind = "structure";
  invalidPlatform.geometry[0].lavaVent = true;
  invalidPlatform.geometry[0].lavaVentRadius = 2;
  assert.throws(() => schema.validateStage(invalidPlatform), /lavaVent requires a collidable platform/);
  const orphanRadius = validStage();
  orphanRadius.geometry[0].lavaVentRadius = 2;
  assert.throws(() => schema.validateStage(orphanRadius), /lavaVentRadius and burrowSurfaceId require lavaVent:true/);
  const invalidFlag = validStage();
  invalidFlag.geometry[0].lavaVent = "yes";
  assert.throws(() => schema.validateStage(invalidFlag), /lavaVent must be boolean/);
});


test("giant metallic worm encounter requires exactly three bosses outside coop scaling", async () => {
  const schema = await loadSchema();
  const stage = validStage({
    encounters: {
      spawnPoints: [{ id: "worm-entry", anchorId: "floor-main" }],
      waves: [{ units: [{
        enemyDefinitionId: "giant-metallic-worm", count: 3,
        spawnPointId: "worm-entry", scaleWithCoop: false
      }] }]
    }
  });
  assert.equal(schema.validateStage(stage), true);
  const tooFew = structuredClone(stage);
  tooFew.encounters.waves[0].units[0].count = 2;
  assert.throws(() => schema.validateStage(tooFew), /exactly three fixed-count bosses/);
  const coopScaled = structuredClone(stage);
  coopScaled.encounters.waves[0].units[0].scaleWithCoop = true;
  assert.throws(() => schema.validateStage(coopScaled), /exactly three fixed-count bosses/);
  const omittedFlag = structuredClone(stage);
  delete omittedFlag.encounters.waves[0].units[0].scaleWithCoop;
  assert.throws(() => schema.validateStage(omittedFlag), /exactly three fixed-count bosses/);
});
