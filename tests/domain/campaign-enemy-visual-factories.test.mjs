import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("campaign visuals register the existing procedural mech archetypes", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  for (const visualId of [
    "mw.mech.biped",
    "mw.mech.spider",
    "mw.mech.flyer",
    "mw.mech.tank"
  ]) {
    assert.ok(source.includes("visualId: '" + visualId + "'"), "missing visual factory " + visualId);
  }
  assert.match(source, /function createCampaignMechVisual\([\s\S]*?createMechClassGroup3D\(/);
  assert.match(source, /registerBuiltInCampaignMechVisuals\(\);/);
});

test("campaign visuals register both human enemy variants with real damageable part refs", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /registerCampaignEnemyVisual\('mw\.human\.soldier'/);
  assert.match(source, /registerCampaignEnemyVisual\('mw\.human\.bazooka'/);
  for (const partId of ["torso", "head", "weapon", "legL", "legR", "armL", "armR"]) {
    assert.ok(source.includes("parts." + partId + " = box("), "missing human visual part " + partId);
  }
  assert.match(source, /campaignParts\[partId\] = resolveCampaignMechPart\(/);
});

test("campaign visual disposal does not dispose shared Babylon materials", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /root\.dispose\(false, false\)/);
});

test("campaign visuals register the sphere drone and aerial mine with damageable parts", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /registerCampaignEnemyVisual\('mw\.drone\.sphere'/);
  assert.match(source, /registerCampaignEnemyVisual\('mw\.mine\.air'/);
  assert.match(source, /deviceType === 'sphere_drone'/);
  assert.match(source, /deviceType === 'air_mine'/);
  for (const partId of ["core", "sensor", "thrusterL", "thrusterR", "trigger", "spikeTop", "spikeBottom", "spikeLeft", "spikeRight"]) {
    assert.ok(source.includes("parts." + partId + " = attach("), "missing device visual part " + partId);
  }
});

test("campaign visuals register land mines and ceiling rail turrets", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /registerCampaignEnemyVisual\('mw\.mine\.land'/);
  assert.match(source, /registerCampaignEnemyVisual\('mw\.turret\.ceiling-rail'/);
  assert.match(source, /deviceType === 'land_mine'/);
  assert.match(source, /deviceType === 'ceiling_rail_turret'/);
  for (const partId of ["base", "plate", "trigger", "rail", "carriage", "turret", "barrel"]) {
    assert.ok(source.includes("parts." + partId + " = attach("), "missing defensive device part " + partId);
  }
});

test("campaign visual includes an original two-legged assault walker", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /registerCampaignEnemyVisual\('mw\.walker\.assault'/);
  assert.match(source, /deviceType === 'walker'/);
  for (const partId of ["hip", "torso", "head", "legL", "legR", "footL", "footR", "cannon"]) {
    assert.ok(source.includes("parts." + partId + " = attach("), "missing walker visual part " + partId);
  }
});
 
test("campaign boss factories include all five requested encounter visuals", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  for (const visualId of [
    "mw.boss.enemy-ship", "mw.boss.ground-cannon", "mw.boss.flyer-mech",
    "mw.boss.metal-worm", "mw.boss.superweapon"
  ]) assert.ok(source.includes("registerCampaignEnemyVisual('" + visualId + "'"));
  for (const deviceType of [
    "boss_enemy_ship", "boss_ground_cannon", "boss_metal_worm", "boss_superweapon"
  ]) assert.ok(source.includes("deviceType === '" + deviceType + "'"));
  assert.match(source, /bossScale \? 3\.0/);
  for (const partId of ["hull", "bridge", "foundation", "bunker", "barrel", "head", "segments", "chestPlate", "mace", "legs"]) {
    assert.ok(source.includes("parts." + partId + " ="), "missing boss component " + partId);
  }
});

