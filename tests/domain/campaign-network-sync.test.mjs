import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function load() {
  const context = { Object, Array, Error, TypeError, Number, String, Math, Set };
  context.window = context;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/network-sync.js", import.meta.url), "utf8"), context);
  return context.MWCampaignNetworkSync;
}

function createBus() {
  const listeners = [];
  function endpoint() {
    let active = true;
    const handler = null;
    return {
      subscribe(callback) {
        const entry = { callback, active: true };
        listeners.push(entry);
        return () => { entry.active = false; };
      },
      send(message) {
        listeners.slice().forEach(entry => { if (entry.active) entry.callback(message); });
      },
      broadcast(message) {
        listeners.slice().forEach(entry => { if (entry.active) entry.callback(message); });
      }
    };
  }
  return { endpoint };
}

function player(playerId, x) {
  return {
    playerId,
    position: { x, y: 1, z: 0 },
    velocityY: 0,
    facing: 1,
    hp: 100,
    maxHp: 100,
    mode: "mech",
    mechDefinitionId: "starter",
    loadout: { bodyType: "light", head: "standard", rightArm: "cannon" },
    defeated: false
  };
}


test("host objective snapshots replicate authoritative progress and reject malformed state", async () => {
  const Network = await load();
  let hostHandler;
  let clientHandler;
  let received;
  let broadcast;
  const objectives = {
    complete: false,
    objectives: [{
      id: "destroy-relay", type: "destroy", description: "Destroy the relay",
      targetId: "relay", progress: 1, target: 3, complete: false
    }]
  };
  const host = Network.create({
    role: "host", sessionId: "objective-sync", localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: {
      subscribe(callback) { hostHandler = callback; return () => {}; },
      send() {},
      broadcast(message) { broadcast = message; if (clientHandler) clientHandler(message); }
    },
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [], objectives })
  });
  const client = Network.create({
    role: "client", sessionId: "objective-sync", localPlayerId: "guest",
    hostPlayerId: "host", playerIds: ["host", "guest"],
    transport: {
      subscribe(callback) { clientHandler = callback; return () => {}; },
      send() {}
    },
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] }),
    onObjectiveState: state => { received = state; }
  });
  host.update(0.05);
  assert.equal(broadcast.type, "world-state");
  assert.deepEqual(received.objectives[0].id, "destroy-relay");
  assert.equal(received.objectives[0].progress, 1);
  const malformed = {
    ...broadcast, sequence: broadcast.sequence + 1,
    payload: { ...broadcast.payload, objectives: { complete: true, objectives: [{ id: "bad", type: "destroy", description: "x", target: 1, progress: 0, complete: true }] } }
  };
  assert.equal(clientHandler(malformed), false);
  assert.equal(received.objectives[0].progress, 1);
  host.dispose();
  client.dispose();
});

test("host encounter snapshots replicate and malformed encounter state is rejected", async () => {
  const Network = await load();
  let clientHandler;
  let received;
  let outgoing;
  const encounter = {
    state: "active", wave: 2, totalWaves: 5, alive: 3, remainingSpawns: 1,
    spawned: 8, defeated: 4, enemyCountMultiplier: 1.64, reinforcementWaves: 2
  };
  const host = Network.create({
    role: "host", sessionId: "encounter-sync", localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: {
      subscribe() { return () => {}; }, send() {},
      broadcast(message) { outgoing = message; if (clientHandler) clientHandler(message); }
    },
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [], encounter })
  });
  const client = Network.create({
    role: "client", sessionId: "encounter-sync", localPlayerId: "guest",
    hostPlayerId: "host", playerIds: ["host", "guest"],
    transport: { subscribe(handler) { clientHandler = handler; return () => {}; }, send() {} },
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] }),
    onEncounterState: state => { received = state; }
  });
  host.update(0.05);
  assert.equal(received.state, "active");
  assert.equal(received.wave, 2);
  assert.equal(received.alive, 3);
  const invalid = {
    ...outgoing, sequence: outgoing.sequence + 1,
    payload: { ...outgoing.payload, encounter: { ...encounter, alive: -1 } }
  };
  assert.equal(clientHandler(invalid), false);
  assert.equal(received.alive, 3);
  host.dispose();
  client.dispose();
});

