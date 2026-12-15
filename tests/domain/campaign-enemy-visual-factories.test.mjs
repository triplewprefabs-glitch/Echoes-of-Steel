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
