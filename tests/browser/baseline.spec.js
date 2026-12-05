import { test, expect } from "@playwright/test";

test("the baseline initializes a renderer and a visible canvas", async ({ page }) => {
  const uncaughtErrors = [];
  page.on("pageerror", error => uncaughtErrors.push(error.message));

  const loaderResponsePromise = page.waitForResponse("**/src/core/engine-loader.js");
  await page.goto("/metal_warriors_arena_4_8.html");
  const loaderResponse = await loaderResponsePromise;
  expect(loaderResponse.ok(), "engine loader module should load successfully").toBeTruthy();
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon\\.js 3D|Canvas 2D Fallback/,
    { timeout: 30_000 }
  );

  await expect(page.locator("#stage-wrap canvas:visible").first()).toBeVisible();
  expect(uncaughtErrors, "uncaught browser JavaScript errors").toEqual([]);
});

test("the hangar panel opens and closes through its existing controls", async ({ page }) => {
  await page.goto("/metal_warriors_arena_4_8.html");
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon\\.js 3D|Canvas 2D Fallback/,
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