test("host relays player states and enemy snapshots to clients with interpolation", async () => {
  const Network = await load();
  const bus = createBus();
  const hostTransport = bus.endpoint();
  const clientTransport = bus.endpoint();
  const remotePlayers = [];
  const remoteEnemies = [];
  const host = Network.create({
    role: "host",
    sessionId: "mission-01",
    localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: hostTransport,
    tickInterval: 0.05,
    getLocalSnapshot: () => ({
      player: player("host", 0),
      enemies: [{
        actorId: "raider-1",
        position: { x: 9, y: 1, z: 0 },
        hp: 40,
        maxHp: 100,
        facing: -1,
        destroyed: false,
        boss: {
          type: "metal_worm", phase: "surface-attack", phaseIndex: 3, attackIndex: 2,
          lastAttack: {
            attackIndex: 2, targetId: "campaign-player", damage: 8,
            phaseType: "surface-attack", attackType: "surface-strike"
          }
        }
      }]
    }),
    onRemotePlayerState: state => remotePlayers.push(state)
  });
  const client = Network.create({
    role: "client",
    sessionId: "mission-01",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: clientTransport,
    tickInterval: 0.05,
    interpolationRate: 20,
    getLocalSnapshot: () => ({ player: player("guest", 4), enemies: [] }),
    onRemotePlayerState: state => remotePlayers.push(state),
    onEnemyState: state => remoteEnemies.push(state)
  });

  client.update(0.05);
  host.update(0.05);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, ["guest"]);
  host.update(0.05);
  client.update(0.05);

  assert.ok(remotePlayers.some(state => state.playerId === "guest"));
  assert.ok(remotePlayers.some(state => state.playerId === "host"));
  assert.ok(remotePlayers.some(state => state.playerId === "host" && state.loadout && state.loadout.bodyType === "light"));
  assert.ok(remoteEnemies.some(state => state.actorId === "raider-1" && state.hp === 40));
  assert.ok(remoteEnemies.some(state => state.actorId === "raider-1" &&
    state.boss && state.boss.phase === "surface-attack" &&
    state.boss.lastAttack && state.boss.lastAttack.attackIndex === 2));
  assert.equal(client.getSnapshot().role, "client");
  host.dispose();
  client.dispose();
});

test("network sync rejects foreign sessions, unknown players, malformed and stale packets", async () => {
  const Network = await load();
  let handler;
  const transport = {
    subscribe(callback) { handler = callback; return () => { handler = null; }; },
    send() {}
  };
  const sync = Network.create({
    role: "client",
    sessionId: "mission-02",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport,
    getLocalSnapshot: () => ({ player: player("guest", 0), enemies: [] })
  });
  const envelope = (overrides = {}) => ({
    protocol: Network.protocol,
    version: Network.version,
    type: "world-state",
    sessionId: "mission-02",
    senderId: "host",
    sequence: 1,
    payload: { players: [player("host", 2)], enemies: [] },
    ...overrides
  });
  assert.equal(handler(envelope({ sessionId: "other" })), false);
  assert.equal(handler(envelope({ senderId: "intruder" })), false);
  assert.equal(handler(envelope({ payload: { players: [{}], enemies: [] } })), false);
  assert.equal(handler(envelope()), true);
  assert.equal(handler(envelope()), false);
  sync.dispose();
  assert.equal(handler, null);
});

