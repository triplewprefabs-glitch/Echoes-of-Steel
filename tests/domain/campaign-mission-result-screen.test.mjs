import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.parentNode = null;
    this.textContent = "";
    this.disabled = false;
  }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index >= 0) this.children.splice(index, 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  focus() { this.focused = true; }
  get firstChild() { return this.children[0] || null; }
}
function createDocument() {
  return { createElement(tagName) { return new FakeElement(tagName, this); } };
}
async function loadScreen() {
  const context = { Object, TypeError };
  context.window = context;
  vm.runInNewContext(await readFile(new URL("../../src/campaign/mission-result-screen.js", import.meta.url), "utf8"), context);
  return context.MWCampaignMissionResultScreen;
}

test("mission result screen presents victory statistics and both actions", async () => {
  const screen = await loadScreen();
  const document = createDocument();
  const container = document.createElement("main");
  const calls = [];
  const view = screen.render(container, {
    outcome: "victory", wavesCompleted: 4, totalWaves: 4,
    defeated: 18, shipHealth: 35, maxShipHealth: 100
  }, {
    onContinue: result => calls.push("continue:" + result.outcome),
    onRetry: result => calls.push("retry:" + result.outcome),
    onReturn: result => calls.push("return:" + result.outcome)
  });
  const panel = container.firstChild;
  assert.equal(panel.attributes.role, "dialog");
  assert.equal(panel.attributes["aria-modal"], "true");
  assert.equal(panel.focused, true);
  assert.equal(panel.children[0].textContent, "MISSÃO CONCLUÍDA");
  const stats = panel.children[2];
  assert.deepEqual(stats.children.map(child => child.textContent), [
    "Ondas concluídas", "4 / 4",
    "Inimigos derrotados", "18",
    "Integridade da nave", "35 / 100"
  ]);
  const buttons = panel.children[3].children;
  buttons[0].listeners.click();
  buttons[1].listeners.click();
  buttons[2].listeners.click();
  assert.deepEqual(calls, ["continue:victory", "retry:victory", "return:victory"]);
  view.dispose();
  assert.equal(container.firstChild, null);
});

test("mission result screen identifies defeat and disables unavailable actions", async () => {
  const screen = await loadScreen();
  const document = createDocument();
  const container = document.createElement("main");
  screen.render(container, {
    outcome: "defeat", wavesCompleted: 1, totalWaves: 3,
    defeated: 6, shipHealth: 0, maxShipHealth: 100
  });
  const panel = container.firstChild;
  assert.equal(panel.children[0].textContent, "MISSÃO FALHOU");
  assert.equal(panel.children[1].textContent, "A nave aliada foi destruída.");
  assert.equal(panel.children[3].children[0].disabled, true);
  assert.equal(panel.children[3].children[1].disabled, true);
});

test("mission result screen rejects invalid outcomes", async () => {
  const screen = await loadScreen();
  const document = createDocument();
  const container = document.createElement("main");
  assert.throws(() => screen.render(container, { outcome: "pending" }), /outcome must be victory or defeat/);
});
