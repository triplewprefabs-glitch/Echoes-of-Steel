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


test("training mode remains the default playable sandbox", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("body")).toContainText("MODO TREINO");
  await expect(page.locator("#btn-next-stage")).toBeVisible();
  await expect(page.locator("#btn-toggle-hangar")).toBeVisible();
  await expect(page.locator("#btn-spawn-dummy")).toBeVisible();
});

test("garage generates a valid common starter mech and keeps six reserved slots", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarage && !!window.MWLoadouts && !!window.MWCatalog);
  const result = await page.evaluate(() => {
    const garage = window.MWGarage.create({ random: () => 0.999999 });
    const snapshot = garage.getSnapshot();
    return {
      slotCount: snapshot.slots.length,
      emptyAdditionalSlots: snapshot.slots.slice(1).every(slot => slot === null),
      rarityCommon: snapshot.inventory.parts.every(part => part.rarity === "Comum"),
      valid: garage.validate().valid,
      bodyType: snapshot.slots[0].loadout.bodyType,
      leftArmId: snapshot.slots[0].loadout.leftArmId,
      drillId: snapshot.slots[0].loadout.drillId
    };
  });
  expect(result).toEqual({
    slotCount: 7,
    emptyAdditionalSlots: true,
    rarityCommon: true,
    valid: true,
    bodyType: "flyer",
    leftArmId: null,
    drillId: expect.any(String)
  });
});

test("training hangar displays seven garage slots and protects the initial mech", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageSession && !!window.MWGarageUI);
  const result = await page.evaluate(() => {
    const root = document.querySelector("#garage-slots");
    const snapshot = window.MWGarageSession.getSnapshot();
    return {
      renderedSlots: root.children.length,
      slotCount: snapshot.slots.length,
      initialLocked: snapshot.slots[0].locked,
      initialProtectedFromBet: snapshot.slots[0].protectedFromBet,
      allInitialPartsProtected: snapshot.inventory.parts.every(part =>
        part.protectedFromBet && part.protectedFromModification &&
        !window.MWLoadouts.canBetPart(part).valid
      ),
      sixEmpty: snapshot.slots.slice(1).every(slot => slot === null),
      label: root.textContent
    };
  });
  expect(result.renderedSlots).toBe(7);
  expect(result.slotCount).toBe(7);
  expect(result.initialLocked).toBe(true);
  expect(result.initialProtectedFromBet).toBe(true);
  expect(result.allInitialPartsProtected).toBe(true);
  expect(result.sixEmpty).toBe(true);
  expect(result.label).toContain("Não editável");
  expect(result.label).toContain("proibidas em apostas");
});

test("hangar can create and select an additional garage mech without touching slot one", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageSession && !!window.MWHangarAdapter);
  await page.locator("#btn-toggle-hangar").click();
  const garage = page.locator("#garage-slots");
  await garage.getByRole("button", { name: "Criar com montagem atual" }).first().click();
  await expect(garage).toContainText("SLOT 2");
  let snapshot = await page.evaluate(() => window.MWGarageSession.getSnapshot());
  expect(snapshot.slots[0].locked).toBe(true);
  expect(snapshot.slots[1].locked).toBe(false);
  expect(snapshot.slots[1].partInstanceIds).toHaveLength(4);
  await garage.getByRole("button", { name: "Selecionar" }).click();
  snapshot = await page.evaluate(() => window.MWGarageSession.getSnapshot());
  expect(snapshot.activeSlot).toBe(1);
  expect(snapshot.slots[0].locked).toBe(true);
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