test("clients send bounded enemy damage intents to the host authority", async () => {
  const Network = await load();
  const received = [];
  let hostHandler;
  let outgoing;
  const host = Network.create({
    role: "host",
    sessionId: "combat-mission",
    localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: { subscribe(handler) { hostHandler = handler; return () => { hostHandler = null; }; }, send() {}, broadcast() {} },
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [] }),
    authorizeCombatIntent: intent => intent.damage <= 25,
    onCombatIntent: intent => received.push(intent)
  });
  const client = Network.create({
    role: "client",
    sessionId: "combat-mission",
    localPlayerId: "guest",
    playerIds: ["host", "guest"],
    transport: { subscribe() { return () => {}; }, send(message) { outgoing = message; } },
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] })
  });
  assert.equal(client.sendCombatIntent({
    targetType: "enemy-part",
    actorId: "raider-1",
    partId: "left-arm",
    damage: 12,
    hitPosition: { x: 3, y: 2, z: 0 }
  }), true);
  assert.equal(hostHandler(outgoing), true);
  assert.equal(received.length, 1);
  assert.equal(received[0].playerId, "guest");
  assert.equal(received[0].targetType, "enemy-part");
  assert.equal(received[0].partId, "left-arm");
  assert.equal(received[0].damage, 12);
  assert.equal(client.sendCombatIntent({ targetType: "enemy", actorId: "raider-1", damage: 30 }), true);
  assert.equal(hostHandler(outgoing), false);
  assert.equal(received.length, 1);
  assert.equal(client.sendCombatIntent({ targetType: "enemy", actorId: "raider-1", damage: 10001 }), false);
  host.dispose();
  client.dispose();
});


test("network sync enforces host transport, roster, role and player identity", async () => {
  const Network = await load();
  const transport = { subscribe() { return () => {}; }, send() {} };
  const base = {
    sessionId: "mission-03",
    localPlayerId: "guest",
    playerIds: ["host", "guest"],
    transport,
    getLocalSnapshot: () => ({ player: player("guest", 0), enemies: [] })
  };
  assert.throws(() => Network.create({ ...base, role: "spectator" }), /role/);
  assert.throws(() => Network.create({ ...base, role: "host" }), /broadcast/);
  assert.throws(() => Network.create({ ...base, role: "client", playerIds: ["host", "host"] }), /unique/);
  assert.throws(() => Network.create({ ...base, role: "client", localPlayerId: "outsider" }), /roster/);
});

test("client receives idempotent dynamic enemy spawn metadata and despawns missing actors", async () => {
  const Network = await load();
  let handler;
  const spawned = [];
  const despawned = [];
  const states = [];
  const sync = Network.create({
    role: "client",
    sessionId: "dynamic-enemies",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: {
      subscribe(callback) { handler = callback; return () => { handler = null; }; },
      send() {}
    },
    getLocalSnapshot: () => ({ player: player("guest", 0), enemies: [] }),
    onEnemySpawn: state => spawned.push(state),
    onEnemyDespawn: actorId => despawned.push(actorId),
    onEnemyState: state => states.push(state)
  });
  const message = (sequence, enemies) => ({
    protocol: Network.protocol,
    version: Network.version,
    type: "world-state",
    sessionId: "dynamic-enemies",
    senderId: "host",
    sequence,
    payload: { players: [player("host", 0)], enemies }
  });
  const enemy = {
    actorId: "stage-1:encounter:3",
    enemyDefinitionId: "raider",
    spawnPosition: { x: 8, y: 1, z: 0 },
    position: { x: 9, y: 1, z: 0 },
    hp: 70,
    maxHp: 100,
    facing: -1,
    destroyed: false,
    parts: {}
  };
  assert.equal(handler(message(1, [enemy])), true);
  assert.equal(handler(message(2, [enemy])), true);
  assert.equal(spawned.length, 1, "repeated snapshots do not respawn an existing actor");
  assert.equal(spawned[0].enemyDefinitionId, "raider");
  assert.equal(spawned[0].spawnPosition.x, 8);
  assert.equal(spawned[0].spawnPosition.y, 1);
  assert.equal(spawned[0].spawnPosition.z, 0);
  sync.update(0.05);
  assert.ok(states.some(state => state.actorId === enemy.actorId));
  assert.equal(handler(message(3, [])), true);
  assert.deepEqual(despawned, [enemy.actorId]);
  assert.deepEqual(sync.getSnapshot().remoteEnemyIds, []);
  sync.dispose();
});


