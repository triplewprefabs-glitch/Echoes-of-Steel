import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("local garage storage saves and restores a versioned snapshot", async () => {
  const values = new Map();
  const context = {
    Object,
    Array,
    JSON,
    Date,
    String,
    localStorage: {
      getItem: key => values.has(key) ? values.get(key) : null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    }
  };
  context.window = context;
  const source = await readFile(new URL("../../src/loadout/storage.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: "storage.js" });
  const snapshot = {
    slots: [{ slotIndex: 0, locked: true }, null, null, null, null, null, null],
    inventory: { parts: [{ instanceId: "starter-head", rarity: "Comum" }] },
    activeSlot: 0,
    campaignRewards: { claimedMapIds: ["campaign-map-01"] }
  };
  assert.equal(context.MWLoadoutStorage.save(snapshot), true);
  assert.deepEqual(JSON.parse(JSON.stringify(context.MWLoadoutStorage.load())), snapshot);
  assert.equal(values.has("metal-warriors.garage"), true);
  assert.equal(context.MWLoadoutStorage.clear(), true);
  assert.equal(context.MWLoadoutStorage.load(), null);
});

test("local garage storage rejects malformed and unsupported records", async () => {
  const values = new Map();
  const context = {
    Object, Array, JSON, Date, String,
    localStorage: {
      getItem: key => values.has(key) ? values.get(key) : null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    }
  };
  context.window = context;
  const source = await readFile(new URL("../../src/loadout/storage.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context, { filename: "storage.js" });
  values.set("metal-warriors.garage", "{broken json");
  assert.equal(context.MWLoadoutStorage.load(), null);
  values.set("metal-warriors.garage", JSON.stringify({ version: 999, snapshot: {} }));
  assert.equal(context.MWLoadoutStorage.load(), null);
});
