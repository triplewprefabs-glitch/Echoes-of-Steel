import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadBackup() {
  const context = { Object, JSON, Date, String, TypeError, Error };
  context.window = context;
  const source = await readFile(new URL("../../src/loadout/backup.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: "backup.js" });
  return context.MWGarageBackup;
}

test("garage backup serializes and parses a complete seven-slot snapshot", async () => {
  const backup = await loadBackup();
  const snapshot = {
    slots: [{ slotIndex: 0, locked: true }, null, null, null, null, null, null],
    inventory: { parts: [{ instanceId: "starter-body", slot: "body", rarity: "Comum" }] },
    activeSlot: 0,
    campaignRewards: { claimedMapIds: ["campaign-map-01"] }
  };
  const encoded = backup.serialize(snapshot);
  const record = JSON.parse(encoded);
  assert.equal(record.format, "metal-warriors-garage-backup");
  assert.equal(record.version, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(backup.parse(encoded))), snapshot);
});

test("garage backup refuses malformed JSON, wrong formats, and incomplete snapshots", async () => {
  const backup = await loadBackup();
  assert.throws(() => backup.parse("{bad"), /JSON válido/);
  assert.throws(() => backup.parse(JSON.stringify({ format: "other", version: 1 })), /não reconhecidos/);
  assert.throws(() => backup.parse(JSON.stringify({
    format: "metal-warriors-garage-backup",
    version: 1,
    snapshot: { slots: [null], inventory: { parts: [] } }
  })), /garagem completa/);
  assert.throws(() => backup.serialize({ slots: [], inventory: { parts: [] } }), /snapshot/i);
});