test("host accepts only the first cooperative pickup claimant and rejects competing players", async () => {
  const Network = await load();
  const bus = createBus();
  const granted = [];
  const host = Network.create({
    role: "host",
    sessionId: "pickup-race",
    localPlayerId: "host",
    playerIds: ["host", "guest-a", "guest-b"],
    transport: bus.endpoint(),
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [] }),
    authorizePickupClaim: claim => claim.stageId === "stage-1" && claim.rewardId === "part-alpha",
    onPickupClaim: claim => granted.push(claim)
  });
  function makeClient(id) {
    return Network.create({
      role: "client",
      sessionId: "pickup-race",
      localPlayerId: id,
      hostPlayerId: "host",
      playerIds: ["host", "guest-a", "guest-b"],
      transport: bus.endpoint(),
      getLocalSnapshot: () => ({ player: player(id, 1), enemies: [] })
    });
  }
  const first = makeClient("guest-a");
  const second = makeClient("guest-b");
  const accepted = await first.sendPickupClaim({
    stageId: "stage-1", pickupId: "single-piece", rewardId: "part-alpha"
  });
  const rejected = await second.sendPickupClaim({
    stageId: "stage-1", pickupId: "single-piece", rewardId: "part-alpha"
  });
  assert.equal(accepted.playerId, "guest-a");
  assert.equal(rejected, false);
  assert.equal(granted.length, 1);
  assert.equal(granted[0].playerId, "guest-a");
  assert.equal(granted[0].pickupId, "single-piece");
  first.dispose();
  second.dispose();
  host.dispose();
});

test("client pickup claim remains pending until host result and resolves false on disconnect", async () => {
  const Network = await load();
  let sent;
  const client = Network.create({
    role: "client",
    sessionId: "pickup-pending",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: { subscribe() { return () => {}; }, send(message) { sent = message; } },
    getLocalSnapshot: () => ({ player: player("guest", 0), enemies: [] })
  });
  const pending = client.sendPickupClaim({
    stageId: "stage-1", pickupId: "piece", rewardId: "part"
  });
  let settled = false;
  pending.then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(sent.type, "pickup-claim");
  client.dispose();
  assert.equal(await pending, false);
});


test("host pickup broadcasts are applied by clients even when they did not request the pickup", async () => {
  const Network = await load();
  const bus = createBus();
  const replicated = [];
  const host = Network.create({
    role: "host",
    sessionId: "host-pickup",
    localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: bus.endpoint(),
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [] }),
    authorizePickupClaim: () => true
  });
  const client = Network.create({
    role: "client",
    sessionId: "host-pickup",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: bus.endpoint(),
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] }),
    onPickupClaim: claim => replicated.push(claim)
  });
  assert.equal(host.claimPickup({
    stageId: "stage-1", pickupId: "single-piece", playerId: "host", rewardId: "part-alpha"
  }), true);
  assert.equal(replicated.length, 1);
  assert.equal(replicated[0].playerId, "host");
  assert.equal(replicated[0].pickupId, "single-piece");
  host.dispose();
  client.dispose();
});


test("host departure removes remote player state and clients despawn the remote avatar", async () => {
  const Network = await load();
  const bus = createBus();
  const despawned = [];
  const host = Network.create({
    role: "host",
    sessionId: "player-departure",
    localPlayerId: "host",
    playerIds: ["host", "guest-a", "guest-b"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [] })
  });
  const guestA = Network.create({
    role: "client",
    sessionId: "player-departure",
    localPlayerId: "guest-a",
    hostPlayerId: "host",
    playerIds: ["host", "guest-a", "guest-b"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player("guest-a", 1), enemies: [] })
  });
  const guestB = Network.create({
    role: "client",
    sessionId: "player-departure",
    localPlayerId: "guest-b",
    hostPlayerId: "host",
    playerIds: ["host", "guest-a", "guest-b"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player("guest-b", 2), enemies: [] }),
    onRemotePlayerDespawn: id => despawned.push(id)
  });

  guestA.update(0.05);
  guestB.update(0.05);
  assert.deepEqual(Array.from(host.getSnapshot().remotePlayerIds).sort(), ["guest-a", "guest-b"]);
  host.update(0.05);
  assert.ok(guestB.getSnapshot().remotePlayerIds.includes("guest-a"));

  assert.equal(host.removePlayer("guest-a"), true);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, ["guest-b"]);
  host.update(0.05);
  assert.deepEqual(guestB.getSnapshot().remotePlayerIds, ["host"]);
  assert.deepEqual(despawned, ["guest-a"]);
  guestA.update(0.05);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, ["guest-b"], "a departed client cannot rejoin by sending another state packet");
  assert.equal(host.removePlayer("guest-a"), false);
  assert.equal(host.removePlayer("host"), false);

  host.dispose();
  guestA.dispose();
  guestB.dispose();
});


