import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("campaign enemy visual bridge preserves factory-owned part maps", async () => {
  const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const start = html.indexOf("createEnemy: function (descriptor, context, definition)");
  assert.notEqual(start, -1, "enemy visual bridge must remain available");
  const end = html.indexOf("createNeutralMech: function (descriptor, context)", start);
  assert.notEqual(end, -1, "enemy visual bridge must end before neutral mech bridge");
  const bridge = html.slice(start, end);
  assert.match(
    bridge,
    /campaignParts:\s*created\s*&&\s*\(created\.campaignParts\s*\|\|\s*created\.parts\)\s*\|\|\s*null/,
    "factory-owned part IDs must reach gameplay without inferred or synthetic mappings"
  );
  assert.match(bridge, /campaignDamageCallbacks:\s*campaignDamageCallbacks/);
});
