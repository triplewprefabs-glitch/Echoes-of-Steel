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