test("host heartbeat timeout removes a silent player and rejects its stale packets", async () => {
  const Network = await load();
  const bus = createBus();
  const despawned = [];
  const timedOut = [];
  const host = Network.create({
    role: "host",
    sessionId: "heartbeat-timeout",
    localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    playerTimeout: 0.2,
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [] }),
    onRemotePlayerDespawn: id => despawned.push(id),
    onPlayerTimeout: id => timedOut.push(id)
  });
  const guest = Network.create({
    role: "client",
    sessionId: "heartbeat-timeout",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] })
  });

  guest.update(0.05);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, ["guest"]);
  host.update(0.1);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, ["guest"]);
  host.update(0.11);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, []);
  assert.deepEqual(despawned, ["guest"]);
  assert.deepEqual(timedOut, ["guest"]);

  guest.update(0.05);
  assert.deepEqual(host.getSnapshot().remotePlayerIds, [], "a timed-out player cannot silently rejoin");
  assert.equal(host.removePlayer("guest"), false);
  host.dispose();
  guest.dispose();
});


test("host defense snapshots replicate wave progress and ship damage, rejecting malformed state", async () => {
  const Network = await load();
  let clientHandler;
  let received;
  let outgoing;
  const defense = {
    waveDefense: {
      state: "active", wave: 1, totalWaves: 3, alive: 2, remainingSpawns: 3,
      defeated: 1, baseHealth: 75, maxBaseHealth: 100, intermissionRemaining: 0
    },
    shipDamage: {
      id: "damaged", ratio: 0.75, health: 75, maxHealth: 100,
      effects: ["impact-marks", "darkened-hull"]
    },
    outcome: null
  };
  const host = Network.create({
    role: "host", sessionId: "defense-sync", localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: {
      subscribe() { return () => {}; }, send() {},
      broadcast(message) { outgoing = message; if (clientHandler) clientHandler(message); }
    },
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [], defense })
  });
  const client = Network.create({
    role: "client", sessionId: "defense-sync", localPlayerId: "guest",
    hostPlayerId: "host", playerIds: ["host", "guest"],
    transport: { subscribe(handler) { clientHandler = handler; return () => {}; }, send() {} },
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] }),
    onDefenseState: state => { received = state; }
  });
  host.update(0.05);
  assert.equal(outgoing.type, "world-state");
  assert.equal(received.waveDefense.wave, 1);
  assert.equal(received.waveDefense.baseHealth, 75);
  assert.equal(received.shipDamage.id, "damaged");
  const invalid = {
    ...outgoing, sequence: outgoing.sequence + 1,
    payload: { ...outgoing.payload, defense: {
      ...defense, shipDamage: { ...defense.shipDamage, health: 20 }
    } }
  };
  assert.equal(clientHandler(invalid), false);
  assert.equal(received.shipDamage.health, 75);
  host.dispose();
  client.dispose();
});