test("selecting an additional garage mech activates its chassis in the training scene", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html");
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon[.]js 3D|Canvas 2D Fallback/,
    { timeout: 30_000 }
  );
  await page.locator('[data-quick-class="flyer"]').click();
  await page.locator("#btn-toggle-hangar").click();
  const garage = page.locator("#garage-slots");
  await garage.getByRole("button", { name: "Criar com montagem atual" }).first().click();
  await garage.getByRole("button", { name: "Selecionar" }).click();
  await expect(page.locator("#hud-unit-label")).toContainText("Mech Aéreo");
  await expect(page.locator("#sel-body")).toHaveValue("flyer");
  await expect(page.locator("#box-drill")).not.toHaveClass(/hidden/);
  await expect(page.locator("#box-left-arm")).toHaveClass(/hidden/);
  const result = await page.evaluate(() => ({
    activeSlot: window.MWGarageSession.getSnapshot().activeSlot,
    loadout: window.MWGarageSession.getSnapshot().slots[1].loadout
  }));
  expect(result.activeSlot).toBe(1);
  expect(result.loadout.bodyType).toBe("flyer");
  expect(result.loadout.leftArmId).toBeNull();
  expect(result.loadout.drillId).toBeTruthy();
  expect(errors).toEqual([]);
});


test("visual inventory lists protected and free parts and equips an owned part", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html");
  await expect(page.locator("#hud-render-mode")).toContainText(
    /Babylon[.]js 3D|Canvas 2D Fallback/,
    { timeout: 30_000 }
  );
  await page.locator('[data-quick-class="biped"]').click();
  await page.locator("#btn-toggle-hangar").click();
  const garage = page.locator("#garage-slots");
  await garage.getByRole("button", { name: "Criar com montagem atual" }).first().click();
  await garage.getByRole("button", { name: "Selecionar" }).click();

  const inventory = page.locator("#garage-inventory");
  await expect(inventory).toContainText("Peça do mech inicial · protegida");
  const protectedHead = await page.evaluate(() => {
    const snapshot = window.MWGarageSession.getSnapshot();
    const id = snapshot.slots[0].partInstanceIds.find(partId =>
      snapshot.inventory.parts.find(part => part.instanceId === partId).slot === "head"
    );
    return id;
  });
  await expect(inventory.locator('[data-instance-id="' + protectedHead + '"]').getByRole("button")).toBeDisabled();
  const oldHead = await page.evaluate(() => {
    const snapshot = window.MWGarageSession.getSnapshot();
    return snapshot.slots[1].partInstanceIds.map(id => snapshot.inventory.parts.find(part => part.instanceId === id))
      .find(part => part.slot === "head").instanceId;
  });
  const differentHead = await page.locator("#sel-head").evaluate(select =>
    Array.from(select.options).find(option => option.value !== select.value && !option.disabled)?.value
  );
  await page.locator("#sel-head").selectOption(differentHead);
  const oldHeadRow = inventory.locator('[data-instance-id="' + oldHead + '"]');
  await expect(oldHeadRow).toContainText("Disponível");
  await oldHeadRow.getByRole("button", { name: "Equipar" }).click();
  await expect(page.locator("#sel-head")).toHaveValue(
    await page.evaluate(id => {
      const snapshot = window.MWGarageSession.getSnapshot();
      const active = snapshot.slots[snapshot.activeSlot];
      const part = snapshot.inventory.parts.find(item => item.instanceId === id);
      return part.definitionId;
    }, oldHead)
  );
  await expect(oldHeadRow).toContainText("Instalada no slot 2");
  await expect(oldHeadRow.getByRole("button")).toBeDisabled();
  expect(errors).toEqual([]);
});


