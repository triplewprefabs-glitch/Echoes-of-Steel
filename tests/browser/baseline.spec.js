import { test, expect } from "@playwright/test";

test("the baseline initializes a renderer and a visible canvas", async ({ page }) => {
  const uncaughtErrors = [];
  page.on("pageerror", error => uncaughtErrors.push(error.message));

  const loaderResponsePromise = page.waitForResponse("**/src/core/engine-loader.js");
  await page.goto("/metal_warriors_arena_4_8.html");
  const loaderResponse = await loaderResponsePromise;
  expect(loaderResponse.ok(), "engine loader module should load successfully").toBeTruthy();
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon\.js 3D|Canvas 2D Fallback/,
    { timeout: 30_000 }
  );

  await expect(page.locator("#stage-wrap canvas:visible").first()).toBeVisible();
  expect(uncaughtErrors, "uncaught browser JavaScript errors").toEqual([]);
});

test("the hangar panel opens and closes through its existing controls", async ({ page }) => {
  await page.goto("/metal_warriors_arena_4_8.html");
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon\.js 3D|Canvas 2D Fallback/,
    { timeout: 30_000 }
  );

  const panel = page.locator("#hangar-panel");
  await expect(panel).toHaveClass(/hidden/);
  await page.locator("#btn-toggle-hangar").click();
  await expect(panel).not.toHaveClass(/hidden/);
  await page.locator("#btn-close-hangar").click();
  await expect(panel).toHaveClass(/hidden/);
});

test("campaign cinematic module exposes intro and ending scenes", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWCinematics);
  const api = await page.evaluate(() => ({
    intro: window.MWCinematics.sources.intro,
    ending: window.MWCinematics.sources.ending,
    canPlayIntro: window.MWCinematics.playIntro(),
    overlayVisible: getComputedStyle(document.querySelector('#mw-cinematic-overlay')).display !== 'none',
    videoSource: document.querySelector('#mw-cinematic-video').getAttribute('src')
  }));
  expect(api.intro).toBe("./assets/cinematics/campaign-intro.mp4");
  expect(api.ending).toBe("./assets/cinematics/campaign-ending.mp4");
  expect(api.canPlayIntro).toBeTruthy();
  expect(api.overlayVisible).toBeTruthy();
  expect(api.videoSource).toBe(api.intro);
  await page.evaluate(() => window.MWCinematics.close());
  await expect(page.locator("#mw-cinematic-overlay")).toBeHidden();
});

test("UI notifications module displays toast messages", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWUI);
  await page.evaluate(() => window.MWUI.toast("Teste de notificação"));
  await expect(page.locator("#toast-banner")).toHaveText("Teste de notificação");
  await expect(page.locator("#toast-banner")).not.toHaveClass(/hidden/);
});

test("mech catalog loads before the game initializes", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWCatalog);
  const catalog = await page.evaluate(() => ({
    heads: window.MWCatalog.heads.length,
    rightArms: window.MWCatalog.rightArms.length,
    leftArms: window.MWCatalog.leftArms.length,
    drills: window.MWCatalog.drills.length,
    hasStartingHead: window.MWCatalog.heads.some(item => item.id === "visor_tatico"),
    hasStartingRightArm: window.MWCatalog.rightArms.some(item => item.id === "metralhadora_laser"),
    hasStartingLeftArm: window.MWCatalog.leftArms.some(item => item.id === "sabre_plasma"),
    hasStartingDrill: window.MWCatalog.drills.some(item => item.id === "helicoidal")
  }));
  expect(catalog).toEqual({
    heads: 11,
    rightArms: 3,
    leftArms: 28,
    drills: 7,
    hasStartingHead: true,
    hasStartingRightArm: true,
    hasStartingLeftArm: true,
    hasStartingDrill: true
  });
});



test("hangar part changes do not eject the pilot or break mech class switching", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html");
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon\.js 3D|Canvas 2D Fallback/,
    { timeout: 30_000 }
  );
  await page.locator('[data-quick-class="pilot"]').click();
  await page.locator("#btn-toggle-hangar").click();
  await page.locator("#sel-head").selectOption("cupula_blindada");
  await expect(page.locator("#hud-unit-label")).toContainText("Piloto");
  await page.locator('[data-quick-class="flyer"]').click();
  await expect(page.locator("#hud-unit-label")).toContainText("Mech Aéreo");
  expect(errors).toEqual([]);
});

test("hangar adapter loads and chassis changes remain compatible", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWHangarAdapter && !!window.MWLoadouts && !!window.MWCatalog);
  const result = await page.evaluate(() => {
    const adapter = window.MWHangarAdapter.create();
    const flyer = adapter.changeBody("flyer");
    const validFlyer = window.MWLoadouts.validateLoadout(flyer.loadout).valid;
    const biped = adapter.changeBody("biped");
    return {
      validFlyer,
      flyerHasNoLeftArm: flyer.loadout.leftArmId === null,
      flyerHasDrill: !!flyer.loadout.drillId,
      validBiped: window.MWLoadouts.validateLoadout(biped.loadout).valid,
      bipedHasLeftArm: !!biped.loadout.leftArmId,
      bipedHasNoDrill: biped.loadout.drillId === null
    };
  });
  expect(result).toEqual({
    validFlyer: true,
    flyerHasNoLeftArm: true,
    flyerHasDrill: true,
    validBiped: true,
    bipedHasLeftArm: true,
    bipedHasNoDrill: true
  });
  expect(pageErrors).toEqual([]);
});

test("loadout domain API is available before game startup", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWLoadouts);
  const result = await page.evaluate(() => ({
    types: window.MWLoadouts.MECH_TYPES,
    slots: window.MWLoadouts.PART_SLOTS,
    initialMechSlots: window.MWLoadouts.createMechSlots({
      bodyType: "biped",
      headId: "visor_tatico",
      rightArmId: "metralhadora_laser",
      leftArmId: "sabre_plasma",
      drillId: null
    }).length
  }));
  expect(result.types).toEqual(["biped", "spider", "tank", "flyer"]);
  expect(result.slots).toEqual(["body", "head", "rightArm", "leftArm", "drill"]);
  expect(result.initialMechSlots).toBe(7);
});
