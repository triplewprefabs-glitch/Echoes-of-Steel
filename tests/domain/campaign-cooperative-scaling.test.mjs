import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../../src/campaign/cooperative-scaling.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(source, context);
const Coop = context.window.MWCampaignCoop;

test('solo campaign keeps baseline pacing and exactly one pickup', () => {
  const coop = Coop.create();
  const scaling = coop.getScaling({ baseEnemyCount: 10 });
  assert.equal(scaling.playerCount, 1);
  assert.equal(scaling.plannedEnemyCount, 10);
  assert.equal(scaling.phaseLengthMultiplier, 1);
  assert.equal(scaling.pickupCount, 1);
});

test('cooperative scaling grows enemy pressure and mission length up to eight players', () => {
  const coop = Coop.create({ playerIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] });
  const scaling = coop.getScaling({ baseEnemyCount: 10 });
  assert.equal(scaling.playerCount, 8);
  assert.equal(scaling.plannedEnemyCount, 33);
  assert.equal(scaling.reinforcementWaves, 7);
  assert.ok(scaling.encounterMultiplier > 1);
  assert.ok(scaling.phaseLengthMultiplier > 1);
  assert.equal(scaling.pickupCount, 1);
});

test('player roster rejects empty, duplicate and over-capacity groups', () => {
  const coop = Coop.create();
  assert.throws(() => coop.setPlayers([]), /1 to 8/);
  assert.throws(() => coop.setPlayers(['p1', 'p1']), /unique/);
  assert.throws(() => coop.setPlayers(Array.from({ length: 9 }, (_, i) => 'p' + i)), /1 to 8/);
});

test('one pickup can be claimed only once by the whole team', () => {
  const coop = Coop.create({ playerIds: ['host', 'guest'] });
  const first = coop.claimPickup('stage-01', 'hidden-part', 'host', 'rare-part');
  const second = coop.claimPickup('stage-01', 'hidden-part', 'guest', 'rare-part');
  assert.equal(first.claimed, true);
  assert.equal(second.claimed, false);
  assert.equal(second.alreadyClaimed, true);
  assert.equal(second.firstPlayerId, 'host');
  assert.equal(coop.getPickupClaim('stage-01', 'hidden-part').rewardId, 'rare-part');
});

test('pickup claim is isolated by stage and rejects non-members', () => {
  const coop = Coop.create({ playerIds: ['host', 'guest'] });
  coop.claimPickup('stage-01', 'hidden-part', 'host', 'part-a');
  assert.equal(coop.claimPickup('stage-02', 'hidden-part', 'guest', 'part-b').claimed, true);
  assert.throws(() => coop.claimPickup('stage-03', 'hidden-part', 'outsider', 'part-c'), /active campaign player/);
});

test('pickup identifiers containing delimiters cannot collide across stages', () => {
  const coop = Coop.create({ playerIds: ['host'] });
  const first = coop.claimPickup('zone:alpha', 'hidden', 'host', 'part-a');
  const second = coop.claimPickup('zone', 'alpha:hidden', 'host', 'part-b');
  assert.equal(first.claimed, true);
  assert.equal(second.claimed, true);
  assert.equal(coop.getPickupClaim('zone:alpha', 'hidden').rewardId, 'part-a');
  assert.equal(coop.getPickupClaim('zone', 'alpha:hidden').rewardId, 'part-b');
});

test('stage reset clears only that stage pickup claim', () => {
  const coop = Coop.create({ playerIds: ['host'] });
  coop.claimPickup('stage-01', 'pickup', 'host', 'part-a');
  coop.claimPickup('stage-02', 'pickup', 'host', 'part-b');
  coop.resetStage('stage-01');
  assert.equal(coop.getPickupClaim('stage-01', 'pickup'), null);
  assert.equal(coop.getPickupClaim('stage-02', 'pickup').rewardId, 'part-b');
});

test('cooperative scaling expands defense waves while solo remains unchanged', async () => {
  const waveSource = await readFile(new URL('../../src/campaign/wave-defense.js', import.meta.url), 'utf8');
  const waveContext = { window: {} };
  vm.runInNewContext(waveSource, waveContext);
  const created = [];
  const defense = waveContext.window.MWCampaignWaveDefense.create({
    baseHealth: 100,
    waves: [{ count: 4, enemyType: 'sphere-drone', spawnInterval: 0 }],
    scaling: { enemyCountMultiplier: 2, reinforcementWaves: 2 },
    spawnEnemy: (type, meta) => { const id = 'enemy-' + (created.length + 1); created.push({ id, type, meta }); return id; }
  });
  assert.deepEqual(Object.assign({}, defense.getScaling()), {
    enemyCountMultiplier: 2, reinforcementWaves: 2, totalWaves: 3, baseWaves: 1
  });
  defense.start();
  for (let wave = 0; wave < 3; wave++) {
    defense.update(0.01);
    const spawnedThisWave = created.slice(wave === 0 ? 0 : created.length - 4);
    assert.equal(defense.getSnapshot().remainingSpawns, 0);
    for (const enemy of spawnedThisWave) defense.reportEnemyDefeated(enemy.id);
    if (wave < 2) { defense.update(1); defense.update(1); }
  }
  assert.equal(created.length, 16);
  assert.equal(defense.getSnapshot().state, 'victory');
});

test('authoritative pickup claims replicate idempotently and reject conflicting claimants', () => {
  const coop = Coop.create({ playerIds: ['host', 'guest'] });
  const hostClaim = { stageId: 'stage-01', pickupId: 'unique-part', playerId: 'guest', rewardId: 'rare-part' };
  const first = coop.applyPickupClaim(hostClaim);
  const repeated = coop.applyPickupClaim(hostClaim);
  const conflict = coop.applyPickupClaim({ ...hostClaim, playerId: 'host', rewardId: 'other-part' });
  assert.equal(first.claimed, true);
  assert.equal(first.alreadyClaimed, false);
  assert.equal(repeated.claimed, true);
  assert.equal(repeated.alreadyClaimed, true);
  assert.equal(conflict.claimed, false);
  assert.equal(coop.getPickupClaim('stage-01', 'unique-part').playerId, 'guest');
  assert.throws(() => coop.applyPickupClaim({ ...hostClaim, playerId: 'outsider' }), /active campaign player/);
});