test("garage and owned parts persist after reloading the training page", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageSession && !!window.MWLoadoutStorage);
  await page.locator('[data-quick-class="biped"]').click();
  await page.locator("#btn-toggle-hangar").click();
  const garage = page.locator("#garage-slots");
  await garage.getByRole("button", { name: "Criar com montagem atual" }).first().click();
  await garage.getByRole("button", { name: "Selecionar" }).click();
  const before = await page.evaluate(() => {
    const snapshot = window.MWGarageSession.getSnapshot();
    return {
      activeSlot: snapshot.activeSlot,
      slots: snapshot.slots,
      partIds: snapshot.inventory.parts.map(part => part.instanceId),
      protected: snapshot.inventory.parts
        .filter(part => part.protectedFromBet || part.protectedFromModification)
        .every(part => part.protectedFromBet && part.protectedFromModification)
    };
  });
  expect(before.activeSlot).toBe(1);
  expect(before.slots[0].locked).toBe(true);
  expect(before.protected).toBe(true);
  await page.reload();
  await page.waitForFunction(() => !!window.MWGarageSession);
  const after = await page.evaluate(() => {
    const snapshot = window.MWGarageSession.getSnapshot();
    return {
      activeSlot: snapshot.activeSlot,
      slots: snapshot.slots,
      partIds: snapshot.inventory.parts.map(part => part.instanceId),
      protected: snapshot.inventory.parts
        .filter(part => part.protectedFromBet || part.protectedFromModification)
        .every(part => part.protectedFromBet && part.protectedFromModification)
    };
  });
  expect(after).toEqual(before);
  await expect(page.locator("#sel-body")).toHaveValue("biped");
  expect(errors).toEqual([]);
});

test("garage inventory uses clear symbolic previews without pretending they are model renders", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageSession && !!window.MWGarageUI);
  await page.locator("#btn-toggle-hangar").click();
  const previews = page.locator("#garage-inventory [aria-label^='Miniatura simbólica:']");
  await expect(previews).toHaveCount(4);
  await expect(page.locator("#garage-inventory")).toContainText("protegida");
});


test("garage backup import restores all slots and keeps the starter mech protected", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageSession && !!window.MWGarageBackup);
  await page.locator("#btn-toggle-hangar").click();
  const slots = page.locator("#garage-slots");
  await slots.getByRole("button", { name: "Criar com montagem atual" }).first().click();
  await slots.getByRole("button", { name: "Selecionar" }).click();
  const backupText = await page.evaluate(() =>
    window.MWGarageBackup.serialize(window.MWGarageSession.getSnapshot())
  );
  const expected = JSON.parse(backupText).snapshot;

  await page.evaluate(() => localStorage.removeItem("metal-warriors.garage"));
  await page.reload();
  await page.waitForFunction(() => !!window.MWGarageSession && !!window.MWGarageBackup);
  await page.locator("#btn-toggle-hangar").click();
  await page.locator("#garage-import-file").setInputFiles({
    name: "metal-warriors-garage-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupText)
  });
  await expect.poll(() => page.evaluate(() => window.MWGarageSession.getSnapshot().activeSlot)).toBe(1);
  const restored = await page.evaluate(() => window.MWGarageSession.getSnapshot());
  expect(restored).toEqual(expected);
  expect(restored.slots[0].locked).toBe(true);
  for (const id of restored.slots[0].partInstanceIds) {
    const part = restored.inventory.parts.find(item => item.instanceId === id);
    expect(part.protectedFromBet).toBe(true);
    expect(part.protectedFromModification).toBe(true);
  }
});

test("invalid garage backup import leaves the current garage unchanged", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageSession);
  const before = await page.evaluate(() => window.MWGarageSession.getSnapshot());
  await page.locator("#btn-toggle-hangar").click();
  await page.locator("#garage-import-file").setInputFiles({
    name: "invalid-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "wrong", version: 99 }))
  });
  const after = await page.evaluate(() => window.MWGarageSession.getSnapshot());
  expect(after).toEqual(before);
});


test("garage export button downloads a portable JSON backup", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWGarageBackup && !!window.MWGarageSession);
  await page.locator("#btn-toggle-hangar").click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btn-garage-export").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("metal-warriors-garage-backup.json");
});