test("campaign gameplay adapter displays and updates the top-screen boss health bar", async () => {
  const source = await readFile(new URL("../../src/campaign/gameplay-adapter.js", import.meta.url), "utf8");
  assert.match(source, /data-mw-campaign-boss-hud/);
  assert.match(source, /position = 'fixed'/);
  assert.match(source, /top = '14px'/);
  assert.match(source, /function updateBossHealthBar/);
  assert.match(source, /updateBossHealthBar\(enemy, health, maxHp\)/);
  assert.match(source, /initializeBossHealthBar\(\)/);
  assert.match(source, /disposeBossHealthBar\(\)/);
  assert.match(source, /row\.panel\.style\.display = health > 0 \? 'block' : 'none'/,
    "each defeated boss must hide only its own health bar");
  assert.match(source, /Object\.keys\(hud\.bars\)\.some/,
    "the shared boss HUD must remain visible while another boss is alive");
  assert.match(source, /actorFactory\.getActors\(\)\.forEach/,
    "the HUD must initialize a separate row for every boss already in the scene");
  const session = await readFile(new URL("../../src/campaign/session.js", import.meta.url), "utf8");
  assert.match(session, /gameplay\.refreshBossHealthBar\(actorId\)/,
    "bosses spawned after an objective trigger must initialize their HUD");
});