test("defense network snapshots preserve sector integrity and reject inconsistent sectors", async () => {
  const Network = await load();
  let handler;
  let received;
  const defense = {
    waveDefense: {
      state: "active", wave: 1, totalWaves: 2, alive: 1, remainingSpawns: 0,
      defeated: 0, baseHealth: 100, maxBaseHealth: 100, intermissionRemaining: 0
    },
    shipDamage: {
      id: "intact", ratio: 1, health: 100, maxHealth: 100, effects: [],
      sectors: [{ id: "bridge", health: 30, maxHealth: 80, ratio: 0.375, stage: "critical",
        effects: ["impact-marks", "darkened-hull", "smoke"] }]
    },
    outcome: null
  };
  const host = Network.create({
    role: "host", sessionId: "sector-sync", localPlayerId: "host", playerIds: ["host", "guest"],
    transport: { subscribe() { return () => {}; }, send() {}, broadcast(message) { handler(message); } },
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [], defense })
  });
  const client = Network.create({
    role: "client", sessionId: "sector-sync", localPlayerId: "guest", hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: { subscribe(fn) { handler = fn; return () => {}; }, send() {} },
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] }),
    onDefenseState: value => { received = value; }
  });
  host.update(0.05);
  assert.equal(received.shipDamage.sectors[0].id, "bridge");
  assert.equal(received.shipDamage.sectors[0].health, 30);
  const bad = {
    type: "world-state", sessionId: "sector-sync", senderId: "host", sequence: 2,
    payload: { player: player("host", 0), enemies: [], defense: {
      ...defense, shipDamage: { ...defense.shipDamage,
        sectors: [{ ...defense.shipDamage.sectors[0], ratio: 0.9 }] }
    } }
  };
  assert.equal(handler(bad), false);
  assert.equal(received.shipDamage.sectors[0].health, 30);
  host.dispose(); client.dispose();
});


test("simultaneous pickup claims award exactly once and retries are idempotent", async () => {
  const Network = await load();
  const bus = createBus();
  const granted = [];
  const host = Network.create({
    role: "host",
    sessionId: "pickup-concurrency",
    localPlayerId: "host",
    playerIds: ["host", "guest-a", "guest-b"],
    transport: bus.endpoint(),
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [] }),
    authorizePickupClaim: claim => claim.stageId === "stage-1" &&
      claim.pickupId === "only-piece" && claim.rewardId === "part-alpha",
    onPickupClaim: claim => granted.push(claim)
  });
  function makeClient(id) {
    return Network.create({
      role: "client",
      sessionId: "pickup-concurrency",
      localPlayerId: id,
      hostPlayerId: "host",
      playerIds: ["host", "guest-a", "guest-b"],
      transport: bus.endpoint(),
      getLocalSnapshot: () => ({ player: player(id, 1), enemies: [] })
    });
  }
  const first = makeClient("guest-a");
  const second = makeClient("guest-b");
  const results = await Promise.all([
    first.sendPickupClaim({ stageId: "stage-1", pickupId: "only-piece", rewardId: "part-alpha" }),
    second.sendPickupClaim({ stageId: "stage-1", pickupId: "only-piece", rewardId: "part-alpha" })
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(granted.length, 1);
  const winner = results[0] ? first : second;
  const retry = await winner.sendPickupClaim({
    stageId: "stage-1", pickupId: "only-piece", rewardId: "part-alpha"
  });
  assert.equal(retry.playerId, granted[0].playerId);
  assert.equal(granted.length, 1, "an idempotent retry must not grant the reward twice");
  first.dispose();
  second.dispose();
  host.dispose();
});


test("network sync rejects malformed boss phase and attack metadata", async () => {
  const Network = await load();
  let handler;
  const sync = Network.create({
    role: "client", sessionId: "boss-sync", localPlayerId: "guest",
    hostPlayerId: "host", playerIds: ["host", "guest"],
    transport: {
      subscribe(callback) { handler = callback; return () => { handler = null; }; },
      send() {}
    },
    getLocalSnapshot: () => ({ player: player("guest", 0), enemies: [] })
  });
  const envelope = boss => ({
    protocol: Network.protocol, version: Network.version, type: "world-state",
    sessionId: "boss-sync", senderId: "host", sequence: 1,
    payload: {
      players: [player("host", 0)],
      enemies: [{
        actorId: "worm-1", position: { x: 1, y: 1, z: 0 },
        hp: 100, maxHp: 100, boss
      }]
    }
  });
  assert.equal(handler(envelope({
    type: "metal_worm", phase: "unknown", phaseIndex: 0, attackIndex: 0
  })), false);
  assert.equal(handler(envelope({
    type: "metal_worm", phase: "subterranean", phaseIndex: -1, attackIndex: 0
  })), false);
  sync.dispose();
});