test("campaign hidden-part reward enters the persistent inventory only once per map", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html");
  await page.waitForFunction(() =>
    !!window.MWCollectHiddenCampaignReward && !!window.MWCampaignRewardSession && !!window.MWGarageSession
  );
  const collected = await page.evaluate(() => {
    const result = window.MWCollectHiddenCampaignReward("campaign-browser-map-01");
    return {
      rarity: result.part.rarity,
      slot: result.part.slot,
      id: result.part.instanceId,
      claims: result.snapshot.campaignRewards.claimedMapIds.slice(),
      protected: result.part.protectedFromBet || result.part.protectedFromModification
    };
  });
  expect(["Comum", "Incomum", "Rara", "Épica", "Lendária"]).toContain(collected.rarity);
  expect(["body", "head", "rightArm", "leftArm", "drill"]).toContain(collected.slot);
  expect(collected.protected).toBe(false);
  expect(collected.claims).toContain("campaign-browser-map-01");
  await page.reload();
  await page.waitForFunction(() => !!window.MWGarageSession);
  const restored = await page.evaluate(() => window.MWGarageSession.getSnapshot());
  expect(restored.campaignRewards.claimedMapIds).toContain("campaign-browser-map-01");
  expect(await page.evaluate(id => window.MWGarageSession.getSnapshot().inventory.parts.some(part => part.instanceId === id), collected.id)).toBe(true);
  const duplicate = await page.evaluate(() => {
    try {
      window.MWCollectHiddenCampaignReward("campaign-browser-map-01");
      return false;
    } catch (error) {
      return /já foi coletada|already been collected/i.test(error.message);
    }
  });
  expect(duplicate).toBe(true);
  expect(errors).toEqual([]);
});


test("campaign progression unlocks stages in order and persists through the browser storage", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWConfigureCampaignProgression && !!window.MWCampaignProgression);
  const result = await page.evaluate(() => {
    const initial = window.MWConfigureCampaignProgression(["world-01", "world-02", "world-03"]);
    const started = window.MWStartCampaign();
    const afterFirst = window.MWCompleteCampaignStage("world-01");
    let skippedStageRejected = false;
    try { window.MWCompleteCampaignStage("world-03"); } catch (error) {
      skippedStageRejected = /currently available/.test(error.message);
    }
    return {
      initial: initial.stages.map(stage => stage.status),
      started: started.started,
      afterFirst: afterFirst.stages.map(stage => stage.status),
      current: afterFirst.currentStageId,
      skippedStageRejected
    };
  });
  expect(result).toEqual({
    initial: ["available", "locked", "locked"],
    started: true,
    afterFirst: ["completed", "available", "locked"],
    current: "world-02",
    skippedStageRejected: true
  });
  await page.reload();
  await page.waitForFunction(() => !!window.MWConfigureCampaignProgression);
  const restored = await page.evaluate(() => {
    window.MWConfigureCampaignProgression(["world-01", "world-02", "world-03"]);
    return window.MWCampaignProgressSession.getSnapshot();
  });
  expect(restored.completed).toEqual(["world-01"]);
  expect(restored.currentStageId).toBe("world-02");
});

test("a randomized campaign reward may be incompatible with the active mech and stays in inventory", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => !!window.MWCollectHiddenCampaignReward && !!window.MWGarageSession);
  const result = await page.evaluate(() => {
    window.MWCampaignRewardSession = window.MWCampaignRewards.create({
      catalog: window.MWCatalog,
      random: (() => {
        const values = [0.7, 0, 0];
        return () => values.shift() ?? 0;
      })()
    });
    window.MWConfigureCampaignProgression(["reward-test-stage"]);
    const reward = window.MWCollectHiddenCampaignReward("random-incompatible-part", { bodyType: "flyer" });
    const snapshot = window.MWGarageSession.getSnapshot();
    return {
      activeBody: snapshot.slots[snapshot.activeSlot].loadout.bodyType,
      rewardSlot: reward.part.slot,
      owned: snapshot.inventory.parts.some(part => part.instanceId === reward.part.instanceId),
      notEquipped: !snapshot.slots[snapshot.activeSlot].partInstanceIds.includes(reward.part.instanceId)
    };
  });
  expect(result.activeBody).toBe("biped");
  expect(result.rewardSlot).toBe("leftArm");
  expect(result.owned).toBe(true);
  expect(result.notEquipped).toBe(true);
});