test("flying mech boss is a dedicated non-stealable boss actor, not a player mech", async () => {
  const visuals = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const gameplay = await readFile(new URL("../../src/campaign/gameplay-adapter.js", import.meta.url), "utf8");
  const session = await readFile(new URL("../../src/campaign/session.js", import.meta.url), "utf8");
  assert.match(visuals, /registerCampaignEnemyVisual\('mw\.boss\.flyer-mech',[\s\S]*?createCampaignFlyerMechBossVisual\(/);
  assert.match(visuals, /function createCampaignFlyerMechBossVisual\([\s\S]*?campaignBossType: 'flyer_mech'[\s\S]*?campaignPlayerMech: false[\s\S]*?campaignStealable: false/);
  assert.match(gameplay, /options\.canDamageEnemy\(record, enemy, null\)/);
  assert.match(gameplay, /options\.canDamageEnemy\(record, enemy, partId\)/);
  assert.match(gameplay, /reason: 'boss-fight-not-active'/);
  assert.match(session, /var isCampaignBoss = visualConfig\.archetype === 'boss'/);
  assert.match(session, /if \(!bossEncounterStarted\) return false/);
  assert.match(session, /return bossMetadata\.campaignBossVulnerable !== false/);
});


test("flying boss attack phase events are published to its visual actor metadata", async () => {
  const factory = await readFile(new URL("../../src/campaign/actor-factory.js", import.meta.url), "utf8");
  const gameplay = await readFile(new URL("../../src/campaign/gameplay-adapter.js", import.meta.url), "utf8");
  const session = await readFile(new URL("../../src/campaign/session.js", import.meta.url), "utf8");
  const visuals = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(factory, /bossVisualConfig\.bossType === 'flyer_mech'[\s\S]*?campaignBehaviorConfig\.tactic = 'boss-aerial-sweep'/);
  assert.match(gameplay, /campaignBossType === 'flyer_mech'[\s\S]*?onAttackPhase = function \(event\)/);
  assert.match(gameplay, /campaignBossPhase: phaseEvent\.phaseType/);
  assert.match(gameplay, /campaignBossPhaseIndex: phaseEvent\.phase/);
  assert.match(gameplay, /suppliedBossPhaseCallback\(phaseEvent\)/);
  assert.match(gameplay, /var bossVisualCallbacks = enemyRecord\.instance\.campaignBossVisualCallbacks \|\|[\s\S]*?enemyRecord\.instance\.campaignBehaviorCallbacks \|\| \{\}/);
  assert.match(gameplay, /bossVisualCallbacks\.onPhase\(phaseEvent\)/);
  assert.match(gameplay, /suppliedBossPhaseCallback !== bossVisualCallbacks\.onPhase/);
  assert.match(gameplay, /bossVisualCallbacks\.onAttack\(attackEvent\)/);
  assert.match(gameplay, /suppliedBossAttackCallback !== bossVisualCallbacks\.onAttack/);
  assert.match(gameplay, /projectileId: event && event\.result && event\.result\.projectileId/);
  assert.match(gameplay, /bossVisualCallbacks\.onProjectile\(Object\.assign\(\{\}, attackEvent/);
  assert.match(gameplay, /event\.result\.handled === true/);
  assert.match(visuals, /onAttackPhase: function \(event\)[\s\S]*?visualBehaviorCallbacks\.onAttackPhase\(event\)/);
  assert.match(visuals, /onProjectile: function \(event\)[\s\S]*?visualBehaviorCallbacks\.onProjectile\(event\)/);
  assert.match(gameplay, /campaignBossLastAttack: attackEvent/);
  assert.match(gameplay, /phaseType: enemyRecord\.instance\.root[\s\S]*?campaignBossPhase/);
  assert.match(gameplay, /configuredVulnerablePhases\.indexOf\('sweep'\) >= 0/);
  assert.match(gameplay, /campaignBossVulnerable: configuredVulnerablePhases/);
  assert.match(session, /bossMetadata\.campaignBossVulnerable !== false/);
  assert.match(session, /if \(!bossEncounterStarted\) return false/);
});


test("metallic worm visual switches between burrow, lava emergence and surface attack", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /campaign-boss-worm-lava-ring-/);
  assert.match(source, /campaignBehaviorCallbacks = deviceType === 'boss_metal_worm'/);
  assert.match(source, /onPhase: function \(event\)[\s\S]*?wormVisualPhase !== 'subterranean'/);
  assert.match(source, /wormLavaRing\.setEnabled\(wormVisualPhase !== 'surface-attack'\)/);
  assert.match(source, /updateAnimation: function \(dt\)/);
  assert.match(source, /wormPhaseElapsed \/ wormPhaseDuration/);
  assert.match(source, /segment\.rotation\.z = wave \* 0\.035/);
  assert.match(source, /wormLavaRing\.scaling\.set\(pulse, 1, pulse\)/);
  assert.match(source, /onAttack: function \(event\)[\s\S]*?wormAttackPulseRemaining = 0\.32/);
  assert.match(source, /var attackPulse = wormAttackPulseRemaining > 0/);
  assert.match(source, /scene\.onBeforeRenderObservable\.add\(function \(\)/,
    'worm animation must be advanced by the active scene render loop');
  assert.match(source, /campaignBehaviorCallbacks\.updateAnimation\(delta\)/);
  assert.match(source, /scene\.onBeforeRenderObservable\.remove\(wormAnimationObserver\)/,
    'the animation observer must be removed when the boss visual is disposed');
  assert.match(source, /wormLavaMaterial && typeof wormLavaMaterial\.dispose === 'function'/);
});


test("metallic worm attack events reach the dedicated visual callback", async () => {
  const gameplay = await readFile(new URL("../../src/campaign/gameplay-adapter.js", import.meta.url), "utf8");
  const visuals = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const behavior = await readFile(new URL("../../src/campaign/enemy-behavior.js", import.meta.url), "utf8");
  assert.match(behavior, /undergroundResult = callbacks\.attackUnderground\(target\.actorId, config\)/);
  assert.match(behavior, /attackType: 'underground-strike'/);
  assert.match(gameplay, /campaignBossType === 'metal_worm'[\s\S]*?onAttack = function \(event\)/);
  assert.match(gameplay, /wormVisualCallbacks\.onAttack\(attackEvent\)/);
  assert.match(gameplay, /campaignBossLastAttack: attackEvent/);
  assert.match(visuals, /onAttack: function \(event\)[\s\S]*?wormAttackPulseRemaining = 0\.32/);
});


test("metallic worm lava emergence expands a dedicated ground ring", async () => {
  const source = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(source, /campaign-boss-worm-eruption-ring-/);
  assert.match(source, /wormEruptionRing\.setEnabled\(erupting\)/);
  assert.match(source, /wormVisualPhase === 'lava-emergence'[\s\S]*?eruptionScale = 0\.55 \+ progress \* 0\.95/);
  assert.match(source, /wormEruptionRing\.scaling\.set\(eruptionScale, 1, eruptionScale\)/);
});