test("client boss damage intent is applied by host and replicated back as authoritative boss health", async () => {
  const Network = await load();
  const bus = createBus();
  const enemy = {
    actorId: "stage-7:boss:worm-2",
    position: { x: 12, y: 1, z: 0 },
    hp: 300,
    maxHp: 300,
    facing: 1,
    destroyed: false,
    boss: { type: "metal_worm", phase: "surface-attack", phaseIndex: 2, attackIndex: 1 }
  };
  const clientStates = [];
  const host = Network.create({
    role: "host",
    sessionId: "boss-combat-replication",
    localPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({
      player: player("host", 0),
      enemies: [enemy]
    }),
    authorizeCombatIntent: intent => intent.actorId === enemy.actorId &&
      intent.targetType === "enemy" && intent.damage <= 100,
    onCombatIntent: intent => {
      enemy.hp = Math.max(0, enemy.hp - intent.damage);
      enemy.destroyed = enemy.hp === 0;
    }
  });
  const client = Network.create({
    role: "client",
    sessionId: "boss-combat-replication",
    localPlayerId: "guest",
    hostPlayerId: "host",
    playerIds: ["host", "guest"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player("guest", 1), enemies: [] }),
    onEnemyState: state => clientStates.push(state)
  });

  assert.equal(client.sendCombatIntent({
    targetType: "enemy",
    actorId: enemy.actorId,
    damage: 75,
    hitPosition: { x: 12, y: 1, z: 0 }
  }), true);
  assert.equal(enemy.hp, 225, "host applies the accepted hit to its authoritative boss state");
  host.update(0.05);
  client.update(0.05);
  assert.ok(clientStates.some(state => state.actorId === enemy.actorId &&
    state.hp === 225 && state.maxHp === 300),
  "client receives the host's updated boss health for its health bar");
  assert.equal(enemy.hp, 225, "replication does not apply the same hit a second time");
  host.dispose();
  client.dispose();
});


test("defeated metallic worm boss state reaches every cooperative client exactly as authoritative state", async () => {
  const Network = await load();
  const bus = createBus();
  const enemy = {
    actorId: "stage-7:boss:worm-3",
    position: { x: 18, y: 1, z: 0 },
    hp: 150,
    maxHp: 150,
    facing: 1,
    destroyed: false,
    boss: { type: "metal_worm", phase: "surface-attack", phaseIndex: 3, attackIndex: 2 }
  };
  const received = { guestA: [], guestB: [] };
  const host = Network.create({
    role: "host",
    sessionId: "worm-defeat-replication",
    localPlayerId: "host",
    playerIds: ["host", "guestA", "guestB"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player("host", 0), enemies: [enemy] }),
    authorizeCombatIntent: intent => intent.actorId === enemy.actorId && intent.damage <= 100,
    onCombatIntent: intent => {
      enemy.hp = Math.max(0, enemy.hp - intent.damage);
      enemy.destroyed = enemy.hp === 0;
    }
  });
  const clients = ["guestA", "guestB"].map(id => Network.create({
    role: "client",
    sessionId: "worm-defeat-replication",
    localPlayerId: id,
    hostPlayerId: "host",
    playerIds: ["host", "guestA", "guestB"],
    transport: bus.endpoint(),
    tickInterval: 0.05,
    getLocalSnapshot: () => ({ player: player(id, id === "guestA" ? 1 : 2), enemies: [] }),
    onEnemyState: state => received[id].push(state)
  }));

  assert.equal(clients[0].sendCombatIntent({
    targetType: "enemy", actorId: enemy.actorId, damage: 75
  }), true);
  assert.equal(enemy.hp, 75);
  assert.equal(clients[1].sendCombatIntent({
    targetType: "enemy", actorId: enemy.actorId, damage: 75
  }), true);
  assert.equal(enemy.hp, 0);
  assert.equal(enemy.destroyed, true);

  host.update(0.05);
  clients.forEach(client => client.update(0.05));
  for (const id of ["guestA", "guestB"]) {
    assert.ok(received[id].some(state => state.actorId === enemy.actorId &&
      state.hp === 0 && state.maxHp === 150 && state.destroyed === true),
    id + " receives the defeated boss state from the host");
  }
  assert.equal(enemy.hp, 0, "client replication never reapplies combat damage");
  host.dispose();
  clients.forEach(client => client.dispose());
});
