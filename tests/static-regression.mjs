#!/usr/bin/env node
/**
 * Static integrity checks for the Metal Warriors monolithic baseline.
 *
 * Usage:
 *   node tests/static-regression.mjs [path-to-html]
 *
 * This does NOT simulate gameplay or replace browser tests. It catches
 * accidental removal/renaming of core entry points and UI anchors while
 * the first modular extraction is being prepared.
 */
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const target = resolve(process.argv[2] ?? "metal_warriors_arena_4_8.html");
let html;
try {
  html = await readFile(target, "utf8");
} catch (error) {
  console.error(`[FAIL] Cannot read baseline: ${target}`);
  console.error(error.message);
  process.exit(2);
}

const engineLoaderPath = resolve(dirname(target), "src/core/engine-loader.js");
let engineLoader = "";
try {
  engineLoader = await readFile(engineLoaderPath, "utf8");
} catch (error) {
  console.error(`[FAIL] Cannot read engine loader module: ${engineLoaderPath}`);
  console.error(error.message);
  process.exit(2);
}

const staticSource = `${html}\n${engineLoader}`;

const checks = [
  ["Babylon engine initializer", /function\s+initBabylonEngine\s*\(/],
  ["2D fallback initializer", /function\s+init2DFallback\s*\(/],
  ["2D fallback render loop", /function\s+loop2D\s*\(/],
  ["Arena builder", /function\s+buildArena3D\s*\(/],
  ["Procedural mech builder", /function\s+buildProceduralUnit\s*\(/],
  ["Player physics update", /function\s+updatePlayerPhysics\s*\(/],
  ["Weapon/combat update", /function\s+updateWeaponsAndCombat\s*\(/],
  ["Right weapon firing", /function\s+fireRightWeapon\s*\(/],
  ["Left weapon/drill firing", /function\s+fireLeftOrDrill\s*\(/],
  ["Stage transition", /function\s+setStage\s*\(/],
  ["UI event binding", /function\s+bindUIEvents\s*\(/],
  ["Camera follow", /function\s+updateCameraFollow\s*\(/],
  ["Babylon engine API", /BABYLON\.Engine/],
  ["2D fallback canvas", /id=["']canvas-2d-fallback["']/],
  ["HUD health element", /id=["']hud-hp["']/],
  ["Hangar panel", /id=["']hangar-panel["']/],
  ["Virtual joystick", /id=["']virtual-joystick["']/],
  ["Restart control", /id=["']btn-restart-game["']/],
];

let failures = 0;
for (const [label, pattern] of checks) {
  const ok = pattern.test(staticSource);
  console.log(`${ok ? "[PASS]" : "[FAIL]"} ${label}`);
  if (!ok) failures++;
}

const scriptOpen = (html.match(/<script\b/gi) ?? []).length;
const scriptClose = (html.match(/<\/script\s*>/gi) ?? []).length;
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
const uniqueIds = new Set(ids);
const duplicateIds = [...uniqueIds].filter(id => ids.filter(value => value === id).length > 1);

const balancedScripts = scriptOpen === scriptClose;
console.log(`${balancedScripts ? "[PASS]" : "[FAIL]"} script tags balanced (${scriptOpen} open / ${scriptClose} close)`);
if (!balancedScripts) failures++;

const uniqueIdCheck = ids.length === uniqueIds.size;
console.log(`${uniqueIdCheck ? "[PASS]" : "[WARN]"} HTML IDs unique (${uniqueIds.size} unique / ${ids.length} total)`);
if (!uniqueIdCheck) console.log(`       Duplicate IDs: ${duplicateIds.join(", ")}`);

console.log(`\nStatic checks: ${checks.length + 1 - failures} passed, ${failures} failed.`);
console.log("Note: passing static checks does not prove runtime behavior.");
if (failures) process.exit(1);
